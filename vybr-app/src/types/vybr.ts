export type ConnectionStatus = "disconnected" | "connected_idle" | "active";

/** Exact v1 wire payload sent from the Brave YouTube Music extension. */
export interface WsPlaybackPayload {
  videoId: string | null;
  title: string;
  artist: string;
  album?: string;
  artworkUrl: string | null;
  /** Playback position in seconds (float). */
  currentTime: number;
  /** Track duration in seconds (float). */
  duration: number;
  isPlaying: boolean;
  playbackRate: number;
  /** Timestamp when the payload was sent (epoch ms). */
  sentAt: number;
}

export interface PlaybackState extends WsPlaybackPayload {
  connectionStatus: ConnectionStatus;
}

export interface LyricWord {
  text: string;
  startTime: number;
  endTime: number;
  /** Matched monochrome SVG icon key. */
  iconKey?: string;
}

export interface LyricLine {
  id: string;
  text: string;
  startTime: number;
  endTime: number;
  words: LyricWord[];
  /** True after instrumental gaps >= 2.5s. */
  isPhraseBreakBefore?: boolean;
}

export interface LyricsData {
  videoId: string;
  source: "lrclib-word" | "lrclib-line" | "fallback-line" | "demo" | "none";
  isWordSynced: boolean;
  wasTransliterated: boolean;
  isInstrumental?: boolean;
  lines: LyricLine[];
}

export interface AccentPalette {
  /** Hex color, luminance-clamped for #000000. */
  primary: string;
  /** Hex color, luminance-clamped for #000000. */
  secondary: string;
  /** RGBA/hex color for border bloom. */
  glow: string;
}

export type StyleId =
  | "kinetic-stack"
  | "constellations"
  | "cutout"
  | "messages"
  | "wall"
  | "particle-morph";

export type ParticleSubMode = "record" | "rose";

export type BorderMode = "revolving" | "pulse" | "static";

export interface BorderSettings {
  enabled: boolean;
  mode: BorderMode;
  /** Orbit speed multiplier. */
  speed: number;
  /** Border thickness in pixels. */
  thickness: number;
  /** Glow intensity (0-1). */
  glowIntensity: number;
  /** Brightness (0-1). */
  brightness: number;
  beatReactive: boolean;
}

export interface VybrSettings {
  activeStyle: StyleId;
  particleSubMode: ParticleSubMode;
  colorMode: "album" | "custom";
  customPrimary: string;
  customSecondary: string;
  fontFamily: string;
  textScale: number;
  /** Sync offset in seconds (-2.0 to +2.0, step 0.1). */
  syncOffsetSec: number;
  autoHideDelaySec: number;
  alwaysOnTop: boolean;
  demoMode: boolean;
  border: BorderSettings;
}

/** Exact contract all 6 style renderers receive. */
export interface RendererProps {
  /** Used by stateful styles to reset on track switch. */
  videoId: string | null;
  currentTime: number;
  isPlaying: boolean;
  lines: LyricLine[];
  /** -1 during intro, outro, or instrumental gaps. */
  activeLineIndex: number;
  /** -1 when no word is active. */
  activeWordIndex: number;
  palette: AccentPalette;
  settings: VybrSettings;
}

/** Two-way control messages sent from Vybr back to Brave. */
export type WsCommand =
  | { type: "togglePlay" }
  | { type: "next" }
  | { type: "prev" }
  | { type: "seek"; time: number };

export const DEFAULT_SETTINGS: VybrSettings = {
  activeStyle: "kinetic-stack",
  particleSubMode: "record",
  colorMode: "album",
  customPrimary: "#ff2a3c",
  customSecondary: "#ff7a85",
  fontFamily: "Inter, system-ui, sans-serif",
  textScale: 1.0,
  syncOffsetSec: 0.0,
  autoHideDelaySec: 3.0,
  alwaysOnTop: false,
  demoMode: false,
  border: {
    enabled: true,
    mode: "revolving",
    speed: 1.0,
    thickness: 2,
    glowIntensity: 0.7,
    brightness: 0.9,
    beatReactive: true,
  },
};
