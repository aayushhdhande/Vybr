import { type CSSProperties, type ReactNode, useEffect, useRef } from "react";
import { FONT_OPTIONS, roundOffset, STYLE_OPTIONS } from "../core/settingsStore";
import type { LyricsMatchInfo } from "../core/lyricsEngine";
import {
  DEFAULT_SETTINGS,
  type AccentPalette,
  type BorderMode,
  type ConnectionStatus,
  type VybrSettings,
} from "../types/vybr";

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
  onUpdateSettings: (updater: (prev: VybrSettings) => VybrSettings) => void;
  onChangeTrackOffset: (offsetSec: number) => void;
  onCycleAltSync: () => void;
  onRetryLyrics: () => void;
  onToggleFullscreen: () => void;
  onToggleAlwaysOnTop: (next: boolean) => void;
  onClose: () => void;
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

const BORDER_MODES: ReadonlyArray<{ id: BorderMode; label: string }> = [
  { id: "revolving", label: "Revolving" },
  { id: "pulse", label: "Pulse" },
  { id: "static", label: "Static" },
];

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
  onUpdateSettings,
  onChangeTrackOffset,
  onCycleAltSync,
  onRetryLyrics,
  onToggleFullscreen,
  onToggleAlwaysOnTop,
  onClose,
}: SettingsPanelProps) {
  const panelRef = useRef<HTMLElement | null>(null);

  // Outside-click close ignoring [data-settings-toggle="true"] buttons.
  useEffect(() => {
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (target.closest('[data-settings-toggle="true"]')) return;
      onClose();
    };

    document.addEventListener("mousedown", handleMouseDown);
    return () => document.removeEventListener("mousedown", handleMouseDown);
  }, [onClose]);

  const updateBorder = <K extends keyof VybrSettings["border"]>(
    key: K,
    value: VybrSettings["border"][K],
  ) => {
    onUpdateSettings((prev) => ({
      ...prev,
      border: { ...prev.border, [key]: value },
    }));
  };

  const accent = effectivePalette.primary;

  const statusMeta =
    connectionStatus === "active"
      ? { color: "#22c55e", text: "Brave synced" }
      : connectionStatus === "connected_idle"
        ? { color: "#f59e0b", text: "Brave idle" }
        : { color: "#6b7280", text: "Disconnected" };

  return (
    <aside
      ref={panelRef}
      aria-label="Settings"
      style={
        {
          position: "fixed",
          top: "96px",
          right: "24px",
          width: "min(360px, calc(100vw - 32px))",
          maxHeight: "calc(100vh - 124px)",
          zIndex: 60,
          borderRadius: "20px",
          background: "rgba(14, 14, 18, 0.88)",
          backdropFilter: "blur(26px)",
          WebkitBackdropFilter: "blur(26px)",
          border: "1px solid rgba(255, 255, 255, 0.10)",
          boxShadow: "0 24px 64px rgba(0, 0, 0, 0.72)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          "--vybr-accent": accent,
        } as CSSProperties
      }
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "14px 18px 12px",
          borderBottom: "1px solid rgba(255, 255, 255, 0.07)",
        }}
      >
        <span
          style={{
            fontSize: "13px",
            fontWeight: 600,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            color: "rgba(255, 255, 255, 0.9)",
          }}
        >
          Settings
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close settings"
          style={{
            border: "none",
            background: "rgba(255, 255, 255, 0.06)",
            color: "rgba(255, 255, 255, 0.72)",
            width: "24px",
            height: "24px",
            borderRadius: "999px",
            cursor: "pointer",
            fontSize: "14px",
            lineHeight: 1,
          }}
        >
          ×
        </button>
      </div>

      {/* Scrollable body */}
      <div
        className="vybr-scroll"
        style={{
          overflowY: "auto",
          padding: "14px 18px",
          display: "flex",
          flexDirection: "column",
          gap: "18px",
        }}
      >
        {/* 1. Revolving Border */}
        <Section title="Revolving Border">
          <ToggleRow
            label="Enabled"
            checked={settings.border.enabled}
            accent={accent}
            onChange={(val) => updateBorder("enabled", val)}
          />
          <Segmented
            options={BORDER_MODES}
            value={settings.border.mode}
            accent={accent}
            onChange={(mode) => updateBorder("mode", mode)}
          />
          <ToggleRow
            label="Beat Sensitivity"
            checked={settings.border.beatReactive}
            accent={accent}
            onChange={(val) => updateBorder("beatReactive", val)}
          />
          <SliderRow
            label="Orbit Speed"
            valueText={`${settings.border.speed.toFixed(1)}x`}
            min={0.2}
            max={3.0}
            step={0.1}
            value={settings.border.speed}
            onChange={(v) => updateBorder("speed", v)}
          />
          <SliderRow
            label="Thickness"
            valueText={`${Math.round(settings.border.thickness)}px`}
            min={1}
            max={10}
            step={1}
            value={settings.border.thickness}
            onChange={(v) => updateBorder("thickness", v)}
          />
          <SliderRow
            label="Glow"
            valueText={`${Math.round(settings.border.glowIntensity * 100)}%`}
            min={0}
            max={1}
            step={0.05}
            value={settings.border.glowIntensity}
            onChange={(v) => updateBorder("glowIntensity", v)}
          />
          <SliderRow
            label="Brightness"
            valueText={`${Math.round(settings.border.brightness * 100)}%`}
            min={0.2}
            max={1}
            step={0.05}
            value={settings.border.brightness}
            onChange={(v) => updateBorder("brightness", v)}
          />
        </Section>

        {/* 2. Colors */}
        <Section title="Colors">
          <Segmented
            options={[
              { id: "album" as const, label: "Album Art" },
              { id: "custom" as const, label: "Custom" },
            ]}
            value={settings.colorMode}
            accent={accent}
            onChange={(mode) =>
              onUpdateSettings((prev) => ({ ...prev, colorMode: mode }))
            }
          />

          {settings.colorMode === "album" ? (
            <div style={{ display: "flex", gap: "10px" }}>
              <ColorChip label="Primary" hex={albumPalette.primary} />
              <ColorChip label="Secondary" hex={albumPalette.secondary} />
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <div style={{ display: "flex", gap: "10px" }}>
                <ColorPickerChip
                  label="Primary"
                  value={settings.customPrimary}
                  onChange={(hex) =>
                    onUpdateSettings((prev) => ({ ...prev, customPrimary: hex }))
                  }
                />
                <ColorPickerChip
                  label="Secondary"
                  value={settings.customSecondary}
                  onChange={(hex) =>
                    onUpdateSettings((prev) => ({ ...prev, customSecondary: hex }))
                  }
                />
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ fontSize: "11px", color: "rgba(255,255,255,0.45)" }}>
                  Presets
                </span>
                {NEON_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    title={preset.label}
                    onClick={() =>
                      onUpdateSettings((prev) => ({
                        ...prev,
                        customPrimary: preset.primary,
                        customSecondary: preset.secondary,
                      }))
                    }
                    style={{
                      width: "20px",
                      height: "20px",
                      borderRadius: "50%",
                      border: "1px solid rgba(255,255,255,0.28)",
                      background: `linear-gradient(135deg, ${preset.primary} 50%, ${preset.secondary} 50%)`,
                      cursor: "pointer",
                      padding: 0,
                    }}
                  />
                ))}
              </div>
            </div>
          )}
        </Section>

        {/* 3. Lyrics & Style */}
        <Section title="Lyrics & Style">
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: "6px",
            }}
          >
            {STYLE_OPTIONS.map((style) => {
              const active = settings.activeStyle === style.id;
              return (
                <button
                  key={style.id}
                  type="button"
                  onClick={() =>
                    onUpdateSettings((prev) => ({ ...prev, activeStyle: style.id }))
                  }
                  style={{
                    padding: "8px 10px",
                    borderRadius: "10px",
                    border: active
                      ? `1px solid ${accent}`
                      : "1px solid rgba(255,255,255,0.08)",
                    background: active
                      ? "rgba(255,255,255,0.12)"
                      : "rgba(255,255,255,0.04)",
                    color: active ? "#ffffff" : "rgba(255,255,255,0.68)",
                    fontSize: "12px",
                    fontWeight: active ? 600 : 500,
                    textAlign: "left",
                    cursor: "pointer",
                  }}
                >
                  {style.label}
                </button>
              );
            })}
          </div>

          {settings.activeStyle === "particle-morph" && (
            <Segmented
              options={[
                { id: "record" as const, label: "Record" },
                { id: "rose" as const, label: "Magnetic Rose" },
              ]}
              value={settings.particleSubMode}
              accent={accent}
              onChange={(subMode) =>
                onUpdateSettings((prev) => ({ ...prev, particleSubMode: subMode }))
              }
            />
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <span style={{ fontSize: "11px", color: "rgba(255,255,255,0.58)" }}>
              Font Family
            </span>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
              {FONT_OPTIONS.map((opt) => {
                const active = settings.fontFamily === opt.value;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() =>
                      onUpdateSettings((prev) => ({ ...prev, fontFamily: opt.value }))
                    }
                    style={{
                      padding: "6px 8px",
                      borderRadius: "8px",
                      border: active
                        ? `1px solid ${accent}`
                        : "1px solid rgba(255,255,255,0.08)",
                      background: active
                        ? "rgba(255,255,255,0.10)"
                        : "rgba(255,255,255,0.03)",
                      color: active ? "#ffffff" : "rgba(255,255,255,0.62)",
                      fontSize: "11px",
                      fontFamily: opt.value,
                      cursor: "pointer",
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <SliderRow
            label="Text Scale"
            valueText={`${settings.textScale.toFixed(2)}x`}
            min={0.7}
            max={1.5}
            step={0.05}
            value={settings.textScale}
            onChange={(v) => onUpdateSettings((prev) => ({ ...prev, textScale: v }))}
          />

          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                fontSize: "12px",
              }}
            >
              <span style={{ color: "rgba(255,255,255,0.72)" }}>
                Global Audio Offset
              </span>
              <span
                style={{
                  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                  color: settings.syncOffsetSec !== 0 ? accent : "rgba(255,255,255,0.75)",
                }}
              >
                {settings.syncOffsetSec > 0 ? "+" : ""}
                {settings.syncOffsetSec.toFixed(1)}s
              </span>
            </div>
            <div style={{ display: "flex", gap: "6px" }}>
              <MiniButton
                label="−0.1s"
                onClick={() =>
                  onUpdateSettings((prev) => ({
                    ...prev,
                    syncOffsetSec: roundOffset(prev.syncOffsetSec - 0.1),
                  }))
                }
              />
              <MiniButton
                label="Reset"
                onClick={() =>
                  onUpdateSettings((prev) => ({ ...prev, syncOffsetSec: 0 }))
                }
              />
              <MiniButton
                label="+0.1s"
                onClick={() =>
                  onUpdateSettings((prev) => ({
                    ...prev,
                    syncOffsetSec: roundOffset(prev.syncOffsetSec + 0.1),
                  }))
                }
              />
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                fontSize: "12px",
              }}
            >
              <span style={{ color: "rgba(255,255,255,0.72)" }}>
                This Song Offset
              </span>
              <span
                style={{
                  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                  color: trackOffsetSec !== 0 ? accent : "rgba(255,255,255,0.75)",
                }}
              >
                {trackOffsetSec > 0 ? "+" : ""}
                {trackOffsetSec.toFixed(1)}s
              </span>
            </div>
            <div style={{ display: "flex", gap: "6px" }}>
              <MiniButton
                label="−0.1s"
                disabled={!hasActiveLiveTrack}
                onClick={() =>
                  onChangeTrackOffset(roundOffset(trackOffsetSec - 0.1, -5.0, 5.0))
                }
              />
              <MiniButton
                label="Reset"
                disabled={!hasActiveLiveTrack}
                onClick={() => onChangeTrackOffset(0)}
              />
              <MiniButton
                label="+0.1s"
                disabled={!hasActiveLiveTrack}
                onClick={() =>
                  onChangeTrackOffset(roundOffset(trackOffsetSec + 0.1, -5.0, 5.0))
                }
              />
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span
              style={{
                flex: 1,
                padding: "6px 10px",
                borderRadius: "9px",
                background: "rgba(255,255,255,0.04)",
                border: "1px solid rgba(255,255,255,0.08)",
                fontSize: "11px",
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                color: "rgba(255,255,255,0.72)",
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
                onClick={onCycleAltSync}
                style={{
                  border: `1px solid ${accent}`,
                  borderRadius: "9px",
                  background: "rgba(255,255,255,0.06)",
                  color: "#ffffff",
                  padding: "6px 10px",
                  fontSize: "11px",
                  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  flexShrink: 0,
                }}
              >
                <span>Alt Sync</span>
                <span style={{ color: accent }}>
                  {candidateInfo.currentIndex + 1}/{candidateInfo.count}
                </span>
              </button>
            )}

            {hasActiveLiveTrack && (
              <button
                type="button"
                onClick={onRetryLyrics}
                title="Clear cache and re-fetch lyrics"
                style={{
                  border: "1px solid rgba(255,255,255,0.12)",
                  borderRadius: "9px",
                  background: "rgba(255,255,255,0.05)",
                  color: "rgba(255,255,255,0.78)",
                  padding: "6px 9px",
                  fontSize: "11px",
                  cursor: "pointer",
                  flexShrink: 0,
                }}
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
                style={{
                  fontSize: "11px",
                  color: "rgba(255,255,255,0.48)",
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
                borderRadius: "9px",
                background: "rgba(245, 158, 11, 0.12)",
                border: "1px solid rgba(245, 158, 11, 0.34)",
                color: "#fbbf24",
                fontSize: "11px",
                lineHeight: 1.4,
              }}
            >
              Video cut detected (~{Math.abs(durationMismatchSec)}s diff) — switch YTM to &quot;Song&quot; or adjust Song Offset.
            </div>
          )}
        </Section>

        {/* 4. Window & HUD */}
        <Section title="Window & HUD">
          <SliderRow
            label="Auto-Hide Delay"
            valueText={`${settings.autoHideDelaySec.toFixed(1)}s`}
            min={1.5}
            max={10.0}
            step={0.5}
            value={settings.autoHideDelaySec}
            onChange={(v) =>
              onUpdateSettings((prev) => ({ ...prev, autoHideDelaySec: v }))
            }
          />
          <ToggleRow
            label="Always on Top"
            checked={settings.alwaysOnTop}
            accent={accent}
            onChange={onToggleAlwaysOnTop}
          />
          <ToggleRow
            label="Fullscreen"
            checked={isFullscreen}
            accent={accent}
            onChange={() => onToggleFullscreen()}
          />
          <ToggleRow
            label="Demo Mode"
            checked={settings.demoMode}
            accent={accent}
            onChange={(val) =>
              onUpdateSettings((prev) => ({ ...prev, demoMode: val }))
            }
          />
        </Section>
      </div>

      {/* Footer */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "10px 18px",
          borderTop: "1px solid rgba(255, 255, 255, 0.07)",
          fontSize: "11px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <span
            style={{
              width: "7px",
              height: "7px",
              borderRadius: "50%",
              background: statusMeta.color,
              boxShadow: `0 0 6px ${statusMeta.color}`,
            }}
          />
          <span style={{ color: "rgba(255,255,255,0.62)" }}>{statusMeta.text}</span>
        </div>

        <button
          type="button"
          onClick={() =>
            onUpdateSettings(() => ({
              ...DEFAULT_SETTINGS,
              border: { ...DEFAULT_SETTINGS.border },
            }))
          }
          style={{
            border: "none",
            background: "transparent",
            color: "rgba(255,255,255,0.58)",
            fontSize: "11px",
            cursor: "pointer",
            textDecoration: "underline",
          }}
        >
          Reset Defaults
        </button>
      </div>
    </aside>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      <h2
        style={{
          margin: 0,
          fontSize: "11px",
          fontWeight: 600,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          color: "rgba(255, 255, 255, 0.44)",
        }}
      >
        {title}
      </h2>
      {children}
    </section>
  );
}

function ToggleRow({
  label,
  checked,
  accent,
  onChange,
}: {
  label: string;
  checked: boolean;
  accent: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        border: "none",
        background: "transparent",
        padding: "2px 0",
        cursor: "pointer",
        width: "100%",
      }}
    >
      <span style={{ fontSize: "12px", color: "rgba(255,255,255,0.8)" }}>{label}</span>
      <span
        style={{
          width: "34px",
          height: "19px",
          borderRadius: "999px",
          background: checked ? accent : "rgba(255,255,255,0.14)",
          position: "relative",
          transition: "background 160ms ease",
          display: "inline-block",
        }}
      >
        <span
          style={{
            position: "absolute",
            top: "2px",
            left: checked ? "17px" : "2px",
            width: "15px",
            height: "15px",
            borderRadius: "50%",
            background: "#ffffff",
            transition: "left 160ms ease",
          }}
        />
      </span>
    </button>
  );
}

function SliderRow({
  label,
  valueText,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: string;
  valueText: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontSize: "12px",
        }}
      >
        <span style={{ color: "rgba(255,255,255,0.72)" }}>{label}</span>
        <span
          style={{
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            fontSize: "11px",
            color: "rgba(255,255,255,0.55)",
          }}
        >
          {valueText}
        </span>
      </div>
      <input
        type="range"
        className="vybr-slider"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </label>
  );
}

function Segmented<T extends string>({
  options,
  value,
  accent,
  onChange,
}: {
  options: ReadonlyArray<{ id: T; label: string }>;
  value: T;
  accent: string;
  onChange: (next: T) => void;
}) {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
        gap: "4px",
        padding: "3px",
        borderRadius: "10px",
        background: "rgba(255, 255, 255, 0.05)",
        border: "1px solid rgba(255, 255, 255, 0.07)",
      }}
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            style={{
              border: active ? `1px solid ${accent}` : "1px solid transparent",
              borderRadius: "7px",
              padding: "5px 6px",
              fontSize: "11px",
              fontWeight: active ? 600 : 500,
              background: active ? "rgba(255,255,255,0.12)" : "transparent",
              color: active ? "#ffffff" : "rgba(255,255,255,0.6)",
              cursor: "pointer",
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function ColorChip({ label, hex }: { label: string; hex: string }) {
  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        alignItems: "center",
        gap: "8px",
        padding: "7px 10px",
        borderRadius: "10px",
        background: "rgba(255,255,255,0.04)",
        border: "1px solid rgba(255,255,255,0.08)",
      }}
    >
      <span
        style={{
          width: "18px",
          height: "18px",
          borderRadius: "50%",
          background: hex,
          border: "1px solid rgba(255,255,255,0.22)",
          flexShrink: 0,
        }}
      />
      <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
        <span style={{ fontSize: "10px", color: "rgba(255,255,255,0.45)" }}>
          {label}
        </span>
        <span
          style={{
            fontSize: "11px",
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            color: "rgba(255,255,255,0.84)",
          }}
        >
          {hex}
        </span>
      </div>
    </div>
  );
}

function ColorPickerChip({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
}) {
  return (
    <label
      style={{
        flex: 1,
        display: "flex",
        alignItems: "center",
        gap: "8px",
        padding: "7px 10px",
        borderRadius: "10px",
        background: "rgba(255,255,255,0.04)",
        border: "1px solid rgba(255,255,255,0.08)",
        cursor: "pointer",
      }}
    >
      <span
        style={{
          position: "relative",
          width: "20px",
          height: "20px",
          borderRadius: "50%",
          background: value,
          border: "1px solid rgba(255,255,255,0.3)",
          flexShrink: 0,
          overflow: "hidden",
        }}
      >
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          style={{
            position: "absolute",
            inset: "-4px",
            width: "30px",
            height: "30px",
            opacity: 0,
            cursor: "pointer",
          }}
        />
      </span>
      <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
        <span style={{ fontSize: "10px", color: "rgba(255,255,255,0.45)" }}>
          {label}
        </span>
        <span
          style={{
            fontSize: "11px",
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            color: "rgba(255,255,255,0.84)",
          }}
        >
          {value.toUpperCase()}
        </span>
      </div>
    </label>
  );
}

function MiniButton({
  label,
  disabled = false,
  onClick,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      style={{
        flex: 1,
        border: "1px solid rgba(255,255,255,0.10)",
        borderRadius: "8px",
        background: "rgba(255,255,255,0.05)",
        color: disabled ? "rgba(255,255,255,0.28)" : "rgba(255,255,255,0.82)",
        padding: "5px 8px",
        fontSize: "11px",
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
        cursor: disabled ? "not-allowed" : "pointer",
      }}
    >
      {label}
    </button>
  );
}
