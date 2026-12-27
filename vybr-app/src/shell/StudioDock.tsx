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
  viewMode: StudioViewMode;
  isModalOpen: boolean;
  isStylesOpen?: boolean;
  touchWakeSignal?: number;
  onSelectStyle: (styleId: StyleId) => void;
  onOpenStyles: () => void;
  onUpdateSettings: (updater: (prev: VybrSettings) => VybrSettings) => void;
  onCycleAutoStyleMode?: () => void;
  onChangeTrackOffset: (offsetSec: number) => void;
  onChangeViewMode: (mode: StudioViewMode) => void;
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
  viewMode,
  isModalOpen,
  isStylesOpen = false,
  touchWakeSignal = 0,
  onSelectStyle,
  onOpenStyles,
  onUpdateSettings,
  onCycleAutoStyleMode,
  onChangeTrackOffset,
  onChangeViewMode,
}: StudioDockProps) {
  const [isVisible, setIsVisible] = useState(true);
  const [canSplit, setCanSplit] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 900 : true,
  );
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

  useEffect(() => {
    const onResize = () => setCanSplit(window.innerWidth >= 900);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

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
        {/* Left: Strictly Pinned Styles + All */}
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
          <button
            type="button"
            className={`sd-style-pill sd-style-pill--all ${
              isStylesOpen ? "is-open" : ""
            }`}
            title={
              pinnedOptions.length === 0
                ? "Star styles in All to pin them here"
                : "Browse all styles"
            }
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
            <span>All</span>
          </button>
        </div>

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

        {/* Right: View Mode Segmented Pill · Shuffle · Eco · Pin */}
        <div className="sd-group sd-right">
          <div className="sd-seg" role="group" aria-label="View mode">
            <button
              type="button"
              className={`sd-seg-btn ${viewMode === "lyrics" ? "is-active" : ""}`}
              aria-pressed={viewMode === "lyrics"}
              onClick={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                onChangeViewMode("lyrics");
              }}
            >
              Lyrics
            </button>
            <button
              type="button"
              className={`sd-seg-btn ${viewMode === "album-art" ? "is-active" : ""}`}
              aria-pressed={viewMode === "album-art"}
              onClick={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                onChangeViewMode("album-art");
              }}
            >
              Cover
            </button>
            {canSplit && (
              <button
                type="button"
                className={`sd-seg-btn ${viewMode === "split" ? "is-active" : ""}`}
                aria-pressed={viewMode === "split"}
                onClick={(e) => {
                  e.stopPropagation();
                  e.currentTarget.blur();
                  onChangeViewMode("split");
                }}
              >
                Split
              </button>
            )}
          </div>

          <button
            type="button"
            className={`sd-icon-toggle ${settings.autoStyleMode !== "off" ? "is-active" : ""}`}
            title={
              settings.autoStyleMode === "smart"
                ? "Auto Style: Smart — pacing-based (click for Random)"
                : settings.autoStyleMode === "random"
                  ? "Auto Style: Random (click to turn Off)"
                  : "Auto Style: Off (click for Smart)"
            }
            aria-label="Cycle auto style mode"
            aria-pressed={settings.autoStyleMode !== "off"}
            onClick={(e) => {
              e.stopPropagation();
              e.currentTarget.blur();
              if (onCycleAutoStyleMode) {
                onCycleAutoStyleMode();
                return;
              }
              onUpdateSettings((prev) => {
                const nextMode: AutoStyleMode =
                  prev.autoStyleMode === "off"
                    ? "smart"
                    : prev.autoStyleMode === "smart"
                      ? "random"
                      : "off";
                return {
                  ...prev,
                  autoStyleMode: nextMode,
                  randomStyle: nextMode === "random",
                };
              });
            }}
          >
            {settings.autoStyleMode === "smart" ? <SparkleIcon /> : <ShuffleIcon />}
          </button>

          <button
            type="button"
            className={`sd-icon-toggle ${settings.lightweightMode ? "is-active" : ""}`}
            title={
              settings.lightweightMode
                ? "Lightweight / Eco Mode: ON (blur disabled)"
                : "Lightweight / Eco Mode: OFF"
            }
            aria-label="Toggle lightweight eco mode"
            aria-pressed={settings.lightweightMode}
            onClick={(e) => {
              e.stopPropagation();
              e.currentTarget.blur();
              onUpdateSettings((prev) => ({
                ...prev,
                lightweightMode: !prev.lightweightMode,
              }));
            }}
          >
            <LeafIcon />
          </button>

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

function SparkleIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3Z" />
    </svg>
  );
}

function ShuffleIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16 3h5v5" />
      <path d="M4 20 21 3" />
      <path d="M21 16v5h-5" />
      <path d="m15 15 6 6" />
      <path d="M4 4l5 5" />
    </svg>
  );
}

function LeafIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
      <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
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
