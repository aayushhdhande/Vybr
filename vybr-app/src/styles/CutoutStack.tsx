import { type CSSProperties, type FC, useMemo } from "react";
import { resolveStyleFont } from "./fontRegistry";
import { resolvePhraseEmojis } from "../core/iconMap";
import type { RendererProps } from "../types/vybr";
import "./CutoutStack.css";

type TileTheme = "newsprint" | "stark" | "charcoal" | "primary" | "secondary";
type FontSlot = 0 | 1 | 2 | 3;

interface TileTraits {
  theme: TileTheme;
  fontSlot: FontSlot;
  italic: boolean;
  tiltDeg: number;
  wordScale: number;
  offsetYEm: number;
  hasTape: boolean;
}

const ALL_THEMES: readonly TileTheme[] = [
  "newsprint",
  "stark",
  "charcoal",
  "primary",
  "secondary",
];

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function nextRand(state: { value: number }): number {
  // Deterministic Mulberry32 step -> [0, 1)
  state.value = (state.value + 0x6d2b79f5) >>> 0;
  let t = state.value;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function pickWeightedTheme(roll: number): TileTheme {
  if (roll < 0.36) return "newsprint";
  if (roll < 0.56) return "stark";
  if (roll < 0.74) return "charcoal";
  if (roll < 0.90) return "primary";
  return "secondary";
}

function getContrastInk(hex: string): "#0A0A0D" | "#FFFFFF" {
  const cleaned = hex.trim().replace(/^#/, "");
  let r = 255;
  let g = 255;
  let b = 255;

  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    r = parseInt(cleaned[0] + cleaned[0], 16);
    g = parseInt(cleaned[1] + cleaned[1], 16);
    b = parseInt(cleaned[2] + cleaned[2], 16);
  } else if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    r = parseInt(cleaned.slice(0, 2), 16);
    g = parseInt(cleaned.slice(2, 4), 16);
    b = parseInt(cleaned.slice(4, 6), 16);
  } else {
    return "#FFFFFF";
  }

  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance >= 0.58 ? "#0A0A0D" : "#FFFFFF";
}

function resolveFontStyle(
  fontSlot: FontSlot,
  italic: boolean,
  userFontFamily: string,
): CSSProperties {
  const isAuto = !userFontFamily || userFontFamily === "auto";
  const resolved = resolveStyleFont("cutout", userFontFamily);

  // When the user explicitly overrides the font, apply it uniformly across every tile.
  if (!isAuto) {
    return {
      fontFamily: resolved,
      fontWeight: fontSlot === 0 ? 900 : 800,
      textTransform: fontSlot === 0 ? "uppercase" : "none",
      letterSpacing: fontSlot === 0 ? "-0.02em" : "-0.01em",
      fontStyle: fontSlot === 1 && italic ? "italic" : "normal",
    };
  }

  if (fontSlot === 0) {
    return {
      fontFamily: resolved,
      fontWeight: 900,
      textTransform: "uppercase",
      letterSpacing: "-0.02em",
      fontStyle: "normal",
    };
  }
  if (fontSlot === 1) {
    return {
      fontFamily: resolveStyleFont("wall", "auto"),
      fontWeight: 700,
      textTransform: "none",
      letterSpacing: "0em",
      fontStyle: italic ? "italic" : "normal",
    };
  }
  if (fontSlot === 2) {
    return {
      fontFamily: resolveStyleFont("codestyle", "auto"),
      fontWeight: 700,
      textTransform: "none",
      letterSpacing: "0.02em",
      fontStyle: "normal",
    };
  }
  return {
    fontFamily: resolved,
    fontWeight: 800,
    textTransform: "none",
    letterSpacing: "-0.01em",
    fontStyle: "normal",
  };
}

export const CutoutStack: FC<RendererProps> = ({
  videoId,
  currentTime,
  lines,
  activeLineIndex,
  activeWordIndex,
  palette,
  settings,
}) => {
  // Resolve display line and short breath-hold window cleanly on seeks & pauses.
  let displayLineIdx = -1;
  let isBreathHold = false;

  if (activeLineIndex >= 0 && activeLineIndex < lines.length) {
    displayLineIdx = activeLineIndex;
    isBreathHold = false;
  } else if (lines.length > 0) {
    let lastStarted = -1;
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      if (lines[i].startTime <= currentTime) {
        lastStarted = i;
        break;
      }
    }
    if (
      lastStarted >= 0 &&
      lastStarted + 1 < lines.length &&
      lines[lastStarted + 1].startTime - lines[lastStarted].endTime < 1.6 &&
      lines[lastStarted + 1].isPhraseBreakBefore !== true
    ) {
      displayLineIdx = lastStarted;
      isBreathHold = true;
    }
  }

  const displayLine =
    displayLineIdx >= 0 && displayLineIdx < lines.length ? lines[displayLineIdx] : null;

  const displayWords = useMemo<string[]>(() => {
    if (!displayLine) return [];
    if (displayLine.words.length > 0) {
      return displayLine.words.map((w) => w.text);
    }
    return displayLine.text.trim().split(/\s+/).filter(Boolean);
  }, [displayLine]);

  const wordEmojis = useMemo<Array<string | null>>(() => {
    if (!displayLine || displayWords.length === 0) return [];
    const inputs = displayWords.map((text, idx) => ({
      text,
      lineIdx: displayLineIdx,
      explicitIconKey: displayLine.words[idx]?.iconKey,
    }));
    return resolvePhraseEmojis(inputs);
  }, [displayLine, displayLineIdx, displayWords]);

  // Precompute deterministic structural tile traits (independent of live colors/fonts).
  const tiles = useMemo<TileTraits[]>(() => {
    if (displayLineIdx < 0 || displayWords.length === 0) return [];

    const result: TileTraits[] = [];
    let prevTheme: TileTheme | null = null;
    let prevFont: FontSlot | null = null;

    for (let wordIdx = 0; wordIdx < displayWords.length; wordIdx += 1) {
      const wordText = displayWords[wordIdx];
      const rng = { value: hashSeed(`${videoId ?? "demo"}-${displayLineIdx}-${wordIdx}-${wordText}`) };

      let theme = pickWeightedTheme(nextRand(rng));
      if (theme === prevTheme) {
        const candidates = ALL_THEMES.filter((t) => t !== prevTheme);
        theme = candidates[Math.floor(nextRand(rng) * candidates.length)];
      }

      let fontSlot = Math.floor(nextRand(rng) * 4) as FontSlot;
      if (fontSlot === prevFont) {
        fontSlot = ((fontSlot + 1 + Math.floor(nextRand(rng) * 3)) % 4) as FontSlot;
      }

      const italic = fontSlot === 1 && nextRand(rng) < 0.48;
      const isLong = wordText.length >= 11;
      const sign = wordIdx % 2 === 0 ? -1 : 1;
      const rawTilt = 1.4 + nextRand(rng) * 3.4;
      const tiltDeg = Number((sign * (isLong ? Math.min(rawTilt, 2.2) : rawTilt)).toFixed(2));

      const rawScale = 0.94 + nextRand(rng) * 0.16;
      const wordScale = Number((isLong ? Math.min(rawScale, 1.0) : rawScale).toFixed(3));

      const offsetYEm = Number((-0.1 + nextRand(rng) * 0.2).toFixed(3));
      const hasTape = theme !== "charcoal" && nextRand(rng) < 0.22;

      result.push({
        theme,
        fontSlot,
        italic,
        tiltDeg,
        wordScale,
        offsetYEm,
        hasTape,
      });

      prevTheme = theme;
      prevFont = fontSlot;
    }

    // Guarantee at least one primary accent tile on lines with >= 3 words,
    // highlighting the longest impactful word while respecting anti-repeat.
    if (displayWords.length >= 3 && !result.some((t) => t.theme === "primary")) {
      let bestIdx = 0;
      let bestLen = -1;
      for (let i = 0; i < displayWords.length; i += 1) {
        const cleanLen = displayWords[i].replace(/[^\p{L}\p{N}]/gu, "").length;
        if (cleanLen > bestLen) {
          bestLen = cleanLen;
          bestIdx = i;
        }
      }
      result[bestIdx].theme = "primary";
      if (bestIdx > 0 && result[bestIdx - 1].theme === "primary") {
        result[bestIdx - 1].theme = "newsprint";
      }
      if (bestIdx + 1 < result.length && result[bestIdx + 1].theme === "primary") {
        result[bestIdx + 1].theme = "stark";
      }
    }

    return result;
  }, [videoId, displayLineIdx, displayWords]);

  if (!displayLine || displayWords.length === 0) {
    return <div className="vybr-cutout-stage" />;
  }

  const revealedWordIndex =
    isBreathHold || displayLine.words.length === 0 || activeWordIndex < 0
      ? displayWords.length - 1
      : Math.min(activeWordIndex, displayWords.length - 1);

  const wordCount = displayWords.length;
  const totalChars = displayLine.text.length;
  const maxWordLen = Math.max(0, ...displayWords.map((w) => w.length));

  let densityScale = 0.72;
  if (wordCount <= 4 && totalChars <= 26) {
    densityScale = 1.16;
  } else if (wordCount <= 8 && totalChars <= 52) {
    densityScale = 1.0;
  } else if (wordCount <= 12 && totalChars <= 78) {
    densityScale = 0.84;
  }
  if (maxWordLen >= 14) {
    densityScale = Math.min(densityScale, 0.8);
  }

  const stageStyle = {
    "--vybr-text-scale": settings.textScale,
    "--line-density-scale": densityScale,
  } as CSSProperties;

  return (
    <div className="vybr-cutout-stage" style={stageStyle}>
      <div
        key={`${videoId ?? "none"}-${displayLineIdx}`}
        className={`vybr-cutout-collage ${isBreathHold ? "is-breath-hold" : ""}`}
      >
        {displayWords.map((wordText, wordIdx) => {
          const trait = tiles[wordIdx];
          if (!trait) return null;

          const isRevealed = wordIdx <= revealedWordIndex;
          const isActive = wordIdx === revealedWordIndex && !isBreathHold;

          let backgroundColor = "#F4F0E6";
          let color = "#111114";
          if (trait.theme === "stark") {
            backgroundColor = "#FFFFFF";
            color = "#0A0A0C";
          } else if (trait.theme === "charcoal") {
            backgroundColor = "#1C1C21";
            color = "#F4F4F6";
          } else if (trait.theme === "primary") {
            backgroundColor = palette.primary;
            color = getContrastInk(palette.primary);
          } else if (trait.theme === "secondary") {
            backgroundColor = palette.secondary;
            color = getContrastInk(palette.secondary);
          }

          const slotStyle = {
            "--offset-y-em": trait.offsetYEm,
            "--tilt-deg": trait.tiltDeg,
            "--word-scale": trait.wordScale,
          } as CSSProperties;

          const tileStyle: CSSProperties = {
            backgroundColor,
            color,
            ...resolveFontStyle(trait.fontSlot, trait.italic, settings.fontFamily),
          };

          const isExtremeWord = wordText.length >= 18;

          return (
            <span
              key={`${displayLineIdx}-${wordIdx}`}
              className={`cutout-slot ${isRevealed ? "is-revealed" : ""} ${
                isActive ? "is-active" : ""
              }`}
              style={slotStyle}
            >
              <span
                className={`cutout-tile ${
                  trait.theme === "charcoal" ? "cutout-tile--charcoal" : ""
                } ${trait.hasTape ? "has-tape" : ""} ${
                  isExtremeWord ? "cutout-tile--wrap" : ""
                }`}
                style={tileStyle}
              >
                {wordText}
                {wordEmojis[wordIdx] && (
                  <span
                    aria-hidden="true"
                    style={{
                      fontFamily: '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif',
                      fontSize: "0.84em",
                      marginLeft: "0.2em",
                      verticalAlign: "-0.04em",
                      display: "inline-block",
                    }}
                  >
                    {wordEmojis[wordIdx]}
                  </span>
                )}
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
};
