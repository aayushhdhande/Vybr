import { fetchLyricsApi } from "./transport";
import type { LyricLine, LyricWord, LyricsData } from "../types/vybr";
import {
  containsDevanagari,
  transliterateLineToHinglish,
  transliterateWordToHinglish,
} from "./hinglish";
import { getTrackCandidateId, setTrackCandidateId } from "./settingsStore";

const LYRICSPLUS_MIRRORS = [
  "https://lyricsplus.binimum.org",
  "https://lyricsplus.prjktla.workers.dev",
  "https://lyricsplus-seven.vercel.app",
  "https://lyrics-plus-backend.vercel.app",
] as const;

const MISS_CACHE_TTL_MS = 15_000;
const TRANSIENT_MISS_TTL_MS = 2_000;
const YT_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const LYRICS_CACHE_VERSION = "v2";

let preferredMirrorIndex = 0;

export interface LyricsMatchInfo {
  providerLabel: string;
  matchedTitle?: string;
  matchedArtist?: string;
  matchedDuration?: number;
  durationMismatchSec: number;
  isWordSynced: boolean;
}

interface LrcLibRecord {
  id?: number;
  trackName?: string;
  name?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  hasSyncedLyrics?: boolean;
  hasWordSync?: boolean;
  syncedLyrics?: string | null;
  lyricsfile?: string | null;
  plainLyrics?: string | null;
}

interface LyricsPlusSyllable {
  time: number;
  duration?: number;
  text: string;
  isBackground?: boolean;
}

interface LyricsPlusLine {
  time: number;
  duration?: number;
  text?: string;
  syllabus?: LyricsPlusSyllable[];
  element?: {
    isBackground?: boolean;
  };
}

interface LyricsPlusResponse {
  type?: "Word" | "Syllable" | "Line" | string;
  metadata?: {
    source?: string;
    title?: string;
    artist?: string;
    album?: string;
    totalDuration?: string | number;
  };
  lyrics?: LyricsPlusLine[];
}

interface ParsedEvent {
  startTime: number;
  rawText: string;
  isEmptyMarker: boolean;
  parsedWords: LyricWord[] | null;
}

interface UnifiedCandidate {
  candidateId: string;
  providerLabel: string;
  tier: "lyricsplus-word" | "lrclib-word" | "line";
  matchedTitle?: string;
  matchedArtist?: string;
  candidateDuration: number;
  hasDevanagari: boolean;
  isMetadataVerified: boolean;
  versionPenalty: number;
  lyrics: LyricsData | null;
  lrclibRecord?: LrcLibRecord;
  fingerprint: string;
}

interface CandidateEntry {
  candidates: UnifiedCandidate[];
  currentIndex: number;
  durationMismatchSec: number;
  durationDeltaSec: number | null;
  query: NormalizedTrackQuery;
}

interface CacheEntry {
  data: LyricsData;
  expiresAt: number | null; // null = session permanent (verified hit / instrumental)
  cacheVersion: string;
}

interface NormalizedTrackQuery {
  cleanedTitle: string;
  baseTitle: string;
  primaryArtist: string;
  allArtists: string[];
  album?: string;
  versionFlags: Set<string>;
}

const sessionCache = new Map<string, CacheEntry>();
const candidateStore = new Map<string, CandidateEntry>();

const LINE_TAG_RE = /\[(\d+):(\d{2})(?:\.(\d+))?\]/g;
const WORD_TAG_RE = /<(\d+):(\d{2})(?:\.(\d+))?>/g;
const OFFSET_TAG_RE = /^\[offset:\s*(-?\d+)\s*\]$/i;
const META_TAG_RE = /^\[(ar|ti|al|by|length|re|ve):.*\]$/i;
const CREDIT_LINE_RE =
  /^(lyrics\s*by|synced\s*by|music\s*by|composer|singer|artist|by\s*:|www\.|https?:|♪+$)/i;

const HARD_REJECT_VERSION_FLAGS = [
  "karaoke",
  "instrumental",
  "slowed",
  "sped up",
  "speed up",
  "reverb",
  "mash-up",
  "nightcore",
  "8d",
  "8d audio",
  "pitched",
  "lofi flip",
] as const;

const SOFT_VERSION_FLAGS = [
  "live",
  "acoustic",
  "remix",
  "cover",
  "mashup",
  "unplugged",
  "lofi",
] as const;

function parseTimestamp(minStr: string, secStr: string, fracStr?: string): number {
  const minutes = Number(minStr);
  const seconds = Number(secStr);
  const frac = fracStr ? parseFloat(`0.${fracStr}`) : 0;
  return minutes * 60 + seconds + frac;
}

function hasEnhancedWordTags(text: string): boolean {
  WORD_TAG_RE.lastIndex = 0;
  return WORD_TAG_RE.test(text);
}

function stripDiacriticsAndSymbols(text: string): string {
  return text
    .replace(/[®™©]/g, "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeBasic(text: string): string {
  return stripDiacriticsAndSymbols(text)
    .toLowerCase()
    .replace(/\$/g, "s")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function bigramDice(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;

  const counts = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i += 1) {
    const bg = a.slice(i, i + 2);
    counts.set(bg, (counts.get(bg) ?? 0) + 1);
  }

  let intersection = 0;
  for (let i = 0; i < b.length - 1; i += 1) {
    const bg = b.slice(i, i + 2);
    const c = counts.get(bg) ?? 0;
    if (c > 0) {
      intersection += 1;
      counts.set(bg, c - 1);
    }
  }

  return (2 * intersection) / (a.length - 1 + (b.length - 1));
}

function collapseHinglishVowels(word: string): string {
  return word.replace(/aa/g, "a").replace(/ee/g, "i").replace(/oo/g, "u");
}

function normalizeHinglishPhonetic(text: string): string {
  const norm = normalizeBasic(text);
  if (!norm) return "";
  return norm
    .split(" ")
    .filter(Boolean)
    .map((word) => {
      let w = word
        .replace(/aa/g, "a")
        .replace(/ee/g, "i")
        .replace(/oo/g, "u")
        .replace(/ph/g, "f")
        .replace(/kh/g, "k")
        .replace(/gh/g, "g")
        .replace(/bh/g, "b")
        .replace(/dh/g, "d")
        .replace(/th/g, "t")
        .replace(/sh/g, "s")
        .replace(/q/g, "k")
        .replace(/z/g, "j")
        .replace(/v/g, "w");
      if (w.length >= 4 && w.endsWith("h")) {
        w = w.slice(0, -1);
      }
      return w;
    })
    .join(" ");
}

function detectVersionFlags(text: string): Set<string> {
  const norm = normalizeBasic(text);
  const flags = new Set<string>();
  const padded = ` ${norm} `;

  for (const flag of [...HARD_REJECT_VERSION_FLAGS, ...SOFT_VERSION_FLAGS]) {
    if (padded.includes(` ${flag} `)) {
      flags.add(flag);
    }
  }
  return flags;
}

function evaluateVersionGate(
  reqFlags: Set<string>,
  candTitle: string,
): { reject: boolean; scoreAdjust: number } {
  const candFlags = detectVersionFlags(candTitle);

  if (reqFlags.size === 0) {
    for (const hard of HARD_REJECT_VERSION_FLAGS) {
      if (candFlags.has(hard)) {
        return { reject: true, scoreAdjust: -200 };
      }
    }
    for (const soft of SOFT_VERSION_FLAGS) {
      if (candFlags.has(soft)) {
        return { reject: false, scoreAdjust: -75 };
      }
    }
    return { reject: false, scoreAdjust: 0 };
  }

  let matched = 0;
  for (const flag of reqFlags) {
    if (candFlags.has(flag)) matched += 1;
  }
  if (matched > 0) {
    return { reject: false, scoreAdjust: 35 };
  }
  return { reject: false, scoreAdjust: -55 };
}

export function cleanTrackTitle(rawTitle: string): string {
  const normalized = stripDiacriticsAndSymbols(rawTitle);
  if (!normalized) return "";

  const cleaned = normalized
    .replace(/\s*\|.*$/, "")
    .replace(
      /\s*[\[(]\s*(?:official\s*(?:music\s*)?(?:video|audio|lyric(?:al|s)?|visualizer|mv)|lyric(?:al|s)?(?:\s*video)?|audio|video|full\s*(?:song|video|audio)|4k|hd|8k|visualizer|music\s*video)\s*[\])]/gi,
      "",
    )
    .replace(/\s+/g, " ")
    .trim();

  return cleaned || normalized;
}

function stripKnownQualifiers(cleanedTitle: string): string {
  const stripped = stripDiacriticsAndSymbols(cleanedTitle)
    .replace(/\s*\|\s*full\s*song\b.*$/i, "")
    .replace(
      /\s*[\[(]\s*(?:from\s+["'][^"']*["']|from\b[^\]\)]*|feat\.?\s+[^\]\)]+|ft\.?\s+[^\]\)]+|featuring\s+[^\]\)]+|with\s+[^\]\)]+|original\s+motion\s+picture[^\]\)]*|soundtrack[^\]\)]*|deluxe[^\]\)]*|remaster(?:ed)?[^\]\)]*|radio\s+edit|single\s+version|explicit|clean|full\s+audio|full\s+video\s+song|lyrical\s+video|audio\s+song|video\s+song|reprise|bonus\s+track|jukebox)\s*[\])]/gi,
      "",
    )
    .replace(
      /\s*-\s*(?:from\b.*|single|radio\s+edit|remaster(?:ed)?\b.*|original\s+motion\s+picture\s+soundtrack\b.*|original\s+motion\s+picture\b.*|deluxe\b.*|reprise\b.*|bonus\s+track\b.*|jukebox\b.*)$/i,
      "",
    )
    .replace(/\s+(?:ft\.?|feat\.?|featuring)\s+.+$/i, "")
    .replace(/\s+/g, " ")
    .trim();

  return stripped || cleanedTitle;
}

export function cleanTrackArtist(rawArtist: string): string {
  const normalized = stripDiacriticsAndSymbols(rawArtist);
  if (!normalized) return "";

  const cleaned = normalized
    .replace(/\s*-\s*topic\b/gi, "")
    .replace(/\s*\bvevo\b/gi, "")
    .replace(/\s*\bofficial\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  return cleaned || normalized;
}

const PROTECTED_ARTIST_PATTERNS = [
  /^florence\s+and\s+the\s+machine$/i,
  /^simon\s*&\s*garfunkel$/i,
  /^above\s*&\s*beyond$/i,
  /^of\s+monsters\s+and\s+men$/i,
  /^lil\s+nas\s+x$/i,
  /^hall\s*&\s*oates$/i,
  /^mumford\s*&\s*sons$/i,
  /^tame\s+impala$/i,
  /^sachin\s*-\s*jigar$/i,
  /^vishal\s*-\s*shekhar$/i,
  /^salim\s*-\s*sulaiman$/i,
  /^shankar\s*-\s*ehsaan\s*-\s*loy$/i,
  /^sajid\s*-\s*wajid$/i,
];

function isProtectedArtistName(name: string): boolean {
  const trimmed = name.trim();
  return PROTECTED_ARTIST_PATTERNS.some((re) => re.test(trimmed));
}

function splitArtists(artist: string): string[] {
  const cleanedFull = cleanTrackArtist(artist);
  if (!cleanedFull) return [];
  if (isProtectedArtistName(cleanedFull)) {
    return [cleanedFull];
  }

  // Split primarily on unambiguous delimiters & collaboration markers.
  // Avoid splitting " & " / " x " inside protected band names or trailing single-letter names like "Lil Nas X".
  const parts = cleanedFull
    .split(/\s*(?:,|;|\/|\+|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b|\bwith\b)\s*/i)
    .flatMap((chunk) => {
      const trimmed = chunk.trim();
      if (!trimmed) return [];
      if (isProtectedArtistName(trimmed)) return [trimmed];

      // Split on " & " only if both sides are non-empty and not a short duo like "A & B"
      const ampParts = trimmed.split(/\s+&\s+/).map((s) => s.trim()).filter(Boolean);
      const expanded =
        ampParts.length > 1 && !isProtectedArtistName(trimmed) ? ampParts : [trimmed];

      return expanded.flatMap((seg) => {
        const s = seg.trim();
        if (!s || isProtectedArtistName(s)) return s ? [s] : [];
        const xParts = s.split(/\s+[xX]\s+/).map((p) => p.trim()).filter(Boolean);
        // Never split trailing single-letter tokens like "Lil Nas X"
        if (xParts.length > 1 && xParts[xParts.length - 1].length > 1) {
          return xParts;
        }
        return [s];
      });
    })
    .map((s) => cleanTrackArtist(s))
    .filter(Boolean);

  // Always preserve the unsplit full artist string as a fallback verification candidate.
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of [...parts, cleanedFull]) {
    const key = item.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

function normalizeArtistForCompare(name: string): {
  norm: string;
  compact: string;
  tokens: string[];
  acronym: string;
} {
  let cleaned = stripDiacriticsAndSymbols(name)
    .toLowerCase()
    .replace(/\$/g, "s")
    .replace(/\s*-\s*topic\b/g, "")
    .replace(/\s*\bvevo\b/g, "")
    .replace(/^the\s+/, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  const tokens = cleaned.split(" ").filter(Boolean);
  const compact = tokens.join("");
  const acronym = tokens.map((t) => t[0]).join("");
  return { norm: cleaned, compact, tokens, acronym };
}

function verifyArtistMatch(
  requestedArtists: string[],
  candidateArtist: string,
): boolean {
  const candParts = splitArtists(candidateArtist);
  const reqNorms = requestedArtists
    .map(normalizeArtistForCompare)
    .filter((n) => n.norm.length > 0);
  const candNorms = (candParts.length > 0 ? candParts : [candidateArtist])
    .map(normalizeArtistForCompare)
    .filter((n) => n.norm.length > 0);

  if (reqNorms.length === 0 || candNorms.length === 0) return false;

  for (const req of reqNorms) {
    for (const cand of candNorms) {
      // 1. Exact normalized or compact equality
      if (req.norm === cand.norm || req.compact === cand.compact) return true;

      // 2. Acronym match (e.g., "5sos" <-> "5 seconds of summer")
      if (
        (req.acronym.length >= 3 && req.acronym === cand.compact) ||
        (cand.acronym.length >= 3 && cand.acronym === req.compact)
      ) {
        return true;
      }

      // 3. Whole-word token containment
      const [shorter, longer] =
        req.tokens.length <= cand.tokens.length ? [req, cand] : [cand, req];
      const longerSet = new Set(longer.tokens);
      if (
        shorter.tokens.length >= 2 &&
        shorter.tokens.every((tok) => longerSet.has(tok))
      ) {
        return true;
      }
      if (
        shorter.tokens.length === 1 &&
        shorter.tokens[0].length >= 4 &&
        longerSet.has(shorter.tokens[0])
      ) {
        return true;
      }

      // 4. Normalized bigram Dice similarity >= 0.84 on strings length >= 5
      if (
        req.compact.length >= 5 &&
        cand.compact.length >= 5 &&
        bigramDice(req.compact, cand.compact) >= 0.84
      ) {
        return true;
      }
    }
  }

  return false;
}

function verifyTitleMatch(
  requestedBaseTitle: string,
  candidateRawTitle: string,
  artistAlreadyVerified: boolean,
  trackDuration = 0,
  candidateDuration = 0,
): boolean {
  const reqBase = normalizeBasic(stripKnownQualifiers(requestedBaseTitle));
  const candStripped = stripKnownQualifiers(candidateRawTitle);
  const candBase = normalizeBasic(candStripped);

  if (!reqBase || !candBase) return false;
  if (reqBase === candBase) return true;

  // When artist is already verified, also allow stripping trailing non-version parentheticals.
  const candVariants = [candBase];
  if (artistAlreadyVerified) {
    const trailingMatch = candStripped.match(/\s*[\[(]([^\]\)]+)[\])]\s*$/);
    if (trailingMatch && detectVersionFlags(trailingMatch[1]).size === 0) {
      const relaxed = normalizeBasic(
        candStripped.slice(0, trailingMatch.index).trim(),
      );
      if (relaxed) candVariants.push(relaxed);
    }
  }

  // Strict gate on phonetic Hinglish matching:
  // ONLY allowed when artist already passed AND duration is absent or within 4.0s.
  const allowPhonetic =
    artistAlreadyVerified &&
    (!Number.isFinite(trackDuration) ||
      trackDuration <= 0 ||
      !Number.isFinite(candidateDuration) ||
      candidateDuration <= 0 ||
      Math.abs(trackDuration - candidateDuration) <= 4.0);

  const reqWords = reqBase.split(" ").filter(Boolean);
  const reqPhonetic = allowPhonetic ? normalizeHinglishPhonetic(reqBase) : "";

  for (const cand of candVariants) {
    if (cand === reqBase) return true;

    if (reqWords.length === 1) {
      const rw = reqWords[0];
      if (
        rw.length >= 5 &&
        cand.length >= 5 &&
        !cand.includes(" ") &&
        cand[0] === rw[0] &&
        Math.abs(cand.length - rw.length) <= 1 &&
        collapseHinglishVowels(cand) === collapseHinglishVowels(rw)
      ) {
        return true;
      }
      if (
        allowPhonetic &&
        rw.length >= 3 &&
        !cand.includes(" ") &&
        reqPhonetic.length >= 2 &&
        normalizeHinglishPhonetic(cand) === reqPhonetic
      ) {
        return true;
      }
      continue;
    }

    // Multi-word title rule
    const candWords = cand.split(" ").filter(Boolean);
    const setA = new Set(reqWords);
    const setB = new Set(candWords);
    let shared = 0;
    for (const w of setA) {
      if (setB.has(w)) shared += 1;
    }
    const union = setA.size + setB.size - shared;
    const jaccard = union > 0 ? shared / union : 0;
    if (jaccard >= 0.78 || bigramDice(reqBase, cand) >= 0.85) {
      return true;
    }
    if (allowPhonetic && reqPhonetic && normalizeHinglishPhonetic(cand) === reqPhonetic) {
      return true;
    }
  }

  return false;
}

function normalizeTrackQuery(
  rawTitle: string,
  rawArtist: string,
  rawAlbum?: string,
): NormalizedTrackQuery {
  const cleanedTitle = cleanTrackTitle(rawTitle);
  const featMatches: string[] = [];
  const featRe = /[\[(]\s*(?:feat\.?|ft\.?|featuring|with)\s+([^\]\)]+)\s*[\])]/gi;
  let m: RegExpExecArray | null;
  while ((m = featRe.exec(cleanedTitle)) !== null) {
    featMatches.push(...splitArtists(m[1]));
  }
  const trailingFeat = cleanedTitle.match(/\s+(?:feat\.?|ft\.?|featuring)\s+(.+)$/i);
  if (trailingFeat) {
    featMatches.push(...splitArtists(trailingFeat[1]));
  }

  const baseTitle = stripKnownQualifiers(cleanedTitle);
  const artistList = splitArtists(cleanTrackArtist(rawArtist));
  const seen = new Set<string>();
  const allArtists: string[] = [];
  for (const a of [...artistList, ...featMatches]) {
    const key = normalizeArtistForCompare(a).compact;
    if (key && !seen.has(key)) {
      seen.add(key);
      allArtists.push(a);
    }
  }

  const cleanedAlbum = rawAlbum ? stripDiacriticsAndSymbols(rawAlbum).trim() : "";

  return {
    cleanedTitle,
    baseTitle,
    primaryArtist: allArtists[0] ?? cleanTrackArtist(rawArtist),
    allArtists,
    album: cleanedAlbum || undefined,
    versionFlags: detectVersionFlags(cleanedTitle),
  };
}

function extractLyricWordSet(lyrics: LyricsData | null): Set<string> {
  const words = new Set<string>();
  if (!lyrics) return words;

  for (const line of lyrics.lines) {
    const norm = normalizeBasic(line.text);
    for (const tok of norm.split(" ")) {
      if (tok.length >= 3) {
        words.add(tok);
        if (words.size >= 25) return words;
      }
    }
  }
  return words;
}

function crossLyricOverlapRatio(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const w of a) {
    if (b.has(w)) shared += 1;
  }
  return shared / Math.min(a.size, b.size);
}

function parseFlexibleDuration(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value > 3600 ? value / 1000 : value;
  }
  if (typeof value !== "string") return 0;
  const trimmed = value.trim();
  if (!trimmed) return 0;

  if (trimmed.includes(":")) {
    const parts = trimmed.split(":").map((p) => Number(p));
    if (parts.some((n) => !Number.isFinite(n))) return 0;
    if (parts.length === 3) {
      return Math.max(0, parts[0] * 3600 + parts[1] * 60 + parts[2]);
    }
    if (parts.length === 2) {
      return Math.max(0, parts[0] * 60 + parts[1]);
    }
    return 0;
  }

  const num = Number(trimmed);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return num > 3600 ? num / 1000 : num;
}

function computeMismatchSec(trackDuration: number, candidateDuration: number): number {
  if (
    !Number.isFinite(trackDuration) ||
    trackDuration <= 0 ||
    !Number.isFinite(candidateDuration) ||
    candidateDuration <= 0
  ) {
    return 0;
  }
  return Math.round(trackDuration - candidateDuration);
}

const NON_LATIN_SCRIPT_RE =
  /[\u0370-\u03FF\u0400-\u04FF\u0590-\u05FF\u0600-\u06FF\u0900-\u097F\u0980-\u09FF\u0A00-\u0A7F\u0A80-\u0AFF\u0B80-\u0BFF\u0C00-\u0C7F\u0C80-\u0CFF\u0D00-\u0D7F\u0E00-\u0E7F\u1100-\u11FF\u3040-\u30FF\u3130-\u318F\u4E00-\u9FFF\uAC00-\uD7AF]/;

// Distinctive romanized Hindi/Hinglish/Urdu/Punjabi tokens rarely present in English metadata.
const HINGLISH_HINT_RE =
  /\b(?:tera|teri|tere|mera|meri|mere|pyaar|pyar|ishq|dil|raat|yaad|yaadein|zindagi|mohabbat|chaand|saath|haath|baat|baatein|kya|kyun|nahi|nahin|tum|tumhe|tumhein|tumhara|tumhari|mujhe|tujhe|khwaab|khwab|khoya|khoyi|jaana|aana|baarish|barish|taare|dhadkan|jahaan|kahaan|yahaan|wahaan|saansein|aankhen|aankhein|duniya|junoon|sukoon|dhoka|bewafa|sanam|humsafar|safar|deewana|deewani|shukriya|kudi|munda|gabru|patola|bollywood|punjabi|qawwali|ghazal|bhajan|aarti|hindi|seene|dheemi|aag|aasmaan|tanha|chamke|jaage|dost|yaar|yaari|raasta|rasta|doori|dooriyan|channa|sajna|maahi|heeriye|ranjha|karda|kardi|sohne|sohniye|tenu|mainu|sadi|sadde|aashiq|aashiqui|awaaz|awaz|beawaaz|lamha|lamhe|farak|khushi|gham|waqt|subah|shaam|sapna|sapne|nazar|nazrein|nasha|nashe|fitoor|kasoor|guzaara|guzara|bhool|bhula|adhoora|adhura|zaroor|zaroori|kabhi|abhi|phir|bina|lekin|magar|sitare|sitaare|parinda|parinde|musafir|manzil|kismat|qismat|khuda|rabba|maula|duaa|fariyaad|ijazat|intezaar|intezar|barsaat|saawan|sawan|pehla|pehli|aakhri|aakhiri|zara|zyada|thoda|thodi|meethi|gaya|gayi|gaye|chala|chali|chale|aaya|aayi|aaye|jhoot|jhoota|sach)\b/i;

function isLikelyEnglishText(...parts: Array<string | undefined>): boolean {
  const combined = parts
    .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
    .join(" ")
    .trim();
  if (!combined) return false;
  if (!/[a-zA-Z]/.test(combined)) return false;
  if (NON_LATIN_SCRIPT_RE.test(combined)) return false;
  if (HINGLISH_HINT_RE.test(combined)) return false;
  return true;
}

function isLikelyEnglishQuery(
  rawTitle: string,
  rawArtist: string,
  rawAlbum: string | undefined,
  query: NormalizedTrackQuery,
): boolean {
  return isLikelyEnglishText(
    rawTitle,
    rawArtist,
    rawAlbum,
    query.cleanedTitle,
    query.primaryArtist,
  );
}

function isCandidateAppleWordSync(candidate: UnifiedCandidate): boolean {
  if (candidate.tier !== "lyricsplus-word") return false;
  if (candidate.candidateId.startsWith("sm:")) return false;
  return (
    candidate.candidateId.toLowerCase().includes("apple") ||
    candidate.providerLabel.toLowerCase().includes("apple")
  );
}

function isCandidateSynced(candidate: UnifiedCandidate): boolean {
  if (candidate.lyrics) {
    return candidate.lyrics.lines.length > 0;
  }
  return Boolean(
    candidate.lrclibRecord?.hasWordSync || candidate.lrclibRecord?.hasSyncedLyrics,
  );
}

function candidateHasHinglishLyrics(candidate: UnifiedCandidate): boolean {
  if (candidate.hasDevanagari || candidate.lyrics?.wasTransliterated) {
    return true;
  }
  const lines = candidate.lyrics?.lines;
  if (!lines || lines.length === 0) return false;
  const sample = lines
    .slice(0, 12)
    .map((l) => l.text)
    .join(" ");
  if (NON_LATIN_SCRIPT_RE.test(sample)) return true;
  const matches = sample.match(new RegExp(HINGLISH_HINT_RE.source, "gi"));
  return (matches?.length ?? 0) >= 2;
}

function formatLyricsPlusLabel(source?: string, isWordSynced = true): string {
  const s = (source || "").trim().toLowerCase();
  if (!isWordSynced) {
    if (s.includes("apple")) return "Apple Line-Sync";
    if (s.includes("musixmatch")) return "Musixmatch Line-Sync";
    if (s.includes("spotify")) return "Spotify Line-Sync";
    return "LyricsPlus Line-Sync";
  }
  if (s.includes("apple")) return "Apple Word-Sync";
  if (s.includes("musixmatch")) return "Musixmatch Word-Sync";
  if (s.includes("spotify")) return "Spotify Word-Sync";
  return "LyricsPlus Word-Sync";
}

function interpolateWords(
  text: string,
  lineStart: number,
  lineEnd: number,
  holdLastWordToLineEnd = true,
): LyricWord[] {
  const tokens = text
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length === 0) return [];

  const available = Math.max(0.15, lineEnd - lineStart);
  const syllableCounts = tokens.map((word) => {
    if (/[^\x00-\x7F]/.test(word)) {
      return Math.max(1, Math.round(word.replace(/\s+/g, "").length / 2.2));
    }
    const matches = word.match(/[aeiouy]+/gi);
    return Math.max(1, matches ? matches.length : 0);
  });

  const weights = tokens.map((word, idx) => {
    let w = syllableCounts[idx];
    if (/[,;]$/.test(word)) {
      w += 0.8;
    } else if (/[.!?]$/.test(word)) {
      w += 1.4;
    }
    return w;
  });

  const totalSyllables = syllableCounts.reduce((sum, s) => sum + s, 0);
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  const naturalSingSec = Math.max(0.6, totalSyllables * 0.24 + tokens.length * 0.08);
  const singDuration =
    available < 1.0
      ? available * 0.96
      : Math.min(available * 0.94, naturalSingSec);

  let cursor = lineStart;
  return tokens.map((word, idx) => {
    const slice = (weights[idx] / totalWeight) * singDuration;
    const startTime = Number(cursor.toFixed(3));
    const isLast = idx === tokens.length - 1;
    const endTime = Number(
      (isLast && holdLastWordToLineEnd ? lineEnd : cursor + slice).toFixed(3),
    );
    cursor += slice;
    return { text: word, startTime, endTime: Math.max(startTime + 0.04, endTime) };
  });
}

function finalizeLinesChronologically(lines: LyricLine[]): LyricLine[] {
  const sorted = [...lines].sort((a, b) => a.startTime - b.startTime);
  return sorted.map((line, idx) => {
    const prev = sorted[idx - 1];
    const isPhraseBreakBefore = !prev || line.startTime - prev.endTime >= 2.5;
    if (isPhraseBreakBefore) {
      return { ...line, id: line.id || `line-${idx}`, isPhraseBreakBefore: true };
    }
    const copy: LyricLine = { ...line, id: line.id || `line-${idx}` };
    delete copy.isPhraseBreakBefore;
    return copy;
  });
}

function mergeTokensIntoWords(
  items: Array<{ text: string; startMs: number; endMs: number }>,
): LyricWord[] {
  const filtered = items.filter(
    (item) => Number.isFinite(item.startMs) && item.text && item.text.trim().length > 0,
  );
  if (filtered.length === 0) return [];

  const hasEmbeddedSpaces =
    filtered.slice(0, -1).some((s) => /\s$/.test(s.text)) ||
    filtered.slice(1).some((s) => /^\s/.test(s.text));

  const words: LyricWord[] = [];

  if (hasEmbeddedSpaces) {
    let bufferText = "";
    let bufferStartMs = 0;
    let bufferEndMs = 0;

    const flush = () => {
      const cleaned = bufferText.trim();
      if (cleaned) {
        const startTime = Math.max(0, bufferStartMs / 1000);
        const endTime = Math.max(startTime + 0.04, bufferEndMs / 1000);
        words.push({
          text: cleaned,
          startTime: Number(startTime.toFixed(3)),
          endTime: Number(endTime.toFixed(3)),
        });
      }
      bufferText = "";
      bufferStartMs = 0;
      bufferEndMs = 0;
    };

    for (let i = 0; i < filtered.length; i += 1) {
      const cur = filtered[i];
      const next = filtered[i + 1];

      if (!bufferText) {
        bufferText = cur.text;
        bufferStartMs = cur.startMs;
        bufferEndMs = Math.max(cur.startMs + 40, cur.endMs);
      } else {
        bufferText += cur.text;
        bufferEndMs = Math.max(bufferEndMs, cur.endMs, cur.startMs + 40);
      }

      const endsWithSpace = /\s$/.test(cur.text);
      const nextStartsWithSpace = Boolean(next && /^\s/.test(next.text));
      if (endsWithSpace || nextStartsWithSpace || i === filtered.length - 1) {
        flush();
      }
    }
  } else {
    for (const cur of filtered) {
      const startTime = Math.max(0, cur.startMs / 1000);
      const endTime = Math.max(startTime + 0.04, Math.max(cur.startMs + 40, cur.endMs) / 1000);
      words.push({
        text: cur.text.trim(),
        startTime: Number(startTime.toFixed(3)),
        endTime: Number(endTime.toFixed(3)),
      });
    }
  }

  for (let i = 0; i < words.length - 1; i += 1) {
    const nextStart = words[i + 1].startTime;
    if (words[i].endTime > nextStart) {
      words[i].endTime = Number(Math.max(words[i].startTime + 0.04, nextStart).toFixed(3));
    }
  }

  return words;
}

function unquoteYamlScalar(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed
      .slice(1, -1)
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, "\\")
      .replace(/\\n/g, "\n")
      .replace(/\\t/g, "\t");
  }
  return trimmed;
}

function applyLineField(
  target: { text?: string; start_ms?: number; end_ms?: number },
  key: string,
  rawVal: string,
): void {
  if (key === "text") {
    target.text = unquoteYamlScalar(rawVal);
  } else if (key === "start_ms") {
    const n = Number(unquoteYamlScalar(rawVal));
    if (Number.isFinite(n)) target.start_ms = n;
  } else if (key === "end_ms") {
    const n = Number(unquoteYamlScalar(rawVal));
    if (Number.isFinite(n)) target.end_ms = n;
  }
}

function applyWordField(
  target: { text?: string; start_ms?: number; end_ms?: number },
  key: string,
  rawVal: string,
): void {
  if (key === "text") {
    target.text = unquoteYamlScalar(rawVal);
  } else if (key === "start_ms") {
    const n = Number(unquoteYamlScalar(rawVal));
    if (Number.isFinite(n)) target.start_ms = n;
  } else if (key === "end_ms") {
    const n = Number(unquoteYamlScalar(rawVal));
    if (Number.isFinite(n)) target.end_ms = n;
  }
}

function parseLyricsfileYaml(
  videoId: string,
  yaml: string,
): { lyrics: LyricsData; hasDevanagari: boolean } | null {
  const rawLines = yaml.split(/\r?\n/);

  interface RawYamlWord {
    text?: string;
    start_ms?: number;
    end_ms?: number;
  }
  interface RawYamlLine {
    text?: string;
    start_ms?: number;
    end_ms?: number;
    words: RawYamlWord[];
  }

  const parsedLines: RawYamlLine[] = [];
  let inLinesSection = false;
  let inWordsSection = false;
  let lineListIndent = -1;
  let wordsListIndent = -1;
  let currentLine: RawYamlLine | null = null;
  let currentWord: RawYamlWord | null = null;

  const commitWord = () => {
    if (currentWord && currentLine) {
      currentLine.words.push(currentWord);
    }
    currentWord = null;
  };

  const commitLine = () => {
    commitWord();
    if (currentLine) {
      parsedLines.push(currentLine);
    }
    currentLine = null;
    inWordsSection = false;
    wordsListIndent = -1;
  };

  for (const raw of rawLines) {
    if (!raw.trim() || raw.trim().startsWith("#")) continue;

    const indent = raw.match(/^(\s*)/)?.[1].length ?? 0;
    const trimmed = raw.trim();

    if (!inLinesSection) {
      if (indent === 0 && /^lines:\s*$/.test(trimmed)) {
        inLinesSection = true;
      }
      continue;
    }

    if (indent === 0 && /^[a-zA-Z0-9_-]+\s*:/.test(trimmed)) {
      break;
    }

    if (trimmed.startsWith("- ")) {
      const rest = trimmed.slice(2).trim();

      if (inWordsSection && (wordsListIndent === -1 || indent >= wordsListIndent)) {
        commitWord();
        if (wordsListIndent === -1) wordsListIndent = indent;
        currentWord = {};
        const kv = rest.match(/^([a-zA-Z0-9_]+)\s*:\s*(.*)$/);
        if (kv) {
          applyWordField(currentWord, kv[1], kv[2]);
        }
        continue;
      }

      if (lineListIndent === -1 || indent <= lineListIndent) {
        commitLine();
        if (lineListIndent === -1) lineListIndent = indent;
        currentLine = { words: [] };
        const kv = rest.match(/^([a-zA-Z0-9_]+)\s*:\s*(.*)$/);
        if (kv) {
          if (kv[1] === "words") {
            inWordsSection = true;
            wordsListIndent = -1;
          } else {
            applyLineField(currentLine, kv[1], kv[2]);
          }
        }
        continue;
      }
    }

    const kv = trimmed.match(/^([a-zA-Z0-9_]+)\s*:\s*(.*)$/);
    if (!kv || !currentLine) continue;
    const [, key, val] = kv;

    if (inWordsSection && currentWord && indent > wordsListIndent) {
      applyWordField(currentWord, key, val);
    } else if (key === "words" && !val.trim()) {
      inWordsSection = true;
      wordsListIndent = -1;
    } else {
      if (
        inWordsSection &&
        indent <= (wordsListIndent === -1 ? lineListIndent + 2 : wordsListIndent)
      ) {
        commitWord();
        inWordsSection = false;
        wordsListIndent = -1;
      }
      applyLineField(currentLine, key, val);
    }
  }

  commitLine();
  if (parsedLines.length === 0) return null;

  let wasTransliterated = false;
  let trueWordSyncedLines = 0;
  const outputLines: LyricLine[] = [];

  for (let i = 0; i < parsedLines.length; i += 1) {
    const yl = parsedLines[i];
    const validWords = yl.words.filter(
      (w): w is RawYamlWord & { text: string; start_ms: number } =>
        typeof w.text === "string" &&
        w.text.length > 0 &&
        typeof w.start_ms === "number" &&
        Number.isFinite(w.start_ms),
    );

    const lineStartMs =
      typeof yl.start_ms === "number" && Number.isFinite(yl.start_ms)
        ? yl.start_ms
        : validWords.length > 0
          ? validWords[0].start_ms
          : NaN;

    if (!Number.isFinite(lineStartMs)) continue;

    const lineEndMs =
      typeof yl.end_ms === "number" && Number.isFinite(yl.end_ms)
        ? yl.end_ms
        : validWords.length > 0
          ? Math.max(
              validWords[validWords.length - 1].end_ms ??
                validWords[validWords.length - 1].start_ms + 400,
              lineStartMs + 250,
            )
          : lineStartMs + 2500;

    if (validWords.length > 0) {
      const prepared = validWords.map((w, idx) => {
        const nextW = validWords[idx + 1];
        const endMs =
          typeof w.end_ms === "number" && Number.isFinite(w.end_ms)
            ? w.end_ms
            : nextW
              ? Math.max(w.start_ms + 40, nextW.start_ms)
              : Math.max(w.start_ms + 40, lineEndMs);
        return { text: w.text, startMs: w.start_ms, endMs };
      });

      let words = mergeTokensIntoWords(prepared);
      if (words.length === 0) continue;
      trueWordSyncedLines += 1;

      if (words.some((w) => containsDevanagari(w.text))) {
        wasTransliterated = true;
        words = words.map((w) => ({
          ...w,
          text: transliterateWordToHinglish(w.text),
        }));
      }

      const startTime = Number(
        Math.max(0, Math.min(lineStartMs / 1000, words[0].startTime)).toFixed(3),
      );
      const endTime = Number(
        Math.max(
          startTime + 0.2,
          lineEndMs / 1000,
          words[words.length - 1].endTime,
        ).toFixed(3),
      );
      const text = words.map((w) => w.text).join(" ");
      if (CREDIT_LINE_RE.test(text)) continue;

      outputLines.push({
        id: `yf-${outputLines.length}`,
        text,
        startTime,
        endTime,
        words,
      });
    } else if (yl.text && yl.text.trim()) {
      let text = yl.text.trim();
      if (CREDIT_LINE_RE.test(text)) continue;
      if (containsDevanagari(text)) {
        wasTransliterated = true;
        text = transliterateLineToHinglish(text);
      }
      const startTime = Number(Math.max(0, lineStartMs / 1000).toFixed(3));
      const endTime = Number(Math.max(startTime + 0.25, lineEndMs / 1000).toFixed(3));
      outputLines.push({
        id: `yf-${outputLines.length}`,
        text,
        startTime,
        endTime,
        words: interpolateWords(text, startTime, endTime, true),
      });
    }
  }

  if (outputLines.length === 0) return null;

  const isTrueWordSync =
    trueWordSyncedLines >= Math.max(2, Math.floor(outputLines.length * 0.5));

  return {
    hasDevanagari: wasTransliterated,
    lyrics: {
      videoId,
      source: isTrueWordSync ? "lrclib-word" : "lrclib-line",
      isWordSynced: isTrueWordSync,
      wasTransliterated,
      lines: finalizeLinesChronologically(outputLines),
    },
  };
}

function parseEnhancedWords(
  rawLine: string,
  lineStart: number,
  offsetShift: number,
): LyricWord[] {
  const matches: Array<{ index: number; length: number; time: number }> = [];
  WORD_TAG_RE.lastIndex = 0;

  let m: RegExpExecArray | null;
  while ((m = WORD_TAG_RE.exec(rawLine)) !== null) {
    matches.push({
      index: m.index,
      length: m[0].length,
      time: Math.max(0, parseTimestamp(m[1], m[2], m[3]) + offsetShift),
    });
  }

  if (matches.length === 0) return [];

  const words: LyricWord[] = [];
  const leading = rawLine.slice(0, matches[0].index).trim();
  if (leading) {
    const firstTagTime = Math.max(lineStart + 0.05, matches[0].time);
    words.push(...interpolateWords(leading, lineStart, firstTagTime, false));
  }

  for (let i = 0; i < matches.length; i += 1) {
    const current = matches[i];
    const next = matches[i + 1];
    const rawSegment = rawLine.slice(
      current.index + current.length,
      next ? next.index : rawLine.length,
    );
    const segmentText = rawSegment.trim();
    if (!segmentText) continue;

    const segStart = Math.max(lineStart, current.time);
    const segEnd = next ? Math.max(segStart + 0.05, next.time) : segStart + 0.45;
    const tokens = segmentText.split(/\s+/).filter(Boolean);

    if (tokens.length === 1) {
      words.push({
        text: tokens[0],
        startTime: Number(segStart.toFixed(3)),
        endTime: Number(segEnd.toFixed(3)),
      });
    } else {
      words.push(...interpolateWords(segmentText, segStart, segEnd, false));
    }
  }

  return words;
}

export function parseLrc(
  rawLrc: string,
  duration = 0,
): { lines: LyricLine[]; isWordSynced: boolean } {
  const rawLines = rawLrc.split(/\r?\n/);
  let offsetShift = 0;

  for (const line of rawLines) {
    const trimmed = line.trim();
    const offsetMatch = trimmed.match(OFFSET_TAG_RE);
    if (offsetMatch) {
      const offsetMs = Number(offsetMatch[1]);
      if (Number.isFinite(offsetMs)) {
        offsetShift = -offsetMs / 1000;
      }
      break;
    }
  }

  const events: ParsedEvent[] = [];
  let sawWordSync = false;

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (OFFSET_TAG_RE.test(trimmed) || META_TAG_RE.test(trimmed)) continue;

    LINE_TAG_RE.lastIndex = 0;
    const timestamps: number[] = [];
    let lastTagEnd = 0;
    let match: RegExpExecArray | null;

    while ((match = LINE_TAG_RE.exec(trimmed)) !== null) {
      if (
        match.index > lastTagEnd &&
        trimmed.slice(lastTagEnd, match.index).trim() !== ""
      ) {
        break;
      }
      timestamps.push(
        Math.max(0, parseTimestamp(match[1], match[2], match[3]) + offsetShift),
      );
      lastTagEnd = match.index + match[0].length;
    }

    if (timestamps.length === 0) continue;

    const afterTags = trimmed.slice(lastTagEnd).trim();
    const isEnhanced = afterTags.length > 0 && hasEnhancedWordTags(afterTags);
    const plainText = isEnhanced
      ? afterTags.replace(WORD_TAG_RE, " ").replace(/\s+/g, " ").trim()
      : afterTags;

    const isCreditOrEmpty =
      plainText.length === 0 || CREDIT_LINE_RE.test(plainText);

    if (isEnhanced && !isCreditOrEmpty) {
      sawWordSync = true;
    }

    for (const startTime of timestamps) {
      const parsedWords =
        isEnhanced && !isCreditOrEmpty
          ? parseEnhancedWords(afterTags, startTime, offsetShift)
          : null;

      events.push({
        startTime,
        rawText: isCreditOrEmpty ? "" : plainText,
        isEmptyMarker: isCreditOrEmpty,
        parsedWords: parsedWords && parsedWords.length > 0 ? parsedWords : null,
      });
    }
  }

  if (events.length === 0) {
    return { lines: [], isWordSynced: false };
  }

  events.sort((a, b) => a.startTime - b.startTime);

  const deduped: ParsedEvent[] = [];
  for (const ev of events) {
    const prev = deduped[deduped.length - 1];
    if (prev && Math.abs(prev.startTime - ev.startTime) < 0.001) {
      if (ev.rawText.length > prev.rawText.length) {
        deduped[deduped.length - 1] = ev;
      }
    } else {
      deduped.push(ev);
    }
  }

  const lines: LyricLine[] = [];
  const hasValidDuration = Number.isFinite(duration) && duration > 0;

  for (let i = 0; i < deduped.length; i += 1) {
    const ev = deduped[i];
    if (ev.isEmptyMarker) continue;

    const nextEvent = deduped[i + 1];
    const maxLineSpan = Math.max(2.5, Math.min(8.5, ev.rawText.length * 0.13 + 1.5));
    const naturalCap = ev.startTime + maxLineSpan;
    const nextTime = nextEvent
      ? nextEvent.startTime
      : hasValidDuration
        ? duration
        : naturalCap;

    let endTime = Math.min(nextTime, naturalCap);
    if (hasValidDuration) {
      endTime = Math.min(endTime, duration);
    }
    endTime = Math.max(ev.startTime + 0.25, endTime);

    let words: LyricWord[];
    if (ev.parsedWords && ev.parsedWords.length > 0) {
      words = ev.parsedWords.map((w, idx, arr) => {
        const clampedStart = Math.max(ev.startTime, w.startTime);
        const rawEnd =
          idx === arr.length - 1 ? Math.max(clampedStart + 0.05, endTime) : w.endTime;
        const clampedEnd = Math.min(endTime, Math.max(clampedStart + 0.04, rawEnd));
        return {
          text: w.text,
          startTime: Number(clampedStart.toFixed(3)),
          endTime: Number(clampedEnd.toFixed(3)),
        };
      });
    } else {
      words = interpolateWords(ev.rawText, ev.startTime, endTime, true);
    }

    lines.push({
      id: `lrc-${lines.length}`,
      text: ev.rawText,
      startTime: Number(ev.startTime.toFixed(3)),
      endTime: Number(endTime.toFixed(3)),
      words,
    });
  }

  return { lines: finalizeLinesChronologically(lines), isWordSynced: sawWordSync };
}

function buildLyricsDataFromLrc(
  videoId: string,
  syncedLyrics: string,
  duration: number,
): LyricsData | null {
  const parsed = parseLrc(syncedLyrics, duration);
  if (parsed.lines.length === 0) return null;

  let wasTransliterated = false;

  if (parsed.isWordSynced) {
    const lines = parsed.lines.map((line) => {
      const lineHasDevanagari = line.words.some((w) => containsDevanagari(w.text));
      if (!lineHasDevanagari) return line;
      wasTransliterated = true;
      const words = line.words.map((w) => ({
        ...w,
        text: transliterateWordToHinglish(w.text),
      }));
      return {
        ...line,
        words,
        text: words.map((w) => w.text).join(" "),
      };
    });

    return {
      videoId,
      source: "lrclib-word",
      isWordSynced: true,
      wasTransliterated,
      lines,
    };
  }

  const lines = parsed.lines.map((line) => {
    const text = containsDevanagari(line.text)
      ? ((wasTransliterated = true), transliterateLineToHinglish(line.text))
      : line.text;
    return {
      ...line,
      text,
      words: interpolateWords(text, line.startTime, line.endTime, true),
    };
  });

  return {
    videoId,
    source: "lrclib-line",
    isWordSynced: false,
    wasTransliterated,
    lines,
  };
}

function parseLyricsPlusPayload(
  videoId: string,
  data: LyricsPlusResponse,
  query: NormalizedTrackQuery,
): UnifiedCandidate | null {
  if (!data || !Array.isArray(data.lyrics) || data.lyrics.length === 0) {
    return null;
  }

  const metaTitle =
    typeof data.metadata?.title === "string" && data.metadata.title.trim()
      ? data.metadata.title.trim()
      : undefined;
  const metaArtist =
    typeof data.metadata?.artist === "string" && data.metadata.artist.trim()
      ? data.metadata.artist.trim()
      : undefined;

  let isMetadataVerified = false;
  let versionPenalty = 0;

  const candidateDuration = parseFlexibleDuration(data.metadata?.totalDuration);

  if (metaArtist && metaTitle) {
    if (!verifyArtistMatch(query.allArtists, metaArtist)) {
      return null;
    }
    if (!verifyTitleMatch(query.baseTitle, metaTitle, true, 0, candidateDuration)) {
      return null;
    }
    const vCheck = evaluateVersionGate(query.versionFlags, metaTitle);
    if (vCheck.reject) return null;
    versionPenalty = vCheck.scoreAdjust;
    isMetadataVerified = true;
  } else if (metaArtist) {
    if (!verifyArtistMatch(query.allArtists, metaArtist)) {
      return null;
    }
  } else if (metaTitle) {
    if (!verifyTitleMatch(query.baseTitle, metaTitle, false, 0, candidateDuration)) {
      return null;
    }
    const vCheck = evaluateVersionGate(query.versionFlags, metaTitle);
    if (vCheck.reject) return null;
    versionPenalty = vCheck.scoreAdjust;
  }

  const rawLines = data.lyrics.filter(
    (line) =>
      line &&
      line.element?.isBackground !== true &&
      typeof line.time === "number" &&
      Number.isFinite(line.time),
  );
  if (rawLines.length === 0) return null;

  let hasWordSync = false;
  let wasTransliterated = false;
  const outputLines: LyricLine[] = [];

  for (let i = 0; i < rawLines.length; i += 1) {
    const line = rawLines[i];
    const lineStartSec = Math.max(0, line.time / 1000);
    const nextLine = rawLines[i + 1];

    const syllabus = Array.isArray(line.syllabus)
      ? line.syllabus.filter(
          (s): s is LyricsPlusSyllable =>
            Boolean(s) &&
            s.isBackground !== true &&
            typeof s.time === "number" &&
            Number.isFinite(s.time) &&
            typeof s.text === "string" &&
            s.text.length > 0,
        )
      : [];

    // Timestamp sanity: derive line end from syllabus tail or next line if line.duration <= 0.
    let lineEndSec: number;
    if (typeof line.duration === "number" && Number.isFinite(line.duration) && line.duration > 0) {
      lineEndSec = (line.time + line.duration) / 1000;
    } else if (syllabus.length > 0) {
      const lastSyl = syllabus[syllabus.length - 1];
      lineEndSec = (lastSyl.time + Math.max(120, lastSyl.duration || 0)) / 1000;
    } else if (nextLine) {
      lineEndSec = nextLine.time / 1000;
    } else {
      lineEndSec = lineStartSec + 3.0;
    }
    lineEndSec = Math.max(lineStartSec + 0.2, lineEndSec);

    if (syllabus.length > 0) {
      const prepared = syllabus.map((s) => ({
        text: s.text,
        startMs: s.time,
        endMs: s.time + Math.max(40, typeof s.duration === "number" ? s.duration : 0),
      }));

      let words = mergeTokensIntoWords(prepared);
      if (words.length > 0) {
        hasWordSync = true;
        if (words.some((w) => containsDevanagari(w.text))) {
          wasTransliterated = true;
          words = words.map((w) => ({
            ...w,
            text: transliterateWordToHinglish(w.text),
          }));
        }
        const text = words.map((w) => w.text).join(" ");
        if (CREDIT_LINE_RE.test(text)) continue;

        const actualStart = Number(Math.min(lineStartSec, words[0].startTime).toFixed(3));
        const actualEnd = Number(
          Math.max(lineEndSec, words[words.length - 1].endTime, actualStart + 0.2).toFixed(3),
        );
        outputLines.push({
          id: `lp-${outputLines.length}`,
          text,
          startTime: actualStart,
          endTime: actualEnd,
          words,
        });
        continue;
      }
    }

    let text = (line.text || "").trim();
    if (!text || CREDIT_LINE_RE.test(text)) continue;
    if (containsDevanagari(text)) {
      wasTransliterated = true;
      text = transliterateLineToHinglish(text);
    }
    outputLines.push({
      id: `lp-${outputLines.length}`,
      text,
      startTime: Number(lineStartSec.toFixed(3)),
      endTime: Number(lineEndSec.toFixed(3)),
      words: interpolateWords(text, lineStartSec, lineEndSec, true),
    });
  }

  if (outputLines.length === 0) return null;

  const metaSource = (data.metadata?.source || "lyricsplus").trim().toLowerCase();
  const candidateId = hasWordSync ? `lp:${metaSource}` : "lp:line";
  const lyrics: LyricsData = {
    videoId,
    source: hasWordSync ? "lrclib-word" : "lrclib-line",
    isWordSynced: hasWordSync,
    wasTransliterated,
    lines: finalizeLinesChronologically(outputLines),
  };

  return {
    candidateId,
    providerLabel: formatLyricsPlusLabel(data.metadata?.source, hasWordSync),
    tier: hasWordSync ? "lyricsplus-word" : "line",
    matchedTitle: metaTitle,
    matchedArtist: metaArtist,
    candidateDuration,
    hasDevanagari: wasTransliterated,
    isMetadataVerified,
    versionPenalty,
    lyrics,
    fingerprint: `${lyrics.source}:${outputLines
      .slice(0, 6)
      .map((l) => l.text)
      .join("|")
      .toLowerCase()}`,
  };
}

async function fetchLyricsApiJson(
  url: string,
): Promise<{ ok: true; data: unknown | null } | { ok: false }> {
  try {
    const body = await fetchLyricsApi(url);
    if (body === null) {
      return { ok: true, data: null };
    }
    return { ok: true, data: JSON.parse(body) as unknown };
  } catch (err) {
    console.warn("[vybr-lyrics] API request error:", url, err);
    return { ok: false };
  }
}

async function fetchLyricsPlusCandidates(
  videoId: string,
  query: NormalizedTrackQuery,
  duration: number,
  preferApplePrimary = false,
): Promise<{ candidates: UnifiedCandidate[]; transientError: boolean }> {
  const mirrorCount = LYRICSPLUS_MIRRORS.length;
  const collected: UnifiedCandidate[] = [];
  let transientError = false;
  let healthyMirror: string | null = null;
  const seenUrls = new Set<string>();

  const buildQueryPath = (
    title: string,
    artist: string,
    source: string,
    includeAlbum: boolean,
    includeDuration: boolean,
  ): string => {
    const params = new URLSearchParams({ title, artist, source });
    if (includeAlbum && query.album) {
      params.set("album", query.album);
    }
    if (includeDuration && Number.isFinite(duration) && duration > 0) {
      params.set("duration", String(Math.round(duration)));
    }
    return `/v2/lyrics/get?${params.toString()}`;
  };

  const runQuery = async (path: string): Promise<UnifiedCandidate | null | "dead"> => {
    if (seenUrls.has(path)) return null;
    seenUrls.add(path);

    if (healthyMirror) {
      const res = await fetchLyricsApiJson(`${healthyMirror}${path}`);
      if (!res.ok) {
        transientError = true;
        return null;
      }
      if (res.data && typeof res.data === "object") {
        return parseLyricsPlusPayload(videoId, res.data as LyricsPlusResponse, query);
      }
      return null;
    }

    let bestCandidate: UnifiedCandidate | null = null;
    let sawCleanResponse = false;

    for (let offset = 0; offset < mirrorCount; offset += 1) {
      const idx = (preferredMirrorIndex + offset) % mirrorCount;
      const mirror = LYRICSPLUS_MIRRORS[idx];
      const res = await fetchLyricsApiJson(`${mirror}${path}`);
      if (!res.ok) {
        transientError = true;
        continue;
      }
      sawCleanResponse = true;
      if (res.data && typeof res.data === "object") {
        const parsed = parseLyricsPlusPayload(videoId, res.data as LyricsPlusResponse, query);
        if (parsed) {
          if (!preferApplePrimary || isCandidateAppleWordSync(parsed)) {
            preferredMirrorIndex = idx;
            healthyMirror = mirror;
            return parsed;
          }
          // For English tracks, keep searching remaining mirrors for an Apple Word-Sync hit
          // while remembering the best non-Apple word-sync (or line-sync) fallback seen so far.
          if (
            !bestCandidate ||
            (bestCandidate.tier === "line" && parsed.tier === "lyricsplus-word")
          ) {
            bestCandidate = parsed;
          }
          continue;
        }
      }
      // On clean 404 for Q1:
      // - English tracks fail over across all allowlisted mirrors for Apple Word-Sync.
      // - Non-English tracks preserve existing 1-backup-mirror behavior.
      if (!preferApplePrimary) {
        preferredMirrorIndex = idx;
        healthyMirror = mirror;
        if (offset === 0 && mirrorCount > 1) {
          const backupIdx = (idx + 1) % mirrorCount;
          const backupRes = await fetchLyricsApiJson(`${LYRICSPLUS_MIRRORS[backupIdx]}${path}`);
          if (backupRes.ok && backupRes.data && typeof backupRes.data === "object") {
            preferredMirrorIndex = backupIdx;
            healthyMirror = LYRICSPLUS_MIRRORS[backupIdx];
            return parseLyricsPlusPayload(videoId, backupRes.data as LyricsPlusResponse, query);
          }
        }
        return null;
      }
    }

    if (bestCandidate) {
      return bestCandidate;
    }

    // All mirrors failed with network/timeout/5xx -> abort remaining queries immediately.
    if (!sawCleanResponse) {
      return "dead";
    }
    return null;
  };

  // Query 1: cleanedTitle + primaryArtist (+ album + duration)
  const q1 = buildQueryPath(
    query.cleanedTitle,
    query.primaryArtist,
    "apple,lyricsplus,musixmatch-word,musixmatch,spotify",
    true,
    true,
  );
  const r1 = await runQuery(q1);
  if (r1 === "dead") {
    return { candidates: [], transientError: true };
  }
  if (r1) collected.push(r1);

  // Query 2:
  // - English tracks: if Q1 did not return an Apple Word-Sync hit, explicitly query
  //   `source=apple` with baseTitle + primaryArtist (and without album constraint).
  // - Non-English tracks: only if Q1 missed, failed verification, or returned line-only.
  const hasAppleWordHit = () => collected.some((c) => isCandidateAppleWordSync(c));
  const hasWordHit = () => collected.some((c) => c.tier === "lyricsplus-word");
  if (preferApplePrimary ? !hasAppleWordHit() : !hasWordHit()) {
    const includeDurForQ2 = query.baseTitle !== query.cleanedTitle;
    const q2 = buildQueryPath(
      query.baseTitle,
      query.primaryArtist,
      preferApplePrimary ? "apple" : "musixmatch-word,spotify,apple",
      false,
      includeDurForQ2,
    );
    const r2 = await runQuery(q2);
    if (r2 && r2 !== "dead") collected.push(r2);
  }

  // Query 3 & 4: multi-artist fan-out (capped at 3 artists total for low latency)
  const extraArtists = query.allArtists.slice(1, 3);
  for (const extraArtist of extraArtists) {
    if (preferApplePrimary ? hasAppleWordHit() : hasWordHit()) break;
    const qExtra = buildQueryPath(
      query.baseTitle,
      extraArtist,
      "apple,lyricsplus,musixmatch-word,musixmatch,spotify",
      false,
      true,
    );
    const rExtra = await runQuery(qExtra);
    if (rExtra && rExtra !== "dead") collected.push(rExtra);
  }

  return { candidates: collected, transientError };
}

function parseSimpMusicRichJson(raw: string, videoId: string): LyricsData | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length === 0) return null;

  const lines: LyricLine[] = [];
  let wasTransliterated = false;

  for (let i = 0; i < parsed.length; i += 1) {
    const entry = parsed[i] as {
      ts?: number;
      te?: number;
      l?: Array<{ c?: string; o?: number }>;
    };
    if (!entry || typeof entry.ts !== "number" || !Number.isFinite(entry.ts)) continue;
    const startSec = Math.max(0, entry.ts / 1000);
    const endSec =
      typeof entry.te === "number" && Number.isFinite(entry.te)
        ? Math.max(startSec + 0.2, entry.te / 1000)
        : startSec + 2.5;
    if (!Array.isArray(entry.l) || entry.l.length === 0) continue;

    const prepared = entry.l
      .filter(
        (tok): tok is { c: string; o: number } =>
          Boolean(tok) &&
          typeof tok.c === "string" &&
          tok.c.length > 0 &&
          typeof tok.o === "number" &&
          Number.isFinite(tok.o),
      )
      .map((tok, idx, arr) => {
        const sMs = entry.ts! + tok.o;
        const nextO = arr[idx + 1]?.o;
        const eMs =
          typeof nextO === "number" && Number.isFinite(nextO)
            ? Math.max(sMs + 40, entry.ts! + nextO)
            : Math.max(sMs + 40, endSec * 1000);
        return { text: tok.c, startMs: sMs, endMs: eMs };
      });

    let words = mergeTokensIntoWords(prepared);
    if (words.length === 0) continue;

    if (words.some((w) => containsDevanagari(w.text))) {
      wasTransliterated = true;
      words = words.map((w) => ({
        ...w,
        text: transliterateWordToHinglish(w.text),
      }));
    }
    const text = words.map((w) => w.text).join(" ");
    if (!text || CREDIT_LINE_RE.test(text)) continue;

    lines.push({
      id: `sm-${lines.length}`,
      text,
      startTime: Number(Math.min(startSec, words[0].startTime).toFixed(3)),
      endTime: Number(Math.max(endSec, words[words.length - 1].endTime).toFixed(3)),
      words,
    });
  }

  if (lines.length === 0) return null;
  return {
    videoId,
    source: "lrclib-word",
    isWordSynced: true,
    wasTransliterated,
    lines: finalizeLinesChronologically(lines),
  };
}

async function fetchSimpMusicCandidates(
  videoId: string,
  duration: number,
): Promise<{ candidates: UnifiedCandidate[]; transientError: boolean }> {
  if (!YT_VIDEO_ID_RE.test(videoId)) {
    return { candidates: [], transientError: false };
  }

  try {
    const res = await fetchLyricsApiJson(
      `https://api-lyrics.simpmusic.org/v1/${videoId}`,
    );
    if (!res.ok) {
      return { candidates: [], transientError: true };
    }
    if (!res.data || typeof res.data !== "object") {
      return { candidates: [], transientError: false };
    }

    const raw = res.data as {
      data?: unknown;
      richSyncLyrics?: string | null;
      syncedLyrics?: string | null;
      duration?: number;
      videoId?: string;
    };

    const items: Array<{
      richSyncLyrics?: string | null;
      syncedLyrics?: string | null;
      duration?: number;
      title?: string;
      artist?: string;
    }> = Array.isArray(raw)
      ? raw
      : Array.isArray(raw.data)
        ? (raw.data as Array<{
            richSyncLyrics?: string | null;
            syncedLyrics?: string | null;
            duration?: number;
            title?: string;
            artist?: string;
          }>)
        : raw.data && typeof raw.data === "object"
          ? [
              raw.data as {
                richSyncLyrics?: string | null;
                syncedLyrics?: string | null;
                duration?: number;
                title?: string;
                artist?: string;
              },
            ]
          : [raw];

    const out: UnifiedCandidate[] = [];
    for (const item of items) {
      if (!item || typeof item !== "object") continue;
      const candDuration = parseFlexibleDuration(item.duration);

      if (typeof item.richSyncLyrics === "string" && item.richSyncLyrics.trim()) {
        const trimmed = item.richSyncLyrics.trim();
        let wordData: LyricsData | null = null;
        if (trimmed.startsWith("[{") || trimmed.startsWith("[ {")) {
          wordData = parseSimpMusicRichJson(trimmed, videoId);
        } else {
          const parsedElrc = buildLyricsDataFromLrc(videoId, trimmed, duration);
          if (parsedElrc && parsedElrc.isWordSynced) {
            wordData = parsedElrc;
          }
        }
        if (wordData) {
          out.push({
            candidateId: "sm:word",
            providerLabel: "SimpMusic Word-Sync",
            tier: "lyricsplus-word",
            matchedTitle: typeof item.title === "string" ? item.title : undefined,
            matchedArtist: typeof item.artist === "string" ? item.artist : undefined,
            candidateDuration: candDuration,
            hasDevanagari: wordData.wasTransliterated,
            isMetadataVerified: true,
            versionPenalty: 0,
            lyrics: wordData,
            fingerprint: `sm-word:${wordData.lines.slice(0, 6).map((l) => l.text).join("|").toLowerCase()}`,
          });
          continue;
        }
      }

      if (typeof item.syncedLyrics === "string" && item.syncedLyrics.trim()) {
        const lineData = buildLyricsDataFromLrc(videoId, item.syncedLyrics, duration);
        if (lineData) {
          out.push({
            candidateId: "sm:line",
            providerLabel: "SimpMusic Line-Sync",
            tier: lineData.isWordSynced ? "lyricsplus-word" : "line",
            matchedTitle: typeof item.title === "string" ? item.title : undefined,
            matchedArtist: typeof item.artist === "string" ? item.artist : undefined,
            candidateDuration: candDuration,
            hasDevanagari: lineData.wasTransliterated,
            isMetadataVerified: true,
            versionPenalty: 0,
            lyrics: lineData,
            fingerprint: `sm-line:${lineData.lines.slice(0, 6).map((l) => l.text).join("|").toLowerCase()}`,
          });
        }
      }
    }

    return { candidates: out, transientError: false };
  } catch {
    return { candidates: [], transientError: true };
  }
}

function isUsableLrcRecord(record: LrcLibRecord): boolean {
  const hasInlineSync =
    typeof record.syncedLyrics === "string" && record.syncedLyrics.trim().length > 0;
  const hasInlineYaml =
    record.hasWordSync === true &&
    typeof record.lyricsfile === "string" &&
    record.lyricsfile.trim().length > 0;
  return (
    hasInlineSync ||
    hasInlineYaml ||
    record.hasSyncedLyrics === true ||
    record.hasWordSync === true
  );
}

function getDurationDiff(record: LrcLibRecord, targetDuration: number): number | null {
  if (!Number.isFinite(targetDuration) || targetDuration <= 0) return null;
  if (
    typeof record.duration !== "number" ||
    !Number.isFinite(record.duration) ||
    record.duration <= 0
  ) {
    return null;
  }
  return Math.abs(record.duration - targetDuration);
}

function appendDurationIfValid(params: URLSearchParams, duration: number): void {
  const rounded = Math.round(duration);
  if (Number.isFinite(duration) && rounded >= 1 && rounded <= 3600) {
    params.set("duration", String(rounded));
  }
}

async function searchLrclibParams(
  params: URLSearchParams,
): Promise<{ ok: true; items: LrcLibRecord[] } | { ok: false }> {
  const res = await fetchLyricsApiJson(`https://lrclib.net/api/search?${params.toString()}`);
  if (!res.ok) return { ok: false };
  return {
    ok: true,
    items: Array.isArray(res.data) ? (res.data as LrcLibRecord[]) : [],
  };
}

function verifyLrcRecord(
  record: LrcLibRecord,
  query: NormalizedTrackQuery,
  trackDuration = 0,
): { ok: boolean; versionPenalty: number; title?: string; artist?: string } {
  const recTitle = (record.trackName || record.name || "").trim() || undefined;
  const recArtist = (record.artistName || "").trim() || undefined;
  const candDuration =
    typeof record.duration === "number" && Number.isFinite(record.duration)
      ? record.duration
      : 0;

  if (recArtist) {
    if (!verifyArtistMatch(query.allArtists, recArtist)) {
      return { ok: false, versionPenalty: -200 };
    }
  }
  if (recTitle) {
    if (
      !verifyTitleMatch(
        query.baseTitle,
        recTitle,
        Boolean(recArtist),
        trackDuration,
        candDuration,
      )
    ) {
      return { ok: false, versionPenalty: -200 };
    }
    const vCheck = evaluateVersionGate(query.versionFlags, recTitle);
    if (vCheck.reject) {
      return { ok: false, versionPenalty: -200 };
    }
    return {
      ok: Boolean(recArtist && recTitle),
      versionPenalty: vCheck.scoreAdjust,
      title: recTitle,
      artist: recArtist,
    };
  }

  return { ok: false, versionPenalty: 0 };
}

function buildCandidateFromLrcRecord(
  videoId: string,
  record: LrcLibRecord,
  trackDuration: number,
  query: NormalizedTrackQuery,
): UnifiedCandidate | null {
  const verification = verifyLrcRecord(record, query, trackDuration);
  // HARD REJECT annotated LRCLIB records that fail artist/title/version verification.
  if (verification.versionPenalty <= -200) {
    return null;
  }

  const idPart = typeof record.id === "number" ? String(record.id) : "direct";
  const candDuration =
    typeof record.duration === "number" && Number.isFinite(record.duration)
      ? record.duration
      : 0;

  if (
    record.hasWordSync === true &&
    typeof record.lyricsfile === "string" &&
    record.lyricsfile.trim().length > 0
  ) {
    const parsedYaml = parseLyricsfileYaml(videoId, record.lyricsfile);
    if (parsedYaml) {
      const isTrueWord = parsedYaml.lyrics.isWordSynced;
      return {
        candidateId: `lrc:${idPart}`,
        providerLabel: isTrueWord ? "LRCLIB Word-Sync" : "LRCLIB Line-Sync",
        tier: isTrueWord ? "lrclib-word" : "line",
        matchedTitle: verification.title,
        matchedArtist: verification.artist,
        candidateDuration: candDuration,
        hasDevanagari: parsedYaml.hasDevanagari,
        isMetadataVerified: verification.ok,
        versionPenalty: verification.versionPenalty,
        lyrics: parsedYaml.lyrics,
        lrclibRecord: record,
        fingerprint: `${isTrueWord ? "lrc-word" : "lrc-line"}:${parsedYaml.lyrics.lines
          .slice(0, 6)
          .map((l) => l.text)
          .join("|")
          .toLowerCase()}`,
      };
    }
  }

  if (typeof record.syncedLyrics === "string" && record.syncedLyrics.trim().length > 0) {
    const built = buildLyricsDataFromLrc(videoId, record.syncedLyrics, trackDuration);
    if (built) {
      const isWord = built.isWordSynced;
      return {
        candidateId: `lrc:${idPart}`,
        providerLabel: isWord ? "LRCLIB Word-Sync" : "LRCLIB Line-Sync",
        tier: isWord ? "lrclib-word" : "line",
        matchedTitle: verification.title,
        matchedArtist: verification.artist,
        candidateDuration: candDuration,
        hasDevanagari: built.wasTransliterated,
        isMetadataVerified: verification.ok,
        versionPenalty: verification.versionPenalty,
        lyrics: built,
        lrclibRecord: record,
        fingerprint: `${isWord ? "lrc-word" : "lrc-line"}:${built.lines
          .slice(0, 6)
          .map((l) => l.text)
          .join("|")
          .toLowerCase()}`,
      };
    }
  }

  if (
    typeof record.id === "number" &&
    (record.hasWordSync === true || record.hasSyncedLyrics === true)
  ) {
    const isWord = record.hasWordSync === true;
    return {
      candidateId: `lrc:${record.id}`,
      providerLabel: isWord ? "LRCLIB Word-Sync" : "LRCLIB Line-Sync",
      tier: isWord ? "lrclib-word" : "line",
      matchedTitle: verification.title,
      matchedArtist: verification.artist,
      candidateDuration: candDuration,
      hasDevanagari: false,
      isMetadataVerified: verification.ok,
      versionPenalty: verification.versionPenalty,
      lyrics: null,
      lrclibRecord: record,
      fingerprint: `lrc-lazy:${record.id}`,
    };
  }

  return null;
}

async function fetchLrclibCandidates(
  videoId: string,
  query: NormalizedTrackQuery,
  duration: number,
): Promise<{
  candidates: UnifiedCandidate[];
  isInstrumental: boolean;
  transientError: boolean;
}> {
  let transientError = false;
  const collected: LrcLibRecord[] = [];
  let needSearch = true;

  // 1. /api/get with cleanedTitle + primaryArtist (+ album_name + duration)
  const getParams = new URLSearchParams({
    track_name: query.cleanedTitle,
    artist_name: query.primaryArtist,
  });
  if (query.album) {
    getParams.set("album_name", query.album);
  }
  appendDurationIfValid(getParams, duration);
  const getRes = await fetchLyricsApiJson(`https://lrclib.net/api/get?${getParams.toString()}`);

  if (!getRes.ok) {
    transientError = true;
  } else if (getRes.data && typeof getRes.data === "object") {
    const rec = getRes.data as LrcLibRecord;
    const verification = verifyLrcRecord(rec, query);
    if (verification.versionPenalty > -200) {
      if (rec.instrumental === true) {
        return { candidates: [], isInstrumental: true, transientError: false };
      }
      if (isUsableLrcRecord(rec)) {
        collected.push(rec);
        const diff = getDurationDiff(rec, duration);
        const isDurationExact = diff === null || diff <= 1.5;
        needSearch = query.baseTitle !== query.cleanedTitle || !isDurationExact || !rec.hasWordSync;
      }
    }
  }

  // 2. /api/search?track_name=<baseTitle>&artist_name=<primaryArtist>
  if (needSearch) {
    const primarySearch = await searchLrclibParams(
      new URLSearchParams({
        track_name: query.baseTitle,
        artist_name: query.primaryArtist,
      }),
    );
    if (!primarySearch.ok) transientError = true;
    else collected.push(...primarySearch.items);

    const hasVerifiedSynced = () =>
      collected.some(
        (r) =>
          isUsableLrcRecord(r) &&
          verifyLrcRecord(r, query, duration).versionPenalty > -200,
      );

    // 3. Multi-artist fan-out (capped at 3 artists total)
    const extraArtists = query.allArtists.slice(1, 3);
    for (const extraArtist of extraArtists) {
      if (hasVerifiedSynced()) break;
      const extraSearch = await searchLrclibParams(
        new URLSearchParams({
          track_name: query.baseTitle,
          artist_name: extraArtist,
        }),
      );
      if (!extraSearch.ok) transientError = true;
      else collected.push(...extraSearch.items);
    }

    // 4. Last-resort q search (baseTitle + primaryArtist)
    if (!hasVerifiedSynced()) {
      const qSearch = await searchLrclibParams(
        new URLSearchParams({ q: `${query.baseTitle} ${query.primaryArtist}`.trim() }),
      );
      if (!qSearch.ok) transientError = true;
      else collected.push(...qSearch.items);
    }

    // 5. Verified title-only fallback for dotted/acronym artists (e.g., "Wish" <-> "W.i.S.H."):
    // strictly gated by verifyLrcRecord() so wrong artists never leak through.
    if (!hasVerifiedSynced() && query.baseTitle.length >= 2) {
      const titleFallback = await searchLrclibParams(
        new URLSearchParams({ q: query.baseTitle }),
      );
      if (!titleFallback.ok) transientError = true;
      else collected.push(...titleFallback.items);
    }
  }

  const seenIds = new Set<number>();
  const builtCandidates: UnifiedCandidate[] = [];
  for (const rec of collected) {
    if (!isUsableLrcRecord(rec)) continue;
    if (typeof rec.id === "number") {
      if (seenIds.has(rec.id)) continue;
      seenIds.add(rec.id);
    }
    const cand = buildCandidateFromLrcRecord(videoId, rec, duration, query);
    if (cand) {
      builtCandidates.push(cand);
    }
  }

  return { candidates: builtCandidates, isInstrumental: false, transientError };
}

function computeDurationDeltaSec(
  trackDuration: number,
  candidateDuration: number,
): number | null {
  if (
    !Number.isFinite(trackDuration) ||
    trackDuration <= 0 ||
    !Number.isFinite(candidateDuration) ||
    candidateDuration <= 0
  ) {
    return null;
  }
  return Math.round((trackDuration - candidateDuration) * 10) / 10;
}

function scoreUnifiedCandidate(
  candidate: UnifiedCandidate,
  trackDuration: number,
  englishPriority = false,
): number {
  let score = 0;

  const isSynced = isCandidateSynced(candidate);
  const isExactVideoIdMatch = candidate.candidateId.startsWith("sm:");

  if (!isSynced) {
    // Any valid synced result strictly outranks unsynced/plain text.
    score -= 500;
  } else if (englishPriority) {
    // English priority: Apple Word-Sync > other LyricsPlus Word-Sync > LRCLIB Word-Sync > SimpMusic Word-Sync > Line-Sync
    if (isCandidateAppleWordSync(candidate)) {
      score += 140;
    } else if (candidate.tier === "lyricsplus-word" && !isExactVideoIdMatch) {
      score += 120;
    } else if (candidate.tier === "lrclib-word") {
      score += 100;
    } else if (candidate.tier === "lyricsplus-word" && isExactVideoIdMatch) {
      score += 95;
    } else if (candidate.candidateId.startsWith("lp:")) {
      score += 24;
    } else if (candidate.candidateId.startsWith("lrc:")) {
      score += 22;
    } else {
      score += 20;
    }
  } else {
    // Non-English / Hinglish: preserve existing scoring exactly
    if (candidate.tier === "lrclib-word") score += 110;
    else if (candidate.tier === "lyricsplus-word") score += 100;
  }

  if (
    Number.isFinite(trackDuration) &&
    trackDuration > 0 &&
    candidate.candidateDuration > 0
  ) {
    const diff = Math.abs(trackDuration - candidate.candidateDuration);
    if (diff <= 1.5) score += 65;
    else if (diff <= 3.0) score += 40;
    else if (diff <= 5.5) score += 10;
    else if (diff <= 10.0) score -= 25;
    else score -= 65;

    // Video-exact priority on mismatched duration (>= 3.5s)
    if (isExactVideoIdMatch && diff >= 3.5) {
      score += 55;
    }
  } else if (isExactVideoIdMatch && Number.isFinite(trackDuration) && trackDuration > 0) {
    // Video-ID match still receives mild preference when duration metadata is absent
    score += 15;
  }

  if (candidate.isMetadataVerified) {
    score += 25;
  }

  score += candidate.versionPenalty;

  return score;
}

function deduplicateUnifiedCandidates(
  candidates: UnifiedCandidate[],
): UnifiedCandidate[] {
  const seenIds = new Set<string>();
  const seenFingerprints = new Set<string>();
  const out: UnifiedCandidate[] = [];

  for (const cand of candidates) {
    if (seenIds.has(cand.candidateId)) continue;
    if (cand.lyrics && seenFingerprints.has(cand.fingerprint)) continue;

    seenIds.add(cand.candidateId);
    if (cand.lyrics) {
      seenFingerprints.add(cand.fingerprint);
    }
    out.push(cand);
  }

  return out;
}

function applyCrossLyricGuard(
  candidates: UnifiedCandidate[],
  trackDuration: number,
): UnifiedCandidate[] {
  const verifiedWordSets = candidates
    .filter((c) => c.isMetadataVerified && c.lyrics)
    .map((c) => extractLyricWordSet(c.lyrics))
    .filter((set) => set.size > 0);

  return candidates.filter((cand) => {
    // Only guard unannotated candidates (e.g., LyricsPlus missing title/artist metadata).
    if (cand.isMetadataVerified || cand.candidateId.startsWith("lrc:")) {
      return true;
    }

    if (verifiedWordSets.length > 0 && cand.lyrics) {
      const candWords = extractLyricWordSet(cand.lyrics);
      const maxOverlap = Math.max(
        ...verifiedWordSets.map((vSet) => crossLyricOverlapRatio(candWords, vSet)),
      );
      if (maxOverlap < 0.25) {
        return false;
      }
      // Cross-lyric check passed: mark verified.
      cand.isMetadataVerified = true;
      return true;
    }

    // No verified LRCLIB lyric available -> enforce strict duration sanity guard.
    if (
      Number.isFinite(trackDuration) &&
      trackDuration > 0 &&
      cand.candidateDuration > 0 &&
      Math.abs(trackDuration - cand.candidateDuration) > 6.0
    ) {
      return false;
    }

    return true;
  });
}

async function resolveCandidateLyrics(
  videoId: string,
  candidate: UnifiedCandidate,
  trackDuration: number,
  query: NormalizedTrackQuery,
): Promise<{ lyrics: LyricsData | null; transientError: boolean }> {
  if (candidate.lyrics) {
    return { lyrics: candidate.lyrics, transientError: false };
  }

  const record = candidate.lrclibRecord;
  if (!record || typeof record.id !== "number") {
    return { lyrics: null, transientError: false };
  }

  const byIdRes = await fetchLyricsApiJson(`https://lrclib.net/api/get/${record.id}`);
  if (!byIdRes.ok) {
    return { lyrics: null, transientError: true };
  }

  if (byIdRes.data && typeof byIdRes.data === "object") {
    const full = byIdRes.data as LrcLibRecord;
    const rebuilt = buildCandidateFromLrcRecord(videoId, full, trackDuration, query);
    if (rebuilt && rebuilt.lyrics) {
      candidate.lyrics = rebuilt.lyrics;
      candidate.providerLabel = rebuilt.providerLabel;
      candidate.tier = rebuilt.tier;
      candidate.matchedTitle = rebuilt.matchedTitle;
      candidate.matchedArtist = rebuilt.matchedArtist;
      candidate.candidateDuration = rebuilt.candidateDuration;
      candidate.hasDevanagari = rebuilt.hasDevanagari;
      candidate.isMetadataVerified = rebuilt.isMetadataVerified;
      candidate.versionPenalty = rebuilt.versionPenalty;
      candidate.lrclibRecord = full;
      return { lyrics: rebuilt.lyrics, transientError: false };
    }
  }

  return { lyrics: null, transientError: false };
}

function buildSessionCacheKey(
  videoId: string,
  query: NormalizedTrackQuery,
): string {
  return `${LYRICS_CACHE_VERSION}::${videoId}::${normalizeBasic(query.cleanedTitle)}::${normalizeBasic(query.primaryArtist)}`;
}

export function clearLyricsCacheForTrack(videoId: string): void {
  if (!videoId) return;
  const legacyPrefix = `${videoId}::`;
  const versionedPrefix = `${LYRICS_CACHE_VERSION}::${videoId}::`;
  for (const key of sessionCache.keys()) {
    if (
      key === videoId ||
      key.startsWith(legacyPrefix) ||
      key.startsWith(versionedPrefix)
    ) {
      sessionCache.delete(key);
    }
  }
  candidateStore.delete(videoId);
}

export async function fetchLyricsForTrack(
  videoId: string | null,
  title: string,
  artist: string,
  duration: number,
  album?: string,
): Promise<LyricsData> {
  const emptyResult: LyricsData = {
    videoId: videoId ?? "",
    source: "none",
    isWordSynced: false,
    wasTransliterated: false,
    lines: [],
  };

  if (!videoId || !title.trim()) {
    return emptyResult;
  }

  const query = normalizeTrackQuery(title, artist, album);
  if (!query.cleanedTitle) {
    return emptyResult;
  }

  const cacheKey = buildSessionCacheKey(videoId, query);
  const cached = sessionCache.get(cacheKey);
  if (
    cached &&
    cached.cacheVersion === LYRICS_CACHE_VERSION &&
    (cached.expiresAt === null || Date.now() < cached.expiresAt)
  ) {
    return cached.data;
  }
  if (cached) {
    sessionCache.delete(cacheKey);
  }

  const isEnglishMeta = isLikelyEnglishQuery(title, artist, album, query);
  const preferredId = getTrackCandidateId(videoId);

  let hadTransientError = false;
  let allCandidates: UnifiedCandidate[] = [];
  let lrclibInstrumental = false;
  let effectiveEnglishPriority = isEnglishMeta;

  if (isEnglishMeta) {
    // Stage 1 (English Primary): Query LyricsPlus (Apple Music) mirrors FIRST.
    // Never let a faster LRCLIB response short-circuit or overwrite an in-flight Apple lookup.
    const lpFirst = await fetchLyricsPlusCandidates(videoId, query, duration, true);
    allCandidates.push(...lpFirst.candidates);
    if (lpFirst.transientError) hadTransientError = true;

    // If any returned LyricsPlus hit contains Devanagari/Hinglish lyrics, switch back
    // to standard non-English priority so Hindi/Hinglish tracks keep full coverage.
    if (allCandidates.some((c) => candidateHasHinglishLyrics(c))) {
      effectiveEnglishPriority = false;
    }

    // Check if Stage 1 already yielded a verified, duration-safe Apple Word-Sync hit
    // (and no explicit Alt Sync override was chosen by the user for a different source).
    const verifiedAppleWord = effectiveEnglishPriority
      ? allCandidates.find((c) => {
          if (!isCandidateAppleWordSync(c) || !c.isMetadataVerified || !c.lyrics) {
            return false;
          }
          if (
            Number.isFinite(duration) &&
            duration > 0 &&
            c.candidateDuration > 0 &&
            Math.abs(duration - c.candidateDuration) > 6.0
          ) {
            return false;
          }
          return true;
        })
      : undefined;

    const userPrefersDifferentCandidate =
      preferredId !== null && preferredId !== verifiedAppleWord?.candidateId;

    // Stage 2 (Fallback 1): Run LRCLIB + SimpMusic only if LyricsPlus did NOT already
    // provide a verified, duration-safe Apple Word-Sync hit (or user picked Alt Sync).
    if (!verifiedAppleWord || userPrefersDifferentCandidate) {
      const [lrcSettled, smSettled] = await Promise.allSettled([
        fetchLrclibCandidates(videoId, query, duration),
        fetchSimpMusicCandidates(videoId, duration),
      ]);

      if (lrcSettled.status === "fulfilled") {
        allCandidates.push(...lrcSettled.value.candidates);
        if (lrcSettled.value.isInstrumental) lrclibInstrumental = true;
        if (lrcSettled.value.transientError) hadTransientError = true;
      } else {
        hadTransientError = true;
      }

      if (smSettled.status === "fulfilled") {
        allCandidates.push(...smSettled.value.candidates);
        if (smSettled.value.transientError) hadTransientError = true;
      } else {
        hadTransientError = true;
      }

      if (
        effectiveEnglishPriority &&
        allCandidates.some((c) => candidateHasHinglishLyrics(c))
      ) {
        effectiveEnglishPriority = false;
      }
    }
  } else {
    // Non-English / Hinglish: preserve existing parallel 3-branch waterfall exactly.
    const [lpSettled, lrcSettled, smSettled] = await Promise.allSettled([
      fetchLyricsPlusCandidates(videoId, query, duration, false),
      fetchLrclibCandidates(videoId, query, duration),
      fetchSimpMusicCandidates(videoId, duration),
    ]);

    if (lpSettled.status === "fulfilled") {
      allCandidates.push(...lpSettled.value.candidates);
      if (lpSettled.value.transientError) hadTransientError = true;
    } else {
      hadTransientError = true;
    }

    if (lrcSettled.status === "fulfilled") {
      allCandidates.push(...lrcSettled.value.candidates);
      if (lrcSettled.value.isInstrumental) lrclibInstrumental = true;
      if (lrcSettled.value.transientError) hadTransientError = true;
    } else {
      hadTransientError = true;
    }

    if (smSettled.status === "fulfilled") {
      allCandidates.push(...smSettled.value.candidates);
      if (smSettled.value.transientError) hadTransientError = true;
    } else {
      hadTransientError = true;
    }
  }

  // Canonical-artist retry on LyricsPlus: if LyricsPlus returned no word-sync hit
  // because of dotted/abbreviated spelling (e.g., "Wish" vs "W.i.S.H."), retry once
  // using the verified LRCLIB candidate's exact artist spelling to unlock word-sync.
  const hasLpWordHit = effectiveEnglishPriority
    ? allCandidates.some((c) => isCandidateAppleWordSync(c))
    : allCandidates.some((c) => c.tier === "lyricsplus-word");
  if (!hasLpWordHit) {
    const verifiedLrc = allCandidates.find(
      (c) =>
        c.candidateId.startsWith("lrc:") &&
        c.isMetadataVerified &&
        typeof c.matchedArtist === "string" &&
        c.matchedArtist.trim().length > 0 &&
        c.matchedArtist.trim().toLowerCase() !== query.primaryArtist.trim().toLowerCase(),
    );
    if (verifiedLrc?.matchedArtist) {
      const canonicalArtist = splitArtists(verifiedLrc.matchedArtist)[0] ?? verifiedLrc.matchedArtist.trim();
      const canonicalQuery: NormalizedTrackQuery = {
        ...query,
        primaryArtist: canonicalArtist,
      };
      try {
        const retryRes = await fetchLyricsPlusCandidates(
          videoId,
          canonicalQuery,
          duration,
          effectiveEnglishPriority,
        );
        if (retryRes.candidates.length > 0) {
          allCandidates.push(...retryRes.candidates);
        }
        if (retryRes.transientError) hadTransientError = true;
      } catch {
        hadTransientError = true;
      }
    }
  }

  if (allCandidates.length === 0 && lrclibInstrumental) {
    const instrumentalResult: LyricsData = {
      videoId,
      source: "none",
      isWordSynced: false,
      wasTransliterated: false,
      isInstrumental: true,
      lines: [],
    };
    sessionCache.set(cacheKey, {
      data: instrumentalResult,
      expiresAt: null,
      cacheVersion: LYRICS_CACHE_VERSION,
    });
    candidateStore.delete(videoId);
    return instrumentalResult;
  }

  // Apply cross-lyric fingerprint + duration sanity guard on unannotated LyricsPlus hits.
  const verifiedPool = applyCrossLyricGuard(
    deduplicateUnifiedCandidates(allCandidates),
    duration,
  );
  const ranked = verifiedPool.sort((a, b) => {
    const scoreDiff =
      scoreUnifiedCandidate(b, duration, effectiveEnglishPriority) -
      scoreUnifiedCandidate(a, duration, effectiveEnglishPriority);
    if (scoreDiff !== 0) return scoreDiff;
    // Tie-breaker ONLY within same sync tier: prefer non-Devanagari/romanized
    return (a.hasDevanagari ? 1 : 0) - (b.hasDevanagari ? 1 : 0);
  });

  if (ranked.length === 0) {
    // Do NOT cache transient errors for 15s (cap at 2s so next retry succeeds quickly).
    const ttl = hadTransientError ? TRANSIENT_MISS_TTL_MS : MISS_CACHE_TTL_MS;
    sessionCache.set(cacheKey, {
      data: emptyResult,
      expiresAt: Date.now() + ttl,
      cacheVersion: LYRICS_CACHE_VERSION,
    });
    candidateStore.delete(videoId);
    if (hadTransientError) {
      console.warn("[vybr-lyrics] Track miss coincided with transient API errors:", videoId);
    }
    return emptyResult;
  }

  let startIndex = 0;
  if (preferredId !== null) {
    const found = ranked.findIndex((c) => c.candidateId === preferredId);
    if (found !== -1) startIndex = found;
  }

  const order: number[] = [startIndex];
  for (let i = 0; i < ranked.length; i += 1) {
    if (i !== startIndex) order.push(i);
  }

  for (const idx of order) {
    const cand = ranked[idx];
    const resolved = await resolveCandidateLyrics(videoId, cand, duration, query);
    if (resolved.transientError) {
      hadTransientError = true;
      continue;
    }
    if (resolved.lyrics) {
      const mismatchSec = computeMismatchSec(duration, cand.candidateDuration);
      const deltaSec = computeDurationDeltaSec(duration, cand.candidateDuration);
      candidateStore.set(videoId, {
        candidates: ranked,
        currentIndex: idx,
        durationMismatchSec: mismatchSec,
        durationDeltaSec: deltaSec,
        query,
      });
      sessionCache.set(cacheKey, {
        data: resolved.lyrics,
        expiresAt: null,
        cacheVersion: LYRICS_CACHE_VERSION,
      });
      return resolved.lyrics;
    }
  }

  const ttl = hadTransientError ? TRANSIENT_MISS_TTL_MS : MISS_CACHE_TTL_MS;
  sessionCache.set(cacheKey, {
    data: emptyResult,
    expiresAt: Date.now() + ttl,
    cacheVersion: LYRICS_CACHE_VERSION,
  });
  candidateStore.delete(videoId);
  return emptyResult;
}

export function getLyricsCandidateInfo(videoId: string | null): {
  count: number;
  currentIndex: number;
} {
  if (!videoId) return { count: 0, currentIndex: 0 };
  const entry = candidateStore.get(videoId);
  if (!entry || entry.candidates.length === 0) {
    return { count: 0, currentIndex: 0 };
  }
  return { count: entry.candidates.length, currentIndex: entry.currentIndex };
}

export function getLyricsProviderLabel(videoId: string | null): string {
  if (!videoId) return "None";
  const entry = candidateStore.get(videoId);
  if (!entry || entry.candidates.length === 0) return "None";
  return entry.candidates[entry.currentIndex]?.providerLabel ?? "None";
}

export function getDurationMismatchSec(videoId: string | null): number {
  if (!videoId) return 0;
  return candidateStore.get(videoId)?.durationMismatchSec ?? 0;
}

export function getDurationDeltaSec(videoId: string | null): number | null {
  if (!videoId) return null;
  return candidateStore.get(videoId)?.durationDeltaSec ?? null;
}

export function getLyricsMatchInfo(videoId: string | null): LyricsMatchInfo | null {
  if (!videoId) return null;
  const entry = candidateStore.get(videoId);
  if (!entry || entry.candidates.length === 0) return null;
  const active = entry.candidates[entry.currentIndex];
  if (!active) return null;

  return {
    providerLabel: active.providerLabel,
    matchedTitle: active.matchedTitle,
    matchedArtist: active.matchedArtist,
    matchedDuration: active.candidateDuration > 0 ? active.candidateDuration : undefined,
    durationMismatchSec: entry.durationMismatchSec,
    isWordSynced: active.lyrics?.isWordSynced ?? active.tier !== "line",
  };
}

export async function cycleLyricsCandidate(
  videoId: string,
  duration: number,
): Promise<LyricsData | null> {
  const entry = candidateStore.get(videoId);
  if (!entry || entry.candidates.length <= 1) {
    return null;
  }

  const total = entry.candidates.length;
  for (let step = 1; step < total; step += 1) {
    const nextIndex = (entry.currentIndex + step) % total;
    const candidate = entry.candidates[nextIndex];
    const resolved = await resolveCandidateLyrics(videoId, candidate, duration, entry.query);
    if (resolved.lyrics) {
      entry.currentIndex = nextIndex;
      entry.durationMismatchSec = computeMismatchSec(
        duration,
        candidate.candidateDuration,
      );
      entry.durationDeltaSec = computeDurationDeltaSec(
        duration,
        candidate.candidateDuration,
      );
      setTrackCandidateId(videoId, candidate.candidateId);
      sessionCache.set(buildSessionCacheKey(videoId, entry.query), {
        data: resolved.lyrics,
        expiresAt: null,
        cacheVersion: LYRICS_CACHE_VERSION,
      });
      return resolved.lyrics;
    }
  }

  return null;
}

/**
 * Overlap-safe, zero-flicker binary-search resolver for fast songs & ad-libs.
 */
export function resolveActiveIndices(
  lines: LyricLine[],
  currentTime: number,
): { activeLineIndex: number; activeWordIndex: number } {
  const count = lines.length;
  if (count === 0 || !Number.isFinite(currentTime)) {
    return { activeLineIndex: -1, activeWordIndex: -1 };
  }

  if (currentTime < lines[0].startTime) {
    return { activeLineIndex: -1, activeWordIndex: -1 };
  }

  let low = 0;
  let high = count - 1;
  let candidate = -1;

  while (low <= high) {
    const mid = (low + high) >> 1;
    if (lines[mid].startTime <= currentTime) {
      candidate = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  if (candidate === -1) {
    return { activeLineIndex: -1, activeWordIndex: -1 };
  }

  const isLast = candidate === count - 1;
  const nextGap = isLast
    ? Infinity
    : lines[candidate + 1].startTime - lines[candidate].endTime;
  const grace = isLast || nextGap >= 0.25 ? 0.08 : 0;

  let activeIdx = -1;
  if (currentTime <= lines[candidate].endTime + grace) {
    activeIdx = candidate;
  } else {
    const floor = Math.max(0, candidate - 3);
    for (let j = candidate - 1; j >= floor; j -= 1) {
      if (lines[j].startTime <= currentTime && currentTime <= lines[j].endTime) {
        activeIdx = j;
        break;
      }
    }
  }

  if (activeIdx === -1) {
    return { activeLineIndex: -1, activeWordIndex: -1 };
  }

  const words = lines[activeIdx].words;
  if (words.length === 0) {
    return { activeLineIndex: activeIdx, activeWordIndex: -1 };
  }

  if (currentTime < words[0].startTime) {
    return { activeLineIndex: activeIdx, activeWordIndex: 0 };
  }

  let wLow = 0;
  let wHigh = words.length - 1;
  let wCandidate = words.length - 1;

  while (wLow <= wHigh) {
    const mid = (wLow + wHigh) >> 1;
    if (words[mid].startTime <= currentTime) {
      wCandidate = mid;
      wLow = mid + 1;
    } else {
      wHigh = mid - 1;
    }
  }

  return { activeLineIndex: activeIdx, activeWordIndex: wCandidate };
}
