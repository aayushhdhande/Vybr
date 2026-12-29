// Offline-first bundled font weights (zero CDN calls, zero FOUT)
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/inter/800.css";
import "@fontsource/inter/900.css";

import "@fontsource/plus-jakarta-sans/400.css";
import "@fontsource/plus-jakarta-sans/500.css";
import "@fontsource/plus-jakarta-sans/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/plus-jakarta-sans/800.css";

import "@fontsource/newsreader/400.css";
import "@fontsource/newsreader/500.css";
import "@fontsource/newsreader/600.css";
import "@fontsource/newsreader/700.css";
import "@fontsource/newsreader/800.css";

import "@fontsource/archivo/400.css";
import "@fontsource/archivo/500.css";
import "@fontsource/archivo/600.css";
import "@fontsource/archivo/700.css";
import "@fontsource/archivo/800.css";
import "@fontsource/archivo/900.css";

import "@fontsource/outfit/400.css";
import "@fontsource/outfit/500.css";
import "@fontsource/outfit/600.css";
import "@fontsource/outfit/700.css";
import "@fontsource/outfit/800.css";
import "@fontsource/outfit/900.css";

import "@fontsource/jost/400.css";
import "@fontsource/jost/500.css";
import "@fontsource/jost/600.css";
import "@fontsource/jost/700.css";
import "@fontsource/jost/800.css";
import "@fontsource/jost/900.css";

import "@fontsource/bodoni-moda/400.css";
import "@fontsource/bodoni-moda/500.css";
import "@fontsource/bodoni-moda/600.css";
import "@fontsource/bodoni-moda/700.css";
import "@fontsource/bodoni-moda/800.css";
import "@fontsource/bodoni-moda/900.css";

import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/600.css";
import "@fontsource/jetbrains-mono/700.css";
import "@fontsource/jetbrains-mono/800.css";

import "@fontsource/syne/600.css";
import "@fontsource/syne/700.css";
import "@fontsource/syne/800.css";

import "@fontsource/silkscreen/400.css";
import "@fontsource/silkscreen/700.css";

import type { StyleId } from "../types/vybr";

export type FontId =
  | "auto"
  | "sf-pro"
  | "sf-rounded"
  | "new-york"
  | "helvetica"
  | "avenir"
  | "futura"
  | "didot"
  | "mono"
  | "syne"
  | "silkscreen";

export interface FontEntry {
  id: FontId;
  label: string;
  shortName: string;
  stack: string;
  hint: string;
}

export const FONT_REGISTRY: ReadonlyArray<FontEntry> = [
  {
    id: "auto",
    label: "Auto (Per-Style)",
    shortName: "Auto",
    stack: '"Inter", "Segoe UI Variable", "Segoe UI", sans-serif',
    hint: "Curated per style",
  },
  {
    id: "sf-pro",
    label: "Pro Sans",
    shortName: "Inter",
    stack: '"Inter", "Segoe UI Variable", "Segoe UI", sans-serif',
    hint: "Clean system sans",
  },
  {
    id: "sf-rounded",
    label: "Rounded",
    shortName: "Plus Jakarta Sans",
    stack: '"Plus Jakarta Sans", "Nunito", "Segoe UI", sans-serif',
    hint: "Soft geometric rounded",
  },
  {
    id: "new-york",
    label: "Editorial Serif",
    shortName: "Newsreader",
    stack: '"Newsreader", "Georgia", serif',
    hint: "Warm editorial serif",
  },
  {
    id: "helvetica",
    label: "Neo Grotesk",
    shortName: "Archivo",
    stack: '"Archivo", "Helvetica Neue", "Arial", sans-serif',
    hint: "Punchy Swiss grotesk",
  },
  {
    id: "avenir",
    label: "Geometric",
    shortName: "Outfit",
    stack: '"Outfit", "Avenir Next", "Segoe UI", sans-serif',
    hint: "Balanced display sans",
  },
  {
    id: "futura",
    label: "Modernist",
    shortName: "Jost",
    stack: '"Jost", "Futura", "Segoe UI", sans-serif',
    hint: "Architectural geometric",
  },
  {
    id: "didot",
    label: "Bodoni Luxury",
    shortName: "Bodoni Moda",
    stack: '"Bodoni Moda", "Didot", "Georgia", serif',
    hint: "High-contrast serif",
  },
  {
    id: "mono",
    label: "Code Mono",
    shortName: "JetBrains Mono",
    stack: '"JetBrains Mono", "Cascadia Code", monospace',
    hint: "Developer monospace",
  },
  {
    id: "syne",
    label: "Wide Display",
    shortName: "Syne",
    stack: '"Syne", "Archivo", "Segoe UI", sans-serif',
    hint: "Bold wide poster display",
  },
  {
    id: "silkscreen",
    label: "Pixel",
    shortName: "Silkscreen",
    stack: '"Silkscreen", "JetBrains Mono", monospace',
    hint: "Retro 8-bit pixel display",
  },
];

const FONT_BY_ID = new Map<FontId, FontEntry>(
  FONT_REGISTRY.map((entry) => [entry.id, entry]),
);

const VALID_FONT_IDS = new Set<string>(FONT_REGISTRY.map((f) => f.id));

/** Curated signature typeface for every lyric style when font is set to "auto". */
export const STYLE_DEFAULT_FONT: Record<StyleId, Exclude<FontId, "auto">> = {
  "kinetic-stack": "sf-pro",
  "slot-machine": "avenir",
  fisheye: "futura",
  ship: "helvetica",
  silk: "new-york",
  codestyle: "mono",
  branches: "new-york",
  constellations: "didot",
  web: "helvetica",
  cutout: "helvetica",
  wall: "new-york",
  "pixel-poster": "silkscreen",
  "vinyl-desk": "new-york",
  messages: "sf-pro",
  "native-map": "sf-pro",
  "native-money": "sf-pro",
  "flow-sheet": "helvetica",
  "flow-rail": "futura",
  punchline: "syne",
  "bar-grid": "sf-pro",
};

/**
 * Normalizes a persisted `settings.fontFamily` string into a known `FontId`
 * while gracefully migrating legacy font strings without losing user overrides.
 */
export function normalizeFontId(raw: string | undefined | null): FontId {
  if (!raw || !raw.trim()) return "auto";
  const trimmed = raw.trim();
  if (VALID_FONT_IDS.has(trimmed)) return trimmed as FontId;

  // Legacy saved preset migrations
  const lower = trimmed.toLowerCase();
  if (lower.includes("georgia") || lower.includes("times new roman")) return "new-york";
  if (lower.includes("cascadia") || lower.includes("mono") || lower.includes("courier")) {
    return "mono";
  }
  if (lower.includes("segoe ui variable display")) return "avenir";
  if (lower.includes("inter, system-ui")) return "auto";
  return "auto";
}

export function getResolvedFontEntry(
  styleId: StyleId,
  selectedFontId: string | undefined | null,
): FontEntry {
  const normalized = normalizeFontId(selectedFontId);
  const concreteId =
    normalized === "auto" ? STYLE_DEFAULT_FONT[styleId] ?? "sf-pro" : normalized;
  return FONT_BY_ID.get(concreteId) ?? FONT_REGISTRY[1];
}

export function resolveFontFamilyById(fontId: FontId): string {
  return (FONT_BY_ID.get(fontId) ?? FONT_REGISTRY[1]).stack;
}

/**
 * Primary helper used by all 12 DOM, Canvas 2D, and WebGL lyric renderers
 * as well as style mini-preview cards.
 */
export function resolveStyleFont(
  styleId: StyleId,
  selectedFontId: string | undefined | null,
): string {
  if (selectedFontId && selectedFontId.trim()) {
    const trimmed = selectedFontId.trim();
    if (!VALID_FONT_IDS.has(trimmed)) {
      const migrated = normalizeFontId(trimmed);
      if (migrated !== "auto") {
        return resolveFontFamilyById(migrated);
      }
      // Preserve genuinely custom font strings if a user ever supplied one
      if (!trimmed.toLowerCase().includes("inter, system-ui")) {
        return trimmed;
      }
    }
  }
  return getResolvedFontEntry(styleId, selectedFontId).stack;
}

let fontsPreloadStarted = false;

/**
 * Eagerly trigger browser download of bundled @fontsource weights once on startup
 * (essential for Canvas/WebGL styles like Fisheye & Constellations on LAN browsers
 * where no DOM element requests the font face before the style activates).
 */
export function preloadBundledFonts(): void {
  if (fontsPreloadStarted || typeof document === "undefined" || !document.fonts?.load) {
    return;
  }
  fontsPreloadStarted = true;
  const specs = [
    '400 16px "Inter"',
    '600 16px "Inter"',
    '700 16px "Inter"',
    '800 16px "Inter"',
    '700 16px "Plus Jakarta Sans"',
    '800 16px "Plus Jakarta Sans"',
    '500 16px "Newsreader"',
    '700 16px "Newsreader"',
    '700 16px "Archivo"',
    '800 16px "Archivo"',
    '600 16px "Outfit"',
    '700 16px "Outfit"',
    '800 16px "Outfit"',
    '700 16px "Jost"',
    '800 16px "Jost"',
    '700 16px "Bodoni Moda"',
    '500 16px "JetBrains Mono"',
    '700 16px "JetBrains Mono"',
    '700 16px "Bricolage Grotesque"',
    '800 16px "Bricolage Grotesque"',
    '700 16px "Syne"',
    '800 16px "Syne"',
    '400 16px "Silkscreen"',
    '700 16px "Silkscreen"',
  ];
  for (const spec of specs) {
    void document.fonts.load(spec).catch(() => {});
  }
}
