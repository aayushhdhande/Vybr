import {
  type CSSProperties,
  type FC,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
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
  const isEco = settings.lightweightMode || reducedMotion;

  const stageRef = useRef<HTMLDivElement | null>(null);
  const wallRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Array<HTMLDivElement | null>>([]);
  const driftPhaseRef = useRef(0);
  const energyRef = useRef(isPlaying ? 1 : 0);
  const lastVideoIdRef = useRef<string | null>(videoId);
  const lastLineIdxRef = useRef<number>(-1);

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
      const rotX = Math.sin(t * 0.55) * 6.5 * e;
      const rotY = Math.cos(t * 0.41) * 8.5 * e;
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

  const parsedLines = useMemo(() => {
    return lines.map((line, lIdx) => {
      const words = extractWordsSafe(line);
      const emojis =
        words.length > 0
          ? resolvePhraseEmojis(
              words.map((w) => ({
                text: w.text,
                lineIdx: lIdx,
                explicitIconKey: w.iconKey,
              })),
            )
          : ([] as Array<string | null>);
      return {
        line,
        words,
        emojis,
        hasNativeWords: line.words.length > 0,
      };
    });
  }, [lines]);

  // Keep refs array trimmed to current track lines
  lineRefs.current.length = parsedLines.length;

  let displayLineIdx = activeLineIndex;
  if (displayLineIdx < 0 && lines.length > 0) {
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      if (lines[i].startTime <= currentTime) {
        displayLineIdx = i;
        break;
      }
    }
  }

  // Center the active line smoothly along the Y axis via GPU translate3d
  const centerActiveLine = useCallback(
    (animate: boolean) => {
      const track = trackRef.current;
      if (!track || displayLineIdx < 0) return;
      const lineEl = lineRefs.current[displayLineIdx];
      if (!lineEl) return;

      const targetY = -(lineEl.offsetTop + lineEl.offsetHeight * 0.5);
      if (!animate || reducedMotion) {
        const prevTransition = track.style.transition;
        track.style.transition = "none";
        track.style.transform = `translate3d(0, ${targetY.toFixed(1)}px, 0)`;
        // Commit snap immediately before restoring transition for future glides
        void track.offsetHeight;
        track.style.transition = prevTransition;
      } else {
        track.style.transform = `translate3d(0, ${targetY.toFixed(1)}px, 0)`;
      }
    },
    [displayLineIdx, reducedMotion],
  );

  useLayoutEffect(() => {
    const isNewTrack = lastVideoIdRef.current !== videoId;
    const isFirstPaint = lastLineIdxRef.current < 0;
    const jumpDist = Math.abs(displayLineIdx - lastLineIdxRef.current);

    lastVideoIdRef.current = videoId;
    lastLineIdxRef.current = displayLineIdx;

    // Snap immediately on track change, first render, or large seek; glide on normal advances
    const shouldAnimate = !isNewTrack && !isFirstPaint && jumpDist > 0 && jumpDist <= 2;
    centerActiveLine(shouldAnimate);
  }, [displayLineIdx, videoId, settings.textScale, settings.fontFamily, centerActiveLine]);

  // Keep centered cleanly when stage resizes (without sluggish animation)
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      centerActiveLine(false);
    });
    ro.observe(stage);
    return () => ro.disconnect();
  }, [centerActiveLine]);

  const activeColor = ensureContrastHex(palette.primary);
  const secondaryColor = ensureContrastHex(palette.secondary);

  const stageStyle = {
    fontFamily: resolveStyleFont("ship", settings.fontFamily),
    "--vybr-text-scale": settings.textScale,
    "--vybr-ship-active": activeColor,
    "--vybr-ship-secondary": secondaryColor,
  } as CSSProperties;

  return (
    <div
      ref={stageRef}
      className={`vybr-ship-stage ${isEco ? "is-eco" : ""}`}
      style={stageStyle}
    >
      <div ref={wallRef} className="vybr-ship-wall">
        {displayLineIdx >= 0 && parsedLines.length > 0 && (
          <div ref={trackRef} className="vybr-ship-track">
            {parsedLines.map(({ line, words, emojis, hasNativeWords }, lineIdx) => {
              const distBack = displayLineIdx - lineIdx;
              const isCurrentLine = distBack === 0;
              const isFutureLine = distBack < 0;
              const clampedWord =
                isCurrentLine &&
                activeLineIndex >= 0 &&
                hasNativeWords &&
                activeWordIndex >= 0
                  ? Math.min(activeWordIndex, Math.max(0, words.length - 1))
                  : words.length - 1;

              const lineStateClass = isCurrentLine
                ? "vybr-ship-line--active"
                : distBack === 1
                  ? "vybr-ship-line--past"
                  : distBack === 2
                    ? "vybr-ship-line--far"
                    : "vybr-ship-line--hidden";

              const isInWindow = distBack >= -1 && distBack <= 3;

              return (
                <div
                  key={`${videoId ?? "d"}-${lineIdx}-${line.id}`}
                  ref={(el) => {
                    lineRefs.current[lineIdx] = el;
                  }}
                  className={`vybr-ship-line ${lineStateClass}`}
                  aria-hidden={!isCurrentLine}
                >
                  {isInWindow
                    ? words.map((w, wIdx) => {
                        const isUpcoming =
                          isFutureLine ||
                          (isCurrentLine &&
                            activeLineIndex >= 0 &&
                            hasNativeWords &&
                            wIdx > clampedWord);

                        const isActiveWord =
                          isCurrentLine &&
                          activeLineIndex >= 0 &&
                          hasNativeWords &&
                          wIdx === clampedWord;

                        const emoji = emojis[wIdx] ?? null;
                        const wordStateClass = isUpcoming
                          ? "vybr-ship-word--upcoming"
                          : isActiveWord
                            ? "vybr-ship-word--active"
                            : isCurrentLine
                              ? "vybr-ship-word--settled"
                              : "vybr-ship-word--past";

                        return (
                          <span
                            key={`${lineIdx}-${wIdx}`}
                            className={`vybr-ship-word ${wordStateClass}`}
                          >
                            {w.text}
                            {emoji && (
                              <span className="vybr-ship-emoji" aria-hidden="true">
                                {emoji}
                              </span>
                            )}
                          </span>
                        );
                      })
                    : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
