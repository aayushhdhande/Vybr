import { type CSSProperties, type FC, useEffect, useMemo, useRef } from "react";
import { resolvePhraseEmojis } from "../core/iconMap";
import type { RendererProps } from "../types/vybr";
import { resolveStyleFont } from "./fontRegistry";
import {
  ensureContrastHex,
  extractWordsSafe,
  usePrefersReducedMotion,
} from "./styleUtils";
import "./ShipStyle.css";

export const ShipStyle: FC<RendererProps> = ({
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
  const wallRef = useRef<HTMLDivElement | null>(null);
  const driftPhaseRef = useRef(0);
  const energyRef = useRef(isPlaying ? 1 : 0);

  // Smooth continuous low-amplitude 3D drift (stops immediately on pause/hidden/reduced-motion)
  useEffect(() => {
    const wall = wallRef.current;
    if (!wall) return;

    if (reducedMotion) {
      wall.style.transform = "translate3d(0, 0, 0)";
      return;
    }

    let rafId: number | null = null;
    let lastMs = performance.now();

    const applyTransform = () => {
      const t = driftPhaseRef.current;
      const e = energyRef.current;
      const rotX = Math.sin(t * 0.55) * 6.5 * e; // clamped within [-10, +10]
      const rotY = Math.cos(t * 0.41) * 8.5 * e; // clamped within [-12, +12]
      const tx = Math.sin(t * 0.33) * 14 * e;
      const ty = Math.cos(t * 0.29) * 10 * e;
      const tz = Math.sin(t * 0.48) * 18 * e;
      wall.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, ${tz.toFixed(2)}px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
    };

    const tick = (now: number) => {
      rafId = null;
      if (document.hidden) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastMs) / 1000));
      lastMs = now;

      const targetE = isPlaying ? 1 : 0;
      energyRef.current += (targetE - energyRef.current) * (1 - Math.exp(-3.4 * dt));
      if (!isPlaying && energyRef.current < 0.002) {
        energyRef.current = 0;
        applyTransform();
        return;
      }

      driftPhaseRef.current += dt * energyRef.current;
      applyTransform();
      rafId = requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      } else if (isPlaying && rafId === null) {
        lastMs = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    applyTransform();
    if (isPlaying && !document.hidden) {
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [isPlaying, reducedMotion]);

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

  let displayLineIdx = activeLineIndex;
  if (displayLineIdx < 0 && lines.length > 0) {
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      if (lines[i].startTime <= currentTime) {
        displayLineIdx = i;
        break;
      }
    }
  }

  const activeColor = ensureContrastHex(palette.primary);
  const secondaryColor = ensureContrastHex(palette.secondary);

  const stageStyle = {
    fontFamily: resolveStyleFont("ship", settings.fontFamily),
    "--vybr-text-scale": settings.textScale,
  } as CSSProperties;

  if (displayLineIdx < 0 || lines.length === 0) {
    return (
      <div className="vybr-ship-stage" style={stageStyle}>
        <div ref={wallRef} className="vybr-ship-wall" />
      </div>
    );
  }

  // Keep active line anchored near center with up to 2 prior lines drifting upward
  const startIdx = Math.max(0, displayLineIdx - 2);
  const visibleLines = lines.slice(startIdx, displayLineIdx + 1);

  return (
    <div className="vybr-ship-stage" style={stageStyle}>
      <div ref={wallRef} className="vybr-ship-wall">
        {visibleLines.map((line, offset) => {
          const lineIdx = startIdx + offset;
          const distBack = displayLineIdx - lineIdx;
          const isCurrentLine = distBack === 0;
          const words = extractWordsSafe(line);
          const hasNativeWords = line.words.length > 0;
          const clampedWord =
            isCurrentLine && activeLineIndex >= 0 && hasNativeWords && activeWordIndex >= 0
              ? Math.min(activeWordIndex, Math.max(0, words.length - 1))
              : words.length - 1;

          return (
            <div
              key={`${videoId ?? "d"}-${lineIdx}-${line.id}`}
              className={`vybr-ship-line ${
                distBack === 1
                  ? "vybr-ship-line--past"
                  : distBack >= 2
                    ? "vybr-ship-line--far"
                    : ""
              }`}
            >
              {words.map((w, wIdx) => {
                const isFuture =
                  isCurrentLine &&
                  activeLineIndex >= 0 &&
                  hasNativeWords &&
                  wIdx > clampedWord;
                if (isFuture) return null;

                const isActive =
                  isCurrentLine &&
                  activeLineIndex >= 0 &&
                  hasNativeWords &&
                  wIdx === clampedWord;
                const emoji = lineEmojisByIdx[lineIdx]?.[wIdx] ?? null;

                return (
                  <span
                    key={`${lineIdx}-${wIdx}`}
                    className={`vybr-ship-word ${
                      isActive && !reducedMotion ? "vybr-ship-word--land" : ""
                    }`}
                    style={{
                      color: isActive
                        ? activeColor
                        : isCurrentLine
                          ? "rgba(255, 255, 255, 0.9)"
                          : secondaryColor,
                    }}
                  >
                    {w.text}
                    {emoji && (
                      <span
                        aria-hidden="true"
                        style={{
                          fontFamily: '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif',
                          fontSize: "0.86em",
                          marginLeft: "0.18em",
                          verticalAlign: "-0.04em",
                          display: "inline-block",
                        }}
                      >
                        {emoji}
                      </span>
                    )}
                  </span>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
};
