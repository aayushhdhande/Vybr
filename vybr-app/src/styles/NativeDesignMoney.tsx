import { type CSSProperties, type FC, useMemo } from "react";
import type { RendererProps } from "../types/vybr";
import { resolveStyleFont } from "./fontRegistry";
import {
  extractWordsSafe,
  hashString,
  mulberry32,
  usePrefersReducedMotion,
} from "./styleUtils";
import "./NativeDesignMoney.css";

export interface NativeDesignMoneyProps extends RendererProps {
  trackTitle?: string;
  trackArtist?: string;
}

type PayArchetype = "cash" | "pay-light" | "card-spend";

interface TxSeed {
  amount: number;
  positive: boolean;
  archetype: PayArchetype;
  merchantColor: string;
}

const PAY_CYCLE: readonly PayArchetype[] = ["cash", "pay-light", "card-spend"];
const MERCHANT_COLORS = ["#FF9F0A", "#0A84FF", "#FF375F", "#BF5AF2"] as const;

export const NativeDesignMoney: FC<NativeDesignMoneyProps> = ({
  videoId,
  currentTime,
  isPlaying,
  lines,
  activeLineIndex,
  activeWordIndex,
  settings,
}) => {
  const reducedMotion = usePrefersReducedMotion();

  const txSeeds = useMemo<TxSeed[]>(() => {
    return lines.map((line, i) => {
      const rng = mulberry32(hashString(`${videoId ?? "d"}|pay|${i}|${line.text}`));
      const archetype = PAY_CYCLE[i % PAY_CYCLE.length];
      const positive = archetype === "cash";
      const dollars = Math.floor((positive ? 25 : 4) + rng() * (positive ? 140 : 48));
      const cents = [0, 50, 99][Math.floor(rng() * 3)];
      return {
        amount: dollars + cents / 100,
        positive,
        archetype,
        merchantColor: MERCHANT_COLORS[i % MERCHANT_COLORS.length],
      };
    });
  }, [lines, videoId]);

  let displayLineIdx = activeLineIndex;
  if (displayLineIdx < 0 && lines.length > 0) {
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      if (lines[i].startTime <= currentTime) {
        displayLineIdx = i;
        break;
      }
    }
  }

  const fontFamily = resolveStyleFont("native-money", settings.fontFamily);
  const stageStyle = {
    fontFamily,
    "--vybr-text-scale": settings.textScale,
  } as CSSProperties;

  const visibleIndices: number[] = [];
  if (displayLineIdx >= 0) {
    const start = Math.max(0, displayLineIdx - 2);
    for (let i = start; i <= displayLineIdx; i += 1) {
      visibleIndices.push(i);
    }
  }

  const paused = !isPlaying || reducedMotion;

  return (
    <div
      className={`ndm-pay-stage ${paused ? "is-paused" : ""} ${
        reducedMotion ? "is-reduced" : ""
      }`}
      style={stageStyle}
    >
      <div className="ndm-pay-reel">
        {visibleIndices.map((lIdx) => {
          const line = lines[lIdx];
          const tx = txSeeds[lIdx];
          const depth = displayLineIdx - lIdx; // 0 = hero, 1 = prev, 2 = older
          const isHero = depth === 0;
          const isCurrentLine = lIdx === activeLineIndex;
          const words = extractWordsSafe(line);
          const hasNativeWords = line.words.length > 0;

          let progress = 1;
          if (isCurrentLine && hasNativeWords && words.length > 0 && activeWordIndex >= 0) {
            progress = (Math.min(activeWordIndex, words.length - 1) + 1) / words.length;
          } else if (isCurrentLine && line.endTime > line.startTime) {
            progress = Math.max(
              0,
              Math.min(
                1,
                (currentTime - line.startTime) / (line.endTime - line.startTime),
              ),
            );
          }

          const liveVal = isHero ? tx.amount * progress : tx.amount;
          const amountStr = `${tx.positive ? "+" : "-"}$${liveVal.toFixed(2)}`;
          const isLight = tx.archetype === "pay-light";
          const isDone = progress >= 0.999 || !isCurrentLine;

          const wrapClass = `ndm-pay-slot ${
            isHero ? "is-hero" : depth === 1 ? "is-prev-1" : "is-prev-2"
          }`;

          return (
            <div
              key={`pay-${videoId ?? "d"}-${lIdx}`}
              className={wrapClass}
              style={{ zIndex: 10 - depth }}
            >
              <div
                className={`ndm-pay-card ndm-pay-card--${tx.archetype}`}
              >
                {tx.archetype === "card-spend" && (
                  <div className="ndm-pay-shimmer" aria-hidden="true" />
                )}

                {/* Top row: Brand pill / checkmark + live amount */}
                <div className="ndm-pay-top">
                  {tx.archetype === "cash" && (
                    <span className="ndm-pay-pill">Apple Cash</span>
                  )}
                  {tx.archetype === "pay-light" && (
                    <div className="ndm-pay-check-wrap">
                      <div className={`ndm-pay-check ${isDone ? "is-done" : ""}`}>
                        <svg
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="#FFFFFF"
                          strokeWidth="3"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M5 13l4 4L19 7" />
                        </svg>
                      </div>
                      <span className="ndm-pay-done-txt">
                        {isDone ? "Done" : "Paying"}
                      </span>
                    </div>
                  )}
                  {tx.archetype === "card-spend" && (
                    <div className="ndm-pay-merchant">
                      <span
                        className="ndm-pay-dot"
                        style={{ background: tx.merchantColor }}
                      />
                      <span className="ndm-pay-card-lbl">Apple Card</span>
                    </div>
                  )}

                  <span
                    key={isHero && activeWordIndex >= 0 ? `${lIdx}-${activeWordIndex}` : undefined}
                    className={`ndm-pay-amount ${
                      tx.positive
                        ? "is-green"
                        : isLight
                          ? "is-dark"
                          : "is-white"
                    }`}
                  >
                    {amountStr}
                  </span>
                </div>

                {/* Oversized hero lyric body with clean word-by-word lighting */}
                <div
                  className={`ndm-pay-lyric ${
                    isLight ? "ndm-pay-lyric--light" : "ndm-pay-lyric--dark"
                  }`}
                >
                  {hasNativeWords && isCurrentLine
                    ? words.map((w, wIdx) => {
                        const isWordActive = wIdx === activeWordIndex;
                        const isWordSung =
                          activeWordIndex >= 0 && wIdx < activeWordIndex;
                        const cls = isWordActive
                          ? "is-active"
                          : isWordSung
                            ? "is-sung"
                            : "is-upcoming";
                        return (
                          <span
                            key={isWordActive ? `${wIdx}-act` : wIdx}
                            className={`ndm-pay-word ${
                              isLight
                                ? "ndm-pay-word--light"
                                : "ndm-pay-word--dark"
                            } ${cls}`}
                          >
                            {w.text}
                          </span>
                        );
                      })
                    : line.text}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
