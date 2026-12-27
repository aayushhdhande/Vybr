# Vybr

**Vybr** is a lightweight, single-screen, pitch-black (`#000000`) Windows desktop lyrics visualizer built with **Tauri v2 (Rust + WebView2)**, **React**, **TypeScript**, and **Vite**, paired with a **Brave Manifest V3 extension** for real-time **YouTube Music** synchronization.

It pairs zero-latency word-by-word lyrics playback with six bespoke visual renderers, an auto-hiding Dynamic Island HUD, a WebGL revolving neon perimeter border, and automatic English + Hinglish transliteration.

---

## What It Offers

- **Real-Time YouTube Music Sync:** A dedicated Brave MV3 extension streams playback state (`videoId`, title, artist, album, artwork, current time, duration, play/pause, playback rate) to Vybr over a local WebSocket (`ws://127.0.0.1:47291`) with two-way playback controls (`togglePlay`, `next`, `prev`, `seek`).
- **Precision Monotonic Sync Clock:** 10 Hz active heartbeat from YouTube Music with buffering/ad detection, post-play/post-seek confirmation pushes, and 3-tier drift correction (deadband, smooth monotonic slew that never ticks backward, and hard-snap on large jumps).
- **Studio Word-by-Word Lyrics & Hinglish Support:**
  - Pulls word/syllable-synced lyrics from **LyricsPlus v2** (Apple Music / Musixmatch / Spotify mirrors) and **LRCLIB** (including `lyricsfile` word-sync and LRC line-sync fallback).
  - Hard artist/title/version verification guards against wrong-song matches and flags Video-vs-Song duration mismatches.
  - Built-in offline **Devanagari → Hinglish** transliterator for Hindi tracks.
  - Global audio offset (`-2.0s` to `+2.0s`) and per-track sync offset (`-5.0s` to `+5.0s`) plus candidate switching (`Alt Sync`) and cache retry.
- **Six Distinct Visual Styles:**
  1. **Kinetic Stack** — Rolling vertical typography stack with expressive bundled display fonts (`Bricolage Grotesque`, `Syne`) and contextual bilingual English + Hinglish emojis.
  2. **Constellations** — Growing multi-line star-chart constellations with 5 astronomical archetypes, pixel-locked anchor handoff between scenes, a multi-tier twinkling background starfield, and a gentle rigid camera pan following each new word.
  3. **Cutout** — Magazine-cutout / zine-stack typography with spatial reservation and adaptive long-word density scaling.
  4. **Messages** — Fullscreen-scaled iMessage-style chat thread with deterministic sent/received clustering, curved SVG tails, GPU FLIP upward glide, gap-only typing indicators, and contextual emojis.
  5. **Wall** — Continuous edge-to-edge editorial lyrics wall with zero-jitter bold weight swells and smooth vertical spotlight tracking.
  6. **Particle Morph** — Halftone dot-matrix particle sculpture renderer (`Record` spinning vinyl disc and `Magnetic Rose` botanical halftone rose) with zero-GC typed-array physics, inline monochrome dot-matrix icons, sweeping-wake detachment, and velocity motion streaks.
- **Pitch-Black Shell & Controls:**
  - Frameless, resizable `#000000` desktop window with always-on-top and fullscreen support.
  - **WebGL1 Revolving Neon Border** (with `revolving`, `pulse`, and `static` modes, speed/thickness/glow/brightness sliders, and beat reactivity).
  - **Auto-Hiding Dynamic Island HUD** with album art, track info, and playback controls.
  - **Live Non-Blocking Settings Panel** with album-art color extraction (or custom two-tone palettes & presets), font selection, text scale, demo mode, and persistent `localStorage` settings.
- **Low GPU & Idle Suspension:** Canvas-based styles suspend `requestAnimationFrame` when paused and settled; CSS-based styles avoid continuous idle loops.

---

## Project Structure

```text
vybr/
├── vybr-app/                     # Tauri v2 + React + TypeScript + Vite desktop app
│   ├── src/
│   │   ├── core/                 # Sync clock, lyrics engine, Hinglish converter, color extractor, icon/emoji maps, settings store, demo track
│   │   ├── shell/                # NeonBorder (WebGL1), DynamicIsland, SettingsPanel
│   │   ├── styles/               # All 6 lyric visualizers + StyleStage router
│   │   └── types/                # Shared TypeScript contracts (vybr.ts)
│   └── src-tauri/                # Rust backend (WebSocket bridge + HTTP proxy for lyrics & artwork)
└── vybr-extension/               # Brave Manifest V3 extension (music.youtube.com only)
    ├── manifest.json
    ├── background.js             # Service worker managing the local WebSocket & keepalive
    └── content.js                # YouTube Music <video>, metadata, ad/buffer & control hooks
```

---

## Prerequisites (Windows)

- **Git**
- **Node.js v20+** and **npm**
- **Rust & Cargo**
- **Visual Studio C++ Build Tools** (MSVC x64)
- **Microsoft Edge WebView2 Runtime**

---

## Getting Started

### 1. Run the Desktop App

```powershell
cd vybr-app
npm install
npm run tauri dev
```

For a frontend-only check:

```powershell
cd vybr-app
npx tsc --noEmit
npm run build
```

### 2. Load the Brave Extension

1. Open Brave and navigate to `brave://extensions`.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select the `vybr-extension/` folder.
4. Open [YouTube Music](https://music.youtube.com) and play any track — Vybr connects automatically.

> If no live track is playing, enable **Demo Mode** inside Vybr's Settings panel to preview all six visual styles with the built-in English + Hinglish demo track.

---

## License

Private / personal project. No license file is currently specified.
