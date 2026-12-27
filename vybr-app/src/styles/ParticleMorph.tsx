import { type FC, useEffect, useRef } from "react";
import {
  type CanonicalIconId,
  ICON_GRAPHICS,
  resolveWordIcon,
} from "../core/iconMap";
import type { LyricLine, ParticleSubMode, RendererProps } from "../types/vybr";

const MAX_PARTICLES = 5600;
const RECORD_TARGET_DOTS = 4560;
const ROSE_CANVAS_W = 340;
const ROSE_CANVAS_H = 400;
const ROSE_MAX_DOTS = 4900;
const MAX_LYRIC_DOTS = 2200;

const DPR_CAP = 1.5;
const MIN_DT = 0.001;
const MAX_DT = 0.05;
const MAX_VELOCITY = 2600;
const STREAK_SPEED_SQ = 19600; // 140^2 px/s

const BUCKET_ALPHAS = [0.13, 0.24, 0.38, 0.62] as const;

interface ParticlePool {
  px: Float32Array;
  py: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  homeX: Float32Array;
  homeY: Float32Array;
  homeR: Float32Array; // Record: radius px; Rose: sway weight [0..1]
  homeAngle: Float32Array; // Record: base angle rad; Rose: sway phase rad
  homeAlpha: Float32Array;
  homeSize: Float32Array;
  tx: Float32Array;
  ty: Float32Array;
  assignedWordIdx: Int16Array; // -1 = sculpture, >= 0 = claimed by word
  isLockedHome: Uint8Array; // 1 = locked to exact home slot, 0 = dynamic
  claimScratchIdx: Int32Array;
  claimScratchScore: Float32Array;
  bucket0: Int32Array;
  bucket1: Int32Array;
  bucket2: Int32Array;
  bucket3: Int32Array;
}

interface WordBox {
  wordIdx: number;
  text: string;
  wordCenterX: number;
  rowCenterY: number;
  boxLeft: number;
  boxTop: number;
  boxRight: number;
  boxBottom: number;
  hasIcon: boolean;
  iconId: CanonicalIconId | null;
  iconLeft: number;
  iconSize: number;
}

interface DotPoint {
  x: number;
  y: number;
}

interface SampledLineData {
  lineIdx: number;
  fontPx: number;
  gridStep: number;
  words: WordBox[];
  wordDots: DotPoint[][];
}

function createParticlePool(): ParticlePool {
  return {
    px: new Float32Array(MAX_PARTICLES),
    py: new Float32Array(MAX_PARTICLES),
    vx: new Float32Array(MAX_PARTICLES),
    vy: new Float32Array(MAX_PARTICLES),
    homeX: new Float32Array(MAX_PARTICLES),
    homeY: new Float32Array(MAX_PARTICLES),
    homeR: new Float32Array(MAX_PARTICLES),
    homeAngle: new Float32Array(MAX_PARTICLES),
    homeAlpha: new Float32Array(MAX_PARTICLES),
    homeSize: new Float32Array(MAX_PARTICLES),
    tx: new Float32Array(MAX_PARTICLES),
    ty: new Float32Array(MAX_PARTICLES),
    assignedWordIdx: new Int16Array(MAX_PARTICLES).fill(-1),
    isLockedHome: new Uint8Array(MAX_PARTICLES),
    claimScratchIdx: new Int32Array(MAX_PARTICLES),
    claimScratchScore: new Float32Array(MAX_PARTICLES),
    bucket0: new Int32Array(MAX_PARTICLES),
    bucket1: new Int32Array(MAX_PARTICLES),
    bucket2: new Int32Array(MAX_PARTICLES),
    bucket3: new Int32Array(MAX_PARTICLES),
  };
}

function detJitterSigned(i: number): number {
  const h = Math.imul(i + 1, 2654435761) >>> 0;
  return (h / 4294967296) * 2 - 1;
}

function parseHexRgb(hex: string): [number, number, number] {
  if (typeof hex !== "string") return [255, 42, 60];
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
  return [255, 42, 60];
}

function buildSculptureTintCss(primaryHex: string): string {
  let [r, g, b] = parseHexRgb(primaryHex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (lum < 0.62) {
    const t = Math.min(1, (0.62 - lum) / Math.max(0.01, 1 - lum));
    r = Math.round(r + (255 - r) * t);
    g = Math.round(g + (255 - g) * t);
    b = Math.round(b + (255 - b) * t);
  }
  // 80% pure white + 20% luminance-safe primary accent
  const mr = Math.round(255 * 0.8 + r * 0.2);
  const mg = Math.round(255 * 0.8 + g * 0.2);
  const mb = Math.round(255 * 0.8 + b * 0.2);
  return `rgb(${mr}, ${mg}, ${mb})`;
}

/** In-place zero-GC Quickselect putting the K smallest-scored indices in [0..k-1]. */
function quickSelectSmallest(
  idx: Int32Array,
  score: Float32Array,
  length: number,
  k: number,
): void {
  if (k <= 0 || k >= length) return;
  let left = 0;
  let right = length - 1;
  const target = k - 1;

  while (left < right) {
    const mid = (left + right) >>> 1;
    const pivot = score[mid];
    let i = left;
    let j = right;

    while (i <= j) {
      while (score[i] < pivot) i += 1;
      while (score[j] > pivot) j -= 1;
      if (i <= j) {
        const ti = idx[i];
        idx[i] = idx[j];
        idx[j] = ti;
        const ts = score[i];
        score[i] = score[j];
        score[j] = ts;
        i += 1;
        j -= 1;
      }
    }

    if (target <= j) {
      right = j;
    } else if (target >= i) {
      left = i;
    } else {
      break;
    }
  }
}

function extractLineWords(line: LyricLine): Array<{ text: string; iconKey?: string }> {
  if (line.words.length > 0) {
    return line.words.map((w) => ({ text: w.text, iconKey: w.iconKey }));
  }
  return line.text
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((text) => ({ text }));
}

function resolveDisplayState(
  lines: LyricLine[],
  activeLineIndex: number,
  activeWordIndex: number,
  currentTime: number,
): {
  displayLineIdx: number;
  isBreathHold: boolean;
  effectiveWordIdx: number;
  words: Array<{ text: string; iconKey?: string }>;
} {
  if (lines.length === 0) {
    return { displayLineIdx: -1, isBreathHold: false, effectiveWordIdx: -1, words: [] };
  }

  if (activeLineIndex >= 0 && activeLineIndex < lines.length) {
    const line = lines[activeLineIndex];
    const words = extractLineWords(line);
    if (words.length === 0) {
      return { displayLineIdx: -1, isBreathHold: false, effectiveWordIdx: -1, words: [] };
    }
    const effectiveWordIdx =
      line.words.length === 0 || activeWordIndex < 0
        ? words.length - 1
        : Math.min(activeWordIndex, words.length - 1);
    return {
      displayLineIdx: activeLineIndex,
      isBreathHold: false,
      effectiveWordIdx,
      words,
    };
  }

  let lastStarted = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].startTime <= currentTime) {
      lastStarted = i;
    } else {
      break;
    }
  }

  if (
    lastStarted >= 0 &&
    lastStarted + 1 < lines.length &&
    lines[lastStarted + 1].startTime - lines[lastStarted].endTime < 1.6 &&
    !lines[lastStarted + 1].isPhraseBreakBefore
  ) {
    const words = extractLineWords(lines[lastStarted]);
    if (words.length > 0) {
      return {
        displayLineIdx: lastStarted,
        isBreathHold: true,
        effectiveWordIdx: words.length - 1,
        words,
      };
    }
  }

  return { displayLineIdx: -1, isBreathHold: false, effectiveWordIdx: -1, words: [] };
}

function buildRecordLattice(
  pool: ParticlePool,
  width: number,
  height: number,
): number {
  const topSafe = 96;
  const bottomSafe = 28;
  const availH = Math.max(200, height - topSafe - bottomSafe);
  const recordR = Math.min(width * 0.44, availH * 0.47);

  // 32 concentric rings: 6 inner label + 1 bright label border + 24 vinyl grooves + 1 outer rim
  const rings: Array<{
    rNorm: number;
    weight: number;
    alpha: number;
    size: number;
    kind: "label" | "border" | "groove" | "rim";
  }> = [];

  for (let i = 0; i < 6; i += 1) {
    const t = i / 5;
    const rNorm = 0.11 + t * 0.17; // [0.11, 0.28]
    rings.push({
      rNorm,
      weight: Math.max(0.22, rNorm * 1.15),
      alpha: 0.26 + (i % 2 === 0 ? 0.16 : 0.04),
      size: 1.08 + (i % 2) * 0.14,
      kind: "label",
    });
  }

  // Sharp bright inner label border ring
  rings.push({
    rNorm: 0.32,
    weight: 0.56,
    alpha: 0.9,
    size: 1.55,
    kind: "border",
  });

  // 24 dense vinyl grooves across [0.35, 0.96]
  for (let i = 0; i < 24; i += 1) {
    const t = i / 23;
    const rNorm = 0.35 + t * 0.61;
    const grooveBand =
      0.22 +
      0.16 * (0.5 + 0.5 * Math.sin(i * 1.15)) +
      (i % 6 === 0 ? 0.11 : 0);
    rings.push({
      rNorm,
      weight: rNorm,
      alpha: Math.min(0.5, grooveBand),
      size: i % 5 === 0 ? 1.28 : 1.08,
      kind: "groove",
    });
  }

  // Outer rim ring
  rings.push({
    rNorm: 1.0,
    weight: 1.06,
    alpha: 0.58,
    size: 1.38,
    kind: "rim",
  });

  let sumW = 0;
  for (let k = 0; k < rings.length; k += 1) sumW += rings[k].weight;

  let writeIdx = 0;
  for (let k = 0; k < rings.length; k += 1) {
    const ring = rings[k];
    const desired = Math.max(26, Math.round(RECORD_TARGET_DOTS * (ring.weight / sumW)));
    const count = Math.min(desired, MAX_PARTICLES - writeIdx);
    const radius = ring.rNorm * recordR;
    const phaseShift = k * 0.37;

    for (let j = 0; j < count; j += 1) {
      const ang = (j / count) * Math.PI * 2 + phaseShift;
      pool.homeR[writeIdx] = radius;
      pool.homeAngle[writeIdx] = ang;
      pool.homeX[writeIdx] = Math.cos(ang) * radius;
      pool.homeY[writeIdx] = Math.sin(ang) * radius;
      pool.homeAlpha[writeIdx] = ring.alpha;
      pool.homeSize[writeIdx] = ring.size;
      writeIdx += 1;
    }
    if (writeIdx >= MAX_PARTICLES) break;
  }

  return writeIdx;
}

function paintBotanicalRose(canvas: HTMLCanvasElement): void {
  canvas.width = ROSE_CANVAS_W;
  canvas.height = ROSE_CANVAS_H;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) return;

  g.fillStyle = "#000000";
  g.fillRect(0, 0, ROSE_CANVAS_W, ROSE_CANVAS_H);

  // Helper to paint a shaded organic leaf with crisp bright rim & dark midrib
  const drawLeaf = (
    baseX: number,
    baseY: number,
    tipX: number,
    tipY: number,
    cp1X: number,
    cp1Y: number,
    cp2X: number,
    cp2Y: number,
  ) => {
    const grad = g.createLinearGradient(baseX, baseY, tipX, tipY);
    grad.addColorStop(0.0, "rgb(82, 82, 82)");
    grad.addColorStop(0.45, "rgb(152, 152, 152)");
    grad.addColorStop(0.82, "rgb(218, 218, 218)");
    grad.addColorStop(1.0, "rgb(252, 252, 252)");

    g.save();
    g.beginPath();
    g.moveTo(baseX, baseY);
    g.bezierCurveTo(cp1X, cp1Y, tipX + (cp1X - tipX) * 0.25, tipY + (cp1Y - tipY) * 0.22, tipX, tipY);
    g.bezierCurveTo(tipX + (cp2X - tipX) * 0.25, tipY + (cp2Y - tipY) * 0.22, cp2X, cp2Y, baseX, baseY);
    g.closePath();
    g.fillStyle = grad;
    g.fill();

    // Bright outer rim highlight
    g.strokeStyle = "rgba(248, 248, 248, 0.92)";
    g.lineWidth = 4.2;
    g.lineJoin = "round";
    g.stroke();

    // Soft interior shadow along midrib
    const mx = (baseX + tipX) * 0.5;
    const my = (baseY + tipY) * 0.5;
    const midGrad = g.createRadialGradient(mx, my, 4, mx, my, 58);
    midGrad.addColorStop(0, "rgba(20, 20, 20, 0.62)");
    midGrad.addColorStop(1, "rgba(20, 20, 20, 0)");
    g.fillStyle = midGrad;
    g.fill();

    // Crisp dark center midrib crease
    g.beginPath();
    g.moveTo(baseX, baseY);
    g.quadraticCurveTo(mx, my + 4, tipX * 0.94 + baseX * 0.06, tipY * 0.94 + baseY * 0.06);
    g.strokeStyle = "#000000";
    g.lineWidth = 3.6;
    g.lineCap = "round";
    g.stroke();

    // Delicate dark lateral veins
    for (let v = 1; v <= 3; v += 1) {
      const t = v * 0.22;
      const vx0 = baseX + (tipX - baseX) * t;
      const vy0 = baseY + (tipY - baseY) * t;
      g.beginPath();
      g.moveTo(vx0, vy0);
      g.lineTo(vx0 + (cp1X - baseX) * 0.34, vy0 + (cp1Y - baseY) * 0.38 - 10);
      g.moveTo(vx0, vy0);
      g.lineTo(vx0 + (cp2X - baseX) * 0.34, vy0 + (cp2Y - baseY) * 0.38 + 4);
      g.strokeStyle = "rgba(0, 0, 0, 0.65)";
      g.lineWidth = 1.9;
      g.stroke();
    }
    g.restore();
  };

  // Helper to paint a cupped botanical rose petal with bright ridge & dark fold separator
  const drawPetal = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    rot: number,
    outerBright: number,
    innerDark: number,
    ruffle = 0.14,
  ) => {
    g.save();
    g.translate(cx, cy);
    g.rotate(rot);

    g.beginPath();
    g.moveTo(0, ry * 0.72);
    g.bezierCurveTo(-rx * 1.05, ry * 0.38, -rx * (1.02 + ruffle), -ry * 0.62, -rx * 0.28, -ry * 0.92);
    g.bezierCurveTo(0, -ry * (1.04 + ruffle * 0.6), rx * 0.28, -ry * 0.92, rx * (1.02 + ruffle), -ry * 0.62);
    g.bezierCurveTo(rx * 1.05, ry * 0.38, rx * 0.36, ry * 0.78, 0, ry * 0.72);
    g.closePath();

    const grad = g.createLinearGradient(0, -ry, 0, ry * 0.8);
    grad.addColorStop(0.0, `rgb(${outerBright}, ${outerBright}, ${outerBright})`);
    grad.addColorStop(0.32, `rgb(${Math.round(outerBright * 0.82)}, ${Math.round(outerBright * 0.82)}, ${Math.round(outerBright * 0.82)})`);
    grad.addColorStop(0.75, `rgb(${Math.round(innerDark * 1.15)}, ${Math.round(innerDark * 1.15)}, ${Math.round(innerDark * 1.15)})`);
    grad.addColorStop(1.0, `rgb(${innerDark}, ${innerDark}, ${innerDark})`);

    g.fillStyle = grad;
    g.fill();

    // Crisp bright upper ridge right inside the dark petal fold
    g.beginPath();
    g.moveTo(-rx * 0.86, -ry * 0.36);
    g.bezierCurveTo(-rx * 0.72, -ry * 0.84, rx * 0.72, -ry * 0.84, rx * 0.86, -ry * 0.36);
    g.strokeStyle = `rgba(255, 255, 255, ${outerBright > 220 ? 0.95 : 0.78})`;
    g.lineWidth = 4.0;
    g.lineCap = "round";
    g.stroke();

    // Clean black separator stroke outlining petal fold
    g.beginPath();
    g.moveTo(0, ry * 0.72);
    g.bezierCurveTo(-rx * 1.05, ry * 0.38, -rx * (1.02 + ruffle), -ry * 0.62, -rx * 0.28, -ry * 0.92);
    g.bezierCurveTo(0, -ry * (1.04 + ruffle * 0.6), rx * 0.28, -ry * 0.92, rx * (1.02 + ruffle), -ry * 0.62);
    g.bezierCurveTo(rx * 1.05, ry * 0.38, rx * 0.36, ry * 0.78, 0, ry * 0.72);
    g.closePath();
    g.strokeStyle = "#000000";
    g.lineWidth = 3.5;
    g.stroke();

    g.restore();
  };

  // 1. Curved central stem (graceful S-curve from y ≈ 226 down to y ≈ 394)
  g.save();
  g.lineCap = "round";
  const drawStemPath = (ox = 0) => {
    g.beginPath();
    g.moveTo(172 + ox, 224);
    g.bezierCurveTo(164 + ox, 274, 176 + ox, 330, 158 + ox, 394);
  };
  drawStemPath(0);
  g.strokeStyle = "rgb(118, 118, 118)";
  g.lineWidth = 18;
  g.stroke();

  // Crisp bright outer stem rims
  drawStemPath(-6.5);
  g.strokeStyle = "rgb(236, 236, 236)";
  g.lineWidth = 3.8;
  g.stroke();

  drawStemPath(6.5);
  g.strokeStyle = "rgb(218, 218, 218)";
  g.lineWidth = 3.4;
  g.stroke();
  g.restore();

  // 2. Two large organic leaves (left mid-stem upward, right lower-stem outward)
  drawLeaf(166, 278, 18, 186, 86, 188, 72, 318);
  drawLeaf(172, 312, 322, 222, 248, 218, 264, 348);

  // Subtle calyx sepals cradling the rose base
  drawPetal(124, 228, 40, 28, -0.78, 234, 72, 0.08);
  drawPetal(216, 228, 40, 28, 0.78, 230, 70, 0.08);
  drawPetal(170, 236, 38, 30, 0, 218, 66, 0.06);

  // 3. Multi-layered botanical rose bloom (4 overlapping tiers: outer -> inner rosebud)
  // Tier 1: Wide flared outer guard petals
  drawPetal(84, 134, 78, 82, -0.92, 240, 68, 0.18);
  drawPetal(256, 134, 78, 82, 0.92, 238, 66, 0.18);
  drawPetal(114, 72, 74, 68, -0.44, 248, 74, 0.16);
  drawPetal(226, 72, 74, 68, 0.44, 244, 72, 0.16);
  drawPetal(170, 60, 76, 62, 0.0, 252, 80, 0.15);

  // Tier 2: Mid cupped bowl petals
  drawPetal(118, 160, 74, 76, -0.58, 248, 60, 0.14);
  drawPetal(222, 160, 74, 76, 0.58, 244, 58, 0.14);
  drawPetal(170, 178, 80, 68, 0.0, 238, 56, 0.12);
  drawPetal(138, 112, 64, 64, -0.35, 250, 68, 0.12);
  drawPetal(202, 112, 64, 64, 0.35, 246, 64, 0.12);

  // Tier 3: Tight inner swirl petals
  drawPetal(170, 130, 60, 58, 0.12, 254, 60, 0.10);
  drawPetal(150, 126, 50, 52, -0.55, 252, 54, 0.10);
  drawPetal(190, 128, 50, 52, 0.55, 248, 52, 0.10);
  drawPetal(170, 108, 46, 40, 0.04, 255, 64, 0.08);

  // Tier 4: Spiraling center rosebud highlights
  g.save();
  g.translate(170, 128);
  for (let i = 0; i < 3; i += 1) {
    g.rotate(2.08);
    g.beginPath();
    g.arc(0, 0, 15 + i * 8.5, -Math.PI * 0.72, Math.PI * 0.34);
    g.strokeStyle = i === 0 ? "rgb(255,255,255)" : i === 1 ? "rgb(242,242,242)" : "rgb(228,228,228)";
    g.lineWidth = 4.6;
    g.lineCap = "round";
    g.stroke();

    g.beginPath();
    g.arc(0, 0, 19 + i * 8.5, -Math.PI * 0.68, Math.PI * 0.28);
    g.strokeStyle = "#000000";
    g.lineWidth = 2.6;
    g.stroke();
  }
  g.restore();
}

function buildRoseLattice(
  pool: ParticlePool,
  roseCanvas: HTMLCanvasElement,
  width: number,
  height: number,
): number {
  const g = roseCanvas.getContext("2d", { willReadFrequently: true });
  if (!g) return 0;

  const img = g.getImageData(0, 0, ROSE_CANVAS_W, ROSE_CANVAS_H).data;
  const topSafe = 96;
  const bottomSafe = 28;
  const availH = Math.max(200, height - topSafe - bottomSafe);
  const scale = Math.min((availH * 0.93) / ROSE_CANVAS_H, (width * 0.88) / ROSE_CANVAS_W);

  let step = 4;
  let chosenPoints: Array<{ gx: number; gy: number; lum: number }> = [];

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const pts: Array<{ gx: number; gy: number; lum: number }> = [];
    for (let gy = 0; gy < ROSE_CANVAS_H; gy += step) {
      const rowOff = gy * ROSE_CANVAS_W * 4;
      for (let gx = 0; gx < ROSE_CANVAS_W; gx += step) {
        const lum = img[rowOff + gx * 4];
        if (lum > 24) {
          pts.push({ gx, gy, lum });
        }
      }
    }
    chosenPoints = pts;
    if (pts.length <= ROSE_MAX_DOTS || step >= 6) break;
    step += 1;
  }

  const count = Math.min(chosenPoints.length, MAX_PARTICLES);
  const halfW = ROSE_CANVAS_W * 0.5;
  const halfH = ROSE_CANVAS_H * 0.5;

  for (let i = 0; i < count; i += 1) {
    const { gx, gy, lum } = chosenPoints[i];
    const normLum = lum / 255;
    pool.homeX[i] = (gx - halfW) * scale;
    pool.homeY[i] = (gy - halfH) * scale;
    // Sway weight strongest near upper bloom and leaf tips, anchored near stem base
    pool.homeR[i] = Math.max(0, 1 - gy / 390);
    pool.homeAngle[i] = (gx / ROSE_CANVAS_W) * Math.PI * 2 + (gy / ROSE_CANVAS_H) * 1.4;
    pool.homeAlpha[i] = 0.18 + normLum * 0.76;
    pool.homeSize[i] = 0.85 + normLum * 1.4;
  }

  return count;
}

function drawIconSpec(
  ctx: CanvasRenderingContext2D,
  iconId: CanonicalIconId,
  x: number,
  y: number,
  iconSize: number,
): void {
  const spec = ICON_GRAPHICS[iconId];
  if (!spec) return;

  const iconScale = iconSize / 24;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(iconScale, iconScale);
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 2.3;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (spec.paths) {
    for (let i = 0; i < spec.paths.length; i += 1) {
      ctx.stroke(new Path2D(spec.paths[i]));
    }
  }

  if (spec.circles) {
    for (let i = 0; i < spec.circles.length; i += 1) {
      const c = spec.circles[i];
      ctx.beginPath();
      ctx.arc(c.cx, c.cy, c.r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  if (spec.lines) {
    ctx.beginPath();
    for (let i = 0; i < spec.lines.length; i += 1) {
      const l = spec.lines[i];
      ctx.moveTo(l.x1, l.y1);
      ctx.lineTo(l.x2, l.y2);
    }
    ctx.stroke();
  }

  if (spec.polylines) {
    for (let i = 0; i < spec.polylines.length; i += 1) {
      const nums = spec.polylines[i]
        .trim()
        .split(/[\s,]+/)
        .map(Number)
        .filter((n) => Number.isFinite(n));
      if (nums.length >= 4) {
        ctx.beginPath();
        ctx.moveTo(nums[0], nums[1]);
        for (let k = 2; k + 1 < nums.length; k += 2) {
          ctx.lineTo(nums[k], nums[k + 1]);
        }
        ctx.stroke();
      }
    }
  }

  ctx.restore();
}

function selectLineIconWord(
  words: Array<{ text: string; iconKey?: string }>,
): { wordIdx: number; iconId: CanonicalIconId } | null {
  let explicitMatch: { wordIdx: number; iconId: CanonicalIconId } | null = null;
  let bestConcrete: { wordIdx: number; iconId: CanonicalIconId; len: number } | null = null;

  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    if (w.iconKey) {
      const id = resolveWordIcon(w.text, w.iconKey);
      if (id) {
        explicitMatch = { wordIdx: i, iconId: id };
        break;
      }
    }
    const id = resolveWordIcon(w.text);
    if (id) {
      const len = w.text.replace(/[^a-zA-Z0-9]/g, "").length;
      if (!bestConcrete || len > bestConcrete.len) {
        bestConcrete = { wordIdx: i, iconId: id, len };
      }
    }
  }

  if (explicitMatch) return explicitMatch;
  if (bestConcrete) return { wordIdx: bestConcrete.wordIdx, iconId: bestConcrete.iconId };
  return null;
}

function sampleLineDots(
  mainCtx: CanvasRenderingContext2D,
  sampleCanvas: HTMLCanvasElement,
  width: number,
  height: number,
  cx: number,
  cy: number,
  availH: number,
  lineIdx: number,
  words: Array<{ text: string; iconKey?: string }>,
  textScale: number,
  fontFamily: string,
): SampledLineData {
  if (lineIdx < 0 || words.length === 0) {
    return { lineIdx: -1, fontPx: 42, gridStep: 4, words: [], wordDots: [] };
  }

  const iconChoice = selectLineIconWord(words);
  const maxLineW = Math.min(width * 0.74, 860);
  const maxBlockH = availH * 0.62;

  let fontPx = Math.min(
    92,
    Math.max(38, Math.min(width * 0.068, height * 0.105) * textScale),
  );

  const buildWrap = (fPx: number) => {
    mainCtx.font = `700 ${fPx}px ${fontFamily}`;
    const spaceW = mainCtx.measureText(" ").width * 1.15;
    const iconSize = fPx * 0.9;
    const iconGap = fPx * 0.22;

    const itemWidths = words.map((w, i) => {
      const tw = mainCtx.measureText(w.text).width;
      const hasIc = iconChoice !== null && iconChoice.wordIdx === i;
      return {
        textW: tw,
        hasIcon: hasIc,
        totalW: tw + (hasIc ? iconSize + iconGap : 0),
      };
    });

    const rows: number[][] = [];
    let currentRow: number[] = [];
    let currentRowW = 0;

    for (let i = 0; i < words.length; i += 1) {
      const addW = itemWidths[i].totalW;
      const nextW = currentRow.length === 0 ? addW : currentRowW + spaceW + addW;
      if (currentRow.length > 0 && nextW > maxLineW) {
        rows.push(currentRow);
        currentRow = [i];
        currentRowW = addW;
      } else {
        currentRow.push(i);
        currentRowW = nextW;
      }
    }
    if (currentRow.length > 0) rows.push(currentRow);

    const rowH = fPx * 1.18;
    const totalH = rows.length * rowH;
    let maxRowW = 0;
    for (let r = 0; r < rows.length; r += 1) {
      let rw = 0;
      for (let k = 0; k < rows[r].length; k += 1) {
        rw += itemWidths[rows[r][k]].totalW + (k > 0 ? spaceW : 0);
      }
      if (rw > maxRowW) maxRowW = rw;
    }

    return { rows, itemWidths, spaceW, iconSize, iconGap, rowH, totalH, maxRowW };
  };

  let layout = buildWrap(fontPx);
  while (
    fontPx > 22 &&
    (layout.rows.length > 3 || layout.totalH > maxBlockH || layout.maxRowW > maxLineW * 1.05)
  ) {
    fontPx = Math.max(22, fontPx - 4);
    layout = buildWrap(fontPx);
  }

  const wordBoxes: WordBox[] = new Array(words.length);
  const blockTopY = cy - layout.totalH * 0.5;
  let blockLeft = Infinity;
  let blockTop = Infinity;
  let blockRight = -Infinity;
  let blockBottom = -Infinity;

  for (let r = 0; r < layout.rows.length; r += 1) {
    const idxs = layout.rows[r];
    let rw = 0;
    for (let k = 0; k < idxs.length; k += 1) {
      rw += layout.itemWidths[idxs[k]].totalW + (k > 0 ? layout.spaceW : 0);
    }

    let cursorX = cx - rw * 0.5;
    const rowCenterY = blockTopY + (r + 0.5) * layout.rowH;
    const halfBoxH = fontPx * 0.62;

    for (let k = 0; k < idxs.length; k += 1) {
      const wi = idxs[k];
      const item = layout.itemWidths[wi];
      const boxLeft = cursorX;
      const boxRight = cursorX + item.totalW;
      const iconLeft = cursorX;
      const wordCenterX =
        cursorX + (item.hasIcon ? layout.iconSize + layout.iconGap : 0) + item.textW * 0.5;
      const boxTop = rowCenterY - halfBoxH;
      const boxBottom = rowCenterY + halfBoxH;

      wordBoxes[wi] = {
        wordIdx: wi,
        text: words[wi].text,
        wordCenterX,
        rowCenterY,
        boxLeft,
        boxTop,
        boxRight,
        boxBottom,
        hasIcon: item.hasIcon,
        iconId: item.hasIcon && iconChoice ? iconChoice.iconId : null,
        iconLeft,
        iconSize: layout.iconSize,
      };

      if (boxLeft < blockLeft) blockLeft = boxLeft;
      if (boxTop < blockTop) blockTop = boxTop;
      if (boxRight > blockRight) blockRight = boxRight;
      if (boxBottom > blockBottom) blockBottom = boxBottom;

      cursorX = boxRight + layout.spaceW;
    }
  }

  // Offscreen sampling canvas with generous 24px padding to avoid ascender/descender clipping
  const pad = 24;
  const originX = Math.floor(blockLeft - pad);
  const originY = Math.floor(blockTop - pad);
  const needW = Math.max(64, Math.ceil(blockRight - blockLeft + pad * 2));
  const needH = Math.max(64, Math.ceil(blockBottom - blockTop + pad * 2));

  if (sampleCanvas.width < needW) sampleCanvas.width = needW;
  if (sampleCanvas.height < needH) sampleCanvas.height = needH;

  const sctx = sampleCanvas.getContext("2d", { willReadFrequently: true });
  if (!sctx) {
    return {
      lineIdx,
      fontPx,
      gridStep: 4,
      words: wordBoxes,
      wordDots: words.map(() => []),
    };
  }

  let gridStep = Math.max(4, Math.min(5, Math.round(fontPx * 0.056)));
  let finalWordDots: DotPoint[][] = [];

  for (let pass = 0; pass < 4; pass += 1) {
    const perWord: DotPoint[][] = new Array(words.length);
    let totalDots = 0;

    for (let w = 0; w < wordBoxes.length; w += 1) {
      const wb = wordBoxes[w];
      sctx.clearRect(0, 0, needW, needH);
      sctx.font = `700 ${fontPx}px ${fontFamily}`;
      sctx.textAlign = "center";
      sctx.textBaseline = "middle";
      sctx.fillStyle = "#FFFFFF";
      sctx.fillText(wb.text, wb.wordCenterX - originX, wb.rowCenterY - originY);

      if (wb.hasIcon && wb.iconId) {
        drawIconSpec(
          sctx,
          wb.iconId,
          wb.iconLeft - originX,
          wb.rowCenterY - wb.iconSize * 0.5 - originY,
          wb.iconSize,
        );
      }

      const screenMinX = wb.boxLeft - 14;
      const screenMaxX = wb.boxRight + 14;
      const screenMinY = wb.boxTop - 16;
      const screenMaxY = wb.boxBottom + 16;

      const oxMin = Math.max(0, Math.floor(screenMinX - originX));
      const oxMax = Math.min(needW - 1, Math.ceil(screenMaxX - originX));
      const oyMin = Math.max(0, Math.floor(screenMinY - originY));
      const oyMax = Math.min(needH - 1, Math.ceil(screenMaxY - originY));
      const boxW = oxMax - oxMin + 1;
      const boxH = oyMax - oyMin + 1;

      const pts: DotPoint[] = [];
      if (boxW > 0 && boxH > 0) {
        const data = sctx.getImageData(oxMin, oyMin, boxW, boxH).data;
        const startSX = Math.ceil(screenMinX / gridStep) * gridStep;
        const startSY = Math.ceil(screenMinY / gridStep) * gridStep;

        for (let sy = startSY; sy <= screenMaxY; sy += gridStep) {
          const oy = Math.round(sy - originY);
          if (oy < oyMin || oy > oyMax) continue;
          const rowOff = (oy - oyMin) * boxW * 4;
          for (let sx = startSX; sx <= screenMaxX; sx += gridStep) {
            const ox = Math.round(sx - originX);
            if (ox < oxMin || ox > oxMax) continue;
            if (data[rowOff + (ox - oxMin) * 4 + 3] > 115) {
              pts.push({ x: sx, y: sy });
            }
          }
        }
      }

      perWord[w] = pts;
      totalDots += pts.length;
    }

    finalWordDots = perWord;
    if (totalDots <= MAX_LYRIC_DOTS || gridStep >= 7) break;
    gridStep += 1;
  }

  return {
    lineIdx,
    fontPx,
    gridStep,
    words: wordBoxes,
    wordDots: finalWordDots,
  };
}

export const ParticleMorph: FC<RendererProps> = (props) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const roseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lyricSampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef<RendererProps>(props);
  propsRef.current = props;

  const wakeRef = useRef<() => void>(() => {});

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    const roseCanvas = document.createElement("canvas");
    paintBotanicalRose(roseCanvas);
    roseCanvasRef.current = roseCanvas;

    const lyricSampleCanvas = document.createElement("canvas");
    lyricSampleCanvasRef.current = lyricSampleCanvas;

    const pool = createParticlePool();
    let activeCount = 0;

    let width = 0;
    let height = 0;
    let cx = 0;
    let cy = 0;
    let availH = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
    let initialized = false;

    let currentMode: ParticleSubMode = propsRef.current.settings.particleSubMode;
    let cachedTintPrimary = propsRef.current.palette.primary;
    let sculptureTintCss = buildSculptureTintCss(cachedTintPrimary);

    // Accumulated smooth motion state (zero wall-clock jump on resume)
    let spinAngle = 0;
    let roseTime = 0;
    let motionEnergy = propsRef.current.isPlaying ? 1 : 0;
    let morphEnergy = 0;

    // Decoupled lyric tracking
    let cachedVideoId: string | null = propsRef.current.videoId;
    let cachedLinesRef: LyricLine[] = propsRef.current.lines;
    let cachedDisplayLineIdx = -1;
    let cachedEffectiveWordIdx = -1;
    let cachedIsBreathHold = false;
    let cachedTextScale = propsRef.current.settings.textScale;
    let cachedFontFamily = propsRef.current.settings.fontFamily;
    let cachedSampleW = 0;
    let cachedSampleH = 0;

    let sampledLine: SampledLineData = {
      lineIdx: -1,
      fontPx: 42,
      gridStep: 4,
      words: [],
      wordDots: [],
    };

    let rafId: number | null = null;
    let lastFrameMs = performance.now();

    const getHomeCoord = (i: number, out: [number, number]): void => {
      if (currentMode === "record") {
        const ang = pool.homeAngle[i] + spinAngle;
        const r = pool.homeR[i];
        out[0] = cx + Math.cos(ang) * r;
        out[1] = cy + Math.sin(ang) * r;
      } else {
        const swayW = pool.homeR[i];
        const phase = pool.homeAngle[i];
        const swayX = Math.sin(roseTime * 0.9 + phase) * 3.5 * swayW;
        const swayY = Math.cos(roseTime * 0.72 + phase * 0.7) * 2.2 * swayW;
        out[0] = cx + pool.homeX[i] + swayX;
        out[1] = cy + pool.homeY[i] + swayY;
      }
    };

    const rebuildSculpture = (snapToHome: boolean, applySwirl: boolean) => {
      const nextCount =
        currentMode === "record"
          ? buildRecordLattice(pool, width, height)
          : buildRoseLattice(pool, roseCanvas, width, height);

      const prevCount = activeCount;
      activeCount = nextCount;

      const tmp: [number, number] = [0, 0];
      for (let i = 0; i < activeCount; i += 1) {
        if (snapToHome || i >= prevCount) {
          getHomeCoord(i, tmp);
          pool.px[i] = tmp[0];
          pool.py[i] = tmp[1];
          pool.vx[i] = 0;
          pool.vy[i] = 0;
          pool.assignedWordIdx[i] = -1;
          pool.isLockedHome[i] = 1;
        } else if (applySwirl && pool.assignedWordIdx[i] === -1) {
          pool.isLockedHome[i] = 0;
          const dx = pool.px[i] - cx;
          const dy = pool.py[i] - cy;
          const dist = Math.hypot(dx, dy) + 1;
          const swirl = Math.min(480, dist * 0.95);
          pool.vx[i] += (-dy / dist) * swirl;
          pool.vy[i] += (dx / dist) * swirl;
        }
      }
      // Clear any leftover slots beyond activeCount
      for (let i = activeCount; i < MAX_PARTICLES; i += 1) {
        pool.assignedWordIdx[i] = -1;
        pool.isLockedHome[i] = 1;
      }
    };

    const releaseAllWords = (withImpulse: boolean) => {
      for (let i = 0; i < activeCount; i += 1) {
        if (pool.assignedWordIdx[i] >= 0) {
          pool.assignedWordIdx[i] = -1;
          pool.isLockedHome[i] = 0;
          if (withImpulse) {
            const ang = detJitterSigned(i * 3) * Math.PI;
            const spd = 40 + Math.abs(detJitterSigned(i * 7)) * 100;
            pool.vx[i] += Math.cos(ang) * spd;
            pool.vy[i] += Math.sin(ang) * spd;
          }
        }
      }
    };

    const claimWordParticles = (
      wordIdx: number,
      snapImmediately: boolean,
      withArcKick: boolean,
    ) => {
      const targets = sampledLine.wordDots[wordIdx];
      const wb = sampledLine.words[wordIdx];
      if (!targets || targets.length === 0 || !wb) return;

      const idxBuf = pool.claimScratchIdx;
      const scoreBuf = pool.claimScratchScore;
      let avail = 0;

      const wcx = wb.wordCenterX;
      const wcy = wb.rowCenterY;

      for (let i = 0; i < activeCount; i += 1) {
        if (pool.assignedWordIdx[i] === -1) {
          idxBuf[avail] = i;
          const dist = Math.hypot(pool.px[i] - wcx, pool.py[i] - wcy);
          scoreBuf[avail] = dist + detJitterSigned(i + wordIdx * 97) * 85;
          avail += 1;
        }
      }

      const k = Math.min(targets.length, avail);
      if (k <= 0) return;

      quickSelectSmallest(idxBuf, scoreBuf, avail, k);

      for (let j = 0; j < k; j += 1) {
        const pIdx = idxBuf[j];
        const t = targets[j];
        pool.assignedWordIdx[pIdx] = wordIdx;
        pool.isLockedHome[pIdx] = 0;
        pool.tx[pIdx] = t.x;
        pool.ty[pIdx] = t.y;

        if (snapImmediately) {
          pool.px[pIdx] = t.x;
          pool.py[pIdx] = t.y;
          pool.vx[pIdx] = 0;
          pool.vy[pIdx] = 0;
        } else if (withArcKick) {
          const dx = t.x - pool.px[pIdx];
          const dy = t.y - pool.py[pIdx];
          const dist = Math.hypot(dx, dy) + 1;
          const side = detJitterSigned(pIdx + j * 13) >= 0 ? 1 : -1;
          const kick = Math.min(180, dist * 0.36) * side;
          pool.vx[pIdx] += (-dy / dist) * kick;
          pool.vy[pIdx] += (dx / dist) * kick;
        }
      }
    };

    const syncStateFromProps = (snapInitial: boolean) => {
      if (width <= 0 || height <= 0) return;

      const p = propsRef.current;

      if (p.palette.primary !== cachedTintPrimary) {
        cachedTintPrimary = p.palette.primary;
        sculptureTintCss = buildSculptureTintCss(cachedTintPrimary);
      }

      // Check Record <-> Magnetic Rose switch
      const nextMode = p.settings.particleSubMode;
      let modeSwitched = false;
      if (nextMode !== currentMode) {
        currentMode = nextMode;
        modeSwitched = true;
        morphEnergy = 1.0;
        rebuildSculpture(false, true);
      }

      const resolved = resolveDisplayState(
        p.lines,
        p.activeLineIndex,
        p.activeWordIndex,
        p.currentTime,
      );

      const videoChanged = p.videoId !== cachedVideoId;
      const linesChanged = p.lines !== cachedLinesRef;
      const layoutDirty =
        videoChanged ||
        linesChanged ||
        width !== cachedSampleW ||
        height !== cachedSampleH ||
        p.settings.textScale !== cachedTextScale ||
        p.settings.fontFamily !== cachedFontFamily;
      const lineChanged = videoChanged || resolved.displayLineIdx !== cachedDisplayLineIdx;

      if (snapInitial) {
        rebuildSculpture(true, false);
        sampledLine = sampleLineDots(
          ctx,
          lyricSampleCanvas,
          width,
          height,
          cx,
          cy,
          availH,
          resolved.displayLineIdx,
          resolved.words,
          p.settings.textScale,
          p.settings.fontFamily,
        );
        if (resolved.displayLineIdx >= 0) {
          for (let w = 0; w <= resolved.effectiveWordIdx; w += 1) {
            claimWordParticles(w, true, false);
          }
        }
        cachedVideoId = p.videoId;
        cachedLinesRef = p.lines;
        cachedDisplayLineIdx = resolved.displayLineIdx;
        cachedEffectiveWordIdx = resolved.effectiveWordIdx;
        cachedIsBreathHold = resolved.isBreathHold;
        cachedTextScale = p.settings.textScale;
        cachedFontFamily = p.settings.fontFamily;
        cachedSampleW = width;
        cachedSampleH = height;
        initialized = true;
        return;
      }

      if (layoutDirty || lineChanged) {
        const isFreshResizeOrSettings = !lineChanged && !videoChanged && layoutDirty;
        sampledLine = sampleLineDots(
          ctx,
          lyricSampleCanvas,
          width,
          height,
          cx,
          cy,
          availH,
          resolved.displayLineIdx,
          resolved.words,
          p.settings.textScale,
          p.settings.fontFamily,
        );

        releaseAllWords(lineChanged && !isFreshResizeOrSettings && p.isPlaying);

        if (resolved.displayLineIdx >= 0) {
          const snapClaim = !p.isPlaying || isFreshResizeOrSettings;
          for (let w = 0; w <= resolved.effectiveWordIdx; w += 1) {
            claimWordParticles(w, snapClaim, !snapClaim);
          }
        }

        cachedVideoId = p.videoId;
        cachedLinesRef = p.lines;
        cachedDisplayLineIdx = resolved.displayLineIdx;
        cachedEffectiveWordIdx = resolved.effectiveWordIdx;
        cachedIsBreathHold = resolved.isBreathHold;
        cachedTextScale = p.settings.textScale;
        cachedFontFamily = p.settings.fontFamily;
        cachedSampleW = width;
        cachedSampleH = height;
        return;
      }

      // Same line: check word progress or seek backward
      if (resolved.effectiveWordIdx !== cachedEffectiveWordIdx) {
        if (
          resolved.effectiveWordIdx > cachedEffectiveWordIdx &&
          p.isPlaying &&
          !modeSwitched
        ) {
          // Organic sweeping-wake detachment for newly revealed word(s)
          for (let w = cachedEffectiveWordIdx + 1; w <= resolved.effectiveWordIdx; w += 1) {
            claimWordParticles(w, false, true);
          }
        } else {
          // Seek backward or paused word step: cleanly rebuild claimed set
          releaseAllWords(false);
          if (resolved.displayLineIdx >= 0) {
            const snapClaim = !p.isPlaying;
            for (let w = 0; w <= resolved.effectiveWordIdx; w += 1) {
              claimWordParticles(w, snapClaim, false);
            }
          }
        }
        cachedEffectiveWordIdx = resolved.effectiveWordIdx;
      }

      cachedIsBreathHold = resolved.isBreathHold;
    };

    const drawFrame = () => {
      if (width <= 0 || height <= 0) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Pass 1: Pure pitch-black clear
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, width, height);

      const wordCountRevealed =
        cachedDisplayLineIdx >= 0 ? Math.min(cachedEffectiveWordIdx + 1, sampledLine.words.length) : 0;
      const dimPad = 12;

      // Pass 2: Sculpture dots partitioned into 4 alpha buckets (zero-GC pre-allocated buffers)
      const b0 = pool.bucket0;
      const b1 = pool.bucket1;
      const b2 = pool.bucket2;
      const b3 = pool.bucket3;
      let c0 = 0;
      let c1 = 0;
      let c2 = 0;
      let c3 = 0;

      for (let i = 0; i < activeCount; i += 1) {
        if (pool.assignedWordIdx[i] !== -1) continue;

        let alpha = pool.homeAlpha[i];
        if (currentMode === "record" && alpha > 0.2 && alpha < 0.7) {
          // Live diagonal vinyl specular sheen
          const liveAng = pool.homeAngle[i] + spinAngle;
          const sheen = 0.5 + 0.5 * Math.cos(2 * (liveAng - 0.72));
          alpha = Math.min(0.68, alpha + sheen * 0.24);
        }

        // Per-word contrast dimming (not one giant dark box)
        if (wordCountRevealed > 0) {
          const x = pool.px[i];
          const y = pool.py[i];
          for (let w = 0; w < wordCountRevealed; w += 1) {
            const wb = sampledLine.words[w];
            if (
              x >= wb.boxLeft - dimPad &&
              x <= wb.boxRight + dimPad &&
              y >= wb.boxTop - dimPad &&
              y <= wb.boxBottom + dimPad
            ) {
              alpha *= 0.36;
              break;
            }
          }
        }

        if (alpha < 0.26) {
          b0[c0] = i;
          c0 += 1;
        } else if (alpha < 0.44) {
          b1[c1] = i;
          c1 += 1;
        } else if (alpha < 0.68) {
          b2[c2] = i;
          c2 += 1;
        } else {
          b3[c3] = i;
          c3 += 1;
        }
      }

      const bucketArrays = [b0, b1, b2, b3];
      const bucketCounts = [c0, c1, c2, c3];
      ctx.fillStyle = sculptureTintCss;
      for (let b = 0; b < 4; b += 1) {
        const len = bucketCounts[b];
        if (len === 0) continue;
        const list = bucketArrays[b];
        ctx.globalAlpha = BUCKET_ALPHAS[b];
        for (let k = 0; k < len; k += 1) {
          const i = list[k];
          const d = pool.homeSize[i] * 1.45;
          const r = d * 0.5;
          ctx.fillRect(pool.px[i] - r, pool.py[i] - r, d, d);
        }
      }

      // Pass 3: Settled dot-matrix lyric & icon particles in ONE batched crisp #FFFFFF path
      const lyricRadius = Math.max(1.25, sampledLine.gridStep * 0.36);
      ctx.globalAlpha = cachedIsBreathHold ? 0.48 : 0.8;
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      for (let i = 0; i < activeCount; i += 1) {
        if (pool.assignedWordIdx[i] < 0) continue;
        const speedSq = pool.vx[i] * pool.vx[i] + pool.vy[i] * pool.vy[i];
        if (speedSq > STREAK_SPEED_SQ) continue;
        const x = pool.px[i];
        const y = pool.py[i];
        ctx.moveTo(x + lyricRadius, y);
        ctx.arc(x, y, lyricRadius, 0, Math.PI * 2);
      }
      ctx.fill();

      // Pass 4: Frame-rate-independent velocity motion streaks in ONE batched stroke()
      let hasStreaks = false;
      ctx.beginPath();
      for (let i = 0; i < activeCount; i += 1) {
        if (pool.assignedWordIdx[i] === -1 && pool.isLockedHome[i] === 1) continue;
        const vx = pool.vx[i];
        const vy = pool.vy[i];
        const speedSq = vx * vx + vy * vy;
        if (speedSq <= STREAK_SPEED_SQ) continue;
        const speed = Math.sqrt(speedSq);
        const streakLen = Math.min(20, Math.max(3, speed * 0.018));
        const x = pool.px[i];
        const y = pool.py[i];
        ctx.moveTo(x, y);
        ctx.lineTo(x - (vx / speed) * streakLen, y - (vy / speed) * streakLen);
        hasStreaks = true;
      }
      if (hasStreaks) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
        ctx.lineWidth = Math.max(1.6, sampledLine.gridStep * 0.44);
        ctx.lineCap = "round";
        ctx.stroke();
      }

      ctx.globalAlpha = 1;
    };

    const tick = (now: number) => {
      rafId = null;
      if (width <= 0 || height <= 0) return;

      const dt = Math.min(MAX_DT, Math.max(MIN_DT, (now - lastFrameMs) / 1000));
      lastFrameMs = now;

      const p = propsRef.current;
      syncStateFromProps(!initialized);

      // Smooth motion & morph energies
      const targetMotion = p.isPlaying ? 1 : 0;
      const motionRate = p.isPlaying ? 5.5 : 3.0;
      motionEnergy += (targetMotion - motionEnergy) * Math.min(1, dt * motionRate);
      if (!p.isPlaying && motionEnergy < 0.002) motionEnergy = 0;

      morphEnergy *= Math.exp(-3.0 * dt);
      if (morphEnergy < 0.002) morphEnergy = 0;

      // Accumulated continuous angles (zero wall-clock jump on resume)
      if (currentMode === "record") {
        spinAngle += dt * 0.16 * motionEnergy;
      } else {
        roseTime += dt * 0.55 * motionEnergy;
      }

      // Sub-stepped spring-damper physics with spring-to-lock handoff
      const subSteps = dt > 0.016 ? 2 : 1;
      const sdt = dt / subSteps;
      const tmp: [number, number] = [0, 0];

      let unlockedSculptureCount = 0;
      let maxLyricDistSq = 0;
      let maxLyricVelSq = 0;

      for (let s = 0; s < subSteps; s += 1) {
        const isLastStep = s === subSteps - 1;
        for (let i = 0; i < activeCount; i += 1) {
          const wordIdx = pool.assignedWordIdx[i];

          if (wordIdx === -1) {
            getHomeCoord(i, tmp);
            const hx = tmp[0];
            const hy = tmp[1];

            if (pool.isLockedHome[i] === 1) {
              pool.px[i] = hx;
              pool.py[i] = hy;
              pool.vx[i] = 0;
              pool.vy[i] = 0;
              continue;
            }

            const dx = hx - pool.px[i];
            const dy = hy - pool.py[i];
            let vx = pool.vx[i] + (dx * 58 - pool.vx[i] * 14.0) * sdt;
            let vy = pool.vy[i] + (dy * 58 - pool.vy[i] * 14.0) * sdt;

            if (vx > MAX_VELOCITY) vx = MAX_VELOCITY;
            else if (vx < -MAX_VELOCITY) vx = -MAX_VELOCITY;
            if (vy > MAX_VELOCITY) vy = MAX_VELOCITY;
            else if (vy < -MAX_VELOCITY) vy = -MAX_VELOCITY;

            pool.vx[i] = vx;
            pool.vy[i] = vy;
            pool.px[i] += vx * sdt;
            pool.py[i] += vy * sdt;

            if (isLastStep) {
              const dSq = dx * dx + dy * dy;
              const vSq = vx * vx + vy * vy;
              if (dSq < 1.2 && vSq < 225 && morphEnergy < 0.02) {
                pool.px[i] = hx;
                pool.py[i] = hy;
                pool.vx[i] = 0;
                pool.vy[i] = 0;
                pool.isLockedHome[i] = 1;
              } else {
                unlockedSculptureCount += 1;
              }
            }
          } else {
            const dx = pool.tx[i] - pool.px[i];
            const dy = pool.ty[i] - pool.py[i];
            let vx = pool.vx[i] + (dx * 140 - pool.vx[i] * 22.0) * sdt;
            let vy = pool.vy[i] + (dy * 140 - pool.vy[i] * 22.0) * sdt;

            if (vx > MAX_VELOCITY) vx = MAX_VELOCITY;
            else if (vx < -MAX_VELOCITY) vx = -MAX_VELOCITY;
            if (vy > MAX_VELOCITY) vy = MAX_VELOCITY;
            else if (vy < -MAX_VELOCITY) vy = -MAX_VELOCITY;

            pool.vx[i] = vx;
            pool.vy[i] = vy;
            pool.px[i] += vx * sdt;
            pool.py[i] += vy * sdt;

            if (isLastStep) {
              const dSq = dx * dx + dy * dy;
              const vSq = vx * vx + vy * vy;
              if (dSq > maxLyricDistSq) maxLyricDistSq = dSq;
              if (vSq > maxLyricVelSq) maxLyricVelSq = vSq;
            }
          }
        }
      }

      drawFrame();

      const settled =
        !p.isPlaying &&
        motionEnergy < 0.002 &&
        morphEnergy < 0.002 &&
        unlockedSculptureCount === 0 &&
        maxLyricDistSq < 0.45 &&
        maxLyricVelSq < 0.35;

      if (!settled) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const wakeLoop = () => {
      if (width <= 0 || height <= 0) return;
      if (rafId === null) {
        lastFrameMs = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };
    wakeRef.current = wakeLoop;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const nextW = Math.max(1, Math.round(rect.width));
      const nextH = Math.max(1, Math.round(rect.height));
      const nextDpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);

      if (nextW === width && nextH === height && nextDpr === dpr) return;
      width = nextW;
      height = nextH;
      dpr = nextDpr;
      const topSafe = 96;
      const bottomSafe = 28;
      availH = Math.max(200, height - topSafe - bottomSafe);
      cx = width * 0.5;
      cy = topSafe + availH * 0.5;

      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      rebuildSculpture(true, false);
      syncStateFromProps(!initialized);
      drawFrame();
      wakeLoop();
    };

    const ro = new ResizeObserver(resize);
    ro.observe(container);
    resize();

    return () => {
      ro.disconnect();
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      wakeRef.current = () => {};
    };
  }, []);

  useEffect(() => {
    wakeRef.current();
  }, [
    props.isPlaying,
    props.lines,
    props.activeLineIndex,
    props.activeWordIndex,
    props.videoId,
    props.currentTime,
    props.palette.primary,
    props.palette.secondary,
    props.settings.particleSubMode,
    props.settings.textScale,
    props.settings.fontFamily,
  ]);

  return (
    <div
      ref={containerRef}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        background: "#000000",
        overflow: "hidden",
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          width: "100%",
          height: "100%",
          display: "block",
          background: "#000000",
        }}
      />
    </div>
  );
};
