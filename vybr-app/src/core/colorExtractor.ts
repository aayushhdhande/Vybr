import { invoke } from "@tauri-apps/api/core";
import type { AccentPalette } from "../types/vybr";

export const FALLBACK_PALETTE: AccentPalette = {
  primary: "#FF3B5C",
  secondary: "#FF9F43",
  glow: "rgba(255, 59, 92, 0.65)",
};

const MONOCHROME_PALETTE: AccentPalette = {
  primary: "#FFFFFF",
  secondary: "#A1A1AA",
  glow: "rgba(255, 255, 255, 0.55)",
};

const BIN_COUNT = 24;
const BIN_SIZE_DEG = 360 / BIN_COUNT; // 15°
const SAMPLE_SIZE = 48;
const MAX_PALETTE_CACHE = 48;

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

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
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
  const clampedS = Math.max(0.68, Math.min(0.95, s));
  const clampedL = Math.max(0.56, Math.min(0.72, l));
  return [((h % 360) + 360) % 360, clampedS, clampedL];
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
    if (l < 0.08 || l > 0.94) continue;

    validCount += 1;
    if (s < 0.18) {
      greyCount += 1;
      continue;
    }

    const weight = s * (1 - Math.abs(l - 0.5) * 1.4);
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
    if (hueDistanceDeg(pH, candidateHue) >= 40 && binWeight[b] > maxSecondaryWeight) {
      maxSecondaryWeight = binWeight[b];
      secondaryBin = b;
    }
  }

  let sH: number;
  let sS: number;
  let sL: number;

  if (secondaryBin !== -1 && maxSecondaryWeight > 0) {
    const secHueRaw =
      (Math.atan2(binSin[secondaryBin], binCos[secondaryBin]) * 180) / Math.PI;
    const secSatRaw = binSat[secondaryBin] / maxSecondaryWeight;
    const secLightRaw = binLight[secondaryBin] / maxSecondaryWeight;
    [sH, sS, sL] = clampHslForBlackStage(secHueRaw, secSatRaw, secLightRaw);
  } else {
    [sH, sS, sL] = clampHslForBlackStage(pH + 45, pS, pL);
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

  if (!isTauriRuntime()) {
    return FALLBACK_PALETTE;
  }

  try {
    const dataUrl = await invoke<string>("fetch_artwork_data_url", {
      url: artworkUrl,
    });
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
