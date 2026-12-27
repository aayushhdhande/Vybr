import {
  type CSSProperties,
  type FC,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { RendererProps } from "../types/vybr";
import { resolveStyleFont } from "./fontRegistry";
import "./EditorialWall.css";

type LinePhase = "past" | "active" | "future";

interface PreparedLine {
  lineIdx: number;
  id: string;
  words: string[];
  hasNativeWords: boolean;
}

interface VerseGroup {
  id: string;
  lines: PreparedLine[];
}

interface WallLineProps {
  words: string[];
  linePhase: LinePhase;
  activeWordIndex: number;
  focusWordIdx: number;
  focusRef: (el: HTMLSpanElement | null) => void;
  showLeadingSep: boolean;
}

const WallLine = memo<WallLineProps>(
  ({
    words,
    linePhase,
    activeWordIndex,
    focusWordIdx,
    focusRef,
    showLeadingSep,
  }) => {
    const highlightWholeLine =
      linePhase === "active" && activeWordIndex >= words.length;

    return (
      <>
        {showLeadingSep && (
          <span className="wall-sep" aria-hidden="true">
            ·
          </span>
        )}
        {words.map((word, wordIdx) => {
          let stateClass = "wall-word-live--future";
          if (linePhase === "past") {
            stateClass = "wall-word-live--past";
          } else if (linePhase === "active") {
            if (highlightWholeLine || wordIdx === activeWordIndex) {
              stateClass = "wall-word-live--active";
            } else if (wordIdx < activeWordIndex) {
              stateClass = "wall-word-live--sung";
            } else {
              stateClass = "wall-word-live--upcoming";
            }
          }

          return (
            <span key={wordIdx}>
              <span
                className="wall-word"
                ref={wordIdx === focusWordIdx ? focusRef : undefined}
              >
                <span className="wall-word-ghost" aria-hidden="true">
                  {word}
                </span>
                <span className={`wall-word-live ${stateClass}`}>{word}</span>
              </span>
              {wordIdx < words.length - 1 ? " " : ""}
            </span>
          );
        })}
      </>
    );
  },
);
WallLine.displayName = "WallLine";

export const EditorialWall: FC<RendererProps> = ({
  videoId,
  currentTime,
  lines,
  activeLineIndex,
  activeWordIndex,
  palette,
  settings,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const flowRef = useRef<HTMLDivElement | null>(null);
  const focusElRef = useRef<HTMLSpanElement | null>(null);

  const prevFocusLineRef = useRef<number>(-1);
  const prevSnapKeyRef = useRef<string>("");
  const lastAppliedYRef = useRef<number | null>(null);

  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({
    w: 0,
    h: 0,
  });

  const setFocusEl = useCallback((el: HTMLSpanElement | null) => {
    focusElRef.current = el;
  }, []);

  // Track both width & height so horizontal re-wrapping also re-centers immediately.
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return;

    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      setStageSize((prev) =>
        prev.w === w && prev.h === h ? prev : { w, h },
      );
    });

    ro.observe(stageEl);
    return () => ro.disconnect();
  }, []);

  // Precompute verse paragraphs (new paragraph on isPhraseBreakBefore).
  const { verses, flatLines } = useMemo(() => {
    const grouped: VerseGroup[] = [];
    const flat: PreparedLine[] = [];
    let currentVerse: PreparedLine[] = [];

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const hasNativeWords = line.words.length > 0;
      const words = hasNativeWords
        ? line.words.map((w) => w.text)
        : line.text.trim().split(/\s+/).filter(Boolean);

      if (words.length === 0) continue;

      if (i > 0 && line.isPhraseBreakBefore === true && currentVerse.length > 0) {
        grouped.push({
          id: `v-${grouped.length}-${currentVerse[0].id}`,
          lines: currentVerse,
        });
        currentVerse = [];
      }

      const prepared: PreparedLine = {
        lineIdx: i,
        id: line.id,
        words,
        hasNativeWords,
      };
      currentVerse.push(prepared);
      flat.push(prepared);
    }

    if (currentVerse.length > 0) {
      grouped.push({
        id: `v-${grouped.length}-${currentVerse[0].id}`,
        lines: currentVerse,
      });
    }

    return { verses: grouped, flatLines: flat };
  }, [lines]);

  // Determine last started line cleanly on pauses, breaths, and seeks.
  let lastStartedLineIdx = -1;
  if (activeLineIndex >= 0 && activeLineIndex < lines.length) {
    lastStartedLineIdx = activeLineIndex;
  } else if (lines.length > 0) {
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      if (lines[i].startTime <= currentTime) {
        lastStartedLineIdx = i;
        break;
      }
    }
  }

  // Camera focus anchor (anchors to LAST word of last sung line during breaths
  // so wrapped lines never scroll backward).
  let focusLineIdx = 0;
  let focusWordIdx = 0;

  if (flatLines.length > 0) {
    const lineLookup = new Map<number, PreparedLine>();
    for (const fl of flatLines) {
      lineLookup.set(fl.lineIdx, fl);
    }

    if (activeLineIndex >= 0 && lineLookup.has(activeLineIndex)) {
      const fl = lineLookup.get(activeLineIndex)!;
      focusLineIdx = activeLineIndex;
      focusWordIdx =
        activeWordIndex >= 0
          ? Math.min(activeWordIndex, fl.words.length - 1)
          : 0;
    } else if (lastStartedLineIdx >= 0 && lineLookup.has(lastStartedLineIdx)) {
      const fl = lineLookup.get(lastStartedLineIdx)!;
      focusLineIdx = lastStartedLineIdx;
      focusWordIdx = fl.words.length - 1;
    } else {
      focusLineIdx = flatLines[0].lineIdx;
      focusWordIdx = 0;
    }
  }

  // Smooth GPU-only vertical spotlight tracking.
  useLayoutEffect(() => {
    const stageEl = stageRef.current;
    const flowEl = flowRef.current;
    const focusEl = focusElRef.current;
    if (!stageEl || !flowEl || !focusEl) return;

    const h = stageEl.clientHeight;
    if (h <= 0) return;

    const focusCenterY = focusEl.offsetTop + focusEl.offsetHeight * 0.5;
    const targetY = Math.round(h * 0.52 - focusCenterY);

    const snapKey = `${videoId ?? "none"}|${stageSize.w}x${stageSize.h}|${settings.textScale}|${settings.fontFamily}`;
    const isFirstMount = lastAppliedYRef.current === null;
    const contextChanged = prevSnapKeyRef.current !== snapKey;
    const bigSeekJump =
      prevFocusLineRef.current >= 0 &&
      Math.abs(focusLineIdx - prevFocusLineRef.current) > 4;

    if (isFirstMount || contextChanged || bigSeekJump) {
      flowEl.style.transition = "none";
      flowEl.style.transform = `translate3d(0, ${targetY}px, 0)`;
      lastAppliedYRef.current = targetY;
    } else if (Math.abs(targetY - (lastAppliedYRef.current ?? 0)) >= 2) {
      flowEl.style.transition = "transform 520ms cubic-bezier(0.22, 1, 0.36, 1)";
      flowEl.style.transform = `translate3d(0, ${targetY}px, 0)`;
      lastAppliedYRef.current = targetY;
    }

    prevSnapKeyRef.current = snapKey;
    prevFocusLineRef.current = focusLineIdx;
  }, [
    videoId,
    focusLineIdx,
    focusWordIdx,
    stageSize.w,
    stageSize.h,
    settings.textScale,
    settings.fontFamily,
    verses,
  ]);

  const resolvedFont = resolveStyleFont("wall", settings.fontFamily);
  const stageStyle = {
    fontFamily: resolvedFont,
    "--vybr-text-scale": settings.textScale,
    "--wall-primary": palette.primary,
    "--wall-secondary": palette.secondary,
    "--wall-glow": palette.glow,
  } as CSSProperties;

  return (
    <div ref={stageRef} className="wall-stage" style={stageStyle}>
      <div ref={flowRef} className="wall-flow">
        {verses.map((verse) => (
          <p key={verse.id} className="wall-verse">
            {verse.lines.map((line, idxInVerse) => {
              let linePhase: LinePhase = "future";
              if (line.lineIdx === activeLineIndex) {
                linePhase = "active";
              } else if (
                line.lineIdx < lastStartedLineIdx ||
                (line.lineIdx === lastStartedLineIdx && activeLineIndex === -1)
              ) {
                linePhase = "past";
              }

              const lineActiveWordIdx =
                linePhase === "active"
                  ? !line.hasNativeWords || activeWordIndex < 0
                    ? line.words.length
                    : Math.min(activeWordIndex, line.words.length - 1)
                  : -1;

              const lineFocusWordIdx =
                line.lineIdx === focusLineIdx ? focusWordIdx : -1;

              return (
                <WallLine
                  key={`${videoId ?? "none"}-${line.lineIdx}-${line.id}`}
                  words={line.words}
                  linePhase={linePhase}
                  activeWordIndex={lineActiveWordIdx}
                  focusWordIdx={lineFocusWordIdx}
                  focusRef={setFocusEl}
                  showLeadingSep={idxInVerse > 0}
                />
              );
            })}
          </p>
        ))}
      </div>
    </div>
  );
};
