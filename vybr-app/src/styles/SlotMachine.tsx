import { type CSSProperties, type FC } from "react";
import { resolveWordEmoji, resolveWordIcon } from "../core/iconMap";
import type { RendererProps } from "../types/vybr";
import { resolveStyleFont } from "./fontRegistry";
import {
  ensureContrastHex,
  extractWordsSafe,
  InlineIconSvg,
} from "./styleUtils";
import "./SlotMachine.css";

export const SlotMachine: FC<RendererProps> = ({
  videoId,
  currentTime,
  lines,
  activeLineIndex,
  activeWordIndex,
  palette,
  settings,
}) => {
  let displayLineIdx = activeLineIndex;
  if (displayLineIdx < 0 && lines.length > 0) {
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      if (lines[i].startTime <= currentTime) {
        displayLineIdx = i;
        break;
      }
    }
  }

  const activeLine =
    displayLineIdx >= 0 && displayLineIdx < lines.length
      ? lines[displayLineIdx]
      : null;
  const words = activeLine ? extractWordsSafe(activeLine) : [];
  const hasNativeWords = Boolean(activeLine && activeLine.words.length > 0);

  const clampedWordIdx =
    activeLineIndex >= 0 && hasNativeWords && activeWordIndex >= 0
      ? Math.min(activeWordIndex, Math.max(0, words.length - 1))
      : Math.max(0, words.length - 1);

  const chunkIdx = Math.floor(clampedWordIdx / 3);
  const chunkStart = chunkIdx * 3;
  const chunkWords = words.slice(chunkStart, chunkStart + 3);

  const activeColor = ensureContrastHex(palette.primary);
  const secondaryColor = ensureContrastHex(palette.secondary);

  // Pick icon for active word, falling back to any matched word in chunk, then geometric music glyph
  let drumIconId = null;
  let drumEmoji: string | null = null;
  if (chunkWords.length > 0) {
    const activeW = words[clampedWordIdx];
    if (activeW) {
      drumIconId = resolveWordIcon(activeW.text, activeW.iconKey);
      if (!drumIconId) drumEmoji = resolveWordEmoji(activeW.text, activeW.iconKey);
    }
    if (!drumIconId && !drumEmoji) {
      for (const cw of chunkWords) {
        drumIconId = resolveWordIcon(cw.text, cw.iconKey);
        if (drumIconId) break;
        drumEmoji = resolveWordEmoji(cw.text, cw.iconKey);
        if (drumEmoji) break;
      }
    }
  }

  const stageStyle = {
    fontFamily: resolveStyleFont("slot-machine", settings.fontFamily),
    "--vybr-text-scale": settings.textScale,
  } as CSSProperties;

  if (!activeLine || chunkWords.length === 0) {
    return <div className="vybr-slot-stage" style={stageStyle} />;
  }

  const drumKey = `${videoId ?? "d"}-${displayLineIdx}-${chunkIdx}-${drumIconId ?? drumEmoji ?? "note"}`;

  return (
    <div className="vybr-slot-stage" style={stageStyle}>
      <div className="vybr-slot-machine">
        {/* Left Mechanical Icon Drum */}
        <div
          className="vybr-slot-icon-drum"
          style={{ borderColor: `${activeColor}55` }}
          aria-hidden="true"
        >
          <span
            key={drumKey}
            className="vybr-slot-icon-inner"
            style={{ color: activeColor }}
          >
            {drumIconId ? (
              <InlineIconSvg iconId={drumIconId} size="0.95em" />
            ) : drumEmoji ? (
              drumEmoji
            ) : (
              <InlineIconSvg iconId="music" size="0.88em" />
            )}
          </span>
        </div>

        {/* 1-3 Word Reels */}
        <div className="vybr-slot-reels">
          {chunkWords.map((w, localIdx) => {
            const globalIdx = chunkStart + localIdx;
            const isCurrent =
              activeLineIndex >= 0 && hasNativeWords && globalIdx === clampedWordIdx;
            const isSung =
              !hasNativeWords || activeLineIndex < 0 || globalIdx < clampedWordIdx;
            const stateClass = isCurrent
              ? "vybr-slot-word--active"
              : isSung
                ? "vybr-slot-word--sung"
                : "vybr-slot-word--upcoming";

            return (
              <div
                key={`${videoId ?? "d"}-${displayLineIdx}-c${chunkIdx}-r${localIdx}`}
                className={`vybr-slot-window ${isCurrent ? "is-active" : ""}`}
                style={{
                  animationDelay: `${localIdx * 35}ms`,
                  borderColor: isCurrent ? activeColor : undefined,
                }}
              >
                <span
                  className={`vybr-slot-word ${stateClass}`}
                  style={{
                    color: isCurrent
                      ? activeColor
                      : isSung
                        ? secondaryColor
                        : "#FFFFFF",
                  }}
                >
                  {w.text}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
