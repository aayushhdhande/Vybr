import { type FC } from "react";
import {
  computeInstrumentalGap,
  InstrumentalBreak,
} from "../components/InstrumentalBreak";
import { STYLE_OPTIONS } from "../core/settingsStore";
import type { RendererProps, StyleId } from "../types/vybr";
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
import { PixelPoster } from "./PixelPoster";
import { ShipStyle } from "./ShipStyle";
import { SilkStyle } from "./SilkStyle";
import { SlotMachine } from "./SlotMachine";
import { VinylDesk } from "./VinylDesk";
import { WebStyle } from "./WebStyle";
import { BarGrid } from "./rap/BarGrid";
import { FlowRail } from "./rap/FlowRail";
import { FlowSheet } from "./rap/FlowSheet";
import { Punchline } from "./rap/Punchline";

const ALWAYS_ALIVE_SCENES = new Set<StyleId>(["native-map", "constellations"]);

const SCENE_UI_STYLES = new Set<StyleId>([
  "native-map",
  "constellations",
  "messages",
  "native-money",
  "branches",
  "web",
  "bar-grid",
]);

export interface StyleStageProps extends RendererProps {
  lyricsStatusLabel?: string;
  isWaitingForTrack?: boolean;
  trackTitle?: string;
  trackArtist?: string;
  trackDuration?: number;
  trackArtworkUrl?: string | null;
  isLoadingLyrics?: boolean;
  isInstrumentalBreak?: boolean;
  chorusActive?: boolean;
  recentTracksVersion?: number;
}

export const StyleStage: FC<StyleStageProps> = ({
  lyricsStatusLabel,
  isWaitingForTrack,
  trackTitle,
  trackArtist,
  trackDuration,
  trackArtworkUrl,
  isLoadingLyrics,
  isInstrumentalBreak,
  chorusActive,
  recentTracksVersion,
  ...rendererProps
}) => {
  const {
    videoId,
    currentTime,
    isPlaying,
    lines,
    activeLineIndex,
    activeWordIndex,
    palette,
    settings,
  } = rendererProps;

  // EXCLUSIVE `vinyl-desk` BYPASS: When a track is loaded/connected, keep the entire
  // Vinyl Desk scene mounted and spinning even during no-lyrics, loading, or breaks.
  // All other 19 styles keep their exact existing fallback & InstrumentalBreak behavior.
  if (settings.activeStyle === "vinyl-desk" && !isWaitingForTrack) {
    return (
      <section
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 10,
        }}
      >
        <VinylDesk
          {...rendererProps}
          trackTitle={trackTitle}
          trackArtist={trackArtist}
          trackDuration={trackDuration}
          trackArtworkUrl={trackArtworkUrl}
          hasLyrics={lines.length > 0}
          isLoadingLyrics={Boolean(isLoadingLyrics)}
          isInstrumentalBreak={Boolean(isInstrumentalBreak)}
          chorusActive={Boolean(chorusActive)}
          recentTracksVersion={recentTracksVersion}
        />
      </section>
    );
  }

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

  const gap = computeInstrumentalGap(
    lines,
    currentTime,
    activeLineIndex,
    trackDuration ?? 0,
  );

  // Scene/UI styles stay visible during breaks with a subtle bottom micro-indicator.
  // For card/web/branch styles during an Intro (before line 0 has rendered), show the
  // calm hero interlude instead of a completely empty black stage.
  const isSceneStyle = SCENE_UI_STYLES.has(settings.activeStyle);
  const breakVariant: "hero" | "micro" | null = gap
    ? isSceneStyle
      ? gap.label === "Intro" && !ALWAYS_ALIVE_SCENES.has(settings.activeStyle)
        ? "hero"
        : "micro"
      : "hero"
    : null;

  const hideUnderlyingForHero = breakVariant === "hero";
  const gapKey = gap
    ? `${videoId ?? "demo"}:${gap.prevEnd.toFixed(2)}:${gap.nextStart.toFixed(2)}`
    : "";

  const renderStyle = () => {
    switch (settings.activeStyle) {
      case "messages":
        return <MessagesChat {...rendererProps} />;
      case "cutout":
        return <CutoutStack {...rendererProps} />;
      case "wall":
        return <EditorialWall {...rendererProps} />;
      case "pixel-poster":
        return <PixelPoster {...rendererProps} />;
      case "kinetic-stack":
        return <KineticStack {...rendererProps} />;
      case "constellations":
        return <Constellations3D {...rendererProps} />;
      case "codestyle":
        return <CodestyleVisual {...rendererProps} />;
      case "branches":
        return <BranchesStyle {...rendererProps} />;
      case "slot-machine":
        return <SlotMachine {...rendererProps} />;
      case "fisheye":
        return <FisheyeVisual {...rendererProps} />;
      case "ship":
        return <ShipStyle {...rendererProps} />;
      case "silk":
        return <SilkStyle {...rendererProps} />;
      case "web":
        return <WebStyle {...rendererProps} />;
      case "native-map":
        return (
          <NativeDesignMap
            {...rendererProps}
            trackTitle={trackTitle}
            trackArtist={trackArtist}
            trackDuration={trackDuration}
          />
        );
      case "native-money":
        return (
          <NativeDesignMoney
            {...rendererProps}
            trackTitle={trackTitle}
            trackArtist={trackArtist}
          />
        );
      case "flow-sheet":
        return <FlowSheet {...rendererProps} />;
      case "flow-rail":
        return <FlowRail {...rendererProps} />;
      case "punchline":
        return <Punchline {...rendererProps} />;
      case "bar-grid":
        return <BarGrid {...rendererProps} />;
      default: {
        const activeStyleOption = STYLE_OPTIONS.find(
          (s) => s.id === settings.activeStyle,
        );
        const prevLine =
          activeLineIndex > 0 ? lines[activeLineIndex - 1] : null;
        const activeLine =
          activeLineIndex >= 0 && activeLineIndex < lines.length
            ? lines[activeLineIndex]
            : null;
        const nextLine =
          activeLineIndex >= 0 && activeLineIndex + 1 < lines.length
            ? lines[activeLineIndex + 1]
            : activeLineIndex === -1 && lines.length > 0
              ? lines[0]
              : null;

        return (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              padding: "110px 72px 72px",
              textAlign: "center",
              fontFamily: resolveStyleFont(
                settings.activeStyle,
                settings.fontFamily,
              ),
              gap: `${Math.round(18 * settings.textScale)}px`,
            }}
          >
            <div
              style={{
                fontSize: "10px",
                textTransform: "uppercase",
                letterSpacing: "0.14em",
                color: "rgba(255, 255, 255, 0.34)",
              }}
            >
              {activeStyleOption?.label ?? settings.activeStyle}
            </div>
            {prevLine && (
              <div
                style={{
                  fontSize: `${Math.round(20 * settings.textScale)}px`,
                  fontWeight: 500,
                  color: "rgba(255, 255, 255, 0.24)",
                  maxWidth: "78vw",
                }}
              >
                {prevLine.text}
              </div>
            )}
            <div
              style={{
                fontSize: `${Math.round(34 * settings.textScale)}px`,
                fontWeight: 700,
                lineHeight: 1.26,
                maxWidth: "80vw",
                color: palette.primary,
                textShadow: "0 0 28px rgba(0,0,0,0.6)",
              }}
            >
              {activeLine
                ? activeLine.words.length > 0
                  ? activeLine.words.map((w, idx) => (
                      <span
                        key={`${activeLine.id}-${idx}`}
                        style={{
                          color:
                            idx === activeWordIndex
                              ? palette.primary
                              : idx < activeWordIndex
                                ? "rgba(255,255,255,0.86)"
                                : "rgba(255,255,255,0.34)",
                          transition: "color 120ms linear",
                        }}
                      >
                        {idx > 0 ? " " : ""}
                        {w.text}
                      </span>
                    ))
                  : activeLine.text
                : "···"}
            </div>
            {nextLine && (
              <div
                style={{
                  fontSize: `${Math.round(20 * settings.textScale)}px`,
                  fontWeight: 500,
                  color: "rgba(255, 255, 255, 0.2)",
                  maxWidth: "78vw",
                }}
              >
                {nextLine.text}
              </div>
            )}
          </div>
        );
      }
    }
  };

  return (
    <section
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 10,
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: hideUnderlyingForHero ? 0 : 1,
          transition: "opacity 240ms ease-out",
          pointerEvents: hideUnderlyingForHero ? "none" : "auto",
        }}
      >
        {renderStyle()}
      </div>

      {gap && breakVariant && (
        <InstrumentalBreak
          gap={gap}
          palette={palette}
          isPlaying={isPlaying}
          lightweightMode={settings.lightweightMode}
          variant={breakVariant}
          gapKey={gapKey}
        />
      )}
    </section>
  );
};
