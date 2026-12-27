import { type FC, useEffect, useMemo, useRef, useState } from "react";
import {
  ICON_GRAPHICS,
  resolvePhraseEmojis,
  resolveWordEmoji,
  resolveWordIcon,
} from "../core/iconMap";
import type { RendererProps } from "../types/vybr";
import {
  ensureContrastHex,
  extractWordsSafe,
  usePrefersReducedMotion,
} from "./styleUtils";
import { resolveStyleFont } from "./fontRegistry";
import "./FisheyeVisual.css";

interface FlatWord {
  text: string;
  iconKey?: string;
  emoji: string | null;
  lineIdx: number;
  wordIdx: number;
  key: string;
}

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_tex;
uniform float u_aspect;     // width / height
uniform float u_bulge;      // subtle, clean optical bulge: 0.24 (0.10 in Lightweight Mode)

void main() {
  vec2 p = v_uv * 2.0 - 1.0;
  p.x *= u_aspect;
  float r = length(p);
  float maxR = length(vec2(u_aspect, 1.0));
  float rn = clamp(r / maxR, 0.0, 1.0);

  // Smooth Brown-Conrady polynomial: uniform ~1.31x zoom at center (ZERO letter ballooning),
  // gentle convex dome curvature toward top/bottom words, strictly bounded within [0, 1].
  float factor = 1.0 - u_bulge * (1.0 - rn * rn);
  vec2 q = p * factor;
  q.x /= u_aspect;
  vec2 uv = q * 0.5 + 0.5;

  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    gl_FragColor = vec4(0.0);
    return;
  }
  gl_FragColor = texture2D(u_tex, uv);
}
`;

const SCROLL_DURATION_MS = 205;
const EMOJI_FONT =
  '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';

function easeOutCubic(t: number): number {
  const k = 1 - Math.max(0, Math.min(1, t));
  return 1 - k * k * k;
}

function parseHexRgb(hex: string): [number, number, number] {
  const cleaned = (hex || "").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return [
      parseInt(cleaned[0] + cleaned[0], 16),
      parseInt(cleaned[1] + cleaned[1], 16),
      parseInt(cleaned[2] + cleaned[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return [
      parseInt(cleaned.slice(0, 2), 16),
      parseInt(cleaned.slice(2, 4), 16),
      parseInt(cleaned.slice(4, 6), 16),
    ];
  }
  return [255, 255, 255];
}

function lerpColor(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): string {
  const k = Math.max(0, Math.min(1, t));
  const r = Math.round(a[0] + (b[0] - a[0]) * k);
  const g = Math.round(a[1] + (b[1] - a[1]) * k);
  const bl = Math.round(a[2] + (b[2] - a[2]) * k);
  return `rgb(${r}, ${g}, ${bl})`;
}

function adjustRgbLightness(
  rgb: [number, number, number],
  delta: number,
): string {
  // delta > 0 lifts toward white (+16% = 0.16), delta < 0 darkens toward black
  const [r, g, b] = rgb;
  if (delta >= 0) {
    return `rgb(${Math.round(r + (255 - r) * delta)}, ${Math.round(g + (255 - g) * delta)}, ${Math.round(b + (255 - b) * delta)})`;
  }
  const f = 1 + delta;
  return `rgb(${Math.round(r * f)}, ${Math.round(g * f)}, ${Math.round(b * f)})`;
}

function drawMonochromeIcon(
  ctx: CanvasRenderingContext2D,
  iconId: keyof typeof ICON_GRAPHICS,
  cx: number,
  cy: number,
  size: number,
  color: string,
): void {
  const spec = ICON_GRAPHICS[iconId];
  if (!spec) return;
  const s = size / 24;
  ctx.save();
  ctx.translate(cx - size * 0.5, cy - size * 0.5);
  ctx.scale(s, s);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.1;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.fillStyle = "none";

  if (spec.paths) {
    for (const d of spec.paths) {
      ctx.stroke(new Path2D(d));
    }
  }
  if (spec.circles) {
    for (const c of spec.circles) {
      ctx.beginPath();
      ctx.arc(c.cx, c.cy, c.r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  if (spec.lines) {
    for (const l of spec.lines) {
      ctx.beginPath();
      ctx.moveTo(l.x1, l.y1);
      ctx.lineTo(l.x2, l.y2);
      ctx.stroke();
    }
  }
  if (spec.polylines) {
    for (const pts of spec.polylines) {
      const nums = pts
        .trim()
        .split(/[\s,]+/)
        .map(Number);
      if (nums.length >= 4) {
        ctx.beginPath();
        ctx.moveTo(nums[0], nums[1]);
        for (let i = 2; i < nums.length; i += 2) {
          ctx.lineTo(nums[i], nums[i + 1]);
        }
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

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
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

interface GlResources {
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  buffer: WebGLBuffer;
  texture: WebGLTexture;
  uTex: WebGLUniformLocation | null;
  uAspect: WebGLUniformLocation | null;
  uBulge: WebGLUniformLocation | null;
}

function initWebGL(canvas: HTMLCanvasElement): GlResources | null {
  const gl = canvas.getContext("webgl", {
    alpha: false,
    antialias: true,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
  });
  if (!gl) return null;

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const buffer = gl.createBuffer();
  const texture = gl.createTexture();
  if (!buffer || !texture) {
    if (buffer) gl.deleteBuffer(buffer);
    if (texture) gl.deleteTexture(texture);
    gl.deleteProgram(program);
    return null;
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW,
  );

  const aPos = gl.getAttribLocation(program, "a_pos");
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  gl.useProgram(program);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  return {
    gl,
    program,
    buffer,
    texture,
    uTex: gl.getUniformLocation(program, "u_tex"),
    uAspect: gl.getUniformLocation(program, "u_aspect"),
    uBulge: gl.getUniformLocation(program, "u_bulge"),
  };
}

export const FisheyeVisual: FC<RendererProps> = ({
  videoId,
  currentTime,
  isPlaying,
  lines,
  activeLineIndex,
  activeWordIndex,
  palette,
  settings,
}) => {
  const prefersReduced = usePrefersReducedMotion();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const glResRef = useRef<GlResources | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const sizeRef = useRef({ width: 1280, height: 720, dpr: 1 });
  const lastDrawSigRef = useRef("");
  const rafRef = useRef<number | null>(null);
  const animStateRef = useRef<{
    videoId: string | null;
    fromPos: number;
    toPos: number;
    startMs: number;
    currentPos: number;
    animating: boolean;
  }>({
    videoId: null,
    fromPos: -1,
    toPos: -1,
    startMs: 0,
    currentPos: -1,
    animating: false,
  });

  // Flatten all words across the track with contextual + direct Hinglish/English icons
  const { flatWords, lineWordOffsets } = useMemo(() => {
    const out: FlatWord[] = [];
    const offsets: number[] = [];

    for (let lIdx = 0; lIdx < lines.length; lIdx += 1) {
      offsets.push(out.length);
      const ws = extractWordsSafe(lines[lIdx]);
      if (ws.length === 0) continue;

      const phraseEmojis = resolvePhraseEmojis(
        ws.map((w) => ({
          text: w.text,
          lineIdx: lIdx,
          explicitIconKey: w.iconKey,
        })),
      );

      for (let wIdx = 0; wIdx < ws.length; wIdx += 1) {
        const w = ws[wIdx];
        const emoji =
          phraseEmojis[wIdx] ?? resolveWordEmoji(w.text, w.iconKey) ?? null;
        out.push({
          text: w.text,
          iconKey: w.iconKey,
          emoji,
          lineIdx: lIdx,
          wordIdx: wIdx,
          key: `${videoId ?? "d"}-${lIdx}-${wIdx}`,
        });
      }
    }

    return { flatWords: out, lineWordOffsets: offsets };
  }, [lines, videoId]);

  // Resolve current global word index (seek-safe)
  const targetFlatIdx = useMemo(() => {
    if (flatWords.length === 0 || lines.length === 0) return -1;

    let displayLineIdx = activeLineIndex;
    if (displayLineIdx < 0) {
      for (let i = lines.length - 1; i >= 0; i -= 1) {
        if (lines[i].startTime <= currentTime) {
          displayLineIdx = i;
          break;
        }
      }
    }
    if (displayLineIdx < 0 || displayLineIdx >= lines.length) return -1;

    const line = lines[displayLineIdx];
    const ws = extractWordsSafe(line);
    if (ws.length === 0) return Math.max(0, lineWordOffsets[displayLineIdx] - 1);

    const hasNativeWords = line.words.length > 0;
    const clampedIdx =
      activeLineIndex >= 0 && hasNativeWords && activeWordIndex >= 0
        ? Math.min(activeWordIndex, ws.length - 1)
        : Math.max(0, ws.length - 1);

    return Math.min(
      flatWords.length - 1,
      lineWordOffsets[displayLineIdx] + clampedIdx,
    );
  }, [activeLineIndex, activeWordIndex, currentTime, flatWords.length, lineWordOffsets, lines]);

  // Keep latest render inputs in refs so rAF never re-subscribes
  const renderDataRef = useRef({
    flatWords,
    targetFlatIdx,
    palette,
    settings,
    prefersReduced,
    isPlaying,
  });
  renderDataRef.current = {
    flatWords,
    targetFlatIdx,
    palette,
    settings,
    prefersReduced,
    isPlaying,
  };

  // Stage 1 + Stage 2 renderer (single crisp frame)
  const drawFrameRef = useRef<(visualPos: number) => void>(() => {});
  drawFrameRef.current = (visualPos: number) => {
    const res = glResRef.current;
    const offscreen = offscreenRef.current;
    if (!res || !offscreen) return;

    const { width, height, dpr } = sizeRef.current;
    if (width <= 1 || height <= 1) return;

    const ctx = offscreen.getContext("2d");
    if (!ctx) return;

    const {
      flatWords: words,
      palette: pal,
      settings: cfg,
      prefersReduced: reduced,
    } = renderDataRef.current;

    const pxW = offscreen.width;
    const pxH = offscreen.height;
    const stCheck = animStateRef.current;
    // Skip redundant canvas redraw & WebGL texImage2D uploads on identical static frames
    if (!stCheck.animating) {
      const drawSig = `${visualPos.toFixed(4)}|${pxW}x${pxH}|${words.length}|${words[Math.max(0, Math.round(visualPos))]?.text ?? ""}|${pal.primary}|${pal.secondary}|${cfg.textScale}|${cfg.fontFamily}|${reduced ? 1 : 0}`;
      if (drawSig === lastDrawSigRef.current) {
        return;
      }
      lastDrawSigRef.current = drawSig;
    } else {
      lastDrawSigRef.current = "";
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    if (words.length > 0 && visualPos >= 0) {
      const centerIdx = Math.round(visualPos);
      // Calibrated for smooth Brown-Conrady lens so 3-word stack fills viewport cleanly
      const baseFocalSize = Math.max(
        28,
        Math.min(height * 0.148, width * 0.105) * (cfg.textScale || 1),
      );
      const rowPitch = baseFocalSize * 0.9;
      const maxRowWidth = Math.min(width * 0.44, width - 48);

      const activeRgb = parseHexRgb(ensureContrastHex(pal.primary));
      const secondaryRgb = parseHexRgb(ensureContrastHex(pal.secondary));
      const upcomingRgb: [number, number, number] = [232, 232, 242];

      const fontStack = resolveStyleFont("fisheye", cfg.fontFamily);
      const hasLetterSpacing = "letterSpacing" in ctx;
      const hasFilter = "filter" in ctx;

      // Subtle forward Z-pop scale curve on word arrival (0.95 -> 1.03 -> 1.0 over ~180ms)
      const st = animStateRef.current;
      let popScale = 1.0;
      if (!reduced && st.animating) {
        const popT = Math.min(1, (performance.now() - st.startMs) / 180);
        if (popT < 0.55) {
          const u = popT / 0.55;
          popScale = 0.95 + (1.03 - 0.95) * (1 - (1 - u) * (1 - u));
        } else {
          const u = (popT - 0.55) / 0.45;
          popScale = 1.03 + (1.0 - 1.03) * (1 - (1 - u) * (1 - u));
        }
      }

      ctx.textAlign = "left";
      ctx.textBaseline = "middle";

      // Sort indices so recessed surrounding words draw first and focal word renders on top
      const drawIndices: number[] = [];
      for (let idx = centerIdx - 2; idx <= centerIdx + 2; idx += 1) {
        if (idx >= 0 && idx < words.length) drawIndices.push(idx);
      }
      drawIndices.sort((a, b) => Math.abs(b - visualPos) - Math.abs(a - visualPos));

      for (const idx of drawIndices) {
        const item = words[idx];
        const rel = idx - visualPos; // 0 = center, -1 = above (sung), +1 = below (upcoming)
        const absRel = Math.abs(rel);
        if (absRel > 1.98) continue;

        const isFocal = absRel < 0.45;

        // Smooth scale curve: 1.0 at center -> 0.68 at adjacent slots -> 0.48 at exit
        let sizeFactor =
          absRel <= 1
            ? 1 - absRel * 0.32
            : Math.max(0.42, 0.68 - (absRel - 1) * 0.24);
        if (isFocal) {
          sizeFactor *= popScale;
        }

        // Depth-separated opacity: 1.0 focal, 0.40 sung, 0.48 upcoming
        let alpha: number;
        if (absRel <= 1) {
          const edgeAlpha = rel < 0 ? 0.4 : 0.48;
          alpha = 1 - absRel * (1 - edgeAlpha);
        } else {
          const edgeAlpha = rel < 0 ? 0.4 : 0.48;
          alpha = Math.max(0, edgeAlpha * (1 - (absRel - 1) * 1.08));
        }
        if (alpha <= 0.01) continue;

        // Smooth color handoff: secondary (sung) <-> active (center) <-> cool body (upcoming)
        const colorRgb =
          rel < 0
            ? lerpColor(activeRgb, secondaryRgb, Math.min(1, absRel))
            : lerpColor(activeRgb, upcomingRgb, Math.min(1, absRel));

        let fontSize = baseFocalSize * sizeFactor;
        const weight = isFocal ? 900 : 800;
        ctx.font = `${weight} ${fontSize}px ${fontStack}`;
        if (hasLetterSpacing) {
          (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
            `${(-0.035 * fontSize).toFixed(2)}px`;
        }

        const iconId = !item.emoji
          ? resolveWordIcon(item.text, item.iconKey)
          : null;
        const hasIcon = Boolean(item.emoji || iconId);
        const iconRatio = 0.8;
        const gapRatio = 0.2;

        const wordMetrics = ctx.measureText(item.text);
        let textW = wordMetrics.width;
        let iconW = hasIcon ? fontSize * iconRatio : 0;
        let gapW = hasIcon ? fontSize * gapRatio : 0;
        let totalW = textW + iconW + gapW;

        // Auto-fit long words horizontally so nothing clips through the lens
        if (totalW > maxRowWidth && totalW > 0) {
          const fit = maxRowWidth / totalW;
          fontSize *= fit;
          ctx.font = `${weight} ${fontSize}px ${fontStack}`;
          if (hasLetterSpacing) {
            (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
              `${(-0.035 * fontSize).toFixed(2)}px`;
          }
          textW = ctx.measureText(item.text).width;
          iconW = hasIcon ? fontSize * iconRatio : 0;
          gapW = hasIcon ? fontSize * gapRatio : 0;
          totalW = textW + iconW + gapW;
        }

        const y = height * 0.5 + rel * rowPitch;
        const startX = width * 0.5 - totalW * 0.5;
        const iconOnLeft = item.wordIdx % 2 === 0;

        ctx.save();
        ctx.globalAlpha = alpha;

        const textX = hasIcon && iconOnLeft ? startX + iconW + gapW : startX;
        const iconCenterX = iconOnLeft
          ? startX + iconW * 0.5
          : startX + textW + gapW + iconW * 0.5;

        if (isFocal) {
          // Ensure razor-sharp edges on the focal word
          if (hasFilter) ctx.filter = "none";

          const stepCount = reduced ? 2 : 5;
          const stepUnit = Math.max(0.85, fontSize / 72);

          // 1. Layered 3D extrusion + grounded ambient shadow on the deepest back slice
          for (let s = stepCount; s >= 1; s -= 1) {
            const dy = s * stepUnit;
            const depthRatio = s / stepCount; // 1 = furthest back, 0 = front
            const brightness = 0.35 + (1 - depthRatio) * 0.2; // 35% - 55% brightness
            const backAlpha = alpha * (0.62 + (1 - depthRatio) * 0.32);

            ctx.save();
            ctx.globalAlpha = backAlpha;
            if (s === stepCount) {
              ctx.shadowColor = "rgba(0, 0, 0, 0.78)";
              ctx.shadowBlur = reduced ? 8 : 22;
              ctx.shadowOffsetX = 0;
              ctx.shadowOffsetY = reduced ? 4 : 10;
            } else {
              ctx.shadowBlur = 0;
              ctx.shadowOffsetY = 0;
            }
            ctx.fillStyle = `rgb(${Math.round(activeRgb[0] * brightness)}, ${Math.round(activeRgb[1] * brightness)}, ${Math.round(activeRgb[2] * brightness)})`;
            ctx.fillText(item.text, textX, y + dy);
            ctx.restore();
          }

          // 2. Top-lit sculptural front face (vertical gradient: +16% top -> base -> -12% bottom)
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
          const grad = ctx.createLinearGradient(
            0,
            y - fontSize * 0.48,
            0,
            y + fontSize * 0.48,
          );
          grad.addColorStop(0, adjustRgbLightness(activeRgb, 0.16));
          grad.addColorStop(0.5, `rgb(${activeRgb[0]}, ${activeRgb[1]}, ${activeRgb[2]})`);
          grad.addColorStop(1, adjustRgbLightness(activeRgb, -0.12));
          ctx.fillStyle = grad;
          ctx.fillText(item.text, textX, y);
        } else {
          // 3. Recessed surrounding words with subtle depth-of-field blur (disabled in reduced motion)
          if (hasFilter) {
            ctx.filter = reduced ? "none" : "blur(1.4px)";
          }
          ctx.fillStyle = colorRgb;
          ctx.fillText(item.text, textX, y);
        }

        if (hasIcon) {
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
          if (item.emoji) {
            ctx.font = `${Math.round(fontSize * iconRatio)}px ${EMOJI_FONT}`;
            if (hasLetterSpacing) {
              (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0px";
            }
            ctx.textAlign = "center";
            ctx.fillText(item.emoji, iconCenterX, y + fontSize * 0.03);
            ctx.textAlign = "left";
          } else if (iconId) {
            drawMonochromeIcon(
              ctx,
              iconId,
              iconCenterX,
              y,
              fontSize * iconRatio,
              isFocal ? adjustRgbLightness(activeRgb, 0.12) : colorRgb,
            );
          }
        }

        ctx.restore();
      }
      if (hasFilter) ctx.filter = "none";
    }

    // Stage 2: Upload offscreen canvas to WebGL & run smooth Brown-Conrady lens shader
    const { gl, texture, uTex, uAspect, uBulge } = res;
    gl.viewport(0, 0, pxW, pxH);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, offscreen);

    gl.uniform1i(uTex, 0);
    gl.uniform1f(uAspect, width / height);
    gl.uniform1f(uBulge, reduced ? 0.1 : 0.24);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  // Stop any running rAF loop
  const stopLoop = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    animStateRef.current.animating = false;
  };

  // Start a smooth scroll animation only while transitioning
  const startLoop = () => {
    if (rafRef.current !== null || document.visibilityState === "hidden") return;
    const tick = (now: number) => {
      rafRef.current = null;
      if (document.visibilityState === "hidden") {
        animStateRef.current.animating = false;
        return;
      }
      const st = animStateRef.current;
      const elapsed = now - st.startMs;
      const t = Math.min(1, elapsed / SCROLL_DURATION_MS);
      const eased = easeOutCubic(t);
      st.currentPos = st.fromPos + (st.toPos - st.fromPos) * eased;
      drawFrameRef.current(st.currentPos);

      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        st.currentPos = st.toPos;
        st.animating = false;
      }
    };
    animStateRef.current.animating = true;
    rafRef.current = requestAnimationFrame(tick);
  };

  // Initialize WebGL + offscreen canvas + ResizeObserver + visibility listener
  useEffect(() => {
    const stage = stageRef.current;
    const glCanvas = glCanvasRef.current;
    if (!stage || !glCanvas) return;

    const offscreen = document.createElement("canvas");
    offscreenRef.current = offscreen;

    const res = initWebGL(glCanvas);
    if (!res) {
      setWebglFailed(true);
      return;
    }
    glResRef.current = res;

    const syncSize = () => {
      const rect = stage.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      sizeRef.current = { width, height, dpr };

      const pxW = Math.round(width * dpr);
      const pxH = Math.round(height * dpr);
      if (glCanvas.width !== pxW || glCanvas.height !== pxH) {
        glCanvas.width = pxW;
        glCanvas.height = pxH;
      }
      if (offscreen.width !== pxW || offscreen.height !== pxH) {
        offscreen.width = pxW;
        offscreen.height = pxH;
      }
      drawFrameRef.current(animStateRef.current.currentPos);
    };

    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(stage);

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        stopLoop();
      } else {
        drawFrameRef.current(animStateRef.current.currentPos);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    // Trigger immediate re-measure & redraw once any newly selected bundled font finishes loading
    let alive = true;
    const onFontsLoaded = () => {
      if (alive) {
        lastDrawSigRef.current = "";
        drawFrameRef.current(animStateRef.current.currentPos);
      }
    };
    document.fonts?.ready?.then(onFontsLoaded);
    document.fonts?.addEventListener?.("loadingdone", onFontsLoaded);

    return () => {
      alive = false;
      lastDrawSigRef.current = "";
      stopLoop();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      document.fonts?.removeEventListener?.("loadingdone", onFontsLoaded);
      const current = glResRef.current;
      if (current) {
        current.gl.deleteTexture(current.texture);
        current.gl.deleteBuffer(current.buffer);
        current.gl.deleteProgram(current.program);
        glResRef.current = null;
      }
      offscreenRef.current = null;
    };
  }, []);

  // Drive scroll-through-lens transitions on word changes, seeks, palette/settings updates
  useEffect(() => {
    if (webglFailed) return;
    const st = animStateRef.current;

    // Track switch or empty state -> snap immediately
    if (st.videoId !== videoId || targetFlatIdx < 0) {
      stopLoop();
      st.videoId = videoId;
      st.fromPos = targetFlatIdx;
      st.toPos = targetFlatIdx;
      st.currentPos = targetFlatIdx;
      drawFrameRef.current(targetFlatIdx);
      return;
    }

    const delta = targetFlatIdx - st.currentPos;
    const isLargeSeek = Math.abs(delta) > 2.2 || st.currentPos < 0;

    if (prefersReduced || !isPlaying || isLargeSeek || document.visibilityState === "hidden") {
      stopLoop();
      st.fromPos = targetFlatIdx;
      st.toPos = targetFlatIdx;
      st.currentPos = targetFlatIdx;
      drawFrameRef.current(targetFlatIdx);
      return;
    }

    if (Math.abs(targetFlatIdx - st.toPos) > 0.001) {
      st.fromPos = st.currentPos;
      st.toPos = targetFlatIdx;
      st.startMs = performance.now();
      startLoop();
    } else if (!st.animating) {
      // Repaint for palette / textScale / font changes while settled
      drawFrameRef.current(st.currentPos);
    }
  }, [
    videoId,
    targetFlatIdx,
    isPlaying,
    prefersReduced,
    palette.primary,
    palette.secondary,
    settings.fontFamily,
    settings.textScale,
    webglFailed,
  ]);

  // Clean SVG fallback if WebGL is unavailable
  if (webglFailed) {
    const activeItem = targetFlatIdx >= 0 ? flatWords[targetFlatIdx] : null;
    const prevItem = targetFlatIdx > 0 ? flatWords[targetFlatIdx - 1] : null;
    const nextItem =
      targetFlatIdx >= 0 && targetFlatIdx + 1 < flatWords.length
        ? flatWords[targetFlatIdx + 1]
        : null;
    const activeColor = ensureContrastHex(palette.primary);
    const secondaryColor = ensureContrastHex(palette.secondary);

    return (
      <div
        className="vybr-fisheye-stage vybr-fisheye-stage--fallback"
        style={{ fontFamily: resolveStyleFont("fisheye", settings.fontFamily) }}
      >
        <svg className="vybr-fisheye-svg-defs" width="0" height="0" aria-hidden="true">
          <defs>
            <filter id="vybr-fisheye-fallback" x="-15%" y="-15%" width="130%" height="130%">
              <feTurbulence type="fractalNoise" baseFrequency="0.008" numOctaves="1" result="warp" />
              <feDisplacementMap in="SourceGraphic" in2="warp" scale="16" xChannelSelector="R" yChannelSelector="G" />
            </filter>
          </defs>
        </svg>
        <div
          className="vybr-fisheye-fallback-stack"
          style={{
            filter: prefersReduced ? "none" : "url(#vybr-fisheye-fallback)",
            transform: `scale(${settings.textScale || 1})`,
          }}
        >
          <div className="vybr-fisheye-fb-row vybr-fisheye-fb-row--prev" style={{ color: secondaryColor }}>
            {prevItem ? `${prevItem.emoji ? `${prevItem.emoji} ` : ""}${prevItem.text}` : "\u00a0"}
          </div>
          <div className="vybr-fisheye-fb-row vybr-fisheye-fb-row--center" style={{ color: activeColor }}>
            {activeItem ? `${activeItem.emoji ? `${activeItem.emoji} ` : ""}${activeItem.text}` : "\u00a0"}
          </div>
          <div className="vybr-fisheye-fb-row vybr-fisheye-fb-row--next">
            {nextItem ? `${nextItem.emoji ? `${nextItem.emoji} ` : ""}${nextItem.text}` : "\u00a0"}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={stageRef} className="vybr-fisheye-stage">
      <canvas ref={glCanvasRef} className="vybr-fisheye-canvas" />
    </div>
  );
};
