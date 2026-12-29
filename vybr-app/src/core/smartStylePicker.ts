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
  "rap-lyrical": ["flow-sheet", "bar-grid", "punchline", "flow-rail", "pixel-poster", "vinyl-desk"],
  fast: [
    "native-map",
    "native-money",
    "cutout",
    "constellations",
    "kinetic-stack",
    "fisheye",
    "pixel-poster",
  ],
  mid: ["codestyle", "web", "flow-sheet", "ship", "pixel-poster", "vinyl-desk"],
  slow: ["wall", "ship", "messages", "silk", "branches", "flow-sheet", "vinyl-desk"],
};

const TIER_LABELS: Record<PacingTier, string> = {
  "rap-fast": "Fast Rap",
  "rap-lyrical": "Rap",
  fast: "Fast",
  mid: "Mid",
  slow: "Slow",
};

/**
 * Curated Smart-mode display priority weights (does NOT affect uniform Random mode):
 * - Spotlight Hero (4.0x): punchline
 * - Hero / Showcase (~3.0x): wall, native-map, constellations, pixel-poster (3.6x in Fast, 3.0x in Mid, 2.2x in Rap)
 * - Strong Secondary (~2.0x): flow-rail, cutout, web, native-money, codestyle, silk
 * - Balanced / Rotation (~1.0x): all remaining registered styles
 */
export const SMART_STYLE_WEIGHTS: Readonly<Record<StyleId, number>> = {
  // Spotlight Hero (4.0x)
  punchline: 4.0,

  // Hero / Showcase (3.0x)
  wall: 3.0,
  "native-map": 3.0,
  constellations: 3.0,
  "pixel-poster": 3.0,
  "vinyl-desk": 3.4,

  // Strong Secondary (2.0x)
  "flow-rail": 2.0,
  cutout: 2.0,
  web: 2.0,
  "native-money": 2.0,
  codestyle: 2.0,
  silk: 2.0,

  // Balanced / Rotation (1.0x baseline)
  "flow-sheet": 1.0,
  "bar-grid": 1.0,
  "kinetic-stack": 1.0,
  "slot-machine": 1.0,
  fisheye: 1.0,
  ship: 1.0,
  messages: 1.0,
  branches: 1.0,
};

// Per-tier priority tuning so Pixel Poster peaks on Fast/Mid without overshadowing Punchline in Rap,
// and Vinyl Desk shines on Slow/Mid with a subtle cameo on lyrical Rap.
const TIER_WEIGHT_OVERRIDES: Partial<
  Record<PacingTier, Partial<Record<StyleId, number>>>
> = {
  fast: { "pixel-poster": 3.6 },
  mid: { "pixel-poster": 3.0, "vinyl-desk": 2.8 },
  "rap-lyrical": { "pixel-poster": 2.2, "vinyl-desk": 1.6 },
  slow: { "vinyl-desk": 3.4 },
};

const RECENT_HISTORY_MAX = 3;
// Downweight multipliers for styles seen 2 or 3 tracks ago when a pool is too small
// to fully exclude the entire recent history (1 track ago is always hard-excluded).
const RECENT_COOLDOWN_FACTORS: readonly number[] = [0, 0.2, 0.45];

const recentSmartHistory: StyleId[] = [];
let lastHistoryTrackKey: string | null = null;

function getBaseWeight(styleId: StyleId, tier: PacingTier): number {
  return TIER_WEIGHT_OVERRIDES[tier]?.[styleId] ?? SMART_STYLE_WEIGHTS[styleId] ?? 1.0;
}

function recordRecentSmartPick(trackKey: string, styleId: StyleId): void {
  if (lastHistoryTrackKey === trackKey && recentSmartHistory.length > 0) {
    recentSmartHistory[recentSmartHistory.length - 1] = styleId;
    return;
  }
  lastHistoryTrackKey = trackKey;
  recentSmartHistory.push(styleId);
  if (recentSmartHistory.length > RECENT_HISTORY_MAX) {
    recentSmartHistory.splice(0, recentSmartHistory.length - RECENT_HISTORY_MAX);
  }
}

function computeEffectiveWeight(
  styleId: StyleId,
  tier: PacingTier,
  cooldownEligible: boolean,
): number {
  const base = getBaseWeight(styleId, tier);
  if (!cooldownEligible || recentSmartHistory.length === 0) {
    return base;
  }
  // Search from most recent backward: index distance 0 = 1 pick ago, 1 = 2 picks ago, 2 = 3 picks ago
  for (let age = 0; age < recentSmartHistory.length; age += 1) {
    const idx = recentSmartHistory.length - 1 - age;
    if (recentSmartHistory[idx] === styleId) {
      const factor = RECENT_COOLDOWN_FACTORS[age] ?? 1.0;
      return base * factor;
    }
  }
  return base;
}

function pickWeightedStyle(
  pool: readonly StyleId[],
  tier: PacingTier,
  seed: number,
  useCooldownWeights: boolean,
): StyleId {
  if (pool.length === 1) return pool[0];

  const weights = pool.map((id) =>
    computeEffectiveWeight(id, tier, useCooldownWeights),
  );
  let totalWeight = weights.reduce((sum, w) => sum + w, 0);

  // Fallback to base weights if cooldown zeroed out every candidate
  const effectiveWeights =
    totalWeight > 0 ? weights : pool.map((id) => getBaseWeight(id, tier));
  if (totalWeight <= 0) {
    totalWeight = effectiveWeights.reduce((sum, w) => sum + w, 0);
  }

  const roll = ((seed >>> 0) % 10000) / 10000 * totalWeight;
  let cursor = 0;
  for (let i = 0; i < pool.length; i += 1) {
    cursor += effectiveWeights[i];
    if (roll < cursor) {
      return pool[i];
    }
  }
  return pool[pool.length - 1];
}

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
 * Deterministically pick the best lyric style for a track based on vocal pacing
 * using curated weighted selection and recent-history anti-repeat cooldown.
 * - Filters tier pool against registered STYLE_OPTIONS IDs.
 * - Always excludes previousStyle when the pool has >= 2 options.
 * - Excludes the last 2–3 recent Smart picks when enough pool options remain,
 *   or strongly downweights them on smaller pools (e.g., rap-fast / mid).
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

  // Always exclude the immediately preceding style when pool has >= 2 options
  const nonRepeatPool =
    registeredPool.length >= 2
      ? registeredPool.filter((id) => id !== params.previousStyle)
      : registeredPool;

  // Exclude recent 2–3 picks completely if at least 2 fresh styles remain;
  // otherwise keep the nonRepeatPool and apply strong cooldown downweighting.
  const recentSet = new Set<StyleId>(recentSmartHistory);
  const freshPool = nonRepeatPool.filter((id) => !recentSet.has(id));
  const useStrictFreshPool = freshPool.length >= 2;
  const candidatePool = useStrictFreshPool ? freshPool : nonRepeatPool;

  const pinnedSet = new Set<StyleId>(params.pinnedStyles ?? []);
  const pinnedOverlap = candidatePool.filter((id) => pinnedSet.has(id));

  const trackKey = params.videoId || params.trackTitle || "vybr-track";
  const pinSeed = hashSeed(trackKey);
  const weightSeed = hashSeed(`${trackKey}::smart-w`);

  // Slight preference (~65%) for pinned styles inside the matched pacing tier
  const usePinned = pinnedOverlap.length > 0 && pinSeed % 100 < 65;
  const finalPool = usePinned ? pinnedOverlap : candidatePool;

  const chosenId = pickWeightedStyle(
    finalPool,
    metrics.tier,
    weightSeed,
    !useStrictFreshPool,
  );
  recordRecentSmartPick(trackKey, chosenId);
  const chosenLabel = VALID_STYLE_MAP.get(chosenId) ?? chosenId;

  return {
    styleId: chosenId,
    styleLabel: chosenLabel,
    metrics,
  };
}
