import {
  DEFAULT_SETTINGS,
  type AccentPalette,
  type BorderMode,
  type ParticleSubMode,
  type StyleId,
  type VybrSettings,
} from "../types/vybr";

const STORAGE_KEY = "vybr:settings:v1";
const TRACK_OFFSETS_KEY = "vybr:track-offsets:v1";
const TRACK_CANDIDATES_KEY = "vybr:track-candidates:v1";
const MAX_TRACK_ENTRIES = 250;

export const STYLE_OPTIONS: ReadonlyArray<{ id: StyleId; label: string }> = [
  { id: "kinetic-stack", label: "Kinetic Stack" },
  { id: "constellations", label: "Constellations" },
  { id: "cutout", label: "Cutout" },
  { id: "messages", label: "Messages" },
  { id: "wall", label: "Wall" },
  { id: "particle-morph", label: "Particle Morph" },
];

export const FONT_OPTIONS: ReadonlyArray<{ label: string; value: string }> = [
  { label: "Geometric Sans", value: DEFAULT_SETTINGS.fontFamily },
  {
    label: "Modern Display",
    value: "'Segoe UI Variable Display', 'Segoe UI', system-ui, sans-serif",
  },
  {
    label: "Editorial Serif",
    value: "Georgia, 'Times New Roman', serif",
  },
  {
    label: "Monospace",
    value: "'Cascadia Code', ui-monospace, SFMono-Regular, Menlo, monospace",
  },
];

const VALID_STYLES = new Set<StyleId>(STYLE_OPTIONS.map((s) => s.id));
const VALID_BORDER_MODES = new Set<BorderMode>(["revolving", "pulse", "static"]);
const VALID_PARTICLE_MODES = new Set<ParticleSubMode>(["record", "rose"]);

export function roundOffset(val: number, min = -2.0, max = 2.0): number {
  if (!Number.isFinite(val)) return 0;
  const clamped = Math.max(min, Math.min(max, val));
  const rounded = Math.round(clamped * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function hexToRgb01(hex: string): [number, number, number] {
  if (typeof hex !== "string") {
    return [1, 0.165, 0.235];
  }
  const cleaned = hex.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const r = parseInt(cleaned[0] + cleaned[0], 16) / 255;
    const g = parseInt(cleaned[1] + cleaned[1], 16) / 255;
    const b = parseInt(cleaned[2] + cleaned[2], 16) / 255;
    return [r, g, b];
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    const r = parseInt(cleaned.slice(0, 2), 16) / 255;
    const g = parseInt(cleaned.slice(2, 4), 16) / 255;
    const b = parseInt(cleaned.slice(4, 6), 16) / 255;
    return [r, g, b];
  }
  return [1, 0.165, 0.235];
}

function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb01(hex);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a})`;
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== "number" || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

export function loadSettings(): VybrSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_SETTINGS,
        border: { ...DEFAULT_SETTINGS.border },
      };
    }

    const parsed = JSON.parse(raw) as Partial<VybrSettings>;
    if (!parsed || typeof parsed !== "object") {
      return {
        ...DEFAULT_SETTINGS,
        border: { ...DEFAULT_SETTINGS.border },
      };
    }

    const savedBorder: Partial<VybrSettings["border"]> =
      parsed.border && typeof parsed.border === "object" ? parsed.border : {};

    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      activeStyle: VALID_STYLES.has(parsed.activeStyle as StyleId)
        ? (parsed.activeStyle as StyleId)
        : DEFAULT_SETTINGS.activeStyle,
      particleSubMode: VALID_PARTICLE_MODES.has(parsed.particleSubMode as ParticleSubMode)
        ? (parsed.particleSubMode as ParticleSubMode)
        : DEFAULT_SETTINGS.particleSubMode,
      colorMode:
        parsed.colorMode === "custom" || parsed.colorMode === "album"
          ? parsed.colorMode
          : DEFAULT_SETTINGS.colorMode,
      customPrimary:
        typeof parsed.customPrimary === "string" && parsed.customPrimary.trim()
          ? parsed.customPrimary
          : DEFAULT_SETTINGS.customPrimary,
      customSecondary:
        typeof parsed.customSecondary === "string" && parsed.customSecondary.trim()
          ? parsed.customSecondary
          : DEFAULT_SETTINGS.customSecondary,
      fontFamily:
        typeof parsed.fontFamily === "string" && parsed.fontFamily.trim()
          ? parsed.fontFamily
          : DEFAULT_SETTINGS.fontFamily,
      textScale: clampNum(parsed.textScale, 0.7, 1.5, DEFAULT_SETTINGS.textScale),
      syncOffsetSec: roundOffset(
        typeof parsed.syncOffsetSec === "number"
          ? parsed.syncOffsetSec
          : DEFAULT_SETTINGS.syncOffsetSec,
      ),
      autoHideDelaySec: clampNum(
        parsed.autoHideDelaySec,
        1.5,
        10.0,
        DEFAULT_SETTINGS.autoHideDelaySec,
      ),
      alwaysOnTop:
        typeof parsed.alwaysOnTop === "boolean"
          ? parsed.alwaysOnTop
          : DEFAULT_SETTINGS.alwaysOnTop,
      demoMode:
        typeof parsed.demoMode === "boolean"
          ? parsed.demoMode
          : DEFAULT_SETTINGS.demoMode,
      border: {
        ...DEFAULT_SETTINGS.border,
        ...savedBorder,
        enabled:
          typeof savedBorder.enabled === "boolean"
            ? savedBorder.enabled
            : DEFAULT_SETTINGS.border.enabled,
        mode: VALID_BORDER_MODES.has(savedBorder.mode as BorderMode)
          ? (savedBorder.mode as BorderMode)
          : DEFAULT_SETTINGS.border.mode,
        speed: clampNum(savedBorder.speed, 0.2, 3.0, DEFAULT_SETTINGS.border.speed),
        thickness: clampNum(
          savedBorder.thickness,
          1,
          10,
          DEFAULT_SETTINGS.border.thickness,
        ),
        glowIntensity: clampNum(
          savedBorder.glowIntensity,
          0,
          1,
          DEFAULT_SETTINGS.border.glowIntensity,
        ),
        brightness: clampNum(
          savedBorder.brightness,
          0.2,
          1,
          DEFAULT_SETTINGS.border.brightness,
        ),
        beatReactive:
          typeof savedBorder.beatReactive === "boolean"
            ? savedBorder.beatReactive
            : DEFAULT_SETTINGS.border.beatReactive,
      },
    };
  } catch {
    return {
      ...DEFAULT_SETTINGS,
      border: { ...DEFAULT_SETTINGS.border },
    };
  }
}

export function saveSettings(settings: VybrSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore quota or storage errors cleanly.
  }
}

export function resolveEffectivePalette(
  settings: VybrSettings,
  albumPalette: AccentPalette,
): AccentPalette {
  if (settings.colorMode === "custom") {
    return {
      primary: settings.customPrimary,
      secondary: settings.customSecondary,
      glow: hexToRgba(settings.customPrimary, 0.65),
    };
  }
  return albumPalette;
}

function readTrackMap<T extends number | string>(key: string): Record<string, T> {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, T>;
  } catch {
    return {};
  }
}

function writeTrackMap<T extends number | string>(
  key: string,
  map: Record<string, T>,
): void {
  try {
    const keys = Object.keys(map);
    if (keys.length > MAX_TRACK_ENTRIES) {
      const overflow = keys.length - MAX_TRACK_ENTRIES;
      for (let i = 0; i < overflow; i += 1) {
        delete map[keys[i]];
      }
    }
    window.localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // Ignore quota or storage errors cleanly.
  }
}

export function getTrackOffset(videoId: string | null): number {
  if (!videoId) return 0;
  const map = readTrackMap<number>(TRACK_OFFSETS_KEY);
  const val = map[videoId];
  return typeof val === "number" && Number.isFinite(val)
    ? roundOffset(val, -5.0, 5.0)
    : 0;
}

export function setTrackOffset(videoId: string, offsetSec: number): void {
  if (!videoId) return;
  const map = readTrackMap<number>(TRACK_OFFSETS_KEY);
  const rounded = roundOffset(offsetSec, -5.0, 5.0);
  delete map[videoId];
  if (rounded !== 0) {
    map[videoId] = rounded;
  }
  writeTrackMap(TRACK_OFFSETS_KEY, map);
}

export function getTrackCandidateId(videoId: string | null): string | null {
  if (!videoId) return null;
  const map = readTrackMap<string | number>(TRACK_CANDIDATES_KEY);
  const val = map[videoId];
  if (typeof val === "number" && Number.isInteger(val) && val > 0) {
    return `lrc:${val}`;
  }
  if (typeof val === "string") {
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return null;
}

export function setTrackCandidateId(videoId: string, candidateId: string): void {
  const trimmed = candidateId.trim();
  if (!videoId || !trimmed) return;
  const map = readTrackMap<string | number>(TRACK_CANDIDATES_KEY);
  delete map[videoId];
  map[videoId] = trimmed;
  writeTrackMap(TRACK_CANDIDATES_KEY, map);
}
