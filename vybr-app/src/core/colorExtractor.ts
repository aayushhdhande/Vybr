import { fetchArtworkDataUrl } from "./transport";
import type { AccentPalette } from "../types/vybr";

export const FALLBACK_PALETTE: AccentPalette = {
  primary: "#FF3B5C",
  secondary: "#FF9F43",
  glow: "rgba(255, 59, 92, 0.65)",
};

const MONOCHROME_PALETTE: AccentPalette = {
  primary: "#D4D4D8", // Clean neutral silver for genuine B&W covers
  secondary: "#94A3B8", // Soft cool slate
  glow: "rgba(212, 212, 216, 0.55)",
};

const BIN_COUNT = 36; // 10° hue resolution with circular smoothing (prevents red/edge splits)
const BIN_SIZE_DEG = 360 / BIN_COUNT;
const SAMPLE_SIZE = 48;
const MAX_PALETTE_CACHE = 50;

const paletteCache = new Map<string, AccentPalette>();

function setPaletteCached(key: string, value: AccentPalette): void {
  if (paletteCache.has(key)) {
    paletteCache.delete(key);
  } else if (paletteCache.size >= MAX_PALETTE_CACHE) {
    const oldestKey = paletteCache.keys().next().value;
    if (oldestKey !== undefined) {
      paletteCache.delete(oldestKey);
    }
  }
  paletteCache.set(key, value);
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;

  if (delta === 0) {
    return [0, 0, l];
  }

  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let h = 0;

  if (max === rn) {
    h = ((gn - bn) / delta + (gn < bn ? 6 : 0)) * 60;
  } else if (max === gn) {
    h = ((bn - rn) / delta + 2) * 60;
  } else {
    h = ((rn - gn) / delta + 4) * 60;
  }

  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;

  let rn = 0;
  let gn = 0;
  let bn = 0;

  if (hue < 60) {
    rn = c;
    gn = x;
  } else if (hue < 120) {
    rn = x;
    gn = c;
  } else if (hue < 180) {
    gn = c;
    bn = x;
  } else if (hue < 240) {
    gn = x;
    bn = c;
  } else if (hue < 300) {
    rn = x;
    bn = c;
  } else {
    rn = c;
    bn = x;
  }

  return [
    Math.round((rn + m) * 255),
    Math.round((gn + m) * 255),
    Math.round((bn + m) * 255),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0").toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Gently lifts dark/muted covers so they remain luminous on #000000
 * WITHOUT aggressively over-saturating or shifting their true color character.
 */
function clampHslForBlackStage(
  h: number,
  s: number,
  l: number,
): [number, number, number] {
  const normH = ((h % 360) + 360) % 360;
  // Preserve natural muted saturation on subtle covers while ensuring visibility
  const targetS =
    s < 0.25 ? Math.max(0.22, s * 1.15) : Math.max(0.38, Math.min(0.92, s * 1.05));
  const targetL = Math.max(0.46, Math.min(0.68, l < 0.42 ? l + 0.22 : l));
  return [normH, targetS, targetL];
}

function clampSynthesizedSecondaryHsl(
  h: number,
  s: number,
  l: number,
): [number, number, number] {
  return [
    ((h % 360) + 360) % 360,
    Math.max(0.28, Math.min(0.84, s * 0.92)),
    Math.max(0.48, Math.min(0.66, l)),
  ];
}

function parseHexToRgb(hex: string): [number, number, number] {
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
  return [255, 59, 92];
}

/** Converts a hex color string to a CSS comma-separated RGB tuple (`"r, g, b"`). */
export function hexToRgbTuple(hex: string): string {
  const [r, g, b] = parseHexToRgb(hex);
  return `${r}, ${g}, ${b}`;
}

/** Exposes primary & secondary accents on `:root` without touching existing consumers. */
export function applyPaletteCssVars(palette: AccentPalette): void {
  if (typeof document === "undefined" || !document.documentElement) return;
  const root = document.documentElement.style;
  root.setProperty("--vybr-accent-primary", palette.primary);
  root.setProperty("--vybr-accent-primary-rgb", hexToRgbTuple(palette.primary));
  root.setProperty("--vybr-accent-secondary", palette.secondary);
  root.setProperty("--vybr-accent-secondary-rgb", hexToRgbTuple(palette.secondary));
}

function hueDistanceDeg(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

function wrapBin(b: number): number {
  return ((b % BIN_COUNT) + BIN_COUNT) % BIN_COUNT;
}

function loadImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to decode artwork image"));
    img.src = dataUrl;
  });
}

function computeClusterStats(
  centerBin: number,
  binWeight: Float64Array,
  binSin: Float64Array,
  binCos: Float64Array,
  binSat: Float64Array,
  binLight: Float64Array,
): { h: number; s: number; l: number; total: number } | null {
  let total = 0;
  let sumSin = 0;
  let sumCos = 0;
  let sumSat = 0;
  let sumLight = 0;

  for (let offset = -1; offset <= 1; offset += 1) {
    const b = wrapBin(centerBin + offset);
    const w = binWeight[b];
    if (w <= 0) continue;
    total += w;
    sumSin += binSin[b];
    sumCos += binCos[b];
    sumSat += binSat[b];
    sumLight += binLight[b];
  }

  if (total <= 0) return null;
  const h = (((Math.atan2(sumSin, sumCos) * 180) / Math.PI) + 360) % 360;
  return {
    h,
    s: sumSat / total,
    l: sumLight / total,
    total,
  };
}

export function computePaletteFromPixels(
  data: Uint8ClampedArray,
  sampleWidth = SAMPLE_SIZE,
  sampleHeight = SAMPLE_SIZE,
): AccentPalette {
  const binWeight = new Float64Array(BIN_COUNT);
  const binSin = new Float64Array(BIN_COUNT);
  const binCos = new Float64Array(BIN_COUNT);
  const binSat = new Float64Array(BIN_COUNT);
  const binLight = new Float64Array(BIN_COUNT);

  let validCount = 0;
  let greyCount = 0;

  const halfW = sampleWidth / 2;
  const halfH = sampleHeight / 2;
  const maxDist = Math.hypot(halfW, halfH) || 1;

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 128) continue;

    const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
    // Ignore extreme shadows / blown highlights only
    if (l < 0.08 || l > 0.94) continue;

    validCount += 1;
    if (s < 0.12) {
      greyCount += 1;
      continue;
    }

    // Mild center bias so corner logos / parental advisory badges don't hijack the cover
    const px = (i / 4) % sampleWidth;
    const py = Math.floor(i / 4 / sampleWidth);
    const distNorm = Math.hypot(px - halfW, py - halfH) / maxDist;
    const spatialWeight = 1.0 - distNorm * 0.3;

    // Area-dominant perceptual weight: real cover background beats a 2% neon speck!
    const satWeight = 0.35 + 0.65 * Math.pow(s, 0.85);
    const lightWeight = Math.max(0.25, 1.0 - Math.abs(l - 0.48) * 1.15);
    // Only mildly dampen very dark/dull brown (never kill rich gold, amber, copper, or tan!)
    const veryDarkBrown = h >= 20 && h <= 58 && s < 0.28 && l < 0.3;
    const weight =
      spatialWeight * satWeight * lightWeight * (veryDarkBrown ? 0.55 : 1.0);
    if (weight <= 0) continue;

    const bin = wrapBin(Math.floor(h / BIN_SIZE_DEG));
    const rad = (h * Math.PI) / 180;
    binWeight[bin] += weight;
    binSin[bin] += Math.sin(rad) * weight;
    binCos[bin] += Math.cos(rad) * weight;
    binSat[bin] += s * weight;
    binLight[bin] += l * weight;
  }

  if (validCount === 0 || greyCount / validCount > 0.82) {
    return MONOCHROME_PALETTE;
  }

  // Smooth circularly across 3 adjacent bins so reds around 0°/360° never split in half
  const smoothed = new Float64Array(BIN_COUNT);
  for (let b = 0; b < BIN_COUNT; b += 1) {
    smoothed[b] =
      0.25 * binWeight[wrapBin(b - 1)] +
      0.5 * binWeight[b] +
      0.25 * binWeight[wrapBin(b + 1)];
  }

  let primaryBin = -1;
  let maxPrimary = 0;
  for (let b = 0; b < BIN_COUNT; b += 1) {
    if (smoothed[b] > maxPrimary) {
      maxPrimary = smoothed[b];
      primaryBin = b;
    }
  }

  if (primaryBin === -1 || maxPrimary <= 0) {
    return MONOCHROME_PALETTE;
  }

  const primaryStats = computeClusterStats(
    primaryBin,
    binWeight,
    binSin,
    binCos,
    binSat,
    binLight,
  );
  if (!primaryStats) {
    return MONOCHROME_PALETTE;
  }

  const [pH, pS, pL] = clampHslForBlackStage(
    primaryStats.h,
    primaryStats.s,
    primaryStats.l,
  );

  // Pick the strongest distinct real color cluster (>= 28° away and at least 12% of primary mass)
  let secondaryBin = -1;
  let maxSecondary = 0;
  const minSecondaryMass = primaryStats.total * 0.12;

  for (let b = 0; b < BIN_COUNT; b += 1) {
    if (smoothed[b] <= 0) continue;
    const stats = computeClusterStats(b, binWeight, binSin, binCos, binSat, binLight);
    if (!stats || stats.total < minSecondaryMass) continue;
    if (hueDistanceDeg(pH, stats.h) < 28) continue;
    if (smoothed[b] > maxSecondary) {
      maxSecondary = smoothed[b];
      secondaryBin = b;
    }
  }

  let sH: number;
  let sS: number;
  let sL: number;

  if (secondaryBin !== -1) {
    const secStats = computeClusterStats(
      secondaryBin,
      binWeight,
      binSin,
      binCos,
      binSat,
      binLight,
    );
    if (secStats) {
      [sH, sS, sL] = clampHslForBlackStage(secStats.h, secStats.s, secStats.l);
    } else {
      [sH, sS, sL] = clampSynthesizedSecondaryHsl(pH + 28, pS, pL);
    }
  } else {
    // Single-hue cover: tasteful subtle analogous secondary (+28°)
    [sH, sS, sL] = clampSynthesizedSecondaryHsl(pH + 28, pS, pL);
  }

  const [pr, pg, pb] = hslToRgb(pH, pS, pL);
  const [sr, sg, sb] = hslToRgb(sH, sS, sL);

  return {
    primary: rgbToHex(pr, pg, pb),
    secondary: rgbToHex(sr, sg, sb),
    glow: `rgba(${pr}, ${pg}, ${pb}, 0.65)`,
  };
}

export async function extractAlbumPalette(
  artworkUrl: string | null,
): Promise<AccentPalette> {
  if (!artworkUrl || !artworkUrl.startsWith("https://")) {
    return FALLBACK_PALETTE;
  }

  const cached = paletteCache.get(artworkUrl);
  if (cached) {
    paletteCache.delete(artworkUrl);
    paletteCache.set(artworkUrl, cached);
    return cached;
  }

  try {
    const dataUrl = await fetchArtworkDataUrl(artworkUrl);
    const img = await loadImageFromDataUrl(dataUrl);

    const canvas = document.createElement("canvas");
    canvas.width = SAMPLE_SIZE;
    canvas.height = SAMPLE_SIZE;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      return FALLBACK_PALETTE;
    }

    // Center-square crop so 16:9 YouTube video thumbnails never bias color with black letterbox bars
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const side = Math.min(iw, ih);
    const sx = Math.max(0, (iw - side) / 2);
    const sy = Math.max(0, (ih - side) / 2);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);

    const pixels = ctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data;
    const palette = computePaletteFromPixels(pixels, SAMPLE_SIZE, SAMPLE_SIZE);
    setPaletteCached(artworkUrl, palette);
    return palette;
  } catch (err) {
    console.warn("[vybr-color] Failed to extract album palette:", err);
    return FALLBACK_PALETTE;
  }
}
