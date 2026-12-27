import {
  type CSSProperties,
  type FC,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { resolvePhraseEmojis, resolveWordIcon } from "../core/iconMap";
import type { RendererProps } from "../types/vybr";
import { resolveStyleFont } from "./fontRegistry";
import {
  ensureContrastHex,
  extractWordsSafe,
  InlineIconSvg,
  usePrefersReducedMotion,
} from "./styleUtils";
import "./SilkStyle.css";

function hexWithAlpha(hex: string, alpha: number): string {
  const cleaned = (hex || "").trim().replace(/^#/, "");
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
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const SilkStyle: FC<RendererProps> = ({
  videoId,
  currentTime,
  isPlaying,
  lines,
  activeLineIndex,
  activeWordIndex,
  palette,
  settings,
}) => {
  const reducedMotion = usePrefersReducedMotion();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const spotRef = useRef<HTMLDivElement | null>(null);
  const wordRefs = useRef<Array<HTMLSpanElement | null>>([]);

  const lineEmojisByIdx = useMemo(() => {
    return lines.map((line, lIdx) => {
      const ws = extractWordsSafe(line);
      if (ws.length === 0) return [] as Array<string | null>;
      return resolvePhraseEmojis(
        ws.map((w) => ({
          text: w.text,
          lineIdx: lIdx,
          explicitIconKey: w.iconKey,
        })),
      );
    });
  }, [lines]);

  // Deterministic line selection (holds last started line during pauses)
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
  const prevLine =
    displayLineIdx > 0 && displayLineIdx - 1 < lines.length
      ? lines[displayLineIdx - 1]
      : null;

  const activeColor = ensureContrastHex(palette.primary);
  const secondaryColor = ensureContrastHex(palette.secondary);
  const fontFamily = resolveStyleFont("silk", settings.fontFamily);
  const isCurrentLine = displayLineIdx === activeLineIndex;
  const hasNativeWords = Boolean(activeLine && activeLine.words.length > 0);
  const spotlightIdx =
    hasNativeWords && isCurrentLine && activeWordIndex >= 0 ? activeWordIndex : -1;

  // Glide the GPU-composited follow-spot orb directly behind the currently focused word
  useLayoutEffect(() => {
    const stageEl = stageRef.current;
    const spotEl = spotRef.current;
    if (!stageEl || !spotEl) return;

    if (reducedMotion || spotlightIdx < 0) {
      spotEl.style.opacity = "0";
      return;
    }

    const wordEl = wordRefs.current[spotlightIdx];
    if (!wordEl) {
      spotEl.style.opacity = "0";
      return;
    }

    const sRect = stageEl.getBoundingClientRect();
    const wRect = wordEl.getBoundingClientRect();
    const cx = wRect.left - sRect.left + wRect.width * 0.5;
    const cy = wRect.top - sRect.top + wRect.height * 0.5;

    spotEl.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0) translate(-50%, -50%)`;
    spotEl.style.opacity = "0.24";
  }, [spotlightIdx, displayLineIdx, videoId, reducedMotion, settings.textScale, settings.fontFamily]);

  const stageStyle = {
    fontFamily,
    "--vybr-text-scale": settings.textScale,
    "--silk-active": activeColor,
    "--silk-halo-tight": hexWithAlpha(activeColor, 0.55),
    "--silk-halo-wide": hexWithAlpha(activeColor, 0.25),
    "--silk-secondary": secondaryColor,
    "--silk-veil": hexWithAlpha(activeColor, 0.14),
    "--silk-veil-2": hexWithAlpha(secondaryColor, 0.09),
  } as CSSProperties;

  if (!activeLine) {
    return (
      <div
        ref={stageRef}
        className={`vybr-silk-stage ${!isPlaying || reducedMotion ? "is-paused" : ""}`}
        style={stageStyle}
      >
        <div className="vybr-silk-veil" aria-hidden="true" />
      </div>
    );
  }

  const words = extractWordsSafe(activeLine);
  wordRefs.current.length = words.length;

  return (
    <div
      ref={stageRef}
      className={`vybr-silk-stage ${!isPlaying || reducedMotion ? "is-paused" : ""} ${
        reducedMotion ? "is-reduced" : ""
      }`}
      style={stageStyle}
    >
      {/* Ultra-subtle slow-drifting silk-light veil */}
      <div className="vybr-silk-veil" aria-hidden="true" />

      {/* Moving Follow-Spot Silk Glow Orb */}
      <div ref={spotRef} className="vybr-silk-spotlight" aria-hidden="true" />

      <div className="vybr-silk-stack">
        {prevLine && (
          <div
            key={`silk-prev-${videoId ?? "d"}-${displayLineIdx - 1}`}
            className="vybr-silk-prev"
            aria-hidden="true"
          >
            {prevLine.text}
          </div>
        )}

        <div
          key={`silk-cur-${videoId ?? "d"}-${displayLineIdx}`}
          className="vybr-silk-line"
        >
          {words.map((w, idx) => {
            const isActive =
              hasNativeWords && isCurrentLine && idx === activeWordIndex;
            const isSung =
              !hasNativeWords ||
              !isCurrentLine ||
              (activeWordIndex >= 0 && idx < activeWordIndex);
            const stateClass = isActive
              ? "is-active"
              : isSung
                ? "is-sung"
                : "is-upcoming";

            const emoji = lineEmojisByIdx[displayLineIdx]?.[idx] ?? null;
            const iconId = !emoji ? resolveWordIcon(w.text, w.iconKey) : null;

            return (
              <span
                key={idx}
                ref={(el) => {
                  wordRefs.current[idx] = el;
                }}
                className={`vybr-silk-word ${stateClass}`}
              >
                <span>{w.text}</span>
                {(emoji || iconId) && (
                  <span className="vybr-silk-icon" aria-hidden="true">
                    {emoji ? (
                      <span
                        style={{
                          fontFamily:
                            '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif',
                        }}
                      >
                        {emoji}
                      </span>
                    ) : iconId ? (
                      <InlineIconSvg iconId={iconId} size="0.82em" />
                    ) : null}
                  </span>
                )}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
};
