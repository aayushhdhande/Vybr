import { type CSSProperties, type FC, useEffect, useMemo, useState } from "react";
import { getLineSymbol } from "../core/iconMap";
import type { RendererProps } from "../types/vybr";
import { resolveStyleFont } from "./fontRegistry";
import {
  ensureContrastHex,
  extractWordsSafe,
  usePrefersReducedMotion,
} from "./styleUtils";
import "./CodestyleVisual.css";

function toMonoSymbol(sym: string | null): string | null {
  if (!sym) return null;
  return sym === "⚡" ? "⚡\uFE0E" : sym;
}

function resolveCodeFont(userFont: string): string {
  return resolveStyleFont("codestyle", userFont);
}

export const CodestyleVisual: FC<RendererProps> = ({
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
  const [typedChars, setTypedChars] = useState(999);

  // Resolve active display line (deterministic on seek)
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
  const words = useMemo(
    () => (activeLine ? extractWordsSafe(activeLine) : []),
    [activeLine],
  );
  const lineSymbol = useMemo<string | null>(() => {
    if (!activeLine) return null;
    return toMonoSymbol(getLineSymbol(activeLine.text, displayLineIdx));
  }, [activeLine, displayLineIdx]);
  const hasNativeWords = Boolean(activeLine && activeLine.words.length > 0);

  const clampedWordIdx =
    activeLineIndex >= 0 && hasNativeWords && activeWordIndex >= 0
      ? Math.min(activeWordIndex, Math.max(0, words.length - 1))
      : words.length - 1;

  const activeWord =
    activeLineIndex >= 0 && hasNativeWords && clampedWordIdx >= 0
      ? words[clampedWordIdx] ?? null
      : null;

  // Fast crisp character-by-character typewriter synced to active word duration (40-90ms clamped)
  useEffect(() => {
    if (!activeWord || !isPlaying || reducedMotion || document.hidden) {
      setTypedChars(activeWord ? activeWord.text.length : 999);
      return;
    }

    const fullLen = activeWord.text.length;
    if (fullLen <= 1) {
      setTypedChars(fullLen);
      return;
    }

    const rawDurMs = (activeWord.endTime - activeWord.startTime) * 1000;
    const typeDurationMs = Math.max(40, Math.min(90, rawDurMs > 0 ? rawDurMs * 0.48 : 70));
    const startPerf = performance.now();
    setTypedChars(1);

    let rafId: number | null = null;
    const step = (now: number) => {
      if (document.hidden) {
        rafId = null;
        return;
      }
      const prog = Math.min(1, (now - startPerf) / typeDurationMs);
      const nextCount = Math.max(1, Math.ceil(prog * fullLen));
      setTypedChars(nextCount);
      if (prog < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        rafId = null;
      }
    };

    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [
    videoId,
    displayLineIdx,
    clampedWordIdx,
    activeWord?.text,
    activeWord?.startTime,
    activeWord?.endTime,
    isPlaying,
    reducedMotion,
  ]);

  const activeColor = ensureContrastHex(palette.primary);
  const secondaryColor = ensureContrastHex(palette.secondary);
  const fontFamily = resolveCodeFont(settings.fontFamily);

  const stageStyle = {
    fontFamily,
    "--vybr-text-scale": settings.textScale,
  } as CSSProperties;

  if (!activeLine) {
    return (
      <div className="vybr-codestyle-stage" style={stageStyle}>
        <div className="vybr-codestyle-editor">
          <div className="vybr-codestyle-line">
            <span className="vybr-codestyle-gutter">01</span>
            <span className="vybr-codestyle-content">
              <span
                className={`vybr-codestyle-cursor ${
                  isPlaying && !reducedMotion ? "is-blinking" : "is-paused"
                }`}
              />
            </span>
          </div>
        </div>
      </div>
    );
  }

  const prevFar = displayLineIdx >= 2 ? lines[displayLineIdx - 2] : null;
  const prevNear = displayLineIdx >= 1 ? lines[displayLineIdx - 1] : null;
  const isTyping =
    isPlaying &&
    !reducedMotion &&
    activeWord !== null &&
    typedChars < activeWord.text.length;

  return (
    <div className="vybr-codestyle-stage" style={stageStyle}>
      <div className="vybr-codestyle-editor">
        {prevFar && (
          <div className="vybr-codestyle-line vybr-codestyle-line--past-far">
            <span className="vybr-codestyle-gutter">
              {String(displayLineIdx - 1).padStart(2, "0")}
            </span>
            <span
              className="vybr-codestyle-content"
              style={{ color: secondaryColor }}
            >
              {prevFar.text}
            </span>
          </div>
        )}

        {prevNear && (
          <div className="vybr-codestyle-line vybr-codestyle-line--past">
            <span className="vybr-codestyle-gutter">
              {String(displayLineIdx).padStart(2, "0")}
            </span>
            <span
              className="vybr-codestyle-content"
              style={{ color: secondaryColor }}
            >
              {prevNear.text}
            </span>
          </div>
        )}

        <div className="vybr-codestyle-line">
          <span className="vybr-codestyle-gutter">
            {String(displayLineIdx + 1).padStart(2, "0")}
          </span>
          <span className="vybr-codestyle-content">
            {words.map((w, idx) => {
              const isPast = idx < clampedWordIdx || activeLineIndex < 0;
              const isCurrent = idx === clampedWordIdx && activeLineIndex >= 0 && hasNativeWords;
              const isFuture = idx > clampedWordIdx && activeLineIndex >= 0 && hasNativeWords;

              if (isFuture) return null;

              const textShown = isCurrent
                ? w.text.slice(0, Math.max(1, typedChars))
                : w.text;

              return (
                <span
                  key={`${videoId ?? "d"}-${displayLineIdx}-${idx}`}
                  className={`vybr-codestyle-token ${
                    isCurrent ? "vybr-codestyle-token--active" : ""
                  }`}
                  style={{
                    color: isCurrent
                      ? activeColor
                      : isPast
                        ? "rgba(255, 255, 255, 0.88)"
                        : secondaryColor,
                  }}
                >
                  <span>{textShown}</span>
                  {isCurrent && (
                    <span
                      className={`vybr-codestyle-cursor ${
                        !isPlaying || reducedMotion
                          ? "is-paused"
                          : isTyping
                            ? ""
                            : "is-blinking"
                      }`}
                    />
                  )}
                </span>
              );
            })}
            {(activeLineIndex < 0 || !hasNativeWords) && (
              <span
                className={`vybr-codestyle-cursor ${
                  isPlaying && !reducedMotion ? "is-blinking" : "is-paused"
                }`}
              />
            )}
            {lineSymbol && (
              <span
                key={`sym-${videoId ?? "d"}-${displayLineIdx}`}
                className={`vybr-codestyle-symbol${
                  settings.lightweightMode || reducedMotion ? " is-reduced" : ""
                }`}
                style={{ color: secondaryColor }}
                aria-hidden="true"
              >
                {`// ${lineSymbol}`}
              </span>
            )}
          </span>
        </div>
      </div>
    </div>
  );
};
