import type {
  AccentPalette,
  LyricLine,
  LyricWord,
  LyricsData,
  PlaybackState,
} from "../types/vybr";

function buildLine(
  id: string,
  startTime: number,
  endTime: number,
  tokens: Array<[string, string?]>,
  isPhraseBreakBefore?: boolean,
): LyricLine {
  const step = (endTime - startTime) / tokens.length;
  const words: LyricWord[] = tokens.map(([text, iconKey], idx) => {
    const wordStart = Number((startTime + idx * step).toFixed(2));
    const wordEnd = Number(
      (idx === tokens.length - 1 ? endTime : startTime + (idx + 1) * step).toFixed(2),
    );
    return iconKey
      ? { text, startTime: wordStart, endTime: wordEnd, iconKey }
      : { text, startTime: wordStart, endTime: wordEnd };
  });

  const line: LyricLine = {
    id,
    text: tokens.map(([text]) => text).join(" "),
    startTime,
    endTime,
    words,
  };

  if (isPhraseBreakBefore) {
    line.isPhraseBreakBefore = true;
  }

  return line;
}

export const DEMO_PLAYBACK: PlaybackState = {
  videoId: "demo-track-01",
  title: "Midnight Raasta (Demo)",
  artist: "Vybr Studio",
  artworkUrl: null,
  currentTime: 0,
  duration: 48,
  isPlaying: true,
  playbackRate: 1.0,
  sentAt: 0,
  connectionStatus: "active",
};

export const DEMO_PALETTE: AccentPalette = {
  primary: "#ff2a3c",
  secondary: "#ff8c94",
  glow: "rgba(255, 42, 60, 0.45)",
};

export const DEMO_LYRICS: LyricsData = {
  videoId: "demo-track-01",
  source: "demo",
  isWordSynced: true,
  wasTransliterated: false,
  lines: [
    buildLine("demo-01", 0.5, 3.5, [
      ["City"],
      ["lights"],
      ["are"],
      ["fading"],
      ["through"],
      ["my"],
      ["eyes", "eyes"],
    ]),
    buildLine("demo-02", 3.6, 6.6, [
      ["Late"],
      ["night"],
      ["drive", "drive"],
      ["down"],
      ["an"],
      ["empty"],
      ["road", "road"],
    ]),
    buildLine("demo-03", 6.8, 9.8, [
      ["Under"],
      ["silver"],
      ["moon", "moon"],
      ["and"],
      ["quiet"],
      ["stars", "stars"],
    ]),
    buildLine("demo-04", 10.0, 13.0, [
      ["Every"],
      ["heartbeat"],
      ["echoes"],
      ["in"],
      ["my"],
      ["heart", "heart"],
    ]),
    buildLine("demo-05", 13.2, 16.4, [
      ["Raat"],
      ["bhar"],
      ["jaage"],
      ["yeh"],
      ["khoya"],
      ["dil", "dil"],
    ]),
    buildLine("demo-06", 16.6, 19.8, [
      ["Aasmaan"],
      ["pe"],
      ["chamke"],
      ["tanha"],
      ["chaand", "chaand"],
    ]),
    buildLine("demo-07", 20.0, 23.0, [
      ["Unbelievable"],
      ["reflections"],
      ["in"],
      ["your"],
      ["aankhen", "aankhen"],
    ]),
    // Deliberate 3.5s instrumental gap (23.0 -> 26.5)
    buildLine(
      "demo-08",
      26.5,
      29.5,
      [
        ["Lamba"],
        ["raasta", "raasta"],
        ["aur"],
        ["khamosh"],
        ["hawayein"],
      ],
      true,
    ),
    buildLine("demo-09", 29.7, 32.7, [
      ["Seene"],
      ["mein"],
      ["jale"],
      ["ek"],
      ["dheemi"],
      ["aag", "aag"],
    ]),
    buildLine("demo-10", 32.9, 35.9, [
      ["No"],
      ["need"],
      ["to"],
      ["slow"],
      ["this"],
      ["midnight"],
      ["drive", "drive"],
    ]),
    buildLine("demo-11", 36.1, 39.1, [
      ["Constellations"],
      ["spinning"],
      ["past"],
      ["the"],
      ["stars", "stars"],
    ]),
    buildLine("demo-12", 39.3, 42.1, [
      ["Dil", "dil"],
      ["se"],
      ["nikli"],
      ["baatein"],
      ["be-awaaz"],
    ]),
    buildLine("demo-13", 42.3, 45.1, [
      ["Hold"],
      ["the"],
      ["moment"],
      ["underneath"],
      ["the"],
      ["moon", "moon"],
    ]),
    buildLine("demo-14", 45.3, 48.0, [
      ["Lost"],
      ["between"],
      ["your"],
      ["eyes", "eyes"],
      ["and"],
      ["open"],
      ["road", "road"],
    ]),
  ],
};
