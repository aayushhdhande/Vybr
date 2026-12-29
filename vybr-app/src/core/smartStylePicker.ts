import { STYLE_OPTIONS } from "./settingsStore";
import { getRhymeKey, parseBarTokens } from "../styles/rap/rapHelpers";
import type { LyricsData, LyricLine, StyleId } from "../types/vybr";

export type PacingTier =
  | "fast-rap"
  | "rap"
  | "fast-punchy"
  | "mid-balanced"
  | "slow-chill";

export type SyncQuality = "word" | "line" | "none";

export interface TrackPacingMetrics {
  tier: PacingTier;
  label: string;
  isRapTrack: boolean;
  syncQuality: SyncQuality;
  rhymeRatio: number;
  adLibLineCount: number;
  medianWps: number;
  p75Wps: number;
  peakWps: number;
  medianWordsPerLine: number;
  avgWordsPerLine: number;
  medianLineDurSec: number;
  vocalDensity: number;
  punchiness: number;
  totalWords: number;
  travelHits: number;
  lineCount: number;
}

export interface SmartStylePick {
  styleId: StyleId;
  styleLabel: string;
  metrics: TrackPacingMetrics;
}

const TIER_LABELS: Record<PacingTier, string> = {
  "fast-rap": "Fast Rap",
  rap: "Rap",
  "fast-punchy": "Fast",
  "mid-balanced": "Mid",
  "slow-chill": "Slow",
};

// Contextual travel / city / driving / journey keywords (English + Hinglish)
// Word-boundary matched once per track to prevent random Native Design Map spam.
const TRAVEL_KEYWORDS: readonly string[] = [
  "city",
  "street",
  "road",
  "highway",
  "drive",
  "driving",
  "car",
  "miles",
  "map",
  "home",
  "away",
  "flight",
  "train",
  "walk",
  "walking",
  "downtown",
  "avenue",
  "freeway",
  "coast",
  "shehar",
  "raasta",
  "safar",
  "gaadi",
  "manzil",
];

const TRAVEL_KEYWORD_REGEX = new RegExp(
  `\\b(${TRAVEL_KEYWORDS.join("|")})\\b`,
  "gi",
);

const WORD_DEPENDENT_STYLES = new Set<StyleId>([
  "flow-rail",
  "fisheye",
  "ship",
  "slot-machine",
  "kinetic-stack",
  "bar-grid",
]);

const LINE_NATIVE_SHOWSTOPPERS = new Set<StyleId>([
  "wall",
  "vinyl-desk",
  "constellations",
  "web",
  "messages",
  "codestyle",
  "branches",
  "pixel-poster",
  "punchline",
]);

// Homogeneous base weights per tier (tight 1.0–2.3 band; native-map gated dynamically).
const BASE_TIER_WEIGHTS: Record<PacingTier, Partial<Record<StyleId, number>>> = {
  "fast-rap": {
    punchline: 2.3,
    "flow-rail": 2.2,
    "flow-sheet": 1.6,
    "bar-grid": 1.4,
  },
  rap: {
    punchline: 2.3,
    "flow-rail": 2.0,
    "flow-sheet": 1.6,
    "bar-grid": 1.5,
    "pixel-poster": 1.3, // gated: high punchiness only
    cutout: 1.2,
    "vinyl-desk": 1.1, // gated: moody slow rap only (p75Wps < 2.8)
  },
  "fast-punchy": {
    "pixel-poster": 2.2,
    wall: 2.0,
    cutout: 1.8,
    constellations: 1.7,
    fisheye: 1.4,
    "kinetic-stack": 1.4,
    codestyle: 1.3,
    "native-money": 1.2,
    "slot-machine": 1.1,
    "native-map": 0.65, // boosted to 2.2 only when travelHits >= 2
  },
  "mid-balanced": {
    wall: 2.3,
    constellations: 2.0,
    web: 1.9,
    codestyle: 1.7,
    ship: 1.6,
    "vinyl-desk": 1.5, // gated: calm mid only (p75Wps < 2.4 && punchiness < 0.30)
    messages: 1.4,
    branches: 1.4,
    silk: 1.3,
    cutout: 1.2,
    "native-map": 0.65, // boosted to 2.2 only when travelHits >= 2
  },
  "slow-chill": {
    "vinyl-desk": 2.3,
    wall: 2.2,
    silk: 1.9,
    messages: 1.7,
    branches: 1.6,
    constellations: 1.6,
    ship: 1.5,
    web: 1.4,
  },
};

// Exported legacy weight snapshot for any read-only inspectors
export const SMART_STYLE_WEIGHTS: Readonly<Record<StyleId, number>> = {
  punchline: 2.3,
  wall: 2.3,
  "vinyl-desk": 2.3,
  "pixel-poster": 2.2,
  "flow-rail": 2.2,
  constellations: 2.0,
  web: 1.9,
  silk: 1.9,
  cutout: 1.8,
  codestyle: 1.7,
  messages: 1.7,
  branches: 1.6,
  ship: 1.6,
  "flow-sheet": 1.6,
  "bar-grid": 1.5,
  fisheye: 1.4,
  "kinetic-stack": 1.4,
  "native-money": 1.2,
  "slot-machine": 1.1,
  "native-map": 0.65,
};

const VALID_STYLE_MAP = new Map<StyleId, string>(
  STYLE_OPTIONS.map((s) => [s.id, s.label]),
);

// Anti-repeat rolling session deck (last 5 picks + gentle session homogeneity damper)
const RECENT_HISTORY_MAX = 5;
const HARD_EXCLUDE_COUNT = 3;
const SOFT_HISTORY_FACTOR = 0.3;
const HOMOGENEITY_DAMPER = 0.35;

const recentPickedStyles: StyleId[] = [];
const sessionPickCounts = new Map<StyleId, number>();
let lastHistoryTrackKey: string | null = null;

/** Reset in-memory session rotation state (used by automated simulations/tests). */
export function resetSmartPickerSession(): void {
  recentPickedStyles.length = 0;
  sessionPickCounts.clear();
  lastHistoryTrackKey = null;
}

function recordSessionPick(trackKey: string, styleId: StyleId): void {
  if (lastHistoryTrackKey === trackKey && recentPickedStyles.length > 0) {
    const prev = recentPickedStyles[recentPickedStyles.length - 1];
    if (prev !== styleId) {
      const prevCount = sessionPickCounts.get(prev) ?? 0;
      if (prevCount > 0) sessionPickCounts.set(prev, prevCount - 1);
      recentPickedStyles[recentPickedStyles.length - 1] = styleId;
      sessionPickCounts.set(styleId, (sessionPickCounts.get(styleId) ?? 0) + 1);
    }
    return;
  }

  lastHistoryTrackKey = trackKey;
  recentPickedStyles.push(styleId);
  if (recentPickedStyles.length > RECENT_HISTORY_MAX) {
    recentPickedStyles.splice(0, recentPickedStyles.length - RECENT_HISTORY_MAX);
  }
  sessionPickCounts.set(styleId, (sessionPickCounts.get(styleId) ?? 0) + 1);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const idx = clamp(p, 0, 1) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  const frac = idx - lo;
  return sorted[lo] + (sorted[hi] - sorted[lo]) * frac;
}

function countWordsInLine(line: LyricLine): number {
  if (Array.isArray(line.words) && line.words.length > 0) {
    return line.words.length;
  }
  if (typeof line.text === "string" && line.text.trim()) {
    return line.text.trim().split(/\s+/).filter(Boolean).length;
  }
  return 0;
}

function normalizeForRepeat(raw: string): string {
  return (raw || "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/[^a-z0-9\u0900-\u097f\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function lineHasGenuineWordTimings(line: LyricLine): boolean {
  if (!Array.isArray(line.words) || line.words.length < 2) {
    return false;
  }
  const firstStart = line.words[0].startTime;
  for (let i = 1; i < line.words.length; i += 1) {
    if (
      Number.isFinite(line.words[i].startTime) &&
      Number.isFinite(firstStart) &&
      line.words[i].startTime > firstStart + 0.01
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Detects whether loaded lyrics carry genuine word-level timestamps,
 * line-only timestamps, or no lyrics at all.
 */
export function detectSyncQuality(lyricsData: LyricsData): SyncQuality {
  const lines = lyricsData?.lines;
  if (!Array.isArray(lines) || lines.length === 0) {
    return "none";
  }

  let nonEmpty = 0;
  let wordTimed = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line || countWordsInLine(line) === 0) continue;
    nonEmpty += 1;
    if (lineHasGenuineWordTimings(line)) {
      wordTimed += 1;
    }
  }

  if (nonEmpty === 0) {
    return "none";
  }
  if (lyricsData.isWordSynced && wordTimed / nonEmpty >= 0.35) {
    return "word";
  }
  if (wordTimed / nonEmpty >= 0.5) {
    return "word";
  }
  return "line";
}

function countDistinctTravelHits(lines: readonly LyricLine[]): number {
  const found = new Set<string>();
  TRAVEL_KEYWORD_REGEX.lastIndex = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const text = lines[i]?.text;
    if (!text) continue;
    let m: RegExpExecArray | null;
    while ((m = TRAVEL_KEYWORD_REGEX.exec(text)) !== null) {
      found.add(m[1].toLowerCase());
      if (found.size >= 4) return found.size;
    }
  }
  return found.size;
}

/**
 * Robust whole-song pacing, vibe, theme, and sync-quality analyzer.
 * Immune to single-line outliers (slow intros or fast bridges).
 * Returns null when fewer than 3 sung lines are available.
 */
export function analyzeTrackPacing(
  lyricsData: LyricsData,
  options?: { durationSec?: number; syncQuality?: SyncQuality },
): TrackPacingMetrics | null {
  const lines = lyricsData?.lines;
  if (!Array.isArray(lines) || lines.length < 3) {
    return null;
  }

  const wpsValues: number[] = [];
  const wordCounts: number[] = [];
  const durations: number[] = [];
  const normCounts = new Map<string, number>();
  const lineNorms: string[] = [];
  const lineRhymeEntries: Array<{ key: string; normWord: string } | null> = [];

  let totalWords = 0;
  let totalSungSpan = 0;
  let firstStart = Infinity;
  let lastEnd = 0;
  let adLibLineCount = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line) continue;

    const wc = countWordsInLine(line);
    if (wc <= 0) continue;

    const lineStart = Number.isFinite(line.startTime) ? line.startTime : 0;
    const rawEnd = Number.isFinite(line.endTime) ? line.endTime : lineStart + 2.0;
    const span = clamp(rawEnd - lineStart, 0.6, 12.0);

    firstStart = Math.min(firstStart, lineStart);
    lastEnd = Math.max(lastEnd, lineStart + span);

    wpsValues.push(wc / span);
    wordCounts.push(wc);
    durations.push(span);
    totalWords += wc;
    totalSungSpan += span;

    const norm = normalizeForRepeat(line.text);
    lineNorms.push(norm);
    if (norm.length >= 6) {
      normCounts.set(norm, (normCounts.get(norm) ?? 0) + 1);
    }

    const parsed = parseBarTokens(line, i);
    if (parsed.adLibGroups.length > 0) {
      adLibLineCount += 1;
    }

    let endRhyme: { key: string; normWord: string } | null = null;
    for (let t = parsed.mainTokens.length - 1; t >= 0; t -= 1) {
      const tok = parsed.mainTokens[t];
      const rk = getRhymeKey(tok.text);
      if (rk.length >= 2) {
        endRhyme = { key: rk, normWord: tok.normWord };
        break;
      }
    }
    lineRhymeEntries.push(endRhyme);
  }

  if (wpsValues.length < 3) {
    return null;
  }

  // Rhyme ratio (kept for diagnostics)
  let nonFillerLineCount = 0;
  let rhymingLineCount = 0;
  for (let i = 0; i < lineRhymeEntries.length; i += 1) {
    const cur = lineRhymeEntries[i];
    if (!cur) continue;
    nonFillerLineCount += 1;
    for (
      let offset = 1;
      offset <= 2 && i + offset < lineRhymeEntries.length;
      offset += 1
    ) {
      const nxt = lineRhymeEntries[i + offset];
      if (nxt && nxt.key === cur.key && nxt.normWord !== cur.normWord) {
        rhymingLineCount += 1;
        break;
      }
    }
  }
  const rhymeRatio =
    nonFillerLineCount > 0 ? rhymingLineCount / nonFillerLineCount : 0;

  // Punchiness: fraction of short snappy lines (<= 6 words & >= 2.6 WPS) or repeated chorus lines
  let punchyCount = 0;
  for (let i = 0; i < wpsValues.length; i += 1) {
    const isShortSnappy = wordCounts[i] <= 6 && wpsValues[i] >= 2.6;
    const norm = lineNorms[i];
    const isRepeatedHook = norm.length >= 6 && (normCounts.get(norm) ?? 0) >= 3;
    if (isShortSnappy || isRepeatedHook) {
      punchyCount += 1;
    }
  }
  const punchiness = punchyCount / wpsValues.length;

  const sortedWps = [...wpsValues].sort((a, b) => a - b);
  const sortedWc = [...wordCounts].sort((a, b) => a - b);
  const sortedDurs = [...durations].sort((a, b) => a - b);

  const medianWps = percentile(sortedWps, 0.5);
  const p75Wps = percentile(sortedWps, 0.75);
  const peakWps = percentile(sortedWps, 0.9);
  const medianWordsPerLine = percentile(sortedWc, 0.5);
  const avgWordsPerLine = totalWords / wpsValues.length;
  const medianLineDurSec = percentile(sortedDurs, 0.5);

  const trackSpan =
    options?.durationSec && Number.isFinite(options.durationSec) && options.durationSec > 0
      ? options.durationSec
      : Math.max(1, lastEnd - (Number.isFinite(firstStart) ? firstStart : 0));
  const vocalDensity = clamp(totalSungSpan / trackSpan, 0, 1);

  const travelHits = countDistinctTravelHits(lines);
  const syncQuality = options?.syncQuality ?? detectSyncQuality(lyricsData);

  // Strict 5-tier classification (no outlier misfires)
  let tier: PacingTier;
  if (
    (p75Wps >= 4.2 && medianWordsPerLine >= 8) ||
    (totalWords >= 360 && medianWps >= 3.0)
  ) {
    tier = "fast-rap";
  } else if (
    medianWordsPerLine >= 7.2 &&
    p75Wps >= 3.1 &&
    totalWords >= 220
  ) {
    tier = "rap";
  } else if (
    p75Wps >= 2.85 ||
    (medianWps >= 2.35 && punchiness >= 0.35)
  ) {
    tier = "fast-punchy";
  } else if (
    (medianWps < 1.85 && p75Wps < 2.45) ||
    (medianLineDurSec >= 3.6 && medianWps < 2.0)
  ) {
    tier = "slow-chill";
  } else {
    tier = "mid-balanced";
  }

  const isRapTrack = tier === "fast-rap" || tier === "rap";

  return {
    tier,
    label: TIER_LABELS[tier],
    isRapTrack,
    syncQuality,
    rhymeRatio: Math.round(rhymeRatio * 100) / 100,
    adLibLineCount,
    medianWps: Math.round(medianWps * 10) / 10,
    p75Wps: Math.round(p75Wps * 10) / 10,
    peakWps: Math.round(peakWps * 10) / 10,
    medianWordsPerLine: Math.round(medianWordsPerLine * 10) / 10,
    avgWordsPerLine: Math.round(avgWordsPerLine * 10) / 10,
    medianLineDurSec: Math.round(medianLineDurSec * 10) / 10,
    vocalDensity: Math.round(vocalDensity * 100) / 100,
    punchiness: Math.round(punchiness * 100) / 100,
    totalWords,
    travelHits,
    lineCount: wpsValues.length,
  };
}

/**
 * Builds the eligible style weight table for a track's classified tier,
 * applying contextual Native Design Map gating, Vinyl Desk / Pixel Poster tempo gates,
 * and Sync-Quality (`word` vs `line`) multipliers.
 */
export function buildTierWeightTable(
  metrics: TrackPacingMetrics,
): Array<{ id: StyleId; weight: number }> {
  const baseTable = BASE_TIER_WEIGHTS[metrics.tier];
  const result: Array<{ id: StyleId; weight: number }> = [];

  for (const [rawId, rawWeight] of Object.entries(baseTable)) {
    const id = rawId as StyleId;
    if (!VALID_STYLE_MAP.has(id) || typeof rawWeight !== "number" || rawWeight <= 0) {
      continue;
    }

    let weight = rawWeight;

    // Contextual theme gate for Native Design Map (stop unrelated spam)
    if (id === "native-map") {
      weight = metrics.travelHits >= 2 ? 2.2 : 0.65;
    }

    // Strict tempo/vibe eligibility gates inside shared tiers
    if (id === "pixel-poster" && metrics.tier === "rap" && metrics.punchiness < 0.25) {
      continue;
    }
    if (id === "vinyl-desk" && metrics.tier === "rap" && metrics.p75Wps >= 2.8) {
      continue;
    }
    if (
      id === "vinyl-desk" &&
      metrics.tier === "mid-balanced" &&
      (metrics.p75Wps >= 2.4 || metrics.punchiness >= 0.3)
    ) {
      continue;
    }

    // Sync-quality awareness: steer line-only songs away from word-kinetic styles
    if (metrics.syncQuality === "line") {
      if (WORD_DEPENDENT_STYLES.has(id)) {
        weight *= 0.25;
      } else if (LINE_NATIVE_SHOWSTOPPERS.has(id)) {
        weight *= 1.35;
      }
    }

    result.push({ id, weight });
  }

  return result;
}

/**
 * Picks the best lyric style for a track using:
 * - Robust 5-tier pacing & vibe classification
 * - Contextual Native Design Map gating
 * - Sync-quality awareness (`word` vs `line` vs `none`)
 * - 5-track anti-repeat rolling deck (hard-excludes last 3, soft-downweights 4–5)
 * - Gentle session homogeneity damper: weight / (1 + 0.35 * sessionPickCounts[id])
 */
export function pickSmartStyle(params: {
  lyricsData: LyricsData;
  videoId: string | null;
  trackTitle: string;
  previousStyle: StyleId;
  pinnedStyles?: StyleId[];
  syncQuality?: SyncQuality;
  durationSec?: number;
  lightweightMode?: boolean;
}): SmartStylePick | null {
  const effectiveSyncQuality =
    params.syncQuality ?? detectSyncQuality(params.lyricsData);
  if (effectiveSyncQuality === "none") {
    return null;
  }

  const metrics = analyzeTrackPacing(params.lyricsData, {
    durationSec: params.durationSec,
    syncQuality: effectiveSyncQuality,
  });
  if (!metrics) {
    return null;
  }

  const eligible = buildTierWeightTable(metrics);
  if (eligible.length === 0) {
    return null;
  }

  // Build hard-exclude set from last 3 recent picks + immediately preceding style
  const maxHardExclude = Math.max(0, Math.min(HARD_EXCLUDE_COUNT, eligible.length - 1));
  const hardExclude = new Set<StyleId>();
  if (eligible.length >= 2) {
    hardExclude.add(params.previousStyle);
  }
  for (let age = 0; age < maxHardExclude && age < recentPickedStyles.length; age += 1) {
    const id = recentPickedStyles[recentPickedStyles.length - 1 - age];
    if (hardExclude.size < eligible.length - 1) {
      hardExclude.add(id);
    }
  }

  const afterHardExclude = eligible.filter((entry) => !hardExclude.has(entry.id));
  const candidateEntries = afterHardExclude.length > 0 ? afterHardExclude : eligible;

  // Soft-downweight picks 4–5 songs ago
  const softExclude = new Set<StyleId>();
  for (
    let age = HARD_EXCLUDE_COUNT;
    age < recentPickedStyles.length;
    age += 1
  ) {
    softExclude.add(recentPickedStyles[recentPickedStyles.length - 1 - age]);
  }

  // Apply homogeneity damper + soft history factor (+ gentle ~15% nudge for pinned styles)
  const pinnedSet = new Set<StyleId>(params.pinnedStyles ?? []);
  const weighted = candidateEntries.map(({ id, weight }) => {
    let w = weight;
    if (softExclude.has(id)) {
      w *= SOFT_HISTORY_FACTOR;
    }
    const count = sessionPickCounts.get(id) ?? 0;
    w = w / (1 + HOMOGENEITY_DAMPER * count);
    if (pinnedSet.has(id)) {
      w *= 1.15;
    }
    return { id, weight: Math.max(0.01, w) };
  });

  const totalWeight = weighted.reduce((sum, e) => sum + e.weight, 0);
  const trackKey = params.videoId || params.trackTitle || "vybr-track";
  const roll =
    ((hashSeed(`${trackKey}::smart-v2::${recentPickedStyles.length}`) % 10000) /
      10000) *
    totalWeight;

  let cursor = 0;
  let chosenId = weighted[weighted.length - 1].id;
  for (let i = 0; i < weighted.length; i += 1) {
    cursor += weighted[i].weight;
    if (roll < cursor) {
      chosenId = weighted[i].id;
      break;
    }
  }

  recordSessionPick(trackKey, chosenId);
  const chosenLabel = VALID_STYLE_MAP.get(chosenId) ?? chosenId;

  return {
    styleId: chosenId,
    styleLabel: chosenLabel,
    metrics,
  };
}
