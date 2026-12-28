import { type CSSProperties, type FC, useMemo } from "react";
import type { RendererProps } from "../../types/vybr";
import { resolveStyleFont } from "../fontRegistry";
import { ensureContrastHex, usePrefersReducedMotion } from "../styleUtils";
import {
  type BarToken,
  computeImpactWordSet,
  hashBar,
  hasRealWordTimings,
  parseBarTokens,
  resolveTokenEmojis,
} from "./rapHelpers";
import "./Punchline.css";

interface AdLibSpan {
  groupId: number;
  text: string;
  startTime: number;
  endTime: number;
  side: "tr" | "bl";
}

const ADLIB_EXIT_FADE_SEC = 0.22;
const ADLIB_FALLBACK_MAX_SEC = 6.0;
const LINE_FALLBACK_MAX_SEC = 8.0;
interface PunchChunk {
  chunkIdx: number;
  tokens: BarToken[];
  startOrig: number;
  endOrig: number;
}

function buildChunks(
  mainTokens: BarToken[],
  impactSet: Set<number>,
): PunchChunk[] {
  if (mainTokens.length === 0) return [];
  const chunks: PunchChunk[] = [];
  let cursor = 0;
  let chunkIdx = 0;

  while (cursor < mainTokens.length) {
    const remaining = mainTokens.length - cursor;
    let take = Math.min(3, remaining);

    // Give a solo final impact word its own clean dramatic moment when >= 4 tokens precede
    if (remaining === 4) {
      take = 2;
    } else if (
      take >= 2 &&
      remaining > 3 &&
      impactSet.has(mainTokens[cursor + take - 1].origIndex)
    ) {
      // Keep the impact word ending the chunk
    } else if (
      take === 3 &&
      impactSet.has(mainTokens[cursor].origIndex) &&
      mainTokens[cursor].cleanText.length >= 6
    ) {
      take = 2;
    }

    const slice = mainTokens.slice(cursor, cursor + take);
    chunks.push({
      chunkIdx,
      tokens: slice,
      startOrig: slice[0].origIndex,
      endOrig: slice[slice.length - 1].origIndex,
    });
    cursor += take;
    chunkIdx += 1;
  }

  return chunks;
}

export const Punchline: FC<RendererProps> = ({
  videoId,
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

  const parsedBar = useMemo(() => {
    if (displayLineIdx < 0 || displayLineIdx >= lines.length) return null;
    const line = lines[displayLineIdx];
    const bar = parseBarTokens(line, displayLineIdx);
    const impactSet = computeImpactWordSet(bar);
    const chunks = buildChunks(bar.mainTokens, impactSet);
    const emojiArr = resolveTokenEmojis(
      bar.mainTokens.map((t) => ({
        text: t.text,
        lineIdx: displayLineIdx,
        iconKey: t.iconKey,
      })),
    );
    const emojiByOrig = new Map<number, string>();
    // Cap to max 1 high-signal emoji per active line/bar: prefer impact word, else last match
    let chosenIdx = -1;
    for (let i = bar.mainTokens.length - 1; i >= 0; i -= 1) {
      const emoji = emojiArr[i];
      if (!emoji) continue;
      if (impactSet.has(bar.mainTokens[i].origIndex)) {
        chosenIdx = i;
        break;
      }
      if (chosenIdx < 0) chosenIdx = i;
    }
    if (chosenIdx >= 0 && emojiArr[chosenIdx]) {
      emojiByOrig.set(bar.mainTokens[chosenIdx].origIndex, emojiArr[chosenIdx]!);
    }
    const wordSynced = hasRealWordTimings(line);
    const cornerFlip = hashBar(displayLineIdx, line.text) % 2;

    // Resolve each background/bracketed span's real [spanStart, spanEnd] window
    const nextLineStart =
      displayLineIdx + 1 < lines.length &&
      Number.isFinite(lines[displayLineIdx + 1].startTime) &&
      lines[displayLineIdx + 1].startTime > bar.startTime
        ? lines[displayLineIdx + 1].startTime
        : null;

    const lineEnd =
      Number.isFinite(bar.endTime) && bar.endTime > bar.startTime + 0.05
        ? nextLineStart !== null && bar.endTime > nextLineStart
          ? nextLineStart
          : bar.endTime
        : nextLineStart !== null
          ? Math.min(nextLineStart, bar.startTime + LINE_FALLBACK_MAX_SEC)
          : bar.startTime + 4.0;

    const adLibSpans: AdLibSpan[] = bar.adLibGroups.map((g, i) => {
      const side: "tr" | "bl" = (cornerFlip + i) % 2 === 0 ? "tr" : "bl";

      if (!wordSynced) {
        // Line-synced track: hold for the parent line's full sung window
        return {
          groupId: g.groupId,
          text: g.text,
          startTime: bar.startTime,
          endTime: lineEnd,
          side,
        };
      }

      const spanStart = Number.isFinite(g.startTime) ? g.startTime : bar.startTime;
      let spanEnd = g.endTime;

      if (!Number.isFinite(spanEnd) || spanEnd <= spanStart + 0.02) {
        // Missing or degenerate end timestamp: fall back to next token / line end (capped)
        const nextTok = bar.tokens.find(
          (t) =>
            t.origIndex > g.lastOrigIndex &&
            Number.isFinite(t.startTime) &&
            t.startTime > spanStart,
        );
        const fallbackEnd = nextTok
          ? nextTok.startTime
          : nextLineStart !== null && nextLineStart > spanStart
            ? nextLineStart
            : lineEnd > spanStart
              ? lineEnd
              : spanStart + 1.0;
        spanEnd = Math.min(fallbackEnd, spanStart + ADLIB_FALLBACK_MAX_SEC);
      }

      return {
        groupId: g.groupId,
        text: g.text,
        startTime: spanStart,
        endTime: spanEnd,
        side,
      };
    });

    return { bar, impactSet, chunks, emojiByOrig, wordSynced, adLibSpans };
  }, [lines, displayLineIdx]);

  const fontFamily = resolveStyleFont("punchline", settings.fontFamily);
  const accentHex = ensureContrastHex(palette.primary);
  const secondaryHex = ensureContrastHex(palette.secondary);

  if (!parsedBar) {
    return <div className="pl-stage" />;
  }

  const { bar, impactSet, chunks, emojiByOrig, wordSynced, adLibSpans } =
    parsedBar;
  const isActiveLine =
    activeLineIndex >= 0 && activeLineIndex === bar.lineIndex;

  // Determine active chunk deterministically without remounting words inside it
  let activeChunkIdx = 0;
  if (chunks.length > 1) {
    if (isActiveLine && wordSynced && activeWordIndex >= 0) {
      const found = chunks.findIndex((c) => activeWordIndex <= c.endOrig);
      activeChunkIdx = found >= 0 ? found : chunks.length - 1;
    } else if (!wordSynced && isActiveLine) {
      const span = Math.max(0.2, bar.endTime - bar.startTime);
      const p = Math.max(0, Math.min(0.999, (currentTime - bar.startTime) / span));
      activeChunkIdx = Math.floor(p * chunks.length);
    } else if (activeLineIndex === -1 && bar.endTime <= currentTime) {
      activeChunkIdx = chunks.length - 1;
    }
  }

  const activeChunk = chunks[activeChunkIdx] ?? chunks[0];
  const isActiveImpactHit =
    isActiveLine &&
    wordSynced &&
    activeWordIndex >= 0 &&
    impactSet.has(activeWordIndex);

  // Track every background/bracketed span independently from live playback time t
  const visibleAdLibs: Array<{ span: AdLibSpan; phase: "active" | "exiting" }> = [];
  if (
    adLibSpans.length > 0 &&
    (isActiveLine || activeLineIndex === -1)
  ) {
    for (let i = 0; i < adLibSpans.length; i += 1) {
      const span = adLibSpans[i];
      if (currentTime >= span.startTime && currentTime <= span.endTime) {
        visibleAdLibs.push({ span, phase: "active" });
      } else if (
        isPlaying &&
        !isReduced &&
        currentTime > span.endTime &&
        currentTime <= span.endTime + ADLIB_EXIT_FADE_SEC
      ) {
        visibleAdLibs.push({ span, phase: "exiting" });
      }
    }
  }

  const stageStyle = {
    "--pl-accent": accentHex,
    "--pl-secondary": secondaryHex,
    "--pl-accent-text": "#ffffff",
  } as CSSProperties;

  // Slightly auto-shrink very long words so nothing clips at 720p or 1080p
  const longestLen = activeChunk
    ? activeChunk.tokens.reduce(
        (max, t) => Math.max(max, t.cleanText.length),
        0,
      )
    : 0;
  const longFactor =
    longestLen > 12 ? 0.74 : longestLen > 9 ? 0.86 : 1.0;

  const chunkStyle: CSSProperties = {
    fontFamily,
    fontSize: `calc(clamp(38px, 6.2vw, 84px) * ${settings.textScale} * ${longFactor})`,
  };

  return (
    <div
      className={`pl-stage${isPlaying ? "" : " is-paused"}${isReduced ? " is-reduced" : ""}`}
      style={stageStyle}
    >
      {/* Micro-flash radial vignette strictly on flagged impact word hits */}
      <div
        key={
          isActiveImpactHit
            ? `flash-${bar.lineIndex}-${activeWordIndex}`
            : "flash-idle"
        }
        className={`pl-flash${isActiveImpactHit && !isReduced ? " is-firing" : ""}`}
        aria-hidden="true"
      />

      {/* Diagonal Hollow-Outline Ad-Lib Pop-Out Layer */}
      <div className="pl-adlib-layer" aria-hidden="true">
        {visibleAdLibs.map(({ span, phase }) => (
          <span
            key={`ad-${videoId ?? "d"}-${bar.lineIndex}-${span.groupId}`}
            className={`pl-adlib pl-adlib--${span.side} is-${phase}`}
            style={{ fontFamily }}
          >
            {span.text}
          </span>
        ))}
      </div>

      {/* Main Kinetic Slam Chunk (Safety Patch #4: stable keys, CSS class transitions only) */}
      <div className="pl-center">
        {activeChunk && (
          <div
            key={`${bar.lineIndex}:${activeChunk.chunkIdx}`}
            className="pl-chunk"
            style={chunkStyle}
          >
            {activeChunk.tokens.map((tok) => {
              const isImpact = impactSet.has(tok.origIndex);
              const emoji = emojiByOrig.get(tok.origIndex);

              let wordState = "is-upcoming";
              if (isActiveLine) {
                if (!wordSynced) {
                  wordState = "is-sung";
                } else if (activeWordIndex === tok.origIndex) {
                  wordState = "is-active";
                } else if (
                  activeWordIndex >= 0 &&
                  tok.origIndex < activeWordIndex
                ) {
                  wordState = "is-sung";
                }
              } else if (activeLineIndex === -1 && bar.endTime <= currentTime) {
                wordState = "is-sung";
              }

              return (
                <span
                  key={`${bar.lineIndex}:${tok.origIndex}`}
                  className="pl-word-slot"
                >
                  <span
                    className={`pl-word ${wordState}${isImpact ? " is-impact" : ""}`}
                  >
                    {tok.text}
                  </span>
                  {emoji && (
                    <span
                      className={`pl-emoji ${wordState}${isImpact ? " is-impact" : ""}`}
                      aria-hidden="true"
                    >
                      {emoji}
                    </span>
                  )}
                </span>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
