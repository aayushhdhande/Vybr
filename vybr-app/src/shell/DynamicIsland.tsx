import { type MouseEvent, useCallback, useEffect, useRef, useState } from "react";
import type {
  AccentPalette,
  ArtworkStyleId,
  MicrodotsSubMode,
  PlaybackState,
  StyleId,
  VybrSettings,
} from "../types/vybr";
import { StyleSelector } from "./StyleSelector";
import "./DynamicIsland.css";

export interface DynamicIslandProps {
  playback: PlaybackState;
  isDemoMode: boolean;
  palette: AccentPalette;
  settings: VybrSettings;
  trackOffsetSec: number;
  candidateInfo: { count: number; currentIndex: number };
  isSettingsOpen: boolean;
  isFullscreen: boolean;
  viewMode: "lyrics" | "album-art";
  touchWakeSignal?: number;
  getCurrentTime: () => number;
  onToggleAlbumArt: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (time: number) => void;
  onChangeStyle: (style: StyleId) => void;
  onToggleRandomStyle: () => void;
  onTogglePinStyle: (style: StyleId) => void;
  onSelectArtworkStyle: (style: ArtworkStyleId) => void;
  onSelectMicrodotsMode: (mode: MicrodotsSubMode) => void;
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
  isSettingsOpen,
  isFullscreen,
  viewMode,
  touchWakeSignal = 0,
  getCurrentTime,
  onToggleAlbumArt,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onChangeStyle,
  onToggleRandomStyle,
  onTogglePinStyle,
  onSelectArtworkStyle,
  onSelectMicrodotsMode,
  onToggleSettings,
  onMinimize,
  onToggleFullscreen,
  onClose,
}: DynamicIslandProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isStylesOpen, setIsStylesOpen] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const hideTimerRef = useRef<number | null>(null);
  const stylesBtnRef = useRef<HTMLButtonElement | null>(null);
  const isHoveringPillRef = useRef(false);
  const isInTopZoneRef = useRef(false);
  const isSettingsOpenRef = useRef(isSettingsOpen);
  const isStylesOpenRef = useRef(isStylesOpen);
  const hideDelayMsRef = useRef(settings.autoHideDelaySec * 1000);
  const progressFillRef = useRef<HTMLDivElement | null>(null);
  const durationRef = useRef(playback.duration);
  const lastTouchWakeRef = useRef(touchWakeSignal);
  const isExpandedRef = useRef(isExpanded);
  isExpandedRef.current = isExpanded;

  isSettingsOpenRef.current = isSettingsOpen;
  isStylesOpenRef.current = isStylesOpen;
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

  const scheduleHide = useCallback(
    (delayOverrideMs?: number) => {
      if (
        isSettingsOpenRef.current ||
        isStylesOpenRef.current ||
        isHoveringPillRef.current ||
        isInTopZoneRef.current
      ) {
        return;
      }
      clearHideTimer();
      hideTimerRef.current = window.setTimeout(() => {
        hideTimerRef.current = null;
        if (
          !isSettingsOpenRef.current &&
          !isStylesOpenRef.current &&
          !isHoveringPillRef.current &&
          !isInTopZoneRef.current
        ) {
          setIsExpanded(false);
        }
      }, delayOverrideMs ?? hideDelayMsRef.current);
    },
    [clearHideTimer],
  );

  useEffect(() => {
    if (touchWakeSignal === lastTouchWakeRef.current) return;
    lastTouchWakeRef.current = touchWakeSignal;
    if (isSettingsOpenRef.current) return;
    if (isExpandedRef.current) {
      clearHideTimer();
      setIsExpanded(false);
    } else {
      setIsExpanded(true);
      scheduleHide(4500);
    }
  }, [touchWakeSignal, clearHideTimer, scheduleHide]);

  const handlePillPointerDown = useCallback(() => {
    setIsExpanded(true);
    scheduleHide(Math.max(4500, hideDelayMsRef.current));
  }, [scheduleHide]);

  useEffect(() => {
    if (isSettingsOpen || isStylesOpen) {
      clearHideTimer();
      setIsExpanded(true);
    } else {
      scheduleHide();
    }
  }, [isSettingsOpen, isStylesOpen, clearHideTimer, scheduleHide]);

  // Close Styles popover when opening Settings
  useEffect(() => {
    if (isSettingsOpen && isStylesOpen) {
      setIsStylesOpen(false);
    }
  }, [isSettingsOpen, isStylesOpen]);

  // Top-zone proximity detection (active in both lyrics and album-art views)
  useEffect(() => {
    const handleMouseMove = (event: globalThis.MouseEvent) => {
      if (event.clientY <= 110) {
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

  const paintScrubber = useCallback(() => {
    if (!progressFillRef.current) return;
    const total = durationRef.current;
    const current = getCurrentTime();
    const pct = total > 0 ? Math.max(0, Math.min(100, (current / total) * 100)) : 0;
    progressFillRef.current.style.width = `${pct}%`;
  }, [getCurrentTime]);

  useEffect(() => {
    paintScrubber();
    if (!isExpanded || !playback.isPlaying) return;
    let rafId = 0;
    const tick = () => {
      paintScrubber();
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isExpanded, playback.isPlaying, playback.videoId, playback.duration, paintScrubber]);

  const hasTrack = Boolean(playback.title && playback.title.trim());

  const handleSeekClick = (event: MouseEvent<HTMLDivElement>) => {
    if (playback.duration <= 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    onSeek(ratio * playback.duration);
    paintScrubber();
  };

  const statusColor =
    isDemoMode || playback.connectionStatus === "active"
      ? "#22c55e"
      : playback.connectionStatus === "connected_idle"
        ? "#f59e0b"
        : "#6b7280";

  return (
    <>
      {/* Frameless top drag strip */}
      <div
        data-tauri-drag-region
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: "118px",
          height: "14px",
          zIndex: 28,
        }}
      />

      {/* Completely unobstructed at idle (opacity 0 on album-art view; whisper title on lyrics) */}
      <button
        type="button"
        data-hud="true"
        className="di-collapsed"
        onPointerDown={handlePillPointerDown}
        onClick={(e) => {
          e.currentTarget.blur();
          setIsExpanded(true);
          scheduleHide(Math.max(4500, hideDelayMsRef.current));
        }}
        style={{
          transform: isExpanded
            ? "translate(-50%, -6px) scale(0.96)"
            : "translate(-50%, 0) scale(1)",
          opacity: isExpanded || viewMode === "album-art" ? 0 : 1,
          pointerEvents: isExpanded || viewMode === "album-art" ? "none" : "auto",
          transition: `opacity 240ms ${EASE_SPRING}, transform 280ms ${EASE_SPRING}`,
        }}
      >
        {hasTrack ? (
          <>
            <span
              style={{
                fontSize: "12.5px",
                fontWeight: 500,
                color: "rgba(255, 255, 255, 0.28)",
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
                  fontSize: "11.5px",
                  color: "rgba(255, 255, 255, 0.18)",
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
              fontSize: "11.5px",
              fontWeight: 500,
              letterSpacing: "0.04em",
              color: "rgba(255, 255, 255, 0.24)",
              whiteSpace: "nowrap",
            }}
          >
            Vybr · Waiting for YouTube Music
          </span>
        )}
      </button>

      {/* Whisper-sleek Apple Liquid-Glass Floating Pill */}
      <header
        data-hud="true"
        className="di-pill"
        onPointerDown={handlePillPointerDown}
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
          transform: isExpanded
            ? "translate(-50%, 0) scale(1)"
            : "translate(-50%, -10px) scale(0.9)",
          opacity: isExpanded ? 1 : 0,
          pointerEvents: isExpanded ? "auto" : "none",
          transition: `opacity 240ms ${EASE_SPRING}, transform 300ms ${EASE_SPRING}`,
        }}
      >
        {/* Artwork Fullscreen Toggle Button */}
        <button
          type="button"
          className={`di-art-btn ${viewMode === "album-art" ? "is-active" : ""}`}
          title="Toggle Album Art View"
          aria-label="Toggle fullscreen album art"
          onClick={(e) => {
            e.stopPropagation();
            e.currentTarget.blur();
            onToggleAlbumArt();
          }}
        >
          {playback.artworkUrl && !imgFailed ? (
            <img
              src={playback.artworkUrl}
              alt={playback.title || "Album art"}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="di-art-img"
            />
          ) : (
            <MusicNoteIcon />
          )}
          <span
            aria-hidden="true"
            style={{
              position: "absolute",
              right: "2px",
              bottom: "2px",
              width: "6px",
              height: "6px",
              borderRadius: "50%",
              background: statusColor,
              boxShadow: `0 0 5px ${statusColor}`,
            }}
          />
        </button>

        {/* Track Title + Artist */}
        <div className="di-meta">
          <span className="di-title">
            {hasTrack ? playback.title : "Waiting for YouTube Music"}
          </span>
          {playback.artist && <span className="di-artist">{playback.artist}</span>}
        </div>

        {/* Transport Controls */}
        <div className="di-transport">
          <button
            type="button"
            className="di-icon-btn di-skip-btn"
            aria-label="Previous track"
            onClick={(e) => {
              e.currentTarget.blur();
              onPrev();
            }}
          >
            <PrevIcon />
          </button>
          <button
            type="button"
            className="di-icon-btn di-icon-btn--play"
            aria-label={playback.isPlaying ? "Pause" : "Play"}
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePlay();
            }}
          >
            {playback.isPlaying ? <PauseIcon /> : <PlayIcon />}
          </button>
          <button
            type="button"
            className="di-icon-btn di-skip-btn"
            aria-label="Next track"
            onClick={(e) => {
              e.currentTarget.blur();
              onNext();
            }}
          >
            <NextIcon />
          </button>
        </div>

        {/* Styles Popover Button */}
        <button
          ref={stylesBtnRef}
          type="button"
          className={`di-styles-btn ${isStylesOpen ? "is-open" : ""}`}
          aria-haspopup="dialog"
          aria-expanded={isStylesOpen}
          style={
            settings.randomStyle || isStylesOpen
              ? { borderColor: palette.primary }
              : undefined
          }
          onClick={(e) => {
            e.stopPropagation();
            e.currentTarget.blur();
            setIsStylesOpen((prev) => !prev);
          }}
        >
          <span>{settings.randomStyle ? "Random" : "Styles"}</span>
        </button>

        <StyleSelector
          isOpen={isStylesOpen}
          activeStyle={settings.activeStyle}
          randomStyle={settings.randomStyle}
          pinnedStyles={settings.pinnedStyles}
          artworkStyle={settings.artworkStyle}
          microdotsMode={settings.microdotsMode}
          accentColor={palette.primary}
          onSelectLyricStyle={onChangeStyle}
          onToggleRandomStyle={onToggleRandomStyle}
          onTogglePinStyle={onTogglePinStyle}
          onSelectArtworkStyle={onSelectArtworkStyle}
          onSelectMicrodotsMode={onSelectMicrodotsMode}
          onClose={() => setIsStylesOpen(false)}
        />

        {/* Settings Trigger */}
        <button
          type="button"
          className="di-icon-btn di-icon-btn--settings"
          aria-label="Toggle Settings"
          data-settings-toggle="true"
          style={isSettingsOpen ? { color: palette.primary } : undefined}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleSettings();
          }}
        >
          <GearIcon />
        </button>

        {/* Subtle Bottom Hairline Progress Scrubber */}
        <div
          role="slider"
          aria-label="Seek track"
          aria-valuemin={0}
          aria-valuemax={Math.round(playback.duration)}
          aria-valuenow={Math.round(playback.currentTime)}
          tabIndex={-1}
          className="di-scrubber"
          onClick={handleSeekClick}
        >
          <div
            ref={progressFillRef}
            className="di-scrubber-fill"
            style={{ background: palette.primary }}
          />
        </div>
      </header>

      {/* Auto-hiding top-right window controls */}
      <div
        data-hud="true"
        className="di-win-controls"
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
          opacity: isExpanded ? 1 : 0,
          pointerEvents: isExpanded ? "auto" : "none",
          transition: `opacity 220ms ${EASE_SPRING}`,
        }}
      >
        <button
          type="button"
          className="di-win-btn"
          aria-label="Minimize window"
          onClick={(e) => {
            e.currentTarget.blur();
            onMinimize();
          }}
        >
          <MinimizeIcon />
        </button>
        <button
          type="button"
          className="di-win-btn"
          aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleFullscreen();
          }}
        >
          {isFullscreen ? <ExitFullscreenIcon /> : <FullscreenIcon />}
        </button>
        <button
          type="button"
          className="di-win-btn"
          aria-label="Close window"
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
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </svg>
  );
}

function PrevIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
      <path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" />
    </svg>
  );
}

function NextIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
      <path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
      <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function MinimizeIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M5 12h14" />
    </svg>
  );
}

function FullscreenIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
    </svg>
  );
}

function ExitFullscreenIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}
