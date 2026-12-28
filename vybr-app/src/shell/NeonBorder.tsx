import { type CSSProperties, memo, useEffect, useMemo, useRef } from "react";
import type { AccentPalette, AmbientBorderMode, VybrSettings } from "../types/vybr";
import { usePrefersReducedMotion } from "../styles/styleUtils";

export interface NeonBorderProps {
  settings: VybrSettings;
  palette: AccentPalette;
  isPlaying: boolean;
  pulseTrigger?: string | number;
  trackKey?: string | null;
  isPhraseStart?: boolean;
  chorusActive?: boolean;
}

const DEFAULT_PRIMARY_RGB: Rgb = { r: 255, g: 59, b: 92 }; // #FF3B5C
const DEFAULT_SECONDARY_RGB: Rgb = { r: 255, g: 159, b: 67 }; // #FF9F43
const MAX_FOG_CANVAS_DIM = 240; // ~0.12x–0.2x viewport; bilinear-upscaled => 0 seams, tiny GPU cost
const SMOOTH_CORNER_K_PX = 34; // Smooth-min corner blend removes 45° diagonal crease

interface Rgb {
  r: number;
  g: number;
  b: number;
}

let borderAnglePropRegistered = false;
function ensureBorderAngleProperty(): boolean {
  if (borderAnglePropRegistered) return true;
  if (typeof window === "undefined" || typeof CSS === "undefined") return false;
  const reg = (CSS as unknown as { registerProperty?: (def: unknown) => void })
    .registerProperty;
  if (typeof reg !== "function") return false;
  try {
    reg({
      name: "--vybr-border-angle",
      syntax: "<angle>",
      inherits: false,
      initialValue: "0deg",
    });
    borderAnglePropRegistered = true;
    return true;
  } catch {
    // Already registered (e.g. HMR) counts as available
    borderAnglePropRegistered = true;
    return true;
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function rgbToHsl(rgb: Rgb): [number, number, number] {
  const r = clamp(rgb.r, 0, 255) / 255;
  const g = clamp(rgb.g, 0, 255) / 255;
  const b = clamp(rgb.b, 0, 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;

  if (d === 0) return [0, 0, l];
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return [h, s, l];
}

function hslToRgb(hRaw: number, sRaw: number, lRaw: number): Rgb {
  const h = ((hRaw % 360) + 360) % 360;
  const s = clamp(sRaw, 0, 1);
  const l = clamp(lRaw, 0, 1);
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) {
    r = c;
    g = x;
  } else if (h < 120) {
    r = x;
    g = c;
  } else if (h < 180) {
    g = c;
    b = x;
  } else if (h < 240) {
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }

  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255),
  };
}

/** Normalize hex, rgb()/rgba(), or hsl()/hsla() into explicit [0..255] RGB tuples. */
function normalizeToRgb(input: string | undefined, fallback: Rgb): Rgb {
  if (typeof input !== "string") return { ...fallback };
  const s = input.trim();
  if (!s) return { ...fallback };

  if (s.startsWith("#")) {
    const hex = s.slice(1);
    if (/^[0-9a-fA-F]{3,4}$/.test(hex)) {
      return {
        r: parseInt(hex[0] + hex[0], 16),
        g: parseInt(hex[1] + hex[1], 16),
        b: parseInt(hex[2] + hex[2], 16),
      };
    }
    if (/^[0-9a-fA-F]{6}$/.test(hex) || /^[0-9a-fA-F]{8}$/.test(hex)) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
      };
    }
    return { ...fallback };
  }

  const rgbMatch = s.match(
    /^rgba?\(\s*([+-]?[\d.]+)\s*[, ]\s*([+-]?[\d.]+)\s*[, ]\s*([+-]?[\d.]+)/i,
  );
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return {
        r: Math.round(clamp(r, 0, 255)),
        g: Math.round(clamp(g, 0, 255)),
        b: Math.round(clamp(b, 0, 255)),
      };
    }
    return { ...fallback };
  }

  const hslMatch = s.match(
    /^hsla?\(\s*([+-]?[\d.]+)(?:deg)?\s*[, ]\s*([+-]?[\d.]+)%\s*[, ]\s*([+-]?[\d.]+)%/i,
  );
  if (hslMatch) {
    const h = Number(hslMatch[1]);
    const sat = Number(hslMatch[2]) / 100;
    const l = Number(hslMatch[3]) / 100;
    if (Number.isFinite(h) && Number.isFinite(sat) && Number.isFinite(l)) {
      return hslToRgb(h, sat, l);
    }
    return { ...fallback };
  }

  return { ...fallback };
}

function rgbaStr(rgb: Rgb, alpha: number): string {
  return `rgba(${Math.round(clamp(rgb.r, 0, 255))}, ${Math.round(clamp(rgb.g, 0, 255))}, ${Math.round(clamp(rgb.b, 0, 255))}, ${clamp(alpha, 0, 1).toFixed(4)})`;
}

function perceivedLuminance(rgb: Rgb): number {
  return (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;
}

/**
 * Enforce a luminance & saturation floor for the inward foggy glow so dark,
 * navy, brown, grey, and B&W covers never disappear into #000000.
 */
function boostForAmbientGlow(rgb: Rgb): Rgb {
  let [h, s, l] = rgbToHsl(rgb);
  l = clamp(l, 0.48, 0.72);

  if (s < 0.22) {
    s = Math.min(s, 0.08);
    l = Math.max(l, 0.58);
  } else if (s < 0.45) {
    s = Math.min(0.62, s + 0.16);
  }

  let boosted = hslToRgb(h, s, l);
  if (perceivedLuminance(boosted) < 0.26) {
    l = Math.min(0.72, l + 0.12);
    boosted = hslToRgb(h, s, l);
  }
  return boosted;
}

function mixTowardWhite(rgb: Rgb, amount: number): Rgb {
  const t = clamp(amount, 0, 1);
  return {
    r: Math.round(rgb.r + (255 - rgb.r) * t),
    g: Math.round(rgb.g + (255 - rgb.g) * t),
    b: Math.round(rgb.b + (255 - rgb.b) * t),
  };
}

function wrap01(s: number): number {
  const m = s % 1;
  return m < 0 ? m + 1 : m;
}

/**
 * Build a seamless 360° multi-stop conic-gradient color stop list.
 * 0deg and 360deg evaluate identically so zero seam ever travels around the edge.
 */
function buildRimStops(
  mode: AmbientBorderMode,
  primary: Rgb,
  secondary: Rgb,
  coreFlash: number,
): string {
  const stepDeg = 18; // 21 smoothly spaced stops wrapping 0deg -> 360deg
  const parts: string[] = [];

  for (let deg = 0; deg <= 360; deg += stepDeg) {
    const rad = (deg * Math.PI) / 180;
    const c = Math.cos(rad);

    if (mode === "comet") {
      const w = Math.pow(0.5 + 0.5 * c, 2.35);
      // Subtle two-tone tail: blend primary toward secondary as the comet fades
      const secMix = (1 - w) * 0.42;
      const base: Rgb = {
        r: Math.round(primary.r * (1 - secMix) + secondary.r * secMix),
        g: Math.round(primary.g * (1 - secMix) + secondary.g * secMix),
        b: Math.round(primary.b * (1 - secMix) + secondary.b * secMix),
      };
      const crest = w > 0.35 ? ((w - 0.35) / 0.65) * (0.48 + coreFlash * 0.32) : 0;
      const col = mixTowardWhite(base, crest);
      const alpha = clamp(w * (0.9 + coreFlash * 0.1), 0, 1);
      parts.push(`${rgbaStr(col, alpha)} ${deg}deg`);
    } else {
      const w1 = c > 0 ? Math.pow(c, 2.0) : 0;
      const w2 = c < 0 ? Math.pow(-c, 2.0) : 0;
      const sum = w1 + w2;
      if (sum < 0.002) {
        parts.push(`${rgbaStr(primary, 0)} ${deg}deg`);
      } else {
        const t1 = w1 / sum;
        const base: Rgb = {
          r: Math.round(primary.r * t1 + secondary.r * (1 - t1)),
          g: Math.round(primary.g * t1 + secondary.g * (1 - t1)),
          b: Math.round(primary.b * t1 + secondary.b * (1 - t1)),
        };
        const w = Math.min(1, sum);
        const crest = w > 0.38 ? ((w - 0.38) / 0.62) * (0.45 + coreFlash * 0.3) : 0;
        const col = mixTowardWhite(base, crest);
        const alpha = clamp(w * (0.9 + coreFlash * 0.1), 0, 1);
        parts.push(`${rgbaStr(col, alpha)} ${deg}deg`);
      }
    }
  }

  return parts.join(", ");
}

export const NeonBorder = memo(function NeonBorder({
  settings,
  palette,
  isPlaying,
  pulseTrigger,
  trackKey = null,
  isPhraseStart = false,
  chorusActive = false,
}: NeonBorderProps) {
  const reducedMotion = usePrefersReducedMotion();
  const useStaticFallback = settings.lightweightMode || reducedMotion;
  const isEnabled = settings.borderMode !== "off";

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rimRef = useRef<HTMLDivElement | null>(null);

  const settingsRef = useRef(settings);
  const paletteRef = useRef(palette);
  const isPlayingRef = useRef(isPlaying);
  const isPhraseStartRef = useRef(isPhraseStart);
  const chorusActiveRef = useRef(chorusActive);
  const useStaticRef = useRef(useStaticFallback);

  settingsRef.current = settings;
  paletteRef.current = palette;
  isPlayingRef.current = isPlaying;
  isPhraseStartRef.current = isPhraseStart;
  chorusActiveRef.current = chorusActive;
  useStaticRef.current = useStaticFallback;

  const prevPulseRef = useRef<string | number | undefined>(pulseTrigger);
  const prevTrackKeyRef = useRef<string | null>(trackKey);
  const lastOnsetPerfRef = useRef<number>(0);

  const animRef = useRef({
    orbitPos: 0.12,
    motionEnergy: isPlaying ? 1.0 : 0.0,
    tempoFactor: 1.0,
    bloomSurge: 0.0,
    coreFlash: 0.0,
    speedKick: 0.0,
    chorusLift: 0.0,
    lastFrameMs: 0,
    rafId: null as number | null,
  });

  const wakeLoopRef = useRef<() => void>(() => {});

  // Zero-backend word-cadence reactivity (strict seek & track-switch guard)
  useEffect(() => {
    const sameTrack = trackKey === prevTrackKeyRef.current;
    const prevTrigger = prevPulseRef.current;
    const triggerStr = pulseTrigger === undefined ? "" : String(pulseTrigger);
    const prevStr = prevTrigger === undefined ? "" : String(prevTrigger);

    prevTrackKeyRef.current = trackKey;
    prevPulseRef.current = pulseTrigger;

    if (!sameTrack) {
      lastOnsetPerfRef.current = 0;
      return;
    }

    if (
      settingsRef.current.borderMode === "off" ||
      settingsRef.current.borderReactivity !== "cadence" ||
      useStaticRef.current ||
      !isPlayingRef.current ||
      !prevStr ||
      !triggerStr ||
      triggerStr === prevStr
    ) {
      return;
    }

    const now = performance.now();
    const anim = animRef.current;
    if (lastOnsetPerfRef.current > 0) {
      const elapsedSec = (now - lastOnsetPerfRef.current) / 1000;
      const delta = clamp(elapsedSec, 0.16, 1.5);
      const instantTempo = clamp(0.55 / delta, 0.7, 1.75);
      anim.tempoFactor = anim.tempoFactor * 0.68 + instantTempo * 0.32;
    }
    lastOnsetPerfRef.current = now;

    const phrase = isPhraseStartRef.current;
    const strength = clamp(settingsRef.current.borderBeatStrength, 0.0, 2.0);
    if (strength <= 0.001) return;
    anim.bloomSurge = Math.min(1.0, anim.bloomSurge + (phrase ? 0.85 : 0.52) * strength);
    anim.coreFlash = Math.min(1.0, anim.coreFlash + (phrase ? 0.95 : 0.72) * strength);
    anim.speedKick = Math.min(0.28, anim.speedKick + (phrase ? 0.14 : 0.09) * strength);

    wakeLoopRef.current();
  }, [pulseTrigger, trackKey]);

  // Wake loop immediately on any setting, color, or play-state change
  useEffect(() => {
    wakeLoopRef.current();
  }, [
    settings.borderMode,
    settings.borderGlow,
    settings.borderThickness,
    settings.borderReactivity,
    settings.borderBeatStrength,
    useStaticFallback,
    palette.primary,
    palette.secondary,
    isPlaying,
    chorusActive,
  ]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const hasRegisteredProp = ensureBorderAngleProperty();

    let viewW = Math.max(1, Math.round(window.innerWidth));
    let viewH = Math.max(1, Math.round(window.innerHeight));
    let fogW = 1;
    let fogH = 1;
    let imgData: ImageData | null = null;
    // Precomputed per-pixel edge distance & angle tables (rebuilt only on resize)
    let edgeDistArr = new Float32Array(0);
    let cosThetaArr = new Float32Array(0);
    let sinThetaArr = new Float32Array(0);
    let ditherArr = new Float32Array(0);

    let cachedPrimary = "";
    let cachedSecondary = "";
    let primaryRimRgb: Rgb = DEFAULT_PRIMARY_RGB;
    let secondaryRimRgb: Rgb = DEFAULT_SECONDARY_RGB;
    let primaryGlowRgb: Rgb = boostForAmbientGlow(DEFAULT_PRIMARY_RGB);
    let secondaryGlowRgb: Rgb = boostForAmbientGlow(DEFAULT_SECONDARY_RGB);

    let cachedRimKey = "";
    let cachedRimStops = "";

    const ensureColors = () => {
      const pRaw = paletteRef.current.primary;
      const sRaw = paletteRef.current.secondary;
      if (pRaw !== cachedPrimary) {
        cachedPrimary = pRaw;
        primaryRimRgb = normalizeToRgb(pRaw, DEFAULT_PRIMARY_RGB);
        primaryGlowRgb = boostForAmbientGlow(primaryRimRgb);
      }
      if (sRaw !== cachedSecondary) {
        cachedSecondary = sRaw;
        secondaryRimRgb = normalizeToRgb(sRaw, DEFAULT_SECONDARY_RGB);
        secondaryGlowRgb = boostForAmbientGlow(secondaryRimRgb);
      }
    };

    const rebuildFieldTables = () => {
      viewW = Math.max(1, Math.round(window.innerWidth));
      viewH = Math.max(1, Math.round(window.innerHeight));

      // Low-res canvas (~0.12x–0.2x viewport) stretched smoothly with hardware bilinear filtering.
      // Mathematically impossible to produce horizontal blocks, discrete patches, or blur-tile seams.
      if (viewW >= viewH) {
        fogW = MAX_FOG_CANVAS_DIM;
        fogH = Math.max(64, Math.round((viewH / viewW) * MAX_FOG_CANVAS_DIM));
      } else {
        fogH = MAX_FOG_CANVAS_DIM;
        fogW = Math.max(64, Math.round((viewW / viewH) * MAX_FOG_CANVAS_DIM));
      }

      canvas.width = fogW;
      canvas.height = fogH;
      imgData = ctx.createImageData(fogW, fogH);

      const count = fogW * fogH;
      edgeDistArr = new Float32Array(count);
      cosThetaArr = new Float32Array(count);
      sinThetaArr = new Float32Array(count);
      ditherArr = new Float32Array(count);

      for (let y = 0; y < fogH; y += 1) {
        const v = (y + 0.5) / fogH;
        const dyPx = Math.min(v, 1 - v) * viewH;
        const ny = v - 0.5;
        const rowOffset = y * fogW;

        for (let x = 0; x < fogW; x += 1) {
          const u = (x + 0.5) / fogW;
          const dxPx = Math.min(u, 1 - u) * viewW;
          const nx = u - 0.5;
          const idx = rowOffset + x;

          // Smooth-min distance to bezel eliminates 45° diagonal corner creases
          const k = SMOOTH_CORNER_K_PX;
          const h = clamp(0.5 + (0.5 * (dyPx - dxPx)) / k, 0, 1);
          const dEdge = dyPx * (1 - h) + dxPx * h - k * h * (1 - h);
          edgeDistArr[idx] = dEdge > 0 ? dEdge : 0;

          // Exact same angle convention as CSS conic-gradient:
          // 0 rad = 12 o'clock (top center), increasing clockwise
          const len = Math.hypot(nx, ny) || 1;
          cosThetaArr[idx] = -ny / len;
          sinThetaArr[idx] = nx / len;

          // Subtle deterministic hash dither (±0.45 LSB) eliminates 8-bit dark gradient banding
          let hash = Math.imul(x + 1, 374761393) + Math.imul(y + 1, 668265263);
          hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
          ditherArr[idx] = (((hash ^ (hash >>> 16)) >>> 0) / 4294967296 - 0.5) * 0.9;
        }
      }
    };

    const drawFrame = () => {
      ensureColors();
      const s = settingsRef.current;
      const rimEl = rimRef.current;

      if (s.borderMode === "off" || useStaticRef.current) {
        ctx.clearRect(0, 0, fogW, fogH);
        return;
      }

      if (!imgData) return;

      const anim = animRef.current;
      const glowScale = clamp(s.borderGlow, 0.2, 1.8);
      const thickness = clamp(s.borderThickness, 0.5, 2.0);
      const angleRad = anim.orbitPos * Math.PI * 2;
      const angleDeg = (anim.orbitPos * 360).toFixed(2);
      const cosA = Math.cos(angleRad);
      const sinA = Math.sin(angleRad);

      // --- Layer B: Continuous Low-Res Bilinear Inward Fog ---
      const pixels = imgData.data;
      const isComet = s.borderMode === "comet";
      // Dual-scale exponential falloff: hugging mid halo + broad soft atmospheric fog
      // Subtle +22% ambient lift during detected choruses (zero strobe, zero blur-tile seams)
      const chorusBoost = 1 + anim.chorusLift * 0.22;
      const midFalloffInv = 1 / (22 * glowScale * (1 + anim.bloomSurge * 0.35 + anim.chorusLift * 0.1));
      const wideFalloffInv = 1 / (68 * glowScale * (1 + anim.bloomSurge * 0.45 + anim.chorusLift * 0.14));
      const intensity = clamp((0.68 + glowScale * 0.32) * chorusBoost, 0.55, 1.65);
      const midPeak = (0.44 + anim.bloomSurge * 0.24) * intensity;
      const widePeak = (0.28 + anim.bloomSurge * 0.18) * intensity;

      const pR = primaryGlowRgb.r;
      const pG = primaryGlowRgb.g;
      const pB = primaryGlowRgb.b;
      const sR = secondaryGlowRgb.r;
      const sG = secondaryGlowRgb.g;
      const sB = secondaryGlowRgb.b;

      const count = fogW * fogH;
      for (let i = 0; i < count; i += 1) {
        const pIdx = i * 4;
        const d = edgeDistArr[i];
        // Fast skip far inside center pitch-black interior
        if (d > 260 * glowScale) {
          pixels[pIdx + 3] = 0;
          continue;
        }

        // cos(theta - angle) = cos(theta)*cos(angle) + sin(theta)*sin(angle)
        const cDiff = cosThetaArr[i] * cosA + sinThetaArr[i] * sinA;
        const fogEnv = Math.exp(-d * midFalloffInv) * midPeak + Math.exp(-d * wideFalloffInv) * widePeak;

        if (isComet) {
          const base = 0.5 + 0.5 * cDiff;
          // Raised-cosine envelope: seamless 360° wrap, lush bright side + calm dark trough
          const w = base * base * Math.sqrt(base);
          const alpha = w * fogEnv;
          const aByte = alpha * 255 + ditherArr[i];
          if (aByte <= 0.5) {
            pixels[pIdx + 3] = 0;
          } else {
            // Subtle two-tone fog gradient blending softly toward secondary along the comet tail
            const secMix = (1 - w) * 0.38;
            pixels[pIdx] = pR * (1 - secMix) + sR * secMix;
            pixels[pIdx + 1] = pG * (1 - secMix) + sG * secMix;
            pixels[pIdx + 2] = pB * (1 - secMix) + sB * secMix;
            pixels[pIdx + 3] = aByte >= 255 ? 255 : aByte;
          }
        } else {
          const w1 = cDiff > 0 ? cDiff * cDiff : 0;
          const w2 = cDiff < 0 ? cDiff * cDiff : 0;
          const wSum = w1 + w2;
          const alpha = wSum * fogEnv;
          const aByte = alpha * 255 + ditherArr[i];
          if (aByte <= 0.5 || wSum <= 0.0001) {
            pixels[pIdx + 3] = 0;
          } else {
            const t1 = w1 / wSum;
            pixels[pIdx] = pR * t1 + sR * (1 - t1);
            pixels[pIdx + 1] = pG * t1 + sG * (1 - t1);
            pixels[pIdx + 2] = pB * t1 + sB * (1 - t1);
            pixels[pIdx + 3] = aByte >= 255 ? 255 : aByte;
          }
        }
      }

      ctx.putImageData(imgData, 0, 0);

      // --- Layer A: Seamless Continuous Multi-Stop Conic-Gradient Perimeter Rim ---
      if (rimEl) {
        const rimPx = clamp(2.4 * thickness + anim.coreFlash * 0.9, 1.2, 6.0);
        const flashBucket = Math.round(anim.coreFlash * 10);
        const rimKey = `${s.borderMode}|${cachedPrimary}|${cachedSecondary}|${flashBucket}`;

        if (rimKey !== cachedRimKey) {
          cachedRimKey = rimKey;
          cachedRimStops = buildRimStops(
            s.borderMode,
            primaryRimRgb,
            secondaryRimRgb,
            flashBucket / 10,
          );
          if (hasRegisteredProp) {
            rimEl.style.background = `conic-gradient(from var(--vybr-border-angle), ${cachedRimStops})`;
          }
        }

        rimEl.style.padding = `${rimPx.toFixed(2)}px`;
        if (hasRegisteredProp) {
          rimEl.style.setProperty("--vybr-border-angle", `${angleDeg}deg`);
        } else {
          rimEl.style.background = `conic-gradient(from ${angleDeg}deg, ${cachedRimStops})`;
        }
      }
    };

    const tick = (now: number) => {
      const anim = animRef.current;
      anim.rafId = null;

      const s = settingsRef.current;
      if (
        s.borderMode === "off" ||
        useStaticRef.current ||
        document.visibilityState === "hidden"
      ) {
        if (s.borderMode === "off" || useStaticRef.current) {
          drawFrame();
        }
        return;
      }

      const dt =
        anim.lastFrameMs > 0
          ? Math.min(0.05, Math.max(0.001, (now - anim.lastFrameMs) / 1000))
          : 0.016;
      anim.lastFrameMs = now;

      const playing = isPlayingRef.current;
      const targetEnergy = playing ? 1.0 : 0.0;
      anim.motionEnergy += (targetEnergy - anim.motionEnergy) * (1 - Math.exp(-3.6 * dt));
      if (!playing && anim.motionEnergy < 0.002) anim.motionEnergy = 0;

      anim.bloomSurge *= Math.exp(-4.2 * dt);
      if (anim.bloomSurge < 0.002) anim.bloomSurge = 0;

      anim.coreFlash *= Math.exp(-6.0 * dt);
      if (anim.coreFlash < 0.002) anim.coreFlash = 0;

      anim.speedKick *= Math.exp(-4.0 * dt);
      if (anim.speedKick < 0.002) anim.speedKick = 0;

      // Smooth chorus lift: ~900ms rise entering hook, ~1200ms gentle release exiting
      const targetChorus = playing && chorusActiveRef.current ? 1.0 : 0.0;
      const chorusRate = targetChorus > anim.chorusLift ? 2.6 : 1.9;
      anim.chorusLift += (targetChorus - anim.chorusLift) * (1 - Math.exp(-chorusRate * dt));
      if (Math.abs(targetChorus - anim.chorusLift) < 0.002) {
        anim.chorusLift = targetChorus;
      }

      const isCalm = s.borderReactivity === "calm";
      const baseSpeed = isCalm ? 0.042 : 0.058 * anim.tempoFactor;
      const liveSpeed = baseSpeed + (isCalm ? 0 : anim.speedKick);
      anim.orbitPos = wrap01(anim.orbitPos + liveSpeed * dt * anim.motionEnergy);

      drawFrame();

      const settledIdle =
        !playing &&
        anim.motionEnergy < 0.002 &&
        anim.bloomSurge < 0.002 &&
        anim.coreFlash < 0.002 &&
        anim.speedKick < 0.002 &&
        anim.chorusLift < 0.002;

      if (settledIdle) {
        anim.lastFrameMs = 0;
        return;
      }

      anim.rafId = window.requestAnimationFrame(tick);
    };

    const wakeLoop = () => {
      if (
        settingsRef.current.borderMode === "off" ||
        useStaticRef.current ||
        document.visibilityState === "hidden"
      ) {
        if (animRef.current.rafId !== null) {
          window.cancelAnimationFrame(animRef.current.rafId);
          animRef.current.rafId = null;
        }
        drawFrame();
        return;
      }
      if (animRef.current.rafId === null) {
        animRef.current.lastFrameMs = performance.now();
        animRef.current.rafId = window.requestAnimationFrame(tick);
      }
    };
    wakeLoopRef.current = wakeLoop;

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (animRef.current.rafId !== null) {
          window.cancelAnimationFrame(animRef.current.rafId);
          animRef.current.rafId = null;
        }
      } else {
        wakeLoop();
      }
    };

    const handleViewportChange = () => {
      rebuildFieldTables();
      drawFrame();
      wakeLoop();
    };

    const ro = new ResizeObserver(handleViewportChange);
    ro.observe(document.documentElement);
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("orientationchange", handleViewportChange);
    window.visualViewport?.addEventListener("resize", handleViewportChange);

    rebuildFieldTables();
    drawFrame();
    wakeLoop();

    return () => {
      wakeLoopRef.current = () => {};
      if (animRef.current.rafId !== null) {
        window.cancelAnimationFrame(animRef.current.rafId);
        animRef.current.rafId = null;
      }
      ro.disconnect();
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("orientationchange", handleViewportChange);
      window.visualViewport?.removeEventListener("resize", handleViewportChange);
    };
  }, []);

  // Lightweight / Reduced-motion static CSS inset edge fog (0% animated blur)
  const staticFogStyle = useMemo<CSSProperties | undefined>(() => {
    if (!isEnabled || !useStaticFallback) return undefined;
    const pRgb = boostForAmbientGlow(
      normalizeToRgb(palette.primary, DEFAULT_PRIMARY_RGB),
    );
    const sRgb = boostForAmbientGlow(
      normalizeToRgb(palette.secondary, DEFAULT_SECONDARY_RGB),
    );
    const glowScale = clamp(settings.borderGlow, 0.2, 1.8);
    const midBlur = Math.round(clamp(28 * glowScale, 16, 48));
    const wideBlur = Math.round(clamp(68 * glowScale, 36, 96));
    const midAlpha = clamp(0.32 * Math.max(0.7, glowScale), 0.18, 0.48);
    const wideAlpha = clamp(0.2 * Math.max(0.7, glowScale), 0.1, 0.34);
    const rimPx = Math.max(1, Math.round(clamp(settings.borderThickness, 0.5, 2.0) * 1.5));
    const wideRgb = settings.borderMode === "dual" ? sRgb : pRgb;

    return {
      position: "fixed",
      inset: 0,
      pointerEvents: "none",
      zIndex: 20,
      transform: "translateZ(0)",
      boxShadow: `inset 0 0 0 ${rimPx}px ${rgbaStr(pRgb, 0.5)}, inset 0 0 ${midBlur}px ${rgbaStr(pRgb, midAlpha)}, inset 0 0 ${wideBlur}px ${rgbaStr(wideRgb, wideAlpha)}`,
    };
  }, [
    isEnabled,
    useStaticFallback,
    palette.primary,
    palette.secondary,
    settings.borderGlow,
    settings.borderThickness,
    settings.borderMode,
  ]);

  const rimMaskStyle: CSSProperties = {
    position: "fixed",
    inset: 0,
    pointerEvents: "none",
    boxSizing: "border-box",
    padding: "2.4px",
    WebkitMask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
    WebkitMaskComposite: "xor",
    mask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
    maskComposite: "exclude",
    display: useStaticFallback ? "none" : "block",
    transform: "translateZ(0)",
  };

  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        pointerEvents: "none",
        zIndex: 20,
        transform: "translateZ(0)",
        display: isEnabled ? "block" : "none",
      }}
    >
      {/* Layer B: Continuous bilinear-filtered inward fog (zero seams, zero blur-tile artifacts) */}
      <canvas
        ref={canvasRef}
        style={{
          position: "fixed",
          inset: 0,
          width: "100%",
          height: "100%",
          pointerEvents: "none",
          imageRendering: "auto",
          display: useStaticFallback ? "none" : "block",
          transform: "translateZ(0)",
        }}
      />
      {/* Layer A: Seamless 21-stop conic-gradient perimeter rim */}
      <div ref={rimRef} style={rimMaskStyle} />
      {staticFogStyle && <div style={staticFogStyle} />}
    </div>
  );
});
