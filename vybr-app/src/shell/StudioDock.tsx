import { type CSSProperties, memo, useCallback, useEffect, useRef, useState } from "react";
import { roundOffset, STYLE_OPTIONS } from "../core/settingsStore";
import { FONT_REGISTRY, normalizeFontId } from "../styles/fontRegistry";
import type {
  AccentPalette,
  AmbientBorderMode,
  AutoStyleMode,
  StyleId,
  VybrSettings,
} from "../types/vybr";
import "./StudioDock.css";

export type StudioViewMode = "lyrics" | "album-art" | "split";

export interface StudioDockProps {
  settings: VybrSettings;
  albumPalette: AccentPalette;
  effectivePalette: AccentPalette;
  trackOffsetSec: number;
  isDemoMode: boolean;
  isModalOpen: boolean;
  isStylesOpen?: boolean;
  touchWakeSignal?: number;
  isCapturingPoster?: boolean;
  isStyleLocked?: boolean;
  canLockStyle?: boolean;
  onSelectStyle: (styleId: StyleId) => void;
  onOpenStyles: () => void;
  onUpdateSettings: (updater: (prev: VybrSettings) => VybrSettings) => void;
  onSetAutoStyleMode: (mode: AutoStyleMode) => void;
  onChangeTrackOffset: (offsetSec: number) => void;
  onCapturePoster?: () => void;
  onToggleStyleLock?: () => void;
}

function getShortStyleLabel(label: string): string {
  return label.replace(/^Native Design /, "").replace(/ Visual$/, "");
}

export const StudioDock = memo(function StudioDock({
  settings,
  albumPalette,
  effectivePalette,
  trackOffsetSec,
  isDemoMode,
  isModalOpen,
  isStylesOpen = false,
  touchWakeSignal = 0,
  isCapturingPoster = false,
  isStyleLocked = false,
  canLockStyle = false,
  onSelectStyle,
  onOpenStyles,
  onUpdateSettings,
  onSetAutoStyleMode,
  onChangeTrackOffset,
  onCapturePoster,
  onToggleStyleLock,
}: StudioDockProps) {
  const [isVisible, setIsVisible] = useState(true);
  const [fontToast, setFontToast] = useState<string | null>(null);

  const hideTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const isHoveringRef = useRef(false);
  const isInBottomZoneRef = useRef(false);
  const isModalOpenRef = useRef(isModalOpen);
  const pinnedRef = useRef(settings.dockPinned);
  const lastTouchWakeRef = useRef(touchWakeSignal);
  const lastActiveBorderModeRef = useRef<Exclude<AmbientBorderMode, "off">>(
    settings.borderMode === "off" ? "comet" : settings.borderMode,
  );

  isModalOpenRef.current = isModalOpen;
  pinnedRef.current = settings.dockPinned;

  if (settings.borderMode !== "off") {
    lastActiveBorderModeRef.current = settings.borderMode;
  }

  const isEco = settings.lightweightMode;
  const isBorderOn = settings.borderMode !== "off";

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleHide = useCallback(() => {
    if (
      pinnedRef.current ||
      isModalOpenRef.current ||
      isHoveringRef.current ||
      isInBottomZoneRef.current
    ) {
      return;
    }
    clearHideTimer();
    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null;
      if (
        !pinnedRef.current &&
        !isModalOpenRef.current &&
        !isHoveringRef.current &&
        !isInBottomZoneRef.current
      ) {
        setIsVisible(false);
      }
    }, 3500);
  }, [clearHideTimer]);

  // Keep visible when pinned or modal is open
  useEffect(() => {
    if (settings.dockPinned || isModalOpen) {
      clearHideTimer();
      setIsVisible(true);
    } else {
      scheduleHide();
    }
  }, [settings.dockPinned, isModalOpen, clearHideTimer, scheduleHide]);

  // Bottom 72px mouse proximity wake + 3.5s idle auto-hide.
  // Strictly filters to pointerType === "mouse" so touch taps on phones/iPads
  // never synthesize a stuck hover/bottom-zone lock that prevents auto-hiding.
  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const distFromBottom = window.innerHeight - event.clientY;
      if (distFromBottom <= 72) {
        isInBottomZoneRef.current = true;
        clearHideTimer();
        setIsVisible(true);
      } else {
        if (isInBottomZoneRef.current) {
          isInBottomZoneRef.current = false;
        }
        scheduleHide();
      }
    };

    const handleLeave = () => {
      isInBottomZoneRef.current = false;
      isHoveringRef.current = false;
      scheduleHide();
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    document.addEventListener("mouseleave", handleLeave);
    scheduleHide();

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("mouseleave", handleLeave);
      clearHideTimer();
    };
  }, [clearHideTimer, scheduleHide]);

  // Tap-to-wake support on touch devices: always re-arms the 3.5s auto-hide timer.
  useEffect(() => {
    if (touchWakeSignal === lastTouchWakeRef.current) return;
    lastTouchWakeRef.current = touchWakeSignal;
    isHoveringRef.current = false;
    isInBottomZoneRef.current = false;
    setIsVisible(true);
    scheduleHide();
  }, [touchWakeSignal, scheduleHide]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Read strictly from persisted pinnedStyles (same array toggled by StyleSelector's star)
  const pinnedOptions = STYLE_OPTIONS.filter((s) =>
    settings.pinnedStyles.includes(s.id),
  );

  const toggleWindowBorder = () => {
    onUpdateSettings((prev) => {
      if (prev.borderMode !== "off") {
        lastActiveBorderModeRef.current = prev.borderMode;
        return { ...prev, borderMode: "off" };
      }
      return { ...prev, borderMode: lastActiveBorderModeRef.current || "comet" };
    });
  };

  const cycleFont = () => {
    const curId = normalizeFontId(settings.fontFamily);
    const idx = FONT_REGISTRY.findIndex((f) => f.id === curId);
    const next = FONT_REGISTRY[(idx + 1) % FONT_REGISTRY.length];
    onUpdateSettings((prev) => ({ ...prev, fontFamily: next.id }));
    setFontToast(next.label);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setFontToast(null);
    }, 1400);
  };

  const adjustScale = (delta: number) => {
    onUpdateSettings((prev) => {
      const next = Math.max(
        0.7,
        Math.min(1.5, Math.round((prev.textScale + delta) * 20) / 20),
      );
      return { ...prev, textScale: next };
    });
  };

  const dockStyle = {
    "--sd-accent": effectivePalette.primary,
    "--sd-album-1": albumPalette.primary,
    "--sd-album-2": albumPalette.secondary,
  } as CSSProperties;

  const offsetText =
    Math.abs(trackOffsetSec) < 0.05
      ? "0.0s"
      : `${trackOffsetSec > 0 ? "+" : ""}${trackOffsetSec.toFixed(1)}s`;

  const shown = isVisible || settings.dockPinned || isModalOpen;

  const activeStyleLabel =
    STYLE_OPTIONS.find((s) => s.id === settings.activeStyle)?.label ??
    settings.activeStyle;

  return (
    <>
      {/* Whisper-thin iOS home indicator hairline (visible while dock is auto-hidden) */}
      <button
        type="button"
        data-hud="true"
        aria-label="Show studio dock"
        className={`sd-indicator ${shown ? "is-hidden" : "is-visible"}`}
        onPointerEnter={(e) => {
          if (e.pointerType !== "mouse") return;
          clearHideTimer();
          setIsVisible(true);
        }}
        onClick={(e) => {
          e.currentTarget.blur();
          isHoveringRef.current = false;
          isInBottomZoneRef.current = false;
          setIsVisible(true);
          scheduleHide();
        }}
      />

      {/* Centered Floating Liquid Glass Studio Dock */}
      <nav
        data-hud="true"
        aria-label="Studio Dock"
        className={`sd-dock ${shown ? "is-visible" : "is-hidden"} ${
          isEco ? "is-eco" : ""
        }`}
        style={dockStyle}
        onPointerEnter={(e) => {
          if (e.pointerType !== "mouse") return;
          isHoveringRef.current = true;
          clearHideTimer();
          setIsVisible(true);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType !== "mouse") return;
          isHoveringRef.current = false;
          scheduleHide();
        }}
        onPointerDown={(e) => {
          if (e.pointerType !== "mouse") {
            isHoveringRef.current = false;
            isInBottomZoneRef.current = false;
            clearHideTimer();
            setIsVisible(true);
            scheduleHide();
          }
        }}
      >
        {/* Far Left (Fixed): Always-visible Styles button */}
        <button
          type="button"
          className={`sd-style-pill sd-style-pill--all ${
            isStylesOpen ? "is-open" : ""
          }`}
          title="Browse all lyric styles"
          aria-label="Browse all lyric styles"
          aria-expanded={isStylesOpen}
          onClick={(e) => {
            e.stopPropagation();
            e.currentTarget.blur();
            onOpenStyles();
          }}
        >
          <span className="sd-spark" aria-hidden="true">
            ✦
          </span>
          <span>Styles</span>
        </button>

        {pinnedOptions.length > 0 && (
          <>
            <span className="sd-sep" aria-hidden="true" />

            {/* Scrollable Pinned Styles */}
            <div className="sd-group sd-pinned">
              {pinnedOptions.map((opt) => {
                const active = settings.activeStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className={`sd-style-pill ${active ? "is-active" : ""}`}
                    title={opt.label}
                    aria-pressed={active}
                    onClick={(e) => {
                      e.stopPropagation();
                      e.currentTarget.blur();
                      onSelectStyle(opt.id);
                    }}
                  >
                    {getShortStyleLabel(opt.label)}
                  </button>
                );
              })}
            </div>
          </>
        )}

        <span className="sd-sep" aria-hidden="true" />

        {/* Center: Border Toggle · Font · Size · Sync Nudge */}
        <div className="sd-group sd-controls">
          <button
            type="button"
            className={`sd-swatch-btn ${isBorderOn ? "is-on" : "is-off"}`}
            title={
              isBorderOn
                ? "Window Border: On (click to hide)"
                : "Window Border: Off (click to show)"
            }
            aria-label={isBorderOn ? "Hide window border" : "Show window border"}
            aria-pressed={isBorderOn}
            onClick={(e) => {
              e.stopPropagation();
              e.currentTarget.blur();
              toggleWindowBorder();
            }}
          >
            <span className="sd-swatch-pair" aria-hidden="true">
              <span className="sd-swatch-dot sd-swatch-dot--1" />
              <span className="sd-swatch-dot sd-swatch-dot--2" />
              {!isBorderOn && <span className="sd-swatch-slash" />}
            </span>
          </button>

          <div className="sd-font-wrap">
            {fontToast && (
              <div className="sd-font-toast" role="status">
                {fontToast}
              </div>
            )}
            <button
              type="button"
              className="sd-ghost-btn sd-font-btn"
              title="Cycle font family"
              aria-label="Cycle font family"
              onClick={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                cycleFont();
              }}
            >
              Aa
            </button>
          </div>

          <div className="sd-stepper" title="Adjust lyric text size">
            <button
              type="button"
              className="sd-step-btn"
              aria-label="Decrease text size"
              onClick={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                adjustScale(-0.05);
              }}
            >
              −
            </button>
            <span className="sd-step-val">{settings.textScale.toFixed(1)}×</span>
            <button
              type="button"
              className="sd-step-btn"
              aria-label="Increase text size"
              onClick={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                adjustScale(0.05);
              }}
            >
              +
            </button>
          </div>

          <div className="sd-stepper sd-sync-stepper" title="Per-track sync offset">
            <button
              type="button"
              className="sd-step-btn"
              disabled={isDemoMode}
              aria-label="Delay lyrics 0.1s"
              onClick={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                onChangeTrackOffset(roundOffset(trackOffsetSec - 0.1, -25, 25));
              }}
            >
              -0.1s
            </button>
            <button
              type="button"
              className="sd-step-val sd-step-val--btn"
              disabled={isDemoMode || Math.abs(trackOffsetSec) < 0.05}
              title="Reset offset to 0.0s"
              onClick={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                onChangeTrackOffset(0);
              }}
            >
              {offsetText}
            </button>
            <button
              type="button"
              className="sd-step-btn"
              disabled={isDemoMode}
              aria-label="Advance lyrics 0.1s"
              onClick={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                onChangeTrackOffset(roundOffset(trackOffsetSec + 0.1, -25, 25));
              }}
            >
              +0.1s
            </button>
          </div>
        </div>

        <span className="sd-sep" aria-hidden="true" />

        {/* Right: Auto Style Segmented Pill (Random / Smart / Manual) · Pin */}
        <div className="sd-group sd-right">
          <div className="sd-seg" role="group" aria-label="Auto style selector">
            <button
              type="button"
              className={`sd-seg-btn ${settings.autoStyleMode === "random" ? "is-active" : ""}`}
              title="Pick a random lyric style each song"
              aria-pressed={settings.autoStyleMode === "random"}
              onClick={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                onSetAutoStyleMode("random");
              }}
            >
              Random
            </button>
            <button
              type="button"
              className={`sd-seg-btn ${settings.autoStyleMode === "smart" ? "is-active" : ""}`}
              title="Match lyric style to each song's vocal pacing"
              aria-pressed={settings.autoStyleMode === "smart"}
              onClick={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                onSetAutoStyleMode("smart");
              }}
            >
              Smart
            </button>
            <button
              type="button"
              className={`sd-seg-btn ${settings.autoStyleMode === "off" ? "is-active" : ""}`}
              title="Keep your manually selected style (no auto-switching)"
              aria-pressed={settings.autoStyleMode === "off"}
              onClick={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                onSetAutoStyleMode("off");
              }}
            >
              Manual
            </button>
          </div>

          {onToggleStyleLock && (
            <button
              type="button"
              className={`sd-icon-toggle sd-lock-toggle ${isStyleLocked ? "is-active is-locked" : ""}`}
              disabled={!canLockStyle}
              title={
                !canLockStyle
                  ? "Play a song to lock its style"
                  : isStyleLocked
                    ? `Locked to ${activeStyleLabel} for this song — click to unlock (L)`
                    : `Lock ${activeStyleLabel} for this song (L)`
              }
              aria-label={
                isStyleLocked
                  ? `Unlock ${activeStyleLabel} for this song`
                  : `Lock ${activeStyleLabel} for this song`
              }
              aria-pressed={isStyleLocked}
              onClick={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                onToggleStyleLock();
              }}
            >
              {isStyleLocked ? <LockClosedIcon /> : <LockOpenIcon />}
            </button>
          )}

          {onCapturePoster && (
            <button
              type="button"
              className="sd-icon-toggle"
              disabled={isCapturingPoster}
              title="Save Lyric Poster (Ctrl+Shift+S)"
              aria-label="Save Lyric Poster"
              onClick={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                onCapturePoster();
              }}
            >
              <CameraIcon />
            </button>
          )}

          <button
            type="button"
            className={`sd-icon-toggle ${settings.dockPinned ? "is-active" : ""}`}
            title={settings.dockPinned ? "Unpin dock (auto-hide)" : "Pin dock open"}
            aria-label={settings.dockPinned ? "Unpin dock" : "Pin dock"}
            aria-pressed={settings.dockPinned}
            onClick={(e) => {
              e.stopPropagation();
              e.currentTarget.blur();
              onUpdateSettings((prev) => ({
                ...prev,
                dockPinned: !prev.dockPinned,
              }));
            }}
          >
            <PinIcon />
          </button>
        </div>
      </nav>
    </>
  );
});

function LockClosedIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

function LockOpenIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 7.8-1.2" />
    </svg>
  );
}

function CameraIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
      <circle cx="12" cy="13" r="3" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 17v5" />
      <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
    </svg>
  );
}
