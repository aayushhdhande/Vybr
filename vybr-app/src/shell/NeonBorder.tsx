import { useEffect, useRef } from "react";
import type { AccentPalette, VybrSettings } from "../types/vybr";

export interface NeonBorderProps {
  settings: VybrSettings;
  palette: AccentPalette;
  isPlaying: boolean;
  pulseTrigger?: string | number;
  trackKey?: string | null;
  isPhraseStart?: boolean;
}

const BLOOM_SPRITE_SIZE = 128;
const BLOOM_SAMPLES = 26;
const RIM_SEGMENTS = 48;
const DPR_CAP = 1.5;

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function parseHexRgb(hex: string): Rgb {
  if (typeof hex !== "string") return { r: 255, g: 42, b: 60 };
  const cleaned = hex.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return {
      r: parseInt(cleaned[0] + cleaned[0], 16),
      g: parseInt(cleaned[1] + cleaned[1], 16),
      b: parseInt(cleaned[2] + cleaned[2], 16),
    };
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return {
      r: parseInt(cleaned.slice(0, 2), 16),
      g: parseInt(cleaned.slice(2, 4), 16),
      b: parseInt(cleaned.slice(4, 6), 16),
    };
  }
  return { r: 255, g: 42, b: 60 };
}

function blendTowardWhite(rgb: Rgb, amount: number): string {
  const t = clamp(amount, 0, 1);
  const r = Math.round(rgb.r + (255 - rgb.r) * t);
  const g = Math.round(rgb.g + (255 - rgb.g) * t);
  const b = Math.round(rgb.b + (255 - rgb.b) * t);
  return `rgb(${r}, ${g}, ${b})`;
}

/** 5-stop smooth Gaussian falloff radial glow sprite (zero hard edge, zero whiteout). */
function createBloomSprite(rgb: Rgb): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = BLOOM_SPRITE_SIZE;
  canvas.height = BLOOM_SPRITE_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const half = BLOOM_SPRITE_SIZE * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.55)`);
  grad.addColorStop(0.24, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.30)`);
  grad.addColorStop(0.5, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.12)`);
  grad.addColorStop(0.76, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.03)`);
  grad.addColorStop(1.0, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.0)`);

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, BLOOM_SPRITE_SIZE, BLOOM_SPRITE_SIZE);
  return canvas;
}

function wrap01(s: number): number {
  const m = s % 1;
  return m < 0 ? m + 1 : m;
}

function getPerimeterPoint(
  sRaw: number,
  width: number,
  height: number,
  inset: number,
): { x: number; y: number } {
  const s = wrap01(sRaw);
  const perim = Math.max(1, 2 * (width + height));
  const dist = s * perim;
  const left = inset;
  const top = inset;
  const right = Math.max(inset, width - inset);
  const bottom = Math.max(inset, height - inset);

  if (dist <= width) {
    // Top edge: TL -> TR
    const t = width > 0 ? dist / width : 0;
    return { x: left + (right - left) * t, y: top };
  }
  if (dist <= width + height) {
    // Right edge: TR -> BR
    const t = height > 0 ? (dist - width) / height : 0;
    return { x: right, y: top + (bottom - top) * t };
  }
  if (dist <= 2 * width + height) {
    // Bottom edge: BR -> BL
    const t = width > 0 ? (dist - width - height) / width : 0;
    return { x: right - (right - left) * t, y: bottom };
  }
  // Left edge: BL -> TL
  const t = height > 0 ? (dist - 2 * width - height) / height : 0;
  return { x: left, y: bottom - (bottom - top) * t };
}

function distToNearestCornerPx(
  x: number,
  y: number,
  width: number,
  height: number,
): number {
  const dx = Math.min(x, Math.max(0, width - x));
  const dy = Math.min(y, Math.max(0, height - y));
  return Math.hypot(dx, dy);
}

/** Collect any corner fractions strictly inside the forward wrapped arc (s0 -> s1). */
function getCrossedCornerFractions(
  s0Raw: number,
  span: number,
  corners: readonly number[],
): number[] {
  const s0 = wrap01(s0Raw);
  const crossed: number[] = [];
  for (let i = 0; i < corners.length; i += 1) {
    const c = corners[i];
    const rel = wrap01(c - s0);
    if (rel > 0.0001 && rel < span - 0.0001) {
      crossed.push(rel);
    }
  }
  if (crossed.length > 1) crossed.sort((a, b) => a - b);
  return crossed;
}

export function NeonBorder({
  settings,
  palette,
  isPlaying,
  pulseTrigger,
  trackKey = null,
  isPhraseStart = false,
}: NeonBorderProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const settingsRef = useRef(settings);
  const paletteRef = useRef(palette);
  const isPlayingRef = useRef(isPlaying);
  const isPhraseStartRef = useRef(isPhraseStart);

  settingsRef.current = settings;
  paletteRef.current = palette;
  isPlayingRef.current = isPlaying;
  isPhraseStartRef.current = isPhraseStart;

  const prevPulseRef = useRef<string | number | undefined>(pulseTrigger);
  const prevTrackKeyRef = useRef<string | null>(trackKey);
  const lastOnsetPerfRef = useRef<number>(0);

  // Imperative continuous animation state (zero React setState inside rAF)
  const animRef = useRef({
    orbitPos: 0.08,
    motionEnergy: isPlaying ? 1.0 : 0.0,
    tempoFactor: 1.0,
    bloomSurge: 0.0,
    coreFlash: 0.0,
    speedKick: 0.0,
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
    anim.bloomSurge = Math.min(1.0, anim.bloomSurge + (phrase ? 0.88 : 0.56) * strength);
    anim.coreFlash = Math.min(1.0, anim.coreFlash + (phrase ? 1.0 : 0.78) * strength);
    anim.speedKick = Math.min(0.28, anim.speedKick + (phrase ? 0.14 : 0.095) * strength);

    wakeLoopRef.current();
  }, [pulseTrigger, trackKey]);

  // Wake rAF immediately on palette, slider, mode, or play/pause changes
  useEffect(() => {
    wakeLoopRef.current();
  }, [
    settings.borderMode,
    settings.borderGlow,
    settings.borderThickness,
    settings.borderReactivity,
    palette.primary,
    palette.secondary,
    isPlaying,
  ]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    let width = Math.max(1, Math.round(window.innerWidth));
    let height = Math.max(1, Math.round(window.innerHeight));
    let dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);

    let cachedPrimary = paletteRef.current.primary;
    let cachedSecondary = paletteRef.current.secondary;
    let primaryRgb = parseHexRgb(cachedPrimary);
    let secondaryRgb = parseHexRgb(cachedSecondary);
    let primarySprite = createBloomSprite(primaryRgb);
    let secondarySprite = createBloomSprite(secondaryRgb);

    const ensureSprites = () => {
      const pHex = paletteRef.current.primary;
      const sHex = paletteRef.current.secondary;
      if (pHex !== cachedPrimary) {
        cachedPrimary = pHex;
        primaryRgb = parseHexRgb(pHex);
        primarySprite = createBloomSprite(primaryRgb);
      }
      if (sHex !== cachedSecondary) {
        cachedSecondary = sHex;
        secondaryRgb = parseHexRgb(sHex);
        secondarySprite = createBloomSprite(secondaryRgb);
      }
    };

    const syncCanvasSize = () => {
      width = Math.max(1, Math.round(window.innerWidth));
      height = Math.max(1, Math.round(window.innerHeight));
      dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };

    const drawArc = (
      startFrac: number,
      arcSpan: number,
      rgb: Rgb,
      sprite: HTMLCanvasElement,
      corners: readonly number[],
      bloomRadius: number,
      thickness: number,
      bloomSurge: number,
      coreFlash: number,
    ) => {
      // Layer 2: Wide inward diffusion bloom (drawn first, 'screen' avoids whiteout fog)
      ctx.globalCompositeOperation = "screen";
      const size = bloomRadius * 2;
      const cornerThresh = bloomRadius * 0.45;

      for (let i = 0; i < BLOOM_SAMPLES; i += 1) {
        const t = BLOOM_SAMPLES > 1 ? i / (BLOOM_SAMPLES - 1) : 0.5;
        const weight = Math.pow(Math.sin(t * Math.PI), 1.65);
        if (weight <= 0.015) continue;

        const pt = getPerimeterPoint(startFrac + t * arcSpan, width, height, 0);
        const cornerDist = distToNearestCornerPx(pt.x, pt.y, width, height);
        const cornerAtten = cornerDist < cornerThresh ? 0.72 : 1.0;

        ctx.globalAlpha = clamp(
          weight * (0.26 + bloomSurge * 0.36) * cornerAtten,
          0,
          0.95,
        );
        ctx.drawImage(sprite, pt.x - bloomRadius, pt.y - bloomRadius, size, size);
      }

      // Layer 1: Corner-exact incandescent outer rim (drawn second)
      ctx.globalCompositeOperation = "source-over";
      ctx.lineJoin = "round";
      ctx.lineCap = "butt";

      const baseRimColor = `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
      const crestColor = blendTowardWhite(rgb, 0.55 + coreFlash * 0.35);
      const stepSpan = arcSpan / RIM_SEGMENTS;

      for (let i = 0; i < RIM_SEGMENTS; i += 1) {
        const tMid = (i + 0.5) / RIM_SEGMENTS;
        const weight = Math.pow(Math.sin(tMid * Math.PI), 1.65);
        if (weight <= 0.01) continue;

        const s0 = startFrac + i * stepSpan;
        const crossed = getCrossedCornerFractions(s0, stepSpan, corners);

        const pStart = getPerimeterPoint(s0, width, height, 1);
        const pEnd = getPerimeterPoint(s0 + stepSpan, width, height, 1);

        // Pass 1A: Saturated outer rim
        ctx.beginPath();
        ctx.moveTo(pStart.x, pStart.y);
        for (let c = 0; c < crossed.length; c += 1) {
          const cp = getPerimeterPoint(s0 + crossed[c], width, height, 1);
          ctx.lineTo(cp.x, cp.y);
        }
        ctx.lineTo(pEnd.x, pEnd.y);
        ctx.lineWidth = (3.0 + coreFlash * 1.8) * thickness;
        ctx.strokeStyle = baseRimColor;
        ctx.globalAlpha = clamp(weight * (0.82 + coreFlash * 0.18), 0, 1);
        ctx.stroke();

        // Pass 1B: White-hot incandescent crest (only where weight > 0.30)
        if (weight > 0.3) {
          ctx.lineWidth = (1.35 + coreFlash * 0.9) * thickness;
          ctx.strokeStyle = crestColor;
          ctx.globalAlpha = clamp(
            ((weight - 0.3) / 0.7) * (0.78 + coreFlash * 0.22),
            0,
            1,
          );
          ctx.stroke();
        }
      }
    };

    const drawFrame = () => {
      ensureSprites();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, width, height);

      const s = settingsRef.current;
      if (s.borderMode === "off") return;

      const anim = animRef.current;
      const perim = Math.max(1, 2 * (width + height));
      const corners = [0, width / perim, (width + height) / perim, (2 * width + height) / perim];

      const glowScale = clamp(s.borderGlow, 0.2, 1.8);
      const thickness = clamp(s.borderThickness, 0.5, 2.0);
      const bloomRadius =
        Math.min(width, height) * 0.135 * glowScale * (1 + anim.bloomSurge * 0.85);

      if (s.borderMode === "comet") {
        // Asymmetric dark-gap traveling arc (~46% lit, ~54% pitch black)
        drawArc(
          anim.orbitPos,
          0.46,
          primaryRgb,
          primarySprite,
          corners,
          bloomRadius,
          thickness,
          anim.bloomSurge,
          anim.coreFlash,
        );
      } else {
        // Dual mode: primary + opposing secondary arc with dark breathing troughs
        drawArc(
          anim.orbitPos,
          0.4,
          primaryRgb,
          primarySprite,
          corners,
          bloomRadius,
          thickness,
          anim.bloomSurge,
          anim.coreFlash,
        );
        drawArc(
          wrap01(anim.orbitPos + 0.5),
          0.34,
          secondaryRgb,
          secondarySprite,
          corners,
          bloomRadius * 0.94,
          thickness,
          anim.bloomSurge * 0.85,
          anim.coreFlash * 0.85,
        );
      }

      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    };

    const tick = (now: number) => {
      const anim = animRef.current;
      anim.rafId = null;

      const s = settingsRef.current;
      if (s.borderMode === "off") {
        drawFrame();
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
        anim.speedKick < 0.002;

      if (settledIdle) {
        anim.lastFrameMs = 0;
        return;
      }

      anim.rafId = window.requestAnimationFrame(tick);
    };

    const wakeLoop = () => {
      syncCanvasSize();
      if (settingsRef.current.borderMode === "off") {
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

    const handleViewportChange = () => {
      syncCanvasSize();
      drawFrame();
      wakeLoop();
    };

    const ro = new ResizeObserver(handleViewportChange);
    ro.observe(document.documentElement);
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("orientationchange", handleViewportChange);
    window.visualViewport?.addEventListener("resize", handleViewportChange);

    syncCanvasSize();
    drawFrame();
    wakeLoop();

    return () => {
      wakeLoopRef.current = () => {};
      if (animRef.current.rafId !== null) {
        window.cancelAnimationFrame(animRef.current.rafId);
        animRef.current.rafId = null;
      }
      ro.disconnect();
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("orientationchange", handleViewportChange);
      window.visualViewport?.removeEventListener("resize", handleViewportChange);
    };
  }, []);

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
        zIndex: 20,
      }}
    />
  );
}
