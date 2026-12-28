import type { LyricLine } from "../types/vybr";

const PURE_VOCALIZATIONS = new Set<string>([
  "oh",
  "ooh",
  "oooh",
  "ah",
  "aah",
  "eh",
  "uh",
  "uhh",
  "um",
  "hm",
  "hmm",
  "mm",
  "mmm",
  "yeah",
  "yea",
  "yah",
  "yup",
  "yo",
  "ay",
  "ayy",
  "aye",
  "hey",
  "la",
  "na",
  "da",
  "ba",
  "pa",
  "sha",
  "woah",
  "whoa",
  "skrrt",
  "brr",
  "haan",
  "ha",
  "ho",
  "he",
  "re",
]);

interface NormalizedEntry {
  lineIdx: number;
  startTime: number;
  norm: string;
  tokens: string[];
  tokenSet: Set<string>;
}

/**
 * Normalizes a lyric line for chorus/hook comparison:
 * lowercase, strip parenthetical/bracketed ad-libs, strip punctuation,
 * collapse whitespace.
 */
function normalizeLineText(raw: string): string {
  return (raw || "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/[^a-z0-9\u0900-\u097f\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isPureVocalization(tokens: readonly string[]): boolean {
  if (tokens.length === 0) return true;
  for (let i = 0; i < tokens.length; i += 1) {
    if (!PURE_VOCALIZATIONS.has(tokens[i])) {
      return false;
    }
  }
  return true;
}

function tokenJaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
  smaller.forEach((tok) => {
    if (larger.has(tok)) intersection += 1;
  });
  const union = a.size + b.size - intersection;
  return union > 0 ? intersection / union : 0;
}

function groupQualifies(
  members: readonly NormalizedEntry[],
  allCount: number,
): boolean {
  if (members.length < 2) return false;
  if (members.length >= 3) return true;

  // 2 occurrences qualify only if separated across distinct song sections
  const first = members[0];
  const last = members[members.length - 1];
  const lineGap = Math.abs(last.lineIdx - first.lineIdx);
  const timeGap = Math.abs(last.startTime - first.startTime);
  if (allCount >= 4 && lineGap >= 4) return true;
  if (timeGap >= 15) return true;
  return false;
}

/**
 * Pure, deterministic chorus/hook detector intended to run ONCE per loaded track.
 * - Normalizes lines (strips punctuation, ad-libs, pure vocalizations, `< 8` chars)
 * - Groups exact matches or fuzzy token Jaccard >= 0.78 (for >= 3 tokens)
 * - Requires separated recurrences (>= 4 lines or >= 15s apart) or >= 3 total hits
 * - Bridges isolated 1-line gaps (< 6s) between two chorus lines
 * - Safety cap: if > 65% of vocal lines flag as chorus, keeps only the top cluster
 *   (or returns empty if even that exceeds 65% on extreme chant/EDM loops)
 */
export function detectChorusLines(lines: ReadonlyArray<LyricLine>): Set<number> {
  const result = new Set<number>();
  if (!Array.isArray(lines) || lines.length < 4) {
    return result;
  }

  const entries: NormalizedEntry[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line || !line.text) continue;
    const norm = normalizeLineText(line.text);
    if (norm.length < 8) continue;
    const tokens = norm.split(" ").filter(Boolean);
    if (isPureVocalization(tokens)) continue;

    entries.push({
      lineIdx: i,
      startTime: Number.isFinite(line.startTime) ? line.startTime : i * 3,
      norm,
      tokens,
      tokenSet: new Set(tokens),
    });
  }

  if (entries.length < 2) {
    return result;
  }

  // Group entries by exact normalized text or token Jaccard >= 0.78 (>= 3 tokens)
  const groups: NormalizedEntry[][] = [];
  const exactIndex = new Map<string, number>();

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    const exactGroupId = exactIndex.get(entry.norm);
    if (exactGroupId !== undefined) {
      groups[exactGroupId].push(entry);
      continue;
    }

    let matchedGroup = -1;
    if (entry.tokens.length >= 3) {
      for (let g = 0; g < groups.length; g += 1) {
        const rep = groups[g][0];
        if (rep.tokens.length < 3) continue;
        // Fast length-ratio prune before computing Jaccard
        const minLen = Math.min(rep.tokenSet.size, entry.tokenSet.size);
        const maxLen = Math.max(rep.tokenSet.size, entry.tokenSet.size);
        if (maxLen > 0 && minLen / maxLen < 0.78) continue;
        if (tokenJaccard(rep.tokenSet, entry.tokenSet) >= 0.78) {
          matchedGroup = g;
          break;
        }
      }
    }

    if (matchedGroup >= 0) {
      groups[matchedGroup].push(entry);
      exactIndex.set(entry.norm, matchedGroup);
    } else {
      const id = groups.length;
      groups.push([entry]);
      exactIndex.set(entry.norm, id);
    }
  }

  // Filter to qualifying hook/chorus groups
  const qualifyingGroups = groups.filter((g) => groupQualifies(g, lines.length));
  if (qualifyingGroups.length === 0) {
    return result;
  }

  for (const g of qualifyingGroups) {
    for (const member of g) {
      result.add(member.lineIdx);
    }
  }

  // Bridge isolated 1-line gaps between two chorus lines within < 6s
  const bridged = new Set<number>(result);
  for (let i = 1; i < lines.length - 1; i += 1) {
    if (bridged.has(i)) continue;
    if (result.has(i - 1) && result.has(i + 1)) {
      const prevLine = lines[i - 1];
      const nextLine = lines[i + 1];
      const prevEnd = Number.isFinite(prevLine.endTime)
        ? prevLine.endTime
        : prevLine.startTime;
      const gap = nextLine.startTime - prevEnd;
      if (gap < 6) {
        bridged.add(i);
      }
    }
  }

  // Safety cap: prevent hyper-repetitive chant/EDM tracks from sticking permanently ON
  const totalVocalLines = entries.length;
  if (bridged.size / totalVocalLines > 0.65) {
    // Tighten to the single largest qualifying cluster only
    let bestGroup = qualifyingGroups[0];
    for (let g = 1; g < qualifyingGroups.length; g += 1) {
      if (qualifyingGroups[g].length > bestGroup.length) {
        bestGroup = qualifyingGroups[g];
      }
    }
    const tightened = new Set<number>();
    for (const member of bestGroup) {
      tightened.add(member.lineIdx);
    }
    if (tightened.size / totalVocalLines > 0.65) {
      return new Set<number>();
    }
    return tightened;
  }

  return bridged;
}
