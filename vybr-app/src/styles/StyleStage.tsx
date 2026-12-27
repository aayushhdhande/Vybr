import { type FC } from "react";
import { STYLE_OPTIONS } from "../core/settingsStore";
import type { RendererProps } from "../types/vybr";
import { resolveStyleFont } from "./fontRegistry";
import { BranchesStyle } from "./BranchesStyle";
import { CodestyleVisual } from "./CodestyleVisual";
import { Constellations3D } from "./Constellations3D";
import { CutoutStack } from "./CutoutStack";
import { EditorialWall } from "./EditorialWall";
import { FisheyeVisual } from "./FisheyeVisual";
import { KineticStack } from "./KineticStack";
import { MessagesChat } from "./MessagesChat";
import { NativeDesignMap } from "./NativeDesignMap";
import { NativeDesignMoney } from "./NativeDesignMoney";
import { NativeDesignNotifications } from "./NativeDesignNotifications";
import { ShipStyle } from "./ShipStyle";
import { SilkStyle } from "./SilkStyle";
import { SlotMachine } from "./SlotMachine";
import { WebStyle } from "./WebStyle";

export interface StyleStageProps extends RendererProps {
  lyricsStatusLabel?: string;
  isWaitingForTrack?: boolean;
  trackTitle?: string;
  trackArtist?: string;
  trackDuration?: number;
  trackArtworkUrl?: string | null;
}

export const StyleStage: FC<StyleStageProps> = ({
  lyricsStatusLabel,
  isWaitingForTrack,
  trackTitle,
  trackArtist,
  trackDuration,
  trackArtworkUrl,
  ...rendererProps
}) => {
  const { lines, activeLineIndex, activeWordIndex, palette, settings } = rendererProps;

  if (lines.length === 0) {
    return (
      <section
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "110px 72px 72px",
          textAlign: "center",
          fontFamily: resolveStyleFont(settings.activeStyle, settings.fontFamily),
          zIndex: 10,
          gap: "10px",
        }}
      >
        <div
          style={{
            fontSize: `${Math.round(28 * settings.textScale)}px`,
            fontWeight: 700,
            letterSpacing: "0.34em",
            paddingLeft: "0.34em",
            color: "rgba(255, 255, 255, 0.82)",
          }}
        >
          VYB<span style={{ color: palette.primary }}>R</span>
        </div>
        <div
          style={{
            fontSize: "13px",
            color: "rgba(255, 255, 255, 0.34)",
            letterSpacing: "0.04em",
          }}
        >
          {lyricsStatusLabel ||
            (isWaitingForTrack
              ? "Waiting for YouTube Music..."
              : "No synced lyrics found for this track")}
        </div>
      </section>
    );
  }

  if (settings.activeStyle === "messages") {
    return (
      <section
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 10,
        }}
      >
        <MessagesChat {...rendererProps} />
      </section>
    );
  }

  if (settings.activeStyle === "cutout") {
    return (
      <section
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 10,
        }}
      >
        <CutoutStack {...rendererProps} />
      </section>
    );
  }

  if (settings.activeStyle === "wall") {
    return (
      <section
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 10,
        }}
      >
        <EditorialWall {...rendererProps} />
      </section>
    );
  }

  if (settings.activeStyle === "kinetic-stack") {
    return (
      <section
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 10,
        }}
      >
        <KineticStack {...rendererProps} />
      </section>
    );
  }

  if (settings.activeStyle === "constellations") {
    return (
      <section
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 10,
        }}
      >
        <Constellations3D {...rendererProps} />
      </section>
    );
  }

  if (settings.activeStyle === "codestyle") {
    return (
      <section style={{ position: "absolute", inset: 0, zIndex: 10 }}>
        <CodestyleVisual {...rendererProps} />
      </section>
    );
  }

  if (settings.activeStyle === "branches") {
    return (
      <section style={{ position: "absolute", inset: 0, zIndex: 10 }}>
        <BranchesStyle {...rendererProps} />
      </section>
    );
  }

  if (settings.activeStyle === "slot-machine") {
    return (
      <section style={{ position: "absolute", inset: 0, zIndex: 10 }}>
        <SlotMachine {...rendererProps} />
      </section>
    );
  }

  if (settings.activeStyle === "fisheye") {
    return (
      <section style={{ position: "absolute", inset: 0, zIndex: 10 }}>
        <FisheyeVisual {...rendererProps} />
      </section>
    );
  }

  if (settings.activeStyle === "ship") {
    return (
      <section style={{ position: "absolute", inset: 0, zIndex: 10 }}>
        <ShipStyle {...rendererProps} />
      </section>
    );
  }

  if (settings.activeStyle === "silk") {
    return (
      <section style={{ position: "absolute", inset: 0, zIndex: 10 }}>
        <SilkStyle {...rendererProps} />
      </section>
    );
  }

  if (settings.activeStyle === "web") {
    return (
      <section style={{ position: "absolute", inset: 0, zIndex: 10 }}>
        <WebStyle {...rendererProps} />
      </section>
    );
  }

  if (settings.activeStyle === "native-map") {
    return (
      <section style={{ position: "absolute", inset: 0, zIndex: 10 }}>
        <NativeDesignMap
          {...rendererProps}
          trackTitle={trackTitle}
          trackArtist={trackArtist}
          trackDuration={trackDuration}
        />
      </section>
    );
  }

  if (settings.activeStyle === "native-money") {
    return (
      <section style={{ position: "absolute", inset: 0, zIndex: 10 }}>
        <NativeDesignMoney
          {...rendererProps}
          trackTitle={trackTitle}
          trackArtist={trackArtist}
        />
      </section>
    );
  }

  if (settings.activeStyle === "native-notifications") {
    return (
      <section style={{ position: "absolute", inset: 0, zIndex: 10 }}>
        <NativeDesignNotifications
          {...rendererProps}
          trackTitle={trackTitle}
          trackArtist={trackArtist}
          trackArtworkUrl={trackArtworkUrl}
          trackDuration={trackDuration}
        />
      </section>
    );
  }

  // Fallback minimalist 3-line preview for styles not yet implemented (Phases 4B–6).
  const activeStyleLabel =
    STYLE_OPTIONS.find((s) => s.id === settings.activeStyle)?.label ?? "Kinetic Stack";
  const prevLine = activeLineIndex > 0 ? lines[activeLineIndex - 1] : null;
  const currentLine =
    activeLineIndex >= 0 && activeLineIndex < lines.length ? lines[activeLineIndex] : null;
  const nextLine =
    activeLineIndex >= 0 && activeLineIndex + 1 < lines.length
      ? lines[activeLineIndex + 1]
      : null;

  return (
    <>
      <section
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "110px 72px 72px",
          textAlign: "center",
          fontFamily: resolveStyleFont(settings.activeStyle, settings.fontFamily),
          zIndex: 10,
        }}
      >
        {activeLineIndex === -1 || !currentLine ? (
          <div
            style={{
              fontSize: `${Math.round(30 * settings.textScale)}px`,
              letterSpacing: "0.42em",
              paddingLeft: "0.42em",
              color: palette.secondary,
              opacity: 0.72,
            }}
          >
            • • •
          </div>
        ) : (
          <div
            style={{
              maxWidth: "960px",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: `${Math.round(18 * settings.textScale)}px`,
            }}
          >
            <div
              style={{
                minHeight: `${Math.round(28 * settings.textScale)}px`,
                fontSize: `${Math.round(22 * settings.textScale)}px`,
                fontWeight: 500,
                color: "rgba(255, 255, 255, 0.28)",
                transition: "opacity 220ms ease",
              }}
            >
              {prevLine ? prevLine.text : ""}
            </div>

            <div
              style={{
                fontSize: `${Math.round(44 * settings.textScale)}px`,
                fontWeight: 700,
                lineHeight: 1.24,
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "center",
                gap: "0 0.28em",
              }}
            >
              {currentLine.words.map((word, idx) => {
                const isActive = idx === activeWordIndex;
                const isSung = activeWordIndex !== -1 && idx < activeWordIndex;
                return (
                  <span
                    key={`${currentLine.id}-w-${idx}`}
                    style={{
                      color: isActive
                        ? palette.primary
                        : isSung
                          ? palette.secondary
                          : "rgba(255, 255, 255, 0.56)",
                      textShadow: isActive ? `0 0 24px ${palette.glow}` : "none",
                      transition: "color 95ms linear",
                    }}
                  >
                    {word.text}
                  </span>
                );
              })}
            </div>

            <div
              style={{
                minHeight: `${Math.round(28 * settings.textScale)}px`,
                fontSize: `${Math.round(22 * settings.textScale)}px`,
                fontWeight: 500,
                color: "rgba(255, 255, 255, 0.28)",
              }}
            >
              {nextLine ? nextLine.text : ""}
            </div>
          </div>
        )}
      </section>

      <div
        aria-hidden="true"
        style={{
          position: "fixed",
          bottom: "22px",
          left: "50%",
          transform: "translateX(-50%)",
          zIndex: 20,
          pointerEvents: "none",
          fontSize: "11px",
          letterSpacing: "0.1em",
          textTransform: "uppercase",
          color: "rgba(255, 255, 255, 0.20)",
          whiteSpace: "nowrap",
        }}
      >
        Preview Slot · {activeStyleLabel}
      </div>
    </>
  );
};
