import { type FC, useEffect, useRef } from "react";
import { getLineSymbol } from "../core/iconMap";
import { resolveStyleFont } from "./fontRegistry";
import { getSafeAreaInsets, type SafeAreaInsets } from "../core/safeArea";
import type { RendererProps } from "../types/vybr";

function toMonoSymbol(sym: string | null): string | null {
  if (!sym) return null;
  return sym === "⚡" ? "⚡\uFE0E" : sym;
}

type ViewportTier = "phone-portrait" | "phone-landscape" | "regular";

function getViewportTier(width: number, height: number): ViewportTier {
  if (width < 560) return "phone-portrait";
  if (height < 500) return "phone-landscape";
  return "regular";
}

function getMaxClusterWords(tier: ViewportTier): number {
  if (tier === "phone-portrait") return 10;
  if (tier === "phone-landscape") return 12;
  return 18;
}

const DUST_COUNT = 140;
const SPRITE_SIZE = 48;
const OUTGOING_FADE_SEC = 0.42;
const ROLLOVER_TEXT_FADE_SEC = 0.07;
const LINE_DRAW_SEC = 0.185;
const BIRTH_FADE_SEC = 0.175;

type Archetype =
  | "twin-dipole"
  | "cassiopeia-zigzag"
  | "orion-polygon"
  | "starburst-orbit"
  | "free-wander";

const ARCHETYPES: readonly Archetype[] = [
  "twin-dipole",
  "cassiopeia-zigzag",
  "orion-polygon",
  "starburst-orbit",
  "free-wander",
];

interface Rgb {
  r: number;
  g: number;
  b: number;
}

interface DustStar {
  xFrac: number;
  yFrac: number;
  radius: number;
  alpha: number;
  phase: number;
  speed: number;
  depth: number;
  isGlint: boolean;
  tint: 0 | 1 | 2;
}

interface ClusterWordSource {
  word: string;
  lineIdx: number;
  wordIdx: number;
}

interface RawCluster {
  clusterId: number;
  words: ClusterWordSource[];
}

interface PlacedNode {
  word: string;
  x: number;
  y: number;
  z: number;
  settledW: number;
  activeW: number;
  activeFontPx: number;
  isSparkleStar: boolean;
  labelPlacement: "below" | "above";
}

interface CrossChord {
  from: number;
  to: number;
}

interface PlacedCluster {
  clusterId: number;
  archetype: Archetype;
  nodes: PlacedNode[];
  crossChords: CrossChord[];
  settledFontPx: number;
}

interface NodeAnimState {
  lineProgress: number;
  birthAlpha: number;
  emphasis: number;
  starFlare: number;
}

interface FadingClusterSnapshot {
  nodes: PlacedNode[];
  crossChords: CrossChord[];
  settledFontPx: number;
  revealedCount: number;
  animStates: NodeAnimState[];
  fadeAlpha: number;
  elapsedSec: number;
  isRollover: boolean;
}

interface SpriteSet {
  primaryHex: string;
  secondaryHex: string;
  secondaryRgb: Rgb;
  legiblePrimaryHex: string;
  activeTextHex: string;
  primary: HTMLCanvasElement;
  white: HTMLCanvasElement;
}

interface LineLookupEntry {
  wordTargets: Array<{ clusterId: number; nodeIdx: number }>;
  lastTarget: { clusterId: number; nodeIdx: number };
}

interface Point2D {
  x: number;
  y: number;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function parseHexRgb(hex: string): Rgb {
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
  return { r: 255, g: 59, b: 92 };
}

function rgbToHex(rgb: Rgb): string {
  const hex2 = (v: number) =>
    clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0").toUpperCase();
  return `#${hex2(rgb.r)}${hex2(rgb.g)}${hex2(rgb.b)}`;
}

function luminance01(rgb: Rgb): number {
  return (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
}

function ensureLegibleTextHex(hexColor: string): string {
  const rgb = parseHexRgb(hexColor);
  if (luminance01(rgb) >= 0.62) {
    return rgbToHex(rgb);
  }
  let { r, g, b } = rgb;
  for (let i = 0; i < 14; i += 1) {
    r += (255 - r) * 0.18;
    g += (255 - g) * 0.18;
    b += (255 - b) * 0.18;
    if (luminance01({ r, g, b }) >= 0.62) break;
  }
  return rgbToHex({ r, g, b });
}

function tintWhiteTowardHex(hexColor: string, amount: number): string {
  const rgb = parseHexRgb(hexColor);
  return rgbToHex({
    r: 255 + (rgb.r - 255) * amount,
    g: 255 + (rgb.g - 255) * amount,
    b: 255 + (rgb.b - 255) * amount,
  });
}

function createGlowSprite(hexColor: string, size = SPRITE_SIZE): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const { r, g, b } = parseHexRgb(hexColor);
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, "rgba(255, 255, 255, 1)");
  grad.addColorStop(
    0.2,
    `rgba(${Math.min(255, r + 55)}, ${Math.min(255, g + 55)}, ${Math.min(255, b + 55)}, 0.85)`,
  );
  grad.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, 0.28)`);
  grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outerR: number,
  innerR: number,
  fillStyle: string,
  alpha: number,
): void {
  if (alpha <= 0.01 || outerR <= 0.2) return;
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  ctx.moveTo(x, y - outerR);
  ctx.quadraticCurveTo(x + innerR * 0.35, y - innerR * 0.35, x + outerR, y);
  ctx.quadraticCurveTo(x + innerR * 0.35, y + innerR * 0.35, x, y + outerR);
  ctx.quadraticCurveTo(x - innerR * 0.35, y + innerR * 0.35, x - outerR, y);
  ctx.quadraticCurveTo(x - innerR * 0.35, y - innerR * 0.35, x, y - outerR);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function orient2D(a: Point2D, b: Point2D, c: Point2D): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function segmentsIntersect(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  // Ignore shared endpoints
  const eps = 0.001;
  if (
    (Math.abs(a.x - c.x) < eps && Math.abs(a.y - c.y) < eps) ||
    (Math.abs(a.x - d.x) < eps && Math.abs(a.y - d.y) < eps) ||
    (Math.abs(b.x - c.x) < eps && Math.abs(b.y - c.y) < eps) ||
    (Math.abs(b.x - d.x) < eps && Math.abs(b.y - d.y) < eps)
  ) {
    return false;
  }
  const o1 = orient2D(a, b, c);
  const o2 = orient2D(a, b, d);
  const o3 = orient2D(c, d, a);
  const o4 = orient2D(c, d, b);
  return ((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0));
}

function rectsOverlap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
): boolean {
  return (
    Math.abs(ax - bx) * 2 < aw + bw &&
    Math.abs(ay - by) * 2 < ah + bh
  );
}

function buildDustStars(seedKey: string): DustStar[] {
  const rng = mulberry32(hashSeed(`dust:${seedKey}`));
  const dust: DustStar[] = [];
  for (let i = 0; i < DUST_COUNT; i += 1) {
    const tier = rng();
    const isGlint = tier > 0.945;
    const isMid = !isGlint && tier > 0.74;
    const tintRoll = rng();
    const tint: 0 | 1 | 2 = tintRoll < 0.62 ? 0 : tintRoll < 0.84 ? 1 : 2;
    dust.push({
      xFrac: rng(),
      yFrac: rng(),
      radius: isGlint
        ? 2.6 + rng() * 1.4
        : isMid
          ? 1.0 + rng() * 0.65
          : 0.55 + rng() * 0.55,
      alpha: isGlint
        ? 0.24 + rng() * 0.16
        : isMid
          ? 0.18 + rng() * 0.16
          : 0.07 + rng() * 0.11,
      phase: rng() * Math.PI * 2,
      speed: isGlint ? 1.1 + rng() * 1.2 : 0.65 + rng() * 1.25,
      depth: (rng() - 0.5) * 140,
      isGlint,
      tint,
    });
  }
  return dust;
}

function partitionClusters(
  lines: RendererProps["lines"],
  maxClusterWords: number,
): {
  clusters: RawCluster[];
  lookup: Map<number, LineLookupEntry>;
} {
  const clusters: RawCluster[] = [];
  const lookup = new Map<number, LineLookupEntry>();
  let current: RawCluster | null = null;

  const flush = () => {
    if (current && current.words.length > 0) {
      clusters.push(current);
    }
    current = null;
  };

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
    const line = lines[lineIdx];
    const tokens =
      line.words.length > 0
        ? line.words.map((w) => w.text)
        : line.text.trim().split(/\s+/).filter(Boolean);

    if (tokens.length === 0) continue;

    if (
      current &&
      ((lineIdx > 0 && line.isPhraseBreakBefore === true) ||
        (tokens.length <= maxClusterWords &&
          current.words.length + tokens.length > maxClusterWords))
    ) {
      flush();
    }

    const wordTargets: Array<{ clusterId: number; nodeIdx: number }> = [];

    for (let wordIdx = 0; wordIdx < tokens.length; wordIdx += 1) {
      if (!current || current.words.length >= maxClusterWords) {
        flush();
        current = { clusterId: clusters.length, words: [] };
      }
      const nodeIdx = current.words.length;
      current.words.push({
        word: tokens[wordIdx],
        lineIdx,
        wordIdx,
      });
      wordTargets.push({ clusterId: current.clusterId, nodeIdx });
    }

    lookup.set(lineIdx, {
      wordTargets,
      lastTarget: wordTargets[wordTargets.length - 1],
    });
  }

  flush();
  return { clusters, lookup };
}

function reflectIntoRange(val: number, min: number, max: number): number {
  if (min >= max) return (min + max) * 0.5;
  let v = val;
  const span = max - min;
  if (v < min) {
    v = min + Math.min(span * 0.45, (min - v) % span);
  } else if (v > max) {
    v = max - Math.min(span * 0.45, (v - max) % span);
  }
  return clamp(v, min, max);
}

function placeCluster(
  ctx: CanvasRenderingContext2D,
  raw: RawCluster,
  videoId: string | null,
  prevArchetype: Archetype | null,
  prevAnchor: { x: number; y: number; z: number } | null,
  width: number,
  height: number,
  safe: SafeAreaInsets,
  tier: ViewportTier,
  fontFamily: string,
  textScale: number,
): PlacedCluster {
  const rng = mulberry32(hashSeed(`${videoId ?? "demo"}-cluster-${raw.clusterId}`));

  const availableArchetypes = ARCHETYPES.filter((a) => a !== prevArchetype);
  const archetype =
    availableArchetypes[Math.floor(rng() * availableArchetypes.length)] ?? "twin-dipole";

  const n = raw.words.length;
  let baseActiveFontPx: number;
  let settledFontPx: number;

  if (tier === "phone-portrait") {
    baseActiveFontPx = Math.min(34, Math.max(20, width * 0.068 * textScale));
    settledFontPx = clamp(Math.round(baseActiveFontPx * 0.42), 11, 15);
  } else if (tier === "phone-landscape") {
    baseActiveFontPx = Math.min(34, Math.max(18, height * 0.072 * textScale));
    settledFontPx = clamp(Math.round(baseActiveFontPx * 0.42), 11, 15);
  } else {
    baseActiveFontPx = Math.min(
      54,
      Math.max(24, Math.min(width * 0.032, height * 0.054) * textScale),
    );
    const settledFontRatio = n > 14 ? 0.39 : 0.42;
    const settledMaxPx = height <= 800 ? 20 : 24;
    settledFontPx = clamp(
      Math.round(baseActiveFontPx * settledFontRatio),
      12,
      settledMaxPx,
    );
  }

  const padX =
    (tier === "phone-portrait"
      ? Math.max(22, width * 0.06)
      : Math.max(88, width * 0.1)) + Math.max(safe.left, safe.right);
  const topBound =
    safe.top +
    (tier === "phone-landscape"
      ? 76
      : tier === "phone-portrait"
        ? 106
        : Math.max(132, height * 0.18));
  const bottomBound =
    height -
    safe.bottom -
    (tier === "phone-landscape"
      ? 34
      : tier === "phone-portrait"
        ? 54
        : Math.max(84, height * 0.12));
  const safeTop = Math.min(height * 0.5, topBound);
  const safeBot = Math.max(height * 0.5, bottomBound);
  const minDim = Math.min(width, height);
  const centerX = width * 0.5;
  const centerY = (safeTop + safeBot) * 0.5;

  // Measure real text widths at settled and active sizes
  const measurements = raw.words.map((item) => {
    ctx.font = `400 ${settledFontPx}px ${fontFamily}`;
    const settledW = ctx.measureText(item.word).width;

    ctx.font = `700 ${baseActiveFontPx}px ${fontFamily}`;
    let activeFontPx = baseActiveFontPx;
    let activeW = ctx.measureText(item.word).width;
    const maxAllowedActiveW = width * 0.84;
    if (activeW > maxAllowedActiveW && activeW > 0) {
      activeFontPx = Math.max(
        settledFontPx,
        baseActiveFontPx * (maxAllowedActiveW / activeW),
      );
      ctx.font = `700 ${activeFontPx}px ${fontFamily}`;
      activeW = ctx.measureText(item.word).width;
    }

    return { settledW, activeW, activeFontPx };
  });

  const nodes: PlacedNode[] = [];
  const primaryEdges: Array<{ a: Point2D; b: Point2D }> = [];
  const dipoleStartLeft = prevAnchor ? prevAnchor.x < width * 0.5 : rng() < 0.5;
  const dipoleSplit = Math.max(2, Math.floor(n * 0.48));
  const polygonAngleOffset = rng() * Math.PI * 2;
  const zigzagDir = prevAnchor
    ? prevAnchor.x < width * 0.5
      ? 1
      : -1
    : rng() < 0.5
      ? 1
      : -1;
  let lastAngle = rng() * Math.PI * 2;

  const sampleArchetypePoint = (
    nodeIdx: number,
    prev: PlacedNode | null,
    safeMinX: number,
    safeMaxX: number,
  ): Point2D => {
    const innerW = Math.max(40, safeMaxX - safeMinX);
    const innerH = Math.max(40, safeBot - safeTop);
    const t = n > 1 ? nodeIdx / (n - 1) : 0.5;

    if (!prev) {
      if (archetype === "twin-dipole") {
        const sideMin = dipoleStartLeft ? safeMinX : safeMinX + innerW * 0.55;
        const sideMax = dipoleStartLeft ? safeMinX + innerW * 0.42 : safeMaxX;
        return {
          x: sideMin + rng() * Math.max(20, sideMax - sideMin),
          y: safeTop + 20 + rng() * Math.max(20, innerH - 40),
        };
      }
      if (archetype === "cassiopeia-zigzag") {
        return {
          x: (zigzagDir > 0 ? safeMinX : safeMaxX) - zigzagDir * innerW * 0.08 * rng(),
          y: safeTop + innerH * (0.25 + rng() * 0.5),
        };
      }
      if (archetype === "starburst-orbit") {
        return {
          x: centerX + (rng() - 0.5) * innerW * 0.22,
          y: centerY + (rng() - 0.5) * innerH * 0.22,
        };
      }
      if (archetype === "orion-polygon") {
        const ang = polygonAngleOffset;
        return {
          x: reflectIntoRange(centerX + Math.cos(ang) * innerW * 0.36, safeMinX, safeMaxX),
          y: reflectIntoRange(centerY + Math.sin(ang) * innerH * 0.38, safeTop, safeBot),
        };
      }
      return {
        x: safeMinX + (0.18 + rng() * 0.64) * innerW,
        y: safeTop + 20 + rng() * Math.max(20, innerH - 40),
      };
    }

    if (archetype === "twin-dipole") {
      const inFirstCluster = nodeIdx < dipoleSplit;
      const isJumpNode = nodeIdx === dipoleSplit;
      const onLeft = inFirstCluster ? dipoleStartLeft : !dipoleStartLeft;
      const sideMin = onLeft ? safeMinX : safeMinX + innerW * 0.52;
      const sideMax = onLeft ? safeMinX + innerW * 0.48 : safeMaxX;

      if (isJumpNode) {
        return {
          x: sideMin + (0.15 + rng() * 0.7) * Math.max(20, sideMax - sideMin),
          y: safeTop + (0.12 + rng() * 0.76) * innerH,
        };
      }
      const ang = lastAngle + (rng() > 0.5 ? 1 : -1) * (0.7 + rng() * 1.3);
      const dist = minDim * (0.16 + rng() * 0.18);
      return {
        x: reflectIntoRange(prev.x + Math.cos(ang) * dist, sideMin, sideMax),
        y: reflectIntoRange(prev.y + Math.sin(ang) * dist, safeTop, safeBot),
      };
    }

    if (archetype === "cassiopeia-zigzag") {
      const sweepT = zigzagDir > 0 ? t : 1 - t;
      const targetX = safeMinX + sweepT * innerW + (rng() - 0.5) * innerW * 0.08;
      const high = nodeIdx % 2 === 0;
      const targetY = high
        ? safeTop + innerH * (0.08 + rng() * 0.28)
        : safeTop + innerH * (0.62 + rng() * 0.3);
      return {
        x: reflectIntoRange(targetX, safeMinX, safeMaxX),
        y: reflectIntoRange(targetY, safeTop, safeBot),
      };
    }

    if (archetype === "orion-polygon") {
      const ang = polygonAngleOffset + t * Math.PI * 2.15 + (rng() - 0.5) * 0.5;
      const radial = (nodeIdx % 3 === 0 ? 0.2 : 0.44) + (rng() - 0.5) * 0.1;
      return {
        x: reflectIntoRange(centerX + Math.cos(ang) * innerW * radial, safeMinX, safeMaxX),
        y: reflectIntoRange(centerY + Math.sin(ang) * innerH * radial, safeTop, safeBot),
      };
    }

    if (archetype === "starburst-orbit") {
      const ang = polygonAngleOffset + nodeIdx * (2.39996 + (rng() - 0.5) * 0.65);
      const rad = 0.14 + Math.min(0.46, t * 0.42) + (rng() - 0.5) * 0.08;
      return {
        x: reflectIntoRange(centerX + Math.cos(ang) * innerW * rad, safeMinX, safeMaxX),
        y: reflectIntoRange(centerY + Math.sin(ang) * innerH * rad, safeTop, safeBot),
      };
    }

    // free-wander (and inward bias helper for starburst/orion/free-wander near edges)
    const nearEdge =
      prev.x < width * 0.25 ||
      prev.x > width * 0.75 ||
      prev.y < height * 0.28 ||
      prev.y > height * 0.72;
    const isLeap = rng() < 0.32;
    const dist = minDim * (isLeap ? 0.34 + rng() * 0.18 : 0.14 + rng() * 0.12);
    let ang = lastAngle + (rng() > 0.5 ? 1 : -1) * (0.55 + rng() * 1.45);
    if (nodeIdx === 1 && nearEdge) {
      const inwardAngle = Math.atan2(centerY - prev.y, centerX - prev.x);
      ang = inwardAngle + (rng() - 0.5) * 1.1;
    }
    return {
      x: reflectIntoRange(prev.x + Math.cos(ang) * dist, safeMinX, safeMaxX),
      y: reflectIntoRange(prev.y + Math.sin(ang) * dist, safeTop, safeBot),
    };
  };

  for (let nodeIdx = 0; nodeIdx < n; nodeIdx += 1) {
    const wordText = raw.words[nodeIdx].word;
    const { settledW, activeW, activeFontPx } = measurements[nodeIdx];
    const rawSafeMinX = Math.min(width * 0.5, padX + settledW * 0.5);
    const rawSafeMaxX = Math.max(width * 0.5, width - padX - settledW * 0.5);
    const safeMinX = Math.min(rawSafeMinX, rawSafeMaxX);
    const safeMaxX = Math.max(rawSafeMinX, rawSafeMaxX);
    const prev = nodeIdx > 0 ? nodes[nodeIdx - 1] : null;

    let bestPt: Point2D = { x: centerX, y: centerY };
    let nodeZ = (rng() - 0.5) * 210; // [-105, +105]

    if (nodeIdx === 0 && prevAnchor) {
      // Exact pixel-locked anchor handoff from previous cluster's final star.
      bestPt = {
        x: clamp(prevAnchor.x, settledW * 0.5 + 28, Math.max(settledW * 0.5 + 28, width - settledW * 0.5 - 28)),
        y: clamp(prevAnchor.y, safeTop, safeBot),
      };
      nodeZ = prevAnchor.z;
    } else {
      let bestScore = -Infinity;
      const totalCandidates = nodeIdx === 0 ? 12 : 50;
      for (let c = 0; c < totalCandidates; c += 1) {
        let pt: Point2D;
        if (nodeIdx === 0 || c < 32) {
          pt = sampleArchetypePoint(nodeIdx, prev, safeMinX, safeMaxX);
          // Gently steer node[1] inward for starburst/orion when inherited anchor sits near edge.
          if (
            nodeIdx === 1 &&
            prev &&
            (archetype === "starburst-orbit" || archetype === "orion-polygon") &&
            (prev.x < width * 0.25 ||
              prev.x > width * 0.75 ||
              prev.y < height * 0.28 ||
              prev.y > height * 0.72)
          ) {
            pt = {
              x: reflectIntoRange(pt.x * 0.65 + centerX * 0.35, safeMinX, safeMaxX),
              y: reflectIntoRange(pt.y * 0.65 + centerY * 0.35, safeTop, safeBot),
            };
          }
        } else {
          // Global interior coverage candidates (18) so dense 18-word clusters always find space
          pt = {
            x: safeMinX + rng() * Math.max(10, safeMaxX - safeMinX),
            y: safeTop + rng() * Math.max(10, safeBot - safeTop),
          };
        }

        let score = 0;
        const boxW = settledW + 30;
        const boxH = settledFontPx * 2.15;
        const minSep = minDim * 0.105;

        for (let j = 0; j < nodes.length; j += 1) {
          const other = nodes[j];
          const dx = pt.x - other.x;
          const dy = pt.y - other.y;
          const dist = Math.hypot(dx, dy);

          // Settled label-box non-overlap & vertex clearance (hard penalty)
          const otherBoxW = other.settledW + 30;
          const otherBoxH = settledFontPx * 2.15;
          if (rectsOverlap(pt.x, pt.y, boxW, boxH, other.x, other.y, otherBoxW, otherBoxH)) {
            score -= 1000;
          }
          if (dist < 38) {
            score -= 1000;
          }

          // Minimum star separation
          if (dist < minSep) {
            score -= 320;
          }
        }

        if (prev) {
          const distPrev = Math.hypot(pt.x - prev.x, pt.y - prev.y);
          const minActiveClearance = Math.max(
            width * 0.13,
            (activeW + prev.activeW) * 0.36,
          );
          if (distPrev < minActiveClearance) {
            score -= 260;
          }

          // Anti-backtrack guard (< 26° reversal)
          if (nodeIdx >= 2) {
            const prev2 = nodes[nodeIdx - 2];
            const v1x = prev.x - prev2.x;
            const v1y = prev.y - prev2.y;
            const v2x = pt.x - prev.x;
            const v2y = pt.y - prev.y;
            const len1 = Math.hypot(v1x, v1y);
            const len2 = Math.hypot(v2x, v2y);
            if (len1 > 1 && len2 > 1) {
              const cosAngle = (v1x * v2x + v1y * v2y) / (len1 * len2);
              if (cosAngle < -0.899) {
                score -= 200;
              }
            }
          }

          // 2D segment-crossing penalty
          for (let e = 0; e < primaryEdges.length - 1; e += 1) {
            if (segmentsIntersect(prev, pt, primaryEdges[e].a, primaryEdges[e].b)) {
              score -= 65;
            }
          }
        }

        // Viewport balance bonus: gently reward spreading across both halves
        const leftCount = nodes.filter((nd) => nd.x < centerX).length;
        const rightCount = nodes.length - leftCount;
        if (nodes.length > 0) {
          const candidateOnLeft = pt.x < centerX;
          if (candidateOnLeft && leftCount < rightCount) score += 28;
          if (!candidateOnLeft && rightCount < leftCount) score += 28;
        }

        score += rng() * 8;

        if (score > bestScore) {
          bestScore = score;
          bestPt = pt;
        }
      }
    }

    if (prev) {
      lastAngle = Math.atan2(bestPt.y - prev.y, bestPt.x - prev.x);
      primaryEdges.push({ a: { x: prev.x, y: prev.y }, b: bestPt });
    }

    // Determine labelPlacement ('below' default; flip 'above' if near bottom or neighbor below)
    let labelPlacement: "below" | "above" = "below";
    if (bestPt.y > safeBot - 36) {
      labelPlacement = "above";
    } else if (nodes.length > 0) {
      let minBelowDist = Infinity;
      let minAboveDist = Infinity;
      for (const other of nodes) {
        if (Math.abs(other.x - bestPt.x) < (settledW + other.settledW) * 0.65) {
          const dBelow = Math.hypot(other.x - bestPt.x, other.y - (bestPt.y + 28));
          const dAbove = Math.hypot(other.x - bestPt.x, other.y - (bestPt.y - 28));
          if (dBelow < minBelowDist) minBelowDist = dBelow;
          if (dAbove < minAboveDist) minAboveDist = dAbove;
        }
      }
      if (minBelowDist < 42 && minAboveDist > minBelowDist + 8) {
        labelPlacement = "above";
      }
    }

    const isSparkleStar = nodeIdx === 0 || wordText.length >= 6 || rng() < 0.34;

    nodes.push({
      word: wordText,
      x: bestPt.x,
      y: bestPt.y,
      z: nodeZ,
      settledW,
      activeW,
      activeFontPx,
      isSparkleStar,
      labelPlacement,
    });
  }

  // Optional subtle triangulation cross-chords (max 4 per cluster, non-crossing)
  const crossChords: CrossChord[] = [];
  for (let i = 2; i < nodes.length && crossChords.length < 4; i += 1) {
    for (let j = 0; j < i - 1; j += 1) {
      const dist = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
      if (dist < 120 || dist > 270) continue;
      let crosses = false;
      for (const edge of primaryEdges) {
        if (segmentsIntersect(nodes[j], nodes[i], edge.a, edge.b)) {
          crosses = true;
          break;
        }
      }
      if (!crosses) {
        crossChords.push({ from: j, to: i });
        break;
      }
    }
  }

  return {
    clusterId: raw.clusterId,
    archetype,
    nodes,
    crossChords,
    settledFontPx,
  };
}

export const Constellations3D: FC<RendererProps> = (props) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef<RendererProps>(props);
  propsRef.current = props;

  const wakeLoopRef = useRef<() => void>(() => {});
  const rebuildSpritesRef = useRef<() => void>(() => {});
  const rebuildTrackRef = useRef<() => void>(() => {});
  const relayoutGeometryRef = useRef<() => void>(() => {});

  // Rebuild palette sprites live (instant preview even while paused).
  useEffect(() => {
    rebuildSpritesRef.current();
    wakeLoopRef.current();
  }, [props.palette.primary, props.palette.secondary]);

  // Partition track clusters when lines or videoId change.
  useEffect(() => {
    rebuildTrackRef.current();
    wakeLoopRef.current();
  }, [props.lines, props.videoId]);

  // Relayout spatial coordinates IN PLACE when font or textScale change
  // (never resets active nodeAnimStates!).
  useEffect(() => {
    relayoutGeometryRef.current();
    wakeLoopRef.current();
  }, [props.settings.fontFamily, props.settings.textScale]);

  // Wake animation loop whenever playback/word state changes.
  useEffect(() => {
    wakeLoopRef.current();
  }, [
    props.isPlaying,
    props.activeLineIndex,
    props.activeWordIndex,
    props.videoId,
    props.currentTime,
  ]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    let width = Math.max(1, Math.round(container.getBoundingClientRect().width || window.innerWidth));
    let height = Math.max(1, Math.round(container.getBoundingClientRect().height || window.innerHeight));
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let safeInsets: SafeAreaInsets = getSafeAreaInsets();
    let currentTier: ViewportTier = getViewportTier(width, height);
    let rafId: number | null = null;
    let lastFrameMs = performance.now();

    let dustStars: DustStar[] = buildDustStars(propsRef.current.videoId ?? "demo");
    let rawClusters: RawCluster[] = [];
    let lineLookup = new Map<number, LineLookupEntry>();
    let lineSymbols = new Map<number, string>();
    let placedClusters: PlacedCluster[] = [];
    let placedVideoId: string | null = propsRef.current.videoId;

    let sprites: SpriteSet = {
      primaryHex: propsRef.current.palette.primary,
      secondaryHex: propsRef.current.palette.secondary,
      secondaryRgb: parseHexRgb(propsRef.current.palette.secondary),
      legiblePrimaryHex: ensureLegibleTextHex(propsRef.current.palette.primary),
      activeTextHex: tintWhiteTowardHex(
        ensureLegibleTextHex(propsRef.current.palette.primary),
        0.18,
      ),
      primary: createGlowSprite(propsRef.current.palette.primary),
      white: createGlowSprite("#FFFFFF"),
    };

    // Imperative animation state (strictly zero React setState inside rAF).
    let driftTime = 0;
    let motionEnergy = propsRef.current.isPlaying ? 1.0 : 0.0;
    let camBiasX = 0;
    let camBiasY = 0;

    let prevVideoId: string | null = propsRef.current.videoId;
    let activeClusterId = -1;
    let lastRevealedIdx = -1;
    let nodeAnimStates: NodeAnimState[] = [];
    let fadingCluster: FadingClusterSnapshot | null = null;

    const rebuildSprites = () => {
      const pHex = propsRef.current.palette.primary;
      const sHex = propsRef.current.palette.secondary;
      if (sprites.primaryHex === pHex && sprites.secondaryHex === sHex) return;
      const legible = ensureLegibleTextHex(pHex);
      sprites = {
        primaryHex: pHex,
        secondaryHex: sHex,
        secondaryRgb: parseHexRgb(sHex),
        legiblePrimaryHex: legible,
        activeTextHex: tintWhiteTowardHex(legible, 0.18),
        primary: createGlowSprite(pHex),
        white: createGlowSprite("#FFFFFF"),
      };
    };

    const computePlacedClusters = () => {
      const p = propsRef.current;
      const nextPlaced: PlacedCluster[] = [];
      let prevArch: Archetype | null = null;
      let prevAnchor: { x: number; y: number; z: number } | null = null;
      for (const rc of rawClusters) {
        const placed = placeCluster(
          ctx,
          rc,
          p.videoId,
          prevArch,
          prevAnchor,
          width,
          height,
          safeInsets,
          currentTier,
          resolveStyleFont("constellations", p.settings.fontFamily),
          p.settings.textScale,
        );
        nextPlaced.push(placed);
        prevArch = placed.archetype;
        if (placed.nodes.length > 0) {
          const last = placed.nodes[placed.nodes.length - 1];
          prevAnchor = { x: last.x, y: last.y, z: last.z };
        }
      }
      placedClusters = nextPlaced;
      placedVideoId = p.videoId;
    };

    const rebuildTrack = () => {
      const p = propsRef.current;
      dustStars = buildDustStars(p.videoId ?? "demo");
      const part = partitionClusters(p.lines, getMaxClusterWords(currentTier));
      rawClusters = part.clusters;
      lineLookup = part.lookup;
      const nextSyms = new Map<number, string>();
      for (let i = 0; i < p.lines.length; i += 1) {
        const sym = toMonoSymbol(getLineSymbol(p.lines[i].text, i));
        if (sym) nextSyms.set(i, sym);
      }
      lineSymbols = nextSyms;
      computePlacedClusters();
    };

    const relayoutGeometry = () => {
      // Update coordinates in place WITHOUT resetting nodeAnimStates!
      computePlacedClusters();
    };

    const syncSize = () => {
      const rect = container.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width));
      height = Math.max(1, Math.round(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      safeInsets = getSafeAreaInsets();
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const nextTier = getViewportTier(width, height);
      if (nextTier !== currentTier) {
        currentTier = nextTier;
        const part = partitionClusters(
          propsRef.current.lines,
          getMaxClusterWords(currentTier),
        );
        rawClusters = part.clusters;
        lineLookup = part.lookup;
        computePlacedClusters();

        // Atomically re-resolve active cluster & snap animation states to avoid index mismatch.
        fadingCluster = null;
        const resolved = resolveActiveState(propsRef.current);
        if (resolved.isCleared || resolved.clusterId < 0) {
          activeClusterId = -1;
          lastRevealedIdx = -1;
          nodeAnimStates = [];
        } else {
          const nextCluster = placedClusters[resolved.clusterId];
          activeClusterId = resolved.clusterId;
          lastRevealedIdx = resolved.revealedNodeIdx;
          nodeAnimStates = nextCluster
            ? nextCluster.nodes.map((_, idx) => ({
                lineProgress: 1,
                birthAlpha: 1,
                emphasis: idx === resolved.revealedNodeIdx && !resolved.isBreathHold ? 1 : 0,
                starFlare: 0,
              }))
            : [];
        }
      } else {
        computePlacedClusters();
      }
    };

    rebuildSpritesRef.current = rebuildSprites;
    rebuildTrackRef.current = rebuildTrack;
    relayoutGeometryRef.current = relayoutGeometry;

    const resolveActiveState = (p: RendererProps) => {
      const { lines, activeLineIndex, activeWordIndex, currentTime } = p;
      if (lines.length === 0 || placedClusters.length === 0) {
        return {
          clusterId: -1,
          revealedNodeIdx: -1,
          isBreathHold: false,
          isCleared: true,
        };
      }

      if (activeLineIndex >= 0 && activeLineIndex < lines.length) {
        const entry = lineLookup.get(activeLineIndex);
        if (entry) {
          const line = lines[activeLineIndex];
          const wIdx =
            line.words.length > 0 && activeWordIndex >= 0
              ? Math.min(activeWordIndex, entry.wordTargets.length - 1)
              : entry.wordTargets.length - 1;
          const target = entry.wordTargets[wIdx] ?? entry.lastTarget;
          return {
            clusterId: target.clusterId,
            revealedNodeIdx: target.nodeIdx,
            isBreathHold: false,
            isCleared: false,
          };
        }
      }

      // activeLineIndex === -1: scan for last started line
      let lastStarted = -1;
      for (let i = lines.length - 1; i >= 0; i -= 1) {
        if (lines[i].startTime <= currentTime) {
          lastStarted = i;
          break;
        }
      }

      if (
        lastStarted >= 0 &&
        lastStarted + 1 < lines.length &&
        lines[lastStarted + 1].startTime - lines[lastStarted].endTime < 2.0 &&
        lines[lastStarted + 1].isPhraseBreakBefore !== true
      ) {
        const entry = lineLookup.get(lastStarted);
        if (entry) {
          return {
            clusterId: entry.lastTarget.clusterId,
            revealedNodeIdx: entry.lastTarget.nodeIdx,
            isBreathHold: true,
            isCleared: false,
          };
        }
      }

      return {
        clusterId: -1,
        revealedNodeIdx: -1,
        isBreathHold: false,
        isCleared: true,
      };
    };

    const projectNode = (
      node: PlacedNode,
      tDrift: number,
      tEnergy: number,
      biasX: number,
      biasY: number,
    ) => {
      // Uniform camera pan keeps all words & linkages rigidly locked together.
      const dx = Math.sin(tDrift * 0.45) * 4 * tEnergy - biasX;
      const dy = Math.cos(tDrift * 0.35) * 2.5 * tEnergy - biasY;
      const depthScale = 1 + node.z / 950;
      return {
        x: node.x + dx,
        y: node.y + dy,
        depthScale,
      };
    };

    const drawClusterLayer = (
      cluster: PlacedCluster,
      revealedCount: number,
      animStates: NodeAnimState[],
      isBreathHold: boolean,
      layerAlpha: number,
      tDrift: number,
      tEnergy: number,
      biasX: number,
      biasY: number,
      isOutgoingFade: boolean,
      fadeProgress: number, // 0 = fresh, 1 = gone
      isRollover = false,
      rolloverElapsedSec = 0,
      activeSymbol: string | null = null,
    ) => {
      if (revealedCount <= 0 || layerAlpha <= 0.01) return;

      const proj: Array<{ x: number; y: number; depthScale: number }> = [];
      // Sequential rollover dissolves strictly IN PLACE so shared anchor stays pixel-locked.
      const applyGapMotion = isOutgoingFade && !isRollover;
      const driftY = applyGapMotion ? -12 * fadeProgress : 0;
      const fadeScale = applyGapMotion ? 1 - 0.03 * fadeProgress : 1;
      const cx = width * 0.5;
      const cy = height * 0.5;

      for (let k = 0; k < revealedCount; k += 1) {
        const pNode = projectNode(cluster.nodes[k], tDrift, tEnergy, biasX, biasY);
        proj.push({
          x: cx + (pNode.x - cx) * fadeScale,
          y: cy + (pNode.y - cy) * fadeScale + driftY,
          depthScale: pNode.depthScale,
        });
      }

      const activeIdx = revealedCount - 1;

      // 4a. Secondary faint triangulation chords (only once both endpoints revealed)
      ctx.globalCompositeOperation = "source-over";
      ctx.lineWidth = 0.75;
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.07 * layerAlpha).toFixed(3)})`;
      for (const chord of cluster.crossChords) {
        if (chord.from >= revealedCount || chord.to >= revealedCount) continue;
        const a = proj[chord.from];
        const b = proj[chord.to];
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      // 4b. Primary sequential hairlines (drawn live up to eased lineProgress)
      for (let k = 1; k < revealedCount; k += 1) {
        const state = animStates[k];
        if (!state) continue;
        const prog = clamp(state.lineProgress, 0, 1);
        if (prog <= 0.005) continue;

        const eased = 1 - Math.pow(1 - prog, 3);
        const a = proj[k - 1];
        const b = proj[k];
        const tipX = a.x + (b.x - a.x) * eased;
        const tipY = a.y + (b.y - a.y) * eased;

        const recency = activeIdx - k;
        let lineBaseAlpha = 0.15;
        if (prog < 1) {
          lineBaseAlpha = 0.72;
        } else if (recency === 0) {
          lineBaseAlpha = 0.44;
        } else if (recency <= 2) {
          lineBaseAlpha = 0.26;
        }

        ctx.globalCompositeOperation = "source-over";
        ctx.lineWidth = prog < 1 || recency === 0 ? 1.2 : 1.05;
        const sr = Math.round(235 + (sprites.secondaryRgb.r - 235) * 0.42);
        const sg = Math.round(240 + (sprites.secondaryRgb.g - 240) * 0.42);
        const sb = Math.round(255 + (sprites.secondaryRgb.b - 255) * 0.42);
        ctx.strokeStyle = `rgba(${sr}, ${sg}, ${sb}, ${(lineBaseAlpha * layerAlpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(tipX, tipY);
        ctx.stroke();

        // Tiny glowing sparkle tip while drawing
        if (prog < 0.995 && !isOutgoingFade) {
          ctx.globalCompositeOperation = "lighter";
          const tipSize = 14;
          ctx.globalAlpha = clamp(layerAlpha * 0.95, 0, 1);
          ctx.drawImage(
            sprites.primary,
            tipX - tipSize * 0.5,
            tipY - tipSize * 0.5,
            tipSize,
            tipSize,
          );
          ctx.globalAlpha = 1;
        }
      }

      // 5. Star vertices
      for (let k = 0; k < revealedCount; k += 1) {
        const node = cluster.nodes[k];
        const state = animStates[k];
        if (!state) continue;

        const pt = proj[k];
        const recency = activeIdx - k;
        const emph = isOutgoingFade ? 0 : state.emphasis;
        const birth = clamp(state.birthAlpha, 0, 1);
        const starAlpha = birth * layerAlpha;
        if (starAlpha <= 0.01) continue;

        const isCurrentActive = !isOutgoingFade && !isBreathHold && k === activeIdx;

        if (isCurrentActive || emph > 0.15) {
          ctx.globalCompositeOperation = "lighter";
          const haloSize = (28 + state.starFlare * 16) * (0.65 + 0.35 * emph);
          ctx.globalAlpha = clamp(starAlpha * (0.55 + 0.4 * emph), 0, 1);
          ctx.drawImage(
            sprites.primary,
            pt.x - haloSize * 0.5,
            pt.y - haloSize * 0.5,
            haloSize,
            haloSize,
          );
          ctx.globalAlpha = 1;
        }

        ctx.globalCompositeOperation = "source-over";
        if (isCurrentActive || (emph > 0.35 && !isOutgoingFade)) {
          const outerR = (5.4 + 5.6 * emph + state.starFlare * 2.2) * pt.depthScale;
          const innerR = outerR * 0.23;
          drawFourPointStar(ctx, pt.x, pt.y, outerR, innerR, "#FFFFFF", starAlpha * 0.98);
        } else if (node.isSparkleStar) {
          const outerR = (recency <= 2 ? 6.0 : 4.6) * pt.depthScale;
          const innerR = outerR * 0.24;
          const vAlpha = (recency <= 2 ? 0.72 : 0.48) * starAlpha;
          drawFourPointStar(ctx, pt.x, pt.y, outerR, innerR, "#FFFFFF", vAlpha);
        } else {
          const r = (recency <= 2 ? 2.4 : 1.9) * pt.depthScale;
          const vAlpha = (recency <= 2 ? 0.7 : 0.44) * starAlpha;
          ctx.fillStyle = `rgba(255, 255, 255, ${vAlpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 6. Star-chart typography (settled FIRST, active LAST on top)
      ctx.globalCompositeOperation = "source-over";
      ctx.textAlign = "center";

      const drawOrder: number[] = [];
      for (let k = 0; k < revealedCount; k += 1) {
        if (k !== activeIdx) drawOrder.push(k);
      }
      if (activeIdx >= 0) drawOrder.push(activeIdx);

      for (const k of drawOrder) {
        const node = cluster.nodes[k];
        const state = animStates[k];
        if (!state) continue;

        const pt = proj[k];
        const recency = activeIdx - k;
        const emph = isOutgoingFade ? 0 : clamp(state.emphasis, 0, 1);
        const birth = clamp(state.birthAlpha, 0, 1);

        const fontSize =
          cluster.settledFontPx +
          (node.activeFontPx - cluster.settledFontPx) * Math.pow(emph, 0.85);
        const weight = emph > 0.65 ? 700 : emph > 0.25 ? 600 : 400;

        let settledAlpha = 0.2;
        if (recency === 0) settledAlpha = isBreathHold ? 0.62 : 0.56;
        else if (recency <= 2) settledAlpha = 0.48 - (recency - 1) * 0.06;
        else if (recency <= 6) settledAlpha = 0.34 - ((recency - 3) / 3) * 0.1;

        let textAlpha = (settledAlpha + (0.98 - settledAlpha) * emph) * birth * layerAlpha;
        // Rapidly fade outgoing rollover's final word text over 70ms to prevent double-text ghosting.
        if (isOutgoingFade && isRollover && k === activeIdx) {
          const fastFade = Math.max(0, 1 - rolloverElapsedSec / ROLLOVER_TEXT_FADE_SEC);
          textAlpha *= fastFade;
        }
        if (textAlpha <= 0.01) continue;

        ctx.font = `${weight} ${fontSize.toFixed(1)}px ${resolveStyleFont("constellations", propsRef.current.settings.fontFamily)}`;

        let drawX = pt.x;
        if (emph > 0.15) {
          const halfW = node.activeW * 0.5 * (0.45 + 0.55 * emph);
          drawX = clamp(drawX, halfW + 24, width - halfW - 24);
        }

        const offsetGap = 11 + 8 * emph;
        let textY: number;
        if (node.labelPlacement === "above") {
          ctx.textBaseline = "bottom";
          textY = pt.y - offsetGap;
        } else {
          ctx.textBaseline = "top";
          textY = pt.y + offsetGap;
        }

        // Hairline clarity knock-out outline on active word only
        if (emph > 0.25 && !isOutgoingFade) {
          ctx.lineWidth = 4;
          ctx.lineJoin = "round";
          ctx.strokeStyle = `rgba(0, 0, 0, ${(0.82 * textAlpha).toFixed(3)})`;
          ctx.strokeText(node.word, drawX, textY);
        }

        if (emph > 0.3 && !isOutgoingFade) {
          const rgb = parseHexRgb(sprites.activeTextHex);
          ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${textAlpha.toFixed(3)})`;
        } else {
          ctx.fillStyle = `rgba(255, 255, 255, ${textAlpha.toFixed(3)})`;
        }
        ctx.fillText(node.word, drawX, textY);

        // Subtle monochrome mood glyph anchored opposite the active star's label
        if (k === activeIdx && emph > 0.35 && !isOutgoingFade && activeSymbol) {
          ctx.save();
          ctx.font = `400 11px "Segoe UI Symbol", "Segoe UI", sans-serif`;
          ctx.textBaseline = node.labelPlacement === "above" ? "top" : "bottom";
          const symY =
            node.labelPlacement === "above" ? pt.y + 11 : pt.y - 11;
          ctx.fillStyle = `rgba(255, 255, 255, ${(0.42 * textAlpha).toFixed(3)})`;
          ctx.fillText(activeSymbol, pt.x, symY);
          ctx.restore();
        }
      }
    };

    const drawFrame = (nowMs: number) => {
      if (document.hidden) {
        rafId = null;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
      lastFrameMs = nowMs;

      const p = propsRef.current;

      // Handle track switch immediately
      const trackChanged = p.videoId !== prevVideoId || p.videoId !== placedVideoId;
      if (trackChanged) {
        fadingCluster = null;
        activeClusterId = -1;
        lastRevealedIdx = -1;
        nodeAnimStates = [];
        prevVideoId = p.videoId;
        if (p.videoId !== placedVideoId) {
          rebuildTrack();
        }
      }

      const targetMotion = p.isPlaying ? 1.0 : 0.0;
      motionEnergy += (targetMotion - motionEnergy) * (1 - Math.exp(-3.8 * dt));
      if (!p.isPlaying && motionEnergy < 0.0015) motionEnergy = 0;
      driftTime += dt * motionEnergy;

      const resolved = resolveActiveState(p);
      const { clusterId, revealedNodeIdx, isBreathHold, isCleared } = resolved;

      // Manage cluster transitions & one-shot outgoing snapshot
      if (isCleared) {
        if (activeClusterId >= 0 && lastRevealedIdx >= 0 && !trackChanged) {
          const prevCluster = placedClusters[activeClusterId];
          if (prevCluster) {
            fadingCluster = {
              nodes: prevCluster.nodes,
              crossChords: prevCluster.crossChords,
              settledFontPx: prevCluster.settledFontPx,
              revealedCount: Math.min(lastRevealedIdx + 1, prevCluster.nodes.length),
              animStates: nodeAnimStates.map((s) => ({ ...s })),
              fadeAlpha: 1.0,
              elapsedSec: 0,
              isRollover: false,
            };
          }
        }
        activeClusterId = -1;
        lastRevealedIdx = -1;
        nodeAnimStates = [];
      } else if (clusterId !== activeClusterId) {
        const isSequentialNext =
          !trackChanged && activeClusterId >= 0 && clusterId === activeClusterId + 1;

        if (isSequentialNext && lastRevealedIdx >= 0) {
          const prevCluster = placedClusters[activeClusterId];
          if (prevCluster) {
            fadingCluster = {
              nodes: prevCluster.nodes,
              crossChords: prevCluster.crossChords,
              settledFontPx: prevCluster.settledFontPx,
              revealedCount: Math.min(lastRevealedIdx + 1, prevCluster.nodes.length),
              animStates: nodeAnimStates.map((s) => ({ ...s })),
              fadeAlpha: 1.0,
              elapsedSec: 0,
              isRollover: true,
            };
          }
        } else if (!isSequentialNext) {
          // Seek jump or track switch clears outgoing fade immediately
          fadingCluster = null;
        }

        const nextCluster = placedClusters[clusterId];
        nodeAnimStates = nextCluster
          ? nextCluster.nodes.map((_, idx) => {
              if (p.isPlaying && isSequentialNext && idx <= revealedNodeIdx && revealedNodeIdx <= 2) {
                return {
                  lineProgress: idx === 0 ? 1 : 0,
                  birthAlpha: idx === 0 ? 1 : 0,
                  emphasis: idx === revealedNodeIdx ? 1 : 0,
                  starFlare: idx === 0 || idx === revealedNodeIdx ? 1.0 : 0,
                };
              }
              return {
                lineProgress: 1,
                birthAlpha: 1,
                emphasis: idx === revealedNodeIdx && !isBreathHold ? 1 : 0,
                starFlare: idx === 0 && isSequentialNext ? 1.0 : 0,
              };
            })
          : [];
        activeClusterId = clusterId;
        lastRevealedIdx = revealedNodeIdx;
      } else if (revealedNodeIdx !== lastRevealedIdx) {
        const delta = revealedNodeIdx - lastRevealedIdx;
        const activeCluster = placedClusters[clusterId];
        if (activeCluster) {
          // Ensure anim array length matches cluster
          while (nodeAnimStates.length < activeCluster.nodes.length) {
            nodeAnimStates.push({ lineProgress: 1, birthAlpha: 1, emphasis: 0, starFlare: 0 });
          }

          if (p.isPlaying && delta >= 1 && delta <= 3) {
            // Normal playback or fast rap skipping 1-2 ultra-short words
            for (let k = lastRevealedIdx + 1; k <= revealedNodeIdx; k += 1) {
              if (k >= 0 && k < nodeAnimStates.length) {
                nodeAnimStates[k] = {
                  lineProgress: 0,
                  birthAlpha: 0,
                  emphasis: 1.0,
                  starFlare: 1.0,
                };
              }
            }
          } else {
            // Seek backward/forward jump or paused update -> snap cleanly
            fadingCluster = null;
            for (let k = 0; k < nodeAnimStates.length; k += 1) {
              nodeAnimStates[k] = {
                lineProgress: 1,
                birthAlpha: 1,
                emphasis: k === revealedNodeIdx && !isBreathHold ? 1 : 0,
                starFlare: 0,
              };
            }
          }
        }
        lastRevealedIdx = revealedNodeIdx;
      }

      // Advance per-node animation states
      const activeCluster =
        activeClusterId >= 0 ? placedClusters[activeClusterId] ?? null : null;
      const revealedCount = activeCluster
        ? Math.min(lastRevealedIdx + 1, activeCluster.nodes.length)
        : 0;
      const emphLerp = 1 - Math.exp(-5.6 * dt);
      const flareDecay = Math.exp(-5.2 * dt);

      let nodesSettled = true;
      for (let k = 0; k < revealedCount; k += 1) {
        const st = nodeAnimStates[k];
        if (!st) continue;
        st.lineProgress = Math.min(1, st.lineProgress + dt / LINE_DRAW_SEC);
        st.birthAlpha = Math.min(1, st.birthAlpha + dt / BIRTH_FADE_SEC);
        const targetEmph = k === lastRevealedIdx && !isBreathHold ? 1 : 0;
        st.emphasis += (targetEmph - st.emphasis) * emphLerp;
        st.starFlare *= flareDecay;
        if (st.starFlare < 0.002) st.starFlare = 0;

        if (
          st.lineProgress < 0.999 ||
          st.birthAlpha < 0.999 ||
          st.starFlare >= 0.002 ||
          Math.abs(st.emphasis - targetEmph) >= 0.004
        ) {
          nodesSettled = false;
        }
      }

      // Advance outgoing cluster fade
      if (fadingCluster) {
        fadingCluster.elapsedSec += dt;
        fadingCluster.fadeAlpha = Math.max(
          0,
          fadingCluster.fadeAlpha - dt / OUTGOING_FADE_SEC,
        );
        if (fadingCluster.fadeAlpha <= 0.005) {
          fadingCluster = null;
        }
      }

      // Smooth camera pan toward each newly added word (gentle, clamped so nothing leaves frame)
      let targetBiasX = 0;
      let targetBiasY = 0;
      if (activeCluster && lastRevealedIdx >= 0 && lastRevealedIdx < activeCluster.nodes.length) {
        const activeNode = activeCluster.nodes[lastRevealedIdx];
        targetBiasX = clamp((activeNode.x - width * 0.5) * 0.09, -56, 56);
        targetBiasY = clamp((activeNode.y - height * 0.5) * 0.09, -36, 36);
      }
      const biasLerp = 1 - Math.exp(-3.4 * dt);
      camBiasX += (targetBiasX - camBiasX) * biasLerp;
      camBiasY += (targetBiasY - camBiasY) * biasLerp;

      // Explicit DPI reset every frame
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 1. Pure pitch-black void
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, width, height);

      // 2. Layered deep-space starfield (micro-stars, mid twinkle stars & delicate glints)
      for (let i = 0; i < dustStars.length; i += 1) {
        const d = dustStars[i];
        const parallax = 0.28 + (d.depth + 70) / 220;
        const px =
          d.xFrac * width +
          Math.sin(driftTime * 0.25 + d.phase) * 7 * motionEnergy -
          camBiasX * parallax;
        const py =
          d.yFrac * height +
          Math.cos(driftTime * 0.2 + d.phase) * 5 * motionEnergy -
          camBiasY * parallax;
        const twinkle = d.isGlint
          ? 0.58 + 0.42 * Math.sin(driftTime * d.speed + d.phase)
          : 0.68 + 0.32 * Math.sin(driftTime * d.speed + d.phase);
        const a = d.alpha * twinkle;
        const colorRgb =
          d.tint === 1 ? "214, 232, 255" : d.tint === 2 ? "255, 240, 214" : "255, 255, 255";

        if (d.isGlint) {
          drawFourPointStar(
            ctx,
            px,
            py,
            d.radius * (0.9 + 0.2 * twinkle),
            d.radius * 0.26,
            `rgb(${colorRgb})`,
            a,
          );
        } else {
          ctx.fillStyle = `rgba(${colorRgb}, ${a.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, d.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 3. Fading outgoing cluster (uses exact LIVE parallax so shared anchor stays welded)
      if (fadingCluster) {
        drawClusterLayer(
          {
            clusterId: -1,
            archetype: "free-wander",
            nodes: fadingCluster.nodes,
            crossChords: fadingCluster.crossChords,
            settledFontPx: fadingCluster.settledFontPx,
          },
          fadingCluster.revealedCount,
          fadingCluster.animStates,
          true,
          fadingCluster.fadeAlpha,
          driftTime,
          motionEnergy,
          camBiasX,
          camBiasY,
          true,
          1 - fadingCluster.fadeAlpha,
          fadingCluster.isRollover,
          fadingCluster.elapsedSec,
        );
      }

      // 4-6. Active growing constellation cluster
      if (activeCluster && revealedCount > 0) {
        const activeSym =
          p.activeLineIndex >= 0 ? lineSymbols.get(p.activeLineIndex) ?? null : null;
        drawClusterLayer(
          activeCluster,
          revealedCount,
          nodeAnimStates,
          isBreathHold,
          1.0,
          driftTime,
          motionEnergy,
          camBiasX,
          camBiasY,
          false,
          0,
          false,
          0,
          activeSym,
        );
      }

      // Complete zero-idle pause suspension gate
      const settledIdle =
        !p.isPlaying &&
        motionEnergy < 0.002 &&
        fadingCluster === null &&
        Math.abs(camBiasX - targetBiasX) < 0.25 &&
        Math.abs(camBiasY - targetBiasY) < 0.25 &&
        nodesSettled;

      if (settledIdle) {
        rafId = null;
        return;
      }

      rafId = requestAnimationFrame(drawFrame);
    };

    const wakeLoop = () => {
      if (document.hidden) {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        return;
      }
      if (rafId === null) {
        lastFrameMs = performance.now();
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      } else {
        wakeLoop();
      }
    };

    wakeLoopRef.current = wakeLoop;

    const handleViewportChange = () => {
      syncSize();
      wakeLoop();
    };
    const resizeObserver = new ResizeObserver(handleViewportChange);
    resizeObserver.observe(container);
    window.addEventListener("orientationchange", handleViewportChange);
    window.visualViewport?.addEventListener("resize", handleViewportChange);
    document.addEventListener("visibilitychange", handleVisibility);

    let alive = true;
    const onFontsLoaded = () => {
      if (!alive) return;
      relayoutGeometry();
      wakeLoop();
    };
    document.fonts?.ready?.then(onFontsLoaded);
    document.fonts?.addEventListener?.("loadingdone", onFontsLoaded);

    rebuildTrack();
    syncSize();
    wakeLoop();

    return () => {
      alive = false;
      wakeLoopRef.current = () => {};
      rebuildSpritesRef.current = () => {};
      rebuildTrackRef.current = () => {};
      relayoutGeometryRef.current = () => {};
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      resizeObserver.disconnect();
      window.removeEventListener("orientationchange", handleViewportChange);
      window.visualViewport?.removeEventListener("resize", handleViewportChange);
      document.removeEventListener("visibilitychange", handleVisibility);
      document.fonts?.removeEventListener?.("loadingdone", onFontsLoaded);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        overflow: "hidden",
        backgroundColor: "#000000",
      }}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{
          width: "100%",
          height: "100%",
          display: "block",
          backgroundColor: "#000000",
        }}
      />
    </div>
  );
};
