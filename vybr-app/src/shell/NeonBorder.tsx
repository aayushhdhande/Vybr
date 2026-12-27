import { useEffect, useRef, useState } from "react";
import { hexToRgb01 } from "../core/settingsStore";
import type { AccentPalette, BorderSettings } from "../types/vybr";

export interface NeonBorderProps {
  settings: BorderSettings;
  palette: AccentPalette;
  isPlaying: boolean;
  pulseTrigger: number;
}

const VERT_SRC = `
attribute vec2 a_position;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision mediump float;

uniform vec2 u_resolution;
uniform float u_scale;
uniform vec3 u_primary;
uniform vec3 u_secondary;
uniform float u_angle;
uniform float u_pulsePhase;
uniform float u_thickness;
uniform float u_glowIntensity;
uniform float u_brightness;
uniform float u_activeFade;
uniform float u_beatEnergy;
uniform int u_mode; // 0 = revolving, 1 = pulse, 2 = static

float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
  vec2 halfSize = 0.5 * u_resolution;
  vec2 p = gl_FragCoord.xy - halfSize;

  float cornerRadius = 14.0 * u_scale;
  float sd = sdRoundedBox(p, halfSize, cornerRadius);
  float edgeDist = -sd;

  if (edgeDist < -1.5) {
    gl_FragColor = vec4(0.0);
    return;
  }

  // Constant-speed normalized perimeter progress t in [0, 1)
  float topDist = halfSize.y - p.y;
  float rightDist = halfSize.x - p.x;
  float botDist = halfSize.y + p.y;
  float leftDist = halfSize.x + p.x;
  float minDist = min(min(topDist, botDist), min(leftDist, rightDist));

  float perim = max(1.0, 2.0 * (u_resolution.x + u_resolution.y));
  float s = 0.0;
  if (minDist == topDist) {
    s = p.x + halfSize.x;
  } else if (minDist == rightDist) {
    s = u_resolution.x + (halfSize.y - p.y);
  } else if (minDist == botDist) {
    s = u_resolution.x + u_resolution.y + (halfSize.x - p.x);
  } else {
    s = 2.0 * u_resolution.x + u_resolution.y + (p.y + halfSize.y);
  }
  float t = fract(s / perim);

  vec3 beamColor = u_primary;
  float arcIntensity = 1.0;

  if (u_mode == 0) {
    // Revolving: two opposing comet arcs with smooth exponential trailing tails
    float d1Back = fract(u_angle - t);
    float d1Fwd = fract(t - u_angle);
    float beam1 = max(exp(-d1Back * 6.4), exp(-d1Fwd * 85.0));

    float angle2 = fract(u_angle + 0.5);
    float d2Back = fract(angle2 - t);
    float d2Fwd = fract(t - angle2);
    float beam2 = max(exp(-d2Back * 6.4), exp(-d2Fwd * 85.0));

    float sumBeam = beam1 + beam2;
    vec3 mixed = (u_primary * beam1 + u_secondary * beam2) / max(0.0001, sumBeam);
    float ambient = 0.07;
    vec3 ambientColor = mix(u_primary, u_secondary, 0.5 + 0.5 * sin(t * 6.2831853));

    beamColor = mix(ambientColor, mixed, clamp(sumBeam * 1.4, 0.0, 1.0));
    arcIntensity = ambient + clamp(sumBeam, 0.0, 1.0) * 0.96;
  } else if (u_mode == 1) {
    // Pulse: full perimeter breathes smoothly with subtle dual-color gradient
    float wave = 0.5 + 0.5 * sin((t - u_angle * 0.4) * 6.2831853);
    beamColor = mix(u_primary, u_secondary, wave);
    arcIntensity = 0.58 + 0.42 * sin(u_pulsePhase);
  } else {
    // Static: clean steady dual-tone edge glow
    float wave = 0.5 + 0.5 * sin(t * 6.2831853);
    beamColor = mix(u_primary, u_secondary, wave);
    arcIntensity = 0.92;
  }

  float outsideMask = smoothstep(-1.0, 0.5, edgeDist);
  float clampedDist = max(0.0, edgeDist);

  float coreThick = max(0.9, u_thickness) * u_scale;
  float core = exp(-clampedDist / coreThick) * outsideMask;

  float glowSpread = (20.0 + 76.0 * u_glowIntensity) * u_scale * (1.0 + 0.38 * u_beatEnergy);
  float bloom = exp(-clampedDist / glowSpread) * u_glowIntensity * 0.68 * outsideMask;
  float centerFade = 1.0 - smoothstep(glowSpread * 2.1, glowSpread * 3.8, clampedDist);

  float energy = (core * (0.95 + 0.42 * u_beatEnergy) + bloom * centerFade)
    * arcIntensity
    * u_brightness
    * u_activeFade;

  float alpha = clamp(energy, 0.0, 1.0);
  // Subtle hot white core near the outer rim for crisp neon definition
  vec3 finalColor = mix(beamColor, vec3(1.0), core * 0.28 * arcIntensity);

  // Strictly premultiplied RGBA output
  gl_FragColor = vec4(finalColor * alpha, alpha);
}
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn("[vybr-border] Shader compile error:", gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function modeToInt(mode: BorderSettings["mode"]): number {
  if (mode === "pulse") return 1;
  if (mode === "static") return 2;
  return 0;
}

export function NeonBorder({
  settings,
  palette,
  isPlaying,
  pulseTrigger,
}: NeonBorderProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [useCssFallback, setUseCssFallback] = useState(false);

  const settingsRef = useRef(settings);
  const paletteRef = useRef(palette);
  const isPlayingRef = useRef(isPlaying);
  const lastPulseTriggerRef = useRef(pulseTrigger);

  // Imperative animation state (zero React re-renders)
  const animRef = useRef({
    velocity: isPlaying ? settings.speed : 0,
    angle: 0.12,
    pulsePhase: 0,
    activeFade: isPlaying ? 1.0 : 0.32,
    pulseEnergy: 0,
    lastTs: 0,
    rafId: 0,
    scale: 0.75,
  });

  const wakeLoopRef = useRef<() => void>(() => {});

  settingsRef.current = settings;
  paletteRef.current = palette;
  isPlayingRef.current = isPlaying;

  // Trigger beat pulse energy on active word hits
  useEffect(() => {
    if (pulseTrigger !== lastPulseTriggerRef.current) {
      lastPulseTriggerRef.current = pulseTrigger;
      if (settingsRef.current.enabled && settingsRef.current.beatReactive && isPlayingRef.current) {
        animRef.current.pulseEnergy = Math.min(1.0, animRef.current.pulseEnergy + 0.85);
        wakeLoopRef.current();
      }
    }
  }, [pulseTrigger]);

  // Restart loop when settings, palette, or playing state change
  useEffect(() => {
    wakeLoopRef.current();
  }, [settings, palette, isPlaying]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      powerPreference: "low-power",
    });

    if (!gl) {
      setUseCssFallback(true);
      return;
    }

    const vert = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const frag = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vert || !frag) {
      setUseCssFallback(true);
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      setUseCssFallback(true);
      return;
    }
    gl.attachShader(program, vert);
    gl.attachShader(program, frag);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn("[vybr-border] Program link error:", gl.getProgramInfoLog(program));
      setUseCssFallback(true);
      return;
    }

    const quadBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );

    const aPos = gl.getAttribLocation(program, "a_position");
    const uResolution = gl.getUniformLocation(program, "u_resolution");
    const uScale = gl.getUniformLocation(program, "u_scale");
    const uPrimary = gl.getUniformLocation(program, "u_primary");
    const uSecondary = gl.getUniformLocation(program, "u_secondary");
    const uAngle = gl.getUniformLocation(program, "u_angle");
    const uPulsePhase = gl.getUniformLocation(program, "u_pulsePhase");
    const uThickness = gl.getUniformLocation(program, "u_thickness");
    const uGlowIntensity = gl.getUniformLocation(program, "u_glowIntensity");
    const uBrightness = gl.getUniformLocation(program, "u_brightness");
    const uActiveFade = gl.getUniformLocation(program, "u_activeFade");
    const uBeatEnergy = gl.getUniformLocation(program, "u_beatEnergy");
    const uMode = gl.getUniformLocation(program, "u_mode");

    const syncCanvasSize = () => {
      const renderScale = Math.min(window.devicePixelRatio || 1, 1.0) * 0.75;
      animRef.current.scale = renderScale;
      const w = Math.max(1, Math.round(window.innerWidth * renderScale));
      const h = Math.max(1, Math.round(window.innerHeight * renderScale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    const drawFrame = () => {
      const s = settingsRef.current;
      const pal = paletteRef.current;
      const anim = animRef.current;

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      if (!s.enabled) {
        return;
      }

      const [pr, pg, pb] = hexToRgb01(pal.primary);
      const [sr, sg, sb] = hexToRgb01(pal.secondary);

      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

      gl.uniform2f(uResolution, canvas.width, canvas.height);
      gl.uniform1f(uScale, anim.scale);
      gl.uniform3f(uPrimary, pr, pg, pb);
      gl.uniform3f(uSecondary, sr, sg, sb);
      gl.uniform1f(uAngle, anim.angle);
      gl.uniform1f(uPulsePhase, anim.pulsePhase);
      gl.uniform1f(uThickness, s.thickness);
      gl.uniform1f(uGlowIntensity, s.glowIntensity);
      gl.uniform1f(uBrightness, s.brightness);
      gl.uniform1f(uActiveFade, anim.activeFade);
      gl.uniform1f(uBeatEnergy, s.beatReactive ? anim.pulseEnergy : 0.0);
      gl.uniform1i(uMode, modeToInt(s.mode));

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    const tick = (now: number) => {
      const anim = animRef.current;
      const s = settingsRef.current;
      const playing = isPlayingRef.current;

      if (!s.enabled) {
        anim.rafId = 0;
        anim.lastTs = 0;
        drawFrame();
        return;
      }

      const dt = anim.lastTs > 0 ? Math.min(0.05, Math.max(0.001, (now - anim.lastTs) / 1000)) : 0.016;
      anim.lastTs = now;

      const targetVel = playing ? s.speed : 0.0;
      const targetFade = playing ? 1.0 : 0.32;
      const velRate = playing ? 4.0 : 3.4; // Smooth ~1s pause deceleration
      const fadeRate = playing ? 3.5 : 2.6;

      anim.velocity += (targetVel - anim.velocity) * Math.min(1, dt * velRate);
      if (!playing && anim.velocity < 0.0008) {
        anim.velocity = 0;
      }

      anim.activeFade += (targetFade - anim.activeFade) * Math.min(1, dt * fadeRate);
      anim.angle = (anim.angle + anim.velocity * 0.095 * dt) % 1.0;

      if (playing && s.mode === "pulse") {
        anim.pulsePhase = (anim.pulsePhase + dt * (1.8 * Math.max(0.2, s.speed))) % (Math.PI * 2);
      }

      if (anim.pulseEnergy > 0) {
        anim.pulseEnergy *= Math.exp(-dt / 0.14);
        if (anim.pulseEnergy < 0.0015) {
          anim.pulseEnergy = 0;
        }
      }

      drawFrame();

      const settledIdle =
        !playing &&
        anim.velocity < 0.001 &&
        Math.abs(anim.activeFade - 0.32) < 0.002 &&
        anim.pulseEnergy < 0.002;

      if (settledIdle) {
        anim.activeFade = 0.32;
        anim.velocity = 0;
        anim.pulseEnergy = 0;
        drawFrame();
        anim.rafId = 0;
        anim.lastTs = 0;
        return;
      }

      anim.rafId = requestAnimationFrame(tick);
    };

    const wakeLoop = () => {
      syncCanvasSize();
      if (!settingsRef.current.enabled) {
        if (animRef.current.rafId) {
          cancelAnimationFrame(animRef.current.rafId);
          animRef.current.rafId = 0;
        }
        drawFrame();
        return;
      }
      if (!animRef.current.rafId) {
        animRef.current.lastTs = 0;
        animRef.current.rafId = requestAnimationFrame(tick);
      }
    };

    wakeLoopRef.current = wakeLoop;

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      if (animRef.current.rafId) {
        cancelAnimationFrame(animRef.current.rafId);
        animRef.current.rafId = 0;
      }
      setUseCssFallback(true);
    };

    const resizeObserver = new ResizeObserver(() => {
      syncCanvasSize();
      drawFrame();
      wakeLoop();
    });
    resizeObserver.observe(document.documentElement);
    window.addEventListener("resize", syncCanvasSize);
    canvas.addEventListener("webglcontextlost", handleContextLost);

    syncCanvasSize();
    drawFrame();
    wakeLoop();

    return () => {
      wakeLoopRef.current = () => {};
      if (animRef.current.rafId) {
        cancelAnimationFrame(animRef.current.rafId);
        animRef.current.rafId = 0;
      }
      resizeObserver.disconnect();
      window.removeEventListener("resize", syncCanvasSize);
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      gl.deleteBuffer(quadBuffer);
      gl.deleteProgram(program);
      gl.deleteShader(vert);
      gl.deleteShader(frag);
    };
  }, []);

  if (useCssFallback) {
    if (!settings.enabled) return null;
    const opacity = (isPlaying ? 0.85 : 0.3) * settings.brightness;
    return (
      <div
        aria-hidden="true"
        style={{
          position: "fixed",
          inset: 0,
          pointerEvents: "none",
          zIndex: 40,
          opacity,
          borderRadius: "14px",
          boxShadow: `inset 0 0 ${Math.round(14 + 34 * settings.glowIntensity)}px ${palette.glow}, inset 0 0 0 ${Math.max(1, settings.thickness)}px ${palette.primary}`,
          transition: "opacity 400ms ease",
        }}
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        zIndex: 40,
      }}
    />
  );
}
