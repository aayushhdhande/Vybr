import { type CSSProperties, type FC, useLayoutEffect, useMemo, useRef, useState } from "react";
import vinylDeskBg from "../assets/vinyl-desk-bg.JPG";
import { getRecentTracksExcluding } from "../core/recentTracks";
import type { RendererProps } from "../types/vybr";
import { resolveStyleFont } from "./fontRegistry";
import { usePrefersReducedMotion } from "./styleUtils";
import "./VinylDesk.css";

export interface VinylDeskProps extends RendererProps {
  trackTitle?: string;
  trackArtist?: string;
  trackDuration?: number;
  trackArtworkUrl?: string | null;
  hasLyrics?: boolean;
  isLoadingLyrics?: boolean;
  isInstrumentalBreak?: boolean;
  chorusActive?: boolean;
  recentTracksVersion?: number;
}

// Deterministic hand-placed stack offsets (bottom → top)
const STACK_OFFSETS: ReadonlyArray<{ x: string; y: string; r: number }> = [
  { x: "-0.7cqw", y: "0.9cqw", r: -3.5 },
  { x: "0.6cqw", y: "0.65cqw", r: 5.0 },
  { x: "-0.45cqw", y: "0.4cqw", r: -2.0 },
  { x: "0.5cqw", y: "0.2cqw", r: 6.5 },
  { x: "0cqw", y: "0cqw", r: -0.6 },
];

export const VinylDesk: FC<VinylDeskProps> = ({
  videoId,
  currentTime,
  isPlaying,
  lines,
  activeLineIndex,
  activeWordIndex,
  settings,
  trackTitle,
  trackArtist,
  trackArtworkUrl,
  hasLyrics,
  isLoadingLyrics,
  isInstrumentalBreak,
  chorusActive,
  recentTracksVersion,
}) => {
  const prefersReduced = usePrefersReducedMotion();
  const isReduced = settings.lightweightMode || prefersReduced;

  // Locked editorial serif default (Newsreader, Georgia, serif) honoring Font Picker overrides
  const fontFamily = resolveStyleFont("vinyl-desk", settings.fontFamily);

  // Cache last valid line index per track so short breath gaps never flash Title/Artist
  const lastValidLineRef = useRef<{ videoId: string | null; index: number }>({
    videoId: null,
    index: -1,
  });

  const hasAnyLyrics =
    (hasLyrics ?? lines.length > 0) && lines.length > 0 && !isLoadingLyrics;

  const isBeforeFirstLine =
    hasAnyLyrics && currentTime < lines[0].startTime - 1.5;

  // Reset cached index cleanly on track change or seek before line 0
  if (lastValidLineRef.current.videoId !== videoId || isBeforeFirstLine) {
    lastValidLineRef.current = { videoId, index: -1 };
  }

  let displayLineIndex = -1;
  let isHoldingGap = false;

  if (hasAnyLyrics && !isBeforeFirstLine) {
    if (activeLineIndex >= 0 && activeLineIndex < lines.length) {
      displayLineIndex = activeLineIndex;
      lastValidLineRef.current = { videoId, index: activeLineIndex };
    } else {
      // Find nearest preceding sung line (line.startTime <= currentTime)
      let prevIdx = -1;
      for (let i = lines.length - 1; i >= 0; i -= 1) {
        if (lines[i].startTime <= currentTime) {
          prevIdx = i;
          break;
        }
      }
      if (prevIdx >= 0) {
        displayLineIndex = prevIdx;
        lastValidLineRef.current = { videoId, index: prevIdx };
      } else if (
        lastValidLineRef.current.index >= 0 &&
        lastValidLineRef.current.index < lines.length
      ) {
        displayLineIndex = lastValidLineRef.current.index;
      }
      isHoldingGap = displayLineIndex >= 0;
    }
  }

  // Only show Title/Artist during a true long InstrumentalBreak (gap >= 4.0s)
  let isTrueLongBreak = false;
  if (isInstrumentalBreak && hasAnyLyrics && isHoldingGap && displayLineIndex >= 0) {
    const prevLine = lines[displayLineIndex];
    const nextLine = lines[displayLineIndex + 1];
    const prevEnd = prevLine ? prevLine.endTime ?? prevLine.startTime + 2.0 : 0;
    const gapSpan = nextLine ? nextLine.startTime - prevEnd : 99;
    isTrueLongBreak = gapSpan >= 4.0;
  }

  const showWallLyrics =
    hasAnyLyrics &&
    !isBeforeFirstLine &&
    !isTrueLongBreak &&
    displayLineIndex >= 0 &&
    displayLineIndex < lines.length;

  const activeLine = showWallLyrics ? lines[displayLineIndex] : null;
  // When holding a line across a short breath gap, keep all words settled at full ink
  const effectiveWordIndex =
    isHoldingGap && activeLine ? activeLine.words.length - 1 : activeWordIndex;

  // Track previous displayed index to snap cleanly on track change or large seeks (|delta| > 2)
  const prevDisplayRef = useRef<{ videoId: string | null; index: number }>({
    videoId: null,
    index: -1,
  });
  const isSnapTransition =
    prevDisplayRef.current.videoId !== videoId ||
    prevDisplayRef.current.index < 0 ||
    displayLineIndex < 0 ||
    Math.abs(displayLineIndex - prevDisplayRef.current.index) > 2;
  prevDisplayRef.current = { videoId, index: displayLineIndex };

  // Measure active line height once per line change (never in rAF) so the upcoming line
  // always sits cleanly below 1-line or 2-line wrapped lyrics with zero overlap.
  const activeLineElRef = useRef<HTMLParagraphElement | null>(null);
  const [nextLineOffsetPx, setNextLineOffsetPx] = useState<number | null>(null);

  useLayoutEffect(() => {
    if (!showWallLyrics || !activeLineElRef.current) {
      setNextLineOffsetPx(null);
      return;
    }
    const el = activeLineElRef.current;
    const gapPx = Math.max(8, Math.round(el.parentElement ? el.parentElement.clientWidth * 0.018 : 10));
    setNextLineOffsetPx(Math.round(el.offsetHeight + gapPx));
  }, [showWallLyrics, videoId, displayLineIndex, settings.textScale, settings.fontFamily]);

  const rollingWindow = useMemo(() => {
    if (!showWallLyrics || displayLineIndex < 0) return [];
    const items: Array<{ index: number; role: "prev" | "active" | "next" }> = [];
    if (displayLineIndex - 1 >= 0) {
      items.push({ index: displayLineIndex - 1, role: "prev" });
    }
    items.push({ index: displayLineIndex, role: "active" });
    if (displayLineIndex + 1 < lines.length) {
      items.push({ index: displayLineIndex + 1, role: "next" });
    }
    return items;
  }, [showWallLyrics, displayLineIndex, lines.length]);

  const safeTitle = (trackTitle ?? "").trim() || "Now Playing";
  const safeArtist = (trackArtist ?? "").trim();
  const artworkSrc = (trackArtworkUrl ?? "").trim() || null;

  // Read persisted past tracks, strictly excluding the currently playing track
  // so it never duplicates on both left stand and right stack.
  const recentStack = useMemo(() => {
    const list = getRecentTracksExcluding(trackTitle, trackArtist).slice(0, 5);
    // Render bottom-to-top so the newest played cover rests cleanly on top.
    return [...list].reverse();
  }, [videoId, trackTitle, trackArtist, recentTracksVersion]);

  const stageStyle = {
    fontFamily,
    "--vd-spin-state": isPlaying && !isReduced ? "running" : "paused",
  } as CSSProperties;

  return (
    <div
      className={`vd-viewport${isReduced ? " is-reduced" : ""}${chorusActive ? " is-chorus" : ""}`}
      aria-label="Vinyl Desk visualizer"
    >
      <div className="vd-stage" style={stageStyle}>
        {/* Real photorealistic 16:9 studio desk backdrop */}
        <img
          className="vd-bg"
          src={vinylDeskBg}
          alt=""
          draggable={false}
          aria-hidden="true"
        />

        {/* Subtle Chorus Intensity Lift amber glow over the real ribbed-glass lamp */}
        <div className="vd-lamp-chorus-glow" aria-hidden="true" />

        {/* Layer 1: Top-Left Editorial Serif Wall Lyrics (zero emojis) */}
        <div className="vd-lyrics-zone">
          {showWallLyrics && rollingWindow.length > 0 ? (
            <div
              className={`vd-lyric-stack${isSnapTransition ? " is-instant" : ""}`}
              style={
                nextLineOffsetPx !== null
                  ? ({ "--vd-next-y": `${nextLineOffsetPx}px` } as CSSProperties)
                  : undefined
              }
            >
              {rollingWindow.map(({ index, role }) => {
                const line = lines[index];
                if (!line) return null;
                const isActive = role === "active";
                const isPrev = role === "prev";
                return (
                  <p
                    key={`${videoId ?? "track"}:${index}`}
                    ref={isActive ? activeLineElRef : undefined}
                    className={`vd-lyric-slot is-${role}`}
                    aria-hidden={isPrev}
                  >
                    {line.words.length > 0
                      ? line.words.map((word, wIdx) => (
                          <span
                            key={`${line.id}-${wIdx}`}
                            className={
                              isActive
                                ? `vd-word${wIdx <= effectiveWordIndex ? " is-sung" : ""}`
                                : undefined
                            }
                          >
                            {wIdx > 0 ? " " : ""}
                            {word.text}
                          </span>
                        ))
                      : line.text}
                  </p>
                );
              })}
            </div>
          ) : (
            <div
              className="vd-lyric-line-wrap"
              key={`meta:${videoId ?? safeTitle}`}
            >
              <p className="vd-wall-title">{safeTitle}</p>
              {safeArtist && <p className="vd-wall-artist">{safeArtist}</p>}
            </div>
          )}
        </div>

        {/* Layer 2: Bottom-Left Upright "Now Playing" Album Cover seated in real wooden stand */}
        <div className="vd-sleeve-anchor">
          <div className="vd-sleeve-card">
            {artworkSrc ? (
              <img
                key={artworkSrc}
                className="vd-sleeve-img"
                src={artworkSrc}
                alt={`${safeTitle} album cover`}
                draggable={false}
              />
            ) : (
              <div className="vd-sleeve-placeholder">
                <div className="vd-sleeve-placeholder-ring" aria-hidden="true">
                  <div className="vd-sleeve-placeholder-dot" />
                </div>
                <div className="vd-sleeve-placeholder-title">{safeTitle}</div>
              </div>
            )}
            <div className="vd-sleeve-sheen" aria-hidden="true" />
            <div className="vd-sleeve-groove-shadow" aria-hidden="true" />
          </div>
        </div>

        {/* Layer 3: Center Live Spinning Vinyl Shimmer & Round Album-Art Center Label */}
        <div className="vd-vinyl-anchor" aria-hidden="true">
          <div className="vd-vinyl-shimmer-tilt">
            <div className="vd-vinyl-shimmer-spin" />
          </div>
          <div className="vd-label-tilt">
            <div className="vd-label-spin">
              {artworkSrc ? (
                <img
                  className="vd-label-img"
                  src={artworkSrc}
                  alt=""
                  draggable={false}
                />
              ) : (
                <div className="vd-label-ring" />
              )}
            </div>
          </div>
          <div className="vd-spindle-dot" />
        </div>

        {/* Layer 4: Right-Side Stacked Recently Played Album Covers on real walnut desk */}
        <div className="vd-stack-anchor" aria-hidden="true">
          {recentStack.length > 0 ? (
            recentStack.map((item, idx) => {
              const offsetIdx =
                STACK_OFFSETS.length - recentStack.length + idx;
              const off =
                STACK_OFFSETS[
                  Math.max(0, Math.min(STACK_OFFSETS.length - 1, offsetIdx))
                ];
              return (
                <div
                  key={item.key}
                  className="vd-stack-sleeve"
                  style={
                    {
                      "--vd-sx": off.x,
                      "--vd-sy": off.y,
                      "--vd-sr": `${off.r}deg`,
                      zIndex: idx + 1,
                    } as CSSProperties
                  }
                >
                  <img src={item.artworkUrl} alt="" draggable={false} />
                  <div className="vd-stack-tint" />
                </div>
              );
            })
          ) : (
            <>
              <div
                className="vd-stack-sleeve is-blank"
                style={
                  {
                    "--vd-sx": "-0.6cqw",
                    "--vd-sy": "0.55cqw",
                    "--vd-sr": "-3.5deg",
                    zIndex: 1,
                  } as CSSProperties
                }
              >
                <div className="vd-stack-tint" />
              </div>
              <div
                className="vd-stack-sleeve is-blank"
                style={
                  {
                    "--vd-sx": "0.2cqw",
                    "--vd-sy": "0cqw",
                    "--vd-sr": "1.8deg",
                    zIndex: 2,
                  } as CSSProperties
                }
              >
                <div className="vd-stack-tint" />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
