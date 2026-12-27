import {
  isMinorConnectorWord,
  resolvePhraseEmojis,
  resolveWordEmoji,
} from "../../core/iconMap";
import type { LyricLine } from "../../types/vybr";
import { extractWordsSafe, hashString } from "../styleUtils";

export interface BarToken {
  /** Exact original index into `line.words` (or extracted words array). Never re-indexed. */
  origIndex: number;
  /** Original displayed word text. */
  text: string;
  /** Lowercase text with leading/trailing punctuation stripped. */
  cleanText: string;
  /** Normalized alphanumeric stem for rhyme/repeat comparison. */
  normWord: string;
  startTime: number;
  endTime: number;
  iconKey?: string;
  /** True when inside parenthetical `(yeah)` / bracketed `[woo]` ad-libs. */
  isAdLib: boolean;
  /** Groups consecutive tokens belonging to the same ad-lib phrase (0, 1, ...). */
  adLibGroup: number | null;
}

export interface ParsedAdLibGroup {
  groupId: number;
  text: string;
  startTime: number;
  endTime: number;
  firstOrigIndex: number;
  lastOrigIndex: number;
}

export interface ParsedBar {
  lineIndex: number;
  lineId: string;
  startTime: number;
  endTime: number;
  tokens: BarToken[];
  mainTokens: BarToken[];
  adLibTokens: BarToken[];
  adLibGroups: ParsedAdLibGroup[];
}

export interface RhymeColorSpec {
  id: number;
  bg: string;
  border: string;
  text: string;
}

/** Restrained 5-color translucent rhyme marker palette for Flow Sheet. */
export const RHYME_PALETTE: ReadonlyArray<RhymeColorSpec> = [
  {
    id: 0,
    bg: "rgba(251, 191, 36, 0.22)",
    border: "rgba(251, 191, 36, 0.55)",
    text: "#fde68a",
  },
  {
    id: 1,
    bg: "rgba(56, 189, 248, 0.22)",
    border: "rgba(56, 189, 248, 0.55)",
    text: "#bae6fd",
  },
  {
    id: 2,
    bg: "rgba(251, 113, 133, 0.22)",
    border: "rgba(251, 113, 133, 0.55)",
    text: "#fecdd3",
  },
  {
    id: 3,
    bg: "rgba(52, 211, 153, 0.22)",
    border: "rgba(52, 211, 153, 0.55)",
    text: "#a7f3d0",
  },
  {
    id: 4,
    bg: "rgba(167, 139, 250, 0.22)",
    border: "rgba(167, 139, 250, 0.55)",
    text: "#ddd6fe",
  },
];

/** Explicit filler stop-word set excluded from rhyme highlights. */
export const RHYME_STOP_WORDS = new Set<string>([
  "a",
  "an",
  "the",
  "and",
  "or",
  "to",
  "of",
  "in",
  "on",
  "is",
  "it",
  "be",
  "my",
  "ka",
  "ke",
  "ki",
  "ko",
  "se",
  "hai",
  "ho",
  "na",
  "bhi",
  "toh",
  "jo",
  "ye",
  "ya",
  "hi",
  "me",
  "we",
  "he",
  "do",
  "so",
  "no",
  "go",
  "im",
  "uh",
  "oh",
  "ah",
  "hm",
]);

/** Deterministic hash helper seeded by lineIndex + lineText. */
export function hashBar(lineIndex: number, text: string): number {
  return hashString(`${lineIndex}:${text}`);
}

/** Strips leading/trailing punctuation while preserving internal apostrophes/hyphens. */
export function stripOuterPunctuation(word: string): string {
  return word
    .trim()
    .replace(/^[^a-zA-Z0-9\u0900-\u097F]+/, "")
    .replace(/[^a-zA-Z0-9\u0900-\u097F]+$/, "");
}

function normalizeForRhyme(word: string): string {
  return stripOuterPunctuation(word)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Reuses Vybr's existing contextual emoji mapper (`src/core/iconMap.ts`),
 * stripping outer punctuation so `stop!`, `fire...`, `dil,` match reliably.
 */
export function getContextualEmoji(
  word: string,
  explicitIconKey?: string,
): string | null {
  const cleaned = stripOuterPunctuation(word);
  if (!cleaned) return null;
  if (!explicitIconKey && isMinorConnectorWord(cleaned)) return null;
  return resolveWordEmoji(cleaned, explicitIconKey);
}

/**
 * Phrase-aware contextual emoji lookup reusing `resolvePhraseEmojis` from
 * `src/core/iconMap.ts`, returning an array aligned 1:1 with the input tokens.
 */
export function resolveTokenEmojis(
  items: ReadonlyArray<{ text: string; lineIdx: number; iconKey?: string }>,
): Array<string | null> {
  if (items.length === 0) return [];
  return resolvePhraseEmojis(
    items.map((item) => ({
      text: stripOuterPunctuation(item.text),
      lineIdx: item.lineIdx,
      explicitIconKey: item.iconKey,
    })),
  );
}

/**
 * Parses a LyricLine into tokens while strictly preserving `origIndex`
 * from `line.words` so ad-libs never shift highlight indices for later words.
 * Detects inline and trailing parenthetical/bracketed ad-libs: `(yeah)`, `(skrrt)`, `[woo]`, `(let's go)`.
 */
export function parseBarTokens(line: LyricLine, lineIndex: number): ParsedBar {
  const rawWords = extractWordsSafe(line);
  const tokens: BarToken[] = [];
  const mainTokens: BarToken[] = [];
  const adLibTokens: BarToken[] = [];
  const adLibGroupMap = new Map<number, BarToken[]>();

  let parenDepth = 0;
  let bracketDepth = 0;
  let activeGroupId: number | null = null;
  let nextGroupId = 0;

  for (let i = 0; i < rawWords.length; i += 1) {
    const w = rawWords[i];
    const raw = w.text ?? "";
    const opensParen = (raw.match(/\(/g) ?? []).length;
    const closesParen = (raw.match(/\)/g) ?? []).length;
    const opensBracket = (raw.match(/\[/g) ?? []).length;
    const closesBracket = (raw.match(/\]/g) ?? []).length;

    const startsAdLib =
      parenDepth === 0 &&
      bracketDepth === 0 &&
      (raw.trimStart().startsWith("(") || raw.trimStart().startsWith("["));
    const inAdLib = parenDepth > 0 || bracketDepth > 0 || startsAdLib;

    if (inAdLib && activeGroupId === null) {
      activeGroupId = nextGroupId;
      nextGroupId += 1;
    }

    const token: BarToken = {
      origIndex: i,
      text: raw,
      cleanText: stripOuterPunctuation(raw),
      normWord: normalizeForRhyme(raw),
      startTime: w.startTime,
      endTime: w.endTime,
      iconKey: w.iconKey,
      isAdLib: inAdLib,
      adLibGroup: inAdLib ? activeGroupId : null,
    };

    tokens.push(token);
    if (inAdLib) {
      adLibTokens.push(token);
      if (activeGroupId !== null) {
        const list = adLibGroupMap.get(activeGroupId);
        if (list) list.push(token);
        else adLibGroupMap.set(activeGroupId, [token]);
      }
    } else {
      mainTokens.push(token);
    }

    parenDepth = Math.max(0, parenDepth + opensParen - closesParen);
    bracketDepth = Math.max(0, bracketDepth + opensBracket - closesBracket);
    if (parenDepth === 0 && bracketDepth === 0) {
      activeGroupId = null;
    }
  }

  const adLibGroups: ParsedAdLibGroup[] = [];
  adLibGroupMap.forEach((groupTokens, groupId) => {
    if (groupTokens.length === 0) return;
    const joined = groupTokens.map((t) => t.text).join(" ").trim();
    const first = groupTokens[0];
    const last = groupTokens[groupTokens.length - 1];
    adLibGroups.push({
      groupId,
      text: joined,
      startTime: first.startTime,
      endTime: last.endTime,
      firstOrigIndex: first.origIndex,
      lastOrigIndex: last.origIndex,
    });
  });

  return {
    lineIndex,
    lineId: line.id,
    startTime: line.startTime,
    endTime: line.endTime,
    tokens,
    mainTokens,
    adLibTokens,
    adLibGroups,
  };
}

const VOWEL_RE = /[aeiou]/;

/**
 * Phonetic rhyme key supporting both English and Hinglish/Desi rap endings.
 * Collapses common Hinglish digraphs (`aa->a`, `ee->i`, `oo->u`, `ph->f`, `kh->k`, `sh->s`, `z->j`, `v->w`),
 * ignores filler stop-words and tiny words (`length <= 2`), and extracts the tail vowel+consonant cluster.
 */
export function getRhymeKey(word: string): string {
  let s = normalizeForRhyme(word);
  if (s.length <= 2 || RHYME_STOP_WORDS.has(s)) {
    return "";
  }

  // Hinglish / phonetic normalization
  s = s
    .replace(/aa+/g, "a")
    .replace(/ee+/g, "i")
    .replace(/oo+/g, "u")
    .replace(/ph/g, "f")
    .replace(/kh/g, "k")
    .replace(/sh/g, "s")
    .replace(/z/g, "j")
    .replace(/v/g, "w");

  // Re-check after collapsing (e.g. "haa" -> "ha", "kaa" -> "ka")
  if (s.length <= 2 || RHYME_STOP_WORDS.has(s)) {
    return "";
  }

  // Treat non-initial 'y' as vowel for rhymes like "rhyme/time", "fly/sky", "city/pretty"
  const vowelMask = new Array<boolean>(s.length);
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    vowelMask[i] = VOWEL_RE.test(ch) || (ch === "y" && i > 0);
  }

  // Collect vowel cluster start indices
  const clusters: number[] = [];
  for (let i = 0; i < s.length; i += 1) {
    if (vowelMask[i] && (i === 0 || !vowelMask[i - 1])) {
      clusters.push(i);
    }
  }

  if (clusters.length === 0) {
    return s.length >= 2 ? s.slice(-2) : "";
  }

  let start = clusters[clusters.length - 1];

  // English silent trailing 'e' (time/rhyme, game/fame, fire/wire, fade/made)
  if (
    s.endsWith("e") &&
    clusters.length >= 2 &&
    start === s.length - 1 &&
    !vowelMask[s.length - 2]
  ) {
    start = clusters[clusters.length - 2];
  } else if (s.length - start < 2 && clusters.length >= 2) {
    // Pull back for endings like "kahani/purani" -> "ani", "dil/mil" -> "il"
    start = clusters[clusters.length - 2];
  }

  let key = s.slice(start);

  // If still 1 char (e.g. 2-letter ending vowel), fallback to last 2 chars
  if (key.length < 2) {
    key = s.slice(-2);
  }

  return key.length >= 2 ? key : "";
}

export interface RhymeFamilyResult {
  /** Maps `"${lineIndex}:${origIndex}"` -> family id `0..4`. */
  tokenFamilyMap: Map<string, number>;
}

/**
 * Computes deterministic rhyme families across a visible window of parsed bars.
 * Requires `rhymeKey.length >= 2` AND `distinctWordsInFamily >= 2` so repeated
 * identical words (e.g. "yeah... yeah...") never receive fake rhyme pills.
 */
export function computeWindowRhymeFamilies(
  bars: ReadonlyArray<ParsedBar>,
): RhymeFamilyResult {
  const keyOccurrences = new Map<
    string,
    { distinctWords: Set<string>; tokenKeys: string[] }
  >();

  for (let b = 0; b < bars.length; b += 1) {
    const bar = bars[b];
    for (let t = 0; t < bar.mainTokens.length; t += 1) {
      const tok = bar.mainTokens[t];
      const rhymeKey = getRhymeKey(tok.text);
      if (rhymeKey.length < 2) continue;

      const tokenKey = `${bar.lineIndex}:${tok.origIndex}`;
      const existing = keyOccurrences.get(rhymeKey);
      if (existing) {
        existing.distinctWords.add(tok.normWord);
        existing.tokenKeys.push(tokenKey);
      } else {
        keyOccurrences.set(rhymeKey, {
          distinctWords: new Set([tok.normWord]),
          tokenKeys: [tokenKey],
        });
      }
    }
  }

  const tokenFamilyMap = new Map<string, number>();
  let nextFamilyId = 0;

  // Deterministic iteration in order of first appearance in the visible window
  keyOccurrences.forEach((group) => {
    if (nextFamilyId >= RHYME_PALETTE.length) return;
    if (group.distinctWords.size < 2 || group.tokenKeys.length < 2) return;

    const familyId = nextFamilyId;
    nextFamilyId += 1;
    for (let i = 0; i < group.tokenKeys.length; i += 1) {
      tokenFamilyMap.set(group.tokenKeys[i], familyId);
    }
  });

  return { tokenFamilyMap };
}

/**
 * Flags high-impact punchline words for the Punchline kinetic slam style:
 * - Final main word of a bar (end-rhyme punch)
 * - Any ALL-CAPS word (length >= 2)
 * - Any word ending with `!` or `?`
 * - Any word repeated consecutively back-to-back
 */
export function computeImpactWordSet(bar: ParsedBar): Set<number> {
  const impact = new Set<number>();
  const main = bar.mainTokens;
  if (main.length === 0) return impact;

  // Final main word of bar
  impact.add(main[main.length - 1].origIndex);

  for (let i = 0; i < main.length; i += 1) {
    const tok = main[i];
    const trimmed = tok.text.trim();
    const lettersOnly = trimmed.replace(/[^a-zA-Z]/g, "");

    // ALL-CAPS word (length >= 2)
    if (
      lettersOnly.length >= 2 &&
      lettersOnly === lettersOnly.toUpperCase() &&
      lettersOnly !== lettersOnly.toLowerCase()
    ) {
      impact.add(tok.origIndex);
      continue;
    }

    // Exclamation / question punch
    if (trimmed.endsWith("!") || trimmed.endsWith("?")) {
      impact.add(tok.origIndex);
      continue;
    }

    // Consecutive back-to-back repeat
    if (
      i > 0 &&
      tok.normWord.length >= 2 &&
      tok.normWord === main[i - 1].normWord
    ) {
      impact.add(tok.origIndex);
    }
  }

  return impact;
}

/** Returns true when a lyric line has distinct per-word timestamps. */
export function hasRealWordTimings(line: LyricLine): boolean {
  if (line.words.length < 2) return false;
  const first = line.words[0].startTime;
  for (let i = 1; i < line.words.length; i += 1) {
    if (Math.abs(line.words[i].startTime - first) > 0.02) {
      return true;
    }
  }
  return false;
}
