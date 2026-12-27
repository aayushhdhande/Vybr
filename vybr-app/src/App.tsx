import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  extractAlbumPalette,
  FALLBACK_PALETTE,
} from "./core/colorExtractor";
import { DEMO_LYRICS, DEMO_PALETTE, DEMO_PLAYBACK } from "./core/demoTrack";
import {
  clearLyricsCacheForTrack,
  cycleLyricsCandidate,
  fetchLyricsForTrack,
  getDurationMismatchSec,
  getLyricsCandidateInfo,
  getLyricsMatchInfo,
  getLyricsProviderLabel,
  type LyricsMatchInfo,
  resolveActiveIndices,
} from "./core/lyricsEngine";
import {
  getTrackOffset,
  loadSettings,
  resolveEffectivePalette,
  roundOffset,
  saveSettings,
  setTrackOffset,
} from "./core/settingsStore";
import {
  sendPlaybackCommand,
  syncClock,
  usePlaybackSync,
} from "./core/syncClock";
import { DynamicIsland } from "./shell/DynamicIsland";
import { NeonBorder } from "./shell/NeonBorder";
import { SettingsPanel } from "./shell/SettingsPanel";
import { StyleStage } from "./styles/StyleStage";
import type { AccentPalette, LyricsData, VybrSettings } from "./types/vybr";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const EMPTY_LYRICS: LyricsData = {
  videoId: "",
  source: "none",
  isWordSynced: false,
  wasTransliterated: false,
  lines: [],
};

export function App() {
  const livePlayback = usePlaybackSync();

  const [settings, setSettings] = useState<VybrSettings>(() => loadSettings());
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [demoIsPlaying, setDemoIsPlaying] = useState(true);
  const [liveLyrics, setLiveLyrics] = useState<LyricsData>(EMPTY_LYRICS);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [trackOffsetSec, setTrackOffsetSec] = useState(0);
  const [candidateInfo, setCandidateInfo] = useState<{
    count: number;
    currentIndex: number;
  }>({ count: 0, currentIndex: 0 });
  const [providerLabel, setProviderLabel] = useState("None");
  const [durationMismatchSec, setDurationMismatchSec] = useState(0);
  const [matchInfo, setMatchInfo] = useState<LyricsMatchInfo | null>(null);
  const [albumPalette, setAlbumPalette] = useState<AccentPalette>(FALLBACK_PALETTE);
  const [activeIndices, setActiveIndices] = useState<{ line: number; word: number }>({
    line: -1,
    word: -1,
  });
  const [stageTime, setStageTime] = useState(0);
  const [pulseTrigger, setPulseTrigger] = useState(0);

  // Refs for zero-rerender rAF loop
  const demoModeRef = useRef(settings.demoMode);
  const demoPlayingRef = useRef(demoIsPlaying);
  const demoAnchorTimeRef = useRef(0);
  const demoAnchorPerfRef = useRef(performance.now());
  const syncOffsetRef = useRef(settings.syncOffsetSec);
  const activeLinesRef = useRef(DEMO_LYRICS.lines);
  const activeIndicesRef = useRef<{ line: number; word: number }>({
    line: -1,
    word: -1,
  });
  const activePlayingRef = useRef(false);
  const lastStageTimeRef = useRef(0);
  const lastStagePerfRef = useRef(performance.now());

  // Track-switch race guard refs
  const liveDurationRef = useRef(livePlayback.duration);
  liveDurationRef.current = livePlayback.duration;
  const lyricsRequestSeqRef = useRef(0);
  const lyricsWaitTimerRef = useRef<number | null>(null);
  const lastFetchedSigRef = useRef<{
    videoId: string;
    title: string;
    artist: string;
    duration: number;
    durationRefetchedFor: number | null;
  } | null>(null);

  const isDemoMode = settings.demoMode;
  const activePlayback = isDemoMode
    ? { ...DEMO_PLAYBACK, isPlaying: demoIsPlaying }
    : livePlayback;
  const activeVideoId = isDemoMode ? null : livePlayback.videoId;
  const effectiveOffsetSec = isDemoMode
    ? settings.syncOffsetSec
    : roundOffset(settings.syncOffsetSec + trackOffsetSec, -7.0, 7.0);
  const activeLyrics = isDemoMode ? DEMO_LYRICS : liveLyrics;
  const baseAlbumPalette = isDemoMode ? DEMO_PALETTE : albumPalette;
  const effectivePalette = resolveEffectivePalette(settings, baseAlbumPalette);

  demoModeRef.current = isDemoMode;
  demoPlayingRef.current = demoIsPlaying;
  syncOffsetRef.current = effectiveOffsetSec;
  activeLinesRef.current = activeLyrics.lines;
  activePlayingRef.current = activePlayback.isPlaying;

  // Load saved per-track offset when active live videoId changes
  useEffect(() => {
    setTrackOffsetSec(getTrackOffset(activeVideoId));
  }, [activeVideoId]);

  // Persist settings on every change
  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  // Hydrate initial window state (alwaysOnTop + fullscreen) once on startup
  useEffect(() => {
    if (!isTauriRuntime()) return;
    const win = getCurrentWindow();
    void win.setAlwaysOnTop(settings.alwaysOnTop).catch(() => {});
    void win
      .isFullscreen()
      .then((fs) => setIsFullscreen(fs))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reset demo clock when toggling Demo Mode
  useEffect(() => {
    if (isDemoMode) {
      demoAnchorTimeRef.current = 0;
      demoAnchorPerfRef.current = performance.now();
      setDemoIsPlaying(true);
    }
    activeIndicesRef.current = { line: -1, word: -1 };
    setActiveIndices({ line: -1, word: -1 });
  }, [isDemoMode]);

  // Fetch live lyrics with auto-refetch on late metadata or duration settle.
  useEffect(() => {
    if (isDemoMode) {
      if (lyricsWaitTimerRef.current !== null) {
        window.clearTimeout(lyricsWaitTimerRef.current);
        lyricsWaitTimerRef.current = null;
      }
      return;
    }

    const { videoId, title, artist, album, duration } = livePlayback;
    if (!videoId || !title.trim()) {
      lyricsRequestSeqRef.current += 1;
      lastFetchedSigRef.current = null;
      if (lyricsWaitTimerRef.current !== null) {
        window.clearTimeout(lyricsWaitTimerRef.current);
        lyricsWaitTimerRef.current = null;
      }
      setLyricsLoading(false);
      setLiveLyrics(EMPTY_LYRICS);
      setCandidateInfo({ count: 0, currentIndex: 0 });
      setProviderLabel("None");
      setDurationMismatchSec(0);
      setMatchInfo(null);
      return;
    }

    const normTitle = title.trim().toLowerCase();
    const normArtist = artist.trim().toLowerCase();
    const prevSig = lastFetchedSigRef.current;

    const runFetch = (effectiveDuration: number, seq: number) => {
      void fetchLyricsForTrack(videoId, title, artist, effectiveDuration, album).then(
        (result) => {
          if (lyricsRequestSeqRef.current === seq) {
            setLiveLyrics(result);
            setCandidateInfo(getLyricsCandidateInfo(videoId));
            setProviderLabel(getLyricsProviderLabel(videoId));
            setDurationMismatchSec(getDurationMismatchSec(videoId));
            setMatchInfo(getLyricsMatchInfo(videoId));
            setLyricsLoading(false);
          }
        },
      );
    };

    if (prevSig && prevSig.videoId === videoId) {
      // Pending initial 600ms wait timer and duration just arrived -> fire immediately.
      if (duration > 0 && lyricsWaitTimerRef.current !== null) {
        window.clearTimeout(lyricsWaitTimerRef.current);
        lyricsWaitTimerRef.current = null;
        lastFetchedSigRef.current = {
          ...prevSig,
          title: normTitle,
          artist: normArtist,
          duration,
        };
        runFetch(duration, lyricsRequestSeqRef.current);
        return;
      }

      const metaChanged =
        prevSig.title !== normTitle || prevSig.artist !== normArtist;
      const roundedDur = Math.round(duration);
      const durationSettled =
        duration > 0 &&
        Math.abs(duration - prevSig.duration) > 3.5 &&
        roundedDur !== prevSig.durationRefetchedFor;

      if (!metaChanged && !durationSettled) {
        return;
      }

      clearLyricsCacheForTrack(videoId);
      const seq = (lyricsRequestSeqRef.current += 1);
      lastFetchedSigRef.current = {
        videoId,
        title: normTitle,
        artist: normArtist,
        duration,
        durationRefetchedFor: durationSettled
          ? roundedDur
          : prevSig.durationRefetchedFor,
      };
      setLyricsLoading(true);
      setCandidateInfo({ count: 0, currentIndex: 0 });
      setProviderLabel("Syncing...");
      setDurationMismatchSec(0);
      setMatchInfo(null);
      runFetch(duration, seq);
      return;
    }

    const seq = (lyricsRequestSeqRef.current += 1);
    lastFetchedSigRef.current = {
      videoId,
      title: normTitle,
      artist: normArtist,
      duration,
      durationRefetchedFor: null,
    };
    if (lyricsWaitTimerRef.current !== null) {
      window.clearTimeout(lyricsWaitTimerRef.current);
      lyricsWaitTimerRef.current = null;
    }

    setLyricsLoading(true);
    setLiveLyrics(EMPTY_LYRICS);
    setCandidateInfo({ count: 0, currentIndex: 0 });
    setProviderLabel("Syncing...");
    setDurationMismatchSec(0);
    setMatchInfo(null);
    activeIndicesRef.current = { line: -1, word: -1 };
    setActiveIndices({ line: -1, word: -1 });

    if (duration > 0) {
      runFetch(duration, seq);
    } else {
      lyricsWaitTimerRef.current = window.setTimeout(() => {
        lyricsWaitTimerRef.current = null;
        if (lyricsRequestSeqRef.current === seq) {
          const settledDur = liveDurationRef.current;
          if (lastFetchedSigRef.current && lastFetchedSigRef.current.videoId === videoId) {
            lastFetchedSigRef.current.duration = settledDur;
          }
          runFetch(settledDur, seq);
        }
      }, 600);
    }
  }, [
    isDemoMode,
    livePlayback.videoId,
    livePlayback.title,
    livePlayback.artist,
    livePlayback.album,
    livePlayback.duration,
  ]);

  useEffect(() => {
    return () => {
      if (lyricsWaitTimerRef.current !== null) {
        window.clearTimeout(lyricsWaitTimerRef.current);
      }
    };
  }, []);

  // Extract album-art palette whenever artworkUrl changes (stale-request safe)
  useEffect(() => {
    if (isDemoMode) return;
    let cancelled = false;

    if (!livePlayback.artworkUrl) {
      setAlbumPalette(FALLBACK_PALETTE);
      return;
    }

    void extractAlbumPalette(livePlayback.artworkUrl).then((palette) => {
      if (!cancelled) {
        setAlbumPalette(palette);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isDemoMode, livePlayback.artworkUrl]);

  const getCurrentTime = useCallback((offsetOverride?: number): number => {
    const offset = offsetOverride ?? syncOffsetRef.current;
    if (demoModeRef.current) {
      const elapsed = demoPlayingRef.current
        ? (performance.now() - demoAnchorPerfRef.current) / 1000
        : 0;
      const base = demoAnchorTimeRef.current + elapsed;
      const total = DEMO_PLAYBACK.duration;
      if (base >= total) {
        demoAnchorTimeRef.current = 0;
        demoAnchorPerfRef.current = performance.now();
        return Math.max(0, Math.min(total, offset));
      }
      return Math.max(0, Math.min(total, base + offset));
    }
    return syncClock.getCurrentTime(offset);
  }, []);

  // Sync event-driven stageTime on metadata/state/offset changes.
  useEffect(() => {
    const now = getCurrentTime();
    lastStageTimeRef.current = now;
    lastStagePerfRef.current = performance.now();
    setStageTime(now);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activePlayback.videoId,
    activePlayback.isPlaying,
    settings.syncOffsetSec,
    trackOffsetSec,
    isDemoMode,
  ]);

  // Zero-re-render active line/word index resolution loop
  useEffect(() => {
    let rafId = 0;

    const tick = () => {
      const perfNow = performance.now();
      const now = getCurrentTime();
      const resolved = resolveActiveIndices(activeLinesRef.current, now);
      const indexChanged =
        resolved.activeLineIndex !== activeIndicesRef.current.line ||
        resolved.activeWordIndex !== activeIndicesRef.current.word;

      // Expected monotonic progression check catches seeks during instrumental gaps.
      const expected = activePlayingRef.current
        ? lastStageTimeRef.current + (perfNow - lastStagePerfRef.current) / 1000
        : lastStageTimeRef.current;
      const jumped = Math.abs(now - expected) > 0.35;

      if (indexChanged) {
        activeIndicesRef.current = {
          line: resolved.activeLineIndex,
          word: resolved.activeWordIndex,
        };
        setActiveIndices({
          line: resolved.activeLineIndex,
          word: resolved.activeWordIndex,
        });
        lastStageTimeRef.current = now;
        lastStagePerfRef.current = perfNow;
        setStageTime(now);
        if (
          activePlayingRef.current &&
          resolved.activeLineIndex >= 0 &&
          resolved.activeWordIndex >= 0
        ) {
          setPulseTrigger((prev) => prev + 1);
        }
      } else if (jumped) {
        lastStageTimeRef.current = now;
        lastStagePerfRef.current = perfNow;
        setStageTime(now);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [getCurrentTime]);

  const handleTogglePlay = useCallback(() => {
    if (demoModeRef.current) {
      const now = performance.now();
      if (demoPlayingRef.current) {
        demoAnchorTimeRef.current = Math.min(
          DEMO_PLAYBACK.duration,
          demoAnchorTimeRef.current + (now - demoAnchorPerfRef.current) / 1000,
        );
        setDemoIsPlaying(false);
      } else {
        demoAnchorPerfRef.current = now;
        setDemoIsPlaying(true);
      }
      return;
    }
    void sendPlaybackCommand({ type: "togglePlay" }).catch(() => {});
  }, []);

  const handlePrev = useCallback(() => {
    if (demoModeRef.current) {
      demoAnchorTimeRef.current = 0;
      demoAnchorPerfRef.current = performance.now();
      return;
    }
    void sendPlaybackCommand({ type: "prev" }).catch(() => {});
  }, []);

  const handleNext = useCallback(() => {
    if (demoModeRef.current) {
      demoAnchorTimeRef.current = Math.min(
        DEMO_PLAYBACK.duration - 0.5,
        demoAnchorTimeRef.current +
          (demoPlayingRef.current
            ? (performance.now() - demoAnchorPerfRef.current) / 1000
            : 0) +
          5,
      );
      demoAnchorPerfRef.current = performance.now();
      return;
    }
    void sendPlaybackCommand({ type: "next" }).catch(() => {});
  }, []);

  const handleSeek = useCallback((time: number) => {
    if (demoModeRef.current) {
      demoAnchorTimeRef.current = Math.max(0, Math.min(DEMO_PLAYBACK.duration, time));
      demoAnchorPerfRef.current = performance.now();
      return;
    }
    void sendPlaybackCommand({ type: "seek", time }).catch(() => {});
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    if (!isTauriRuntime()) {
      setIsFullscreen((prev) => !prev);
      return;
    }
    const win = getCurrentWindow();
    void win
      .isFullscreen()
      .then((current) => {
        const next = !current;
        return win.setFullscreen(next).then(() => setIsFullscreen(next));
      })
      .catch(() => {});
  }, []);

  const handleToggleAlwaysOnTop = useCallback((next: boolean) => {
    setSettings((prev) => ({ ...prev, alwaysOnTop: next }));
    if (!isTauriRuntime()) return;
    void getCurrentWindow()
      .setAlwaysOnTop(next)
      .catch(() => {});
  }, []);

  const handleMinimize = useCallback(() => {
    if (!isTauriRuntime()) return;
    void getCurrentWindow()
      .minimize()
      .catch(() => {});
  }, []);

  const handleChangeTrackOffset = useCallback(
    (nextOffset: number) => {
      const rounded = roundOffset(nextOffset, -5.0, 5.0);
      setTrackOffsetSec(rounded);
      if (activeVideoId) {
        setTrackOffset(activeVideoId, rounded);
      }
    },
    [activeVideoId],
  );

  const handleCycleAltSync = useCallback(() => {
    if (!activeVideoId) return;
    const seq = lyricsRequestSeqRef.current;
    void cycleLyricsCandidate(activeVideoId, liveDurationRef.current).then(
      (updated) => {
        if (updated && lyricsRequestSeqRef.current === seq) {
          setLiveLyrics(updated);
          setCandidateInfo(getLyricsCandidateInfo(activeVideoId));
          setProviderLabel(getLyricsProviderLabel(activeVideoId));
          setDurationMismatchSec(getDurationMismatchSec(activeVideoId));
          setMatchInfo(getLyricsMatchInfo(activeVideoId));
          activeIndicesRef.current = { line: -1, word: -1 };
          setActiveIndices({ line: -1, word: -1 });
        }
      },
    );
  }, [activeVideoId]);

  const handleRetryLyrics = useCallback(() => {
    if (!activeVideoId || !livePlayback.title.trim()) return;
    clearLyricsCacheForTrack(activeVideoId);
    const seq = (lyricsRequestSeqRef.current += 1);
    setLyricsLoading(true);
    setProviderLabel("Syncing...");
    setDurationMismatchSec(0);
    setMatchInfo(null);
    void fetchLyricsForTrack(
      activeVideoId,
      livePlayback.title,
      livePlayback.artist,
      liveDurationRef.current,
      livePlayback.album,
    ).then((result) => {
      if (lyricsRequestSeqRef.current === seq) {
        setLiveLyrics(result);
        setCandidateInfo(getLyricsCandidateInfo(activeVideoId));
        setProviderLabel(getLyricsProviderLabel(activeVideoId));
        setDurationMismatchSec(getDurationMismatchSec(activeVideoId));
        setMatchInfo(getLyricsMatchInfo(activeVideoId));
        setLyricsLoading(false);
      }
    });
  }, [activeVideoId, livePlayback.title, livePlayback.artist, livePlayback.album]);

  const handleClose = useCallback(() => {
    if (!isTauriRuntime()) return;
    void getCurrentWindow()
      .close()
      .catch(() => {});
  }, []);

  // Global keyboard shortcuts (ignore input/textarea/select focus)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        return;
      }

      if (event.code === "Space") {
        event.preventDefault();
        handleTogglePlay();
      } else if (event.key === "F11") {
        event.preventDefault();
        handleToggleFullscreen();
      } else if (event.key === "Escape") {
        if (isSettingsOpen) {
          event.preventDefault();
          setIsSettingsOpen(false);
        } else if (isFullscreen) {
          event.preventDefault();
          if (isTauriRuntime()) {
            void getCurrentWindow()
              .setFullscreen(false)
              .then(() => setIsFullscreen(false))
              .catch(() => {});
          } else {
            setIsFullscreen(false);
          }
        }
      } else if (event.key === "[") {
        event.preventDefault();
        if (activeVideoId) {
          handleChangeTrackOffset(trackOffsetSec - 0.1);
        }
      } else if (event.key === "]") {
        event.preventDefault();
        if (activeVideoId) {
          handleChangeTrackOffset(trackOffsetSec + 0.1);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    handleTogglePlay,
    handleToggleFullscreen,
    handleChangeTrackOffset,
    activeVideoId,
    trackOffsetSec,
    isSettingsOpen,
    isFullscreen,
  ]);

  const lyricsStatusLabel =
    lyricsLoading && !isDemoMode
      ? "Syncing lyrics..."
      : activeLyrics.isInstrumental
        ? "INSTRUMENTAL"
        : !activePlayback.title
          ? "Play a song on YouTube Music or enable Demo Mode in Settings"
          : undefined;

  return (
    <main
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        backgroundColor: "#000000",
        overflow: "hidden",
      }}
    >
      {/* 1. Modular Style Stage Router */}
      <StyleStage
        videoId={activePlayback.videoId}
        currentTime={stageTime}
        isPlaying={activePlayback.isPlaying}
        lines={activeLyrics.lines}
        activeLineIndex={activeIndices.line}
        activeWordIndex={activeIndices.word}
        palette={effectivePalette}
        settings={settings}
        lyricsStatusLabel={lyricsStatusLabel}
        isWaitingForTrack={!activePlayback.title}
      />

      {/* 2. Revolving Screen-Perimeter Neon Border */}
      <NeonBorder
        settings={settings.border}
        palette={effectivePalette}
        isPlaying={activePlayback.isPlaying}
        pulseTrigger={pulseTrigger}
      />

      {/* 3. Auto-Hiding Dynamic Island Pill + Top-Right Window Controls */}
      <DynamicIsland
        playback={activePlayback}
        isDemoMode={isDemoMode}
        palette={effectivePalette}
        settings={settings}
        trackOffsetSec={trackOffsetSec}
        candidateInfo={isDemoMode ? { count: 0, currentIndex: 0 } : candidateInfo}
        isSettingsOpen={isSettingsOpen}
        isFullscreen={isFullscreen}
        getCurrentTime={getCurrentTime}
        onTogglePlay={handleTogglePlay}
        onPrev={handlePrev}
        onNext={handleNext}
        onSeek={handleSeek}
        onChangeStyle={(activeStyle) =>
          setSettings((prev) => ({ ...prev, activeStyle }))
        }
        onChangeTrackOffset={handleChangeTrackOffset}
        onCycleAltSync={handleCycleAltSync}
        onToggleSettings={() => setIsSettingsOpen((prev) => !prev)}
        onMinimize={handleMinimize}
        onToggleFullscreen={handleToggleFullscreen}
        onClose={handleClose}
      />

      {/* 4. Non-Blocking Translucent Settings Popover */}
      {isSettingsOpen && (
        <SettingsPanel
          settings={settings}
          trackOffsetSec={trackOffsetSec}
          hasActiveLiveTrack={Boolean(activeVideoId)}
          candidateInfo={isDemoMode ? { count: 0, currentIndex: 0 } : candidateInfo}
          providerLabel={isDemoMode ? "Demo" : providerLabel}
          durationMismatchSec={isDemoMode ? 0 : durationMismatchSec}
          matchInfo={isDemoMode ? null : matchInfo}
          albumPalette={baseAlbumPalette}
          effectivePalette={effectivePalette}
          connectionStatus={livePlayback.connectionStatus}
          isFullscreen={isFullscreen}
          onUpdateSettings={(updater) => setSettings(updater)}
          onChangeTrackOffset={handleChangeTrackOffset}
          onCycleAltSync={handleCycleAltSync}
          onRetryLyrics={handleRetryLyrics}
          onToggleFullscreen={handleToggleFullscreen}
          onToggleAlwaysOnTop={handleToggleAlwaysOnTop}
          onClose={() => setIsSettingsOpen(false)}
        />
      )}
    </main>
  );
}

export default App;
