import { STYLE_OPTIONS } from "./settingsStore";
import type { LyricsData, StyleId } from "../types/vybr";

export type PacingTier = "rap" | "fast" | "mid" | "slow";

export interface TrackPacingMetrics {
  tier: PacingTier;
  label: string;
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

// Configurable pacing thresholds (words per second)
const PACING_THRESHOLDS = {
  rapMedianWps: 3.8,
  rapPeakWps: 4.7,
  fastMedianWps: 2.7,
  midMedianWps: 1.8,
} as const;

// Candidate style pools per pacing tier (filtered against STYLE_OPTIONS at runtime
// so removed styles like "butter" are never selected).
const TIER_POOLS: Record<PacingTier, readonly string[]> = {
  rap: ["wall", "fisheye", "slot-machine", "kinetic-stack"],
  fast: [
    "native-map",
    "native-money",
    "cutout",
    "constellations",
    "kinetic-stack",
    "fisheye",
  ],
  mid: ["butter", "codestyle", "web", "native-notifications", "ship"],
  slow: ["wall", "ship", "messages", "silk", "branches"],
};

const TIER_LABELS: Record<PacingTier, string> = {
  rap: "Rap",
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
  let totalWords = 0;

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
  }

  if (wpsValues.length < 3) {
    return null;
  }

  wpsValues.sort((a, b) => a - b);

  const medianWps = percentile(wpsValues, 0.5);
  const peakWps = percentile(wpsValues, 0.9);
  const avgWordsPerLine = totalWords / wpsValues.length;

  let tier: PacingTier;
  if (
    medianWps >= PACING_THRESHOLDS.rapMedianWps ||
    peakWps >= PACING_THRESHOLDS.rapPeakWps
  ) {
    tier = "rap";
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
