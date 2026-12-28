import { type FC, useEffect, useRef } from "react";
import type { AccentPalette, ArtworkStyleId, MicrodotsSubMode } from "../types/vybr";

export interface CoverArtCanvasProps {
  artworkUrl: string | null;
  style: Exclude<ArtworkStyleId, "original">;
  microdotsMode: MicrodotsSubMode;
  isPlaying: boolean;
  pulseTrigger?: string | number;
  palette?: AccentPalette;
  className?: string;
  onFallback?: () => void;
}

function parseHexRgbTuple(hex: string | undefined, fallback: [number, number, number]): [number, number, number] {
  if (!hex) return fallback;
  const cleaned = hex.trim().replace(/^#/, "");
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
  return fallback;
}

const DPR_CAP = 1.5;

interface StitchGrid {
  cols: number;
  rows: number;
  r: Uint8Array;
  g: Uint8Array;
  b: Uint8Array;
  lum: Uint8Array;
}

interface MicrodotBuffers {
  count: number;
  homeX: Float32Array;
  homeY: Float32Array;
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  r: Uint8Array;
  g: Uint8Array;
  b: Uint8Array;
  baseRadius: Float32Array;
  lum: Float32Array;
}

interface NodeLink {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  r: number;
  g: number;
  b: number;
  alpha: number;
}

const MAX_NODE_LINKS = 12;

function createAidaPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const tile = document.createElement("canvas");
  tile.width = 8;
  tile.height = 8;
  const g = tile.getContext("2d");
  if (!g) return null;
  g.fillStyle = "#070709";
  g.fillRect(0, 0, 8, 8);
  g.fillStyle = "rgba(255, 255, 255, 0.035)";
  g.fillRect(0, 0, 8, 1);
  g.fillRect(0, 0, 1, 8);
  g.fillStyle = "rgba(0, 0, 0, 0.35)";
  g.fillRect(0, 0, 2, 2);
  return ctx.createPattern(tile, "repeat");
}

function sampleImageToStitch(img: HTMLImageElement, size: number): StitchGrid | null {
  const grid = size < 300 ? 44 : 58;
  const off = document.createElement("canvas");
  off.width = grid;
  off.height = grid;
  const octx = off.getContext("2d", { willReadFrequently: true });
  if (!octx) return null;

  // Center-crop square cover (strips YouTube 4:3 letterbox bars)
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = (img.naturalWidth - side) * 0.5;
  const sy = (img.naturalHeight - side) * 0.5;
  octx.drawImage(img, sx, sy, side, side, 0, 0, grid, grid);

  let data: Uint8ClampedArray;
  try {
    data = octx.getImageData(0, 0, grid, grid).data;
  } catch {
    return null; // CORS blocked
  }

  const total = grid * grid;
  const r = new Uint8Array(total);
  const g = new Uint8Array(total);
  const b = new Uint8Array(total);
  const lum = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) {
    const off4 = i * 4;
    r[i] = data[off4];
    g[i] = data[off4 + 1];
    b[i] = data[off4 + 2];
    lum[i] = Math.round(0.299 * r[i] + 0.587 * g[i] + 0.114 * b[i]);
  }
  return { cols: grid, rows: grid, r, g, b, lum };
}

function sampleImageToMicrodots(
  img: HTMLImageElement,
  size: number,
): MicrodotBuffers | null {
  const grid = size < 280 ? 36 : 44; // ~1,296 to ~1,936 dots
  const off = document.createElement("canvas");
  off.width = grid;
  off.height = grid;
  const octx = off.getContext("2d", { willReadFrequently: true });
  if (!octx) return null;

  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = (img.naturalWidth - side) * 0.5;
  const sy = (img.naturalHeight - side) * 0.5;
  octx.drawImage(img, sx, sy, side, side, 0, 0, grid, grid);

  let data: Uint8ClampedArray;
  try {
    data = octx.getImageData(0, 0, grid, grid).data;
  } catch {
    return null; // CORS blocked
  }

  const cellW = size / grid;
  const total = grid * grid;
  const homeX = new Float32Array(total);
  const homeY = new Float32Array(total);
  const x = new Float32Array(total);
  const y = new Float32Array(total);
  const vx = new Float32Array(total);
  const vy = new Float32Array(total);
  const r = new Uint8Array(total);
  const g = new Uint8Array(total);
  const b = new Uint8Array(total);
  const baseRadius = new Float32Array(total);
  const lum = new Float32Array(total);

  let count = 0;
  for (let row = 0; row < grid; row += 1) {
    const stagger = (row % 2) * cellW * 0.25;
    for (let col = 0; col < grid; col += 1) {
      const idx4 = (row * grid + col) * 4;
      const cr = data[idx4];
      const cg = data[idx4 + 1];
      const cb = data[idx4 + 2];
      const l = (0.299 * cr + 0.587 * cg + 0.114 * cb) / 255;
      if (l < 0.045) continue;

      const px = (col + 0.5) * cellW + stagger - cellW * 0.125;
      const py = (row + 0.5) * cellW;
      homeX[count] = px;
      homeY[count] = py;
      x[count] = px;
      y[count] = py;
      r[count] = cr;
      g[count] = cg;
      b[count] = cb;
      lum[count] = l;
      baseRadius[count] = Math.max(1.1, cellW * (0.22 + l * 0.24));
      count += 1;
    }
  }

  return { count, homeX, homeY, x, y, vx, vy, r, g, b, baseRadius, lum };
}

export const CoverArtCanvas: FC<CoverArtCanvasProps> = ({
  artworkUrl,
  style,
  microdotsMode,
  isPlaying,
  pulseTrigger,
  palette,
  className,
  onFallback,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const styleRef = useRef(style);
  const microdotsModeRef = useRef(microdotsMode);
  const isPlayingRef = useRef(isPlaying);
  const paletteRef = useRef(palette);
  const onFallbackRef = useRef(onFallback);

  styleRef.current = style;
  microdotsModeRef.current = microdotsMode;
  isPlayingRef.current = isPlaying;
  paletteRef.current = palette;
  onFallbackRef.current = onFallback;

  const beatRef = useRef(0);
  const waveRingRef = useRef<{ active: boolean; radius: number }>({
    active: false,
    radius: 0,
  });
  const nodeTriggerRef = useRef(false);
  const wakeRef = useRef<() => void>(() => {});
  const prevPulseRef = useRef<string | number | undefined>(pulseTrigger);

  // Beat trigger
  useEffect(() => {
    if (pulseTrigger !== undefined && pulseTrigger !== prevPulseRef.current) {
      prevPulseRef.current = pulseTrigger;
      if (isPlayingRef.current) {
        beatRef.current = 1.0;
        waveRingRef.current = { active: true, radius: 0 };
        nodeTriggerRef.current = true;
        wakeRef.current();
      }
    }
  }, [pulseTrigger]);

  useEffect(() => {
    wakeRef.current();
  }, [style, microdotsMode, isPlaying]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !artworkUrl) return;

    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) {
      onFallbackRef.current?.();
      return;
    }

    let cancelled = false;
    let rafId: number | null = null;
    let lastMs = performance.now();
    let size = Math.max(120, Math.round(canvas.getBoundingClientRect().width || 320));
    let dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
    const aidaPattern = createAidaPattern(ctx);

    let loadedImg: HTMLImageElement | null = null;
    let stitchGrid: StitchGrid | null = null;
    let dots: MicrodotBuffers | null = null;
    const nodeLinks: NodeLink[] = [];
    let prevNodePos: { x: number; y: number; r: number; g: number; b: number } | null = null;

    const pointer = { x: -9999, y: -9999, active: false };
    let cachedRect: DOMRect | null = null;

    const syncSize = () => {
      const rect = canvas.getBoundingClientRect();
      cachedRect = rect;
      const nextSize = Math.max(120, Math.round(Math.min(rect.width, rect.height) || 320));
      const nextDpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
      size = nextSize;
      dpr = nextDpr;
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);

      if (loadedImg) {
        stitchGrid = sampleImageToStitch(loadedImg, size);
        dots = sampleImageToMicrodots(loadedImg, size);
      }
    };

    const drawStitch = (dt: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (aidaPattern) {
        ctx.fillStyle = aidaPattern;
      } else {
        ctx.fillStyle = "#070709";
      }
      ctx.fillRect(0, 0, size, size);

      if (!stitchGrid) return;

      const { cols, rows, r, g, b, lum } = stitchGrid;
      const cell = size / cols;
      const pad = cell * 0.16;
      const beatLift = beatRef.current * 0.12;
      const lineW = Math.max(1.1, cell * (0.21 + beatRef.current * 0.04));

      ctx.lineCap = "round";
      ctx.lineWidth = lineW;

      for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < cols; col += 1) {
          const i = row * cols + col;
          if (lum[i] < 16) continue;

          const cx = (col + 0.5) * cell;
          const cy = (row + 0.5) * cell;
          let lift = 0;
          if (pointer.active) {
            const dist = Math.hypot(cx - pointer.x, cy - pointer.y);
            if (dist < 75) {
              lift = (1 - dist / 75) * 0.28;
            }
          }

          const half = (cell * 0.5 - pad) * (1 + beatLift + lift);
          const cr = r[i];
          const cg = g[i];
          const cb = b[i];

          // Under-thread (\) darkened ~12%
          ctx.strokeStyle = `rgb(${Math.round(cr * 0.88)}, ${Math.round(cg * 0.88)}, ${Math.round(cb * 0.88)})`;
          ctx.beginPath();
          ctx.moveTo(cx - half, cy - half);
          ctx.lineTo(cx + half, cy + half);
          ctx.stroke();

          // Over-thread (/) brightened subtly on beat/cursor
          const boost = 1 + beatLift * 0.8 + lift * 0.6;
          ctx.strokeStyle = `rgb(${Math.min(255, Math.round(cr * boost))}, ${Math.min(255, Math.round(cg * boost))}, ${Math.min(255, Math.round(cb * boost))})`;
          ctx.beginPath();
          ctx.moveTo(cx + half, cy - half);
          ctx.lineTo(cx - half, cy + half);
          ctx.stroke();
        }
      }

      beatRef.current *= Math.exp(-6.5 * dt);
      if (beatRef.current < 0.004) beatRef.current = 0;
    };

    const drawMicrodots = (dt: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, size, size);

      if (!dots) return;
      const mode = microdotsModeRef.current;
      const maxR = size * 0.72;
      const half = size * 0.5;

      // Advance Bloom wave ring
      const ring = waveRingRef.current;
      if (mode === "bloom" && ring.active) {
        ring.radius += dt * size * 1.1;
        if (ring.radius > maxR) ring.active = false;
      }

      // Trigger Nodes focal link on beat
      if (mode === "nodes" && nodeTriggerRef.current && dots.count > 0) {
        nodeTriggerRef.current = false;
        let pickIdx = Math.floor(Math.random() * dots.count);
        for (let attempt = 0; attempt < 6; attempt += 1) {
          const cand = Math.floor(Math.random() * dots.count);
          if (dots.lum[cand] > dots.lum[pickIdx]) pickIdx = cand;
        }
        const nextNode = {
          x: dots.x[pickIdx],
          y: dots.y[pickIdx],
          r: dots.r[pickIdx],
          g: dots.g[pickIdx],
          b: dots.b[pickIdx],
        };
        if (prevNodePos) {
          nodeLinks.push({
            x0: prevNodePos.x,
            y0: prevNodePos.y,
            x1: nextNode.x,
            y1: nextNode.y,
            r: nextNode.r,
            g: nextNode.g,
            b: nextNode.b,
            alpha: 0.92,
          });
          if (nodeLinks.length > MAX_NODE_LINKS) nodeLinks.shift();
        }
        prevNodePos = nextNode;
      }

      let maxMotion = 0;
      const count = dots.count;
      for (let i = 0; i < count; i += 1) {
        let fx = (dots.homeX[i] - dots.x[i]) * 52;
        let fy = (dots.homeY[i] - dots.y[i]) * 52;

        // Cursor ripple parting (~80px)
        if (pointer.active) {
          const dx = dots.x[i] - pointer.x;
          const dy = dots.y[i] - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 80 && dist > 0.1) {
            const push = (1 - dist / 80) * 950;
            fx += (dx / dist) * push;
            fy += (dy / dist) * push;
          }
        }

        let radBoost = 1;
        let brightBoost = 1;
        let ringBlend = 0;
        if (mode === "bloom" && ring.active) {
          const dx = dots.homeX[i] - half;
          const dy = dots.homeY[i] - half;
          const distCenter = Math.hypot(dx, dy) + 0.01;
          const diff = Math.abs(distCenter - ring.radius);
          if (diff < 28) {
            const wave = 1 - diff / 28;
            radBoost = 1 + wave * 0.48;
            brightBoost = 1 + wave * 0.42;
            ringBlend = wave * 0.34;
            fx += (dx / distCenter) * wave * 280;
            fy += (dy / distCenter) * wave * 280;
          }
        }

        dots.vx[i] = (dots.vx[i] + fx * dt) * Math.exp(-9.5 * dt);
        dots.vy[i] = (dots.vy[i] + fy * dt) * Math.exp(-9.5 * dt);
        dots.x[i] += dots.vx[i] * dt;
        dots.y[i] += dots.vy[i] * dt;

        const m =
          Math.abs(dots.vx[i]) +
          Math.abs(dots.vy[i]) +
          Math.abs(dots.x[i] - dots.homeX[i]) +
          Math.abs(dots.y[i] - dots.homeY[i]);
        if (m > maxMotion) maxMotion = m;

        const rad = dots.baseRadius[i] * radBoost;
        let cr = Math.min(255, Math.round(dots.r[i] * brightBoost));
        let cg = Math.min(255, Math.round(dots.g[i] * brightBoost));
        let cb = Math.min(255, Math.round(dots.b[i] * brightBoost));
        if (ringBlend > 0.01 && paletteRef.current) {
          const tSec = Math.min(1, ring.radius / Math.max(1, maxR));
          const [pr, pg, pb] = parseHexRgbTuple(paletteRef.current.primary, [cr, cg, cb]);
          const [sr, sg, sb] = parseHexRgbTuple(paletteRef.current.secondary, [pr, pg, pb]);
          const tr = pr + (sr - pr) * tSec;
          const tg = pg + (sg - pg) * tSec;
          const tb = pb + (sb - pb) * tSec;
          cr = Math.min(255, Math.round(cr + (tr - cr) * ringBlend));
          cg = Math.min(255, Math.round(cg + (tg - cg) * ringBlend));
          cb = Math.min(255, Math.round(cb + (tb - cb) * ringBlend));
        }
        ctx.fillStyle = `rgb(${cr}, ${cg}, ${cb})`;
        ctx.beginPath();
        ctx.arc(dots.x[i], dots.y[i], rad, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw fading Nodes trail (smoothly gradient-blended primary -> secondary)
      if (mode === "nodes" && nodeLinks.length > 0) {
        const pal = paletteRef.current;
        const [pr, pg, pb] = parseHexRgbTuple(pal?.primary, [255, 255, 255]);
        const [sr, sg, sb] = parseHexRgbTuple(pal?.secondary, [pr, pg, pb]);
        ctx.lineWidth = 1.4;
        ctx.lineCap = "round";
        for (let i = nodeLinks.length - 1; i >= 0; i -= 1) {
          const lk = nodeLinks[i];
          const grad = pal
            ? ctx.createLinearGradient(lk.x0, lk.y0, lk.x1, lk.y1)
            : null;
          if (grad) {
            grad.addColorStop(0, `rgba(${pr}, ${pg}, ${pb}, ${lk.alpha.toFixed(3)})`);
            grad.addColorStop(1, `rgba(${sr}, ${sg}, ${sb}, ${lk.alpha.toFixed(3)})`);
            ctx.strokeStyle = grad;
          } else {
            ctx.strokeStyle = `rgba(${lk.r}, ${lk.g}, ${lk.b}, ${lk.alpha.toFixed(3)})`;
          }
          ctx.beginPath();
          ctx.moveTo(lk.x0, lk.y0);
          ctx.lineTo(lk.x1, lk.y1);
          ctx.stroke();
          lk.alpha *= Math.exp(-1.4 * dt);
          if (lk.alpha < 0.02) nodeLinks.splice(i, 1);
        }
      }

      beatRef.current *= Math.exp(-6.5 * dt);
      if (beatRef.current < 0.004) beatRef.current = 0;

      return maxMotion;
    };

    const tick = (now: number) => {
      rafId = null;
      if (cancelled || document.hidden) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastMs) / 1000));
      lastMs = now;

      let motion = 0;
      if (styleRef.current === "stitch") {
        drawStitch(dt);
      } else {
        motion = drawMicrodots(dt) ?? 0;
      }

      const active =
        isPlayingRef.current ||
        pointer.active ||
        beatRef.current > 0.004 ||
        waveRingRef.current.active ||
        nodeLinks.length > 0 ||
        motion > 0.35;

      if (active) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const wake = () => {
      if (cancelled || document.hidden) return;
      if (rafId === null) {
        lastMs = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };
    wakeRef.current = wake;

    const handlePointerMove = (e: PointerEvent) => {
      const rect = cachedRect ?? (cachedRect = canvas.getBoundingClientRect());
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active = true;
      wake();
    };
    const handlePointerDown = (e: PointerEvent) => {
      cachedRect = canvas.getBoundingClientRect();
      handlePointerMove(e);
    };
    const handlePointerLeave = () => {
      pointer.active = false;
      wake();
    };
    const handleVisibility = () => {
      if (document.hidden && rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      } else {
        wake();
      }
    };

    const ro = new ResizeObserver(() => {
      syncSize();
      wake();
    });
    ro.observe(canvas);
    canvas.addEventListener("pointermove", handlePointerMove);
    canvas.addEventListener("pointerdown", handlePointerDown);
    canvas.addEventListener("pointerleave", handlePointerLeave);
    canvas.addEventListener("pointercancel", handlePointerLeave);
    document.addEventListener("visibilitychange", handleVisibility);

    syncSize();

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.referrerPolicy = "no-referrer";
    img.onload = () => {
      if (cancelled) return;
      loadedImg = img;
      const sg = sampleImageToStitch(img, size);
      const md = sampleImageToMicrodots(img, size);
      if (!sg || !md) {
        onFallbackRef.current?.();
        return;
      }
      stitchGrid = sg;
      dots = md;
      wake();
    };
    img.onerror = () => {
      if (!cancelled) onFallbackRef.current?.();
    };
    img.src = artworkUrl;

    return () => {
      cancelled = true;
      wakeRef.current = () => {};
      ro.disconnect();
      canvas.removeEventListener("pointermove", handlePointerMove);
      canvas.removeEventListener("pointerdown", handlePointerDown);
      canvas.removeEventListener("pointerleave", handlePointerLeave);
      canvas.removeEventListener("pointercancel", handlePointerLeave);
      document.removeEventListener("visibilitychange", handleVisibility);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [artworkUrl]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{
        width: "100%",
        height: "100%",
        display: "block",
        touchAction: "none",
      }}
    />
  );
};
