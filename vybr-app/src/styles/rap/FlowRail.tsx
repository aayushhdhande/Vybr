import {
  type CSSProperties,
  type FC,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { RendererProps } from "../../types/vybr";
import { resolveStyleFont } from "../fontRegistry";
import { ensureContrastHex, usePrefersReducedMotion } from "../styleUtils";
import {
  hasRealWordTimings,
  parseBarTokens,
  resolveTokenEmojis,
} from "./rapHelpers";
import "./FlowRail.css";

interface RailWord {
  key: string;
  lineIndex: number;
  origIndex: number;
  text: string;
  startTime: number;
  endTime: number;
  isAdLib: boolean;
  isBarStart: boolean;
  emoji: string | null;
  lineStartTime: number;
  lineEndTime: number;
  wordSynced: boolean;
}

interface CachedMeasure {
  /** Center X position of each word inside the rail container. */
  centers: number[];
  /** Start X and End X of each word for smooth interpolation. */
  starts: number[];
  ends: number[];
  /** Bar boundary X positions relative to the rail container. */
  barBoundaryXs: number[];
  /** Total rail width in px. */
  totalWidth: number;
}

const PREV_LINE_TAIL = 1;
const NEXT_LINE_AHEAD = 3;

export const FlowRail: FC<RendererProps> = ({
  lines,
  activeLineIndex,
  activeWordIndex,
  currentTime,
  isPlaying,
  palette,
  settings,
}) => {
  const prefersReduced = usePrefersReducedMotion();
  const isReduced = settings.lightweightMode || prefersReduced;

  const stageRef = useRef<HTMLDivElement | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const wordRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const measureRef = useRef<CachedMeasure | null>(null);
  const lastAppliedOffsetRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(currentTime);
  const latestTimeRef = useRef<number>(currentTime);
  const lastPerfRef = useRef<number>(0);
  const stageWidthRef = useRef<number>(0);
  const [barMarkers, setBarMarkers] = useState<number[]>([]);

  latestTimeRef.current = currentTime;

  const displayLineIdx = useMemo(() => {
    if (lines.length === 0) return -1;
    if (activeLineIndex >= 0 && activeLineIndex < lines.length) {
      return activeLineIndex;
    }
    let lastStarted = -1;
    for (let i = 0; i < lines.length; i += 1) {
      if (lines[i].startTime <= currentTime) lastStarted = i;
      else break;
    }
    return lastStarted >= 0 ? lastStarted : 0;
  }, [lines, activeLineIndex, currentTime]);

  const windowRange = useMemo(() => {
    const start = Math.max(0, displayLineIdx - PREV_LINE_TAIL);
    const end = Math.min(lines.length, displayLineIdx + NEXT_LINE_AHEAD + 1);
    return { start, end };
  }, [lines.length, displayLineIdx]);

  const railWords = useMemo<RailWord[]>(() => {
    if (lines.length === 0) return [];
    const items: RailWord[] = [];
    const rawInputs: Array<{ text: string; lineIdx: number; iconKey?: string }> = [];

    for (let li = windowRange.start; li < windowRange.end; li += 1) {
      const line = lines[li];
      const parsed = parseBarTokens(line, li);
      const wordSynced = hasRealWordTimings(line);
      const lineTokens =
        li < displayLineIdx ? parsed.tokens.slice(-5) : parsed.tokens;

      for (let ti = 0; ti < lineTokens.length; ti += 1) {
        const tok = lineTokens[ti];
        const isBarStart = ti === 0 && items.length > 0;
        items.push({
          key: `${li}:${tok.origIndex}`,
          lineIndex: li,
          origIndex: tok.origIndex,
          text: tok.text,
          startTime: tok.startTime,
          endTime: tok.endTime,
          isAdLib: tok.isAdLib,
          isBarStart,
          emoji: null,
          lineStartTime: line.startTime,
          lineEndTime: line.endTime,
          wordSynced,
        });
        rawInputs.push({
          text: tok.isAdLib ? "" : tok.text,
          lineIdx: li,
          iconKey: tok.isAdLib ? undefined : tok.iconKey,
        });
      }
    }

    const emojis = resolveTokenEmojis(rawInputs);
    // Cap to max 1 high-signal emoji per line/bar (last matched non-adlib word)
    const lastHitByLine = new Map<number, number>();
    for (let i = 0; i < items.length; i += 1) {
      if (emojis[i] && !items[i].isAdLib) {
        lastHitByLine.set(items[i].lineIndex, i);
      }
    }
    for (const anchorIdx of lastHitByLine.values()) {
      items[anchorIdx].emoji = emojis[anchorIdx] ?? null;
    }

    return items;
  }, [lines, windowRange.start, windowRange.end, displayLineIdx]);

  const railWordsRef = useRef<RailWord[]>(railWords);
  railWordsRef.current = railWords;

  const fontFamily = resolveStyleFont("flow-rail", settings.fontFamily);
  const accentHex = ensureContrastHex(palette.primary);
  const secondaryHex = ensureContrastHex(palette.secondary);

  const computeTargetOffset = useCallback((t: number): number | null => {
    const words = railWordsRef.current;
    const m = measureRef.current;
    if (!m || words.length === 0 || m.centers.length !== words.length) {
      return null;
    }

    // Before first word in window
    if (t <= words[0].startTime) {
      return m.starts[0];
    }

    const lastIdx = words.length - 1;
    if (t >= words[lastIdx].endTime) {
      return m.centers[lastIdx];
    }

    // Locate word span or inter-word gap
    for (let i = 0; i < words.length; i += 1) {
      const w = words[i];

      // Line-level fallback: glide across line duration at constant velocity
      if (!w.wordSynced && t >= w.lineStartTime && t <= w.lineEndTime) {
        let j = i;
        while (j + 1 < words.length && words[j + 1].lineIndex === w.lineIndex) {
          j += 1;
        }
        const span = Math.max(0.1, w.lineEndTime - w.lineStartTime);
        const p = Math.max(0, Math.min(1, (t - w.lineStartTime) / span));
        return m.starts[i] + (m.ends[j] - m.starts[i]) * p;
      }

      if (t >= w.startTime && t <= w.endTime) {
        const span = Math.max(0.04, w.endTime - w.startTime);
        const p = Math.max(0, Math.min(1, (t - w.startTime) / span));
        return m.starts[i] + (m.ends[i] - m.starts[i]) * p;
      }

      if (i < lastIdx && t > w.endTime && t < words[i + 1].startTime) {
        const gap = Math.max(0.04, words[i + 1].startTime - w.endTime);
        const p = Math.max(0, Math.min(1, (t - w.endTime) / gap));
        return m.ends[i] + (m.starts[i + 1] - m.ends[i]) * p;
      }
    }

    // Fallback: last word whose startTime <= t
    let fallback = 0;
    for (let i = 0; i < words.length; i += 1) {
      if (words[i].startTime <= t) fallback = i;
      else break;
    }
    return m.centers[fallback];
  }, []);

  const applyTransform = useCallback((offsetPx: number) => {
    const stageWidth =
      stageWidthRef.current > 0 ? stageWidthRef.current : window.innerWidth;
    const playheadX = stageWidth * 0.36;
    const tx = playheadX - offsetPx;
    if (railRef.current) {
      railRef.current.style.transform = `translate3d(${tx.toFixed(1)}px, -50%, 0)`;
    }
    if (timelineRef.current) {
      timelineRef.current.style.transform = `translate3d(${tx.toFixed(1)}px, 0, 0)`;
    }
    lastAppliedOffsetRef.current = offsetPx;
  }, []);

  const measureWords = useCallback(() => {
    const rail = railRef.current;
    const words = railWordsRef.current;
    stageWidthRef.current = stageRef.current?.clientWidth ?? window.innerWidth;
    if (!rail || words.length === 0) {
      measureRef.current = null;
      return;
    }

    const centers: number[] = new Array(words.length);
    const starts: number[] = new Array(words.length);
    const ends: number[] = new Array(words.length);
    const barBoundaryXs: number[] = [];

    for (let i = 0; i < words.length; i += 1) {
      const el = wordRefs.current[i];
      if (!el) {
        centers[i] = i > 0 ? ends[i - 1] + 20 : 0;
        starts[i] = centers[i] - 10;
        ends[i] = centers[i] + 10;
        continue;
      }
      const left = el.offsetLeft;
      const width = el.offsetWidth;
      starts[i] = left;
      ends[i] = left + width;
      centers[i] = left + width * 0.5;
      if (words[i].isBarStart) {
        barBoundaryXs.push(left - 12);
      }
    }

    measureRef.current = {
      centers,
      starts,
      ends,
      barBoundaryXs,
      totalWidth: rail.scrollWidth,
    };

    setBarMarkers((prev) => {
      if (
        prev.length === barBoundaryXs.length &&
        prev.every((v, i) => Math.abs(v - barBoundaryXs[i]) < 1)
      ) {
        return prev;
      }
      return barBoundaryXs;
    });

    if (timelineRef.current) {
      timelineRef.current.style.width = `${Math.max(rail.scrollWidth + 200, 1200)}px`;
    }

    const target = computeTargetOffset(latestTimeRef.current);
    if (target !== null) {
      applyTransform(target);
    }
  }, [computeTargetOffset, applyTransform]);

  // Re-measure when rail contents, font, textScale, or layout change
  useLayoutEffect(() => {
    wordRefs.current.length = railWords.length;
    measureWords();
  }, [railWords, fontFamily, settings.textScale, measureWords]);

  // Safety Patch #2: re-measure on document.fonts.loadingdone and ResizeObserver
  useEffect(() => {
    const stageEl = stageRef.current;
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && stageEl) {
      ro = new ResizeObserver(() => {
        measureWords();
      });
      ro.observe(stageEl);
    }

    const onFontLoadDone = () => {
      measureWords();
    };
    if (typeof document !== "undefined" && document.fonts?.addEventListener) {
      document.fonts.addEventListener("loadingdone", onFontLoadDone);
    }

    const onWindowResize = () => measureWords();
    window.addEventListener("resize", onWindowResize);

    return () => {
      ro?.disconnect();
      if (typeof document !== "undefined" && document.fonts?.removeEventListener) {
        document.fonts.removeEventListener("loadingdone", onFontLoadDone);
      }
      window.removeEventListener("resize", onWindowResize);
    };
  }, [measureWords]);

  // Snap immediately on paused scrubs or large seeks (> 2s jump)
  useEffect(() => {
    const jump = Math.abs(currentTime - lastTimeRef.current);
    lastTimeRef.current = currentTime;
    lastPerfRef.current = performance.now();

    if (!isPlaying || jump > 2.0) {
      const target = computeTargetOffset(currentTime);
      if (target !== null) {
        applyTransform(target);
      }
    }
  }, [currentTime, isPlaying, computeTargetOffset, applyTransform]);

  // rAF loop strictly active ONLY while playing and tab visible
  useEffect(() => {
    if (!isPlaying) return;

    let rafId: number | null = null;
    let cancelled = false;
    let lastTickMs = performance.now();

    const stop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const tick = (now: number) => {
      if (cancelled || document.visibilityState === "hidden") {
        rafId = null;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTickMs) / 1000));
      lastTickMs = now;
      const elapsedSec = Math.max(0, Math.min(0.25, (now - lastPerfRef.current) / 1000));
      const estTime = latestTimeRef.current + elapsedSec;
      const target = computeTargetOffset(estTime);
      if (target !== null) {
        const prev = lastAppliedOffsetRef.current;
        if (prev === null || Math.abs(target - prev) > 420) {
          applyTransform(target);
        } else {
          // Frame-rate-independent exponential follow (~0.41 at 60Hz, identical feel on 120/144Hz)
          const alpha = 1 - Math.exp(-32 * dt);
          const next = prev + (target - prev) * alpha;
          applyTransform(next);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    const start = () => {
      if (cancelled || document.visibilityState === "hidden" || rafId !== null) {
        return;
      }
      const now = performance.now();
      lastPerfRef.current = now;
      lastTickMs = now;
      rafId = requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") stop();
      else start();
    };

    document.addEventListener("visibilitychange", onVisibility);
    start();

    return () => {
      cancelled = true;
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [isPlaying, computeTargetOffset, applyTransform]);

  const stageStyle = {
    "--fr-accent": accentHex,
    "--fr-accent-glow": isReduced ? "transparent" : `${accentHex}70`,
    "--fr-secondary": secondaryHex,
    "--fr-secondary-glow": isReduced ? "transparent" : `${secondaryHex}55`,
  } as CSSProperties;

  const railStyle: CSSProperties = {
    fontFamily,
    fontSize: `calc(clamp(34px, 5vw, 62px) * ${settings.textScale})`,
  };

  return (
    <div
      ref={stageRef}
      className={`fr-stage${isReduced ? " is-reduced" : ""}`}
      style={stageStyle}
    >
      <div className="fr-mask">
        {/* Fixed Vertical Playhead Beam at 36% viewport width */}
        <div className="fr-playhead" aria-hidden="true">
          <span className="fr-playhead-cap fr-playhead-cap--top" />
          <span className="fr-playhead-cap fr-playhead-cap--bottom" />
        </div>

        {/* Continuous Horizontal Lyric Rail */}
        <div ref={railRef} className="fr-rail" style={railStyle}>
          {railWords.map((w, idx) => {
            const isPastLine = w.lineIndex < displayLineIdx;
            const isActiveLine =
              activeLineIndex >= 0 && w.lineIndex === activeLineIndex;
            const isActiveWord =
              isActiveLine &&
              (w.wordSynced
                ? activeWordIndex === w.origIndex
                : currentTime >= w.lineStartTime && currentTime <= w.lineEndTime);
            const isPastWord =
              isPastLine ||
              (isActiveLine &&
                w.wordSynced &&
                activeWordIndex >= 0 &&
                w.origIndex < activeWordIndex);

            const stateClass = isActiveWord
              ? "is-active"
              : isPastWord
                ? "is-past"
                : "is-upcoming";

            return (
              <span
                key={w.key}
                ref={(el) => {
                  wordRefs.current[idx] = el;
                }}
                className="fr-word-slot"
              >
                {w.isBarStart && (
                  <span
                    className="fr-bar-dot"
                    style={{
                      position: "absolute",
                      left: "-0.26em",
                      top: "50%",
                      transform: "translateY(-50%)",
                    }}
                    aria-hidden="true"
                  />
                )}
                {w.emoji && (
                  <span className={`fr-emoji ${stateClass}`} aria-hidden="true">
                    {w.emoji}
                  </span>
                )}
                <span
                  className={`fr-word ${stateClass}${w.isAdLib ? " is-adlib" : ""}`}
                >
                  {w.text}
                </span>
              </span>
            );
          })}
        </div>
      </div>

      {/* Subtle Bottom Micro Timeline Rail */}
      <div className="fr-timeline-mask" aria-hidden="true">
        <div ref={timelineRef} className="fr-timeline-track">
          {barMarkers.map((x, idx) => (
            <span
              key={`mk-${idx}`}
              className="fr-timeline-marker"
              style={{ left: `${x.toFixed(0)}px` }}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
