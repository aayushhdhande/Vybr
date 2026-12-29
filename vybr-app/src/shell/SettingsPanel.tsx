import {
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type { LyricsMatchInfo } from "../core/lyricsEngine";
import {
  ARTWORK_STYLE_OPTIONS,
  FONT_OPTIONS,
  roundOffset,
  STYLE_OPTIONS,
} from "../core/settingsStore";
import { getResolvedFontEntry, normalizeFontId } from "../styles/fontRegistry";
import {
  DEFAULT_SETTINGS,
  type AccentPalette,
  type AmbientBorderMode,
  type BorderReactivity,
  type ConnectionStatus,
  type VybrSettings,
} from "../types/vybr";
import "./SettingsPanel.css";

export interface SettingsPanelProps {
  settings: VybrSettings;
  trackOffsetSec: number;
  hasActiveLiveTrack: boolean;
  candidateInfo: { count: number; currentIndex: number };
  providerLabel: string;
  durationMismatchSec: number;
  matchInfo: LyricsMatchInfo | null;
  albumPalette: AccentPalette;
  effectivePalette: AccentPalette;
  connectionStatus: ConnectionStatus;
  isFullscreen: boolean;
  viewMode: "lyrics" | "album-art";
  onToggleViewMode: () => void;
  onUpdateSettings: (updater: (prev: VybrSettings) => VybrSettings) => void;
  onChangeTrackOffset: (offsetSec: number) => void;
  onCycleAltSync: () => void;
  onRetryLyrics: () => void;
  onToggleFullscreen: () => void;
  onToggleAlwaysOnTop: (next: boolean) => void;
  onClose: () => void;
  lanRunning?: boolean;
  lanUrl?: string;
  onStartLanHost?: () => void;
  onStopLanHost?: () => void;
  savedStyleLockCount?: number;
  onClearStyleLocks?: () => void;
}

const NEON_PRESETS: ReadonlyArray<{
  label: string;
  primary: string;
  secondary: string;
}> = [
  { label: "Crimson", primary: "#FF2A3C", secondary: "#FF7A85" },
  { label: "Cyan", primary: "#00E5FF", secondary: "#5E8BFF" },
  { label: "Violet", primary: "#A855F7", secondary: "#EC4899" },
  { label: "Amber", primary: "#FF9F43", secondary: "#FFD166" },
  { label: "Pure White", primary: "#FFFFFF", secondary: "#A1A1AA" },
];

const BORDER_MODE_OPTIONS: ReadonlyArray<{ id: AmbientBorderMode; label: string }> = [
  { id: "comet", label: "Comet" },
  { id: "dual", label: "Dual" },
  { id: "off", label: "Off" },
];

const REACTIVITY_OPTIONS: ReadonlyArray<{ id: BorderReactivity; label: string }> = [
  { id: "cadence", label: "Cadence" },
  { id: "calm", label: "Calm" },
];

function hexToRgb(hex: string): [number, number, number] {
  const cleaned = hex.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return [
      parseInt(cleaned[0] + cleaned[0], 16),
      parseInt(cleaned[1] + cleaned[1], 16),
      parseInt(cleaned[2] + cleaned[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return [
      parseInt(cleaned.slice(0, 2), 16),
      parseInt(cleaned.slice(2, 4), 16),
      parseInt(cleaned.slice(4, 6), 16),
    ];
  }
  return [255, 42, 60];
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
    else if (max === gn) h = ((bn - rn) / d + 2) / 6;
    else h = ((rn - gn) / d + 4) / 6;
  }
  const s = max === 0 ? 0 : d / max;
  return [h * 360, s, max];
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const hNorm = (((h % 360) + 360) % 360) / 60;
  const c = v * s;
  const x = c * (1 - Math.abs((hNorm % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hNorm < 1) [r, g, b] = [c, x, 0];
  else if (hNorm < 2) [r, g, b] = [x, c, 0];
  else if (hNorm < 3) [r, g, b] = [0, c, x];
  else if (hNorm < 4) [r, g, b] = [0, x, c];
  else if (hNorm < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [
    Math.round((r + m) * 255),
    Math.round((g + m) * 255),
    Math.round((b + m) * 255),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const to2 = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${to2(r)}${to2(g)}${to2(b)}`.toUpperCase();
}

function MacCapsuleSlider({
  label,
  valueText,
  min,
  max,
  step,
  value,
  onChange,
  extraRight,
}: {
  label: string;
  valueText: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (next: number) => void;
  extraRight?: ReactNode;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const clamped = Math.max(min, Math.min(max, value));
  const pct = max > min ? (clamped - min) / (max - min) : 0;

  const commitFromClientX = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const rawPct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const rawVal = min + rawPct * (max - min);
      const snapped = Math.round(rawVal / step) * step;
      const rounded = Number(Math.max(min, Math.min(max, snapped)).toFixed(4));
      onChange(rounded);
    },
    [min, max, step, onChange],
  );

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    commitFromClientX(e.clientX);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    commitFromClientX(e.clientX);
  };

  const handlePointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault();
      onChange(Number(Math.min(max, clamped + step).toFixed(4)));
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault();
      onChange(Number(Math.max(min, clamped - step).toFixed(4)));
    }
  };

  const isCoarse =
    typeof window !== "undefined" &&
    window.matchMedia?.("(pointer: coarse)").matches;
  const knobBase = isCoarse ? 24 : 18;

  return (
    <div className="mac-slider-wrap">
      <div className="mac-slider-head">
        <span className="lg-label">{label}</span>
        <div className="mac-slider-head-right">
          {extraRight}
          <span className="lg-readout">{valueText}</span>
        </div>
      </div>
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={clamped}
        className="mac-slider-track"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onKeyDown={handleKeyDown}
      >
        <div
          className="mac-slider-fill"
          style={{ width: `calc(${knobBase}px + (100% - ${knobBase}px) * ${pct})` }}
        >
          <span className="mac-slider-knob" />
        </div>
      </div>
    </div>
  );
}

function MacToggleSwitch({
  checked,
  accent,
  label,
  onChange,
}: {
  checked: boolean;
  accent: string;
  label: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`mac-switch ${checked ? "is-on" : ""}`}
      style={
        checked
          ? { background: accent, boxShadow: `0 0 12px ${accent}66` }
          : undefined
      }
      onClick={() => onChange(!checked)}
    >
      <span className="mac-switch-thumb" />
    </button>
  );
}

function MacGlassDropdown<T extends string>({
  label,
  options,
  value,
  onChange,
  scrollContainerRef,
  menuMinWidth,
}: {
  label: string;
  options: ReadonlyArray<{
    id: T;
    label: string;
    subtitle?: string;
    fontFamily?: string;
    sample?: string;
  }>;
  value: T;
  onChange: (next: T) => void;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  menuMinWidth?: number;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 140,
  });

  const activeOpt = options.find((o) => o.id === value);
  const activeLabel = activeOpt?.label ?? value;

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const hasSub = options.some((o) => Boolean(o.subtitle));
    const menuEstH = Math.min(360, options.length * (hasSub ? 42 : 34) + 12);
    const flipUp = spaceBelow < Math.min(220, menuEstH) && rect.top > menuEstH;
    const width = Math.max(menuMinWidth ?? 136, rect.width);
    const left = Math.max(12, Math.min(window.innerWidth - width - 12, rect.right - width));
    const top = flipUp ? Math.max(12, rect.top - menuEstH - 6) : rect.bottom + 6;
    setMenuPos({ top, left, width });
  }, [open, options, menuMinWidth]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    const handleScroll = () => setOpen(false);

    const scroller = scrollContainerRef.current;
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKey);
    scroller?.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKey);
      scroller?.removeEventListener("scroll", handleScroll);
    };
  }, [open, scrollContainerRef]);

  return (
    <>
      <div className="lg-row">
        <span className="lg-label">{label}</span>
        <button
          ref={triggerRef}
          type="button"
          className="mac-dd-trigger"
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <span
            style={{
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {activeLabel}
          </span>
          <svg
            width="11"
            height="11"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ opacity: 0.7, flexShrink: 0 }}
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </div>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            data-hud="true"
            role="listbox"
            className="mac-dd-menu"
            style={{
              top: `${menuPos.top}px`,
              left: `${menuPos.left}px`,
              width: `${menuPos.width}px`,
            }}
          >
            {options.map((opt) => {
              const active = opt.id === value;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={`mac-dd-item ${active ? "is-active" : ""}`}
                  onClick={() => {
                    onChange(opt.id);
                    setOpen(false);
                  }}
                >
                  <span className="mac-dd-main">
                    {opt.sample && (
                      <span
                        className="mac-dd-sample"
                        style={opt.fontFamily ? { fontFamily: opt.fontFamily } : undefined}
                      >
                        {opt.sample}
                      </span>
                    )}
                    <span className="mac-dd-text">
                      <span
                        className="mac-dd-title"
                        style={opt.fontFamily ? { fontFamily: opt.fontFamily } : undefined}
                      >
                        {opt.label}
                      </span>
                      {opt.subtitle && (
                        <span className="mac-dd-sub">{opt.subtitle}</span>
                      )}
                    </span>
                  </span>
                  {active && <span style={{ opacity: 0.9 }}>✓</span>}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}

function HsvColorWheel({
  hex,
  onChange,
}: {
  hex: string;
  onChange: (nextHex: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wheelBoxRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const lastHueRef = useRef(0);

  const [r, g, b] = hexToRgb(hex);
  const [parsedH, parsedS, parsedV] = rgbToHsv(r, g, b);
  if (parsedS > 0.01) {
    lastHueRef.current = parsedH;
  }
  const activeHue = parsedS > 0.01 ? parsedH : lastHueRef.current;
  const clampedV = Math.max(0.28, Math.min(1, parsedV));

  // Render pixel buffer ONLY on mount and when Brightness V changes (never during drag)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const cssSize = 124;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxSize = Math.round(cssSize * dpr);
    if (canvas.width !== pxSize || canvas.height !== pxSize) {
      canvas.width = pxSize;
      canvas.height = pxSize;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const img = ctx.createImageData(pxSize, pxSize);
    const data = img.data;
    const half = pxSize * 0.5;
    const radius = half - 1;

    for (let y = 0; y < pxSize; y += 1) {
      const dy = y - half + 0.5;
      for (let x = 0; x < pxSize; x += 1) {
        const dx = x - half + 0.5;
        const dist = Math.hypot(dx, dy);
        const idx = (y * pxSize + x) * 4;
        if (dist > radius + 1) {
          data[idx + 3] = 0;
          continue;
        }
        const sat = Math.min(1, dist / radius);
        const hue = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
        const [cr, cg, cb] = hsvToRgb(hue, sat, clampedV);
        const edgeAlpha = dist > radius ? Math.max(0, 1 - (dist - radius)) : 1;
        data[idx] = cr;
        data[idx + 1] = cg;
        data[idx + 2] = cb;
        data[idx + 3] = Math.round(edgeAlpha * 255);
      }
    }

    ctx.putImageData(img, 0, 0);
  }, [clampedV]);

  const pickAtPointer = useCallback(
    (clientX: number, clientY: number) => {
      const box = wheelBoxRef.current;
      if (!box) return;
      const rect = box.getBoundingClientRect();
      const radius = Math.min(rect.width, rect.height) * 0.5;
      const dx = clientX - (rect.left + rect.width * 0.5);
      const dy = clientY - (rect.top + rect.height * 0.5);
      const dist = Math.hypot(dx, dy);
      const sat = Math.min(1, dist / Math.max(1, radius));
      const hue =
        sat > 0.01
          ? ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360
          : lastHueRef.current;
      if (sat > 0.01) lastHueRef.current = hue;
      const [nr, ng, nb] = hsvToRgb(hue, sat, clampedV);
      onChange(rgbToHex(nr, ng, nb));
    },
    [clampedV, onChange],
  );

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    pickAtPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    pickAtPointer(e.clientX, e.clientY);
  };

  const handlePointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const rad = (activeHue * Math.PI) / 180;
  const thumbX = 50 + Math.cos(rad) * parsedS * 48;
  const thumbY = 50 + Math.sin(rad) * parsedS * 48;

  return (
    <div
      ref={wheelBoxRef}
      className="lg-wheel-box"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
    >
      <canvas
        ref={canvasRef}
        style={{
          width: "124px",
          height: "124px",
          borderRadius: "50%",
          display: "block",
          pointerEvents: "none",
        }}
      />
      <div
        className="lg-wheel-thumb"
        style={{
          left: `${thumbX}%`,
          top: `${thumbY}%`,
          background: hex,
        }}
      />
    </div>
  );
}

export function SettingsPanel({
  settings,
  trackOffsetSec,
  hasActiveLiveTrack,
  candidateInfo,
  providerLabel,
  durationMismatchSec,
  matchInfo,
  albumPalette,
  effectivePalette,
  connectionStatus,
  isFullscreen,
  viewMode,
  onToggleViewMode,
  onUpdateSettings,
  onChangeTrackOffset,
  onCycleAltSync,
  onRetryLyrics,
  onToggleFullscreen,
  onToggleAlwaysOnTop,
  onClose,
  lanRunning = false,
  lanUrl = "",
  onStartLanHost,
  onStopLanHost,
  savedStyleLockCount = 0,
  onClearStyleLocks,
}: SettingsPanelProps) {
  const panelRef = useRef<HTMLElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [selectedColorSlot, setSelectedColorSlot] = useState<"primary" | "secondary">(
    "primary",
  );

  // Outside-click close ignoring [data-settings-toggle="true"] and portaled dropdown menus.
  useEffect(() => {
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (target.closest('[data-settings-toggle="true"]')) return;
      if (target.closest(".mac-dd-menu")) return;
      onClose();
    };

    document.addEventListener("mousedown", handleMouseDown);
    return () => document.removeEventListener("mousedown", handleMouseDown);
  }, [onClose]);

  const accent = effectivePalette.primary;
  const isAlbumMode = settings.colorMode === "album";
  const shownPrimary = isAlbumMode ? albumPalette.primary : settings.customPrimary;
  const shownSecondary = isAlbumMode
    ? albumPalette.secondary
    : settings.customSecondary;
  const activeHex = selectedColorSlot === "primary" ? shownPrimary : shownSecondary;

  const [ar, ag, ab] = hexToRgb(activeHex);
  const [aH, aS, aV] = rgbToHsv(ar, ag, ab);
  const clampedBrightness = Math.max(0.28, Math.min(1, aV));

  // Seamless Album -> Custom switch seeding the untouched well from live album palette
  const commitCustomColor = useCallback(
    (slot: "primary" | "secondary", nextHex: string) => {
      onUpdateSettings((prev) => {
        if (prev.colorMode === "album") {
          return {
            ...prev,
            colorMode: "custom",
            customPrimary:
              slot === "primary" ? nextHex : albumPalette.primary,
            customSecondary:
              slot === "secondary" ? nextHex : albumPalette.secondary,
          };
        }
        return slot === "primary"
          ? { ...prev, customPrimary: nextHex }
          : { ...prev, customSecondary: nextHex };
      });
    },
    [onUpdateSettings, albumPalette.primary, albumPalette.secondary],
  );

  const selectWell = (slot: "primary" | "secondary") => {
    setSelectedColorSlot(slot);
    if (isAlbumMode) {
      onUpdateSettings((prev) => ({
        ...prev,
        colorMode: "custom",
        customPrimary: albumPalette.primary,
        customSecondary: albumPalette.secondary,
      }));
    }
  };

  const statusMeta =
    connectionStatus === "active"
      ? { color: "#22c55e", text: "Brave synced" }
      : connectionStatus === "connected_idle"
        ? { color: "#f59e0b", text: "Brave idle" }
        : { color: "#6b7280", text: "Disconnected" };

  const activeFontMeta = getResolvedFontEntry(
    settings.activeStyle,
    settings.fontFamily,
  );
  const currentFontId = normalizeFontId(settings.fontFamily);
  const fontOptionsMapped = FONT_OPTIONS.map((opt) => ({
    id: opt.value,
    label: opt.id === "auto" ? "Auto (Per-Style)" : opt.label,
    subtitle:
      opt.id === "auto"
        ? `Currently ${activeFontMeta.shortName}`
        : opt.shortName,
    fontFamily: opt.id === "auto" ? activeFontMeta.stack : opt.stack,
    sample: "Aa",
  }));

  return (
    <aside
      ref={panelRef}
      data-hud="true"
      className="lg-settings"
      aria-label="Settings"
      style={{ "--vybr-accent": accent } as CSSProperties}
    >
      {/* Header Row */}
      <div className="lg-settings-header">
        <div className="lg-settings-brand">
          <span className="lg-settings-wordmark">Vybr</span>
          <span
            className="lg-status-dot"
            title={statusMeta.text}
            style={{
              background: statusMeta.color,
              boxShadow: `0 0 8px ${statusMeta.color}`,
            }}
          />
        </div>
        <button
          type="button"
          className="lg-close-btn"
          onClick={onClose}
          aria-label="Close settings"
        >
          ×
        </button>
      </div>

      {/* Scrollable Body */}
      <div ref={bodyRef} className="vybr-scroll lg-settings-body">
        {/* Section 0: LAN Remote Host */}
        {onStartLanHost && onStopLanHost && (
          <section className="lg-section">
            <div className="lg-row" style={{ gap: "10px" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "2px", minWidth: 0 }}>
                <span className="lg-label">LAN Remote Host</span>
                {lanRunning && lanUrl && (
                  <span
                    className="lg-readout"
                    style={{
                      fontSize: "10px",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {lanUrl}
                  </span>
                )}
              </div>
              <button
                type="button"
                className={`lg-pill-btn ${lanRunning ? "is-active" : ""}`}
                style={
                  lanRunning
                    ? {
                        borderColor: "rgba(239, 68, 68, 0.45)",
                        color: "#fca5a5",
                      }
                    : undefined
                }
                onClick={lanRunning ? onStopLanHost : onStartLanHost}
              >
                {lanRunning ? "Stop LAN Host" : "Start LAN Host"}
              </button>
            </div>
          </section>
        )}

        {/* Section 1: Border Lighting */}
        <section className="lg-section">
          <h2 className="lg-section-title">Border Lighting</h2>
          <MacGlassDropdown
            label="Animation"
            options={BORDER_MODE_OPTIONS}
            value={settings.borderMode}
            scrollContainerRef={bodyRef}
            onChange={(borderMode) =>
              onUpdateSettings((prev) => ({ ...prev, borderMode }))
            }
          />
          <div className="lg-row">
            <span className="lg-label">Motion</span>
            <div className="lg-seg">
              {REACTIVITY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`lg-seg-btn ${
                    settings.borderReactivity === opt.id ? "is-active" : ""
                  }`}
                  onClick={() =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      borderReactivity: opt.id,
                    }))
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <MacCapsuleSlider
            label="Glow"
            valueText={`${settings.borderGlow.toFixed(2)}x`}
            min={0.2}
            max={1.8}
            step={0.05}
            value={settings.borderGlow}
            onChange={(borderGlow) =>
              onUpdateSettings((prev) => ({ ...prev, borderGlow }))
            }
          />
          <MacCapsuleSlider
            label="Thickness"
            valueText={`${settings.borderThickness.toFixed(2)}x`}
            min={0.5}
            max={2.0}
            step={0.05}
            value={settings.borderThickness}
            onChange={(borderThickness) =>
              onUpdateSettings((prev) => ({ ...prev, borderThickness }))
            }
          />
          <MacCapsuleSlider
            label="Beat Reaction"
            valueText={`${settings.borderBeatStrength.toFixed(2)}x`}
            min={0.0}
            max={2.0}
            step={0.05}
            value={settings.borderBeatStrength}
            onChange={(borderBeatStrength) =>
              onUpdateSettings((prev) => ({ ...prev, borderBeatStrength }))
            }
          />
        </section>

        {/* Section 2: Colors (Exact Lumn Side-by-Side Layout) */}
        <section className="lg-section">
          <h2 className="lg-section-title">Colors</h2>
          <div className="lg-row">
            <span className="lg-label">Match Album Art</span>
            <MacToggleSwitch
              label="Match Album Art"
              checked={isAlbumMode}
              accent={accent}
              onChange={(checked) =>
                onUpdateSettings((prev) =>
                  checked
                    ? { ...prev, colorMode: "album" }
                    : {
                        ...prev,
                        colorMode: "custom",
                        customPrimary: albumPalette.primary,
                        customSecondary: albumPalette.secondary,
                      },
                )
              }
            />
          </div>

          <div className={`lg-color-layout ${isAlbumMode ? "is-auto" : ""}`}>
            <div className="lg-wells-col">
              <button
                type="button"
                className={`lg-well-btn ${
                  selectedColorSlot === "primary" ? "is-selected" : ""
                }`}
                onClick={() => selectWell("primary")}
              >
                <span
                  className="lg-well-circle"
                  style={{ background: shownPrimary }}
                />
                <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                  <span style={{ fontSize: "11px", color: "rgba(255,255,255,0.85)" }}>
                    Primary
                  </span>
                  <span className="lg-readout">{shownPrimary.toUpperCase()}</span>
                </div>
              </button>

              <button
                type="button"
                className={`lg-well-btn ${
                  selectedColorSlot === "secondary" ? "is-selected" : ""
                }`}
                onClick={() => selectWell("secondary")}
              >
                <span
                  className="lg-well-circle"
                  style={{ background: shownSecondary }}
                />
                <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                  <span style={{ fontSize: "11px", color: "rgba(255,255,255,0.85)" }}>
                    Secondary
                  </span>
                  <span className="lg-readout">{shownSecondary.toUpperCase()}</span>
                </div>
              </button>
            </div>

            <HsvColorWheel
              hex={activeHex}
              onChange={(nextHex) => commitCustomColor(selectedColorSlot, nextHex)}
            />
          </div>

          <MacCapsuleSlider
            label="Brightness"
            valueText={`${Math.round(clampedBrightness * 100)}%`}
            min={0.28}
            max={1.0}
            step={0.01}
            value={clampedBrightness}
            onChange={(nextV) => {
              const [nr, ng, nb] = hsvToRgb(aH, aS, nextV);
              commitCustomColor(selectedColorSlot, rgbToHex(nr, ng, nb));
            }}
          />

          <div className="lg-swatches">
            <span className="lg-readout" style={{ marginRight: "2px" }}>
              Presets
            </span>
            {NEON_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                title={preset.label}
                className="lg-swatch-dot"
                style={{
                  background: `linear-gradient(135deg, ${preset.primary} 50%, ${preset.secondary} 50%)`,
                }}
                onClick={() =>
                  onUpdateSettings((prev) => ({
                    ...prev,
                    colorMode: "custom",
                    customPrimary: preset.primary,
                    customSecondary: preset.secondary,
                  }))
                }
              />
            ))}
          </div>
        </section>

        {/* Section 3: Lyrics & Style */}
        <section className="lg-section">
          <h2 className="lg-section-title">Lyrics & Style</h2>
          <div className="lg-style-grid">
            {STYLE_OPTIONS.map((style) => {
              const active = settings.activeStyle === style.id;
              return (
                <button
                  key={style.id}
                  type="button"
                  className={`lg-style-btn ${active ? "is-active" : ""}`}
                  style={active ? { borderColor: accent } : undefined}
                  onClick={() =>
                    onUpdateSettings((prev) => ({ ...prev, activeStyle: style.id }))
                  }
                >
                  {style.label}
                </button>
              );
            })}
          </div>

          <div className="lg-row" style={{ marginTop: "4px" }}>
            <span className="lg-label">Album Artwork</span>
            <div className="lg-seg">
              {ARTWORK_STYLE_OPTIONS.map((art) => (
                <button
                  key={art.id}
                  type="button"
                  className={`lg-seg-btn ${
                    settings.artworkStyle === art.id ? "is-active" : ""
                  }`}
                  onClick={() =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      artworkStyle: art.id,
                    }))
                  }
                >
                  {art.label}
                </button>
              ))}
            </div>
          </div>

          {settings.artworkStyle === "microdots" && (
            <div className="lg-seg lg-seg--full">
              <button
                type="button"
                className={`lg-seg-btn ${
                  settings.microdotsMode === "bloom" ? "is-active" : ""
                }`}
                onClick={() =>
                  onUpdateSettings((prev) => ({
                    ...prev,
                    microdotsMode: "bloom",
                  }))
                }
              >
                Bloom
              </button>
              <button
                type="button"
                className={`lg-seg-btn ${
                  settings.microdotsMode === "nodes" ? "is-active" : ""
                }`}
                onClick={() =>
                  onUpdateSettings((prev) => ({
                    ...prev,
                    microdotsMode: "nodes",
                  }))
                }
              >
                Nodes
              </button>
            </div>
          )}

          <MacGlassDropdown
            label="Font"
            options={fontOptionsMapped}
            value={currentFontId}
            menuMinWidth={224}
            scrollContainerRef={bodyRef}
            onChange={(fontFamily) =>
              onUpdateSettings((prev) => ({ ...prev, fontFamily }))
            }
          />

          <MacCapsuleSlider
            label="Text Size"
            valueText={`${settings.textScale.toFixed(2)}x`}
            min={0.7}
            max={1.5}
            step={0.05}
            value={settings.textScale}
            onChange={(textScale) =>
              onUpdateSettings((prev) => ({ ...prev, textScale }))
            }
            extraRight={
              <button
                type="button"
                className="lg-pill-btn"
                style={{ padding: "2px 8px", fontSize: "10px" }}
                onClick={() =>
                  onUpdateSettings((prev) => ({ ...prev, textScale: 1.0 }))
                }
              >
                Reset
              </button>
            }
          />
        </section>

        {/* Section 4: Playback & Sync (All Existing Diagnostics Preserved) */}
        <section className="lg-section">
          <h2 className="lg-section-title">Playback & Sync</h2>

          <div className="lg-row">
            <span className="lg-label">Album Art View</span>
            <button
              type="button"
              className="lg-pill-btn"
              onClick={onToggleViewMode}
            >
              {viewMode === "album-art" ? "Show Lyrics" : "Expand Cover"}
            </button>
          </div>

          <div className="lg-row">
            <span className="lg-label">Demo Mode</span>
            <MacToggleSwitch
              label="Demo Mode"
              checked={settings.demoMode}
              accent={accent}
              onChange={(demoMode) =>
                onUpdateSettings((prev) => ({ ...prev, demoMode }))
              }
            />
          </div>

          <div className="lg-row" style={{ alignItems: "flex-start", gap: "12px" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
              <span className="lg-label">Chorus Intensity Lift</span>
              <span
                style={{
                  fontSize: "10.5px",
                  color: "rgba(255, 255, 255, 0.48)",
                  lineHeight: 1.3,
                }}
              >
                Subtly boosts ambient glow during repeated hooks &amp; choruses
              </span>
            </div>
            <MacToggleSwitch
              label="Chorus Intensity Lift"
              checked={settings.chorusLiftEnabled}
              accent={accent}
              onChange={(chorusLiftEnabled) =>
                onUpdateSettings((prev) => ({ ...prev, chorusLiftEnabled }))
              }
            />
          </div>

          <div className="lg-row">
            <span className="lg-label">Global Offset</span>
            <div className="lg-stepper">
              <button
                type="button"
                className="lg-stepper-btn"
                onClick={() =>
                  onUpdateSettings((prev) => ({
                    ...prev,
                    syncOffsetSec: roundOffset(prev.syncOffsetSec - 0.1),
                  }))
                }
              >
                −0.1
              </button>
              <button
                type="button"
                className="lg-stepper-val"
                title="Click to reset"
                onClick={() =>
                  onUpdateSettings((prev) => ({ ...prev, syncOffsetSec: 0 }))
                }
              >
                {settings.syncOffsetSec > 0 ? "+" : ""}
                {settings.syncOffsetSec.toFixed(1)}s
              </button>
              <button
                type="button"
                className="lg-stepper-btn"
                onClick={() =>
                  onUpdateSettings((prev) => ({
                    ...prev,
                    syncOffsetSec: roundOffset(prev.syncOffsetSec + 0.1),
                  }))
                }
              >
                +0.1
              </button>
            </div>
          </div>

          <div className="lg-row">
            <span className="lg-label">Song Offset</span>
            <div className="lg-stepper">
              <button
                type="button"
                className="lg-stepper-btn"
                disabled={!hasActiveLiveTrack}
                onClick={() =>
                  onChangeTrackOffset(roundOffset(trackOffsetSec - 0.1, -5.0, 5.0))
                }
              >
                −0.1
              </button>
              <button
                type="button"
                className="lg-stepper-val"
                disabled={!hasActiveLiveTrack}
                title="Click to reset"
                onClick={() => onChangeTrackOffset(0)}
              >
                {trackOffsetSec > 0 ? "+" : ""}
                {trackOffsetSec.toFixed(1)}s
              </button>
              <button
                type="button"
                className="lg-stepper-btn"
                disabled={!hasActiveLiveTrack}
                onClick={() =>
                  onChangeTrackOffset(roundOffset(trackOffsetSec + 0.1, -5.0, 5.0))
                }
              >
                +0.1
              </button>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <span
              className="lg-readout"
              style={{
                flex: 1,
                padding: "5px 9px",
                borderRadius: "999px",
                background: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(255,255,255,0.09)",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {providerLabel}
            </span>
            {candidateInfo.count > 1 && (
              <button
                type="button"
                className="lg-pill-btn"
                style={{ borderColor: accent }}
                onClick={onCycleAltSync}
              >
                Alt Sync {candidateInfo.currentIndex + 1}/{candidateInfo.count}
              </button>
            )}
            {hasActiveLiveTrack && (
              <button
                type="button"
                className="lg-pill-btn"
                onClick={onRetryLyrics}
              >
                Retry
              </button>
            )}
          </div>

          {matchInfo &&
            (matchInfo.matchedTitle ||
              matchInfo.matchedArtist ||
              matchInfo.matchedDuration !== undefined) && (
              <div
                className="lg-readout"
                style={{
                  fontSize: "10.5px",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                Matched:{" "}
                {[
                  matchInfo.matchedTitle,
                  matchInfo.matchedArtist,
                  matchInfo.matchedDuration !== undefined
                    ? `${Math.floor(matchInfo.matchedDuration / 60)}:${String(
                        Math.round(matchInfo.matchedDuration % 60),
                      ).padStart(2, "0")}`
                    : undefined,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            )}

          {Math.abs(durationMismatchSec) >= 6 && (
            <div
              style={{
                padding: "7px 10px",
                borderRadius: "10px",
                background: "rgba(245, 158, 11, 0.14)",
                border: "1px solid rgba(245, 158, 11, 0.34)",
                color: "#fbbf24",
                fontSize: "10.5px",
                lineHeight: 1.4,
              }}
            >
              Video cut detected (~{Math.abs(durationMismatchSec)}s diff) — switch YTM to &quot;Song&quot; or adjust Song Offset.
            </div>
          )}

          <MacCapsuleSlider
            label="Auto-Hide Delay"
            valueText={`${settings.autoHideDelaySec.toFixed(1)}s`}
            min={1.5}
            max={10.0}
            step={0.5}
            value={settings.autoHideDelaySec}
            onChange={(autoHideDelaySec) =>
              onUpdateSettings((prev) => ({ ...prev, autoHideDelaySec }))
            }
          />

          <div className="lg-row">
            <span className="lg-label">Always on Top</span>
            <MacToggleSwitch
              label="Always on Top"
              checked={settings.alwaysOnTop}
              accent={accent}
              onChange={onToggleAlwaysOnTop}
            />
          </div>

          <div className="lg-row">
            <span className="lg-label">Fullscreen</span>
            <MacToggleSwitch
              label="Fullscreen"
              checked={isFullscreen}
              accent={accent}
              onChange={() => onToggleFullscreen()}
            />
          </div>

          <div className="lg-row">
            <span className="lg-label">Lightweight / Eco Mode</span>
            <MacToggleSwitch
              label="Lightweight / Eco Mode"
              checked={settings.lightweightMode}
              accent={accent}
              onChange={(lightweightMode) =>
                onUpdateSettings((prev) => ({ ...prev, lightweightMode }))
              }
            />
          </div>

          {onClearStyleLocks && (
            <div className="lg-row" style={{ gap: "10px" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "2px", minWidth: 0 }}>
                <span className="lg-label">Saved Style Locks</span>
                <span
                  className="lg-readout"
                  style={{ fontSize: "10px", opacity: 0.6 }}
                >
                  {savedStyleLockCount === 0
                    ? "None saved"
                    : `${savedStyleLockCount} ${savedStyleLockCount === 1 ? "song" : "songs"} locked`}
                </span>
              </div>
              <button
                type="button"
                className="lg-pill-btn"
                disabled={savedStyleLockCount === 0}
                style={
                  savedStyleLockCount === 0
                    ? { opacity: 0.38, cursor: "default" }
                    : undefined
                }
                onClick={onClearStyleLocks}
              >
                Clear
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Footer */}
      <div className="lg-settings-footer">
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <span
            className="lg-status-dot"
            style={{
              background: statusMeta.color,
              boxShadow: `0 0 6px ${statusMeta.color}`,
            }}
          />
          <span style={{ color: "rgba(255,255,255,0.65)" }}>{statusMeta.text}</span>
        </div>

        <button
          type="button"
          className="lg-pill-btn"
          style={{ padding: "3px 9px", fontSize: "10.5px" }}
          onClick={() =>
            onUpdateSettings(() => ({
              ...DEFAULT_SETTINGS,
              border: { ...DEFAULT_SETTINGS.border },
            }))
          }
        >
          Reset Defaults
        </button>
      </div>
    </aside>
  );
}
