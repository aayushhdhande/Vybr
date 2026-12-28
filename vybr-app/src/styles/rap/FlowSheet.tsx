import { type CSSProperties, type FC, useMemo } from "react";
import type { RendererProps } from "../../types/vybr";
import { resolveStyleFont } from "../fontRegistry";
import { usePrefersReducedMotion } from "../styleUtils";
import {
  computeWindowRhymeFamilies,
  hasRealWordTimings,
  parseBarTokens,
  RHYME_PALETTE,
  resolveTokenEmojis,
} from "./rapHelpers";
import "./FlowSheet.css";

const WINDOW_SIZE = 5;
const MAX_EMOJIS_PER_BAR = 1;

export const FlowSheet: FC<RendererProps> = ({
  lines,
  activeLineIndex,
  activeWordIndex,
  currentTime,
  isPlaying,
  settings,
}) => {
  const prefersReduced = usePrefersReducedMotion();
  const isReduced = settings.lightweightMode || prefersReduced;

  // Seek-safe active display index resolution
  const displayLineIdx = useMemo(() => {
    if (lines.length === 0) return -1;
    if (activeLineIndex >= 0 && activeLineIndex < lines.length) {
      return activeLineIndex;
    }
    let lastStarted = -1;
    for (let i = 0; i < lines.length; i += 1) {
      if (lines[i].startTime <= currentTime) {
        lastStarted = i;
      } else {
        break;
      }
    }
    return lastStarted >= 0 ? lastStarted : 0;
  }, [lines, activeLineIndex, currentTime]);

  const windowStartIndex = useMemo(() => {
    if (lines.length <= WINDOW_SIZE) return 0;
    const desired = displayLineIdx - 1;
    return Math.max(0, Math.min(lines.length - WINDOW_SIZE, desired));
  }, [lines.length, displayLineIdx]);

  // Parse visible 4-5 bars, compute rhyme families, and resolve contextual emojis
  // strictly keyed to windowStartIndex (never recomputed on word ticks).
  const windowData = useMemo(() => {
    if (lines.length === 0) {
      return {
        bars: [],
        tokenFamilyMap: new Map<string, number>(),
        barEmojiMap: new Map<number, string>(),
      };
    }

    const endIdx = Math.min(lines.length, windowStartIndex + WINDOW_SIZE);
    const bars = [];
    for (let i = windowStartIndex; i < endIdx; i += 1) {
      bars.push(parseBarTokens(lines[i], i));
    }

    const { tokenFamilyMap } = computeWindowRhymeFamilies(bars);

    // Build phrase-aware emoji query across the visible window
    const flatTokens: Array<{
      lineIdx: number;
      origIndex: number;
      text: string;
      iconKey?: string;
    }> = [];
    for (let b = 0; b < bars.length; b += 1) {
      const bar = bars[b];
      for (let t = 0; t < bar.mainTokens.length; t += 1) {
        const tok = bar.mainTokens[t];
        flatTokens.push({
          lineIdx: bar.lineIndex,
          origIndex: tok.origIndex,
          text: tok.text,
          iconKey: tok.iconKey,
        });
      }
    }

    const resolved = resolveTokenEmojis(flatTokens);
    const barEmojiMap = new Map<number, string>();
    const perBarCount = new Map<number, number>();

    // Pick at most 1 high-signal emoji per bar (last match for strongest punch)
    for (let i = flatTokens.length - 1; i >= 0; i -= 1) {
      const emoji = resolved[i];
      if (!emoji) continue;
      const ft = flatTokens[i];
      const count = perBarCount.get(ft.lineIdx) ?? 0;
      if (count >= MAX_EMOJIS_PER_BAR) continue;
      perBarCount.set(ft.lineIdx, count + 1);
      barEmojiMap.set(ft.lineIdx, emoji);
    }

    return { bars, tokenFamilyMap, barEmojiMap };
  }, [lines, windowStartIndex]);

  const fontFamily = resolveStyleFont("flow-sheet", settings.fontFamily);
  const fontSizeStyle: CSSProperties = {
    fontFamily,
    fontSize: `calc(clamp(20px, 2.8vw, 34px) * ${settings.textScale})`,
  };

  const activeOffsetInWindow = Math.max(0, displayLineIdx - windowStartIndex);
  // Subtle centering bias so the active bar stays visually anchored as the window scrolls
  const shiftEm = (1 - Math.min(2, activeOffsetInWindow)) * 0.25;

  return (
    <div
      className={`fs-stage${isPlaying ? "" : " is-paused"}${isReduced ? " is-reduced" : ""}`}
    >
      <div className="fs-viewport">
        <div
          className="fs-track"
          style={{
            transform: `translate3d(0, ${shiftEm.toFixed(2)}em, 0)`,
          }}
        >
          {windowData.bars.map((bar) => {
            const isCurrentBar =
              activeLineIndex >= 0 && bar.lineIndex === activeLineIndex;
            const diff = bar.lineIndex - displayLineIdx;
            const barStateClass = isCurrentBar
              ? "is-active"
              : diff < 0
                ? "is-prev"
                : diff === 1
                  ? "is-next"
                  : "is-far";

            const line = lines[bar.lineIndex];
            const wordSynced = line ? hasRealWordTimings(line) : false;
            const marginEmoji = windowData.barEmojiMap.get(bar.lineIndex) ?? null;

            return (
              <div
                key={`${bar.lineId}-${bar.lineIndex}`}
                className={`fs-bar ${barStateClass}`}
                style={fontSizeStyle}
              >
                <span className="fs-margin-emoji" aria-hidden="true">
                  {marginEmoji ? (
                    <span className="fs-margin-emoji-glyph">{marginEmoji}</span>
                  ) : null}
                </span>
                <div className="fs-bar-content">
                {bar.mainTokens.map((tok) => {
                  const key = `${bar.lineIndex}:${tok.origIndex}`;
                  const familyId = windowData.tokenFamilyMap.get(key);
                  const rhymeSpec =
                    familyId !== undefined ? RHYME_PALETTE[familyId] : undefined;

                  let wordState = "is-upcoming";
                  if (isCurrentBar) {
                    if (!wordSynced) {
                      wordState = "is-sung";
                    } else if (activeWordIndex === tok.origIndex) {
                      wordState = "is-active";
                    } else if (
                      activeWordIndex >= 0 &&
                      tok.origIndex < activeWordIndex
                    ) {
                      wordState = "is-sung";
                    }
                  }

                  const wordStyle = rhymeSpec
                    ? ({
                        "--rhyme-bg": rhymeSpec.bg,
                        "--rhyme-border": rhymeSpec.border,
                        "--rhyme-text": rhymeSpec.text,
                      } as CSSProperties)
                    : undefined;

                  return (
                    <span key={key} className="fs-word-wrap">
                      <span
                        className={`fs-word ${wordState}${rhymeSpec ? " has-rhyme" : ""}`}
                        style={wordStyle}
                      >
                        {tok.text}
                      </span>
                    </span>
                  );
                })}

                {bar.adLibGroups.map((group) => {
                  let adLibState = "is-upcoming";
                  if (isCurrentBar) {
                    if (!wordSynced) {
                      adLibState = "is-sung";
                    } else if (
                      activeWordIndex >= group.firstOrigIndex &&
                      activeWordIndex <= group.lastOrigIndex
                    ) {
                      adLibState = "is-active";
                    } else if (
                      activeWordIndex > group.lastOrigIndex
                    ) {
                      adLibState = "is-sung";
                    }
                  }
                  return (
                    <span
                      key={`ad-${bar.lineIndex}-${group.groupId}`}
                      className={`fs-adlib ${adLibState}`}
                    >
                      {group.text}
                    </span>
                  );
                })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
