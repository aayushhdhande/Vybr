import { fetchArtworkDataUrl } from "./transport";
import type { AccentPalette } from "../types/vybr";

export const FALLBACK_PALETTE: AccentPalette = {
  primary: "#FF3B5C",
  secondary: "#FF9F43",
  glow: "rgba(255, 59, 92, 0.65)",
};

const MONOCHROME_PALETTE: AccentPalette = {
  primary: "#6366F1", // Electric Indigo
  secondary: "#22D3EE", // Luminous Cyan
  glow: "rgba(99, 102, 241, 0.65)",
};

const BIN_COUNT = 24;
const BIN_SIZE_DEG = 360 / BIN_COUNT; // 15°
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

function clampHslForBlackStage(h: number, s: number, l: number): [number, number, number] {
  const clampedS = Math.max(0.6, Math.min(0.95, s));
  const clampedL = Math.max(0.56, Math.min(0.72, l));
  return [((h % 360) + 360) % 360, clampedS, clampedL];
}

function clampSynthesizedSecondaryHsl(h: number, s: number): [number, number, number] {
  const clampedS = Math.max(0.65, Math.min(0.82, s));
  return [((h % 360) + 360) % 360, clampedS, 0.64];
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

function loadImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to decode artwork image"));
    img.src = dataUrl;
  });
}

function computePaletteFromPixels(data: Uint8ClampedArray): AccentPalette {
  const binWeight = new Float64Array(BIN_COUNT);
  const binSin = new Float64Array(BIN_COUNT);
  const binCos = new Float64Array(BIN_COUNT);
  const binSat = new Float64Array(BIN_COUNT);
  const binLight = new Float64Array(BIN_COUNT);

  let validCount = 0;
  let greyCount = 0;

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 128) continue;

    const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
    if (l < 0.12 || l > 0.92) continue;

    validCount += 1;
    if (s < 0.15) {
      greyCount += 1;
      continue;
    }

    // Weight by vibrancy while mildly penalizing muddy brown/olive tones
    const isMuddy = h >= 22 && h <= 68 && (s < 0.42 || l < 0.4);
    const weight = s * (1 - Math.abs(l - 0.5) * 1.2) * (isMuddy ? 0.35 : 1.0);
    if (weight <= 0) continue;

    const bin = Math.min(BIN_COUNT - 1, Math.floor(h / BIN_SIZE_DEG));
    const rad = (h * Math.PI) / 180;
    binWeight[bin] += weight;
    binSin[bin] += Math.sin(rad) * weight;
    binCos[bin] += Math.cos(rad) * weight;
    binSat[bin] += s * weight;
    binLight[bin] += l * weight;
  }

  if (validCount === 0 || greyCount / validCount > 0.85) {
    return MONOCHROME_PALETTE;
  }

  let primaryBin = -1;
  let maxPrimaryWeight = 0;

  for (let b = 0; b < BIN_COUNT; b += 1) {
    if (binWeight[b] > maxPrimaryWeight) {
      maxPrimaryWeight = binWeight[b];
      primaryBin = b;
    }
  }

  if (primaryBin === -1 || maxPrimaryWeight <= 0) {
    return MONOCHROME_PALETTE;
  }

  const primaryHueRaw =
    (Math.atan2(binSin[primaryBin], binCos[primaryBin]) * 180) / Math.PI;
  const primarySatRaw = binSat[primaryBin] / maxPrimaryWeight;
  const primaryLightRaw = binLight[primaryBin] / maxPrimaryWeight;

  const [pH, pS, pL] = clampHslForBlackStage(
    primaryHueRaw,
    primarySatRaw,
    primaryLightRaw,
  );

  let secondaryBin = -1;
  let maxSecondaryWeight = 0;

  for (let b = 0; b < BIN_COUNT; b += 1) {
    if (binWeight[b] <= 0) continue;
    const candidateHue = (Math.atan2(binSin[b], binCos[b]) * 180) / Math.PI;
    const candidateSat = binSat[b] / binWeight[b];
    const candidateLight = binLight[b] / binWeight[b];
    // Avoid muddy brown/olive secondary collisions when vibrant hues exist
    const muddyPenalty =
      candidateHue >= 22 && candidateHue <= 68 && (candidateSat < 0.45 || candidateLight < 0.42)
        ? 0.45
        : 1.0;
    const score = binWeight[b] * muddyPenalty;
    if (hueDistanceDeg(pH, candidateHue) >= 36 && score > maxSecondaryWeight) {
      maxSecondaryWeight = score;
      secondaryBin = b;
    }
  }

  let sH: number;
  let sS: number;
  let sL: number;

  if (secondaryBin !== -1 && maxSecondaryWeight > 0) {
    const bw = binWeight[secondaryBin];
    const secHueRaw =
      (Math.atan2(binSin[secondaryBin], binCos[secondaryBin]) * 180) / Math.PI;
    const secSatRaw = binSat[secondaryBin] / bw;
    const secLightRaw = binLight[secondaryBin] / bw;
    [sH, sS, sL] = clampHslForBlackStage(secHueRaw, secSatRaw, secLightRaw);
  } else {
    // Single-hue cover: synthesize a tasteful analogous secondary (+44° wrap)
    [sH, sS, sL] = clampSynthesizedSecondaryHsl(pH + 44, pS);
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
    // Refresh LRU recency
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

    ctx.drawImage(img, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
    const pixels = ctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data;
    const palette = computePaletteFromPixels(pixels);
    setPaletteCached(artworkUrl, palette);
    return palette;
  } catch (err) {
    console.warn("[vybr-color] Failed to extract album palette:", err);
    return FALLBACK_PALETTE;
  }
}
