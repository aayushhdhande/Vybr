import { STYLE_OPTIONS } from "./settingsStore";
import { getRhymeKey, parseBarTokens } from "../styles/rap/rapHelpers";
import type { LyricsData, StyleId } from "../types/vybr";

export type PacingTier = "rap-fast" | "rap-lyrical" | "fast" | "mid" | "slow";

export interface TrackPacingMetrics {
  tier: PacingTier;
  label: string;
  isRapTrack: boolean;
  rhymeRatio: number;
  adLibLineCount: number;
  medianWps: number;
  peakWps: number;
  avgWordsPerLine: number;
  lineCount: number;
}

export interface SmartStylePick {
  styleId: StyleId;
  styleLabel: string;
  metrics: TrackPacingMetrics;
}

// Configurable pacing & rap detection thresholds
const PACING_THRESHOLDS = {
  rapGuaranteedMedianWps: 3.8,
  rapGuaranteedPeakWps: 4.7,
  rapFastMedianWps: 4.0,
  rapFastPeakWps: 4.8,
  rapCueMinMedianWps: 2.2,
  rapCueMedianWps: 3.3,
  rapCuePeakWps: 4.4,
  rapCueAvgWordsPerLine: 9.0,
  rapCueRhymeRatio: 0.5,
  rapCueAdLibLines: 2,
  fastMedianWps: 2.7,
  midMedianWps: 1.8,
} as const;

// Candidate style pools per pacing tier using exact registered StyleId values
// (filtered against STYLE_OPTIONS at runtime).
const TIER_POOLS: Record<PacingTier, readonly StyleId[]> = {
  "rap-fast": ["flow-rail", "punchline", "flow-sheet"],
  "rap-lyrical": ["flow-sheet", "bar-grid", "punchline", "flow-rail"],
  fast: [
    "native-map",
    "native-money",
    "cutout",
    "constellations",
    "kinetic-stack",
    "fisheye",
  ],
  mid: ["codestyle", "web", "flow-sheet", "ship"],
  slow: ["wall", "ship", "messages", "silk", "branches", "flow-sheet"],
};

const TIER_LABELS: Record<PacingTier, string> = {
  "rap-fast": "Fast Rap",
  "rap-lyrical": "Rap",
  fast: "Fast",
  mid: "Mid",
  slow: "Slow",
};

const VALID_STYLE_MAP = new Map<StyleId, string>(
  STYLE_OPTIONS.map((s) => [s.id, s.label]),
);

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

/**
 * Compute deterministic vocal pacing metrics directly from loaded lyricsData.
 * Uses active per-line spans clamped to [0.8s, 12.0s] so long instrumental gaps
 * never falsely drag a fast song down to "slow".
 * Returns null when fewer than 3 vocal lines are available.
 */
export function analyzeTrackPacing(
  lyricsData: LyricsData,
): TrackPacingMetrics | null {
  const lines = lyricsData?.lines;
  if (!Array.isArray(lines) || lines.length < 3) {
    return null;
  }

  const wpsValues: number[] = [];
  const lineRhymeEntries: Array<{ key: string; normWord: string } | null> = [];
  let totalWords = 0;
  let adLibLineCount = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line) continue;

    const wordCount =
      Array.isArray(line.words) && line.words.length > 0
        ? line.words.length
        : typeof line.text === "string"
          ? line.text.trim().split(/\s+/).filter(Boolean).length
          : 0;

    if (wordCount <= 0) continue;

    const lineStart = Number.isFinite(line.startTime) ? line.startTime : 0;
    const rawEnd = Number.isFinite(line.endTime) ? line.endTime : lineStart + 2.0;
    const span = clamp(rawEnd - lineStart, 0.8, 12.0);

    wpsValues.push(wordCount / span);
    totalWords += wordCount;

    const parsed = parseBarTokens(line, i);
    if (parsed.adLibGroups.length > 0) {
      adLibLineCount += 1;
    }

    // Use the final non-filler main word as the line's end-rhyme signature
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

  // Rhyme ratio: fraction of non-filler lines that share a rhyme key with any
  // non-identical word in the next 1–2 lines (excludes repeating pop choruses).
  let nonFillerLineCount = 0;
  let rhymingLineCount = 0;
  for (let i = 0; i < lineRhymeEntries.length; i += 1) {
    const cur = lineRhymeEntries[i];
    if (!cur) continue;
    nonFillerLineCount += 1;
    for (let offset = 1; offset <= 2 && i + offset < lineRhymeEntries.length; offset += 1) {
      const nxt = lineRhymeEntries[i + offset];
      if (nxt && nxt.key === cur.key && nxt.normWord !== cur.normWord) {
        rhymingLineCount += 1;
        break;
      }
    }
  }
  const rhymeRatio =
    nonFillerLineCount > 0 ? rhymingLineCount / nonFillerLineCount : 0;

  wpsValues.sort((a, b) => a - b);

  const medianWps = percentile(wpsValues, 0.5);
  const peakWps = percentile(wpsValues, 0.9);
  const avgWordsPerLine = totalWords / wpsValues.length;

  let rapCueScore = 0;
  if (
    medianWps >= PACING_THRESHOLDS.rapCueMedianWps ||
    peakWps >= PACING_THRESHOLDS.rapCuePeakWps
  ) {
    rapCueScore += 1;
  }
  if (avgWordsPerLine >= PACING_THRESHOLDS.rapCueAvgWordsPerLine) {
    rapCueScore += 1;
  }
  if (rhymeRatio >= PACING_THRESHOLDS.rapCueRhymeRatio) {
    rapCueScore += 1;
  }
  if (adLibLineCount >= PACING_THRESHOLDS.rapCueAdLibLines) {
    rapCueScore += 1;
  }

  const isGuaranteedRap =
    medianWps >= PACING_THRESHOLDS.rapGuaranteedMedianWps ||
    peakWps >= PACING_THRESHOLDS.rapGuaranteedPeakWps;
  const isRapTrack =
    isGuaranteedRap ||
    (medianWps >= PACING_THRESHOLDS.rapCueMinMedianWps && rapCueScore >= 2);

  let tier: PacingTier;
  if (isRapTrack) {
    tier =
      medianWps >= PACING_THRESHOLDS.rapFastMedianWps ||
      peakWps >= PACING_THRESHOLDS.rapFastPeakWps
        ? "rap-fast"
        : "rap-lyrical";
  } else if (medianWps >= PACING_THRESHOLDS.fastMedianWps) {
    tier = "fast";
  } else if (medianWps >= PACING_THRESHOLDS.midMedianWps) {
    tier = "mid";
  } else {
    tier = "slow";
  }

  return {
    tier,
    label: TIER_LABELS[tier],
    isRapTrack,
    rhymeRatio: Math.round(rhymeRatio * 100) / 100,
    adLibLineCount,
    medianWps: Math.round(medianWps * 10) / 10,
    peakWps: Math.round(peakWps * 10) / 10,
    avgWordsPerLine: Math.round(avgWordsPerLine * 10) / 10,
    lineCount: wpsValues.length,
  };
}

/**
 * Deterministically pick the best lyric style for a track based on vocal pacing.
 * - Filters tier pool against registered STYLE_OPTIONS IDs.
 * - Avoids repeating previousStyle when the pool has >= 2 options.
 * - Slightly favors user's pinned/starred styles when they belong to the matched tier.
 * - Returns null when lyricsData has fewer than 3 vocal lines.
 */
export function pickSmartStyle(params: {
  lyricsData: LyricsData;
  videoId: string | null;
  trackTitle: string;
  previousStyle: StyleId;
  pinnedStyles?: StyleId[];
}): SmartStylePick | null {
  const metrics = analyzeTrackPacing(params.lyricsData);
  if (!metrics) {
    return null;
  }

  const registeredPool = TIER_POOLS[metrics.tier].filter((id): id is StyleId =>
    VALID_STYLE_MAP.has(id as StyleId),
  );
  if (registeredPool.length === 0) {
    return null;
  }

  const nonRepeatPool =
    registeredPool.length >= 2
      ? registeredPool.filter((id) => id !== params.previousStyle)
      : registeredPool;

  const pinnedSet = new Set<StyleId>(params.pinnedStyles ?? []);
  const pinnedOverlap = nonRepeatPool.filter((id) => pinnedSet.has(id));

  const seed = hashSeed(params.videoId || params.trackTitle || "vybr-track");

  // Slight preference (~65%) for pinned styles inside the matched pacing tier
  const usePinned = pinnedOverlap.length > 0 && seed % 100 < 65;
  const finalPool = usePinned ? pinnedOverlap : nonRepeatPool;

  const chosenId = finalPool[seed % finalPool.length];
  const chosenLabel = VALID_STYLE_MAP.get(chosenId) ?? chosenId;

  return {
    styleId: chosenId,
    styleLabel: chosenLabel,
    metrics,
  };
}
