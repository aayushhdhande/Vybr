export type CanonicalIconId =
  | "heart"
  | "brokenHeart"
  | "eyes"
  | "moon"
  | "stars"
  | "sun"
  | "fire"
  | "rain"
  | "lightning"
  | "road"
  | "car"
  | "night"
  | "tears"
  | "clock"
  | "music"
  | "crown"
  | "wings"
  | "flower"
  | "cloud"
  | "ocean"
  | "home"
  | "hand"
  | "phone"
  | "world"
  | "smile"
  | "dream"
  | "diamond"
  | "lock"
  | "wind"
  | "skull"
  | "teeth"
  | "lips";

export interface IconGraphicSpec {
  paths?: string[];
  circles?: Array<{ cx: number; cy: number; r: number }>;
  lines?: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  polylines?: string[];
}

/**
 * Minimalist monochrome outlined SVG geometry designed for viewBox="0 0 24 24",
 * fill="none", stroke="currentColor", strokeWidth="2.1", round caps/joins.
 */
export const ICON_GRAPHICS: Record<CanonicalIconId, IconGraphicSpec> = {
  heart: {
    paths: [
      "M19.5 12.6L12 20l-7.5-7.4A5 5 0 0 1 11.6 5.5L12 6l.4-.5a5 5 0 0 1 7.1 7.1z",
    ],
  },
  brokenHeart: {
    paths: [
      "M19.5 12.6L12 20l-7.5-7.4A5 5 0 0 1 11.6 5.5L12 6l.4-.5a5 5 0 0 1 7.1 7.1z",
    ],
    polylines: ["12 6 10.5 10 13.5 13 11.5 18.5"],
  },
  eyes: {
    paths: [
      "M2.2 12S5.8 6 12 6s9.8 6 9.8 6-3.6 6-9.8 6-9.8-6-9.8-6z",
    ],
    circles: [{ cx: 12, cy: 12, r: 2.8 }],
  },
  moon: {
    paths: ["M20 14.8A8.4 8.4 0 0 1 9.2 4a8.4 8.4 0 1 0 10.8 10.8z"],
  },
  stars: {
    paths: [
      "M12 3.2l2.1 5.1 5.4.5-4.1 3.6 1.2 5.3L12 14.9l-4.6 2.8 1.2-5.3-4.1-3.6 5.4-.5z",
    ],
  },
  sun: {
    circles: [{ cx: 12, cy: 12, r: 4 }],
    lines: [
      { x1: 12, y1: 2.5, x2: 12, y2: 5 },
      { x1: 12, y1: 19, x2: 12, y2: 21.5 },
      { x1: 2.5, y1: 12, x2: 5, y2: 12 },
      { x1: 19, y1: 12, x2: 21.5, y2: 12 },
      { x1: 5.3, y1: 5.3, x2: 7.1, y2: 7.1 },
      { x1: 16.9, y1: 16.9, x2: 18.7, y2: 18.7 },
      { x1: 5.3, y1: 18.7, x2: 7.1, y2: 16.9 },
      { x1: 16.9, y1: 7.1, x2: 18.7, y2: 5.3 },
    ],
  },
  fire: {
    paths: [
      "M12.2 2.8c.5 3.4 4.8 5.2 4.8 10a5.4 5.4 0 0 1-10.8 0c0-2.6 1.6-4.8 3.2-6-.1 1.6.6 2.7 1.7 3 .4-2.5.4-4.9 1.1-7z",
    ],
  },
  rain: {
    paths: [
      "M6.5 14h11a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 8.2 6 3.5 3.5 0 0 0 6.5 14z",
    ],
    lines: [
      { x1: 8.5, y1: 17, x2: 7.5, y2: 20.5 },
      { x1: 12.5, y1: 17, x2: 11.5, y2: 20.5 },
      { x1: 16.5, y1: 17, x2: 15.5, y2: 20.5 },
    ],
  },
  lightning: {
    polylines: ["13.5 2.5 5 13 11.5 13 10.5 21.5 19 11 12.5 11 13.5 2.5"],
  },
  road: {
    lines: [
      { x1: 4.5, y1: 20.5, x2: 9, y2: 3.5 },
      { x1: 19.5, y1: 20.5, x2: 15, y2: 3.5 },
      { x1: 12, y1: 5.2, x2: 12, y2: 7.8 },
      { x1: 12, y1: 11, x2: 12, y2: 13.8 },
      { x1: 12, y1: 17, x2: 12, y2: 20 },
    ],
  },
  car: {
    paths: ["M4.5 14l1.8-5.2A2 2 0 0 1 8.2 7.5h7.6a2 2 0 0 1 1.9 1.3L19.5 14"],
    polylines: ["3.5 14 20.5 14 20.5 17.5 18 17.5", "6 17.5 3.5 17.5 3.5 14"],
    circles: [
      { cx: 7.8, cy: 17.5, r: 1.9 },
      { cx: 16.2, cy: 17.5, r: 1.9 },
    ],
    lines: [{ x1: 9.8, y1: 17.5, x2: 14.2, y2: 17.5 }],
  },
  night: {
    paths: ["M18.2 14.8A7.5 7.5 0 0 1 9.2 5.8a7.5 7.5 0 1 0 9 9z"],
    lines: [
      { x1: 16.5, y1: 4.5, x2: 16.5, y2: 7.5 },
      { x1: 15, y1: 6, x2: 18, y2: 6 },
      { x1: 20.2, y1: 9, x2: 20.2, y2: 11 },
      { x1: 19.2, y1: 10, x2: 21.2, y2: 10 },
    ],
  },
  tears: {
    paths: [
      "M12 3.2c0 0-6.2 6.8-6.2 11.3a6.2 6.2 0 0 0 12.4 0C18.2 10 12 3.2 12 3.2z",
    ],
  },
  clock: {
    circles: [{ cx: 12, cy: 12, r: 8.5 }],
    polylines: ["12 7.2 12 12 15.6 14"],
  },
  music: {
    paths: ["M9.5 17.5V6l9.5-2v11.5"],
    circles: [
      { cx: 7, cy: 17.5, r: 2.5 },
      { cx: 16.5, cy: 15.5, r: 2.5 },
    ],
  },
  crown: {
    polylines: ["3.5 17.5 5 8 9.5 12 12 6 14.5 12 19 8 20.5 17.5 3.5 17.5"],
  },
  wings: {
    paths: [
      "M12 13.5c-2.2-4.8-6-7.2-9-6.5 1.2 4.6 3.5 8 9 9.5",
      "M12 13.5c2.2-4.8 6-7.2 9-6.5-1.2 4.6-3.5 8-9 9.5",
    ],
  },
  flower: {
    circles: [{ cx: 12, cy: 10.5, r: 2.2 }],
    paths: [
      "M12 3.8a2.5 2.5 0 0 1 2.2 3.8 2.5 2.5 0 0 1 3.1 3.2 2.5 2.5 0 0 1-2.5 3.8 2.5 2.5 0 0 1-5.6 0 2.5 2.5 0 0 1-2.5-3.8 2.5 2.5 0 0 1 3.1-3.2A2.5 2.5 0 0 1 12 3.8z",
    ],
    lines: [{ x1: 12, y1: 16, x2: 12, y2: 21 }],
  },
  cloud: {
    paths: [
      "M6.5 17.5h11a3.8 3.8 0 0 0 .5-7.6 5.4 5.4 0 0 0-10.3-1A3.8 3.8 0 0 0 6.5 17.5z",
    ],
  },
  ocean: {
    paths: [
      "M3 9c2.2-2.2 4.3-2.2 6.5 0s4.3 2.2 6.5 0 3.3-2 5-.6",
      "M3 15c2.2-2.2 4.3-2.2 6.5 0s4.3 2.2 6.5 0 3.3-2 5-.6",
    ],
  },
  home: {
    polylines: ["3.5 11.2 12 4 20.5 11.2", "6 9.2 6 20 18 20 18 9.2"],
    paths: ["M10 20v-5h4v5"],
  },
  hand: {
    paths: [
      "M8.5 13V6.8a1.2 1.2 0 1 1 2.4 0V11m0-5.4a1.2 1.2 0 1 1 2.4 0V11m0-4.2a1.2 1.2 0 1 1 2.4 0v5.7a6 6 0 0 1-6 6h-.6a5.4 5.4 0 0 1-5-3.4l-1.5-3.6a1.3 1.3 0 0 1 2.3-1.2L8.5 13z",
    ],
  },
  phone: {
    paths: [
      "M6.5 4.2l3.1 3.6-1.8 2a12.5 12.5 0 0 0 6.4 6.4l2-1.8 3.6 3.1a2 2 0 0 1 .1 2.9l-1.4 1.3c-1.1 1-2.8 1.2-4.2.5A18 18 0 0 1 3.8 11.7c-.7-1.4-.5-3.1.5-4.2l1.3-1.4a2 2 0 0 1 2.9.1z",
    ],
  },
  world: {
    circles: [{ cx: 12, cy: 12, r: 8.5 }],
    paths: [
      "M12 3.5c2.7 2.5 4 5.3 4 8.5s-1.3 6-4 8.5c-2.7-2.5-4-5.3-4-8.5s1.3-6 4-8.5z",
    ],
    lines: [
      { x1: 3.8, y1: 12, x2: 20.2, y2: 12 },
      { x1: 5.2, y1: 8, x2: 18.8, y2: 8 },
      { x1: 5.2, y1: 16, x2: 18.8, y2: 16 },
    ],
  },
  smile: {
    circles: [{ cx: 12, cy: 12, r: 8.5 }],
    paths: ["M8.2 14.3a4.6 4.6 0 0 0 7.6 0"],
    lines: [
      { x1: 9, y1: 9.5, x2: 9.05, y2: 9.5 },
      { x1: 15, y1: 9.5, x2: 15.05, y2: 9.5 },
    ],
  },
  dream: {
    paths: [
      "M6.5 14h10a3.3 3.3 0 0 0 .4-6.6 4.7 4.7 0 0 0-9-.9 3.3 3.3 0 0 0-1.4 7.5z",
    ],
    circles: [
      { cx: 7, cy: 18, r: 1.3 },
      { cx: 4.5, cy: 20.5, r: 0.7 },
    ],
  },
  diamond: {
    polylines: [
      "6.5 5 17.5 5 21 9.8 12 20 3 9.8 6.5 5",
      "3 9.8 21 9.8",
      "8.5 5 10 9.8 12 20 14 9.8 15.5 5",
    ],
  },
  lock: {
    paths: [
      "M6.5 11h11a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 18.5v-6A1.5 1.5 0 0 1 6.5 11z",
      "M8.2 11V8a3.8 3.8 0 0 1 7.6 0v3",
    ],
    lines: [{ x1: 12, y1: 14.6, x2: 12, y2: 16.8 }],
  },
  wind: {
    paths: [
      "M3 9h12.2a2.4 2.4 0 1 0-2.3-3",
      "M3 13h15a2.6 2.6 0 1 1-2.5 3.3",
      "M3 17h7.5",
    ],
  },
  skull: {
    paths: [
      "M12 3.5a7.2 7.2 0 0 0-5.2 12.2V19a1.5 1.5 0 0 0 1.5 1.5h7.4a1.5 1.5 0 0 0 1.5-1.5v-3.3A7.2 7.2 0 0 0 12 3.5z",
    ],
    circles: [
      { cx: 9.4, cy: 11.4, r: 1.3 },
      { cx: 14.6, cy: 11.4, r: 1.3 },
    ],
    lines: [
      { x1: 10.5, y1: 17.5, x2: 10.5, y2: 20.2 },
      { x1: 13.5, y1: 17.5, x2: 13.5, y2: 20.2 },
    ],
  },
  teeth: {
    paths: [
      "M4 9.2c0-2.2 1.8-3.7 4-3.7 1.6 0 2.8.8 4 .8s2.4-.8 4-.8c2.2 0 4 1.5 4 3.7v4.6a4.7 4.7 0 0 1-4.7 4.7H8.7A4.7 4.7 0 0 1 4 13.8V9.2z",
    ],
    lines: [
      { x1: 4.3, y1: 12, x2: 19.7, y2: 12 },
      { x1: 9.2, y1: 6, x2: 9.2, y2: 18 },
      { x1: 14.8, y1: 6, x2: 14.8, y2: 18 },
    ],
  },
  lips: {
    paths: [
      "M2.8 12c2.5-2.8 5.2-4.2 7.4-3.2.8.4 1.3.9 1.8.9s1-.5 1.8-.9c2.2-1 4.9.4 7.4 3.2-2.6 3.5-5.8 5.3-9.2 5.3S5.4 15.5 2.8 12z",
      "M3.5 12c2.6.9 5.5 1.2 8.5 1.2s5.9-.3 8.5-1.2",
    ],
  },
};

const ICON_KEYWORDS: ReadonlyArray<[CanonicalIconId, readonly string[]]> = [
  ["heart", ["heart", "hearts", "love", "dil", "ishq", "pyaar", "pyar", "mohabbat", "dhadkan"]],
  ["brokenHeart", ["broken", "heartbreak", "shatter", "shattered", "toota", "tuta"]],
  ["eyes", ["eye", "eyes", "look", "gaze", "aankh", "aankhen", "ankhen", "naina", "nain", "nazar"]],
  ["moon", ["moon", "moonlight", "lunar", "chaand", "chand", "chandni"]],
  ["stars", ["star", "stars", "starry", "sparkle", "taare", "tare", "sitare", "sitara"]],
  ["sun", ["sun", "sunlight", "sunrise", "morning", "suraj", "subah", "savera", "dhoop"]],
  ["fire", ["fire", "flame", "flames", "burn", "burning", "blaze", "aag", "shola", "jalna"]],
  ["rain", ["rain", "raining", "raindrop", "storm", "baarish", "barish", "barsaat", "boond"]],
  ["lightning", ["lightning", "thunder", "electric", "shock", "bijli", "toofan"]],
  ["road", ["road", "roads", "street", "highway", "path", "way", "raasta", "rasta", "raah", "safar", "manzil"]],
  ["car", ["car", "drive", "driving", "ride", "wheels", "speed", "gaadi", "gadi"]],
  ["night", ["night", "midnight", "dark", "darkness", "raat", "raatein", "andhera", "shaam"]],
  ["tears", ["tear", "tears", "cry", "crying", "weep", "aansu", "ansu", "rona", "roya"]],
  ["clock", ["time", "clock", "hour", "hours", "second", "wait", "waqt", "wakt", "samay", "pal"]],
  ["music", ["music", "song", "melody", "rhythm", "beat", "sing", "gaana", "gana", "dhun", "geet", "sangeet"]],
  ["crown", ["crown", "king", "queen", "royal", "throne", "raja", "rani", "badshah"]],
  ["wings", ["wing", "wings", "fly", "flying", "angel", "bird", "pankh", "udna", "parinda"]],
  ["flower", ["flower", "rose", "bloom", "petal", "phool", "gulaab", "gulab"]],
  ["cloud", ["cloud", "clouds", "sky", "heaven", "baadal", "badal", "aasmaan", "asmaan"]],
  ["ocean", ["ocean", "sea", "wave", "waves", "water", "drown", "samundar", "sagar", "lehrein", "paani"]],
  ["home", ["home", "house", "door", "room", "ghar", "makaan"]],
  ["hand", ["hand", "hands", "hold", "touch", "haath", "hath"]],
  ["phone", ["phone", "call", "calling", "ring", "text", "message"]],
  ["world", ["world", "earth", "globe", "planet", "duniya", "jahaan", "jahan"]],
  ["smile", ["smile", "laugh", "happy", "joy", "hasi", "hansi", "muskaan", "khushi"]],
  ["dream", ["dream", "dreams", "dreaming", "sleep", "khwaab", "khwab", "sapna", "sapne", "neend"]],
  ["diamond", ["diamond", "shine", "shining", "gold", "jewel", "heera", "chamak", "sona"]],
  ["lock", ["lock", "locked", "key", "secret", "taala", "chaabi", "raaz"]],
  ["wind", ["wind", "breeze", "air", "breath", "breathe", "hawa", "saans", "saansein"]],
  ["skull", ["skull", "dead", "death", "die", "dying", "maut", "zeher", "poison"]],
  ["teeth", ["teeth", "tooth", "bite", "biting", "fangs"]],
  ["lips", ["lips", "kiss", "kissing", "whisper", "honth", "lab"]],
];

const KEYWORD_TO_ICON = new Map<string, CanonicalIconId>();
for (const [iconId, keywords] of ICON_KEYWORDS) {
  for (const kw of keywords) {
    KEYWORD_TO_ICON.set(kw, iconId);
  }
}

function normalizeToken(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "")
    .replace(/(?:'|’)s$/, "");
}

export function resolveWordIcon(
  wordText: string,
  explicitIconKey?: string,
): CanonicalIconId | null {
  if (explicitIconKey) {
    const normalizedKey = normalizeToken(explicitIconKey);
    const explicitHit = KEYWORD_TO_ICON.get(normalizedKey);
    if (explicitHit) return explicitHit;
    if (explicitIconKey in ICON_GRAPHICS) {
      return explicitIconKey as CanonicalIconId;
    }
  }

  const normalizedWord = normalizeToken(wordText);
  if (!normalizedWord) return null;
  return KEYWORD_TO_ICON.get(normalizedWord) ?? null;
}

const MINOR_CONNECTOR_WORDS = new Set<string>([
  // English connectors & pronouns
  "a", "an", "the", "and", "or", "but", "in", "on", "at", "to", "of", "for", "by", "with", "from",
  "is", "am", "are", "was", "were", "be", "been", "being", "it", "its", "my", "me", "i", "u", "ur",
  "we", "us", "he", "him", "his", "she", "her", "they", "them", "our", "your", "this", "that",
  "these", "those", "so", "if", "as", "no", "not", "do", "does", "did", "can", "could", "would",
  "should", "will", "just", "all", "one", "out", "up", "down", "now", "then", "when", "what",
  "who", "why", "how", "where", "here", "there", "very", "too", "also", "even", "only", "still",
  "like", "get", "got", "let", "oh", "ah", "uh", "yo",
  // English lyric contractions & fillers
  "don't", "didn't", "won't", "can't", "couldn't", "wouldn't", "shouldn't",
  "i'm", "you're", "we're", "they're", "he's", "she's", "it's", "that's", "there's",
  "i'll", "you'll", "we'll", "i've", "you've", "ain't",
  "wanna", "gonna", "gotta", "tryna", "kinda", "sorta", "outta", "lemme", "imma",
  "yeah", "yea", "yep", "nah", "nope", "ooh", "ohh", "ahh", "uhh", "hmm", "hm", "la", "da", "ya",
  // Hinglish / Urdu / Punjabi connectors
  "ye", "yeh", "wo", "woh", "voh", "hai", "hain", "ho", "hu", "hoon", "hun", "tha", "thi", "the",
  "ka", "ki", "ke", "ko", "se", "pe", "par", "mein", "main", "mai", "me", "aur", "bhi", "toh",
  "jo", "jab", "tab", "ab", "kab", "na", "nahi", "nahin", "mat", "tu", "tum", "tera", "teri",
  "tere", "mera", "meri", "mere", "hum", "humara", "humari", "aap", "koi", "kuch", "sab", "yahi",
  "wahi", "yahan", "wahan", "kahan", "jahan", "kyun", "kya", "kaise", "kiya", "kar", "karo", "karta",
  "karti", "raha", "rahi", "rahe", "hua", "hui", "hue", "bas", "hi", "phir", "fir", "agar", "magar",
  "ek", "do", "bina", "mm", "mmm", "hmm", "hmmm", "ooh", "woah", "whoa", "ay", "aye", "ey",
]);

function normalizeEmojiToken(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/^[^a-z0-9'’]+|[^a-z0-9'’]+$/g, "")
    .replace(/[’]/g, "'")
    .replace(/'s$/, "");

  if (!cleaned) return "";

  // Convert informal dropped-g lyric endings: fallin' -> falling
  if (cleaned.endsWith("in'") && cleaned.length >= 5) {
    return `${cleaned.slice(0, -1)}g`;
  }

  return DROPPED_G_SLANG_MAP.get(cleaned) ?? cleaned;
}

const DROPPED_G_SLANG_MAP = new Map<string, string>([
  ["fallin", "falling"],
  ["cryin", "crying"],
  ["burnin", "burning"],
  ["dancin", "dancing"],
  ["lovin", "loving"],
  ["shinin", "shining"],
  ["runnin", "running"],
  ["flyin", "flying"],
  ["ridin", "riding"],
  ["drivin", "driving"],
  ["bleedin", "bleeding"],
  ["screamin", "screaming"],
  ["dreamin", "dreaming"],
  ["fightin", "fighting"],
  ["waitin", "waiting"],
  ["breakin", "breaking"],
  ["chasin", "chasing"],
  ["fadin", "fading"],
  ["rollin", "rolling"],
  ["vibin", "vibing"],
  ["glowin", "glowing"],
  ["hurtin", "hurting"],
  ["missin", "missing"],
  ["kissin", "kissing"],
  ["feelin", "feeling"],
  ["breathin", "breathing"],
  ["drownin", "drowning"],
  ["spinnin", "spinning"],
  ["trippin", "tripping"],
  ["singin", "singing"],
  ["drinkin", "drinking"],
  ["smokin", "smoking"],
  ["floatin", "floating"],
  ["shakin", "shaking"],
  ["callin", "calling"],
  ["lookin", "looking"],
  ["watchin", "watching"],
  ["thinkin", "thinking"],
  ["sleepin", "sleeping"],
  ["wakin", "waking"],
  ["dyin", "dying"],
  ["lyin", "lying"],
  ["hidin", "hiding"],
  ["holdin", "holding"],
  ["touchin", "touching"],
  ["walkin", "walking"],
  ["talkin", "talking"],
  ["playin", "playing"],
  ["stayin", "staying"],
  ["prayin", "praying"],
  ["swimin", "swimming"],
  ["jumpin", "jumping"],
  ["climbin", "climbing"],
]);

export function isMinorConnectorWord(wordText: string): boolean {
  const normalized = normalizeEmojiToken(wordText);
  if (!normalized) return false;
  return MINOR_CONNECTOR_WORDS.has(normalized);
}

interface EmojiEntry {
  emoji: string;
  tier: 1 | 2;
}

// Tuple: [emoji, tier (2 = vivid/concrete, 1 = softer mood/abstract), keywords[]]
const EMOJI_GROUPS: ReadonlyArray<[string, 1 | 2, readonly string[]]> = [
  // === 1. Love, Romance, Heartbreak & Devotion ===
  ["❤️‍🔥", 2, ["heart", "hearts", "passion", "desire", "craving", "dil", "ishq", "pyaar", "pyar", "mohabbat", "muhabbat", "aashiqui", "aashiq", "fitoor", "arzoo", "rishta", "tadap", "chah"]],
  ["❤️", 2, ["love", "romance", "romantic", "soulmate", "sweetheart", "darling", "baby", "babe", "honey", "adore", "chahat", "mehboob", "mehbooba", "sanam", "jaan", "jaanam", "jaanu", "piya", "balma", "mahi", "mahiya", "heeriye", "soniye", "channa", "dholna", "sohna", "sohni", "saajan", "sajna", "sajni", "saath"]],
  ["💓", 2, ["heartbeat", "pulse", "thump", "dhadkan", "dharkan", "nabz"]],
  ["💔", 2, ["heartbreak", "heartbroken", "broken", "breakup", "betray", "betrayal", "cheat", "cheated", "bewafa", "dhokha", "judaai", "judai", "firaaq", "toota", "tuta", "tootna", "zakhm", "dard", "pain", "hurt", "ache", "bleed", "bleeding", "wound", "bruise", "scar", "scars", "chot"]],
  ["🫶", 2, ["crush", "blush", "sharm", "haya", "cherish", "devotion", "humsafar", "humnava", "yaar", "yaara", "dost", "yaari"]],
  ["🫂", 2, ["hug", "hugs", "embrace", "cuddle", "gale", "baahon", "hold"]],
  ["💋", 2, ["kiss", "kisses", "kissing", "lips", "lip", "honth", "lab", "smooch", "moan"]],
  ["💍", 2, ["wedding", "bride", "groom", "propose", "married", "marry", "shaadi", "nikah"]],
  ["😭", 2, ["cry", "cries", "crying", "tear", "tears", "sob", "sobbing", "weep", "weeping", "aansu", "ansu", "rona", "roya", "roye"]],
  ["🥀", 2, ["lonely", "alone", "sad", "heartache", "depressed", "akela", "tanha", "tanhai", "udaas", "gham", "wither", "fade", "fading", "distance", "apart", "doori", "faasle", "alvida", "goodbye", "farewell"]],
  ["🩹", 2, ["heal", "healing", "cure", "remedy", "marham", "dawa", "bandage"]],
  ["💭", 1, ["miss", "missing", "memory", "memories", "nostalgia", "yaad", "yaadein", "intezaar", "intezar", "thought", "thoughts", "khayal", "zikr", "fikr", "regret", "afsos", "tamanna", "hasrat"]],
  ["🤞", 2, ["promise", "vow", "trust", "loyal", "loyalty", "swear", "vaada", "wada", "bharosa", "wafa", "hope", "faith", "wish"]],
  ["🙏", 2, ["sorry", "forgive", "maafi", "pray", "prayer", "dua", "ibadat", "sajda", "khuda", "rab", "rabba", "god", "blessed", "bless"]],
  ["😒", 1, ["jealous", "jealousy", "envy", "envious", "jalan", "bitter"]],
  ["😤", 1, ["angry", "rage", "fury", "furious", "gussa", "junoon", "zid", "zidd", "ziddi"]],
  ["🌀", 2, ["crazy", "mad", "madness", "psycho", "insane", "obsession", "obsessed", "dizzy", "vertigo", "spiral", "chaos", "pagal", "paagal", "deewana", "deewani", "bechain", "bechaini"]],
  ["🕊️", 2, ["peace", "calm", "zen", "free", "freedom", "sukoon", "sukun", "qaraar", "shanti", "azaadi", "azaad", "dove", "bird", "birds", "parinda", "panchi", "kabootar", "wings", "wing", "pankh", "fly", "flies", "flying", "flight", "udna", "soar", "glide", "angel", "halo", "farishta", "feather", "feathers"]],
  ["✨", 1, ["soul", "rooh", "ruuh", "mann", "ehsaas", "jazbaat"]],
  ["🤫", 2, ["whisper", "whispers", "secret", "secrets", "raaz", "hush", "quiet", "silence", "silent", "khamosh", "khamoshi", "chup"]],
  ["🫣", 1, ["shy", "nervous", "sharam"]],
  ["🔥", 2, ["lust", "fire", "flame", "flames", "blaze", "burn", "burning", "embers", "inferno", "heat", "hot", "garam", "aag", "shola", "chingaari", "angaare", "jalna", "jale", "lit", "torch", "lava", "volcano", "wildfire"]],
  ["🥵", 2, ["sweat", "fever", "shiver", "shivering", "spicy", "chili", "pepper"]],
  ["🦋", 2, ["butterfly", "butterflies", "titli"]],

  // === 2. Dark, Gothic, Metal, Rock & Cinematic ===
  ["🦷", 2, ["teeth", "tooth", "bite", "biting", "fang", "fangs", "chew"]],
  ["☠️", 2, ["poison", "venom", "toxic", "acid", "zeher", "zahar"]],
  ["🩸", 2, ["blood", "bloody", "crimson", "scarlet", "khoon", "vein", "veins"]],
  ["🧛", 2, ["vampire", "dracula"]],
  ["😈", 2, ["devil", "demon", "satan", "evil", "wicked", "sin", "sinner", "cursed", "hell", "shaitaan", "shaitan", "menace"]],
  ["👻", 2, ["ghost", "phantom", "haunt", "haunted", "spirit", "poltergeist", "bhoot", "saaya", "saya", "parchhai", "parchaai"]],
  ["💀", 2, ["skull", "skeleton", "bone", "bones", "dead", "death", "die", "dying", "funeral", "maut", "kafan"]],
  ["⚰️", 2, ["coffin", "grave", "graveyard", "tomb", "qabr", "chita"]],
  ["🪦", 2, ["cemetery", "headstone", "epitaph"]],
  ["💣", 2, ["bomb", "grenade", "dynamite", "nuke", "explosive"]],
  ["💥", 2, ["explode", "explosion", "blast", "boom", "crash", "wreck", "collapse", "crumble", "dhamaka", "tabaahi", "barbaad", "smash", "shatter", "shattered"]],
  ["⚡", 2, ["lightning", "thunder", "electric", "electricity", "shock", "voltage", "static", "bolt", "spark", "sparks", "bijli", "toofan", "energy", "power", "force", "rush", "vibe", "vibes", "aura", "flex"]],
  ["⚔️", 2, ["war", "battle", "fight", "fighting", "soldier", "army", "clash", "jung", "ladai", "badla", "inteqaam", "dushman", "enemy"]],
  ["🥊", 2, ["punch", "knockout", "ko", "boxing", "brawl"]],
  ["🎯", 2, ["gun", "rifle", "trigger", "bullet", "bullets", "shot", "shots", "shoot", "reload", "bang", "goli", "bandook", "target", "aim", "sniper"]],
  ["🗡️", 2, ["knife", "blade", "dagger", "sword", "cut", "cuts", "slash", "khanjar", "talwar"]],
  ["🪓", 2, ["axe", "cleaver"]],
  ["🏹", 2, ["arrow", "bow", "teer", "shikaar", "shikaari", "hunt", "hunter"]],
  ["🛡️", 2, ["shield", "armor", "armour", "protect", "defend", "guard"]],
  ["⛓️", 2, ["chain", "chains", "handcuffs", "prison", "jail", "cell", "cage", "trap", "trapped", "zanjeer", "qaid", "pinjra", "captive", "bound"]],
  ["🪢", 2, ["rope", "noose", "knot", "dor", "rassi"]],
  ["🎭", 2, ["mask", "disguise", "fake", "pretend", "drama", "act", "acting", "naqaab", "fareb", "deceit"]],
  ["🤡", 2, ["clown", "joker", "circus", "fool"]],
  ["🤥", 2, ["liar", "lie", "lies", "lying", "jhooth", "jhoot", "myth"]],
  ["🐍", 2, ["snake", "snakes", "viper", "cobra", "python", "saanp"]],
  ["🕷️", 2, ["spider", "spiders", "tarantula"]],
  ["🕸️", 2, ["web", "webs", "cobweb"]],
  ["🦂", 2, ["scorpion", "sting"]],
  ["🦇", 2, ["bat", "bats"]],
  ["🐺", 2, ["wolf", "wolves", "werewolf", "beast", "monster", "bhediya", "howl", "savage", "wild"]],
  ["🦁", 2, ["lion", "lions", "tiger", "tigers", "panther", "sher", "roar"]],
  ["🐉", 2, ["dragon", "dragons"]],
  ["🦈", 2, ["shark", "sharks", "jaws"]],
  ["🦅", 2, ["eagle", "hawk", "falcon", "raven", "crow", "baaz"]],
  ["🦉", 2, ["owl", "owls"]],
  ["🚨", 2, ["siren", "alarm", "emergency", "danger", "khatra", "panic", "paranoia", "alert", "warning"]],
  ["🗣️", 2, ["scream", "screaming", "shout", "yell", "shor", "cheekh", "riot", "anarchy"]],
  ["😱", 2, ["fear", "scared", "afraid", "terror", "horror", "dahshat", "khauf", "darr", "nightmare", "choke", "suffocate"]],
  ["🕳️", 2, ["void", "abyss", "pit", "chasm", "deep", "shadow", "shadows", "silhouette"]],
  ["🪨", 2, ["ash", "ashes", "raakh", "stone", "rock", "patthar", "chattan", "heavy"]],
  ["🦠", 2, ["virus", "plague", "infection", "glitch", "bug", "error"]],
  ["📡", 2, ["radar", "signal", "satellite", "frequency"]],
  ["🔫", 2, ["pistol", "revolver"]],
  ["🔥", 2, ["rebel", "outlaw", "wanted", "kill", "killer", "murder", "assassin", "qatl", "qaatil"]],

  // === 3. Hip-Hop, Pop, Flex, Fame, Luxury & Nightlife ===
  ["👑", 2, ["crown", "king", "queen", "prince", "princess", "royal", "throne", "empire", "dynasty", "boss", "legend", "reign", "raja", "rani", "badshah", "shah", "sartaaj", "taaj", "sikandar", "nawab", "legacy"]],
  ["🐐", 2, ["goat", "greatest"]],
  ["📸", 2, ["famous", "fame", "celebrity", "paparazzi", "camera", "flash", "pose", "photo", "picture", "polaroid", "spotlight", "tasveer"]],
  ["🎬", 2, ["movie", "cinema", "film", "director", "scene", "stage", "show", "arena", "redcarpet", "runway", "parda"]],
  ["👗", 2, ["fashion", "vogue", "dress", "gown", "lehenga", "dupatta", "style", "diva"]],
  ["💅", 2, ["baddie", "slaying", "slay", "nakhra", "nakhre", "ada", "adayein"]],
  ["😎", 2, ["swag", "drip", "cool", "chill", "shades", "sunglasses", "chashma", "tashan", "iconic", "bold"]],
  ["🏆", 2, ["trophy", "champion", "champ", "winner", "win", "winning", "victory", "undefeated", "medal", "jeet", "rutba", "shaan", "proud", "comeback"]],
  ["💸", 2, ["money", "cash", "dollar", "dollars", "bills", "bands", "racks", "stacks", "check", "bank", "vault", "rich", "wealth", "wealthy", "millionaire", "billionaire", "paisa", "paise", "daulat", "rupaiya", "paid", "spend", "luxury", "grind", "hustle"]],
  ["🪙", 2, ["coin", "coins", "gold", "golden", "sona", "silver", "chaandi", "platinum"]],
  ["💎", 2, ["diamond", "diamonds", "jewel", "jewels", "ruby", "emerald", "pearl", "treasure", "heera", "moti", "chamak", "shine", "shining", "sparkle", "glitter", "dazzle", "crystal", "iced", "jalwa"]],
  ["⌚", 2, ["rolex", "rollie", "watch", "wristwatch", "timepiece", "ghadi"]],
  ["💯", 2, ["100", "hundred", "real", "asli", "facts", "score", "clutch", "cap", "opps"]],
  ["🎰", 2, ["jackpot", "casino"]],
  ["🃏", 2, ["poker", "card", "cards", "ace", "spade", "trump", "joker", "baazi"]],
  ["♟️", 2, ["chess", "checkmate", "pawn", "knight", "shatranj", "strategy", "puppet"]],
  ["🎲", 2, ["dice", "gamble", "gambling", "bet", "luck", "lucky", "fate", "destiny", "karma", "kismat", "taqdeer", "naseeb", "lakeer"]],
  ["🍷", 2, ["wine", "merlot", "jaam", "paimana", "maikhana", "saqi", "sharaab", "sharab", "nasha", "tipsy", "sip", "glass", "drink", "drinks", "drinking"]],
  ["🍾", 2, ["champagne", "celebrate", "toast", "bottle", "cheers"]],
  ["🥃", 2, ["whiskey", "whisky", "tequila", "vodka", "gin", "rum", "liquor", "peg", "bar", "pub"]],
  ["🍺", 2, ["beer", "beers", "ale", "pint"]],
  ["🍸", 2, ["cocktail", "martini", "mojito"]],
  ["😵‍💫", 2, ["drunk", "wasted", "hangover", "high", "bhang", "tripping", "trippy"]],
  ["💊", 2, ["pill", "pills", "dose", "addict", "addiction", "drug", "drugs", "potion", "elixir"]],
  ["☕", 2, ["coffee", "espresso", "latte", "cappuccino", "chai", "tea", "cafe"]],
  ["💨", 2, ["smoke", "smoking", "cigarette", "cigar", "blunt", "joint", "vape", "dhuaan", "dhua", "haze", "vapor", "speed", "fast", "dash"]],
  ["🪩", 2, ["disco", "party", "club", "nightclub", "rave", "festival", "concert", "crowd", "mehfil", "jashn", "dhamal", "hungama", "masti", "mast", "aish"]],
  ["💃", 2, ["dance", "dances", "dancing", "groove", "bounce", "twerk", "waltz", "salsa", "moonwalk", "naach", "raqs", "bhangra"]],
  ["🎉", 2, ["confetti", "celebration", "pataka", "shauk", "rangeen"]],
  ["🍬", 2, ["candy", "sugar", "sweet", "caramel", "toffee", "dessert"]],
  ["🍯", 2, ["honeybee", "nectar", "syrup"]],
  ["🍒", 2, ["cherry", "cherries", "berry"]],
  ["🍑", 2, ["peach", "peaches"]],
  ["🍓", 2, ["strawberry", "strawberries"]],
  ["🍋", 2, ["lemon", "lime", "sour", "citrus"]],
  ["🍎", 2, ["apple", "apples", "forbidden"]],
  ["🎂", 2, ["cake", "birthday", "frosting"]],
  ["🍫", 2, ["chocolate", "cocoa", "fudge"]],
  ["💄", 2, ["lipstick", "makeup", "gloss", "kaajal", "kajal", "bindi"]],
  ["🧴", 2, ["perfume", "scent", "fragrance", "cologne", "attar"]],
  ["💍", 2, ["jhumka", "choodi", "bangle", "payal", "ghungroo", "mehendi"]],
  ["💪", 2, ["strong", "strength", "taqat", "shakti", "himmat", "brave", "fearless", "josh", "gabru", "jatt"]],
  ["🏠", 2, ["pind", "gaon", "village"]],
  ["🏍️", 2, ["gedi"]],

  // === 4. Nature, Cosmos, Weather, Seasons & Elements ===
  ["☀️", 2, ["sun", "sunlight", "sunshine", "sunny", "morning", "noon", "suraj", "subah", "dhoop", "bhor", "dopahar", "garmi", "summer"]],
  ["🌅", 2, ["sunrise", "dawn", "goldenhour", "savera", "ujala", "wake", "awake", "waking", "jaagna"]],
  ["🌇", 2, ["sunset", "dusk", "twilight", "evening", "shaam", "horizon"]],
  ["🌃", 2, ["night", "nights", "midnight", "dark", "darkness", "gloom", "doom", "raat", "raatein", "andhera", "city", "downtown", "skyline"]],
  ["🌑", 2, ["eclipse", "newmoon", "pitchblack", "blackout"]],
  ["🌕", 2, ["fullmoon", "lunar"]],
  ["🌙", 2, ["moon", "moonlight", "crescent", "chaand", "chand", "chandni"]],
  ["✨", 2, ["star", "stars", "starry", "smile", "grin", "laugh", "giggle", "happy", "joy", "ecstatic", "hasi", "hansi", "muskaan", "khushi", "taare", "tare", "sitare", "sitara", "magic", "miracle", "bright", "glow", "glowing"]],
  ["🌠", 2, ["comet", "meteor", "shootingstar", "supernova"]],
  ["🌌", 2, ["galaxy", "nebula", "cosmos", "universe", "constellation", "space", "milkyway", "aurora", "orbit", "gravity", "falak", "anant", "infinity"]],
  ["🪐", 2, ["saturn", "planet", "planets", "mars", "asteroid"]],
  ["🌍", 2, ["world", "earth", "globe", "duniya", "jahaan", "jahan", "zameen", "dharti"]],
  ["☁️", 2, ["cloud", "clouds", "cloudy", "sky", "skies", "heaven", "paradise", "baadal", "badal", "ghata", "aasmaan", "asmaan", "gagan", "ambar", "jannat", "daydream"]],
  ["🌫️", 2, ["fog", "foggy", "mist", "misty", "kohra", "invisible"]],
  ["🌈", 2, ["rainbow", "indradhanush", "colorful", "colourful", "colors", "colours"]],
  ["🌧️", 2, ["rain", "raining", "drizzle", "downpour", "monsoon", "puddle", "baarish", "barish", "barsaat", "sawan", "saawan", "boond", "boondein"]],
  ["☂️", 2, ["umbrella", "chhatri", "shelter"]],
  ["⛈️", 2, ["storm", "storms", "stormy", "tempest", "thunderstorm"]],
  ["🌪️", 2, ["hurricane", "tornado", "cyclone", "whirlwind", "aandhi", "wild"]],
  ["🌬️", 2, ["wind", "winds", "breeze", "gale", "air", "breath", "breathe", "breathing", "inhale", "exhale", "sigh", "hawa", "hawayein", "saans", "saansein"]],
  ["❄️", 2, ["snow", "snowflake", "blizzard", "frost", "winter", "sardi", "chilly"]],
  ["🧊", 2, ["ice", "icy", "icicle", "cold", "freeze", "frozen", "barf", "thanda"]],
  ["🍂", 2, ["autumn", "fall", "falling", "fell", "leaf", "leaves", "patjhad", "girna"]],
  ["🌳", 2, ["tree", "trees", "forest", "woods", "jungle", "jangal"]],
  ["🌵", 2, ["desert", "cactus", "sand", "dune", "dunes", "registaan", "ret", "dry"]],
  ["⛰️", 2, ["mountain", "mountains", "peak", "peaks", "summit", "cliff", "valley", "canyon", "cave", "pahaad", "parvat", "hill", "climb"]],
  ["🌊", 2, ["ocean", "sea", "wave", "waves", "tide", "beach", "shore", "coast", "river", "stream", "waterfall", "lake", "pond", "water", "splash", "drown", "drowning", "swim", "dive", "surf", "samundar", "sagar", "dariya", "nadi", "jharna", "kinara", "kinaara", "lehrein", "paani", "jal", "doobna", "tairna"]],
  ["🏝️", 2, ["island", "islands", "tropical", "paradise"]],
  ["💧", 2, ["drop", "drops", "droplet", "wet", "raindrop", "raindrops", "melt", "melting", "pighalna"]],
  ["🌹", 2, ["rose", "roses", "gulaab", "gulab", "thorn", "thorns", "kaante"]],
  ["🌸", 2, ["flower", "flowers", "blossom", "bloom", "blooming", "petal", "petals", "lily", "tulip", "daisy", "garden", "spring", "phool", "kali", "chaman", "bagh", "bahaar", "lotus", "kamal"]],
  ["🌻", 2, ["sunflower", "sunflowers"]],
  ["🌿", 2, ["vine", "vines", "herb", "nature", "green", "mitti"]],
  ["🐝", 2, ["bee", "bees", "honeybee", "buzz", "hive"]],
  ["🔥", 2, ["firefly", "jugnu"]],
  ["🦢", 2, ["swan", "swans"]],
  ["🦚", 2, ["peacock", "mor"]],
  ["🦩", 2, ["flamingo"]],
  ["🐱", 2, ["cat", "cats", "kitten", "kitty"]],
  ["🐶", 2, ["dog", "dogs", "puppy", "hound"]],
  ["🐎", 2, ["horse", "horses", "stallion", "mustang", "gallop"]],
  ["🦄", 2, ["unicorn", "mythic"]],
  ["🦌", 2, ["deer", "stag", "hiran"]],
  ["🦊", 2, ["fox", "foxes"]],
  ["🐻", 2, ["bear", "bears"]],
  ["🐋", 2, ["whale", "whales"]],
  ["🐬", 2, ["dolphin", "dolphins"]],
  ["🐟", 2, ["fish", "fishes"]],
  ["🐙", 2, ["octopus"]],
  ["🐢", 2, ["turtle", "tortoise"]],
  ["🐸", 2, ["frog", "frogs"]],
  ["🎵", 2, ["koyal", "nightingale"]],

  // === 5. Travel, Vehicles, City, Architecture & Objects ===
  ["🏎️", 2, ["car", "cars", "whip", "coupe", "foreign", "sedan", "lamborghini", "ferrari", "porsche", "benz", "mercedes", "bmw", "jeep", "drive", "driving", "drove", "ride", "riding", "race", "racing", "drift", "turbo", "nitro", "engine", "gaadi", "gadi", "motor", "fast", "wheel", "wheels", "tire", "pedal", "brake"]],
  ["🚚", 2, ["truck", "trucks"]],
  ["🏍️", 2, ["bike", "motorcycle", "scooter"]],
  ["🛹", 2, ["skateboard", "skate"]],
  ["🚆", 2, ["train", "subway", "metro", "tram", "station", "rail", "rails", "patari", "express"]],
  ["🚌", 2, ["bus", "coach"]],
  ["🚕", 2, ["taxi", "cab", "uber"]],
  ["✈️", 2, ["plane", "airplane", "jet", "jets", "airport", "passport", "udaan", "jahaaz", "travel"]],
  ["🧳", 2, ["suitcase", "luggage", "backpack", "bag"]],
  ["🚢", 2, ["ship", "yacht", "cruise", "boat", "sail", "sailing", "kashti", "naav"]],
  ["⚓", 2, ["anchor", "harbor", "port"]],
  ["🚀", 2, ["rocket", "spaceship", "launch", "blastoff", "go", "chal", "chalo", "moonshot"]],
  ["🛸", 2, ["ufo", "alien", "aliens", "extraterrestrial"]],
  ["🧑‍🚀", 2, ["astronaut", "cosmonaut"]],
  ["🛣️", 2, ["road", "roads", "highway", "freeway", "street", "streets", "lane", "avenue", "alley", "boulevard", "journey", "voyage", "trip", "destination", "raasta", "rasta", "raah", "sadak", "gali", "galiyan", "mod", "safar", "manzil", "musafir", "banjara"]],
  ["🌉", 2, ["bridge", "bridges", "tunnel", "pul"]],
  ["🚦", 2, ["traffic", "crosswalk"]],
  ["🧭", 2, ["compass", "map", "north", "south", "east", "west", "direction", "navigate"]],
  ["🌆", 2, ["neon", "shehar", "nagar", "lights", "light", "brightlights"]],
  ["🏙️", 2, ["skyscraper", "skyscrapers", "tower", "towers", "building", "penthouse", "metropolis"]],
  ["🏰", 2, ["castle", "palace", "mahal", "fort", "kingdom"]],
  ["🕌", 2, ["mosque", "masjid"]],
  ["⛪", 2, ["church", "cathedral"]],
  ["🛕", 2, ["temple", "mandir"]],
  ["🏠", 2, ["home", "house", "cabin", "mansion", "ghar", "makaan", "roof", "rooftop", "chhat", "balcony"]],
  ["🏨", 2, ["hotel", "motel"]],
  ["🚪", 2, ["door", "doors", "gate", "window", "windows", "room", "bedroom", "kamra", "khidki", "darwaza", "wall", "walls", "deewar", "floor", "ceiling", "stairs", "elevator"]],
  ["🪞", 2, ["mirror", "mirrors", "reflection", "reflections", "aaina", "sheesha", "glass"]],
  ["🕯️", 2, ["candle", "candles", "lantern", "lamp", "bulb", "diya", "chiraag", "shama", "roshni", "lighter", "match"]],
  ["⏰", 2, ["clock", "alarm", "timer", "bell", "bells", "hour", "hours"]],
  ["⏳", 2, ["hourglass", "time", "second", "seconds", "wait", "waiting", "waqt", "wakt", "samay", "pal", "lamha", "lamhe", "sadi", "forever", "hamesha", "sada", "moment", "calendar"]],
  ["📱", 2, ["phone", "cellphone", "call", "calling", "text", "texting", "message", "messages", "chat", "screen", "ring", "ringing"]],
  ["✉️", 2, ["letter", "letters", "envelope", "email", "postcard", "stamp", "khat", "chithi", "note", "story", "kahaani", "kahani"]],
  ["📖", 2, ["book", "books", "page", "pages", "diary", "journal", "kitaab", "panna", "panne", "chapter"]],
  ["✍️", 2, ["pen", "pencil", "ink", "write", "writing", "kalam", "syahi", "lyrics", "verse", "chorus", "bars", "flow", "studio", "shikar", "talaash", "shayar"]],
  ["🎨", 2, ["paint", "painting", "brush", "canvas", "art", "artist", "colors"]],
  ["🎟️", 2, ["ticket", "tickets", "pass", "vip"]],
  ["📺", 2, ["tv", "television", "broadcast"]],
  ["📻", 2, ["radio", "stereo", "boombox"]],
  ["📼", 2, ["tape", "cassette", "rewind", "vhs"]],
  ["💿", 2, ["vinyl", "record", "records", "cd", "album", "disc"]],
  ["🔊", 2, ["speaker", "speakers", "loud", "volume", "bass", "boom"]],
  ["🎤", 2, ["microphone", "mic", "sing", "singing", "voice", "aawaaz", "aawaz", "rap", "choir"]],
  ["🎧", 2, ["headphones", "earbuds", "listen", "listening", "sound"]],
  ["🎸", 2, ["guitar", "guitars", "strings", "chord", "chords"]],
  ["🎹", 2, ["piano", "keys", "keyboard", "synth"]],
  ["🎻", 2, ["violin", "fiddle", "orchestra", "symphony"]],
  ["🥁", 2, ["drum", "drums", "beat", "beats", "rhythm", "dhol", "tabla", "taal"]],
  ["🎺", 2, ["trumpet", "horn", "brass", "shehnai"]],
  ["🎷", 2, ["sax", "saxophone", "jazz"]],
  ["🎶", 2, ["flute", "baansuri", "bansuri", "echo", "echoes"]],
  ["🎵", 2, ["music", "song", "songs", "melody", "tune", "gaana", "gana", "geet", "dhun", "sangeet", "sargam", "sur", "saaz", "sitar"]],
  ["🔐", 2, ["key", "keys", "lock", "locked", "padlock", "safe", "taala", "chaabi"]],
  ["🎁", 2, ["gift", "gifts", "present", "ribbon", "box"]],
  ["🎈", 2, ["balloon", "balloons"]],
  ["🎆", 2, ["fireworks", "sparkler", "sparklers", "cracker", "diwali"]],
  ["🚩", 2, ["flag", "flags", "banner"]],
  ["🧲", 2, ["magnet", "magnetic", "pull"]],
  ["🔋", 2, ["battery", "charge", "charged", "plug"]],
  ["⚙️", 2, ["gear", "gears", "machine", "mechanic"]],
  ["🔭", 2, ["telescope", "stargaze"]],
  ["🔬", 2, ["microscope", "science"]],
  ["⚖️", 2, ["scale", "scales", "balance", "justice"]],
  ["👓", 2, ["glasses", "spectacles"]],
  ["🧢", 2, ["hat", "cap", "hoodie", "jacket"]],
  ["👟", 2, ["sneakers", "kicks", "shoes", "boots"]],
  ["👠", 2, ["heels", "stiletto"]],
  ["🪁", 2, ["kite", "patang"]],
  ["🎮", 2, ["game", "games", "gaming", "arcade", "level", "controller", "khel"]],

  // === 6. Body, Mind, Dreams, Action & Qualities ===
  ["👀", 2, ["eye", "eyes", "blink", "wink", "gaze", "stare", "look", "looking", "vision", "see", "watch", "watching", "aankh", "aankhen", "ankhen", "naina", "nain", "nazar", "nazrein"]],
  ["🙈", 2, ["blind", "blinded", "hide", "hiding"]],
  ["👂", 2, ["ear", "ears", "hear"]],
  ["👅", 2, ["tongue", "taste", "lick"]],
  ["🤝", 2, ["hand", "hands", "palm", "touch", "reach", "shake", "haath", "hath", "hatheli"]],
  ["👏", 2, ["clap", "applause", "encore"]],
  ["🫰", 2, ["snap", "finger", "fingers", "ungli"]],
  ["✊", 2, ["fist", "punching", "grip"]],
  ["👋", 2, ["wave", "bye", "wavebye"]],
  ["👣", 2, ["foot", "feet", "step", "steps", "footprint", "footprints", "kadam", "walk", "walking"]],
  ["🏃", 2, ["run", "running", "sprint", "chase", "chasing", "escape", "flee", "bhaag"]],
  ["🦘", 2, ["jump", "leap", "hop"]],
  ["🌀", 2, ["spin", "spinning", "twirl", "turn", "twist"]],
  ["💤", 2, ["sleep", "sleeping", "nap", "snooze", "dream", "dreams", "dreaming", "lucid", "insomnia", "tired", "exhausted", "khwaab", "khwab", "sapna", "sapne", "neend"]],
  ["🧠", 2, ["mind", "brain", "head", "idea", "think", "thinking", "focus", "zone", "dimaag", "soch", "remember", "forget"]],
  ["🪄", 2, ["witch", "spell", "ritual", "charm", "wizard", "enchanted", "jaadu", "tilism"]],
  ["🧩", 2, ["puzzle", "riddle", "maze", "labyrinth", "mystery"]],
  ["✋", 2, ["stop", "stopping", "pause", "ruk", "freeze"]],
  ["🔁", 1, ["repeat", "loop", "again", "encore"]],
  ["⏪", 1, ["rewind", "backwards"]],
  ["⏩", 1, ["fastforward", "ahead"]],
  ["💎", 1, ["truth", "honest", "sach", "pure"]],
  ["✨", 1, ["chehra", "mukhda", "zulf", "zulfein", "maatha", "goosebumps", "skin", "ribs", "spine", "chest", "rise", "ascend", "monochrome", "shunya", "sau", "hazaar", "laakh", "karod", "pout", "frown", "smirk", "seek", "trip", "slip", "nakli", "bikharna", "judna", "chamakna", "hollow", "empty", "numb", "float", "floating", "bubble", "bubbles"]],
  ["🔥", 1, ["intensity", "intense"]],
  ["🖤", 1, ["black", "kaala", "kala"]],
  ["🤍", 1, ["white", "safed"]],
  ["💙", 1, ["blue", "neela"]],
  ["🌹", 1, ["red", "laal", "lal"]],
  ["🥶", 1, ["shiver"]],
];

const KEYWORD_TO_ENTRY = new Map<string, EmojiEntry>();
const HINGLISH_COLLAPSED_MAP = new Map<string, EmojiEntry>();

function collapseHinglishSpelling(token: string): string {
  return token
    .replace(/aa/g, "a")
    .replace(/ee/g, "i")
    .replace(/ii/g, "i")
    .replace(/oo/g, "u")
    .replace(/uu/g, "u")
    .replace(/iyaan$/g, "iyan")
    .replace(/ein$/g, "en")
    .replace(/ey$/g, "e");
}

for (const [emoji, tier, keywords] of EMOJI_GROUPS) {
  for (const rawKw of keywords) {
    const kw = rawKw.toLowerCase();
    const existing = KEYWORD_TO_ENTRY.get(kw);
    if (!existing || tier > existing.tier) {
      KEYWORD_TO_ENTRY.set(kw, { emoji, tier });
    }

    // Index collapsed spelling variants for Hinglish/Urdu/Punjabi matching.
    if (kw.length >= 4) {
      const collapsed = collapseHinglishSpelling(kw);
      if (collapsed !== kw && !HINGLISH_COLLAPSED_MAP.has(collapsed)) {
        HINGLISH_COLLAPSED_MAP.set(collapsed, { emoji, tier });
      } else if (!HINGLISH_COLLAPSED_MAP.has(kw)) {
        HINGLISH_COLLAPSED_MAP.set(kw, { emoji, tier });
      }
    }
  }
}

function lookupEntryWithStemming(token: string): EmojiEntry | null {
  const exact = KEYWORD_TO_ENTRY.get(token);
  if (exact) return exact;

  if (token.length >= 4) {
    // -ies -> -y (cries -> cry, flies -> fly, memories -> memory)
    if (token.endsWith("ies")) {
      const hit = KEYWORD_TO_ENTRY.get(`${token.slice(0, -3)}y`);
      if (hit) return hit;
    }

    // -ves -> -f / -fe (wolves -> wolf, knives -> knife, leaves -> leaf)
    if (token.endsWith("ves") && token.length >= 5) {
      const fHit = KEYWORD_TO_ENTRY.get(`${token.slice(0, -3)}f`);
      if (fHit) return fHit;
      const feHit = KEYWORD_TO_ENTRY.get(`${token.slice(0, -3)}fe`);
      if (feHit) return feHit;
    }

    // -es
    if (token.endsWith("es") && token.length >= 5) {
      const hit = KEYWORD_TO_ENTRY.get(token.slice(0, -2));
      if (hit) return hit;
    }

    // -s
    if (token.endsWith("s") && !token.endsWith("ss")) {
      const hit = KEYWORD_TO_ENTRY.get(token.slice(0, -1));
      if (hit) return hit;
    }

    // -ing (running -> run, dancing -> dance, burning -> burn, driving -> drive)
    if (token.endsWith("ing") && token.length >= 6) {
      const base = token.slice(0, -3);
      const direct = KEYWORD_TO_ENTRY.get(base);
      if (direct) return direct;
      const eRestore = KEYWORD_TO_ENTRY.get(`${base}e`);
      if (eRestore) return eRestore;
      if (base.length >= 3 && base[base.length - 1] === base[base.length - 2]) {
        const undoubled = KEYWORD_TO_ENTRY.get(base.slice(0, -1));
        if (undoubled) return undoubled;
      }
    }

    // -ed (faded -> fade, stopped -> stop, trapped -> trap, shattered -> shatter)
    if (token.endsWith("ed") && token.length >= 5) {
      const base = token.slice(0, -2);
      const direct = KEYWORD_TO_ENTRY.get(base);
      if (direct) return direct;
      const eRestore = KEYWORD_TO_ENTRY.get(`${base}e`);
      if (eRestore) return eRestore;
      if (base.length >= 3 && base[base.length - 1] === base[base.length - 2]) {
        const undoubled = KEYWORD_TO_ENTRY.get(base.slice(0, -1));
        if (undoubled) return undoubled;
      }
    }
  }

  // Dedicated Hinglish spelling-variant fallback (only when not a minor word and length >= 4)
  if (token.length >= 4 && !MINOR_CONNECTOR_WORDS.has(token)) {
    const collapsed = collapseHinglishSpelling(token);
    if (collapsed !== token) {
      const variantHit = HINGLISH_COLLAPSED_MAP.get(collapsed);
      if (variantHit) return variantHit;
    }
  }

  return null;
}

// === Multi-Word Phrase Context Engine (English + Hinglish/Urdu/Punjabi) ===
interface PhraseRule {
  emoji: string;
  anchor: "last" | "first";
}

const RAW_PHRASES: ReadonlyArray<[string, string, ("last" | "first")?]> = [
  // English idioms & lyric phrases
  ["broken heart", "💔"],
  ["heart break", "💔"],
  ["red flag", "🚩"],
  ["green flag", "🟢"],
  ["red light", "🔴"],
  ["green light", "🟢"],
  ["yellow light", "🟡"],
  ["late night", "🌃"],
  ["all night", "🌙"],
  ["last night", "🌃"],
  ["dark night", "🌑"],
  ["full moon", "🌕"],
  ["new moon", "🌑"],
  ["blood moon", "🩸"],
  ["shooting star", "🌠"],
  ["falling star", "🌠"],
  ["rising sun", "🌅"],
  ["setting sun", "🌇"],
  ["golden hour", "🌅"],
  ["blue sky", "🌤️"],
  ["blue skies", "🌤️"],
  ["pink skies", "🌅"],
  ["grey skies", "🌥️"],
  ["heavy rain", "⛈️"],
  ["acid rain", "☣️"],
  ["pouring rain", "🌧️"],
  ["cold shoulder", "🥶"],
  ["cold blood", "🩸"],
  ["cold heart", "🧊"],
  ["ice cold", "🧊"],
  ["stone cold", "🪨"],
  ["bad blood", "🩸"],
  ["sweet dreams", "💭"],
  ["bad dreams", "👁️"],
  ["day dream", "☁️"],
  ["wild fire", "🔥"],
  ["on fire", "🔥"],
  ["play with fire", "🔥"],
  ["light it up", "🔥"],
  ["burn it down", "🔥"],
  ["fast lane", "🏎️"],
  ["high speed", "🏎️"],
  ["drop top", "🏎️"],
  ["hit the road", "🛣️"],
  ["dead end", "🚧"],
  ["mind games", "♟️"],
  ["play games", "🎮"],
  ["white lies", "🤥"],
  ["time bomb", "💣"],
  ["ticking clock", "⏰"],
  ["running out of time", "⏳"],
  ["out of time", "⏳"],
  ["waste of time", "⏳"],
  ["roller coaster", "🎢"],
  ["paper plane", "✈️"],
  ["first class", "✈️"],
  ["first love", "💘"],
  ["true love", "💞"],
  ["fake love", "🎭"],
  ["fall in love", "💘"],
  ["falling in love", "💘"],
  ["fell in love", "💘"],
  ["madly in love", "❤️‍🔥"],
  ["break up", "💔"],
  ["broke up", "💔"],
  ["let go", "🕊️"],
  ["hold on", "🤝"],
  ["hold my hand", "🤝"],
  ["lose my mind", "🌀"],
  ["losing my mind", "🌀"],
  ["out of my mind", "🌀"],
  ["out of control", "🌪️"],
  ["plot twist", "🌀"],
  ["black out", "🕶️"],
  ["fade out", "🌫️"],
  ["last dance", "💃"],
  ["slow dance", "💃"],
  ["turn it up", "🔊"],
  ["volume up", "🔊"],
  ["shut up", "🤐"],
  ["wake up", "⏰"],
  ["glow up", "✨"],
  ["level up", "📈"],
  ["boss up", "👑"],
  ["big boss", "👑"],
  ["heavy crown", "👑"],
  ["run it up", "💸"],
  ["paid in full", "💰"],
  ["diamond chain", "💎"],
  ["stage light", "🔦"],
  ["stage lights", "🔦"],
  ["crowd goes wild", "🙌"],
  ["mic drop", "🎤"],
  ["cold world", "🥶"],
  ["back against the wall", "🧱"],
  ["made it out", "🚀"],
  ["paisa paisa", "💵"],
  ["apna time", "⏰"],
  ["no cap", "💯"],
  ["no sleep", "😵‍💫"],
  ["no love", "🖤"],
  ["no tears", "🫡"],
  ["never cry", "🫡"],
  ["not alone", "🤝"],
  ["no fear", "🦁"],
  ["never scared", "🦁"],
  ["bina darr", "⚡"],
  ["pyaar nahi", "💔"],
  ["pyar nahi", "💔"],
  ["falling out", "🍂"],
  ["miss you", "🥹"],
  ["hold me", "🫂"],
  ["walk away", "🚶"],
  ["3 am", "🕛"],
  ["2 am", "🕛"],
  ["good old days", "🎞️"],
  ["raat bhar", "🌌"],
  ["subah tak", "🌅"],
  ["waqt badal", "⌛"],
  ["thunder storm", "⛈️"],
  ["sun goes down", "🌇"],
  ["rise up", "🌅"],
  ["drowning in", "🌊"],
  ["smoke and mirrors", "🪞"],
  ["up in smoke", "💨"],
  ["dil toot", "💔"],
  ["yaad aaye", "💭"],
  ["teri yaad", "💭"],
  ["pyaar hua", "❤️‍🔥"],
  ["pyar hua", "❤️‍🔥"],
  ["main character", "🎬"],
  ["holy water", "💧"],
  ["heart attack", "🫀"],
  ["silver lining", "🌤️"],
  ["cloud nine", "☁️"],
  ["seventh heaven", "✨"],
  ["dark side", "🌑"],
  ["other side", "🚪"],
  ["wild side", "🐺"],
  ["poker face", "🃏"],
  ["two faced", "🎭"],
  ["crystal clear", "💎"],
  ["crystal ball", "🔮"],
  ["magic trick", "🪄"],
  ["black magic", "🔮"],
  ["high tide", "🌊"],
  ["deep end", "🌊"],
  ["rock bottom", "🪨"],
  ["top floor", "🏙️"],
  ["big city", "🌆"],
  ["city lights", "🌆"],
  ["neon lights", "🌆"],
  ["flash lights", "📸"],
  ["good vibes", "✨"],
  ["bad vibes", "⚡"],
  ["my bad", "🫣"],
  ["oh god", "🙏"],
  ["thank god", "🙏"],
  ["swear to god", "🤞"],
  // Hinglish / Urdu / Punjabi phrases
  ["toota dil", "💔"],
  ["tuta dil", "💔"],
  ["dil toota", "💔"],
  ["dil tuta", "💔"],
  ["dil se", "❤️"],
  ["mere dil", "❤️‍🔥"],
  ["dil mera", "❤️‍🔥"],
  ["pehla pyaar", "💘"],
  ["pehla pyar", "💘"],
  ["saccha pyaar", "💞"],
  ["saccha pyar", "💞"],
  ["jhoota pyaar", "🎭"],
  ["aadhi raat", "🌃"],
  ["kaali raat", "🌑"],
  ["sari raat", "🌙"],
  ["saari raat", "🌙"],
  ["chaand taare", "🌙"],
  ["toota taara", "🌠"],
  ["tez baarish", "⛈️"],
  ["pehli baarish", "🌧️"],
  ["aag laga", "🔥"],
  ["aag lage", "🔥"],
  ["haath thaam", "🤝"],
  ["haath chhod", "💔"],
  ["ankhon mein", "👀", "first"],
  ["aankhon mein", "👀", "first"],
  ["naino mein", "👀", "first"],
  ["khwabon mein", "💭", "first"],
  ["khwaabon mein", "💭", "first"],
  ["sapno mein", "💭", "first"],
  ["yaadon mein", "💭", "first"],
  ["nasha chadha", "🍷"],
  ["jaam pe", "🍷", "first"],
  ["zeher hai", "☠️", "first"],
  ["kaala jaadu", "🔮"],
  ["lal ishq", "❤️‍🔥"],
  ["laal ishq", "❤️‍🔥"],
  ["hawa mein", "🌬️", "first"],
  ["aasmaan mein", "☁️", "first"],
  ["dil ki dhadkan", "💓"],
  ["dil ka raaz", "🤫"],
  ["duniya se", "🌍", "first"],
  ["ek pal", "⏳"],
  ["har pal", "⏳"],
  ["bina tere", "🥀"],
  ["tere bina", "🥀"],
  ["chal pade", "🛣️"],
  ["lamba safar", "🛣️"],
  ["chori chori", "🤫"],
  ["chupke chupke", "🤫"],
  ["halke halke", "🍃"],
  ["dheere dheere", "🌊"],
];

const PHRASE_TO_EMOJI = new Map<string, PhraseRule>();
for (const [phrase, emoji, anchor] of RAW_PHRASES) {
  PHRASE_TO_EMOJI.set(phrase, { emoji, anchor: anchor ?? "last" });
}

// === Lightweight Negation & Context-Flip Engine ===
const NEGATION_MARKERS = new Set<string>([
  "no",
  "not",
  "never",
  "ain't",
  "aint",
  "without",
  "don't",
  "dont",
  "can't",
  "cant",
  "won't",
  "wont",
  "zero",
  "nahi",
  "nahin",
  "na",
  "mat",
  "bina",
  "khatam",
]);

const HINGLISH_POST_NEGATIONS = new Set<string>([
  "nahi",
  "nahin",
  "mat",
  "khatam",
]);

const NEGATION_FLIPS = new Map<string, string>([
  ["love", "🖤"],
  ["pyaar", "💔"],
  ["pyar", "💔"],
  ["ishq", "💔"],
  ["mohabbat", "💔"],
  ["heart", "🧊"],
  ["dil", "💔"],
  ["sleep", "😵‍💫"],
  ["neend", "😵‍💫"],
  ["nap", "😵‍💫"],
  ["tear", "🫡"],
  ["tears", "🫡"],
  ["cry", "💪"],
  ["crying", "💪"],
  ["weep", "💪"],
  ["aansu", "🫡"],
  ["rona", "💪"],
  ["roya", "💪"],
  ["alone", "🤝"],
  ["lonely", "🤝"],
  ["akela", "🤝"],
  ["tanha", "🤝"],
  ["fear", "🦁"],
  ["scared", "🦁"],
  ["afraid", "🦁"],
  ["terror", "🦁"],
  ["darr", "⚡"],
  ["dar", "⚡"],
  ["khauf", "⚡"],
  ["cap", "💯"],
  ["lie", "💯"],
  ["lies", "💯"],
  ["jhooth", "💯"],
  ["jhoot", "💯"],
  ["pain", "💪"],
  ["dard", "💪"],
  ["hurt", "💪"],
  ["zakhm", "🩹"],
  ["trust", "🥀"],
  ["hope", "🥀"],
  ["faith", "🥀"],
  ["bharosa", "🥀"],
  ["wafa", "🥀"],
  ["time", "⏳"],
  ["waqt", "⏳"],
  ["stop", "🚀"],
  ["stopping", "🚀"],
  ["ruk", "🚀"],
  ["doubt", "💯"],
  ["shak", "💯"],
  ["regret", "🔥"],
  ["regrets", "🔥"],
  ["afsos", "🔥"],
  ["mercy", "⚡"],
  ["limit", "♾️"],
  ["limits", "♾️"],
  ["worry", "😎"],
  ["worries", "😎"],
  ["fikr", "😎"],
  ["rush", "🧊"],
]);

function checkNegationFlip(
  normTokens: string[],
  items: PhraseEmojiInput[],
  index: number,
): string | null {
  const tok = normTokens[index];
  const flipped = NEGATION_FLIPS.get(tok);
  if (!flipped) return null;

  const lineIdx = items[index].lineIdx;

  // Check preceding 1–2 tokens on the same line (English + Hinglish "bina darr")
  for (let back = 1; back <= 2; back += 1) {
    const j = index - back;
    if (j < 0 || items[j].lineIdx !== lineIdx) break;
    const prevTok = normTokens[j];
    if (NEGATION_MARKERS.has(prevTok)) {
      return flipped;
    }
  }

  // Check immediate next token for Hinglish post-negation ("pyaar nahi", "darr nahi")
  const nextIdx = index + 1;
  if (
    nextIdx < normTokens.length &&
    items[nextIdx].lineIdx === lineIdx &&
    HINGLISH_POST_NEGATIONS.has(normTokens[nextIdx])
  ) {
    return flipped;
  }

  return null;
}

// === Deterministic Anti-Repeat Variant Pools (Windows Segoe UI Emoji safe) ===
const EMOJI_VARIANTS = new Map<string, readonly string[]>([
  ["💸", ["💸", "💵", "💰"]],
  ["🌃", ["🌃", "🌆", "🌌"]],
  ["💔", ["💔", "🥀", "🖤"]],
  ["✨", ["✨", "💫", "🌟"]],
  ["👑", ["👑", "🏆", "💎"]],
  ["🌊", ["🌊", "💧"]],
  ["❤️‍🔥", ["❤️‍🔥", "❤️", "💘"]],
  ["🌙", ["🌙", "🌕", "🌠"]],
  ["🔥", ["🔥", "⚡", "💥"]],
]);

function pickAntiRepeatEmoji(
  primary: string,
  lineIdx: number,
  tokenIdx: number,
  recentEmitted: readonly string[],
): string {
  const variants = EMOJI_VARIANTS.get(primary);
  if (!variants || variants.length < 2) return primary;
  const recentlyUsed = recentEmitted.includes(primary);
  if (!recentlyUsed) return primary;

  const start = Math.abs(lineIdx * 31 + tokenIdx * 17) % variants.length;
  for (let step = 0; step < variants.length; step += 1) {
    const candidate = variants[(start + step) % variants.length];
    if (!recentEmitted.includes(candidate)) {
      return candidate;
    }
  }
  return variants[start];
}

// === Line-Level Mood Fallback & Minimal Symbols Layer ===
export type MoodCategory =
  | "hype"
  | "heartbreak"
  | "love"
  | "night"
  | "reflective"
  | "flex"
  | "urgent"
  | "chill"
  | "neutral";

export interface LineContextResult {
  mood: MoodCategory;
  emoji: string | null;
  symbol: string | null;
  score: number;
}

export const MOOD_SYMBOLS: Readonly<
  Record<Exclude<MoodCategory, "neutral">, readonly string[]>
> = {
  hype: ["⚡", "▲", "↗"],
  heartbreak: ["✕", "↘", "※"],
  love: ["◈", "⟡", "∞"],
  night: ["☽", "✦", "•"],
  reflective: ["※", "—", "∞"],
  flex: ["❖", "▲", "✦"],
  urgent: ["⚡", "▲", "▼"],
  chill: ["♪", "♫", "•"],
};

const MOOD_DEFAULT_EMOJIS: Readonly<
  Record<Exclude<MoodCategory, "neutral">, readonly string[]>
> = {
  hype: ["🔥", "⚡", "💥"],
  heartbreak: ["💔", "🥀", "😢"],
  love: ["❤️", "💘", "🌹"],
  night: ["🌙", "🌃", "🌌"],
  reflective: ["💭", "⏳", "🪞"],
  flex: ["👑", "💎", "💸"],
  urgent: ["⏳", "🚨", "⚡"],
  chill: ["☁️", "🎧", "🍃"],
};

const MOOD_KEYWORDS: ReadonlyArray<
  [Exclude<MoodCategory, "neutral">, readonly string[]]
> = [
  ["hype", ["fire", "burn", "wild", "riot", "crowd", "jump", "loud", "bass", "energy", "rage", "boom", "blast", "aag", "josh", "dhamaka", "toofan", "shor"]],
  ["heartbreak", ["broken", "cry", "tears", "hurt", "pain", "bleed", "alone", "lonely", "fade", "goodbye", "miss", "empty", "dard", "aansu", "rona", "tanha", "judaa", "judaai", "bewafa", "dhokha", "zakhm", "gham", "alvida", "doori"]],
  ["love", ["love", "heart", "kiss", "hold", "sweet", "forever", "soulmate", "baby", "darling", "pyaar", "pyar", "ishq", "dil", "mohabbat", "saath", "sanam", "jaan", "dhadkan", "mehboob"]],
  ["night", ["night", "midnight", "moon", "stars", "dark", "shadow", "neon", "city", "sleep", "dream", "raat", "chaand", "taare", "andhera", "shaam", "khwaab", "sapna"]],
  ["reflective", ["time", "memory", "memories", "mirror", "echo", "silence", "ghost", "wonder", "remember", "forget", "mind", "soul", "waqt", "yaad", "khamoshi", "aaina", "kismat", "safar", "manzil", "soch"]],
  ["flex", ["crown", "king", "boss", "goat", "legend", "cash", "racks", "money", "gold", "diamond", "drip", "whip", "foreign", "penthouse", "trophy", "win", "paid", "paisa", "daulat", "heera", "shaan", "badshah"]],
  ["urgent", ["run", "fast", "race", "hurry", "clock", "now", "quick", "escape", "chase", "sprint", "siren", "alarm", "bhaag", "jaldi", "tez", "khatra"]],
  ["chill", ["calm", "peace", "slow", "breeze", "smooth", "float", "drift", "ocean", "wave", "rain", "soft", "sukoon", "hawa", "baarish", "dheere", "shaant"]],
];

const KEYWORD_TO_MOODS = new Map<string, Array<Exclude<MoodCategory, "neutral">>>();
for (const [mood, words] of MOOD_KEYWORDS) {
  for (const w of words) {
    const existing = KEYWORD_TO_MOODS.get(w);
    if (existing) existing.push(mood);
    else KEYWORD_TO_MOODS.set(w, [mood]);
  }
}

/**
 * Classifies a lyric line's mood, returning a subtle contextual emoji and
 * minimal editorial symbol. Returns `neutral` with `null` emoji/symbol on
 * bland filler lines (`"yeah"`, `"uh oh"`, `"mm"`).
 */
export function getLineContext(lineText: string, lineIndex = 0): LineContextResult {
  const trimmed = (lineText || "").trim();
  if (!trimmed) {
    return { mood: "neutral", emoji: null, symbol: null, score: 0 };
  }

  const rawWords = trimmed.split(/\s+/).filter(Boolean);
  const normWords = rawWords.map((w) => normalizeEmojiToken(w)).filter(Boolean);
  const nonFiller = normWords.filter((w) => !MINOR_CONNECTOR_WORDS.has(w));
  if (nonFiller.length === 0) {
    return { mood: "neutral", emoji: null, symbol: null, score: 0 };
  }

  const scores = new Map<Exclude<MoodCategory, "neutral">, number>();
  const bump = (mood: Exclude<MoodCategory, "neutral">, pts: number) => {
    scores.set(mood, (scores.get(mood) ?? 0) + pts);
  };

  for (const tok of nonFiller) {
    const moods = KEYWORD_TO_MOODS.get(tok);
    if (!moods) continue;
    for (const m of moods) bump(m, 2);
  }

  // Punctuation & casing cues (gentle nudges only — never spam filler lines)
  const hasExclamation = trimmed.includes("!");
  const hasQuestion = trimmed.includes("?");
  const hasEllipsis = trimmed.includes("...") || trimmed.includes("…");
  const hasAllCapsWord = rawWords.some((w) => {
    const alpha = w.replace(/[^a-zA-Z]/g, "");
    return alpha.length >= 3 && alpha === alpha.toUpperCase();
  });

  if (scores.size > 0) {
    if (hasExclamation) bump("hype", 1);
    if (hasQuestion) bump("reflective", 1);
    if (hasEllipsis) bump("reflective", 1);
    if (hasAllCapsWord) bump("hype", 1);
  } else {
    // Only emit a mood on strong punctuation cue if >= 3 substantive words exist
    if (nonFiller.length >= 3 && hasExclamation) bump("hype", 1);
    else if (nonFiller.length >= 3 && hasQuestion) bump("reflective", 1);
    else if (nonFiller.length >= 3 && hasEllipsis) bump("reflective", 1);
  }

  let bestMood: Exclude<MoodCategory, "neutral"> | null = null;
  let bestScore = 0;
  for (const [mood, s] of scores.entries()) {
    if (s > bestScore) {
      bestScore = s;
      bestMood = mood;
    }
  }

  if (!bestMood || bestScore <= 0) {
    return { mood: "neutral", emoji: null, symbol: null, score: 0 };
  }

  const emojiPool = MOOD_DEFAULT_EMOJIS[bestMood];
  const symPool = MOOD_SYMBOLS[bestMood];
  const seed = Math.abs(lineIndex * 13 + trimmed.length);

  return {
    mood: bestMood,
    emoji: emojiPool[seed % emojiPool.length],
    symbol: symPool[seed % symPool.length],
    score: bestScore,
  };
}

/**
 * Returns a minimal monochrome symbol (`✦`, `⚡`, `◈`, `∞`, `☽`, `❖`, etc.)
 * aligned with the line's detected mood, or `null` for neutral filler lines.
 */
export function getLineSymbol(lineText: string, lineIndex = 0): string | null {
  return getLineContext(lineText, lineIndex).symbol;
}

// === Neighbor-Word Contextual Disambiguator (±4 words, same lineIdx) ===
interface ContextBranch {
  keywords: Set<string>;
  emoji: string;
}

interface ContextRule {
  branches: ContextBranch[];
  fallback?: string;
}

const DISAMBIGUATION_RULES = new Map<string, ContextRule>();

function registerContextRule(tokens: string[], rule: ContextRule): void {
  for (const tok of tokens) {
    DISAMBIGUATION_RULES.set(tok, rule);
  }
}

registerContextRule(["cold", "thanda"], {
  branches: [
    { keywords: new Set(["heart", "dil", "blood", "khoon", "eyes", "shoulder", "world", "soul", "truth"]), emoji: "🥶" },
    { keywords: new Set(["snow", "winter", "wind", "hawa", "night", "raat", "frost"]), emoji: "❄️" },
    { keywords: new Set(["ice", "barf", "water", "paani", "drink", "beer", "glass"]), emoji: "🧊" },
  ],
  fallback: "🧊",
});

registerContextRule(["high"], {
  branches: [
    { keywords: new Set(["sky", "aasmaan", "cloud", "clouds", "fly", "wings", "stars", "mountain", "peak", "top", "ceiling"]), emoji: "☁️" },
    { keywords: new Set(["smoke", "dhuaan", "drunk", "nasha", "club", "party", "pill", "weed", "haze", "dizzy"]), emoji: "😵‍💫" },
    { keywords: new Set(["speed", "race", "fast", "car", "gaadi"]), emoji: "🏎️" },
  ],
  fallback: "😵‍💫",
});

registerContextRule(["light", "lights"], {
  branches: [
    { keywords: new Set(["sun", "morning", "subah", "dawn", "day", "ray"]), emoji: "☀️" },
    { keywords: new Set(["city", "shehar", "street", "neon", "stage", "flash", "camera", "disco", "club"]), emoji: "💡" },
    { keywords: new Set(["fire", "aag", "match", "candle", "diya", "cigarette", "smoke"]), emoji: "🕯️" },
  ],
  fallback: "💡",
});

registerContextRule(["fall", "falling", "fell"], {
  branches: [
    { keywords: new Set(["love", "pyaar", "pyar", "ishq", "heart", "dil", "you", "tera"]), emoji: "💘" },
    { keywords: new Set(["rain", "baarish", "tears", "aansu", "drops", "sky"]), emoji: "💧" },
    { keywords: new Set(["leaves", "autumn", "tree", "wind"]), emoji: "🍂" },
    { keywords: new Set(["star", "taara", "meteor"]), emoji: "🌠" },
  ],
  fallback: "🍂",
});

registerContextRule(["sweet"], {
  branches: [
    { keywords: new Set(["dream", "dreams", "sapna", "sleep", "neend", "night"]), emoji: "💭" },
    { keywords: new Set(["lips", "honth", "kiss", "honey", "sugar", "candy", "taste"]), emoji: "🍯" },
    { keywords: new Set(["voice", "aawaaz", "song", "melody", "sound"]), emoji: "🎶" },
  ],
  fallback: "🍬",
});

registerContextRule(["blue"], {
  branches: [
    { keywords: new Set(["sky", "aasmaan", "ocean", "sea", "samundar", "wave", "water"]), emoji: "🌊" },
    { keywords: new Set(["sad", "lonely", "tears", "cry", "heart", "mood", "feeling"]), emoji: "💙" },
  ],
  fallback: "💙",
});

registerContextRule(["red"], {
  branches: [
    { keywords: new Set(["lips", "honth", "rose", "gulaab", "kiss", "dress"]), emoji: "🌹" },
    { keywords: new Set(["blood", "khoon", "wine", "jaam", "venom"]), emoji: "🩸" },
    { keywords: new Set(["light", "flag", "siren", "alarm", "stop", "danger"]), emoji: "🚨" },
  ],
  fallback: "🌹",
});

registerContextRule(["black", "kaala", "kala"], {
  branches: [
    { keywords: new Set(["night", "raat", "dark", "shadow", "void", "sky", "soul", "heart"]), emoji: "🖤" },
    { keywords: new Set(["car", "benz", "suit", "shades", "glasses", "mask"]), emoji: "🕶️" },
    { keywords: new Set(["magic", "jaadu", "cat", "witch"]), emoji: "🔮" },
  ],
  fallback: "🖤",
});

registerContextRule(["white", "safed"], {
  branches: [
    { keywords: new Set(["lie", "lies", "jhoot", "jhooth"]), emoji: "🤥" },
    { keywords: new Set(["snow", "cloud", "angel", "dove", "wings", "peace"]), emoji: "🕊️" },
    { keywords: new Set(["gold", "diamond", "pearl", "dress", "gown"]), emoji: "🤍" },
  ],
  fallback: "🤍",
});

registerContextRule(["gold", "golden", "sona"], {
  branches: [
    { keywords: new Set(["hour", "sun", "sunset", "shaam", "sky", "light", "morning"]), emoji: "🌅" },
    { keywords: new Set(["chain", "ring", "crown", "watch", "money", "coin", "grill"]), emoji: "🪙" },
  ],
  fallback: "💎",
});

registerContextRule(["deep"], {
  branches: [
    { keywords: new Set(["ocean", "sea", "samundar", "water", "drown", "river", "blue"]), emoji: "🌊" },
    { keywords: new Set(["night", "dark", "sleep", "space", "void"]), emoji: "🌌" },
    { keywords: new Set(["heart", "dil", "love", "soul", "rooh", "cut", "pain", "breath"]), emoji: "🫀" },
  ],
  fallback: "🕳️",
});

registerContextRule(["hot", "garam"], {
  branches: [
    { keywords: new Set(["fire", "flame", "burn", "sun", "summer", "desert"]), emoji: "🔥" },
    { keywords: new Set(["mess", "body", "skin", "lips", "sweat", "club"]), emoji: "🥵" },
    { keywords: new Set(["tea", "chai", "coffee"]), emoji: "☕" },
  ],
  fallback: "🔥",
});

registerContextRule(["wild"], {
  branches: [
    { keywords: new Set(["fire", "flame", "burn"]), emoji: "🔥" },
    { keywords: new Set(["wolf", "beast", "lion", "tiger", "jungle", "animal"]), emoji: "🐺" },
    { keywords: new Set(["night", "party", "heart", "love", "ride", "dream"]), emoji: "🌪️" },
  ],
  fallback: "🌪️",
});

registerContextRule(["lost"], {
  branches: [
    { keywords: new Set(["mind", "head", "brain", "control", "thought"]), emoji: "🌀" },
    { keywords: new Set(["way", "road", "raasta", "map", "city", "woods", "forest"]), emoji: "🧭" },
    { keywords: new Set(["love", "heart", "you", "soul"]), emoji: "🥀" },
  ],
});

registerContextRule(["ring"], {
  branches: [
    { keywords: new Set(["phone", "call", "line", "bell", "alarm"]), emoji: "📞" },
    { keywords: new Set(["finger", "diamond", "gold", "marry", "wedding", "hand"]), emoji: "💍" },
    { keywords: new Set(["fire", "boxing", "fight"]), emoji: "🔥" },
  ],
  fallback: "📞",
});

registerContextRule(["shot", "shots"], {
  branches: [
    { keywords: new Set(["bar", "drink", "tequila", "vodka", "whiskey", "glass", "club", "party", "drunk"]), emoji: "🥃" },
    { keywords: new Set(["gun", "bullet", "trigger", "kill", "dead", "heart", "chest"]), emoji: "🎯" },
    { keywords: new Set(["camera", "flash", "photo", "pose", "movie"]), emoji: "📸" },
  ],
  fallback: "🎯",
});

registerContextRule(["ice", "barf"], {
  branches: [
    { keywords: new Set(["wrist", "neck", "chain", "watch", "diamond", "drip", "flex"]), emoji: "💎" },
  ],
  fallback: "🧊",
});

registerContextRule(["glass", "sheesha"], {
  branches: [
    { keywords: new Set(["wine", "drink", "cheers", "jaam", "champagne", "bar", "cup"]), emoji: "🍷" },
    { keywords: new Set(["mirror", "reflection", "face", "eyes", "shatter", "broken"]), emoji: "🪞" },
  ],
  fallback: "🍷",
});

registerContextRule(["wave", "waves"], {
  branches: [
    { keywords: new Set(["ocean", "sea", "tide", "beach", "surf", "water", "drown", "samundar"]), emoji: "🌊" },
    { keywords: new Set(["hand", "goodbye", "bye", "crowd"]), emoji: "👋" },
    { keywords: new Set(["vibe", "sound", "radio", "frequency"]), emoji: "〰️" },
  ],
  fallback: "🌊",
});

registerContextRule(["burn", "burning"], {
  branches: [
    { keywords: new Set(["heart", "dil", "love", "passion", "desire", "skin"]), emoji: "❤️‍🔥" },
  ],
  fallback: "🔥",
});

function disambiguateByContext(
  normTokens: string[],
  items: PhraseEmojiInput[],
  index: number,
): string | null {
  const token = normTokens[index];
  const rule = DISAMBIGUATION_RULES.get(token);
  if (!rule) return null;

  const lineIdx = items[index].lineIdx;
  const start = Math.max(0, index - 4);
  const end = Math.min(normTokens.length - 1, index + 4);

  const neighbors = new Set<string>();
  for (let j = start; j <= end; j += 1) {
    if (j === index || items[j].lineIdx !== lineIdx) continue;
    if (normTokens[j]) neighbors.add(normTokens[j]);
  }

  for (const branch of rule.branches) {
    for (const kw of branch.keywords) {
      if (neighbors.has(kw)) {
        return branch.emoji;
      }
    }
  }

  return rule.fallback ?? null;
}

export function resolveWordEmoji(
  wordText: string,
  explicitIconKey?: string,
): string | null {
  if (explicitIconKey) {
    const normalizedKey = normalizeEmojiToken(explicitIconKey);
    if (normalizedKey) {
      const explicitHit = lookupEntryWithStemming(normalizedKey);
      if (explicitHit) return explicitHit.emoji;
    }
  }

  const normalizedWord = normalizeEmojiToken(wordText);
  if (!normalizedWord || MINOR_CONNECTOR_WORDS.has(normalizedWord)) {
    return null;
  }

  return lookupEntryWithStemming(normalizedWord)?.emoji ?? null;
}

export interface PhraseEmojiInput {
  text: string;
  lineIdx: number;
  explicitIconKey?: string;
}

interface CandidateSlot {
  emoji: string;
  tier: 1 | 2 | 3;
  isExplicit: boolean;
}

/**
 * 3-pass phrase-level contextual emoji resolver with smart visual pacing:
 * - Pass 1: explicit keys & same-line multi-word phrases (trigrams then bigrams).
 * - Pass 2: neighbor-word contextual disambiguation + expanded bilingual dictionary.
 * - Pass 3: 3-word same-emoji cooldown, consecutive-run density cap, and hero spotlight.
 */
export function resolvePhraseEmojis(items: PhraseEmojiInput[]): Array<string | null> {
  const n = items.length;
  if (n === 0) return [];

  const normTokens = items.map((item) => normalizeEmojiToken(item.text));
  const candidates: Array<CandidateSlot | null> = new Array(n).fill(null);
  const consumed = new Array<boolean>(n).fill(false);

  // Pass 1a: Explicit icon keys (Tier 3)
  for (let i = 0; i < n; i += 1) {
    const key = items[i].explicitIconKey;
    if (!key) continue;
    const normKey = normalizeEmojiToken(key);
    if (!normKey) continue;
    const hit = lookupEntryWithStemming(normKey);
    if (hit) {
      candidates[i] = { emoji: hit.emoji, tier: 3, isExplicit: true };
    }
  }

  // Pass 1b: Same-line multi-word phrase matches (4-grams -> trigrams -> bigrams)
  for (let i = 0; i < n; i += 1) {
    if (consumed[i]) continue;
    const lineIdx = items[i].lineIdx;

    let matched = false;
    // Try 4-gram (e.g., "running out of time", "back against the wall")
    if (
      i + 3 < n &&
      !consumed[i + 1] &&
      !consumed[i + 2] &&
      !consumed[i + 3] &&
      items[i + 1].lineIdx === lineIdx &&
      items[i + 2].lineIdx === lineIdx &&
      items[i + 3].lineIdx === lineIdx &&
      normTokens[i] &&
      normTokens[i + 1] &&
      normTokens[i + 2] &&
      normTokens[i + 3]
    ) {
      const quadgram = `${normTokens[i]} ${normTokens[i + 1]} ${normTokens[i + 2]} ${normTokens[i + 3]}`;
      const rule = PHRASE_TO_EMOJI.get(quadgram);
      if (rule) {
        const anchorIdx = rule.anchor === "first" ? i : i + 3;
        if (!candidates[anchorIdx]?.isExplicit) {
          candidates[anchorIdx] = { emoji: rule.emoji, tier: 3, isExplicit: false };
        }
        consumed[i] = true;
        consumed[i + 1] = true;
        consumed[i + 2] = true;
        consumed[i + 3] = true;
        matched = true;
      }
    }

    if (matched) continue;

    // Try trigram
    if (
      i + 2 < n &&
      !consumed[i + 1] &&
      !consumed[i + 2] &&
      items[i + 1].lineIdx === lineIdx &&
      items[i + 2].lineIdx === lineIdx &&
      normTokens[i] &&
      normTokens[i + 1] &&
      normTokens[i + 2]
    ) {
      const trigram = `${normTokens[i]} ${normTokens[i + 1]} ${normTokens[i + 2]}`;
      const rule = PHRASE_TO_EMOJI.get(trigram);
      if (rule) {
        const anchorIdx = rule.anchor === "first" ? i : i + 2;
        if (!candidates[anchorIdx]?.isExplicit) {
          candidates[anchorIdx] = { emoji: rule.emoji, tier: 3, isExplicit: false };
        }
        consumed[i] = true;
        consumed[i + 1] = true;
        consumed[i + 2] = true;
        matched = true;
      }
    }

    if (matched) continue;

    // Try bigram
    if (
      i + 1 < n &&
      !consumed[i + 1] &&
      items[i + 1].lineIdx === lineIdx &&
      normTokens[i] &&
      normTokens[i + 1]
    ) {
      const bigram = `${normTokens[i]} ${normTokens[i + 1]}`;
      const rule = PHRASE_TO_EMOJI.get(bigram);
      if (rule) {
        const anchorIdx = rule.anchor === "first" ? i : i + 1;
        if (!candidates[anchorIdx]?.isExplicit) {
          candidates[anchorIdx] = { emoji: rule.emoji, tier: 3, isExplicit: false };
        }
        consumed[i] = true;
        consumed[i + 1] = true;
      }
    }
  }

  // Pass 2: Negation context-flip -> neighbor-word disambiguation -> dictionary
  for (let i = 0; i < n; i += 1) {
    if (candidates[i] || consumed[i]) continue;
    const tok = normTokens[i];
    if (!tok || MINOR_CONNECTOR_WORDS.has(tok)) continue;

    const negatedEmoji = checkNegationFlip(normTokens, items, i);
    if (negatedEmoji) {
      candidates[i] = { emoji: negatedEmoji, tier: 3, isExplicit: false };
      continue;
    }

    const contextEmoji = disambiguateByContext(normTokens, items, i);
    if (contextEmoji) {
      candidates[i] = { emoji: contextEmoji, tier: 2, isExplicit: false };
      continue;
    }

    const entry = lookupEntryWithStemming(tok);
    if (entry) {
      candidates[i] = { emoji: entry.emoji, tier: entry.tier, isExplicit: false };
    }
  }

  // Pass 3: Smart visual pacing, deterministic anti-repeat variants & anti-clutter guard
  const output: Array<string | null> = new Array(n).fill(null);
  const emittedTiers: number[] = new Array(n).fill(0);
  const recentEmitted: string[] = [];

  for (let i = 0; i < n; i += 1) {
    const cand = candidates[i];
    if (!cand) continue;

    // 3-word same-emoji cooldown (explicit keys bypass)
    let resolvedEmoji = cand.emoji;
    if (!cand.isExplicit) {
      const hasImmediateRepeat =
        (i >= 1 && output[i - 1] === resolvedEmoji) ||
        (i >= 2 && output[i - 2] === resolvedEmoji) ||
        (i >= 3 && output[i - 3] === resolvedEmoji);
      if (hasImmediateRepeat) {
        const varied = pickAntiRepeatEmoji(
          resolvedEmoji,
          items[i].lineIdx,
          i,
          recentEmitted,
        );
        if (varied === resolvedEmoji) {
          continue;
        }
        resolvedEmoji = varied;
      } else if (recentEmitted.includes(resolvedEmoji)) {
        // Rotate deterministically across recent lines for cohesive variety
        resolvedEmoji = pickAntiRepeatEmoji(
          resolvedEmoji,
          items[i].lineIdx,
          i,
          recentEmitted,
        );
      }
    }

    // Consecutive-run density cap: after 2 consecutive emojis, allow only Tier 3
    if (i >= 2 && output[i - 1] !== null && output[i - 2] !== null && cand.tier < 3) {
      continue;
    }

    // Hero spotlight: suppress soft Tier 1 right after a Tier 2/3 emoji
    if (i >= 1 && emittedTiers[i - 1] >= 2 && cand.tier === 1) {
      continue;
    }

    output[i] = resolvedEmoji;
    emittedTiers[i] = cand.tier;
    recentEmitted.push(resolvedEmoji);
    if (recentEmitted.length > 4) {
      recentEmitted.shift();
    }
  }

  return output;
}
