const DEVANAGARI_RE = /[\u0900-\u097F]/;
const NUKTA = "\u093C";
const HALANT = "\u094D";
const ANUSVARA = "\u0902";
const CHANDRABINDU = "\u0901";
const VISARGA = "\u0903";

// Normalize precomposed nukta consonants into base + U+093C so every dictionary
// key and algorithmic rule operates on one consistent internal representation.
const PRECOMPOSED_NUKTA: Record<string, string> = {
  "\u0958": "\u0915\u093C", // क़
  "\u0959": "\u0916\u093C", // ख़
  "\u095A": "\u0917\u093C", // ग़
  "\u095B": "\u091C\u093C", // ज़
  "\u095C": "\u0921\u093C", // ड़
  "\u095D": "\u0922\u093C", // ढ़
  "\u095E": "\u092B\u093C", // फ़
  "\u095F": "\u092F\u093C", // य़
};

const PRECOMPOSED_NUKTA_RE = /[\u0958-\u095F]/g;

function normalizeNukta(input: string): string {
  return input.replace(PRECOMPOSED_NUKTA_RE, (ch) => PRECOMPOSED_NUKTA[ch] ?? ch);
}

// High-frequency conversational Hindi song overrides (normalized via normalizeNukta).
const RAW_DICTIONARY: Array<[string, string]> = [
  ["मैं", "main"],
  ["हैं", "hain"],
  ["है", "hai"],
  ["हूँ", "hoon"],
  ["हूं", "hoon"],
  ["नहीं", "nahi"],
  ["क्यों", "kyun"],
  ["क्या", "kya"],
  ["दिल", "dil"],
  ["चाँद", "chaand"],
  ["चांद", "chaand"],
  ["आँखें", "aankhen"],
  ["आंखें", "aankhen"],
  ["प्यार", "pyaar"],
  ["याद", "yaad"],
  ["तेरा", "tera"],
  ["तेरी", "teri"],
  ["तेरे", "tere"],
  ["मेरा", "mera"],
  ["मेरी", "meri"],
  ["मेरे", "mere"],
  ["तुम", "tum"],
  ["तुम्हें", "tumhein"],
  ["तुम्हारा", "tumhara"],
  ["तुम्हारी", "tumhari"],
  ["हम", "hum"],
  ["ये", "ye"],
  ["वो", "wo"],
  ["कोई", "koi"],
  ["ख़्वाब", "khwaab"],
  ["ख्वाब", "khwaab"],
  ["ज़िंदगी", "zindagi"],
  ["ज़िन्दगी", "zindagi"],
  ["जिंदगी", "zindagi"],
  ["इश्क़", "ishq"],
  ["इश्क", "ishq"],
  ["रास्ता", "raasta"],
  ["आग", "aag"],
  ["बारिश", "baarish"],
  ["तारे", "taare"],
  ["रात", "raat"],
  ["सुबह", "subah"],
  ["साँसें", "saansein"],
  ["सांसें", "saansein"],
  ["धड़कन", "dhadkan"],
  ["मोहब्बत", "mohabbat"],
  ["जहाँ", "jahaan"],
  ["जहां", "jahaan"],
  ["कहाँ", "kahaan"],
  ["कहां", "kahaan"],
  ["यहाँ", "yahaan"],
  ["यहां", "yahaan"],
  ["वहाँ", "wahaan"],
  ["वहां", "wahaan"],
  ["बस", "bas"],
  ["अब", "ab"],
  ["जब", "jab"],
  ["तब", "tab"],
  ["सब", "sab"],
  ["साथ", "saath"],
  ["हाथ", "haath"],
  ["बात", "baat"],
  ["वक्त", "waqt"],
  ["वक़्त", "waqt"],
  ["खोया", "khoya"],
  ["सोचा", "socha"],
  ["जाना", "jaana"],
  ["आना", "aana"],
  ["होना", "hona"],
  ["रहा", "raha"],
  ["रही", "rahi"],
  ["रहे", "rahe"],
  ["मेहबूब", "mehboob"],
  ["सपना", "sapna"],
  ["सपने", "sapne"],
  ["नज़र", "nazar"],
  ["नजर", "nazar"],
  ["तुझे", "tujhe"],
  ["मुझे", "mujhe"],
];

const OVERRIDE_DICT = new Map<string, string>(
  RAW_DICTIONARY.map(([k, v]) => [normalizeNukta(k), v]),
);

const INDEPENDENT_VOWELS: Record<string, string> = {
  अ: "a",
  आ: "aa",
  इ: "i",
  ई: "ee",
  उ: "u",
  ऊ: "oo",
  ऋ: "ri",
  ऍ: "e",
  ए: "e",
  ऐ: "ai",
  ऑ: "o",
  ओ: "o",
  औ: "au",
};

const MATRAS: Record<string, string> = {
  "ा": "aa",
  "ि": "i",
  "ी": "ee",
  "ु": "u",
  "ू": "oo",
  "ृ": "ri",
  "ॅ": "e",
  "े": "e",
  "ै": "ai",
  "ॉ": "o",
  "ो": "o",
  "ौ": "au",
};

const CONSONANTS: Record<string, string> = {
  क: "k",
  ख: "kh",
  ग: "g",
  घ: "gh",
  ङ: "ng",
  च: "ch",
  छ: "chh",
  ज: "j",
  झ: "jh",
  ञ: "ny",
  ट: "t",
  ठ: "th",
  ड: "d",
  ढ: "dh",
  ण: "n",
  त: "t",
  थ: "th",
  द: "d",
  ध: "dh",
  न: "n",
  प: "p",
  फ: "ph",
  ब: "b",
  भ: "bh",
  म: "m",
  य: "y",
  र: "r",
  ल: "l",
  ळ: "l",
  व: "v",
  श: "sh",
  ष: "sh",
  स: "s",
  ह: "h",
};

const NUKTA_CONSONANTS: Record<string, string> = {
  क: "q",
  ख: "kh",
  ग: "gh",
  ज: "z",
  ड: "d",
  ढ: "dh",
  फ: "f",
  य: "y",
};

const LABIAL_STOPS = new Set(["प", "फ", "ब", "भ", "म"]);
const CLUSTER_VOWEL_KEEP_TAIL = new Set(["र", "य", "ल", "व", "ण", "न", "म"]);

const DEVANAGARI_DIGITS: Record<string, string> = {
  "०": "0",
  "१": "1",
  "२": "2",
  "३": "3",
  "४": "4",
  "५": "5",
  "६": "6",
  "७": "7",
  "८": "8",
  "९": "9",
};

interface TokenUnit {
  kind: "consonant" | "vowel" | "other";
  latin: string;
  hasInherentA: boolean;
  matra: string | null;
  halant: boolean;
  raw?: string;
}

const LEAD_PUNCT_RE = /^([()[\],.!?'""\-“”‘’]+)(.*)$/u;
const TRAIL_PUNCT_RE = /^(.*?)([()[\],.!?'""\-“”‘’।॥]+)$/u;

function transliterateDevanagariCore(normalized: string): string {
  const override = OVERRIDE_DICT.get(normalized);
  if (override) {
    return override;
  }

  const units: TokenUnit[] = [];
  let i = 0;

  while (i < normalized.length) {
    const ch = normalized[i];

    // Special 3-char conjuncts: क्ष, त्र, ज्ञ
    const next1 = normalized[i + 1];
    const next2 = normalized[i + 2];
    if (next1 === HALANT && next2) {
      let conjunct: string | null = null;
      if (ch === "क" && next2 === "ष") conjunct = "ksh";
      else if (ch === "त" && next2 === "र") conjunct = "tr";
      else if (ch === "ज" && next2 === "ञ") conjunct = "gy";

      if (conjunct) {
        let j = i + 3;
        let matra: string | null = null;
        let halant = false;
        if (normalized[j] === NUKTA) j += 1;
        if (normalized[j] === HALANT) {
          halant = true;
          j += 1;
        } else if (normalized[j] && MATRAS[normalized[j]]) {
          matra = MATRAS[normalized[j]];
          j += 1;
        }
        units.push({
          kind: "consonant",
          latin: conjunct,
          hasInherentA: !matra && !halant,
          matra,
          halant,
          raw: next2,
        });
        i = j;
        continue;
      }
    }

    if (INDEPENDENT_VOWELS[ch]) {
      units.push({
        kind: "vowel",
        latin: INDEPENDENT_VOWELS[ch],
        hasInherentA: false,
        matra: null,
        halant: false,
      });
      i += 1;
      continue;
    }

    if (CONSONANTS[ch]) {
      let j = i + 1;
      let latin = CONSONANTS[ch];
      if (normalized[j] === NUKTA) {
        latin = NUKTA_CONSONANTS[ch] ?? latin;
        j += 1;
      }

      let matra: string | null = null;
      let halant = false;
      if (normalized[j] === HALANT) {
        halant = true;
        j += 1;
      } else if (normalized[j] && MATRAS[normalized[j]]) {
        matra = MATRAS[normalized[j]];
        j += 1;
      }

      units.push({
        kind: "consonant",
        latin,
        hasInherentA: !matra && !halant,
        matra,
        halant,
        raw: ch,
      });
      i = j;
      continue;
    }

    if (ch === ANUSVARA) {
      const upcoming = normalized[i + 1] ?? "";
      units.push({
        kind: "other",
        latin: LABIAL_STOPS.has(upcoming) ? "m" : "n",
        hasInherentA: false,
        matra: null,
        halant: false,
      });
      i += 1;
      continue;
    }

    if (ch === CHANDRABINDU) {
      units.push({
        kind: "other",
        latin: "n",
        hasInherentA: false,
        matra: null,
        halant: false,
      });
      i += 1;
      continue;
    }

    if (ch === VISARGA) {
      units.push({
        kind: "other",
        latin: "h",
        hasInherentA: false,
        matra: null,
        halant: false,
      });
      i += 1;
      continue;
    }

    if (ch === "।") {
      units.push({
        kind: "other",
        latin: ".",
        hasInherentA: false,
        matra: null,
        halant: false,
      });
      i += 1;
      continue;
    }

    if (ch === "॥") {
      units.push({
        kind: "other",
        latin: ".",
        hasInherentA: false,
        matra: null,
        halant: false,
      });
      i += 1;
      continue;
    }

    if (DEVANAGARI_DIGITS[ch]) {
      units.push({
        kind: "other",
        latin: DEVANAGARI_DIGITS[ch],
        hasInherentA: false,
        matra: null,
        halant: false,
      });
      i += 1;
      continue;
    }

    // Ignore stray combining marks (nukta, halant, ZWJ/ZWNJ) and preserve ASCII.
    if (ch === NUKTA || ch === HALANT || ch === "\u200D" || ch === "\u200C") {
      i += 1;
      continue;
    }

    units.push({
      kind: "other",
      latin: ch,
      hasInherentA: false,
      matra: null,
      halant: false,
    });
    i += 1;
  }

  // Hindi schwa deletion pass (right-to-left over pronounceable vowel/consonant units).
  const keepVowel: boolean[] = units.map(
    (u) => u.kind === "vowel" || Boolean(u.matra) || u.hasInherentA,
  );

  // Word-final inherent 'a' deletion (only if word has >1 consonant/vowel unit).
  const phoneticIndices: number[] = [];
  for (let idx = 0; idx < units.length; idx += 1) {
    if (units[idx].kind === "consonant" || units[idx].kind === "vowel") {
      phoneticIndices.push(idx);
    }
  }

  if (phoneticIndices.length >= 2) {
    const lastIdx = phoneticIndices[phoneticIndices.length - 1];
    const prevIdx = phoneticIndices[phoneticIndices.length - 2];
    const lastUnit = units[lastIdx];
    const prevUnit = units[prevIdx];

    if (lastUnit.kind === "consonant" && lastUnit.hasInherentA) {
      const precededByCluster =
        prevUnit.kind === "consonant" &&
        prevUnit.halant &&
        CLUSTER_VOWEL_KEEP_TAIL.has(lastUnit.raw ?? "");
      if (!precededByCluster) {
        keepVowel[lastIdx] = false;
      }
    }
  }

  // Medial schwa deletion for CVCV patterns (right-to-left).
  for (let p = phoneticIndices.length - 2; p >= 1; p -= 1) {
    const idx = phoneticIndices[p];
    const unit = units[idx];
    if (unit.kind !== "consonant" || !unit.hasInherentA) continue;

    const prevIdx = phoneticIndices[p - 1];
    const nextIdx = phoneticIndices[p + 1];
    const prevUnit = units[prevIdx];
    const nextUnit = units[nextIdx];

    const prevHasVowel = keepVowel[prevIdx];
    const nextHasVowel = keepVowel[nextIdx];
    const prevIsCluster = prevUnit.kind === "consonant" && prevUnit.halant;
    const nextIsConjunct = nextUnit.kind === "consonant" && nextUnit.halant;

    if (prevHasVowel && nextHasVowel && !prevIsCluster && !nextIsConjunct) {
      keepVowel[idx] = false;
    }
  }

  let out = "";
  for (let idx = 0; idx < units.length; idx += 1) {
    const u = units[idx];
    out += u.latin;
    if (u.kind === "consonant") {
      if (u.matra) {
        out += u.matra;
      } else if (u.hasInherentA && keepVowel[idx]) {
        out += "a";
      }
    }
  }

  // Strip any combining diacritics to guarantee clean ASCII output.
  return out.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function containsDevanagari(text: string): boolean {
  return DEVANAGARI_RE.test(text);
}

export function transliterateWordToHinglish(word: string): string {
  if (!word || !containsDevanagari(word)) {
    return word;
  }

  let lead = "";
  let trail = "";
  let core = word;

  const leadMatch = core.match(LEAD_PUNCT_RE);
  if (leadMatch) {
    lead = leadMatch[1];
    core = leadMatch[2];
  }

  const trailMatch = core.match(TRAIL_PUNCT_RE);
  if (trailMatch) {
    core = trailMatch[1];
    trail = trailMatch[2];
  }

  // Convert trailing Devanagari danda punctuation cleanly.
  trail = trail.replace(/।|॥/g, ".");

  if (!core) {
    return `${lead}${trail}`;
  }

  // Support hyphenated compounds (e.g., "धीरे-धीरे").
  const converted = core
    .split(/(-)/)
    .map((segment) => {
      if (segment === "-" || !containsDevanagari(segment)) {
        return segment;
      }
      return transliterateDevanagariCore(normalizeNukta(segment));
    })
    .join("");

  return `${lead}${converted}${trail}`;
}

export function transliterateLineToHinglish(line: string): string {
  if (!line || !containsDevanagari(line)) {
    return line;
  }

  return line
    .split(/(\s+)/)
    .map((chunk) => {
      if (!chunk || /^\s+$/.test(chunk)) {
        return chunk;
      }
      return transliterateWordToHinglish(chunk);
    })
    .join("");
}
