import { type FC, memo, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ARTWORK_STYLE_OPTIONS, STYLE_OPTIONS } from "../core/settingsStore";
import { resolveStyleFont } from "../styles/fontRegistry";
import type {
  ArtworkStyleId,
  AutoStyleMode,
  MicrodotsSubMode,
  StyleFamily,
  StyleId,
} from "../types/vybr";
import "./StyleSelector.css";

export interface StyleSelectorProps {
  isOpen: boolean;
  activeStyle: StyleId;
  randomStyle: boolean;
  autoStyleMode?: AutoStyleMode;
  pinnedStyles: StyleId[];
  artworkStyle: ArtworkStyleId;
  microdotsMode: MicrodotsSubMode;
  accentColor: string;
  onSelectLyricStyle: (id: StyleId) => void;
  onToggleRandomStyle: () => void;
  onCycleAutoStyleMode?: () => void;
  onTogglePinStyle: (id: StyleId) => void;
  onSelectArtworkStyle: (id: ArtworkStyleId) => void;
  onSelectMicrodotsMode: (mode: MicrodotsSubMode) => void;
  onClose: () => void;
}

const FAMILIES: readonly StyleFamily[] = [
  "Showcase",
  "Kinetic Type",
  "Motion Scenes",
  "Native Design",
  "Rap",
];

const SHOWCASE_ORDER: readonly StyleId[] = [
  "vinyl-desk",
  "wall",
  "pixel-poster",
  "cutout",
];

function LyricMiniPreview({ id, accent }: { id: StyleId; accent: string }) {
  const sigFont = resolveStyleFont(id, "auto");
  switch (id) {
    case "codestyle":
      return (
        <div
          style={{
            fontFamily: sigFont,
            fontSize: "11px",
            display: "flex",
            alignItems: "center",
          }}
        >
          <span style={{ opacity: 0.35, marginRight: "6px", fontSize: "9px" }}>04</span>
          <span style={{ color: accent, fontWeight: 700 }}>hello</span>
          <span className="mp-cursor" />
        </div>
      );
    case "branches":
      return (
        <svg width="110" height="44" viewBox="0 0 110 44" aria-hidden="true">
          <path
            d="M10 30 C 32 30, 36 14, 56 14 C 76 14, 80 28, 100 24"
            fill="none"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="2"
          />
          <path
            d="M10 30 C 32 30, 36 14, 56 14"
            fill="none"
            stroke={accent}
            strokeWidth="2.4"
          />
          <circle cx="10" cy="30" r="3" fill={accent} />
          <circle cx="56" cy="14" r="4" fill="#fff" stroke={accent} strokeWidth="2" />
          <circle cx="100" cy="24" r="2.5" fill="rgba(255,255,255,0.35)" />
        </svg>
      );
    case "slot-machine":
      return (
        <div style={{ display: "flex", alignItems: "center", gap: "5px", fontSize: "10px", fontFamily: sigFont }}>
          <span
            style={{
              width: "20px",
              height: "20px",
              borderRadius: "5px",
              border: `1px solid ${accent}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "10px",
            }}
          >
            ♪
          </span>
          <span style={{ opacity: 0.4 }}>feel</span>
          <span
            style={{
              color: accent,
              fontWeight: 800,
              border: `1px solid ${accent}66`,
              borderRadius: "4px",
              padding: "2px 4px",
            }}
          >
            beat
          </span>
          <span style={{ opacity: 0.35 }}>now</span>
        </div>
      );
    case "fisheye":
      return (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", fontFamily: sigFont }}>
          <span className="mp-fish-n">night</span>
          <span className="mp-fish-c" style={{ color: accent }}>
            GLOW
          </span>
          <span className="mp-fish-n">fades</span>
        </div>
      );
    case "ship":
      return (
        <div
          style={{
            fontFamily: sigFont,
            transform: "perspective(180px) rotateX(8deg) rotateY(-12deg)",
            fontSize: "10.5px",
            fontWeight: 700,
            textAlign: "center",
            lineHeight: 1.25,
          }}
        >
          <div style={{ opacity: 0.35 }}>floating</div>
          <div>
            <span>on </span>
            <span style={{ color: accent }}>space</span>
          </div>
        </div>
      );
    case "kinetic-stack":
      return (
        <div
          style={{
            fontFamily: sigFont,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            lineHeight: 0.95,
            fontWeight: 800,
          }}
        >
          <span style={{ fontSize: "9px", opacity: 0.35 }}>keep</span>
          <span style={{ fontSize: "12px", opacity: 0.72 }}>the</span>
          <span style={{ fontSize: "15px", color: accent }}>vibe</span>
        </div>
      );
    case "constellations":
      return (
        <svg width="108" height="44" viewBox="0 0 108 44" aria-hidden="true">
          <line x1="16" y1="30" x2="54" y2="12" stroke="rgba(255,255,255,0.4)" strokeWidth="1" />
          <line x1="54" y1="12" x2="90" y2="28" stroke={accent} strokeWidth="1.2" />
          <circle cx="16" cy="30" r="2.2" fill="#fff" />
          <circle cx="54" cy="12" r="3" fill={accent} />
          <circle cx="90" cy="28" r="2.2" fill="#fff" />
          <circle cx="34" cy="12" r="1" fill="rgba(255,255,255,0.45)" />
          <circle cx="76" cy="10" r="1" fill="rgba(255,255,255,0.45)" />
        </svg>
      );
    case "cutout":
      return (
        <div style={{ display: "flex", gap: "4px", fontSize: "10px", fontWeight: 800 }}>
          <span style={{ background: "#f4f0e6", color: "#111", padding: "2px 5px", transform: "rotate(-3deg)" }}>
            RAW
          </span>
          <span style={{ background: accent, color: "#0a0a0d", padding: "2px 5px", transform: "rotate(3deg)" }}>
            ZINE
          </span>
        </div>
      );
    case "messages":
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: "4px", width: "92px", fontFamily: sigFont }}>
          <span
            style={{
              alignSelf: "flex-start",
              background: "#26262a",
              borderRadius: "8px",
              padding: "2px 7px",
              fontSize: "8.5px",
            }}
          >
            hey...
          </span>
          <span
            style={{
              alignSelf: "flex-end",
              background: "#007aff",
              borderRadius: "8px",
              padding: "2px 7px",
              fontSize: "8.5px",
            }}
          >
            still here
          </span>
        </div>
      );
    case "wall":
      return (
        <div style={{ fontFamily: sigFont, fontSize: "9.5px", lineHeight: 1.25, padding: "0 8px", textAlign: "left" }}>
          <span style={{ opacity: 0.25 }}>every line </span>
          <span style={{ color: accent, fontWeight: 800 }}>flows</span>
          <span style={{ opacity: 0.25 }}> across the wall</span>
        </div>
      );
    case "pixel-poster":
      return (
        <div
          style={{
            fontFamily: sigFont,
            width: "108px",
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            justifyContent: "center",
            lineHeight: 0.96,
            gap: "2px",
          }}
        >
          <span style={{ fontSize: "7.5px", color: "#ffffff", fontWeight: 400 }}>
            I could
          </span>
          <span
            style={{
              fontSize: "19px",
              color: accent,
              fontWeight: 700,
              letterSpacing: "-0.03em",
              textTransform: "uppercase",
            }}
          >
            DANCE
          </span>
        </div>
      );
    case "vinyl-desk":
      return (
        <div
          style={{
            position: "relative",
            width: "112px",
            height: "44px",
            borderRadius: "5px",
            overflow: "hidden",
            background: "linear-gradient(180deg, #d7b494 0%, #e5be97 62%, #3a1b0d 62%, #1c0a04 100%)",
          }}
        >
          <span
            style={{
              position: "absolute",
              left: "8px",
              top: "6px",
              fontFamily: sigFont,
              fontSize: "6.5px",
              color: "rgba(30,19,13,0.86)",
              lineHeight: 1.1,
            }}
          >
            warm vinyl
          </span>
          <span
            style={{
              position: "absolute",
              left: "10px",
              bottom: "6px",
              width: "16px",
              height: "16px",
              borderRadius: "2px",
              background: "#5c301b",
              boxShadow: "0 2px 4px rgba(0,0,0,0.45)",
            }}
          />
          <span
            style={{
              position: "absolute",
              left: "38px",
              bottom: "7px",
              width: "34px",
              height: "14px",
              borderRadius: "50%",
              background: "#121215",
              border: "1px solid rgba(220,210,195,0.65)",
              boxShadow: "0 3px 0 #3d1d0f",
            }}
          />
          <span
            style={{
              position: "absolute",
              right: "10px",
              bottom: "8px",
              width: "12px",
              height: "14px",
              borderRadius: "50% 50% 25% 25%",
              background: "radial-gradient(circle, #fff7e2 0%, #ffba60 60%, #e07f2e 100%)",
              boxShadow: "0 0 12px rgba(255,190,104,0.85)",
            }}
          />
        </div>
      );
    case "silk":
      return (
        <div
          style={{
            fontFamily: sigFont,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "2px",
          }}
        >
          <span style={{ fontSize: "9px", opacity: 0.28, filter: "blur(1.2px)" }}>
            drifting past
          </span>
          <span style={{ fontSize: "12.5px", fontWeight: 600 }}>
            <span style={{ opacity: 0.3, filter: "blur(1px)" }}>in </span>
            <span style={{ color: accent }}>focus</span>
          </span>
        </div>
      );
    case "web":
      return (
        <svg width="108" height="44" viewBox="0 0 108 44" aria-hidden="true">
          <g stroke="rgba(255,255,255,0.16)" strokeWidth="0.8">
            <line x1="54" y1="22" x2="18" y2="10" />
            <line x1="54" y1="22" x2="90" y2="10" />
            <line x1="54" y1="22" x2="92" y2="34" />
            <line x1="54" y1="22" x2="16" y2="34" />
          </g>
          <path d="M28 14 Q54 24 78 14 Q74 28 70 32" fill="none" stroke={accent} strokeWidth="1.2" />
          <circle cx="28" cy="14" r="2" fill="rgba(255,255,255,0.7)" />
          <circle cx="78" cy="14" r="2.6" fill={accent} />
          <circle cx="70" cy="32" r="2" fill="rgba(255,255,255,0.5)" />
        </svg>
      );
    case "native-money":
      return (
        <div
          style={{
            fontFamily: sigFont,
            width: "108px",
            background: "#1C1C1E",
            border: "1px solid rgba(255,255,255,0.1)",
            borderRadius: "7px",
            padding: "5px 7px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "6px",
          }}
        >
          <span style={{ fontSize: "9px", fontWeight: 600, color: "#fff" }}>
            ♪ midnight
          </span>
          <span style={{ fontSize: "9px", fontWeight: 700, color: "#30D158" }}>
            +$8.50
          </span>
        </div>
      );
    case "native-map":
      return (
        <svg width="112" height="44" viewBox="0 0 112 44" aria-hidden="true">
          <rect width="112" height="44" rx="6" fill="#1C1C1E" />
          <path d="M0 10 L112 10 M0 28 L112 28 M24 0 L24 44 M62 0 L62 44 M90 0 L90 44" stroke="#2A2A2D" strokeWidth="1.2" />
          <path d="M10 36 Q38 30 56 24 T98 14" fill="none" stroke="#0A84FF" strokeWidth="2" strokeDasharray="3 2.5" strokeLinecap="round" />
          <circle cx="56" cy="24" r="3.5" fill="#FF3B30" stroke="#ffffff" strokeWidth="1.2" />
          <rect x="34" y="6" width="44" height="12" rx="4" fill="rgba(34,34,37,0.94)" stroke="rgba(255,255,255,0.14)" strokeWidth="0.6" />
          <text x="56" y="14.2" textAnchor="middle" fill="rgba(255,255,255,0.92)" fontSize="6" fontWeight="600">
            walk · the · bay
          </text>
        </svg>
      );
    case "flow-sheet":
      return (
        <div
          style={{
            fontFamily: sigFont,
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            gap: "4px",
            fontSize: "9.5px",
            fontWeight: 700,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "3px" }}>
            <span style={{ opacity: 0.45 }}>late</span>
            <span
              style={{
                background: "rgba(251, 191, 36, 0.24)",
                border: "1px solid rgba(251, 191, 36, 0.6)",
                borderRadius: "4px",
                padding: "0 4px",
                color: "#fde68a",
              }}
            >
              night
            </span>
            <span style={{ fontSize: "9px" }}>🌙</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "3px" }}>
            <span
              style={{
                background: "rgba(56, 189, 248, 0.24)",
                border: "1px solid rgba(56, 189, 248, 0.6)",
                borderRadius: "4px",
                padding: "0 4px",
                color: "#bae6fd",
              }}
            >
              light
            </span>
            <span style={{ opacity: 0.85 }}>burns</span>
            <span
              style={{
                background: "rgba(251, 191, 36, 0.24)",
                border: "1px solid rgba(251, 191, 36, 0.6)",
                borderRadius: "4px",
                padding: "0 4px",
                color: "#fde68a",
              }}
            >
              bright
            </span>
          </div>
        </div>
      );
    case "flow-rail":
      return (
        <div
          style={{
            fontFamily: sigFont,
            position: "relative",
            width: "112px",
            height: "36px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "6px",
            fontSize: "10.5px",
            fontWeight: 800,
            overflow: "hidden",
            maskImage: "linear-gradient(to right, transparent, #000 18%, #000 82%, transparent)",
            WebkitMaskImage: "linear-gradient(to right, transparent, #000 18%, #000 82%, transparent)",
          }}
        >
          <span style={{ opacity: 0.32 }}>run</span>
          <span style={{ color: "#fff", transform: "scale(1.1)" }}>fast</span>
          <span style={{ opacity: 0.58 }}>now</span>
          <span
            aria-hidden="true"
            style={{
              position: "absolute",
              left: "40%",
              top: "4px",
              bottom: "4px",
              width: "1.5px",
              background: accent,
              boxShadow: `0 0 6px ${accent}`,
            }}
          />
        </div>
      );
    case "punchline":
      return (
        <div
          style={{
            fontFamily: sigFont,
            position: "relative",
            width: "108px",
            height: "42px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <span
            style={{
              fontSize: "16px",
              fontWeight: 900,
              letterSpacing: "-0.04em",
              color: "#fff",
            }}
          >
            CROWN
          </span>
          <span
            style={{
              position: "absolute",
              top: "2px",
              right: "4px",
              fontSize: "8.5px",
              fontWeight: 800,
              fontStyle: "italic",
              color: "transparent",
              WebkitTextStroke: "0.7px rgba(255,255,255,0.65)",
              transform: "rotate(9deg)",
            }}
          >
            (yeah)
          </span>
        </div>
      );
    case "bar-grid":
      return (
        <div
          style={{
            fontFamily: sigFont,
            width: "110px",
            display: "flex",
            flexDirection: "column",
            fontSize: "8.5px",
            fontWeight: 700,
          }}
        >
          <div
            style={{
              position: "relative",
              display: "flex",
              alignItems: "center",
              gap: "5px",
              padding: "4px 2px",
              borderTop: "1px solid rgba(255,255,255,0.1)",
              background: `linear-gradient(to right, ${accent}22 0%, ${accent}22 58%, transparent 58%)`,
            }}
          >
            <span style={{ fontFamily: "monospace", color: accent, fontSize: "7.5px" }}>01</span>
            <span style={{ color: "#fff" }}>bars on</span>
            <span style={{ opacity: 0.35 }}>loop</span>
            <span
              aria-hidden="true"
              style={{
                position: "absolute",
                left: "58%",
                top: 0,
                bottom: 0,
                width: "1.5px",
                background: accent,
              }}
            />
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "5px",
              padding: "4px 2px",
              borderTop: "1px solid rgba(255,255,255,0.08)",
              borderBottom: "1px solid rgba(255,255,255,0.08)",
              opacity: 0.38,
            }}
          >
            <span style={{ fontFamily: "monospace", fontSize: "7.5px" }}>02</span>
            <span>next bar ready</span>
          </div>
        </div>
      );
  }
}

function ArtworkMiniPreview({
  id,
  accent,
}: {
  id: ArtworkStyleId;
  accent: string;
}) {
  if (id === "original") {
    return (
      <div
        style={{
          width: "40px",
          height: "40px",
          borderRadius: "9px",
          background: `linear-gradient(135deg, ${accent}, #22222a)`,
          border: "1px solid rgba(255,255,255,0.2)",
        }}
      />
    );
  }
  if (id === "stitch") {
    return (
      <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
        {[0, 1, 2, 3].map((r) =>
          [0, 1, 2, 3].map((c) => {
            const x = 7 + c * 9;
            const y = 7 + r * 9;
            const col = (r + c) % 2 === 0 ? accent : "#ffffff";
            return (
              <g key={`${r}-${c}`} stroke={col} strokeWidth="1.6" strokeLinecap="round">
                <line x1={x} y1={y} x2={x + 5.5} y2={y + 5.5} opacity="0.72" />
                <line x1={x + 5.5} y1={y} x2={x} y2={y + 5.5} />
              </g>
            );
          }),
        )}
      </svg>
    );
  }
  return (
    <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
      <circle
        className="mp-pulse-ring"
        cx="22"
        cy="22"
        r="12"
        fill="none"
        stroke={accent}
        strokeWidth="1.2"
      />
      {[
        [12, 12],
        [22, 10],
        [32, 12],
        [10, 22],
        [22, 22],
        [34, 22],
        [12, 32],
        [22, 34],
        [32, 32],
      ].map(([cx, cy], idx) => (
        <circle
          key={idx}
          className="mp-dot-bloom"
          cx={cx}
          cy={cy}
          r={idx === 4 ? 3 : 2}
          fill={idx % 2 === 0 ? accent : "#ffffff"}
        />
      ))}
    </svg>
  );
}

export const StyleSelector: FC<StyleSelectorProps> = memo(({
  isOpen,
  activeStyle,
  randomStyle,
  autoStyleMode,
  pinnedStyles,
  artworkStyle,
  microdotsMode,
  accentColor,
  onSelectLyricStyle,
  onToggleRandomStyle,
  onCycleAutoStyleMode,
  onTogglePinStyle,
  onSelectArtworkStyle,
  onSelectMicrodotsMode,
  onClose,
}) => {
  const [tab, setTab] = useState<"lyrics" | "artwork">("lyrics");

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const pinnedItems = STYLE_OPTIONS.filter((s) => pinnedStyles.includes(s.id));
  const effectiveAutoMode: AutoStyleMode =
    autoStyleMode ?? (randomStyle ? "random" : "off");
  const isAutoOn = effectiveAutoMode !== "off";
  const autoModeTooltip =
    effectiveAutoMode === "off"
      ? "Auto Style: Off — keeps your chosen style. Click for Smart (pacing-based)."
      : effectiveAutoMode === "smart"
        ? "Auto Style: Smart — picks style from each song's vocal pacing. Click for Random."
        : "Auto Style: Random — picks a random style each track. Click to turn Off.";
  const handleAutoClick = onCycleAutoStyleMode ?? onToggleRandomStyle;

  return createPortal(
    <div
      data-hud="true"
      className="vsel-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Style selector"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="vsel-panel">
        <div className="vsel-header">
          <div className="vsel-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "lyrics"}
              className={`vsel-tab ${tab === "lyrics" ? "is-active" : ""}`}
              onClick={() => setTab("lyrics")}
            >
              Lyric Styles
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "artwork"}
              className={`vsel-tab ${tab === "artwork" ? "is-active" : ""}`}
              onClick={() => setTab("artwork")}
            >
              Album Artwork
            </button>
          </div>

          <div className="vsel-header-actions">
            {tab === "lyrics" && (
              <button
                type="button"
                className={`vsel-random-btn ${isAutoOn ? "is-active" : ""}`}
                style={isAutoOn ? { borderColor: accentColor } : undefined}
                title={autoModeTooltip}
                aria-label={autoModeTooltip}
                onClick={handleAutoClick}
              >
                <span>
                  {effectiveAutoMode === "smart"
                    ? "✦ Smart"
                    : effectiveAutoMode === "random"
                      ? "Random"
                      : "Auto"}
                </span>
                <span style={{ opacity: 0.72, fontSize: "10px" }}>
                  {effectiveAutoMode === "off"
                    ? "OFF"
                    : effectiveAutoMode === "smart"
                      ? "ON"
                      : "ON"}
                </span>
              </button>
            )}
            <button
              type="button"
              className="vsel-close"
              aria-label="Close style selector"
              onClick={onClose}
            >
              ×
            </button>
          </div>
        </div>

        <div className="vybr-scroll vsel-body">
          {tab === "lyrics" ? (
            <>
              {pinnedItems.length > 0 && (
                <div>
                  <h3 className="vsel-group-title">Pinned</h3>
                  <div className="vsel-pinned-bar">
                    {pinnedItems.map((s) => {
                      const active = effectiveAutoMode !== "random" && activeStyle === s.id;
                      return (
                        <button
                          key={`pin-${s.id}`}
                          type="button"
                          className={`vsel-tab ${active ? "is-active" : ""}`}
                          style={{
                            border: active
                              ? `1px solid ${accentColor}`
                              : "1px solid rgba(255,255,255,0.1)",
                            fontSize: "11px",
                            padding: "5px 11px",
                          }}
                          onClick={() => {
                            onSelectLyricStyle(s.id);
                            onClose();
                          }}
                        >
                          {s.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {FAMILIES.map((family) => {
                const rawItems = STYLE_OPTIONS.filter((s) => s.family === family);
                const items =
                  family === "Showcase"
                    ? [...rawItems].sort((a, b) => {
                        const ia = SHOWCASE_ORDER.indexOf(a.id);
                        const ib = SHOWCASE_ORDER.indexOf(b.id);
                        return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
                      })
                    : rawItems;
                return (
                  <div key={family}>
                    <h3 className="vsel-group-title">{family}</h3>
                    <div className="vsel-grid">
                      {items.map((style) => {
                        const isActive = effectiveAutoMode !== "random" && activeStyle === style.id;
                        const isPinned = pinnedStyles.includes(style.id);
                        return (
                          <div
                            key={style.id}
                            role="button"
                            tabIndex={0}
                            className={`vsel-card ${isActive ? "is-active" : ""}`}
                            style={isActive ? { borderColor: accentColor } : undefined}
                            onClick={() => {
                              onSelectLyricStyle(style.id);
                              onClose();
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                onSelectLyricStyle(style.id);
                                onClose();
                              }
                            }}
                          >
                            <div className="vsel-preview">
                              <LyricMiniPreview id={style.id} accent={accentColor} />
                              {isActive && (
                                <span
                                  className="vsel-check"
                                  style={{ background: accentColor }}
                                >
                                  ✓
                                </span>
                              )}
                            </div>
                            <div className="vsel-card-meta">
                              <div style={{ minWidth: 0 }}>
                                <div className="vsel-card-name">{style.label}</div>
                                <div className="vsel-card-sub">{style.tagline}</div>
                              </div>
                              <button
                                type="button"
                                className={`vsel-pin-btn ${isPinned ? "is-pinned" : ""}`}
                                aria-label={isPinned ? "Unpin style" : "Pin style"}
                                title={isPinned ? "Unpin" : "Pin to quick bar"}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onTogglePinStyle(style.id);
                                }}
                              >
                                {isPinned ? "★" : "☆"}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </>
          ) : (
            <div>
              <h3 className="vsel-group-title">Album Artwork Style</h3>
              <div className="vsel-grid">
                {ARTWORK_STYLE_OPTIONS.map((art) => {
                  const isActive = artworkStyle === art.id;
                  return (
                    <div
                      key={art.id}
                      role="button"
                      tabIndex={0}
                      className={`vsel-card ${isActive ? "is-active" : ""}`}
                      style={isActive ? { borderColor: accentColor } : undefined}
                      onClick={() => onSelectArtworkStyle(art.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectArtworkStyle(art.id);
                        }
                      }}
                    >
                      <div className="vsel-preview">
                        <ArtworkMiniPreview id={art.id} accent={accentColor} />
                        {isActive && (
                          <span
                            className="vsel-check"
                            style={{ background: accentColor }}
                          >
                            ✓
                          </span>
                        )}
                      </div>
                      <div className="vsel-card-meta">
                        <div>
                          <div className="vsel-card-name">{art.label}</div>
                          <div className="vsel-card-sub">{art.tagline}</div>
                        </div>
                      </div>
                      {art.id === "microdots" && isActive && (
                        <div
                          className="vsel-submode-row"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            className={`vsel-submode-pill ${
                              microdotsMode === "bloom" ? "is-active" : ""
                            }`}
                            onClick={() => onSelectMicrodotsMode("bloom")}
                          >
                            Bloom
                          </button>
                          <button
                            type="button"
                            className={`vsel-submode-pill ${
                              microdotsMode === "nodes" ? "is-active" : ""
                            }`}
                            onClick={() => onSelectMicrodotsMode("nodes")}
                          >
                            Nodes
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
});
