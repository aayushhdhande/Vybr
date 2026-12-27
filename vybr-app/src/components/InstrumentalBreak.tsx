import { type CSSProperties, type FC, useEffect, useMemo, useState } from "react";
import type { AccentPalette, LyricLine } from "../types/vybr";
import { usePrefersReducedMotion } from "../styles/styleUtils";
import "./InstrumentalBreak.css";

export type InstrumentalBreakLabel = "Intro" | "Instrumental" | "Outro";

export interface InstrumentalGapInfo {
  label: InstrumentalBreakLabel;
  prevEnd: number;
  nextStart: number;
  gapTotal: number;
  elapsed: number;
  remaining: number;
  nextLinePreview: string | null;
}

const MIN_GAP_SEC = 2.5;
const FADE_OUT_LEAD_SEC = 0.35;
const ANTICIPATION_LEAD_SEC = 1.2;

function getFirstWords(text: string, maxWords = 5): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  const slice = words.slice(0, maxWords).join(" ");
  return words.length > maxWords ? `${slice}…` : slice;
}

/**
 * Pure gap detector shared by StyleStage and InstrumentalBreak.
 * Strictly returns null during active vocals, short breaths (< 2.5s),
 * loading/empty lyrics, or inside the final 350ms before the next vocal hits.
 */
export function computeInstrumentalGap(
  lines: LyricLine[],
  currentTime: number,
  activeLineIndex: number,
  duration: number,
): InstrumentalGapInfo | null {
  if (!lines || lines.length === 0 || activeLineIndex !== -1) {
    return null;
  }

  let prevLine: LyricLine | null = null;
  let nextLine: LyricLine | null = null;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lineEnd = Number.isFinite(line.endTime)
      ? line.endTime
      : line.startTime + 2.0;

    if (line.startTime <= currentTime && currentTime <= lineEnd) {
      return null;
    }
    if (lineEnd <= currentTime) {
      prevLine = line;
    } else if (line.startTime > currentTime) {
      nextLine = line;
      break;
    }
  }

  // Defensive: if time lands between a line's start & end, treat as non-gap.
  if (!prevLine && !nextLine) {
    return null;
  }

  const prevEnd = prevLine
    ? Number.isFinite(prevLine.endTime)
      ? prevLine.endTime
      : prevLine.startTime + 2.0
    : 0;
  const nextStart = nextLine
    ? nextLine.startTime
    : Number.isFinite(duration) && duration > 0
      ? duration
      : 0;

  if (nextStart <= prevEnd) {
    return null;
  }

  const gapTotal = nextStart - prevEnd;
  if (gapTotal < MIN_GAP_SEC) {
    return null;
  }

  const remaining = nextStart - currentTime;
  if (remaining < FADE_OUT_LEAD_SEC) {
    return null;
  }

  const label: InstrumentalBreakLabel = !prevLine
    ? "Intro"
    : nextLine
      ? "Instrumental"
      : "Outro";

  const elapsed = Math.max(0, Math.min(gapTotal, currentTime - prevEnd));
  const nextLinePreview =
    nextLine && nextLine.text.trim()
      ? getFirstWords(nextLine.text, 5)
      : null;

  return {
    label,
    prevEnd,
    nextStart,
    gapTotal,
    elapsed,
    remaining,
    nextLinePreview,
  };
}

export interface InstrumentalBreakProps {
  gap: InstrumentalGapInfo;
  palette: AccentPalette;
  isPlaying: boolean;
  lightweightMode?: boolean;
  variant?: "hero" | "micro";
  /** Monotonic key (e.g. `${videoId}:${prevEnd}:${nextStart}`) for clean progress reset */
  gapKey: string;
}

export const InstrumentalBreak: FC<InstrumentalBreakProps> = ({
  gap,
  palette,
  isPlaying,
  lightweightMode = false,
  variant = "hero",
  gapKey,
}) => {
  const reducedMotion = usePrefersReducedMotion();
  const isStatic = lightweightMode || reducedMotion;

  const [isDocHidden, setIsDocHidden] = useState(() =>
    typeof document !== "undefined" ? document.visibilityState === "hidden" : false,
  );

  // Track discrete UI milestones without any rAF loop:
  // - countdownSec (updated once per second)
  // - showAnticipation (flips true at remaining <= 1.2s)
  // - isExiting (flips true at remaining <= 0.35s so exit finishes before vocal hits)
  const [countdownSec, setCountdownSec] = useState(() => Math.ceil(gap.remaining));
  const [showAnticipation, setShowAnticipation] = useState(
    () => Boolean(gap.nextLinePreview) && gap.remaining <= ANTICIPATION_LEAD_SEC,
  );
  const [isExiting, setIsExiting] = useState(false);

  useEffect(() => {
    const onVisibility = () => {
      setIsDocHidden(document.visibilityState === "hidden");
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  const activelyPlaying = isPlaying && !isDocHidden;

  // Resync discrete timers whenever the gap anchor, elapsed time, or play state changes.
  useEffect(() => {
    const startPerf = performance.now();
    const initialRemaining = Math.max(0, gap.remaining);

    setCountdownSec(Math.ceil(initialRemaining));
    setShowAnticipation(
      Boolean(gap.nextLinePreview) && initialRemaining <= ANTICIPATION_LEAD_SEC,
    );
    setIsExiting(initialRemaining < FADE_OUT_LEAD_SEC);

    if (!activelyPlaying) {
      return;
    }

    const timers: number[] = [];

    // 1. Schedule fade-out at remaining === 0.35s
    const exitDelayMs = (initialRemaining - FADE_OUT_LEAD_SEC) * 1000;
    if (exitDelayMs > 0) {
      timers.push(
        window.setTimeout(() => {
          setIsExiting(true);
        }, exitDelayMs),
      );
    }

    // 2. Schedule next-line anticipation preview at remaining === 1.2s
    if (gap.nextLinePreview && initialRemaining > ANTICIPATION_LEAD_SEC) {
      const antDelayMs = (initialRemaining - ANTICIPATION_LEAD_SEC) * 1000;
      timers.push(
        window.setTimeout(() => {
          setShowAnticipation(true);
        }, antDelayMs),
      );
    }

    // 3. Schedule 1Hz countdown ticks aligned to integer second boundaries
    const scheduleNextTick = () => {
      const elapsedSec = (performance.now() - startPerf) / 1000;
      const rem = Math.max(0, initialRemaining - elapsedSec);
      const nextInt = Math.ceil(rem);
      setCountdownSec(nextInt);
      if (rem <= 0.05) return;
      const msUntilNextBoundary = Math.max(80, (rem - Math.floor(rem)) * 1000 + 20);
      timers.push(window.setTimeout(scheduleNextTick, msUntilNextBoundary));
    };

    const firstTickMs = Math.max(
      80,
      (initialRemaining - Math.floor(initialRemaining)) * 1000 + 20,
    );
    timers.push(window.setTimeout(scheduleNextTick, firstTickMs));

    return () => {
      for (let i = 0; i < timers.length; i += 1) {
        window.clearTimeout(timers[i]);
      }
    };
  }, [gapKey, gap.remaining, gap.nextLinePreview, activelyPlaying]);

  const showProgress = gap.label !== "Outro";

  const rootStyle = useMemo(
    () =>
      ({
        "--ib-primary": palette.primary,
        "--ib-secondary": palette.secondary,
        "--ib-duration": `${gap.gapTotal.toFixed(3)}s`,
        "--ib-delay": `-${gap.elapsed.toFixed(3)}s`,
      }) as CSSProperties,
    [palette.primary, palette.secondary, gap.gapTotal, gap.elapsed],
  );

  // Use a key that resets CSS fill animation on track/gap change or seek while
  // letting pure CSS play/pause freeze smoothly without resetting position.
  const seekBucket = Math.round(gap.elapsed * 2);
  const fillKey = `${gapKey}:${seekBucket}`;

  if (variant === "micro") {
    return (
      <div
        className={`ib-micro ${activelyPlaying ? "is-playing" : "is-paused"} ${
          isStatic ? "is-static" : ""
        } ${isExiting ? "is-exiting" : ""}`}
        style={rootStyle}
        aria-live="off"
      >
        <span className="ib-micro-dot" aria-hidden="true" />
        <span className="ib-micro-label">♪ {gap.label}</span>
        {showProgress && (
          <>
            <span className="ib-micro-track" aria-hidden="true">
              <span key={fillKey} className="ib-progress-fill" />
            </span>
            {countdownSec >= 1 && (
              <span className="ib-micro-count">{countdownSec}s</span>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <div
      className={`ib-hero ${activelyPlaying ? "is-playing" : "is-paused"} ${
        isStatic ? "is-static" : ""
      } ${isExiting ? "is-exiting" : ""}`}
      style={rootStyle}
      aria-live="off"
    >
      {/* Soft breathing album aura */}
      <div className="ib-aura" aria-hidden="true" />

      <div className="ib-content">
        {/* Minimal 5-bar breathing equalizer */}
        <div className="ib-eq" aria-hidden="true">
          <span className="ib-eq-bar ib-eq-bar--1" />
          <span className="ib-eq-bar ib-eq-bar--2" />
          <span className="ib-eq-bar ib-eq-bar--3" />
          <span className="ib-eq-bar ib-eq-bar--4" />
          <span className="ib-eq-bar ib-eq-bar--5" />
        </div>

        {/* Status label pill */}
        <div className="ib-label">
          <span className="ib-note" aria-hidden="true">
            ♪
          </span>
          <span>{gap.label}</span>
        </div>

        {/* Live countdown progress bar (Intro & Instrumental only) */}
        {showProgress && (
          <div className="ib-progress-wrap">
            <div className="ib-progress-track" aria-hidden="true">
              <span key={fillKey} className="ib-progress-fill" />
            </div>
            {countdownSec >= 1 && (
              <span className="ib-countdown">{countdownSec}s</span>
            )}
          </div>
        )}

        {/* Whisper-subtle next-line preview in final 1.2s */}
        {gap.nextLinePreview && (
          <div
            className={`ib-preview ${showAnticipation && !isExiting ? "is-visible" : ""}`}
          >
            {gap.nextLinePreview}
          </div>
        )}
      </div>
    </div>
  );
};
