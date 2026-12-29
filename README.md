# Vybr

Real-time word-by-word synced lyrics, reactive album artwork, and LAN remote casting for YouTube Music on Windows.

![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D4?style=flat-square)
![Tauri](https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?style=flat-square)
![Rust](https://img.shields.io/badge/Rust-Edition%202024-DEA584?style=flat-square)
![Rendering](https://img.shields.io/badge/Graphics-WebGL%20and%20Canvas%202D-18181B?style=flat-square)
![Extension](https://img.shields.io/badge/Extension-Chrome%20and%20Brave%20MV3-4285F4?style=flat-square)

Newest Feature: 
<p align="center">
  <img src="./docs/media/hero-vinyl-desk.png" alt="Vybr v1.3 running Vinyl Desk with sunlit mid-century listening desk, live Newsreader wall lyrics, upright album sleeve in a walnut stand, spinning turntable center label, glowing ribbed-glass lamp, compact Top Dynamic Island, and Styles-first Bottom Studio Dock" width="880" />
</p>

---

## What Vybr Is

**Vybr** is a frameless, pitch-black (`#000000`) Windows desktop lyrics visualizer powered by **Tauri v2 (Rust + WebView2)** and paired with a lightweight **Manifest V3 browser extension** for YouTube Music (`https://music.youtube.com/*`).

Vybr does **not** play audio, record your microphone, or capture your screen. Your browser handles playback while Vybr renders crisp, drift-corrected, word-by-word typography, album-matched ambient lighting, and reactive cover art — on your desktop or streamed directly to any tablet, phone, or Smart TV browser on the same Wi-Fi network.

### Highlights

- **20 live lyric display styles** across 5 curated families (`Showcase`, `Kinetic Type`, `Motion Scenes`, `Native Design`, `Rap`)
- **Always-on photorealistic `Vinyl Desk` mode** — stays live and spinning (turntable, upright sleeve, glowing lamp, and stacked recently played covers) even during instrumental breaks or tracks with no lyrics found
- **3 reactive album artwork modes** (`Original`, `Stitch`, and `Microdots` with `Bloom` & `Nodes` sub-modes)
- **Dual-color album palette & chorus intensity lift** extracted once per cover with smooth ambient glow lift on repeated hooks
- **1-click Lyric Poster snapshots** (`Ctrl+Shift+S` or the Bottom Dock camera button) exported cleanly to `Downloads`
- **Multi-provider word-sync lyrics engine** with offline **Devanagari → Hinglish** transliteration
- **Offline bundled font suite** (zero CDN dependency) with curated `Auto (Per-Style)` defaults
- **`Auto (Smart)` pacing picker** that matches lyric style to each song's vocal speed and rap cues
- **Liquid Glass auto-hiding chrome** (compact Top Dynamic Island + `✦ Styles`-first Bottom Studio Dock) and seamless album-matched perimeter glow
- **Built-in LAN Remote Host** with automatic System Tray zero-render mode for near-zero host CPU/GPU/RAM

---

## What's New in v1.4

- **Per-Song Style Lock (`trackStyleLocks.ts`):** Click the **Padlock icon** in the Bottom Studio Dock (or press **`L`**) to lock your favorite lyric style for any specific song. Vybr restores it automatically even when **`Auto (Smart)`** or **`Random`** mode is active, without changing your global mode (300-track LRU store). Manage or clear locks under **Settings → Saved Style Locks**.
- **Upgraded `Auto (Smart)` Style Picker (`smartStylePicker.ts`):** Robust 5-tier pacing & vibe classification (`fast-rap`, `rap`, `fast-punchy`, `mid-balanced`, `slow-chill`), **sync-quality awareness** (`word` vs. `line` sync — steering line-only tracks away from word-kinetic styles), contextual **`Native Design Map`** gating (boosted only on travel/city lyrics), balanced `1.0–2.3` weights (promoting `Wall` across pop/mid/slow), a 5-track anti-repeat deck, and a gentle session homogeneity damper.
- **Accurate Album-Art Color Extraction (`colorExtractor.ts`):** Upgraded to **36 circularly smoothed `10°` hue bins** (fixes red `0°/360°` splits), center-square cropping for 16:9 YouTube thumbnails, area-dominant weighting (stops tiny neon badges from hijacking covers), gentler saturation clamping for true-to-cover hues on `#000000`, and neutral silver-slate monochrome palettes for genuine B&W covers.

<details>
<summary><strong>Previous releases — What's New in v1.3, v1.2 &amp; v1.1</strong></summary>

#### v1.3

- **New Photorealistic Style — `Vinyl Desk` (`vinyl-desk`, Showcase):** Locked `16:9` sunlit mid-century listening desk backdrop (`2688×1512`) featuring wall-blended `Newsreader` serif lyrics (`mix-blend-mode: multiply`, silk-smooth 3-line rolling slide transitions, gap-hold with zero flicker), a dead-level upright album cover in the wooden stand, a pixel-locked spinning vinyl center label & groove shimmer, a warm ribbed-glass lamp with subtle Chorus Intensity Lift glow, a persisted stack of recently played album covers (`recentTracks.ts`), and **exclusive always-on no-lyrics/loading/break mode**.
- **Smooth 60fps Style Crossfade (`App.tsx`):** Switching styles now dissolves smoothly (`~235ms`: `75ms` fade-out → swap → `160ms` bloom-in) with strictly one style mounted at a time (zero double-mounting overhead) and rapid-tap safety. Instant `0ms` swap in `Lightweight Mode`.
- **Reordered `Lyric Styles` Gallery:** **`SHOWCASE`** now appears right below `PINNED` in order: **`Vinyl Desk` → `Wall` → `Pixel Poster` → `Cutout`**.
- **`✦ Styles` Pinned First in Bottom Dock:** Moved out of the scrollable style strip to the far-left fixed position (`flex-shrink: 0`) with a subtle divider and horizontal fade mask on overflowing pinned style pills.
- **Cleaner Top Dynamic Island:** Removed the `< ✦ Style >` style scroller pill so the Island stays a sleek, compact Now Playing & playback control bar.
- **`LAN Remote Host` at Top of Settings:** Moved the LAN Host controls and URL right below the Settings header for instant access.

#### v1.2
- **New Style — `Pixel Poster` (`pixel-poster`, Showcase):** Retro 8-bit brutalist poster layout with crisp left-aligned white buildup rows, a giant auto-fitted ALL-CAPS album-accent hero word (`@fontsource/silkscreen`), smooth `320ms` vertical slide transitions between scenes, and contextual emoji accents.
- **Dual-Color Album Palette (`colorExtractor.ts`):** 24-hue-bin **Primary + Secondary** palette cached once per artwork URL, wired into `NeonBorder` (`comet` tail blend), `Pixel Poster`, `Constellations`, `Flow Rail`, `Punchline`, and `Microdots`.
- **Chorus Detection & Subtle Intensity Lift (`chorusDetector.ts`):** Exact + Jaccard fuzzy hook matching (`>= 0.78`) lifting ambient depth and inward perimeter glow during repeated choruses. Toggleable via **Chorus Intensity Lift** in Settings.
- **1-Click Lyric Poster Snapshot (`posterSnapshot.ts`):** **`Ctrl+Shift+S`** (`Cmd+Shift+S`) or the Bottom Dock camera icon saves a chrome-free `.png` poster (`vybr-<track>-<style>.png`) to `Downloads`.

#### v1.1
- **English Apple Word-Sync Priority:** Prioritizes LyricsPlus mirrors for English tracks with LRCLIB and SimpMusic fallbacks.
- **Weighted `Auto (Smart)` Picker:** Curated priority weights with 3-track anti-repeat cooldown.
- **`Punchline` Ad-Lib Duration Fix:** Background/bracketed lyrics stay visible for their actual sung duration.
- **Symmetric Album Art Toggle & 3-Tier `iconMap`:** Click album art to return to lyrics; expanded contextual emoji/symbol engine; 60fps smoothing; **`F`** / `F11` fullscreen shortcut.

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

### Lyric Display Styles (20 Total)

<p align="center">
  <img src="./docs/media/styles-gallery-showcase.png" alt="Vybr v1.3 Lyric Styles gallery with Showcase first (Vinyl Desk, Wall, Pixel Poster, Cutout), compact Dynamic Island, and fixed Styles button in the Bottom Dock" width="840" />
</p>
<p align="center"><sub><em>Reordered Lyric Styles gallery — Showcase first (Vinyl Desk → Wall → Pixel Poster → Cutout)</em></sub></p>

<table align="center">
  <tr>
    <td align="center" width="440">
      <img src="./docs/media/hero-pixel-poster.png" alt="Pixel Poster style with crisp white buildup rows and giant crimson hero word" width="430" /><br />
      <sub><strong>Pixel Poster</strong> — retro 8-bit brutalist poster</sub>
    </td>
    <td align="center" width="440">
      <img src="./docs/media/style-punchline.png" alt="Punchline style rendering bold kinetic Syne typography" width="430" /><br />
      <sub><strong>Punchline</strong> — bold kinetic slam &amp; ad-libs</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="440">
      <img src="./docs/media/style-constellations.png" alt="Constellations style rendering connected star-chart word clusters" width="430" /><br />
      <sub><strong>Constellations</strong> — star-chart word clusters</sub>
    </td>
    <td align="center" width="440">
      <img src="./docs/media/style-flow-rail.png" alt="Flow Rail style rendering high-speed horizontal lyric tape with glowing playhead needle" width="430" /><br />
      <sub><strong>Flow Rail</strong> — high-speed horizontal tape</sub>
    </td>
  </tr>
</table>

<details>
<summary><strong>Expand full catalog (20 styles across 5 families)</strong></summary>

| Family | Style | ID | Description | Auto Font |
| :--- | :--- | :--- | :--- | :--- |
| **Showcase** | **Vinyl Desk** | `vinyl-desk` | Mid-century sunlit turntable desk *(always live, even without lyrics)* | Editorial Serif (`Newsreader`) |
| **Showcase** | Wall | `wall` | Edge-to-edge editorial flow | Editorial Serif (`Newsreader`) |
| **Showcase** | Pixel Poster | `pixel-poster` | Retro 8-bit brutalist poster | Pixel (`Silkscreen`) |
| **Showcase** | Cutout | `cutout` | Zine collage tiles | Neo Grotesk (`Archivo`) |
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

### `Auto (Smart)` Pacing, Sync-Quality & Theme-Aware Style Picker

Switch between **`Random`**, **`Smart`**, and **`Manual`** (always starts in **`Smart`** on app relaunch). In **Smart** mode, Vybr analyzes each track's whole-song lyric statistics (`medianWPS`, `p75WPS`, `medianWordsPerLine`, `medianLineDurSec`, `vocalDensity`, `punchiness`), **sync quality** (`word` vs. `line` sync), and **travel/city lyric keywords** (for contextual `Native Design Map` gating):

| Tier | Trigger Summary | Candidate Style Pool (`1.0–2.3` balanced weights) |
| :--- | :--- | :--- |
| **Fast Rap** | `p75WPS ≥ 4.2` & `medianWordsPerLine ≥ 8` *(or `≥ 360` words & fast)* | Punchline (`2.3`), Flow Rail (`2.2`), Flow Sheet (`1.6`), Bar Grid (`1.4`) |
| **Rap** | `medianWordsPerLine ≥ 7.2`, `p75WPS ≥ 3.1`, `≥ 220` words | Punchline (`2.3`), Flow Rail (`2.0`), Flow Sheet (`1.6`), Bar Grid (`1.5`), Pixel Poster (`1.3`, punchy only), Cutout (`1.2`), Vinyl Desk (`1.1`, moody only) |
| **Fast** | `p75WPS ≥ 2.85` *(or `medianWPS ≥ 2.35` & punchy)* | Pixel Poster (`2.2`), Wall (`2.0`), Cutout (`1.8`), Constellations (`1.7`), Fisheye (`1.4`), Kinetic Stack (`1.4`), Codestyle (`1.3`), Money (`1.2`), Slot Machine (`1.1`), Map (`0.65` / `2.2` travel) |
| **Mid** | Between Slow and Fast | Wall (`2.3`), Constellations (`2.0`), Web (`1.9`), Codestyle (`1.7`), Ship (`1.6`), Vinyl Desk (`1.5`, calm only), Messages (`1.4`), Branches (`1.4`), Silk (`1.3`), Cutout (`1.2`), Map (`0.65` / `2.2` travel) |
| **Slow** | `medianWPS < 1.85` & `p75WPS < 2.45` *(or long calm lines)* | Vinyl Desk (`2.3`), Wall (`2.2`), Silk (`1.9`), Messages (`1.7`), Branches (`1.6`), Constellations (`1.6`), Ship (`1.5`), Web (`1.4`) |

On **line-only** tracks, word-dependent styles are multiplied by `0.25×` while eligible line-native showstoppers are boosted `1.35×`. A **5-track anti-repeat deck** hard-excludes the last 3 played styles and applies a gentle session homogeneity damper (`weight / (1 + 0.35 * count)`). **Per-Song Style Locks** (`L`) always win over `Smart` and `Random`.

### Liquid Glass Chrome & Visual Polish

- **Compact Top Dynamic Island:** Focused strictly on Now Playing — album art thumbnail (click to toggle cover view), title/artist, live status dot & equalizer, `Prev`/`Play-Pause`/`Next`, live interactive scrubber, and Settings gear.
- **Auto-Hiding Bottom Studio Dock:** Fixed far-left **`✦ Styles`** button (always visible), smoothly masked scrollable pinned-style pills, window border toggle, `Aa` font cycler, text size stepper (`0.7×`–`1.5×`), per-track sync offset stepper (`±0.1s` / reset), `Random` / `Smart` / `Manual` mode pill (relaunching defaults back to `Smart`), **Poster Snapshot camera button**, and Dock Pin toggle. **Lightweight / Eco Mode** and **Chorus Intensity Lift** live inside **Settings**.
- **`InstrumentalBreak` Interlude:** Displays `Intro`, `Instrumental`, or `Outro` with an upcoming-line preview strictly during vocal gaps `≥ 2.5s` (bypassed exclusively by **`Vinyl Desk`** so its room stays alive and spinning).
- **Revolving Album-Matched Border Glow:** Seamless perimeter glow synced to extracted dual-color album palettes with `comet`, `dual`, and `off` modes, glow/thickness/beat-strength sliders, `cadence` / `calm` reactivity, and smooth chorus lift (suppressed automatically on `Vinyl Desk` to keep the warm walnut room pure).

### LAN Remote Host & Zero-Render Tray Mode

Click **Start LAN Host** right at the top of **Settings** to serve the full Vybr web app directly to any browser on your local Wi-Fi (iPad, iPhone, Android tablet, Smart TV):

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
│   │   ├── assets/           # vinyl-desk-bg.JPG (2688×1512 studio backdrop)
│   │   ├── components/       # HostStatusCard, InstrumentalBreak
│   │   ├── core/             # syncClock, lyricsEngine, hinglish, iconMap, colorExtractor,
│   │   │                     # smartStylePicker, chorusDetector, posterSnapshot, recentTracks,
│   │   │                     # trackStyleLocks, settingsStore, transport, safeArea, demoTrack
│   │   ├── shell/            # NeonBorder, DynamicIsland, StudioDock, StyleSelector,
│   │   │                     # SettingsPanel, AlbumArtView, CoverArtCanvas
│   │   ├── styles/           # 20 lyric visualizers (incl. VinylDesk, PixelPoster & rap/),
│   │   │                     # StyleStage router, fontRegistry, sfMapRoute
│   │   ├── types/            # Shared TypeScript contracts (vybr.ts)
│   │   └── App.tsx
│   └── src-tauri/
│       ├── src/              # main.rs, lib.rs, ws_server.rs, net_fetch.rs, lan_server.rs
│       ├── Cargo.toml
│       └── tauri.conf.json
├── docs/media/               # Real v1.2 & v1.3 rendered screenshots
└── vybr-extension/
    ├── manifest.json         # MV3 config scoped to https://music.youtube.com/*
    ├── background.js         # Service worker managing local WebSocket & alarms keepalive
    ├── content.js            # Playback, metadata, caption-onset & control bridge
    └── README.md
```

---

## Getting Started

### Option A — Portable Windows Build (`Vybr-v1.4-Portable`)

No installer is required.

1. Download **`Vybr-v1.4-Portable.zip`** from this repository's **Releases** section (`v1.4.0`) and extract it to any folder.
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

1. Open **Settings** (`S` or `,`) inside Vybr and click **Start LAN Host** right at the top.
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
| `L` | **Lock / Unlock Style for This Song** (persists even in `Smart` / `Random` mode) |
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
