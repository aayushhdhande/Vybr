import { type FC, useCallback, useEffect, useRef, useState } from "react";
import type {
  AccentPalette,
  AmbientBorderMode,
  ArtworkStyleId,
  ConnectionStatus,
  MicrodotsSubMode,
  PlaybackState,
} from "../types/vybr";
import { CoverArtCanvas } from "./CoverArtCanvas";
import "./AlbumArtView.css";

export interface AlbumArtViewProps {
  playback: PlaybackState;
  palette: AccentPalette;
  isPlaying: boolean;
  isSettingsOpen: boolean;
  canSkip: boolean;
  isDemoMode: boolean;
  connectionStatus: ConnectionStatus;
  borderMode: AmbientBorderMode;
  artworkStyle: ArtworkStyleId;
  microdotsMode: MicrodotsSubMode;
  pulseTrigger?: string | number;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onPrevStyle: () => void;
  onNextStyle: () => void;
  onCycleBorderMode: () => void;
  onToggleDemoMode: () => void;
  onReturnToLyrics: () => void;
  onOpenSettings: () => void;
}

function hexToRgba(hex: string, alpha: number): string {
  const cleaned = hex.trim().replace(/^#/, "");
  let r = 255;
  let g = 42;
  let b = 60;
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    r = parseInt(cleaned[0] + cleaned[0], 16);
    g = parseInt(cleaned[1] + cleaned[1], 16);
    b = parseInt(cleaned[2] + cleaned[2], 16);
  } else if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    r = parseInt(cleaned.slice(0, 2), 16);
    g = parseInt(cleaned.slice(2, 4), 16);
    b = parseInt(cleaned.slice(4, 6), 16);
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const AlbumArtView: FC<AlbumArtViewProps> = ({
  playback,
  palette,
  isPlaying,
  isSettingsOpen,
  canSkip,
  isDemoMode,
  connectionStatus,
  borderMode,
  artworkStyle,
  microdotsMode,
  pulseTrigger,
  onTogglePlay,
  onPrev,
  onNext,
  onPrevStyle,
  onNextStyle,
  onCycleBorderMode,
  onToggleDemoMode,
  onReturnToLyrics,
  onOpenSettings,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [canvasCorsFailed, setCanvasCorsFailed] = useState(false);
  const [controlsDimmed, setControlsDimmed] = useState(false);
  const [isZen, setIsZen] = useState(false);
  const idleTimerRef = useRef<number | null>(null);
  const coverPointerDownRef = useRef<{
    x: number;
    y: number;
    pointerId: number;
  } | null>(null);

  useEffect(() => {
    setImgFailed(false);
    setCanvasCorsFailed(false);
  }, [playback.artworkUrl]);

  const clearIdleTimer = useCallback(() => {
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  }, []);

  const wakeControls = useCallback(() => {
    setControlsDimmed(false);
    clearIdleTimer();
    if (isPlaying && !isSettingsOpen) {
      idleTimerRef.current = window.setTimeout(() => {
        idleTimerRef.current = null;
        setControlsDimmed(true);
      }, 4500);
    }
  }, [isPlaying, isSettingsOpen, clearIdleTimer]);

  useEffect(() => {
    wakeControls();
    return clearIdleTimer;
  }, [wakeControls, clearIdleTimer]);

  useEffect(() => {
    const handleMove = () => wakeControls();
    window.addEventListener("pointermove", handleMove, { passive: true });
    window.addEventListener("pointerdown", handleMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerdown", handleMove);
      clearIdleTimer();
    };
  }, [wakeControls, clearIdleTimer]);

  const handleFullscreenOrZen = () => {
    wakeControls();
    if (typeof document !== "undefined" && document.fullscreenEnabled) {
      try {
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => setIsZen((z) => !z));
        } else {
          void document.documentElement
            .requestFullscreen()
            .catch(() => setIsZen((z) => !z));
        }
        return;
      } catch {
        // Fallback to Zen toggle below
      }
    }
    setIsZen((z) => !z);
  };

  const hasArt = Boolean(playback.artworkUrl && !imgFailed);
  const hasTrack = Boolean(playback.title && playback.title.trim());

  const statusDotColor =
    isDemoMode || connectionStatus === "active"
      ? "#22c55e"
      : connectionStatus === "connected_idle"
        ? "#f59e0b"
        : "#6b7280";

  const borderTitle =
    borderMode === "comet"
      ? "Border: Comet (click to cycle)"
      : borderMode === "dual"
        ? "Border: Dual (click to cycle)"
        : "Border: Off (click to cycle)";

  const fallbackGradient = `radial-gradient(circle at 50% 44%, ${hexToRgba(palette.primary, 0.42)} 0%, ${hexToRgba(palette.primary, 0.28)} 22%, ${hexToRgba(palette.secondary, 0.16)} 44%, ${hexToRgba(palette.secondary, 0.06)} 66%, ${hexToRgba(palette.primary, 0.015)} 84%, rgba(0, 0, 0, 0) 100%)`;

  return (
    <section
      className="vybr-album-view"
      aria-label="Album art player"
      onClick={() => {
        if (isZen) setIsZen(false);
        wakeControls();
      }}
    >
      {/* Blurred atmospheric artwork backdrop */}
      <div
        className={`vybr-album-backdrop ${!isPlaying ? "is-paused" : ""}`}
        aria-hidden="true"
      >
        {hasArt ? (
          <img
            src={playback.artworkUrl!}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="vybr-album-backdrop-img"
          />
        ) : (
          <div
            className="vybr-album-backdrop-fallback"
            style={{ background: fallbackGradient }}
          />
        )}
        <div className="vybr-album-vignette" />
      </div>

      {/* Centered hero artwork + metadata + Lumn 2-row liquid-glass cluster */}
      <div className="vybr-album-content">
        <div
          key={playback.videoId ?? "empty"}
          className="vybr-album-cover-wrap"
          role="button"
          aria-label="Return to lyrics"
          title="Click to return to lyrics"
          onPointerDown={(e) => {
            if (e.pointerType === "mouse" && e.button !== 0) return;
            coverPointerDownRef.current = {
              x: e.clientX,
              y: e.clientY,
              pointerId: e.pointerId,
            };
          }}
          onPointerCancel={() => {
            coverPointerDownRef.current = null;
          }}
          onPointerUp={(e) => {
            const down = coverPointerDownRef.current;
            coverPointerDownRef.current = null;
            if (!down || down.pointerId !== e.pointerId) return;
            const dist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
            if (dist < 6) {
              e.stopPropagation();
              wakeControls();
              onReturnToLyrics();
            }
          }}
        >
          {hasArt && artworkStyle !== "original" && !canvasCorsFailed ? (
            <CoverArtCanvas
              artworkUrl={playback.artworkUrl}
              style={artworkStyle}
              microdotsMode={microdotsMode}
              isPlaying={isPlaying}
              pulseTrigger={pulseTrigger}
              palette={palette}
              className="vybr-album-cover"
              onFallback={() => setCanvasCorsFailed(true)}
            />
          ) : hasArt ? (
            <img
              src={playback.artworkUrl!}
              alt={playback.title || "Album art"}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="vybr-album-cover"
            />
          ) : (
            <div
              className="vybr-album-cover-fallback"
              style={{
                background: `radial-gradient(circle at 35% 30%, ${hexToRgba(palette.primary, 0.36)}, rgba(16, 16, 22, 0.96) 72%)`,
              }}
            >
              <svg
                width="64"
                height="64"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="9" opacity="0.45" />
                <path d="M10 15.5V8l6-1.5v7.5" />
                <circle cx="8.2" cy="15.5" r="1.8" />
                <circle cx="14.2" cy="14" r="1.8" />
              </svg>
            </div>
          )}
        </div>

        <div className="vybr-album-meta-controls">
          <div className="vybr-album-meta">
            <h1 className="vybr-album-title">
              {hasTrack ? playback.title : "Waiting for YouTube Music"}
            </h1>
            {playback.artist && (
              <p className="vybr-album-artist">{playback.artist}</p>
            )}
          </div>

          <div
            className={`vybr-album-controls ${
              isZen ? "is-zen" : controlsDimmed && isPlaying && !isSettingsOpen ? "is-dimmed" : ""
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Row 1: 5 Circular Liquid-Glass Buttons */}
            <div className="vybr-album-row">
              <button
                type="button"
                className="vybr-lg-circle"
                aria-label="Previous style"
                title="Previous style"
                onClick={() => {
                  wakeControls();
                  onPrevStyle();
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m15 18-6-6 6-6" />
                </svg>
              </button>

              <button
                type="button"
                className="vybr-lg-circle"
                aria-label="Previous track"
                title="Previous track"
                disabled={!canSkip}
                onClick={() => {
                  wakeControls();
                  onPrev();
                }}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" />
                </svg>
              </button>

              <button
                type="button"
                className="vybr-lg-circle vybr-lg-circle--play"
                aria-label={isPlaying ? "Pause" : "Play"}
                onClick={() => {
                  wakeControls();
                  onTogglePlay();
                }}
              >
                {isPlaying ? (
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
                  </svg>
                ) : (
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                )}
              </button>

              <button
                type="button"
                className="vybr-lg-circle"
                aria-label="Next track"
                title="Next track"
                disabled={!canSkip}
                onClick={() => {
                  wakeControls();
                  onNext();
                }}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z" />
                </svg>
              </button>

              <button
                type="button"
                className="vybr-lg-circle"
                aria-label="Next style"
                title="Next style"
                onClick={() => {
                  wakeControls();
                  onNextStyle();
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m9 18 6-6-6-6" />
                </svg>
              </button>
            </div>

            {/* Row 2: Symmetrical Bottom Bar (Lyrics, Border, Settings Pill, Status/Demo, Fullscreen/Zen) */}
            <div className="vybr-album-row">
              <button
                type="button"
                className="vybr-lg-circle vybr-lg-circle--sm"
                aria-label="Return to lyrics"
                title="Return to lyrics"
                onClick={() => {
                  wakeControls();
                  onReturnToLyrics();
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 18V5l12-2v13" />
                  <circle cx="6" cy="18" r="3" />
                  <circle cx="18" cy="16" r="3" />
                </svg>
              </button>

              <button
                type="button"
                className="vybr-lg-circle vybr-lg-circle--sm"
                aria-label="Cycle border mode"
                title={borderTitle}
                onClick={() => {
                  wakeControls();
                  onCycleBorderMode();
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="4" y="4" width="16" height="16" rx="4" opacity={borderMode === "off" ? 0.35 : 0.95} />
                  {borderMode === "dual" && (
                    <circle cx="12" cy="12" r="2.2" fill="currentColor" />
                  )}
                  {borderMode === "comet" && (
                    <path d="M4 12V8a4 4 0 0 1 4-4h4" strokeWidth="2.6" />
                  )}
                </svg>
              </button>

              <button
                type="button"
                className="vybr-lg-pill"
                data-settings-toggle="true"
                onClick={() => {
                  wakeControls();
                  onOpenSettings();
                }}
              >
                Settings
              </button>

              <button
                type="button"
                className="vybr-lg-circle vybr-lg-circle--sm"
                aria-label={isDemoMode ? "Disable Demo Mode" : "Enable Demo Mode"}
                title={
                  isDemoMode
                    ? "Demo Mode ON (click to switch to live)"
                    : connectionStatus === "active"
                      ? "Brave synced (click for Demo Mode)"
                      : "Disconnected (click for Demo Mode)"
                }
                onClick={() => {
                  wakeControls();
                  onToggleDemoMode();
                }}
              >
                <span
                  style={{
                    width: "8px",
                    height: "8px",
                    borderRadius: "50%",
                    background: statusDotColor,
                    boxShadow: `0 0 8px ${statusDotColor}`,
                  }}
                />
              </button>

              <button
                type="button"
                className="vybr-lg-circle vybr-lg-circle--sm"
                aria-label="Toggle fullscreen or zen mode"
                title="Toggle Fullscreen / Zen"
                onClick={handleFullscreenOrZen}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
