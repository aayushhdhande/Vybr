import {
  type CSSProperties,
  type FC,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import type { RendererProps } from "../../types/vybr";
import { resolveStyleFont } from "../fontRegistry";
import { ensureContrastHex, usePrefersReducedMotion } from "../styleUtils";
import {
  hasRealWordTimings,
  parseBarTokens,
  resolveTokenEmojis,
} from "./rapHelpers";
import "./BarGrid.css";

const BLOCK_SIZE = 4;

interface CachedBarSpan {
  lefts: number[];
  rights: number[];
  textWidth: number;
  cellWidth: number;
}

export const BarGrid: FC<RendererProps> = ({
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

  const activeCellRef = useRef<HTMLDivElement | null>(null);
  const washRef = useRef<HTMLDivElement | null>(null);
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const activeWordRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const spanCacheRef = useRef<CachedBarSpan | null>(null);
  const latestTimeRef = useRef<number>(currentTime);
  const lastPerfRef = useRef<number>(0);

  latestTimeRef.current = currentTime;

  const displayLineIdx = useMemo(() => {
    if (lines.length === 0) return 0;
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

  const blockStart = Math.floor(displayLineIdx / BLOCK_SIZE) * BLOCK_SIZE;

  const blockData = useMemo(() => {
    const slots = [];
    const flatEmojiInputs: Array<{
      slotIdx: number;
      origIndex: number;
      text: string;
      lineIdx: number;
      iconKey?: string;
    }> = [];

    for (let s = 0; s < BLOCK_SIZE; s += 1) {
      const lineIndex = blockStart + s;
      const line = lineIndex < lines.length ? lines[lineIndex] : null;
      const bar = line ? parseBarTokens(line, lineIndex) : null;
      const wordSynced = line ? hasRealWordTimings(line) : false;

      if (bar) {
        for (let t = 0; t < bar.mainTokens.length; t += 1) {
          const tok = bar.mainTokens[t];
          flatEmojiInputs.push({
            slotIdx: s,
            origIndex: tok.origIndex,
            text: tok.text,
            lineIdx: lineIndex,
            iconKey: tok.iconKey,
          });
        }
      }

      slots.push({ slotIdx: s, lineIndex, line, bar, wordSynced });
    }

    const emojis = resolveTokenEmojis(flatEmojiInputs);
    const emojiMap = new Map<string, string>();
    for (let i = 0; i < flatEmojiInputs.length; i += 1) {
      const emoji = emojis[i];
      if (!emoji) continue;
      const inp = flatEmojiInputs[i];
      emojiMap.set(`${inp.lineIdx}:${inp.origIndex}`, emoji);
    }

    return { slots, emojiMap };
  }, [lines, blockStart]);

  const activeSlot =
    activeLineIndex >= blockStart && activeLineIndex < blockStart + BLOCK_SIZE
      ? blockData.slots[activeLineIndex - blockStart]
      : null;

  const activeSlotRef = useRef(activeSlot);
  activeSlotRef.current = activeSlot;

  const fontFamily = resolveStyleFont("bar-grid", settings.fontFamily);
  const accentHex = ensureContrastHex(palette.primary);

  const computePlayheadX = useCallback((t: number): { x: number; ratio: number } => {
    const slot = activeSlotRef.current;
    const cache = spanCacheRef.current;
    if (!slot || !slot.bar || !slot.line || !cache || cache.cellWidth <= 0) {
      return { x: 0, ratio: 0 };
    }

    const tokens = slot.bar.mainTokens;
    const cellW = cache.cellWidth;

    if (tokens.length === 0 || !slot.wordSynced || cache.lefts.length !== tokens.length) {
      const span = Math.max(0.1, slot.line.endTime - slot.line.startTime);
      const p = Math.max(0, Math.min(1, (t - slot.line.startTime) / span));
      const x = cache.textWidth * p;
      return { x, ratio: Math.max(0, Math.min(1, x / cellW)) };
    }

    if (t <= tokens[0].startTime) {
      return { x: 0, ratio: 0 };
    }
    const lastIdx = tokens.length - 1;
    if (t >= tokens[lastIdx].endTime) {
      const x = cache.rights[lastIdx];
      return { x, ratio: Math.max(0, Math.min(1, x / cellW)) };
    }

    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (t >= tok.startTime && t <= tok.endTime) {
        const span = Math.max(0.04, tok.endTime - tok.startTime);
        const p = Math.max(0, Math.min(1, (t - tok.startTime) / span));
        const x = cache.lefts[i] + (cache.rights[i] - cache.lefts[i]) * p;
        return { x, ratio: Math.max(0, Math.min(1, x / cellW)) };
      }
      if (i < lastIdx && t > tok.endTime && t < tokens[i + 1].startTime) {
        const gap = Math.max(0.04, tokens[i + 1].startTime - tok.endTime);
        const p = Math.max(0, Math.min(1, (t - tok.endTime) / gap));
        const x = cache.rights[i] + (cache.lefts[i + 1] - cache.rights[i]) * p;
        return { x, ratio: Math.max(0, Math.min(1, x / cellW)) };
      }
    }

    return { x: 0, ratio: 0 };
  }, []);

  const applyPlayhead = useCallback((x: number, ratio: number) => {
    if (playheadRef.current) {
      playheadRef.current.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
    }
    if (washRef.current) {
      washRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
    }
  }, []);

  const measureActiveBar = useCallback(() => {
    const cell = activeCellRef.current;
    const slot = activeSlotRef.current;
    if (!cell || !slot || !slot.bar) {
      spanCacheRef.current = null;
      return;
    }

    const tokens = slot.bar.mainTokens;
    const lefts: number[] = new Array(tokens.length);
    const rights: number[] = new Array(tokens.length);
    let maxRight = 0;

    for (let i = 0; i < tokens.length; i += 1) {
      const el = activeWordRefs.current[i];
      if (!el) {
        lefts[i] = maxRight;
        rights[i] = maxRight;
        continue;
      }
      const left = el.offsetLeft;
      const right = left + el.offsetWidth;
      lefts[i] = left;
      rights[i] = right;
      if (right > maxRight) maxRight = right;
    }

    spanCacheRef.current = {
      lefts,
      rights,
      textWidth: Math.max(maxRight, 1),
      cellWidth: Math.max(cell.clientWidth, 1),
    };

    const { x, ratio } = computePlayheadX(latestTimeRef.current);
    applyPlayhead(x, ratio);
  }, [computePlayheadX, applyPlayhead]);

  useLayoutEffect(() => {
    activeWordRefs.current.length = activeSlot?.bar?.mainTokens.length ?? 0;
    measureActiveBar();
  }, [activeSlot, fontFamily, settings.textScale, measureActiveBar]);

  // Re-measure on font load and resize
  useEffect(() => {
    const onResize = () => measureActiveBar();
    window.addEventListener("resize", onResize);
    if (typeof document !== "undefined" && document.fonts?.addEventListener) {
      document.fonts.addEventListener("loadingdone", onResize);
    }
    return () => {
      window.removeEventListener("resize", onResize);
      if (typeof document !== "undefined" && document.fonts?.removeEventListener) {
        document.fonts.removeEventListener("loadingdone", onResize);
      }
    };
  }, [measureActiveBar]);

  // Sync playhead position synchronously when paused/scrubbing
  useEffect(() => {
    lastPerfRef.current = performance.now();
    const { x, ratio } = computePlayheadX(currentTime);
    applyPlayhead(x, ratio);
  }, [currentTime, activeLineIndex, computePlayheadX, applyPlayhead]);

  // rAF sweep active strictly ONLY while playing, tab visible, and a bar is active
  useEffect(() => {
    if (!isPlaying || activeLineIndex < 0) return;

    let rafId: number | null = null;
    let cancelled = false;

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
      const elapsedSec = Math.max(0, Math.min(0.25, (now - lastPerfRef.current) / 1000));
      const estTime = latestTimeRef.current + elapsedSec;
      const { x, ratio } = computePlayheadX(estTime);
      applyPlayhead(x, ratio);
      rafId = requestAnimationFrame(tick);
    };

    const start = () => {
      if (cancelled || document.visibilityState === "hidden" || rafId !== null) {
        return;
      }
      lastPerfRef.current = performance.now();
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
  }, [isPlaying, activeLineIndex, computePlayheadX, applyPlayhead]);

  const stageStyle = {
    "--bg-accent": accentHex,
    "--bg-accent-glow": isReduced ? "transparent" : `${accentHex}75`,
    "--bg-accent-wash": `${accentHex}0d`,
    "--bg-accent-wash-strong": `${accentHex}1c`,
  } as CSSProperties;

  const textStyle: CSSProperties = {
    fontFamily,
    fontSize: `calc(clamp(20px, 2.6vw, 32px) * ${settings.textScale})`,
  };

  return (
    <div
      className={`bg-stage${isPlaying ? "" : " is-paused"}${isReduced ? " is-reduced" : ""}`}
      style={stageStyle}
    >
      <div key={`block-${blockStart}`} className="bg-sheet">
        {blockData.slots.map(({ lineIndex, bar, wordSynced }) => {
          const isActiveRow =
            activeLineIndex >= 0 && lineIndex === activeLineIndex;
          const isPastRow =
            activeLineIndex >= 0
              ? lineIndex < activeLineIndex
              : Boolean(bar && bar.endTime <= currentTime);
          const rowState = isActiveRow
            ? "is-active"
            : isPastRow
              ? "is-past"
              : "is-future";
          const barNum = String(lineIndex + 1).padStart(2, "0");

          return (
            <div key={`row-${lineIndex}`} className={`bg-row ${rowState}`}>
              {/* Quarter-beat ticks on active bar top hairline */}
              {isActiveRow && (
                <div className="bg-beats" aria-hidden="true">
                  <span className="bg-beat-tick" style={{ left: "25%" }} />
                  <span className="bg-beat-tick" style={{ left: "50%" }} />
                  <span className="bg-beat-tick" style={{ left: "75%" }} />
                </div>
              )}

              <div className="bg-gutter">{barNum}</div>

              <div
                ref={isActiveRow ? activeCellRef : undefined}
                className="bg-cell"
                style={textStyle}
              >
                {isActiveRow && (
                  <>
                    <div ref={washRef} className="bg-wash" aria-hidden="true" />
                    <div
                      ref={playheadRef}
                      className="bg-playhead"
                      aria-hidden="true"
                    />
                  </>
                )}

                {bar ? (
                  bar.mainTokens.map((tok, tIdx) => {
                    const emojiKey = `${lineIndex}:${tok.origIndex}`;
                    const emoji = blockData.emojiMap.get(emojiKey);

                    let wordState = "is-upcoming";
                    if (isActiveRow) {
                      if (!wordSynced) {
                        wordState =
                          currentTime >= bar.startTime ? "is-sung" : "is-upcoming";
                      } else if (activeWordIndex === tok.origIndex) {
                        wordState = "is-active";
                      } else if (
                        activeWordIndex >= 0 &&
                        tok.origIndex < activeWordIndex
                      ) {
                        wordState = "is-sung";
                      }
                    }

                    return (
                      <span
                        key={emojiKey}
                        ref={
                          isActiveRow
                            ? (el) => {
                                activeWordRefs.current[tIdx] = el;
                              }
                            : undefined
                        }
                        className="bg-word-wrap"
                      >
                        <span className={`bg-word ${wordState}`}>
                          {tok.text}
                        </span>
                        {emoji && (
                          <span
                            className={`bg-emoji ${wordState}`}
                            aria-hidden="true"
                          >
                            {emoji}
                          </span>
                        )}
                      </span>
                    );
                  })
                ) : (
                  <span className="bg-empty-hint">—</span>
                )}
              </div>

              <div
                className={`bg-adlibs${
                  isActiveRow &&
                  bar?.adLibGroups.some(
                    (g) =>
                      wordSynced &&
                      activeWordIndex >= g.firstOrigIndex &&
                      activeWordIndex <= g.lastOrigIndex,
                  )
                    ? " is-active"
                    : ""
                }`}
              >
                {bar?.adLibGroups.map((g) => g.text).join(" ")}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
