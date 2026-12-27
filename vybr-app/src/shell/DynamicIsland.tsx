import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { LyricsMatchInfo } from "../core/lyricsEngine";
import { STYLE_OPTIONS } from "../core/settingsStore";
import { isTauriRuntime } from "../core/transport";
import type {
  AccentPalette,
  PlaybackState,
  StyleId,
  VybrSettings,
} from "../types/vybr";
import "./DynamicIsland.css";

export interface DynamicIslandProps {
  playback: PlaybackState;
  isDemoMode: boolean;
  palette: AccentPalette;
  settings: VybrSettings;
  trackOffsetSec: number;
  candidateInfo: { count: number; currentIndex: number };
  providerLabel: string;
  matchInfo: LyricsMatchInfo | null;
  isSettingsOpen: boolean;
  isStylesOpen: boolean;
  isFullscreen: boolean;
  viewMode: "lyrics" | "album-art" | "split";
  touchWakeSignal?: number;
  getCurrentTime: () => number;
  onToggleAlbumArt: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (time: number) => void;
  onChangeStyle: (style: StyleId) => void;
  onOpenStyles: () => void;
  onChangeTrackOffset: (offsetSec: number) => void;
  onSyncToFirstLine: () => void;
  onCycleAltSync: () => void;
  onToggleSettings: () => void;
  onMinimize: () => void;
  onToggleFullscreen: () => void;
  onClose: () => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatOffset(sec: number): string {
  if (Math.abs(sec) < 0.05) return "0.0s";
  return `${sec > 0 ? "+" : ""}${sec.toFixed(1)}s`;
}

export const DynamicIsland = memo(function DynamicIsland({
  playback,
  isDemoMode,
  palette,
  settings,
  trackOffsetSec,
  candidateInfo,
  providerLabel,
  matchInfo,
  isSettingsOpen,
  isStylesOpen,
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
  onOpenStyles,
  onChangeTrackOffset,
  onSyncToFirstLine,
  onCycleAltSync,
  onToggleSettings,
  onMinimize,
  onToggleFullscreen,
  onClose,
}: DynamicIslandProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isSourceOpen, setIsSourceOpen] = useState(false);
  const [isScrubHover, setIsScrubHover] = useState(false);
  const [isDraggingScrub, setIsDraggingScrub] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [timeText, setTimeText] = useState({ elapsed: "0:00", remaining: "-0:00" });

  const hideTimerRef = useRef<number | null>(null);
  const isHoveringPillRef = useRef(false);
  const isInTopZoneRef = useRef(false);
  const isSettingsOpenRef = useRef(isSettingsOpen);
  const isStylesOpenRef = useRef(isStylesOpen);
  const isSourceOpenRef = useRef(isSourceOpen);
  const isDraggingRef = useRef(false);
  const sourceBtnRef = useRef<HTMLButtonElement | null>(null);
  const sourcePopoverRef = useRef<HTMLDivElement | null>(null);
  const scrubTrackRef = useRef<HTMLDivElement | null>(null);
  const progressFillRef = useRef<HTMLDivElement | null>(null);
  const scrubThumbRef = useRef<HTMLDivElement | null>(null);
  const durationRef = useRef(playback.duration);
  const lastTouchWakeRef = useRef(touchWakeSignal);
  const isExpandedRef = useRef(isExpanded);
  const lastTimePaintSecRef = useRef(-1);
  const lastWheelTsRef = useRef(0);

  isExpandedRef.current = isExpanded;
  isSettingsOpenRef.current = isSettingsOpen;
  isStylesOpenRef.current = isStylesOpen;
  isSourceOpenRef.current = isSourceOpen;
  durationRef.current = playback.duration;

  const canSeek =
    (isDemoMode || playback.connectionStatus === "active") && playback.duration > 0;
  const isEco = settings.lightweightMode;

  useEffect(() => {
    setImgFailed(false);
  }, [playback.artworkUrl]);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleCompact = useCallback(
    (delayMs = 4500) => {
      if (
        isSettingsOpenRef.current ||
        isStylesOpenRef.current ||
        isSourceOpenRef.current ||
        isHoveringPillRef.current ||
        isInTopZoneRef.current ||
        isDraggingRef.current
      ) {
        return;
      }
      clearHideTimer();
      hideTimerRef.current = window.setTimeout(() => {
        hideTimerRef.current = null;
        if (
          !isSettingsOpenRef.current &&
          !isStylesOpenRef.current &&
          !isSourceOpenRef.current &&
          !isHoveringPillRef.current &&
          !isInTopZoneRef.current &&
          !isDraggingRef.current
        ) {
          setIsExpanded(false);
        }
      }, delayMs);
    },
    [clearHideTimer],
  );

  // Touch tap-to-wake
  useEffect(() => {
    if (touchWakeSignal === lastTouchWakeRef.current) return;
    lastTouchWakeRef.current = touchWakeSignal;
    if (isSettingsOpenRef.current || isStylesOpenRef.current) return;
    if (isExpandedRef.current && !isSourceOpenRef.current) {
      clearHideTimer();
      setIsExpanded(false);
    } else {
      setIsExpanded(true);
      scheduleCompact(4500);
    }
  }, [touchWakeSignal, clearHideTimer, scheduleCompact]);

  // Keep expanded while any popover/modal is open
  useEffect(() => {
    if (isSettingsOpen || isStylesOpen || isSourceOpen) {
      clearHideTimer();
      setIsExpanded(true);
      if ((isSettingsOpen || isStylesOpen) && isSourceOpen) {
        setIsSourceOpen(false);
      }
    } else {
      scheduleCompact(4500);
    }
  }, [isSettingsOpen, isStylesOpen, isSourceOpen, clearHideTimer, scheduleCompact]);

  // Top-zone proximity + idle collapse
  useEffect(() => {
    const handleMouseMove = (event: globalThis.MouseEvent) => {
      if (event.clientY <= 92) {
        isInTopZoneRef.current = true;
        clearHideTimer();
        setIsExpanded(true);
      } else {
        if (isInTopZoneRef.current) {
          isInTopZoneRef.current = false;
        }
        if (isExpandedRef.current) {
          scheduleCompact(4500);
        }
      }
    };

    const handleWindowLeave = () => {
      isInTopZoneRef.current = false;
      scheduleCompact(4500);
    };

    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    document.addEventListener("mouseleave", handleWindowLeave);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseleave", handleWindowLeave);
      clearHideTimer();
    };
  }, [clearHideTimer, scheduleCompact]);

  // Close Source/Sync popover on outside click or Escape
  useEffect(() => {
    if (!isSourceOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (sourceBtnRef.current?.contains(target)) return;
      if (sourcePopoverRef.current?.contains(target)) return;
      setIsSourceOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setIsSourceOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isSourceOpen]);

  const paintScrubberAt = useCallback((currentSec: number) => {
    const total = durationRef.current;
    const ratio = total > 0 ? Math.max(0, Math.min(1, currentSec / total)) : 0;
    const pct = `${(ratio * 100).toFixed(3)}%`;
    if (progressFillRef.current) {
      progressFillRef.current.style.width = pct;
    }
    if (scrubThumbRef.current) {
      scrubThumbRef.current.style.left = pct;
    }
    const wholeSec = Math.floor(Math.max(0, currentSec));
    if (wholeSec !== lastTimePaintSecRef.current) {
      lastTimePaintSecRef.current = wholeSec;
      const rem = Math.max(0, total - currentSec);
      setTimeText({
        elapsed: formatTime(currentSec),
        remaining: `-${formatTime(rem)}`,
      });
    }
  }, []);

  const paintScrubber = useCallback(() => {
    if (isDraggingRef.current) return;
    paintScrubberAt(getCurrentTime());
  }, [getCurrentTime, paintScrubberAt]);

  useEffect(() => {
    paintScrubber();
    if (!isExpanded || !playback.isPlaying || isEco) return;
    let rafId = 0;
    let active = true;
    const tick = () => {
      rafId = 0;
      if (!active || document.visibilityState === "hidden") return;
      paintScrubber();
      rafId = requestAnimationFrame(tick);
    };
    const onVis = () => {
      if (document.visibilityState === "hidden") {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (active && !rafId) {
        paintScrubber();
        rafId = requestAnimationFrame(tick);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    if (document.visibilityState !== "hidden") {
      rafId = requestAnimationFrame(tick);
    }
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVis);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isExpanded, playback.isPlaying, playback.videoId, playback.duration, isEco, paintScrubber]);

  // Low-frequency fallback scrubber paint in Eco mode (paused when tab/window hidden)
  useEffect(() => {
    if (!isExpanded || !playback.isPlaying || !isEco) return;
    const id = window.setInterval(() => {
      if (document.visibilityState !== "hidden") {
        paintScrubber();
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [isExpanded, playback.isPlaying, isEco, paintScrubber]);

  const seekFromClientX = useCallback(
    (clientX: number, commit: boolean) => {
      const el = scrubTrackRef.current;
      const total = durationRef.current;
      if (!el || total <= 0) return;
      const rect = el.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const targetSec = ratio * total;
      paintScrubberAt(targetSec);
      if (commit) {
        onSeek(targetSec);
      }
    },
    [onSeek, paintScrubberAt],
  );

  const handleScrubPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!canSeek) return;
    e.stopPropagation();
    isDraggingRef.current = true;
    setIsDraggingScrub(true);
    clearHideTimer();
    e.currentTarget.setPointerCapture(e.pointerId);
    seekFromClientX(e.clientX, false);
  };

  const handleScrubPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    seekFromClientX(e.clientX, false);
  };

  const handleScrubPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    setIsDraggingScrub(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    seekFromClientX(e.clientX, true);
    scheduleCompact(4500);
  };

  // Cycle pinned favorites (falls back to all styles if < 2 pinned)
  const getCycleList = useCallback((): StyleId[] => {
    if (settings.pinnedStyles.length >= 2) {
      return settings.pinnedStyles;
    }
    return STYLE_OPTIONS.map((s) => s.id);
  }, [settings.pinnedStyles]);

  const cyclePinnedStyle = useCallback(
    (dir: 1 | -1) => {
      const list = getCycleList();
      if (list.length === 0) return;
      const idx = list.indexOf(settings.activeStyle);
      const nextIdx =
        idx === -1 ? 0 : (idx + dir + list.length) % list.length;
      onChangeStyle(list[nextIdx]);
    },
    [getCycleList, onChangeStyle, settings.activeStyle],
  );

  const handleStyleWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    const now = performance.now();
    if (now - lastWheelTsRef.current < 150) return;
    if (Math.abs(e.deltaY) < 4 && Math.abs(e.deltaX) < 4) return;
    e.preventDefault();
    lastWheelTsRef.current = now;
    const dir = (Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX) > 0 ? 1 : -1;
    cyclePinnedStyle(dir);
  };

  const hasTrack = Boolean(playback.title && playback.title.trim());
  const activeStyleMeta =
    STYLE_OPTIONS.find((s) => s.id === settings.activeStyle) ?? STYLE_OPTIONS[0];
  const isConnected = isDemoMode || playback.connectionStatus === "active";
  const statusColor = isConnected
    ? "#22c55e"
    : playback.connectionStatus === "connected_idle"
      ? "#f59e0b"
      : "#6b7280";

  const syncTypeLabel = isDemoMode
    ? "Word-by-word"
    : matchInfo?.isWordSynced
      ? "Word-by-word"
      : candidateInfo.count > 0
        ? "Line-by-line"
        : "No lyrics";

  const modeBadge = isDemoMode
    ? "Demo"
    : playback.isVideoMode
      ? "Video"
      : "Audio";

  const pillStyle = {
    "--di-accent": palette.primary,
    "--di-accent-soft": palette.glow,
  } as CSSProperties;

  const showScrubMeta = isExpanded && (isScrubHover || isDraggingScrub) && canSeek;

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
          height: "12px",
          zIndex: 28,
        }}
      />

      {/* Unified Liquid Glass Dynamic Island (morphs cleanly between compact ambient & expanded) */}
      <header
        data-hud="true"
        className={`di-island ${isExpanded ? "is-expanded" : "is-compact"} ${
          isEco ? "is-eco" : ""
        } ${playback.isPlaying ? "is-playing" : "is-paused"}`}
        style={pillStyle}
        onPointerDown={() => {
          setIsExpanded(true);
          scheduleCompact(4500);
        }}
        onMouseEnter={() => {
          isHoveringPillRef.current = true;
          clearHideTimer();
          setIsExpanded(true);
        }}
        onMouseLeave={() => {
          isHoveringPillRef.current = false;
          setIsScrubHover(false);
          scheduleCompact(4500);
        }}
      >
        {/* Subtle extracted album-color ambient wash on left behind artwork */}
        <span className="di-tint" aria-hidden="true" />

        {/* Interactive Left Cluster */}
        <div className="di-left">
          <button
            type="button"
            className={`di-art-btn ${viewMode === "album-art" ? "is-active" : ""}`}
            title={viewMode === "album-art" ? "Return to Lyrics" : "Expand Album Art"}
            aria-label={viewMode === "album-art" ? "Return to Lyrics" : "Expand Album Art"}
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
          </button>

          <div className="di-identity">
            <div className="di-title-row">
              <span className="di-title">
                {hasTrack ? playback.title : "Waiting for YouTube Music"}
              </span>
              {/* Live 3-bar album-colored micro-waveform */}
              <span className="di-eq" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            </div>
            {isExpanded && playback.artist && (
              <span className="di-artist">{playback.artist}</span>
            )}
          </div>

          {/* Clickable Green Sync / Source Dot */}
          {isExpanded && (
            <button
              ref={sourceBtnRef}
              type="button"
              className={`di-source-dot-btn ${isSourceOpen ? "is-open" : ""}`}
              title="Playback source & sync controls"
              aria-label="Playback source and sync controls"
              aria-expanded={isSourceOpen}
              onClick={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                setIsSourceOpen((prev) => !prev);
              }}
            >
              <span
                className="di-source-dot"
                style={{
                  background: statusColor,
                  boxShadow: `0 0 8px ${statusColor}`,
                }}
              />
            </button>
          )}
        </div>

        {/* Expanded Right Cluster (zero dead middle gap) */}
        {isExpanded && (
          <div className="di-right">
            <span className="di-divider" aria-hidden="true" />

            {/* Transport Controls */}
            <div className="di-transport">
              <button
                type="button"
                className="di-icon-btn di-skip-btn"
                aria-label="Previous track"
                onClick={(e) => {
                  e.stopPropagation();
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
                  e.stopPropagation();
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
                  e.stopPropagation();
                  e.currentTarget.blur();
                  onNext();
                }}
              >
                <NextIcon />
              </button>
            </div>

            {/* Active Style Quick-Cycle Pill (click opens selector, wheel/chevrons cycle pinned) */}
            <div
              className="di-style-chip"
              onWheel={handleStyleWheel}
              title="Click for all styles · Scroll to cycle pinned"
            >
              <button
                type="button"
                className="di-style-chev"
                aria-label="Previous pinned style"
                onClick={(e) => {
                  e.stopPropagation();
                  e.currentTarget.blur();
                  cyclePinnedStyle(-1);
                }}
              >
                ‹
              </button>
              <button
                type="button"
                className={`di-style-main ${isStylesOpen ? "is-open" : ""}`}
                aria-haspopup="dialog"
                aria-expanded={isStylesOpen}
                onClick={(e) => {
                  e.stopPropagation();
                  e.currentTarget.blur();
                  onOpenStyles();
                }}
              >
                <span className="di-style-spark" aria-hidden="true">
                  ✦
                </span>
                <span className="di-style-name">{activeStyleMeta.label}</span>
                {settings.randomStyle && (
                  <span className="di-style-rand-dot" title="Random on next track" />
                )}
              </button>
              <button
                type="button"
                className="di-style-chev"
                aria-label="Next pinned style"
                onClick={(e) => {
                  e.stopPropagation();
                  e.currentTarget.blur();
                  cyclePinnedStyle(1);
                }}
              >
                ›
              </button>
            </div>

            {/* Settings Trigger */}
            <button
              type="button"
              className={`di-icon-btn di-icon-btn--settings ${
                isSettingsOpen ? "is-active" : ""
              }`}
              aria-label="Toggle Settings"
              data-settings-toggle="true"
              onClick={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                onToggleSettings();
              }}
            >
              <GearIcon />
            </button>
          </div>
        )}

        {/* Interactive Bottom Scrubber */}
        {isExpanded && (
          <div
            ref={scrubTrackRef}
            role="slider"
            aria-label="Seek track"
            aria-valuemin={0}
            aria-valuemax={Math.round(playback.duration)}
            aria-valuenow={Math.round(playback.currentTime)}
            tabIndex={-1}
            className={`di-scrubber ${canSeek ? "is-seekable" : ""} ${
              isScrubHover || isDraggingScrub ? "is-hot" : ""
            }`}
            onMouseEnter={() => setIsScrubHover(true)}
            onMouseLeave={() => {
              if (!isDraggingRef.current) setIsScrubHover(false);
            }}
            onPointerDown={handleScrubPointerDown}
            onPointerMove={handleScrubPointerMove}
            onPointerUp={handleScrubPointerUp}
            onPointerCancel={handleScrubPointerUp}
          >
            <div className="di-scrubber-rail">
              <div ref={progressFillRef} className="di-scrubber-fill" />
              {canSeek && (
                <div ref={scrubThumbRef} className="di-scrubber-thumb" />
              )}
            </div>
          </div>
        )}

        {/* Hover Scrubber Timestamps */}
        {showScrubMeta && (
          <div className="di-scrub-times" aria-hidden="true">
            <span>{timeText.elapsed}</span>
            <span>{timeText.remaining}</span>
          </div>
        )}
      </header>

      {/* Source & Quick Sync Mini-Popover */}
      {isSourceOpen && (
        <div
          ref={sourcePopoverRef}
          data-hud="true"
          className={`di-sync-pop ${isEco ? "is-eco" : ""}`}
          style={pillStyle}
        >
          <div className="di-pop-row">
            <div className="di-pop-source">
              <span
                className="di-source-dot"
                style={{ background: statusColor }}
              />
              <span className="di-pop-title">
                {isDemoMode ? "Demo Mode" : "YouTube Music"}
              </span>
            </div>
            <span className="di-pop-badge">{modeBadge}</span>
          </div>

          <div className="di-pop-row di-pop-row--sub">
            <span className="di-pop-muted">
              {isDemoMode ? "Built-in" : providerLabel} · {syncTypeLabel}
            </span>
            {!isDemoMode && candidateInfo.count > 1 && (
              <button
                type="button"
                className="di-pop-link"
                onClick={() => onCycleAltSync()}
              >
                Source {candidateInfo.currentIndex + 1}/{candidateInfo.count} · Switch
              </button>
            )}
          </div>

          <div className="di-pop-sep" />

          <div className="di-pop-label-row">
            <span className="di-pop-label">Track Offset</span>
            <span className="di-pop-readout">{formatOffset(trackOffsetSec)}</span>
          </div>

          <div className="di-pop-nudge">
            <button
              type="button"
              className="di-pop-btn"
              disabled={isDemoMode}
              onClick={() => onChangeTrackOffset(trackOffsetSec - 1.0)}
            >
              -1.0s
            </button>
            <button
              type="button"
              className="di-pop-btn"
              disabled={isDemoMode}
              onClick={() => onChangeTrackOffset(trackOffsetSec - 0.1)}
            >
              -0.1s
            </button>
            <button
              type="button"
              className="di-pop-btn di-pop-btn--mid"
              disabled={isDemoMode}
              onClick={() => onChangeTrackOffset(0)}
            >
              0.0s
            </button>
            <button
              type="button"
              className="di-pop-btn"
              disabled={isDemoMode}
              onClick={() => onChangeTrackOffset(trackOffsetSec + 0.1)}
            >
              +0.1s
            </button>
            <button
              type="button"
              className="di-pop-btn"
              disabled={isDemoMode}
              onClick={() => onChangeTrackOffset(trackOffsetSec + 1.0)}
            >
              +1.0s
            </button>
          </div>

          <div className="di-pop-actions">
            <button
              type="button"
              className="di-pop-cta"
              disabled={isDemoMode || !hasTrack}
              onClick={() => {
                onSyncToFirstLine();
                setIsSourceOpen(false);
              }}
            >
              <span>Sync Line 1 Here</span>
              <kbd className="di-pop-kbd">Shift+S</kbd>
            </button>
            <button
              type="button"
              className="di-pop-btn"
              disabled={isDemoMode || Math.abs(trackOffsetSec) < 0.05}
              onClick={() => onChangeTrackOffset(0)}
            >
              Reset
            </button>
          </div>
        </div>
      )}

      {/* Auto-hiding top-right window controls */}
      <div
        data-hud="true"
        className={`di-win-controls ${isEco ? "is-eco" : ""}`}
        onMouseEnter={() => {
          isHoveringPillRef.current = true;
          clearHideTimer();
          setIsExpanded(true);
        }}
        onMouseLeave={() => {
          isHoveringPillRef.current = false;
          scheduleCompact(4500);
        }}
        style={{
          opacity: isExpanded ? 1 : 0,
          pointerEvents: isExpanded ? "auto" : "none",
        }}
      >
        {isTauriRuntime() && (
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
        )}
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
        {isTauriRuntime() && (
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
        )}
      </div>
    </>
  );
});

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
    <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
      <path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" />
    </svg>
  );
}

function NextIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
      <path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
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
