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
  getDurationDeltaSec,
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
  STYLE_OPTIONS,
} from "./core/settingsStore";
import {
  sendPlaybackCommand,
  syncClock,
  usePlaybackSync,
} from "./core/syncClock";
import { AlbumArtView } from "./shell/AlbumArtView";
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
  const [viewMode, setViewMode] = useState<"lyrics" | "album-art">("lyrics");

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
  const [durationDeltaSec, setDurationDeltaSec] = useState<number | null>(null);
  const [introHintDismissedFor, setIntroHintDismissedFor] = useState<string | null>(null);
  const [matchInfo, setMatchInfo] = useState<LyricsMatchInfo | null>(null);
  const [albumPalette, setAlbumPalette] = useState<AccentPalette>(FALLBACK_PALETTE);
  const [activeIndices, setActiveIndices] = useState<{ line: number; word: number }>({
    line: -1,
    word: -1,
  });
  const [stageTime, setStageTime] = useState(0);
  const [touchWakeSignal, setTouchWakeSignal] = useState(0);
  const touchStartRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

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
    : roundOffset(settings.syncOffsetSec + trackOffsetSec, -27.0, 27.0);
  const activeLyrics = isDemoMode ? DEMO_LYRICS : liveLyrics;
  const baseAlbumPalette = isDemoMode ? DEMO_PALETTE : albumPalette;
  const effectivePalette = resolveEffectivePalette(settings, baseAlbumPalette);

  demoModeRef.current = isDemoMode;
  demoPlayingRef.current = demoIsPlaying;
  syncOffsetRef.current = effectiveOffsetSec;
  activeLinesRef.current = activeLyrics.lines;
  activePlayingRef.current = activePlayback.isPlaying;

  // Randomize style automatically when the next song starts playing while Random is ON
  const randomStyleRef = useRef(settings.randomStyle);
  randomStyleRef.current = settings.randomStyle;
  const lastRandomVideoIdRef = useRef<string | null>(activeVideoId);

  const pickNextRandomStyle = useCallback((currentStyle: VybrSettings["activeStyle"]) => {
    const candidates = STYLE_OPTIONS.filter((s) => s.id !== currentStyle);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    return chosen ? chosen.id : currentStyle;
  }, []);

  useEffect(() => {
    if (!activeVideoId) return;
    if (lastRandomVideoIdRef.current === activeVideoId) return;
    const hadPreviousTrack = lastRandomVideoIdRef.current !== null;
    lastRandomVideoIdRef.current = activeVideoId;

    if (hadPreviousTrack && randomStyleRef.current) {
      setSettings((prev) => ({
        ...prev,
        activeStyle: pickNextRandomStyle(prev.activeStyle),
      }));
    }
  }, [activeVideoId, pickNextRandomStyle]);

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
            setDurationDeltaSec(getDurationDeltaSec(videoId));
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

  // Zero-re-render active line/word index resolution loop (halts cleanly when paused)
  useEffect(() => {
    let rafId: number | null = null;
    let alive = true;

    const runSyncOnce = () => {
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
      } else if (jumped) {
        lastStageTimeRef.current = now;
        lastStagePerfRef.current = perfNow;
        setStageTime(now);
      }
    };

    const tick = () => {
      rafId = null;
      if (!alive) return;
      runSyncOnce();
      if (activePlayingRef.current && document.visibilityState !== "hidden") {
        rafId = requestAnimationFrame(tick);
      }
    };

    // Always run one immediate pass (handles pause, seek, offset nudge, lyrics load, candidate switch)
    runSyncOnce();

    if (activePlayback.isPlaying && document.visibilityState !== "hidden") {
      rafId = requestAnimationFrame(tick);
    }

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      } else if (alive) {
        runSyncOnce();
        if (activePlayingRef.current && rafId === null) {
          rafId = requestAnimationFrame(tick);
        }
      }
    };

    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      alive = false;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [
    getCurrentTime,
    activePlayback.isPlaying,
    activePlayback.videoId,
    activePlayback.currentTime,
    activeLyrics,
    settings.syncOffsetSec,
    trackOffsetSec,
  ]);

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
      const rounded = roundOffset(nextOffset, -25.0, 25.0);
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

  // Touch tap-to-wake for Dynamic Island (drag >= 10px ignored so Particle Morph never fights HUD)
  const handleStagePointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "touch") return;
    const target = event.target as Element | null;
    if (target?.closest('[data-hud="true"]')) {
      touchStartRef.current.active = false;
      return;
    }
    touchStartRef.current = {
      x: event.clientX,
      y: event.clientY,
      active: true,
    };
  }, []);

  const handleStagePointerUp = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "touch" || !touchStartRef.current.active) return;
    const dx = event.clientX - touchStartRef.current.x;
    const dy = event.clientY - touchStartRef.current.y;
    touchStartRef.current.active = false;
    if (Math.hypot(dx, dy) < 10) {
      setTouchWakeSignal((prev) => prev + 1);
    }
  }, []);

  const handleStagePointerCancel = useCallback(() => {
    touchStartRef.current.active = false;
  }, []);

  // 1-tap "Sync to First Line": aligns lines[0].startTime to the current speaker audio position
  const handleSyncToFirstLine = useCallback(() => {
    if (isDemoMode || !activeVideoId) return;
    const firstLine = activeLinesRef.current[0];
    if (!firstLine) return;
    // Verified sign convention from syncClock.ts: shifted = raw + offset
    // So raw + effectiveOffset = firstLine.startTime => trackOffset = firstLine.startTime - raw - globalOffset
    const rawTime = syncClock.getCurrentTime(0);
    const nextOffset = roundOffset(
      firstLine.startTime - rawTime - settings.syncOffsetSec,
      -25.0,
      25.0,
    );
    handleChangeTrackOffset(nextOffset);
    setIntroHintDismissedFor(activeVideoId);
  }, [activeVideoId, handleChangeTrackOffset, isDemoMode, settings.syncOffsetSec]);

  // Compute verified caption onset delta when extension supplies firstVocalSec
  const firstVocalSec =
    !isDemoMode &&
    typeof livePlayback.firstVocalSec === "number" &&
    Number.isFinite(livePlayback.firstVocalSec)
      ? livePlayback.firstVocalSec
      : null;

  const captionDeltaSec =
    firstVocalSec !== null && activeLyrics.lines.length > 0 && trackOffsetSec === 0
      ? (() => {
          const d =
            Math.round((firstVocalSec - activeLyrics.lines[0].startTime) * 10) / 10;
          return Math.abs(d) >= 2.0 && Math.abs(d) <= 25.0 ? d : null;
        })()
      : null;

  const showCaptionHint =
    !isDemoMode &&
    Boolean(activeVideoId) &&
    firstVocalSec !== null &&
    captionDeltaSec !== null &&
    trackOffsetSec === 0 &&
    introHintDismissedFor !== activeVideoId;

  // Auto-dismiss Video Intro / Caption Align hint pill after 8s
  const showIntroHint =
    !showCaptionHint &&
    !isDemoMode &&
    Boolean(activeVideoId) &&
    durationDeltaSec !== null &&
    durationDeltaSec >= 3.5 &&
    trackOffsetSec === 0 &&
    introHintDismissedFor !== activeVideoId;

  const showAnyHint = showCaptionHint || showIntroHint;

  useEffect(() => {
    if (!showAnyHint || !activeVideoId) return;
    const id = window.setTimeout(() => {
      setIntroHintDismissedFor(activeVideoId);
    }, 8000);
    return () => window.clearTimeout(id);
  }, [showAnyHint, activeVideoId]);

  const formatHintTime = (sec: number): string => {
    const s = Math.max(0, Math.round(sec));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  };

  // Global keyboard shortcuts (strictly isolated from modifiers, inputs, and open Settings)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }

      if (event.key === "Escape") {
        if (isSettingsOpen) {
          event.preventDefault();
          setIsSettingsOpen(false);
        } else if (viewMode === "album-art") {
          event.preventDefault();
          setViewMode("lyrics");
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
        return;
      }

      // Only handle playback/style shortcuts while SettingsPanel is closed.
      if (isSettingsOpen) {
        return;
      }

      if (event.shiftKey && (event.key === "s" || event.key === "S")) {
        event.preventDefault();
        handleSyncToFirstLine();
        return;
      }

      if (event.code === "Space") {
        event.preventDefault();
        handleTogglePlay();
      } else if (event.key === "a" || event.key === "A") {
        event.preventDefault();
        setViewMode((prev) => (prev === "lyrics" ? "album-art" : "lyrics"));
      } else if (event.key === "ArrowRight" || event.key === "]") {
        event.preventDefault();
        setSettings((prev) => {
          const idx = Math.max(
            0,
            STYLE_OPTIONS.findIndex((s) => s.id === prev.activeStyle),
          );
          const next = STYLE_OPTIONS[(idx + 1) % STYLE_OPTIONS.length].id;
          return { ...prev, activeStyle: next };
        });
      } else if (event.key === "ArrowLeft" || event.key === "[") {
        event.preventDefault();
        setSettings((prev) => {
          const idx = Math.max(
            0,
            STYLE_OPTIONS.findIndex((s) => s.id === prev.activeStyle),
          );
          const next =
            STYLE_OPTIONS[(idx - 1 + STYLE_OPTIONS.length) % STYLE_OPTIONS.length].id;
          return { ...prev, activeStyle: next };
        });
      } else if (event.key === "s" || event.key === "S" || event.key === ",") {
        event.preventDefault();
        setIsSettingsOpen(true);
      } else if (event.key === "F11") {
        event.preventDefault();
        handleToggleFullscreen();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleTogglePlay, handleToggleFullscreen, handleSyncToFirstLine, isSettingsOpen, isFullscreen, viewMode]);

  const isPhraseStart =
    activeIndices.line >= 0 &&
    activeIndices.line < activeLyrics.lines.length &&
    activeIndices.word === 0 &&
    (activeIndices.line === 0 ||
      activeLyrics.lines[activeIndices.line].isPhraseBreakBefore === true);
  const pulseTrigger =
    activeIndices.line >= 0 && activeIndices.word >= 0
      ? `${activeIndices.line}:${activeIndices.word}`
      : "";
  const canSkip =
    isDemoMode || livePlayback.connectionStatus === "active";

  const isSyncingLyrics =
    lyricsLoading && !isDemoMode && Boolean(activePlayback.title);

  // Detect large instrumental gaps (intro >= 5s, mid-song break >= 5s, outro >= 6s)
  const isInstrumentalGap = (() => {
    if (viewMode !== "lyrics" || isSyncingLyrics) return false;
    const lines = activeLyrics.lines;
    if (lines.length === 0 || activeIndices.line !== -1) return false;

    let prevLine = null;
    let nextLine = null;
    for (let i = 0; i < lines.length; i += 1) {
      if (lines[i].endTime <= stageTime) {
        prevLine = lines[i];
      } else if (lines[i].startTime > stageTime) {
        nextLine = lines[i];
        break;
      }
    }

    // Intro instrumental gap before first lyric
    if (!prevLine && nextLine) {
      return nextLine.startTime >= 5.0 && stageTime < nextLine.startTime - 0.35;
    }
    // Mid-song instrumental break
    if (prevLine && nextLine) {
      const gap = nextLine.startTime - prevLine.endTime;
      return (
        gap >= 5.0 &&
        stageTime >= prevLine.endTime + 0.6 &&
        stageTime <= nextLine.startTime - 0.35
      );
    }
    // Outro instrumental tail
    if (prevLine && !nextLine && activePlayback.duration > 0) {
      return (
        activePlayback.duration - prevLine.endTime >= 6.0 &&
        stageTime >= prevLine.endTime + 1.0
      );
    }
    return false;
  })();

  const showAlbumArtOverlay = isInstrumentalGap || isSyncingLyrics;

  const lyricsStatusLabel =
    lyricsLoading && !isDemoMode
      ? "Syncing lyrics..."
      : activeLyrics.isInstrumental
        ? "INSTRUMENTAL"
        : !activePlayback.title
          ? "Play a song on YouTube Music or enable Demo Mode in Settings"
          : undefined;

  const sharedAlbumArtProps = {
    playback: activePlayback,
    palette: effectivePalette,
    isPlaying: activePlayback.isPlaying,
    isSettingsOpen,
    canSkip,
    isDemoMode,
    connectionStatus: livePlayback.connectionStatus,
    borderMode: settings.borderMode,
    artworkStyle: settings.artworkStyle,
    microdotsMode: settings.microdotsMode,
    pulseTrigger,
    onTogglePlay: handleTogglePlay,
    onPrev: handlePrev,
    onNext: handleNext,
    onPrevStyle: () =>
      setSettings((prev) => {
        const idx = Math.max(
          0,
          STYLE_OPTIONS.findIndex((s) => s.id === prev.activeStyle),
        );
        const next =
          STYLE_OPTIONS[(idx - 1 + STYLE_OPTIONS.length) % STYLE_OPTIONS.length].id;
        return { ...prev, activeStyle: next };
      }),
    onNextStyle: () =>
      setSettings((prev) => {
        const idx = Math.max(
          0,
          STYLE_OPTIONS.findIndex((s) => s.id === prev.activeStyle),
        );
        const next = STYLE_OPTIONS[(idx + 1) % STYLE_OPTIONS.length].id;
        return { ...prev, activeStyle: next };
      }),
    onCycleBorderMode: () =>
      setSettings((prev) => ({
        ...prev,
        borderMode:
          prev.borderMode === "comet"
            ? "dual"
            : prev.borderMode === "dual"
              ? "off"
              : "comet",
      })),
    onToggleDemoMode: () =>
      setSettings((prev) => ({ ...prev, demoMode: !prev.demoMode })),
    onReturnToLyrics: () => setViewMode("lyrics"),
    onOpenSettings: () => setIsSettingsOpen(true),
  };

  return (
    <main className="vybr-app-root">
      {/* 1. Single-Screen View with smooth slide transitions during large instrumental gaps */}
      {viewMode === "lyrics" ? (
        <>
          {/* Lyrics Layer — slides smoothly in from bottom when lyrics resume */}
          <div
            className="vybr-stage-root"
            style={{
              position: "fixed",
              inset: 0,
              transform: showAlbumArtOverlay
                ? "translate3d(0, 100%, 0)"
                : "translate3d(0, 0, 0)",
              opacity: showAlbumArtOverlay ? 0 : 1,
              transition:
                "transform 620ms cubic-bezier(0.22, 1, 0.36, 1), opacity 420ms ease",
              pointerEvents: showAlbumArtOverlay ? "none" : "auto",
            }}
            onPointerDown={handleStagePointerDown}
            onPointerUp={handleStagePointerUp}
            onPointerCancel={handleStagePointerCancel}
          >
            {!showAlbumArtOverlay && (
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
                trackTitle={activePlayback.title}
                trackArtist={activePlayback.artist}
                trackDuration={activePlayback.duration}
                trackArtworkUrl={activePlayback.artworkUrl}
              />
            )}
          </div>

          {/* Album Art Layer — slides smoothly out through the top when lyrics resume */}
          <div
            style={{
              position: "fixed",
              inset: 0,
              zIndex: showAlbumArtOverlay ? 11 : 9,
              transform: showAlbumArtOverlay
                ? "translate3d(0, 0, 0)"
                : "translate3d(0, -100%, 0)",
              opacity: showAlbumArtOverlay ? 1 : 0,
              transition:
                "transform 620ms cubic-bezier(0.22, 1, 0.36, 1), opacity 420ms ease",
              pointerEvents: showAlbumArtOverlay ? "auto" : "none",
            }}
          >
            <AlbumArtView {...sharedAlbumArtProps} />
          </div>
        </>
      ) : (
        <AlbumArtView {...sharedAlbumArtProps} />
      )}

      {/* 2. Lumn 2-Layer Asymmetric Screen-Perimeter Neon Border */}
      <NeonBorder
        settings={settings}
        palette={effectivePalette}
        isPlaying={activePlayback.isPlaying}
        pulseTrigger={pulseTrigger}
        trackKey={activePlayback.videoId}
        isPhraseStart={isPhraseStart}
      />

      {/* 3. Auto-Hiding Frosted Liquid Glass Dynamic Island Pill */}
      <DynamicIsland
        playback={activePlayback}
        isDemoMode={isDemoMode}
        palette={effectivePalette}
        settings={settings}
        trackOffsetSec={trackOffsetSec}
        candidateInfo={isDemoMode ? { count: 0, currentIndex: 0 } : candidateInfo}
        isSettingsOpen={isSettingsOpen}
        isFullscreen={isFullscreen}
        viewMode={viewMode}
        touchWakeSignal={touchWakeSignal}
        getCurrentTime={getCurrentTime}
        onToggleAlbumArt={() =>
          setViewMode((prev) => (prev === "lyrics" ? "album-art" : "lyrics"))
        }
        onTogglePlay={handleTogglePlay}
        onPrev={handlePrev}
        onNext={handleNext}
        onSeek={handleSeek}
        onChangeStyle={(activeStyle) =>
          setSettings((prev) => ({ ...prev, activeStyle, randomStyle: false }))
        }
        onToggleRandomStyle={() =>
          setSettings((prev) => {
            const nextRandom = !prev.randomStyle;
            return {
              ...prev,
              randomStyle: nextRandom,
              activeStyle: nextRandom
                ? pickNextRandomStyle(prev.activeStyle)
                : prev.activeStyle,
            };
          })
        }
        onTogglePinStyle={(styleId) =>
          setSettings((prev) => {
            const exists = prev.pinnedStyles.includes(styleId);
            return {
              ...prev,
              pinnedStyles: exists
                ? prev.pinnedStyles.filter((s) => s !== styleId)
                : [...prev.pinnedStyles, styleId],
            };
          })
        }
        onSelectArtworkStyle={(artworkStyle) =>
          setSettings((prev) => ({ ...prev, artworkStyle }))
        }
        onSelectMicrodotsMode={(microdotsMode) =>
          setSettings((prev) => ({ ...prev, microdotsMode }))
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
          viewMode={viewMode}
          onToggleViewMode={() =>
            setViewMode((prev) => (prev === "lyrics" ? "album-art" : "lyrics"))
          }
          onUpdateSettings={(updater) => setSettings(updater)}
          onChangeTrackOffset={handleChangeTrackOffset}
          onCycleAltSync={handleCycleAltSync}
          onRetryLyrics={handleRetryLyrics}
          onToggleFullscreen={handleToggleFullscreen}
          onToggleAlwaysOnTop={handleToggleAlwaysOnTop}
          onClose={() => setIsSettingsOpen(false)}
        />
      )}
      {/* 5. Dismissible Caption Align / Video Intro Hint Pill */}
      {showAnyHint && activeVideoId && (
        <div
          data-hud="true"
          style={{
            position: "fixed",
            bottom: "calc(var(--safe-bottom, 0px) + 24px)",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 35,
            display: "inline-flex",
            alignItems: "center",
            gap: "10px",
            padding: "7px 10px 7px 14px",
            borderRadius: "999px",
            background: "rgba(28, 28, 32, 0.92)",
            border: "1px solid rgba(255, 255, 255, 0.14)",
            boxShadow: "0 10px 28px rgba(0, 0, 0, 0.55)",
            color: "rgba(255, 255, 255, 0.9)",
            fontSize: "12px",
            whiteSpace: "nowrap",
            maxWidth: "calc(100vw - 24px)",
            overflowX: "auto",
          }}
        >
          {showCaptionHint && firstVocalSec !== null && captionDeltaSec !== null ? (
            <>
              <span style={{ opacity: 0.78 }}>
                Vocals start at {formatHintTime(firstVocalSec)}
              </span>
              <button
                type="button"
                onClick={() => {
                  // Verified sign convention: shifted = raw + offset
                  // If firstVocalSec=14s and lines[0].startTime=4s -> captionDelta=+10 -> offset=-10 delays lyrics to 14s
                  handleChangeTrackOffset(-captionDeltaSec);
                  setIntroHintDismissedFor(activeVideoId);
                }}
                style={{
                  border: "1px solid rgba(255,255,255,0.18)",
                  borderRadius: "999px",
                  background: "rgba(255,255,255,0.14)",
                  color: "#fff",
                  fontSize: "11px",
                  fontWeight: 600,
                  padding: "4px 10px",
                  cursor: "pointer",
                }}
              >
                Align Lyrics ({captionDeltaSec > 0 ? "-" : "+"}
                {Math.abs(captionDeltaSec).toFixed(1)}s)
              </button>
            </>
          ) : (
            durationDeltaSec !== null && (
              <>
                <span style={{ opacity: 0.78 }}>
                  Video is +{Math.round(durationDeltaSec)}s longer
                </span>
                <button
                  type="button"
                  onClick={() => {
                    // Verified sign convention: negative offset delays lyrics
                    handleChangeTrackOffset(-durationDeltaSec);
                    setIntroHintDismissedFor(activeVideoId);
                  }}
                  style={{
                    border: "1px solid rgba(255,255,255,0.18)",
                    borderRadius: "999px",
                    background: "rgba(255,255,255,0.14)",
                    color: "#fff",
                    fontSize: "11px",
                    fontWeight: 600,
                    padding: "4px 10px",
                    cursor: "pointer",
                  }}
                >
                  Delay Lyrics {Math.round(durationDeltaSec)}s
                </button>
                <button
                  type="button"
                  onClick={handleSyncToFirstLine}
                  style={{
                    border: "1px solid rgba(255,255,255,0.14)",
                    borderRadius: "999px",
                    background: "rgba(255,255,255,0.08)",
                    color: "rgba(255,255,255,0.92)",
                    fontSize: "11px",
                    fontWeight: 600,
                    padding: "4px 10px",
                    cursor: "pointer",
                  }}
                >
                  Sync on 1st Vocal
                </button>
              </>
            )
          )}
          <button
            type="button"
            aria-label="Dismiss hint"
            onClick={() => setIntroHintDismissedFor(activeVideoId)}
            style={{
              border: "none",
              background: "transparent",
              color: "rgba(255,255,255,0.55)",
              fontSize: "15px",
              lineHeight: 1,
              cursor: "pointer",
              padding: "0 4px",
            }}
          >
            ×
          </button>
        </div>
      )}
    </main>
  );
}

export default App;
