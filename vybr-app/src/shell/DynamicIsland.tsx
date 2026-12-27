import { type MouseEvent, useCallback, useEffect, useRef, useState } from "react";
import { roundOffset, STYLE_OPTIONS } from "../core/settingsStore";
import type {
  AccentPalette,
  PlaybackState,
  StyleId,
  VybrSettings,
} from "../types/vybr";

export interface DynamicIslandProps {
  playback: PlaybackState;
  isDemoMode: boolean;
  palette: AccentPalette;
  settings: VybrSettings;
  trackOffsetSec: number;
  candidateInfo: { count: number; currentIndex: number };
  isSettingsOpen: boolean;
  isFullscreen: boolean;
  getCurrentTime: () => number;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (time: number) => void;
  onChangeStyle: (style: StyleId) => void;
  onChangeTrackOffset: (offsetSec: number) => void;
  onCycleAltSync: () => void;
  onToggleSettings: () => void;
  onMinimize: () => void;
  onToggleFullscreen: () => void;
  onClose: () => void;
}

const EASE_SPRING = "cubic-bezier(0.22, 1, 0.36, 1)";

export function DynamicIsland({
  playback,
  isDemoMode,
  palette,
  settings,
  trackOffsetSec,
  candidateInfo,
  isSettingsOpen,
  isFullscreen,
  getCurrentTime,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onChangeStyle,
  onChangeTrackOffset,
  onCycleAltSync,
  onToggleSettings,
  onMinimize,
  onToggleFullscreen,
  onClose,
}: DynamicIslandProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const hideTimerRef = useRef<number | null>(null);
  const isHoveringPillRef = useRef(false);
  const isInTopZoneRef = useRef(false);
  const isSettingsOpenRef = useRef(isSettingsOpen);
  const hideDelayMsRef = useRef(settings.autoHideDelaySec * 1000);
  const progressFillRef = useRef<HTMLDivElement | null>(null);
  const durationRef = useRef(playback.duration);

  isSettingsOpenRef.current = isSettingsOpen;
  hideDelayMsRef.current = settings.autoHideDelaySec * 1000;
  durationRef.current = playback.duration;

  useEffect(() => {
    setImgFailed(false);
  }, [playback.artworkUrl]);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleHide = useCallback(() => {
    if (isSettingsOpenRef.current || isHoveringPillRef.current || isInTopZoneRef.current) {
      return;
    }
    clearHideTimer();
    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null;
      if (!isSettingsOpenRef.current && !isHoveringPillRef.current && !isInTopZoneRef.current) {
        setIsExpanded(false);
      }
    }, hideDelayMsRef.current);
  }, [clearHideTimer]);

  // Keep expanded while Settings popover is open; schedule hide once closed.
  useEffect(() => {
    if (isSettingsOpen) {
      clearHideTimer();
      setIsExpanded(true);
    } else {
      scheduleHide();
    }
  }, [isSettingsOpen, clearHideTimer, scheduleHide]);

  // Top-zone proximity detection without any invisible click-blocking overlay.
  useEffect(() => {
    const handleMouseMove = (event: globalThis.MouseEvent) => {
      if (event.clientY <= 125) {
        isInTopZoneRef.current = true;
        clearHideTimer();
        setIsExpanded(true);
      } else if (isInTopZoneRef.current) {
        isInTopZoneRef.current = false;
        scheduleHide();
      }
    };

    const handleWindowLeave = () => {
      isInTopZoneRef.current = false;
      scheduleHide();
    };

    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    document.addEventListener("mouseleave", handleWindowLeave);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseleave", handleWindowLeave);
      clearHideTimer();
    };
  }, [clearHideTimer, scheduleHide]);

  // Instant single scrubber paint
  const paintScrubber = useCallback(() => {
    if (!progressFillRef.current) return;
    const total = durationRef.current;
    const current = getCurrentTime();
    const pct = total > 0 ? Math.max(0, Math.min(100, (current / total) * 100)) : 0;
    progressFillRef.current.style.width = `${pct}%`;
  }, [getCurrentTime]);

  // Scrubber idle GPU rule: run rAF ONLY while expanded AND playing.
  useEffect(() => {
    paintScrubber();
    if (!isExpanded || !playback.isPlaying) {
      return;
    }

    let rafId = 0;
    const tick = () => {
      paintScrubber();
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isExpanded, playback.isPlaying, playback.videoId, playback.duration, paintScrubber]);

  const statusColor =
    isDemoMode || playback.connectionStatus === "active"
      ? "#22c55e"
      : playback.connectionStatus === "connected_idle"
        ? "#f59e0b"
        : "#6b7280";

  const hasTrack = Boolean(playback.title && playback.title.trim());
  const styleIdx = Math.max(
    0,
    STYLE_OPTIONS.findIndex((s) => s.id === settings.activeStyle),
  );
  const currentStyleLabel = STYLE_OPTIONS[styleIdx]?.label ?? "Kinetic Stack";

  const cycleStyle = (delta: number) => {
    const nextIdx = (styleIdx + delta + STYLE_OPTIONS.length) % STYLE_OPTIONS.length;
    onChangeStyle(STYLE_OPTIONS[nextIdx].id);
  };

  const handleSeekClick = (event: MouseEvent<HTMLDivElement>) => {
    if (playback.duration <= 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    onSeek(ratio * playback.duration);
    paintScrubber();
  };

  const iconBtnStyle = {
    width: "28px",
    height: "28px",
    borderRadius: "999px",
    border: "none",
    background: "transparent",
    color: "rgba(255, 255, 255, 0.82)",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    padding: 0,
    transition: "background 140ms ease, color 140ms ease",
  } as const;

  const winBtnStyle = {
    width: "28px",
    height: "28px",
    borderRadius: "8px",
    border: "1px solid rgba(255, 255, 255, 0.08)",
    background: "rgba(14, 14, 18, 0.72)",
    color: "rgba(255, 255, 255, 0.76)",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    padding: 0,
    backdropFilter: "blur(16px)",
  } as const;

  const offsetText =
    trackOffsetSec === 0
      ? "Sync"
      : `Song ${trackOffsetSec > 0 ? "+" : ""}${trackOffsetSec.toFixed(1)}s`;

  return (
    <>
      {/* Frameless top drag strip — avoids overlapping right-side window controls */}
      <div
        data-tauri-drag-region
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: "124px",
          height: "18px",
          zIndex: 45,
        }}
      />

      {/* Idle / Collapsed subtle floating title + artist ONLY */}
      <button
        type="button"
        onClick={(e) => {
          e.currentTarget.blur();
          clearHideTimer();
          setIsExpanded(true);
        }}
        style={{
          position: "fixed",
          top: "20px",
          left: "50%",
          transform: isExpanded
            ? "translate(-50%, -6px) scale(0.96)"
            : "translate(-50%, 0) scale(1)",
          zIndex: 49,
          border: "none",
          background: "transparent",
          padding: "4px 12px",
          margin: 0,
          display: "flex",
          alignItems: "baseline",
          gap: "8px",
          maxWidth: "min(62vw, 600px)",
          cursor: "pointer",
          opacity: isExpanded ? 0 : 1,
          pointerEvents: isExpanded ? "none" : "auto",
          transition: `opacity 240ms ${EASE_SPRING}, transform 280ms ${EASE_SPRING}`,
        }}
      >
        {hasTrack ? (
          <>
            <span
              style={{
                fontSize: "13px",
                fontWeight: 500,
                color: "rgba(255, 255, 255, 0.34)",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {playback.title}
            </span>
            {playback.artist && (
              <span
                style={{
                  fontSize: "12px",
                  fontWeight: 400,
                  color: "rgba(255, 255, 255, 0.22)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  flexShrink: 1,
                }}
              >
                {playback.artist}
              </span>
            )}
          </>
        ) : (
          <span
            style={{
              fontSize: "12px",
              fontWeight: 500,
              letterSpacing: "0.04em",
              color: "rgba(255, 255, 255, 0.26)",
              whiteSpace: "nowrap",
            }}
          >
            Vybr · Waiting for YouTube Music
          </span>
        )}
      </button>

      {/* Active / Expanded Dynamic Island pill */}
      <header
        onMouseEnter={() => {
          isHoveringPillRef.current = true;
          clearHideTimer();
          setIsExpanded(true);
        }}
        onMouseLeave={() => {
          isHoveringPillRef.current = false;
          scheduleHide();
        }}
        style={{
          position: "fixed",
          top: "22px",
          left: "50%",
          zIndex: 50,
          width: "min(calc(100vw - 240px), 780px)",
          minWidth: "min(calc(100vw - 32px), 560px)",
          padding: "8px 12px 8px 10px",
          borderRadius: "24px",
          background: "rgba(14, 14, 18, 0.86)",
          backdropFilter: "blur(22px)",
          WebkitBackdropFilter: "blur(22px)",
          border: "1px solid rgba(255, 255, 255, 0.10)",
          boxShadow: "0 18px 48px rgba(0, 0, 0, 0.58)",
          display: "flex",
          alignItems: "center",
          gap: "12px",
          transform: isExpanded
            ? "translate(-50%, 0) scale(1)"
            : "translate(-50%, -10px) scale(0.88)",
          opacity: isExpanded ? 1 : 0,
          pointerEvents: isExpanded ? "auto" : "none",
          transition: `opacity 260ms ${EASE_SPRING}, transform 320ms ${EASE_SPRING}`,
        }}
      >
        {/* Left: Artwork + Connection Dot */}
        <div
          style={{
            position: "relative",
            width: "44px",
            height: "44px",
            flexShrink: 0,
          }}
        >
          {playback.artworkUrl && !imgFailed ? (
            <img
              src={playback.artworkUrl}
              alt={playback.title || "Album art"}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "12px",
                objectFit: "cover",
                display: "block",
                background: "#16161b",
              }}
            />
          ) : (
            <div
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "12px",
                background: "rgba(255, 255, 255, 0.06)",
                border: "1px solid rgba(255, 255, 255, 0.08)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "rgba(255, 255, 255, 0.42)",
              }}
            >
              <MusicNoteIcon />
            </div>
          )}

          <span
            title={
              isDemoMode
                ? "Demo Mode"
                : playback.connectionStatus === "active"
                  ? "Synced with Brave"
                  : playback.connectionStatus === "connected_idle"
                    ? "Connected — Open YouTube Music"
                    : "Disconnected"
            }
            style={{
              position: "absolute",
              right: "-2px",
              bottom: "-2px",
              width: "10px",
              height: "10px",
              borderRadius: "50%",
              backgroundColor: statusColor,
              border: "2px solid #0e0e12",
              boxShadow: `0 0 6px ${statusColor}`,
            }}
          />
        </div>

        {/* Center-Left: Title + Artist + Interactive Scrubber */}
        <div
          style={{
            flex: 1,
            minWidth: 0,
            display: "flex",
            flexDirection: "column",
            gap: "5px",
          }}
        >
          <div style={{ display: "flex", alignItems: "baseline", gap: "8px", minWidth: 0 }}>
            <span
              style={{
                fontSize: "13px",
                fontWeight: 600,
                color: "#ffffff",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {hasTrack ? playback.title : "Waiting for YouTube Music"}
            </span>
            {playback.artist && (
              <span
                style={{
                  fontSize: "12px",
                  color: "rgba(255, 255, 255, 0.52)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  flexShrink: 1,
                }}
              >
                {playback.artist}
              </span>
            )}
          </div>

          <div
            role="slider"
            aria-label="Seek track"
            aria-valuemin={0}
            aria-valuemax={Math.round(playback.duration)}
            aria-valuenow={Math.round(playback.currentTime)}
            tabIndex={-1}
            onClick={handleSeekClick}
            style={{
              width: "100%",
              height: "8px",
              display: "flex",
              alignItems: "center",
              cursor: playback.duration > 0 ? "pointer" : "default",
            }}
          >
            <div
              style={{
                width: "100%",
                height: "3px",
                borderRadius: "999px",
                background: "rgba(255, 255, 255, 0.14)",
                overflow: "hidden",
              }}
            >
              <div
                ref={progressFillRef}
                style={{
                  width: "0%",
                  height: "100%",
                  borderRadius: "999px",
                  background: palette.primary,
                }}
              />
            </div>
          </div>
        </div>

        {/* Center-Right: Transport Controls */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "2px",
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            aria-label="Previous track"
            style={iconBtnStyle}
            onClick={(e) => {
              e.currentTarget.blur();
              onPrev();
            }}
          >
            <PrevIcon />
          </button>
          <button
            type="button"
            aria-label={playback.isPlaying ? "Pause" : "Play"}
            style={{
              ...iconBtnStyle,
              width: "32px",
              height: "32px",
              background: "rgba(255, 255, 255, 0.12)",
              color: "#ffffff",
            }}
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePlay();
            }}
          >
            {playback.isPlaying ? <PauseIcon /> : <PlayIcon />}
          </button>
          <button
            type="button"
            aria-label="Next track"
            style={iconBtnStyle}
            onClick={(e) => {
              e.currentTarget.blur();
              onNext();
            }}
          >
            <NextIcon />
          </button>
        </div>

        {/* Divider */}
        <div
          style={{
            width: "1px",
            height: "24px",
            background: "rgba(255, 255, 255, 0.10)",
            flexShrink: 0,
          }}
        />

        {/* Right Utility Cluster */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            flexShrink: 0,
          }}
        >
          {/* Style switcher chip */}
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              height: "28px",
              borderRadius: "999px",
              background: "rgba(255, 255, 255, 0.06)",
              border: "1px solid rgba(255, 255, 255, 0.08)",
              padding: "0 3px",
              gap: "2px",
            }}
          >
            <button
              type="button"
              aria-label="Previous style"
              style={{ ...iconBtnStyle, width: "20px", height: "22px" }}
              onClick={(e) => {
                e.currentTarget.blur();
                cycleStyle(-1);
              }}
            >
              <ChevronLeftIcon />
            </button>
            <span
              style={{
                fontSize: "11px",
                fontWeight: 500,
                color: "rgba(255, 255, 255, 0.85)",
                padding: "0 4px",
                whiteSpace: "nowrap",
              }}
            >
              {currentStyleLabel}
            </span>
            <button
              type="button"
              aria-label="Next style"
              style={{ ...iconBtnStyle, width: "20px", height: "22px" }}
              onClick={(e) => {
                e.currentTarget.blur();
                cycleStyle(1);
              }}
            >
              <ChevronRightIcon />
            </button>
          </div>

          {/* Quick per-song sync offset chip */}
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              height: "28px",
              borderRadius: "999px",
              background: "rgba(255, 255, 255, 0.06)",
              border: "1px solid rgba(255, 255, 255, 0.08)",
              padding: "0 3px",
            }}
          >
            <button
              type="button"
              aria-label="Decrease song sync offset"
              style={{
                ...iconBtnStyle,
                width: "18px",
                height: "22px",
                fontSize: "13px",
                color: "rgba(255, 255, 255, 0.6)",
              }}
              onClick={(e) => {
                e.currentTarget.blur();
                onChangeTrackOffset(roundOffset(trackOffsetSec - 0.1, -5.0, 5.0));
              }}
            >
              −
            </button>
            <button
              type="button"
              title="Click to reset this song's offset"
              onClick={(e) => {
                e.currentTarget.blur();
                onChangeTrackOffset(0);
              }}
              style={{
                border: "none",
                background: "transparent",
                color:
                  trackOffsetSec !== 0
                    ? palette.primary
                    : "rgba(255, 255, 255, 0.78)",
                fontSize: "11px",
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                cursor: "pointer",
                padding: "0 4px",
                minWidth: "36px",
                whiteSpace: "nowrap",
              }}
            >
              {offsetText}
            </button>
            <button
              type="button"
              aria-label="Increase song sync offset"
              style={{
                ...iconBtnStyle,
                width: "18px",
                height: "22px",
                fontSize: "13px",
                color: "rgba(255, 255, 255, 0.6)",
              }}
              onClick={(e) => {
                e.currentTarget.blur();
                onChangeTrackOffset(roundOffset(trackOffsetSec + 0.1, -5.0, 5.0));
              }}
            >
              +
            </button>
          </div>

          {/* Alt Sync quick cycle (shown only when >1 LRCLIB candidate exists) */}
          {candidateInfo.count > 1 && (
            <button
              type="button"
              title="Switch alternate synced lyrics version"
              onClick={(e) => {
                e.currentTarget.blur();
                onCycleAltSync();
              }}
              style={{
                height: "28px",
                padding: "0 8px",
                borderRadius: "999px",
                background: "rgba(255, 255, 255, 0.06)",
                border: "1px solid rgba(255, 255, 255, 0.08)",
                color: "rgba(255, 255, 255, 0.8)",
                fontSize: "11px",
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              {candidateInfo.currentIndex + 1}/{candidateInfo.count}
            </button>
          )}

          {/* Settings gear */}
          <button
            type="button"
            aria-label="Toggle Settings"
            data-settings-toggle="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleSettings();
            }}
            style={{
              ...iconBtnStyle,
              background: isSettingsOpen
                ? "rgba(255, 255, 255, 0.16)"
                : "rgba(255, 255, 255, 0.06)",
              border: "1px solid rgba(255, 255, 255, 0.08)",
              color: isSettingsOpen ? palette.primary : "rgba(255, 255, 255, 0.85)",
            }}
          >
            <GearIcon />
          </button>
        </div>
      </header>

      {/* Auto-hiding top-right window controls */}
      <div
        onMouseEnter={() => {
          isHoveringPillRef.current = true;
          clearHideTimer();
          setIsExpanded(true);
        }}
        onMouseLeave={() => {
          isHoveringPillRef.current = false;
          scheduleHide();
        }}
        style={{
          position: "fixed",
          top: "16px",
          right: "18px",
          zIndex: 55,
          display: "flex",
          alignItems: "center",
          gap: "6px",
          opacity: isExpanded ? 1 : 0,
          pointerEvents: isExpanded ? "auto" : "none",
          transition: `opacity 240ms ${EASE_SPRING}`,
        }}
      >
        <button
          type="button"
          aria-label="Minimize window"
          style={winBtnStyle}
          onClick={(e) => {
            e.currentTarget.blur();
            onMinimize();
          }}
        >
          <MinimizeIcon />
        </button>
        <button
          type="button"
          aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          style={winBtnStyle}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleFullscreen();
          }}
        >
          {isFullscreen ? <ExitFullscreenIcon /> : <FullscreenIcon />}
        </button>
        <button
          type="button"
          aria-label="Close window"
          style={winBtnStyle}
          onClick={(e) => {
            e.currentTarget.blur();
            onClose();
          }}
        >
          <CloseIcon />
        </button>
      </div>
    </>
  );
}

function MusicNoteIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </svg>
  );
}

function PrevIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
      <path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" />
    </svg>
  );
}

function NextIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
      <path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
      <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
    </svg>
  );
}

function ChevronLeftIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m15 18-6-6 6-6" />
    </svg>
  );
}

function ChevronRightIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function MinimizeIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M5 12h14" />
    </svg>
  );
}

function FullscreenIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
    </svg>
  );
}

function ExitFullscreenIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}
