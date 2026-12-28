import {
  type CSSProperties,
  type FC,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { resolvePhraseEmojis } from "../core/iconMap";
import type { LyricLine, RendererProps } from "../types/vybr";
import { resolveStyleFont } from "./fontRegistry";
import { usePrefersReducedMotion } from "./styleUtils";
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
}

interface LineCollageData {
  lineIdx: number;
  videoId: string | null;
  words: string[];
  emojis: Array<string | null>;
  tiles: TileTraits[];
  densityScale: number;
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

function buildLineCollageData(
  videoId: string | null,
  lineIdx: number,
  line: LyricLine,
): LineCollageData {
  const words =
    line.words.length > 0
      ? line.words.map((w) => w.text)
      : line.text.trim().split(/\s+/).filter(Boolean);

  const emojis =
    words.length > 0
      ? resolvePhraseEmojis(
          words.map((text, idx) => ({
            text,
            lineIdx,
            explicitIconKey: line.words[idx]?.iconKey,
          })),
        )
      : [];

  const tiles: TileTraits[] = [];
  let prevTheme: TileTheme | null = null;
  let prevFont: FontSlot | null = null;

  for (let wordIdx = 0; wordIdx < words.length; wordIdx += 1) {
    const wordText = words[wordIdx];
    const rng = {
      value: hashSeed(`${videoId ?? "demo"}-${lineIdx}-${wordIdx}-${wordText}`),
    };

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
    const rawTilt = 1.4 + nextRand(rng) * 3.0;
    const tiltDeg = Number((sign * (isLong ? Math.min(rawTilt, 2.0) : rawTilt)).toFixed(2));

    const rawScale = 0.94 + nextRand(rng) * 0.14;
    const wordScale = Number((isLong ? Math.min(rawScale, 1.0) : rawScale).toFixed(3));

    const offsetYEm = Number((-0.08 + nextRand(rng) * 0.16).toFixed(3));

    tiles.push({
      theme,
      fontSlot,
      italic,
      tiltDeg,
      wordScale,
      offsetYEm,
    });

    prevTheme = theme;
    prevFont = fontSlot;
  }

  // Guarantee at least one primary accent tile on lines with >= 3 words.
  if (words.length >= 3 && !tiles.some((t) => t.theme === "primary")) {
    let bestIdx = 0;
    let bestLen = -1;
    for (let i = 0; i < words.length; i += 1) {
      const cleanLen = words[i].replace(/[^\p{L}\p{N}]/gu, "").length;
      if (cleanLen > bestLen) {
        bestLen = cleanLen;
        bestIdx = i;
      }
    }
    tiles[bestIdx].theme = "primary";
    if (bestIdx > 0 && tiles[bestIdx - 1].theme === "primary") {
      tiles[bestIdx - 1].theme = "newsprint";
    }
    if (bestIdx + 1 < tiles.length && tiles[bestIdx + 1].theme === "primary") {
      tiles[bestIdx + 1].theme = "stark";
    }
  }

  const wordCount = words.length;
  const totalChars = line.text.length;
  const maxWordLen = Math.max(0, ...words.map((w) => w.length));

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

  // Keep at most 1 subtle tilted zine sticker emoji per line (prefer primary accent tile, else last match)
  let stickerIdx = -1;
  for (let i = emojis.length - 1; i >= 0; i -= 1) {
    if (!emojis[i]) continue;
    if (tiles[i]?.theme === "primary") {
      stickerIdx = i;
      break;
    }
    if (stickerIdx < 0) stickerIdx = i;
  }
  const cappedEmojis: Array<string | null> = new Array(words.length).fill(null);
  if (stickerIdx >= 0 && emojis[stickerIdx]) {
    cappedEmojis[stickerIdx] = emojis[stickerIdx];
  }

  return { lineIdx, videoId, words, emojis: cappedEmojis, tiles, densityScale };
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
  const reducedMotion = usePrefersReducedMotion();
  const isEco = settings.lightweightMode || reducedMotion;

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

  const currentData = useMemo<LineCollageData | null>(() => {
    if (!displayLine || displayLineIdx < 0) return null;
    const data = buildLineCollageData(videoId, displayLineIdx, displayLine);
    return data.words.length > 0 ? data : null;
  }, [videoId, displayLineIdx, displayLine]);

  // Brief exiting line overlay for clean upward crossfade (unmounted after 290ms).
  const [exitingData, setExitingData] = useState<LineCollageData | null>(null);
  const prevDataRef = useRef<LineCollageData | null>(null);
  const exitTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const prev = prevDataRef.current;
    prevDataRef.current = currentData;

    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }

    const shouldCrossfade =
      !isEco &&
      prev !== null &&
      prev.videoId === (currentData?.videoId ?? null) &&
      prev.lineIdx !== (currentData?.lineIdx ?? -1) &&
      (currentData === null || Math.abs(currentData.lineIdx - prev.lineIdx) <= 2);

    if (shouldCrossfade) {
      setExitingData(prev);
      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null;
        setExitingData(null);
      }, 290);
    } else {
      setExitingData(null);
    }

    return () => {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
    };
  }, [currentData, isEco]);

  const stageStyle = {
    "--vybr-text-scale": settings.textScale,
  } as CSSProperties;

  const renderCollage = (
    data: LineCollageData,
    options: {
      isExiting: boolean;
      revealedWordIdx: number;
      breathHold: boolean;
    },
  ) => {
    const collageStyle = {
      "--line-density-scale": data.densityScale,
    } as CSSProperties;

    return (
      <div
        key={`${options.isExiting ? "exit" : "curr"}-${data.videoId ?? "none"}-${data.lineIdx}`}
        className={`vybr-cutout-collage ${
          options.isExiting ? "is-exiting" : "is-current"
        } ${options.breathHold ? "is-breath-hold" : ""}`}
        style={collageStyle}
        aria-hidden={options.isExiting}
      >
        {data.words.map((wordText, wordIdx) => {
          const trait = data.tiles[wordIdx];
          if (!trait) return null;

          const isRevealed = options.isExiting || wordIdx <= options.revealedWordIdx;
          const isActive =
            !options.isExiting &&
            !options.breathHold &&
            wordIdx === options.revealedWordIdx;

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
            "--tilt": `calc(${trait.tiltDeg}deg * var(--tilt-mult, 1))`,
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
              key={`${data.lineIdx}-${wordIdx}`}
              className={`cutout-slot ${isRevealed ? "is-revealed" : ""} ${
                isActive ? "is-active" : ""
              }`}
              style={slotStyle}
            >
              <span
                className={`cutout-tile ${
                  trait.theme === "charcoal" ? "cutout-tile--charcoal" : ""
                } ${isExtremeWord ? "cutout-tile--wrap" : ""}`}
                style={tileStyle}
              >
                {wordText}
                {data.emojis[wordIdx] && (
                  <span
                    className={`cutout-emoji${isRevealed ? " is-shown" : ""}`}
                    aria-hidden="true"
                    style={
                      {
                        "--sticker-tilt": `${(wordIdx % 2 === 0 ? 11 : -10)}deg`,
                      } as CSSProperties
                    }
                  >
                    {data.emojis[wordIdx]}
                  </span>
                )}
              </span>
            </span>
          );
        })}
      </div>
    );
  };

  const revealedWordIndex =
    !displayLine || !currentData
      ? -1
      : isBreathHold || displayLine.words.length === 0 || activeWordIndex < 0
        ? currentData.words.length - 1
        : Math.min(activeWordIndex, currentData.words.length - 1);

  return (
    <div
      className={`vybr-cutout-stage ${isEco ? "is-eco" : ""}`}
      style={stageStyle}
    >
      {exitingData &&
        renderCollage(exitingData, {
          isExiting: true,
          revealedWordIdx: exitingData.words.length - 1,
          breathHold: false,
        })}
      {currentData &&
        renderCollage(currentData, {
          isExiting: false,
          revealedWordIdx: revealedWordIndex,
          breathHold: isBreathHold,
        })}
    </div>
  );
};
