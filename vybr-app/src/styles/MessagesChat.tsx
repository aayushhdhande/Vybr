import {
  type CSSProperties,
  type FC,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type PhraseEmojiInput, resolvePhraseEmojis } from "../core/iconMap";
import type { RendererProps } from "../types/vybr";
import { resolveStyleFont } from "./fontRegistry";
import "./MessagesChat.css";

type SenderSide = "sent" | "received";

const MAX_VISIBLE_BUBBLES = 12;

function BubbleTail({ side }: { side: SenderSide }) {
  const fill = side === "sent" ? "#007AFF" : "#222225";
  return (
    <svg
      className={`vybr-msg-tail vybr-msg-tail--${side}`}
      viewBox="0 0 18 18"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M0 0 C0 8.5 2.5 14.5 9.5 17.2 C11.8 18 14.8 18 17.5 17.2 C12.4 14.2 10.6 9.8 10.5 0 Z"
        fill={fill}
      />
    </svg>
  );
}

export const MessagesChat: FC<RendererProps> = ({
  videoId,
  currentTime,
  isPlaying,
  lines,
  activeLineIndex,
  activeWordIndex,
  settings,
}) => {
  const stackRef = useRef<HTMLDivElement | null>(null);
  const prevShownRef = useRef<{ videoId: string | null; index: number }>({
    videoId: null,
    index: -1,
  });
  const [showTyping, setShowTyping] = useState(false);

  // Deterministic sender-side grouping: starts 'sent', alternates 3, 2, 3, 2...
  // and switches cleanly on genuine phrase breaks.
  const sides = useMemo<SenderSide[]>(() => {
    const result: SenderSide[] = [];
    let currentSide: SenderSide = "sent";
    let targetCluster = 3;
    let countInCluster = 0;

    for (let i = 0; i < lines.length; i += 1) {
      if (i > 0) {
        const shouldFlip =
          lines[i].isPhraseBreakBefore === true || countInCluster >= targetCluster;
        if (shouldFlip) {
          currentSide = currentSide === "sent" ? "received" : "sent";
          targetCluster = targetCluster === 3 ? 2 : 3;
          countInCluster = 0;
        }
      }
      result.push(currentSide);
      countInCluster += 1;
    }

    return result;
  }, [lines]);

  // Precompute per-line contextual tapback reaction (max 1 per bubble,
  // with cross-bubble chorus alternation to avoid spam).
  const { lineTokens, lineReactions } = useMemo(() => {
    const tokensByLine: Array<Array<{ text: string; iconKey?: string }>> = [];
    const reactionsByLine: Array<string | null> = [];
    let prevReaction: string | null = null;

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
      const line = lines[lineIdx];
      const words =
        line.words.length > 0
          ? line.words.map((w) => ({ text: w.text, iconKey: w.iconKey }))
          : line.text
              .trim()
              .split(/\s+/)
              .filter(Boolean)
              .map((text) => ({ text, iconKey: undefined }));

      tokensByLine.push(words);

      if (words.length === 0) {
        reactionsByLine.push(null);
        prevReaction = null;
        continue;
      }

      const inputs: PhraseEmojiInput[] = words.map((w) => ({
        text: w.text,
        lineIdx,
        explicitIconKey: w.iconKey,
      }));
      const rawEmojis = resolvePhraseEmojis(inputs);

      // Pick the single highest-signal (last non-repeating) emoji as bubble tapback
      let chosen: string | null = null;
      for (let w = rawEmojis.length - 1; w >= 0; w -= 1) {
        const emoji = rawEmojis[w];
        if (!emoji) continue;
        const allowRepeat =
          Boolean(words[w].iconKey) || line.isPhraseBreakBefore === true;
        if (!allowRepeat && emoji === prevReaction) continue;
        chosen = emoji;
        break;
      }

      reactionsByLine.push(chosen);
      prevReaction = chosen;
    }

    return { lineTokens: tokensByLine, lineReactions: reactionsByLine };
  }, [lines]);

  // Seek-safe pure derived visible window.
  let latestShownIndex = activeLineIndex;
  if (latestShownIndex < 0 && lines.length > 0) {
    let found = -1;
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      if (lines[i].startTime <= currentTime) {
        found = i;
        break;
      }
    }
    latestShownIndex = found;
  }

  const startIdx = latestShownIndex >= 0 ? Math.max(0, latestShownIndex - (MAX_VISIBLE_BUBBLES - 1)) : 0;
  const visibleLines =
    latestShownIndex >= 0 ? lines.slice(startIdx, latestShownIndex + 1) : [];

  // Smooth GPU FLIP upward glide ONLY on sequential arrival of 1 new line.
  useLayoutEffect(() => {
    const stackEl = stackRef.current;
    const prev = prevShownRef.current;
    const isSequentialStep =
      stackEl !== null &&
      videoId === prev.videoId &&
      latestShownIndex >= 0 &&
      latestShownIndex === prev.index + 1;

    if (isSequentialStep && stackEl) {
      const rows = stackEl.querySelectorAll<HTMLElement>(".vybr-msg-row--lyric");
      const lastRow = rows[rows.length - 1];
      if (lastRow) {
        const marginTop = parseFloat(window.getComputedStyle(lastRow).marginTop) || 0;
        const deltaY = Math.round(lastRow.offsetHeight + marginTop);
        if (deltaY > 0) {
          stackEl.style.transition = "none";
          stackEl.style.transform = `translate3d(0, ${deltaY}px, 0)`;
          // Force single synchronous layout read before animating back to 0.
          void stackEl.offsetHeight;
          stackEl.style.transition = "transform 320ms cubic-bezier(0.22, 1, 0.36, 1)";
          stackEl.style.transform = "translate3d(0, 0, 0)";
        }
      }
    } else if (stackEl) {
      stackEl.style.transition = "none";
      stackEl.style.transform = "translate3d(0, 0, 0)";
    }

    prevShownRef.current = { videoId, index: latestShownIndex };
  }, [videoId, latestShownIndex]);

  // Subtle iMessage typing indicator (• • •) during final 2.2s before genuine breaks only.
  const nextLineIndex = latestShownIndex + 1;
  const nextLine = nextLineIndex >= 0 && nextLineIndex < lines.length ? lines[nextLineIndex] : null;
  const isBreakUpcoming = Boolean(
    isPlaying &&
      activeLineIndex === -1 &&
      nextLine &&
      (nextLine.isPhraseBreakBefore === true ||
        (latestShownIndex === -1 && nextLine.startTime >= 2.0)),
  );

  useEffect(() => {
    setShowTyping(false);
    if (!isBreakUpcoming || !nextLine) {
      return;
    }

    const leadMs = Math.max(0, (nextLine.startTime - currentTime - 2.2) * 1000);
    if (leadMs <= 0) {
      setShowTyping(true);
      return;
    }

    const timerId = window.setTimeout(() => {
      setShowTyping(true);
    }, leadMs);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [isBreakUpcoming, nextLine, currentTime, videoId, latestShownIndex]);

  const typingSide: SenderSide =
    nextLineIndex >= 0 && nextLineIndex < sides.length ? sides[nextLineIndex] : "received";

  const stageStyle = {
    fontFamily: resolveStyleFont("messages", settings.fontFamily),
    "--vybr-text-scale": settings.textScale,
  } as CSSProperties;

  return (
    <div
      className={`vybr-msg-stage${settings.lightweightMode ? " is-reduced" : ""}`}
      style={stageStyle}
    >
      <div ref={stackRef} className="vybr-msg-stack">
        {visibleLines.map((line, offset) => {
          const lineIdx = startIdx + offset;
          const side = sides[lineIdx] ?? "sent";
          const isFirstInGroup = offset === 0 || sides[lineIdx - 1] !== side;
          const isLastInGroup =
            offset === visibleLines.length - 1 || sides[lineIdx + 1] !== side;
          const isActive = lineIdx === activeLineIndex;
          const isPast = activeLineIndex >= 0 ? lineIdx < activeLineIndex : true;
          const tokens = lineTokens[lineIdx] ?? [];
          const reactionEmoji = lineReactions[lineIdx] ?? null;
          const hasNativeWords = line.words.length > 0;

          return (
            <div
              key={`${videoId ?? "none"}-${lineIdx}-${line.id}`}
              className={`vybr-msg-row vybr-msg-row--lyric vybr-msg-row--${side} ${
                isFirstInGroup ? "vybr-msg-row--first" : "vybr-msg-row--stacked"
              }`}
            >
              <div
                className={`vybr-msg-bubble vybr-msg-bubble--${side} ${
                  isPast && !isActive ? "vybr-msg-bubble--past" : ""
                }`}
              >
                {reactionEmoji && (
                  <span
                    className={`msg-tapback msg-tapback--${side} ${
                      isActive ? "is-active" : "is-past"
                    }`}
                    aria-hidden="true"
                  >
                    {reactionEmoji}
                  </span>
                )}
                {tokens.length > 0
                  ? tokens.map((word, wordIdx) => {
                      const isWordRevealed =
                        !isActive ||
                        !hasNativeWords ||
                        activeWordIndex < 0 ||
                        wordIdx <= activeWordIndex;
                      const wordClass =
                        isActive && hasNativeWords
                          ? isWordRevealed
                            ? "vybr-msg-word--lit"
                            : "vybr-msg-word--upcoming"
                          : "";

                      return (
                        <span key={`${line.id}-w-${wordIdx}`}>
                          <span className="msg-token">
                            <span className={`msg-word-text ${wordClass}`}>
                              {word.text}
                            </span>
                          </span>
                          {wordIdx < tokens.length - 1 ? " " : ""}
                        </span>
                      );
                    })
                  : line.text}
                {isLastInGroup && <BubbleTail side={side} />}
              </div>
            </div>
          );
        })}

        {showTyping && isBreakUpcoming && (
          <div
            className={`vybr-msg-row vybr-msg-row--${typingSide} vybr-msg-row--first`}
            aria-hidden="true"
          >
            <div
              className={`vybr-msg-bubble vybr-msg-bubble--${typingSide} vybr-msg-typing`}
            >
              <span
                className={`vybr-msg-dot ${!isPlaying ? "vybr-msg-dot--paused" : ""}`}
              />
              <span
                className={`vybr-msg-dot ${!isPlaying ? "vybr-msg-dot--paused" : ""}`}
              />
              <span
                className={`vybr-msg-dot ${!isPlaying ? "vybr-msg-dot--paused" : ""}`}
              />
              <BubbleTail side={typingSide} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
