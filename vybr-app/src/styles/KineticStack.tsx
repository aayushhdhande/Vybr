import "@fontsource/bricolage-grotesque/600.css";
import "@fontsource/bricolage-grotesque/700.css";
import "@fontsource/bricolage-grotesque/800.css";
import "@fontsource/syne/600.css";
import "@fontsource/syne/700.css";
import "@fontsource/syne/800.css";

import { type CSSProperties, type FC, useLayoutEffect, useMemo, useRef } from "react";
import { isMinorConnectorWord, resolvePhraseEmojis } from "../core/iconMap";
import { DEFAULT_SETTINGS, type RendererProps } from "../types/vybr";
import "./KineticStack.css";

interface PhraseWord {
  flatIdx: number;
  lineIdx: number;
  wordIdx: number;
  text: string;
  emoji: string | null;
  isMinor: boolean;
  isHero: boolean;
}

interface PhraseTimeline {
  phraseId: number;
  words: PhraseWord[];
}

function resolveKineticFont(userFontFamily: string): string {
  if (userFontFamily === DEFAULT_SETTINGS.fontFamily) {
    return "'Bricolage Grotesque', 'Syne', sans-serif";
  }
  if (/Impact|Arial Black|Display/i.test(userFontFamily)) {
    return "'Syne', 'Bricolage Grotesque', sans-serif";
  }
  return userFontFamily;
}

function getWordScale(
  textLen: number,
  hasEmoji: boolean,
  isMinor: boolean,
  isHero: boolean,
): number {
  const effectiveLen = textLen + (hasEmoji ? 2.2 : 0);
  if (effectiveLen >= 16) return 0.58;
  if (effectiveLen >= 13) return 0.72;
  if (effectiveLen >= 10) return 0.85;
  if (isMinor) return 0.82;
  if (isHero) return 1.07;
  return 1.0;
}

function seededTiltDeg(flatIdx: number, isActiveSlot: boolean): number {
  const h = Math.imul(flatIdx + 3, 2654435761) >>> 0;
  const sign = flatIdx % 2 === 0 ? -1 : 1;
  if (isActiveSlot) {
    // Subtle ±0.5° to ±1.2° tilt on active slot 0
    const mag = 0.5 + ((h % 100) / 100) * 0.7;
    return Number((sign * mag).toFixed(2));
  }
  // Expressive ±0.9° to ±2.2° tilt on slots 1-3
  const mag = 0.9 + ((h % 100) / 100) * 1.3;
  return Number((sign * mag).toFixed(2));
}

function seededOffsetXEm(flatIdx: number, isActiveSlot: boolean): number {
  if (isActiveSlot) return 0;
  const h = Math.imul(flatIdx + 7, 1597334677) >>> 0;
  const sign = flatIdx % 2 === 0 ? 1 : -1;
  const mag = 0.06 + ((h % 100) / 100) * 0.16; // 0.06..0.22em
  return Number((sign * mag).toFixed(3));
}

function seededEmojiTiltDeg(flatIdx: number): number {
  return flatIdx % 2 === 0 ? 4 : -4;
}

export const KineticStack: FC<RendererProps> = ({
  videoId,
  currentTime,
  isPlaying,
  lines,
  activeLineIndex,
  activeWordIndex,
  palette,
  settings,
}) => {
  const lastRenderedRef = useRef<{
    videoId: string | null;
    phraseId: number;
    flatIdx: number;
  }>({ videoId: null, phraseId: -1, flatIdx: -1 });

  const prevLocRef = useRef<{
    videoId: string | null;
    phraseId: number;
    flatIdx: number;
    isSnap: boolean;
  }>({ videoId: null, phraseId: -1, flatIdx: -1, isSnap: true });

  // Precompute cross-line phrase timelines, contextual emojis, and word hierarchy.
  const { phrases, lineToFlat } = useMemo(() => {
    const phraseList: PhraseTimeline[] = [];
    const lookup = new Map<
      number,
      { phraseId: number; firstFlat: number; lastFlat: number; count: number }
    >();

    let currentPhraseId = -1;
    let currentWords: Array<{
      flatIdx: number;
      lineIdx: number;
      wordIdx: number;
      text: string;
      explicitIconKey?: string;
    }> = [];

    const flushPhrase = () => {
      if (currentWords.length > 0 && currentPhraseId >= 0) {
        const emojis = resolvePhraseEmojis(
          currentWords.map((w) => ({
            text: w.text,
            lineIdx: w.lineIdx,
            explicitIconKey: w.explicitIconKey,
          })),
        );
        const words: PhraseWord[] = currentWords.map((w, idx) => {
          const emoji = emojis[idx];
          const isMinor = !emoji && isMinorConnectorWord(w.text);
          const isHero =
            Boolean(emoji) ||
            (!isMinor && w.text.length >= 4 && w.text.length <= 9);
          return {
            flatIdx: w.flatIdx,
            lineIdx: w.lineIdx,
            wordIdx: w.wordIdx,
            text: w.text,
            emoji,
            isMinor,
            isHero,
          };
        });
        phraseList.push({ phraseId: currentPhraseId, words });
      }
      currentWords = [];
    };

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
      const line = lines[lineIdx];
      const startsNewPhrase =
        currentPhraseId < 0 || (lineIdx > 0 && line.isPhraseBreakBefore === true);

      if (startsNewPhrase) {
        flushPhrase();
        currentPhraseId = phraseList.length;
      }

      const rawTokens =
        line.words.length > 0
          ? line.words.map((w) => ({ text: w.text, iconKey: w.iconKey }))
          : line.text
              .trim()
              .split(/\s+/)
              .filter(Boolean)
              .map((text) => ({ text, iconKey: undefined }));

      if (rawTokens.length === 0) continue;

      const firstFlat = currentWords.length;
      for (let wordIdx = 0; wordIdx < rawTokens.length; wordIdx += 1) {
        const tok = rawTokens[wordIdx];
        currentWords.push({
          flatIdx: currentWords.length,
          lineIdx,
          wordIdx,
          text: tok.text,
          explicitIconKey: tok.iconKey,
        });
      }

      const lastFlat = currentWords.length - 1;
      lookup.set(lineIdx, {
        phraseId: currentPhraseId,
        firstFlat,
        lastFlat,
        count: rawTokens.length,
      });
    }

    flushPhrase();
    return { phrases: phraseList, lineToFlat: lookup };
  }, [lines]);

  // Resolve active phrase/word, breath-hold, or instrumental fade-out cleanly.
  let livePhraseId = -1;
  let liveFlatIdx = -1;
  let isBreathHold = false;
  let isCleared = false;

  if (activeLineIndex >= 0 && activeLineIndex < lines.length) {
    const info = lineToFlat.get(activeLineIndex);
    if (info) {
      livePhraseId = info.phraseId;
      const clampedWord =
        activeWordIndex >= 0
          ? Math.min(activeWordIndex, info.count - 1)
          : info.count - 1;
      liveFlatIdx = info.firstFlat + clampedWord;
    }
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
      const info = lineToFlat.get(lastStarted);
      if (info) {
        livePhraseId = info.phraseId;
        liveFlatIdx = info.lastFlat;
        isBreathHold = true;
      } else {
        isCleared = true;
      }
    } else {
      isCleared = true;
    }
  } else {
    isCleared = true;
  }

  // Smooth instrumental fade-out: keep last rendered snapshot on SAME track only.
  const sameTrackSnapshot = lastRenderedRef.current.videoId === videoId;
  const renderPhraseId = isCleared
    ? sameTrackSnapshot
      ? lastRenderedRef.current.phraseId
      : -1
    : livePhraseId;
  const renderFlatIdx = isCleared
    ? sameTrackSnapshot
      ? lastRenderedRef.current.flatIdx
      : -1
    : liveFlatIdx;

  // StrictMode-safe transition tracking (read only in render, mutate ONLY in useLayoutEffect).
  const prev = prevLocRef.current;
  const locChanged =
    prev.videoId !== videoId ||
    prev.phraseId !== renderPhraseId ||
    prev.flatIdx !== renderFlatIdx;

  const isSnap = locChanged
    ? prev.videoId !== videoId ||
      prev.phraseId !== renderPhraseId ||
      renderFlatIdx < prev.flatIdx ||
      renderFlatIdx - prev.flatIdx > 2 ||
      !isPlaying
    : prev.isSnap;

  useLayoutEffect(() => {
    prevLocRef.current = {
      videoId,
      phraseId: renderPhraseId,
      flatIdx: renderFlatIdx,
      isSnap,
    };

    if (!isCleared && renderPhraseId >= 0 && renderFlatIdx >= 0) {
      lastRenderedRef.current = {
        videoId,
        phraseId: renderPhraseId,
        flatIdx: renderFlatIdx,
      };
    } else if (lastRenderedRef.current.videoId !== videoId) {
      lastRenderedRef.current = { videoId, phraseId: -1, flatIdx: -1 };
    }
  });

  const activePhrase =
    renderPhraseId >= 0 ? phrases.find((p) => p.phraseId === renderPhraseId) ?? null : null;

  const startFlat = renderFlatIdx >= 0 ? Math.max(0, renderFlatIdx - 4) : 0;
  const visibleWords =
    activePhrase && renderFlatIdx >= 0
      ? activePhrase.words.slice(startFlat, renderFlatIdx + 1)
      : [];

  const stageStyle = {
    fontFamily: resolveKineticFont(settings.fontFamily),
    "--vybr-text-scale": settings.textScale,
    "--kinetic-primary": palette.primary,
    "--kinetic-secondary": palette.secondary,
    "--kinetic-glow": palette.glow,
  } as CSSProperties;

  const shiftAnimClass =
    renderFlatIdx % 2 === 0 ? "is-shift-a" : "is-shift-b";

  return (
    <div className="kinetic-stage" style={stageStyle}>
      {/* Hidden-by-dimensions sRGB SVG vertical motion blur filters (never display:none) */}
      <svg className="kinetic-filters" aria-hidden="true">
        <defs>
          <filter
            id="vybr-kinetic-vblur-punch"
            x="-15%"
            y="-60%"
            width="130%"
            height="220%"
            colorInterpolationFilters="sRGB"
          >
            <feGaussianBlur in="SourceGraphic" stdDeviation="0 7.5" />
          </filter>
          <filter
            id="vybr-kinetic-vblur-shift"
            x="-15%"
            y="-60%"
            width="130%"
            height="220%"
            colorInterpolationFilters="sRGB"
          >
            <feGaussianBlur in="SourceGraphic" stdDeviation="0 3.5" />
          </filter>
        </defs>
      </svg>

      {/* Pure-CSS static radial ambient backlight behind active bottom slot */}
      <div
        className={`kinetic-ambient-glow ${
          isCleared || !isPlaying || visibleWords.length === 0 ? "is-hidden" : ""
        }`}
        aria-hidden="true"
      />

      {visibleWords.length > 0 && (
        <div
          className={`kinetic-stack ${isBreathHold ? "is-breath-hold" : ""} ${
            isCleared ? "is-cleared" : ""
          }`}
        >
          {visibleWords.map((item) => {
            const slotOffset = renderFlatIdx - item.flatIdx; // 0..4
            const isActiveSlot = slotOffset === 0;
            const wordLenScale = getWordScale(
              item.text.length,
              Boolean(item.emoji),
              item.isMinor,
              item.isHero,
            );
            const tiltDeg = seededTiltDeg(item.flatIdx, isActiveSlot);
            const offsetXEm = seededOffsetXEm(item.flatIdx, isActiveSlot);
            const emojiTiltDeg = seededEmojiTiltDeg(item.flatIdx);

            const slotStyle = {
              "--tilt-deg": tiltDeg,
              "--slot-x-em": offsetXEm,
            } as CSSProperties;

            const bodyStyle = {
              "--word-len-scale": wordLenScale,
              "--emoji-tilt": emojiTiltDeg,
            } as CSSProperties;

            let impulseClass = "";
            if (!isSnap && !isCleared && !isBreathHold) {
              if (isActiveSlot) {
                impulseClass = "is-punch";
              } else if (slotOffset >= 1 && slotOffset <= 3) {
                impulseClass = shiftAnimClass;
              }
            }

            const emojiPopClass =
              isActiveSlot && !isSnap && !isCleared && !isBreathHold ? "is-pop" : "";

            return (
              <div
                key={`${videoId ?? "none"}-p${renderPhraseId}-w${item.flatIdx}`}
                className={`kinetic-slot kinetic-slot--${slotOffset} ${
                  isSnap ? "is-snap" : ""
                }`}
                style={slotStyle}
              >
                <div
                  className={`kinetic-word-body ${item.isMinor ? "is-minor" : ""} ${impulseClass}`}
                  style={bodyStyle}
                >
                  <span className="kinetic-word-text">{item.text}</span>
                  {item.emoji && (
                    <span
                      className={`kinetic-emoji ${emojiPopClass}`}
                      aria-hidden="true"
                    >
                      {item.emoji}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
