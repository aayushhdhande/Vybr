# Vybr

Real-time word-by-word synced lyrics, reactive album artwork, and LAN remote casting for YouTube Music on Windows.

![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D4?style=flat-square)
![Tauri](https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?style=flat-square)
![Rust](https://img.shields.io/badge/Rust-Edition%202024-DEA584?style=flat-square)
![Rendering](https://img.shields.io/badge/Graphics-WebGL%20and%20Canvas%202D-18181B?style=flat-square)
![Extension](https://img.shields.io/badge/Extension-Chrome%20and%20Brave%20MV3-4285F4?style=flat-square)

<p align="center">
  <img src="./docs/media/hero-pixel-poster.png" alt="Vybr v1.2 running Pixel Poster with live synced lyrics, giant crimson hero word, contextual emoji, Top Dynamic Island, Bottom Studio Dock, and glowing album-matched border" width="880" />
</p>

---

## What Vybr Is

**Vybr** is a frameless, pitch-black (`#000000`) Windows desktop lyrics visualizer powered by **Tauri v2 (Rust + WebView2)** and paired with a lightweight **Manifest V3 browser extension** for YouTube Music (`https://music.youtube.com/*`).

Vybr does **not** play audio, record your microphone, or capture your screen. Your browser handles playback while Vybr renders crisp, drift-corrected, word-by-word typography, album-matched ambient lighting, and reactive cover art — on your desktop or streamed directly to any tablet, phone, or Smart TV browser on the same Wi-Fi network.

### Highlights

- **19 live lyric display styles** across 5 curated families (`Kinetic Type`, `Motion Scenes`, `Native Design`, `Showcase`, `Rap`)
- **3 reactive album artwork modes** (`Original`, `Stitch`, and `Microdots` with `Bloom` & `Nodes` sub-modes)
- **Dual-color album palette & chorus intensity lift** extracted once per cover with smooth ambient glow lift on repeated hooks
- **1-click Lyric Poster snapshots** (`Ctrl+Shift+S` or the Bottom Dock camera button) exported cleanly to `Downloads`
- **Multi-provider word-sync lyrics engine** with offline **Devanagari → Hinglish** transliteration
- **Offline bundled font suite** (zero CDN dependency) with curated `Auto (Per-Style)` defaults
- **`Auto (Smart)` pacing picker** that matches lyric style to each song's vocal speed and rap cues
- **Liquid Glass auto-hiding chrome** (Top Dynamic Island + Bottom Studio Dock) and seamless album-matched perimeter glow
- **Built-in LAN Remote Host** with automatic System Tray zero-render mode for near-zero host CPU/GPU/RAM

---

## What's New in v1.2

- **New Style — `Pixel Poster` (`pixel-poster`, Showcase):** Retro 8-bit brutalist poster layout with crisp left-aligned white buildup rows, a giant auto-fitted ALL-CAPS album-accent hero word (powered by bundled `@fontsource/silkscreen`), smooth `320ms` vertical slide transitions between scenes, and contextual emoji accents on the hero word.
- **Dual-Color Album Palette (`colorExtractor.ts`):** Upgrades single-accent extraction to a 24-hue-bin **Primary + Secondary** palette (`48×48` offscreen canvas, cached once per artwork URL with monochrome fallback) wired into `NeonBorder` (`comet` tail blend), `Pixel Poster`, `Constellations`, `Flow Rail`, `Punchline`, and `Microdots` (`Bloom` / `Nodes`). Locked Native Design palettes remain untouched.
- **Chorus Detection & Subtle Intensity Lift (`chorusDetector.ts`):** Runs once per loaded track using normalized exact + Jaccard fuzzy hook matching (`>= 0.78`) to subtly lift ambient depth and inward perimeter glow (`+22%`) during repeated chorus sections. Toggleable via **Chorus Intensity Lift** in Settings.
- **1-Click Lyric Poster Snapshot (`posterSnapshot.ts`):** Press **`Ctrl+Shift+S`** (`Cmd+Shift+S`) or click the camera icon in the Bottom Studio Dock to save a clean, chrome-free `.png` poster (`vybr-<track>-<style>.png`) with track credits directly to your `Downloads` folder. Enables `preserveDrawingBuffer: true` on `Fisheye Visual` so WebGL frames export cleanly.
- **Calibrated `Auto (Smart)` Weights:** Places `Pixel Poster` at `3.6×` in `Fast` (#1), `3.0×` in `Mid` (#1), and `2.2×` in `Rap` (while keeping `Punchline` at `4.0×` in `Rap` and preserving anti-repeat cooldown).

<details>
<summary><strong>Previous release — What's New in v1.1</strong></summary>

- **English Apple Word-Sync Priority:** Prioritizes Apple Music word-synced lyrics (via LyricsPlus mirrors) for English tracks, falling back cleanly to LRCLIB and SimpMusic while preserving Hinglish matching.
- **Weighted `Auto (Smart)` Picker:** Introduced curated priority weights (`Punchline` `4.0×`; `Wall`, `Native Design Map`, `Constellations` `3.0×`; secondary showcase styles `2.0×`) with 3-track anti-repeat cooldown.
- **`Punchline` Ad-Lib Duration Fix:** Background/parenthetical/bracketed lyrics stay visible for their actual sung `[start, end]` duration with independent multi-span tracking.
- **Symmetric Album Art Toggle:** Click the album art thumbnail in the Top Dynamic Island to open Album Art view, and click the artwork itself to return straight to lyrics.
- **Upgraded 3-Tier Emoji & Symbol Engine:** Expanded `iconMap` (4-word phrases, English + Hinglish negation flips, deterministic anti-repeat pools, Windows-safe glyphs, and `getLineContext` / `getLineSymbol` mood symbols).
- **60fps Smoothing Optimizations:** Frame-rate-independent lerp in `FlowRail`, visibility suspension in `Constellations3D`, cached pointer rect in `CoverArtCanvas`, and ambient-phase throttling in `WebStyle`.
- **Fullscreen Shortcut & No-Lyrics Fallback:** Press **`F`** (or `F11`) to toggle fullscreen, and tracks with no lyrics found automatically stay on the Album Art screen.

</details>

---

## Features

### Word-by-Word Lyrics Engine & Sync Clock

- **Parallel multi-provider waterfall** (proxied through the Rust backend with strict HTTPS allowlists):
  - **LyricsPlus** (4 mirrors: `lyricsplus.binimum.org`, `lyricsplus.prjktla.workers.dev`, `lyricsplus-seven.vercel.app`, `lyrics-plus-backend.vercel.app`)
  - **LRCLIB** (`lrclib.net/api/`)
  - **SimpMusic** (`api-lyrics.simpmusic.org/` — direct YouTube `videoId` lookup)
- **Monotonic drift-corrected sync clock:** Smoothly corrects drift over the local WebSocket feed without jumping backward on small timing jitter.
- **Built-in Hinglish transliteration:** Automatically converts Devanagari lyrics to romanized Hinglish offline.
- **Fast manual alignment & source switching:**
  - Global sync offset (`-2.0s` to `+2.0s`, step `0.1s`)
  - Per-track sync offset (`-25.0s` to `+25.0s`, stored locally for up to 250 tracks)
  - Dynamic Island quick nudges (`-1.0s`, `-0.1s`, `0.0s`, `+0.1s`, `+1.0s`, `Reset`)
  - **`Sync Line 1 Here` (`Shift+S`)** for music videos with long silent intros
  - Optional passive YouTube caption intro-onset detection (`firstVocalSec`) via `vybr-extension/content.js` (never enables visible subtitles)
  - Alternate candidate switching (`Source x/y · Switch` in Dynamic Island, `Alt Sync` + `Retry` in Settings)

### Lyric Display Styles (19 Total)

<table align="center">
  <tr>
    <td align="center" width="440">
      <img src="./docs/media/style-punchline.png" alt="Punchline style rendering bold kinetic Syne typography" width="430" /><br />
      <sub><strong>Punchline</strong> — bold kinetic slam &amp; ad-libs</sub>
    </td>
    <td align="center" width="440">
      <img src="./docs/media/style-constellations.png" alt="Constellations style rendering connected star-chart word clusters" width="430" /><br />
      <sub><strong>Constellations</strong> — star-chart word clusters</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="440">
      <img src="./docs/media/style-flow-rail.png" alt="Flow Rail style rendering high-speed horizontal lyric tape with glowing playhead needle" width="430" /><br />
      <sub><strong>Flow Rail</strong> — high-speed horizontal tape</sub>
    </td>
    <td align="center" width="440">
      <img src="./docs/media/album-art-view.png" alt="Vybr Album Art view with Top Dynamic Island controls and Bottom Studio Dock" width="430" /><br />
      <sub><strong>Album Art View</strong> — click artwork to return to lyrics</sub>
    </td>
  </tr>
</table>

<p align="center">
  <img src="./docs/media/style-selector-v12.png" alt="Vybr v1.2 Style Selector modal showing Motion Scenes, Native Design, Showcase with Pixel Poster selected, and Rap rows" width="840" />
</p>
<p align="center"><sub><em>Style Selector modal showcasing the new Pixel Poster card under Showcase alongside the 4-card Rap row</em></sub></p>

<details>
<summary><strong>Expand full catalog (19 styles across 5 families)</strong></summary>

| Family | Style | ID | Description | Auto Font |
| :--- | :--- | :--- | :--- | :--- |
| **Kinetic Type** | Kinetic Stack | `kinetic-stack` | Rolling vertical word stack | Pro Sans (`Inter`) |
| **Kinetic Type** | Slot Machine | `slot-machine` | 3-word mechanical reels | Geometric (`Outfit`) |
| **Kinetic Type** | Fisheye Visual | `fisheye` | Convex optical lens stack | Modernist (`Jost`) |
| **Kinetic Type** | Ship | `ship` | 3D drifting floating wall | Neo Grotesk (`Archivo`) |
| **Kinetic Type** | Silk | `silk` | Soft rack-focus lens reveal | Editorial Serif (`Newsreader`) |
| **Motion Scenes** | Codestyle Visual | `codestyle` | Live terminal typewriter | Code Mono (`JetBrains Mono`) |
| **Motion Scenes** | Branches | `branches` | Glowing organic path nodes | Editorial Serif (`Newsreader`) |
| **Motion Scenes** | Constellations | `constellations` | Star-chart word clusters | Bodoni Luxury (`Bodoni Moda`) |
| **Motion Scenes** | Web | `web` | Spider's web spun word by word | Neo Grotesk (`Archivo`) |
| **Native Design** | Messages | `messages` | Chat thread bubbles | Pro Sans (`Inter`) |
| **Native Design** | Native Design Map | `native-map` | Walk across San Francisco | Pro Sans (`Inter`) |
| **Native Design** | Native Design Money | `native-money` | Song as a run of payments | Pro Sans (`Inter`) |
| **Showcase** | Cutout | `cutout` | Zine collage tiles | Neo Grotesk (`Archivo`) |
| **Showcase** | Wall | `wall` | Edge-to-edge editorial flow | Editorial Serif (`Newsreader`) |
| **Showcase** | **Pixel Poster** | `pixel-poster` | Retro 8-bit brutalist poster | Pixel (`Silkscreen`) |
| **Rap** | Flow Sheet | `flow-sheet` | Rhyme-scheme highlighter | Neo Grotesk (`Archivo`) |
| **Rap** | Flow Rail | `flow-rail` | High-speed horizontal tape | Modernist (`Jost`) |
| **Rap** | Punchline | `punchline` | Bold kinetic slam & ad-libs | Wide Display (`Syne`) |
| **Rap** | Bar Grid | `bar-grid` | DAW numbered studio sheet | Pro Sans (`Inter`) |

</details>

### Album Artwork Modes

| Mode | Description |
| :--- | :--- |
| **Original** | Crisp native cover art |
| **Stitch** | Cross-stitch embroidery texture on black cloth |
| **Microdots** | Beat-reactive dot field with **`Bloom`** and **`Nodes`** sub-modes |

### Bundled Offline Font Suite

All fonts are bundled locally via `@fontsource/*` packages (zero CDN requests, works completely offline, and eagerly preloaded for Canvas/WebGL styles on LAN browsers). `Bricolage Grotesque` is also bundled for expressive display styling.

<details>
<summary><strong>Expand font registry (Auto + 10 selectable families)</strong></summary>

| Font ID | Display Label | Bundled Typeface | Character |
| :--- | :--- | :--- | :--- |
| `auto` | Auto (Per-Style) | *Resolved per active style* | Curated signature default |
| `sf-pro` | Pro Sans | `Inter` | Clean system sans |
| `sf-rounded` | Rounded | `Plus Jakarta Sans` | Soft geometric rounded |
| `new-york` | Editorial Serif | `Newsreader` | Warm editorial serif |
| `helvetica` | Neo Grotesk | `Archivo` | Punchy Swiss grotesk |
| `avenir` | Geometric | `Outfit` | Balanced display sans |
| `futura` | Modernist | `Jost` | Architectural geometric |
| `didot` | Bodoni Luxury | `Bodoni Moda` | High-contrast serif |
| `mono` | Code Mono | `JetBrains Mono` | Developer monospace |
| `syne` | Wide Display | `Syne` | Bold wide poster display |
| `silkscreen` | Pixel | `Silkscreen` | Retro 8-bit pixel display |

</details>

### `Auto (Smart)` Pacing & Rap-Aware Style Picker

Switch between **`Random`**, **`Smart`**, and **`Manual`** (always starts in **`Smart`** on app relaunch). In **Smart** mode, Vybr analyzes the loaded song's active per-line vocal density (words per second, with each line span clamped to `[0.8s, 12.0s]` so long instrumental solos do not skew fast songs down) plus deterministic rap cues (bar length `≥ 9.0` words/line, non-repeating end-rhyme ratio `≥ 0.50`, and `≥ 2` parenthetical ad-lib lines), and picks a weighted matching style once per track:

| Tier | Trigger Threshold | Candidate Style Pool |
| :--- | :--- | :--- |
| **Fast Rap** | `isRap` and (Median `≥ 4.0 WPS` or Peak `≥ 4.8 WPS`) | Flow Rail, Punchline (`4.0×`), Flow Sheet |
| **Rap** | `isRap` *(Median `≥ 3.8` / Peak `≥ 4.7`, or `Median ≥ 2.2` with 2+ rap cues)* | Flow Sheet, Bar Grid, Punchline (`4.0×`), Flow Rail, Pixel Poster (`2.2×`) |
| **Fast** | Non-rap, Median `≥ 2.7 WPS` | Pixel Poster (`3.6×`), Native Design Map (`3.0×`), Constellations (`3.0×`), Native Design Money (`2.0×`), Cutout (`2.0×`), Kinetic Stack, Fisheye Visual |
| **Mid** | Non-rap, Median `≥ 1.8 WPS` | Pixel Poster (`3.0×`), Codestyle Visual (`2.0×`), Web (`2.0×`), Flow Sheet, Ship |
| **Slow** | Non-rap, Median `< 1.8 WPS` | Wall (`3.0×`), Silk (`2.0×`), Ship, Messages, Branches, Flow Sheet |

Smart mode enforces a 3-track anti-repeat cooldown, lightly favors your pinned/starred styles inside the matched tier (`~65%`), and skips switching on tracks with fewer than 3 vocal lines.

### Liquid Glass Chrome & Visual Polish

- **Top Dynamic Island:** Compact Liquid Glass pill that expands on hover, toggles cover view on click, displays a live interactive scrubber, and opens the sync/source popover from its status dot.
- **Auto-Hiding Bottom Studio Dock:** Shows only your real starred/pinned styles plus `✦ All`, window border toggle, `Aa` font cycler, text size stepper (`0.7×`–`1.5×`), per-track sync offset stepper (`±0.1s` / reset), `Random` / `Smart` / `Manual` style-mode pill (manually picking a style locks onto `Manual` for the session; relaunching defaults back to `Smart`), **Poster Snapshot camera button**, and Dock Pin toggle. **Lightweight / Eco Mode** and **Chorus Intensity Lift** live inside **Settings**. Automatically hides on both desktop mouse-leave and touchscreen tap-to-wake.
- **`InstrumentalBreak` Interlude:** Displays `Intro`, `Instrumental`, or `Outro` with an upcoming-line preview strictly during vocal gaps `≥ 2.5s` and fades out `350ms` before the next vocal hits.
- **Revolving Album-Matched Border Glow:** Seamless perimeter glow synced to extracted dual-color album palettes with `comet`, `dual`, and `off` modes, glow/thickness/beat-strength sliders, `cadence` / `calm` reactivity, and smooth chorus lift.

### LAN Remote Host & Zero-Render Tray Mode

Click **Start LAN Host** inside Settings to serve the full Vybr web app directly to any browser on your local Wi-Fi (iPad, iPhone, Android tablet, Smart TV):

- **Explicit opt-in only:** The LAN server (`0.0.0.0:47292`, fallback `47293–47302`) never listens until you start it.
- **Near-zero host usage:** Starting LAN Host minimizes Vybr to the System Tray and disables local rendering (`Show Lyrics on Both Devices` is a strict session-only opt-in that always defaults to `false`).
- **Two-way sync & controls:** Connected browsers receive live playback events over `/ws`, pull allowlisted lyrics (`/api/proxy`) and Google/YouTube album art (`/api/artwork`) through the host PC, load all bundled offline fonts over HTTP/1.1 keep-alive, and send playback commands back to YouTube Music.
- **System Tray menu:** `LAN Host: ...`, `Open Window (Status Only)`, `Show Lyrics on Both Devices`, `Start LAN Host` / `Stop LAN Host`, and `Quit Vybr`.

---

## Architecture Overview

```mermaid
flowchart LR
    YTM["YouTube Music (Brave / Chrome)"] --> EXT["MV3 Extension (content.js + background.js)"]
    EXT -- "ws://127.0.0.1:47291" --> WS["Rust ws_server.rs"]
    WS --> APP["Tauri Desktop UI (React + WebGL/Canvas)"]
    WS -- "broadcast relay" --> LAN["Rust lan_server.rs (0.0.0.0:47292+)"]
    APP <--> NET["Rust net_fetch.rs (Allowlisted HTTPS Proxy)"]
    LAN <--> NET
    LAN -- "HTTP/1.1 + /ws + /api/*" --> CLIENT["iPad / Phone / TV Browser"]
```

### Repository Structure

```text
vybr/
├── vybr-app/
│   ├── src/
│   │   ├── components/       # HostStatusCard, InstrumentalBreak
│   │   ├── core/             # syncClock, lyricsEngine, hinglish, iconMap, colorExtractor,
│   │   │                     # smartStylePicker, chorusDetector, posterSnapshot,
│   │   │                     # settingsStore, transport, safeArea, demoTrack
│   │   ├── shell/            # NeonBorder, DynamicIsland, StudioDock, StyleSelector,
│   │   │                     # SettingsPanel, AlbumArtView, CoverArtCanvas
│   │   ├── styles/           # 19 lyric visualizers (incl. PixelPoster & rap/),
│   │   │                     # StyleStage router, fontRegistry, sfMapRoute
│   │   ├── types/            # Shared TypeScript contracts (vybr.ts)
│   │   └── App.tsx
│   └── src-tauri/
│       ├── src/              # main.rs, lib.rs, ws_server.rs, net_fetch.rs, lan_server.rs
│       ├── Cargo.toml
│       └── tauri.conf.json
├── docs/media/               # Real v1.2 rendered screenshots
└── vybr-extension/
    ├── manifest.json         # MV3 config scoped to https://music.youtube.com/*
    ├── background.js         # Service worker managing local WebSocket & alarms keepalive
    ├── content.js            # Playback, metadata, caption-onset & control bridge
    └── README.md
```

---

## Getting Started

### Option A — Portable Windows Build (`Vybr-v1.2-Portable`)

No installer is required.

1. Download **`Vybr-v1.2-Portable.zip`** from this repository's **Releases** section (`v1.2.0`) and extract it to any folder.
2. Keep `Vybr.exe`, the `dist\` folder (required for LAN Remote Mode), and `vybr-extension\` together in the extracted directory, and double-click `Vybr.exe`.
   - Requires **Microsoft Edge WebView2 Runtime** (pre-installed on Windows 11 and modern Windows 10).
3. Complete the one-time browser extension setup below.

### Browser Extension Setup (One-Time)

1. Open `brave://extensions` or `chrome://extensions`.
2. Turn on **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select the `vybr-extension/` folder.
4. Open or refresh `https://music.youtube.com` and play any track — Vybr connects automatically over `ws://127.0.0.1:47291`.

> No music open? Enable **Demo Mode** in Vybr's Settings panel to preview every lyric and artwork style.

### Option B — LAN Remote Mode (iPad / Phone / Tablet / TV)

1. Open **Settings** inside Vybr and click **Start LAN Host**.
2. Vybr automatically minimizes to the **System Tray** and pauses local rendering.
3. Open the shown `http://<laptop-ip>:47292` URL in a browser on another device connected to the same Wi-Fi/LAN.
   - If Windows Defender Firewall prompts, allow TCP port **`47292`** on **Private networks** (Vybr falls back to `47293–47302` if `47292` is busy).
4. Right-click the Vybr tray icon to **Open Window (Status Only)**, toggle **Show Lyrics on Both Devices**, **Stop LAN Host**, or **Quit Vybr**.

### Option C — Build From Source

**Prerequisites (Windows):**

- **Node.js v20+** and **npm**
- **Rust & Cargo** (Edition 2024)
- **Visual Studio C++ Build Tools** (MSVC x64)
- **Microsoft Edge WebView2 Runtime**

**Run in development mode:**

```powershell
cd vybr-app
npm install
npm run tauri dev
```

**Type-check and build frontend only:**

```powershell
cd vybr-app
npx tsc --noEmit
npm run build
```

**Compile optimized portable release `.exe` (no installer):**

```powershell
cd vybr-app
npx tauri build --no-bundle
```

The release executable is written to `vybr-app/src-tauri/target/release/vybr-app.exe`. Copy `dist\` beside the executable if you want to run **LAN Remote Mode** outside the repository.

---

## Keyboard Shortcuts & Quick Tips

*Playback and style shortcuts are active when Settings and Style Selector popovers are closed.*

| Shortcut | Action |
| :--- | :--- |
| `Space` | Play / Pause |
| `Ctrl+Shift+S` / `Cmd+Shift+S` | **Save Lyric Poster PNG** (`vybr-<track>-<style>.png` in `Downloads`) |
| `Shift+S` | **Sync Line 1 Here** (aligns the first lyric line to current playback time) |
| `A` | Toggle `Lyrics` ↔ `Album Art` view |
| `ArrowRight` / `]` | Next lyric style |
| `ArrowLeft` / `[` | Previous lyric style |
| `S` / `,` | Open Settings |
| `F` / `F11` | Toggle fullscreen |
| `Esc` | Close open popover, return to Lyrics view, or exit fullscreen |

---

## Troubleshooting

- **Lyrics start early on music videos:** Many official music videos include a silent intro before vocals begin. When you hear the first sung word, press **`Shift+S`** (or click **Sync Line 1 Here** in the Dynamic Island sync popover). Your offset is saved automatically for that track.
- **Extension is not connecting:** Reload the unpacked extension on `brave://extensions` / `chrome://extensions`, refresh your `music.youtube.com` tab, and confirm no other process is already bound to `127.0.0.1:47291`.
- **LAN URL is unreachable on a phone/tablet:** Make sure both devices are on the same Wi-Fi network (AP/client isolation disabled on the router) and allow TCP port **`47292`** (or the fallback port shown on the host card) on **Private networks** in Windows Defender Firewall.
- **Missing or mismatched lyrics:** Click the sync/source dot in the Top Dynamic Island to switch alternate lyric candidates (`Source x/y · Switch`), or open Settings and click **`Alt Sync`** / **`Retry`**.

---

## Privacy & Credits

- **Privacy:** Vybr contains no analytics, telemetry, ads, microphone access, or screen capture. Playback data stays local between your browser and Vybr (`127.0.0.1:47291`, or your local Wi-Fi when LAN Host is explicitly started). Only track metadata (for lyrics lookup) and YouTube/Google album art URLs are fetched via the allowlisted HTTPS proxy in `net_fetch.rs`.
- **Credits:** Vybr is an independent desktop music visualizer project inspired by modern ambient lyric displays and powered by open lyric APIs (**LRCLIB**, **LyricsPlus**, and **SimpMusic**).

---

## License

Vybr is released under the [MIT License](./LICENSE.md).
