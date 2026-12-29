import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { HostStatusCard } from "./components/HostStatusCard";
import { computeInstrumentalGap } from "./components/InstrumentalBreak";
import { detectChorusLines } from "./core/chorusDetector";
import {
  applyPaletteCssVars,
  extractAlbumPalette,
  FALLBACK_PALETTE,
} from "./core/colorExtractor";
import { captureLyricPoster } from "./core/posterSnapshot";
import { normalizeTrackKey, recordRecentTrack } from "./core/recentTracks";
import {
  clearAllTrackStyleLocks,
  getTrackStyleLock,
  getTrackStyleLockCount,
  removeTrackStyleLock,
  setTrackStyleLock,
} from "./core/trackStyleLocks";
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
import { detectSyncQuality, pickSmartStyle } from "./core/smartStylePicker";
import { isTauriRuntime, subscribeHostLink } from "./core/transport";
import { preloadBundledFonts } from "./styles/fontRegistry";
import { AlbumArtView } from "./shell/AlbumArtView";
import { DynamicIsland } from "./shell/DynamicIsland";
import { NeonBorder } from "./shell/NeonBorder";
import { SettingsPanel } from "./shell/SettingsPanel";
import { StudioDock, type StudioViewMode } from "./shell/StudioDock";
import { StyleSelector } from "./shell/StyleSelector";
import { StyleStage } from "./styles/StyleStage";
import type {
  AccentPalette,
  AutoStyleMode,
  LyricsData,
  StyleId,
  VybrSettings,
} from "./types/vybr";

interface LanStatus {
  running: boolean;
  lanIp: string;
  port: number;
  url: string;
  connectedClients: number;
  hostRenderEnabled: boolean;
}

const DEFAULT_LAN_STATUS: LanStatus = {
  running: false,
  lanIp: "",
  port: 47292,
  url: "",
  connectedClients: 0,
  hostRenderEnabled: true,
};

const EMPTY_LYRICS: LyricsData = {
  videoId: "",
  source: "none",
  isWordSynced: false,
  wasTransliterated: false,
  lines: [],
};

const EMPTY_CANDIDATE_INFO = { count: 0, currentIndex: 0 };

interface VybrStageAppProps {
  lanRunning: boolean;
  lanUrl: string;
  onStartLanHost?: () => void;
  onStopLanHost?: () => void;
}

function VybrStageApp({
  lanRunning,
  lanUrl,
  onStartLanHost,
  onStopLanHost,
}: VybrStageAppProps) {
  const livePlayback = usePlaybackSync();
  const [hostLinkConnected, setHostLinkConnected] = useState(true);

  useEffect(() => {
    preloadBundledFonts();
  }, []);

  useEffect(() => {
    if (isTauriRuntime()) return;
    return subscribeHostLink(setHostLinkConnected);
  }, []);

  useEffect(() => {
    if (isTauriRuntime()) return;
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const [settings, setSettings] = useState<VybrSettings>(() => loadSettings());
  const [renderedStyle, setRenderedStyle] = useState<StyleId>(settings.activeStyle);
  const [transitionPhase, setTransitionPhase] = useState<"idle" | "out" | "in">("idle");
  const transitionPhaseRef = useRef<"idle" | "out" | "in">("idle");
  transitionPhaseRef.current = transitionPhase;
  const transitionOutTimerRef = useRef<number | null>(null);
  const transitionInTimerRef = useRef<number | null>(null);
  const transitionRafRef = useRef<number | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isStylesOpen, setIsStylesOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [viewMode, setViewMode] = useState<StudioViewMode>("lyrics");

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
  const [isCapturingPoster, setIsCapturingPoster] = useState(false);
  const [posterFlash, setPosterFlash] = useState(false);
  const [posterToast, setPosterToast] = useState<string | null>(null);
  const appRootRef = useRef<HTMLElement | null>(null);
  const isCapturingPosterRef = useRef(false);
  const posterFlashTimerRef = useRef<number | null>(null);
  const posterToastTimerRef = useRef<number | null>(null);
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
  const activePlayback = useMemo(
    () =>
      isDemoMode ? { ...DEMO_PLAYBACK, isPlaying: demoIsPlaying } : livePlayback,
    [isDemoMode, demoIsPlaying, livePlayback],
  );
  const activeVideoId = isDemoMode ? null : livePlayback.videoId;
  const effectiveOffsetSec = isDemoMode
    ? settings.syncOffsetSec
    : roundOffset(settings.syncOffsetSec + trackOffsetSec, -27.0, 27.0);
  const activeLyrics = isDemoMode ? DEMO_LYRICS : liveLyrics;
  const baseAlbumPalette = isDemoMode ? DEMO_PALETTE : albumPalette;
  const effectivePalette = resolveEffectivePalette(settings, baseAlbumPalette);

  useEffect(() => {
    applyPaletteCssVars(effectivePalette);
  }, [effectivePalette]);

  demoModeRef.current = isDemoMode;
  demoPlayingRef.current = demoIsPlaying;
  syncOffsetRef.current = effectiveOffsetSec;
  activeLinesRef.current = activeLyrics.lines;
  activePlayingRef.current = activePlayback.isPlaying;

  const [smartToast, setSmartToast] = useState<string | null>(null);
  const smartToastTimerRef = useRef<number | null>(null);
  const lastSmartPickedKeyRef = useRef<string | null>(null);
  const manualOverrideKeyRef = useRef<string | null>(null);

  const showSmartToast = useCallback(
    (text: string) => {
      if (settings.lightweightMode) return;
      setSmartToast(text);
      if (smartToastTimerRef.current !== null) {
        window.clearTimeout(smartToastTimerRef.current);
      }
      smartToastTimerRef.current = window.setTimeout(() => {
        smartToastTimerRef.current = null;
        setSmartToast(null);
      }, 2500);
    },
    [settings.lightweightMode],
  );

  useEffect(() => {
    return () => {
      if (smartToastTimerRef.current !== null) {
        window.clearTimeout(smartToastTimerRef.current);
      }
    };
  }, []);

  // Randomize style automatically when the next song starts playing while Random is ON
  // (Per-song style locks take absolute precedence without altering global autoStyleMode)
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const autoStyleModeRef = useRef(settings.autoStyleMode);
  autoStyleModeRef.current = settings.autoStyleMode;
  const lastRandomVideoIdRef = useRef<string | null>(activeVideoId);
  const [styleLocksVersion, setStyleLocksVersion] = useState(0);

  const currentLockKey = useMemo(
    () =>
      activePlayback.title?.trim()
        ? normalizeTrackKey(activePlayback.title, activePlayback.artist)
        : "",
    [activePlayback.title, activePlayback.artist],
  );
  const lockedStyleForTrack = useMemo(
    () => (currentLockKey ? getTrackStyleLock(currentLockKey) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentLockKey, styleLocksVersion],
  );
  const isCurrentStyleLocked = Boolean(
    lockedStyleForTrack && lockedStyleForTrack === settings.activeStyle,
  );
  const savedStyleLockCount = useMemo(
    () => getTrackStyleLockCount(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [styleLocksVersion],
  );

  const showStatusToast = useCallback((text: string, durationMs = 1600) => {
    setPosterToast(text);
    if (posterToastTimerRef.current !== null) {
      window.clearTimeout(posterToastTimerRef.current);
    }
    posterToastTimerRef.current = window.setTimeout(() => {
      posterToastTimerRef.current = null;
      setPosterToast(null);
    }, durationMs);
  }, []);

  const pickNextRandomStyle = useCallback((currentStyle: VybrSettings["activeStyle"]) => {
    const candidates = STYLE_OPTIONS.filter((s) => s.id !== currentStyle);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    return chosen ? chosen.id : currentStyle;
  }, []);

  const lastLockAppliedKeyRef = useRef<string>("");
  useEffect(() => {
    if (!currentLockKey) {
      lastLockAppliedKeyRef.current = "";
      return;
    }
    if (lastLockAppliedKeyRef.current === currentLockKey) return;
    lastLockAppliedKeyRef.current = currentLockKey;

    const lockedStyle = getTrackStyleLock(currentLockKey);
    if (lockedStyle) {
      // Restore locked style while keeping global Smart/Random mode untouched
      setSettings((prev) =>
        prev.activeStyle === lockedStyle ? prev : { ...prev, activeStyle: lockedStyle },
      );
    }
  }, [currentLockKey]);

  useEffect(() => {
    if (!activeVideoId) return;
    if (lastRandomVideoIdRef.current === activeVideoId) return;
    const hadPreviousTrack = lastRandomVideoIdRef.current !== null;
    lastRandomVideoIdRef.current = activeVideoId;

    if (currentLockKey && getTrackStyleLock(currentLockKey)) {
      return;
    }

    if (hadPreviousTrack && autoStyleModeRef.current === "random") {
      setSettings((prev) => ({
        ...prev,
        activeStyle: pickNextRandomStyle(prev.activeStyle),
      }));
    }
  }, [activeVideoId, currentLockKey, pickNextRandomStyle]);

  // Smart Auto (pacing-based): pick ONCE per track after lyrics finish loading
  const activeTrackKey = isDemoMode ? DEMO_PLAYBACK.videoId : activeVideoId;
  useEffect(() => {
    if (settings.autoStyleMode !== "smart") return;
    if (lyricsLoading && !isDemoMode) return;
    if (!activeTrackKey || activeLyrics.lines.length < 3) return;
    if (!isDemoMode && activeLyrics.videoId !== activeTrackKey) return;
    if (currentLockKey && getTrackStyleLock(currentLockKey)) {
      return;
    }
    if (
      lastSmartPickedKeyRef.current === activeTrackKey ||
      manualOverrideKeyRef.current === activeTrackKey
    ) {
      return;
    }

    lastSmartPickedKeyRef.current = activeTrackKey;
    const syncQuality = detectSyncQuality(activeLyrics);
    const pick = pickSmartStyle({
      lyricsData: activeLyrics,
      videoId: activeTrackKey,
      trackTitle: activePlayback.title,
      previousStyle: settings.activeStyle,
      pinnedStyles: settings.pinnedStyles,
      syncQuality,
      durationSec: activePlayback.duration,
      lightweightMode: settings.lightweightMode,
    });
    if (!pick) return;

    setSettings((prev) =>
      prev.activeStyle === pick.styleId
        ? prev
        : { ...prev, activeStyle: pick.styleId },
    );
    showSmartToast(
      `✦ Smart · ${pick.metrics.label} (${pick.metrics.medianWps.toFixed(1)} wps) → ${pick.styleLabel}`,
    );
  }, [
    settings.autoStyleMode,
    settings.activeStyle,
    settings.pinnedStyles,
    lyricsLoading,
    isDemoMode,
    activeTrackKey,
    currentLockKey,
    activeLyrics,
    activePlayback.title,
    showSmartToast,
  ]);

  const handleToggleStyleLock = useCallback(() => {
    if (!currentLockKey) return;
    const currentStyle = settingsRef.current.activeStyle;
    const existing = getTrackStyleLock(currentLockKey);
    if (existing && existing === currentStyle) {
      removeTrackStyleLock(currentLockKey);
      setStyleLocksVersion((v) => v + 1);
      showStatusToast("Style lock removed");
      return;
    }
    setTrackStyleLock(currentLockKey, currentStyle, {
      title: activePlayback.title,
      artist: activePlayback.artist,
    });
    setStyleLocksVersion((v) => v + 1);
    const label =
      STYLE_OPTIONS.find((s) => s.id === currentStyle)?.label ?? currentStyle;
    showStatusToast(`Locked ${label} for this song`);
  }, [currentLockKey, activePlayback.title, activePlayback.artist, showStatusToast]);

  const handleClearStyleLocks = useCallback(() => {
    clearAllTrackStyleLocks();
    setStyleLocksVersion((v) => v + 1);
    showStatusToast("Cleared saved style locks");
  }, [showStatusToast]);

  const handleManualStyleSelect = useCallback(
    (styleId: StyleId) => {
      if (activeTrackKey) {
        manualOverrideKeyRef.current = activeTrackKey;
      }
      setSettings((prev) => ({
        ...prev,
        activeStyle: styleId,
        // Switch to Manual on any explicit style pick so it won't auto-switch during this session
        autoStyleMode: "off",
        randomStyle: false,
      }));
    },
    [activeTrackKey],
  );

  const handleSetAutoStyleMode = useCallback(
    (nextMode: AutoStyleMode) => {
      const current = settingsRef.current;

      if (nextMode === "random") {
        setSettings((prev) => ({
          ...prev,
          autoStyleMode: "random",
          randomStyle: true,
          activeStyle: pickNextRandomStyle(prev.activeStyle),
        }));
        return;
      }

      if (nextMode === "smart") {
        manualOverrideKeyRef.current = null;
        lastSmartPickedKeyRef.current = null;
        const pick =
          activeLyrics.lines.length >= 3 && activeTrackKey
            ? pickSmartStyle({
                lyricsData: activeLyrics,
                videoId: activeTrackKey,
                trackTitle: activePlayback.title,
                previousStyle: current.activeStyle,
                pinnedStyles: current.pinnedStyles,
                syncQuality: detectSyncQuality(activeLyrics),
                durationSec: activePlayback.duration,
                lightweightMode: current.lightweightMode,
              })
            : null;
        if (pick) {
          lastSmartPickedKeyRef.current = activeTrackKey;
          showSmartToast(
            `✦ Smart · ${pick.metrics.label} (${pick.metrics.medianWps.toFixed(1)} wps) → ${pick.styleLabel}`,
          );
          setSettings((prev) => ({
            ...prev,
            autoStyleMode: "smart",
            randomStyle: false,
            activeStyle: pick.styleId,
          }));
        } else {
          setSettings((prev) => ({
            ...prev,
            autoStyleMode: "smart",
            randomStyle: false,
          }));
        }
        return;
      }

      setSettings((prev) => ({
        ...prev,
        autoStyleMode: "off",
        randomStyle: false,
      }));
    },
    [activeLyrics, activePlayback.title, activeTrackKey, pickNextRandomStyle, showSmartToast],
  );

  const handleCycleAutoStyleMode = useCallback(() => {
    const current = settingsRef.current;
    const nextMode: AutoStyleMode =
      current.autoStyleMode === "off"
        ? "smart"
        : current.autoStyleMode === "smart"
          ? "random"
          : "off";
    handleSetAutoStyleMode(nextMode);
  }, [handleSetAutoStyleMode]);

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
      if (posterFlashTimerRef.current !== null) {
        window.clearTimeout(posterFlashTimerRef.current);
      }
      if (posterToastTimerRef.current !== null) {
        window.clearTimeout(posterToastTimerRef.current);
      }
    };
  }, []);

  const lastActiveTrackRef = useRef<{
    key: string;
    title: string;
    artist: string;
    artworkUrl: string | null;
    startedAt: number;
  } | null>(null);
  const [recentTracksVersion, setRecentTracksVersion] = useState(0);

  // Record finished live tracks inside App.tsx so switching to Vinyl Desk later
  // already shows your real past album covers stacked beside the lamp.
  // Ignores tracks without artwork, Demo Mode, and rapid < 2s skips.
  useEffect(() => {
    if (isDemoMode) return;
    const title = livePlayback.title.trim();
    const artist = livePlayback.artist.trim();
    const artworkUrl = livePlayback.artworkUrl;
    const nextKey = normalizeTrackKey(title, artist);
    if (!nextKey) return;

    const prev = lastActiveTrackRef.current;
    const now = performance.now();

    if (!prev) {
      lastActiveTrackRef.current = { key: nextKey, title, artist, artworkUrl, startedAt: now };
      return;
    }

    if (prev.key === nextKey) {
      if (!prev.artworkUrl && artworkUrl) {
        prev.artworkUrl = artworkUrl;
      }
      return;
    }

    const dwelledMs = now - prev.startedAt;
    if (dwelledMs >= 2000 && prev.artworkUrl) {
      recordRecentTrack(
        { title: prev.title, artist: prev.artist, artworkUrl: prev.artworkUrl },
        { title, artist },
      );
      setRecentTracksVersion((v) => v + 1);
    }

    lastActiveTrackRef.current = { key: nextKey, title, artist, artworkUrl, startedAt: now };
  }, [isDemoMode, livePlayback.title, livePlayback.artist, livePlayback.artworkUrl]);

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
      const doc = document as Document & {
        webkitExitFullscreen?: () => Promise<void>;
      };
      const el = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void>;
      };
      if (document.fullscreenElement) {
        const exitFn = doc.exitFullscreen?.bind(doc) ?? doc.webkitExitFullscreen?.bind(doc);
        if (exitFn) {
          void Promise.resolve(exitFn()).catch(() => {});
        } else {
          setIsFullscreen(false);
        }
      } else {
        const reqFn = el.requestFullscreen?.bind(el) ?? el.webkitRequestFullscreen?.bind(el);
        if (reqFn) {
          void Promise.resolve(reqFn()).catch(() => {});
        } else {
          setIsFullscreen((prev) => !prev);
        }
      }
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

  const handleCapturePoster = useCallback(() => {
    const rootEl = appRootRef.current;
    if (!rootEl || isCapturingPosterRef.current) return;

    isCapturingPosterRef.current = true;
    setIsCapturingPoster(true);

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!settings.lightweightMode && !prefersReduced) {
      setPosterFlash(true);
      if (posterFlashTimerRef.current !== null) {
        window.clearTimeout(posterFlashTimerRef.current);
      }
      posterFlashTimerRef.current = window.setTimeout(() => {
        posterFlashTimerRef.current = null;
        setPosterFlash(false);
      }, 110);
    }

    void captureLyricPoster({
      rootEl,
      trackTitle: activePlayback.title,
      trackArtist: activePlayback.artist,
      artworkUrl: activePlayback.artworkUrl,
      styleId: settings.activeStyle,
    })
      .then(() => {
        setPosterToast("Poster saved");
      })
      .catch((err) => {
        console.warn("[vybr-snapshot] Failed to capture lyric poster:", err);
        setPosterToast("Snapshot failed");
      })
      .finally(() => {
        isCapturingPosterRef.current = false;
        setIsCapturingPoster(false);
        if (posterToastTimerRef.current !== null) {
          window.clearTimeout(posterToastTimerRef.current);
        }
        posterToastTimerRef.current = window.setTimeout(() => {
          posterToastTimerRef.current = null;
          setPosterToast(null);
        }, 1600);
      });
  }, [
    activePlayback.title,
    activePlayback.artist,
    activePlayback.artworkUrl,
    settings.activeStyle,
    settings.lightweightMode,
  ]);

  // Global keyboard shortcuts (strictly isolated from modifiers, inputs, and open Settings)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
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

      // Ctrl+Shift+S / Cmd+Shift+S -> 1-click lyric poster snapshot.
      // Checked BEFORE the modifier bailout so it never collides with Shift+S or S.
      if (
        (event.ctrlKey || event.metaKey) &&
        event.shiftKey &&
        !event.altKey &&
        (event.key === "s" || event.key === "S")
      ) {
        event.preventDefault();
        if (!event.repeat) {
          handleCapturePoster();
        }
        return;
      }

      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      if (event.key === "Escape") {
        if (isStylesOpen) {
          event.preventDefault();
          setIsStylesOpen(false);
        } else if (isSettingsOpen) {
          event.preventDefault();
          setIsSettingsOpen(false);
        } else if (viewMode !== "lyrics") {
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

      // Only handle playback/style shortcuts while popovers are closed.
      if (isSettingsOpen || isStylesOpen) {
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
        setViewMode((prev) => (prev === "album-art" ? "lyrics" : "album-art"));
      } else if (
        !event.shiftKey &&
        (event.key === "l" || event.key === "L")
      ) {
        event.preventDefault();
        if (!event.repeat) {
          handleToggleStyleLock();
        }
      } else if (event.key === "ArrowRight" || event.key === "]") {
        event.preventDefault();
        if (activeTrackKey) manualOverrideKeyRef.current = activeTrackKey;
        setSettings((prev) => {
          const idx = Math.max(
            0,
            STYLE_OPTIONS.findIndex((s) => s.id === prev.activeStyle),
          );
          const next = STYLE_OPTIONS[(idx + 1) % STYLE_OPTIONS.length].id;
          return { ...prev, activeStyle: next, autoStyleMode: "off", randomStyle: false };
        });
      } else if (event.key === "ArrowLeft" || event.key === "[") {
        event.preventDefault();
        if (activeTrackKey) manualOverrideKeyRef.current = activeTrackKey;
        setSettings((prev) => {
          const idx = Math.max(
            0,
            STYLE_OPTIONS.findIndex((s) => s.id === prev.activeStyle),
          );
          const next =
            STYLE_OPTIONS[(idx - 1 + STYLE_OPTIONS.length) % STYLE_OPTIONS.length].id;
          return { ...prev, activeStyle: next, autoStyleMode: "off", randomStyle: false };
        });
      } else if (event.key === "s" || event.key === "S" || event.key === ",") {
        event.preventDefault();
        setIsSettingsOpen(true);
      } else if (
        event.key === "F11" ||
        event.key === "f" ||
        event.key === "F"
      ) {
        if (!event.repeat) {
          event.preventDefault();
          handleToggleFullscreen();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleTogglePlay, handleToggleFullscreen, handleSyncToFirstLine, handleCapturePoster, handleToggleStyleLock, isSettingsOpen, isStylesOpen, isFullscreen, viewMode, activeTrackKey]);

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

  const handleToggleAlbumArt = useCallback(() => {
    setViewMode((prev) => (prev === "album-art" ? "lyrics" : "album-art"));
  }, []);

  const handleOpenStyles = useCallback(() => {
    setIsSettingsOpen(false);
    setIsStylesOpen(true);
  }, []);

  const handleCloseStyles = useCallback(() => {
    setIsStylesOpen(false);
  }, []);

  const handleToggleSettings = useCallback(() => {
    setIsStylesOpen(false);
    setIsSettingsOpen((prev) => !prev);
  }, []);

  const handleOpenSettings = useCallback(() => {
    setIsStylesOpen(false);
    setIsSettingsOpen(true);
  }, []);

  const handleReturnToLyrics = useCallback(() => {
    setViewMode("lyrics");
  }, []);

  const handleUpdateSettings = useCallback(
    (updater: (prev: VybrSettings) => VybrSettings) => {
      setSettings(updater);
    },
    [],
  );

  const handleTogglePinStyle = useCallback((styleId: StyleId) => {
    setSettings((prev) => {
      const exists = prev.pinnedStyles.includes(styleId);
      return {
        ...prev,
        pinnedStyles: exists
          ? prev.pinnedStyles.filter((s) => s !== styleId)
          : [...prev.pinnedStyles, styleId],
      };
    });
  }, []);

  const handleSelectArtworkStyle = useCallback(
    (artworkStyle: VybrSettings["artworkStyle"]) => {
      setSettings((prev) => ({ ...prev, artworkStyle }));
    },
    [],
  );

  const handleSelectMicrodotsMode = useCallback(
    (microdotsMode: VybrSettings["microdotsMode"]) => {
      setSettings((prev) => ({ ...prev, microdotsMode }));
    },
    [],
  );

  const handlePrevStyleCycle = useCallback(() => {
    if (activeTrackKey) manualOverrideKeyRef.current = activeTrackKey;
    setSettings((prev) => {
      const idx = Math.max(
        0,
        STYLE_OPTIONS.findIndex((s) => s.id === prev.activeStyle),
      );
      const next =
        STYLE_OPTIONS[(idx - 1 + STYLE_OPTIONS.length) % STYLE_OPTIONS.length].id;
      return { ...prev, activeStyle: next };
    });
  }, [activeTrackKey]);

  const handleNextStyleCycle = useCallback(() => {
    if (activeTrackKey) manualOverrideKeyRef.current = activeTrackKey;
    setSettings((prev) => {
      const idx = Math.max(
        0,
        STYLE_OPTIONS.findIndex((s) => s.id === prev.activeStyle),
      );
      const next = STYLE_OPTIONS[(idx + 1) % STYLE_OPTIONS.length].id;
      return { ...prev, activeStyle: next };
    });
  }, [activeTrackKey]);

  const handleCycleBorderMode = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      borderMode:
        prev.borderMode === "comet"
          ? "dual"
          : prev.borderMode === "dual"
            ? "off"
            : "comet",
    }));
  }, []);

  const handleToggleDemoMode = useCallback(() => {
    setSettings((prev) => ({ ...prev, demoMode: !prev.demoMode }));
  }, []);

  const isSyncingLyrics =
    lyricsLoading && !isDemoMode && Boolean(activePlayback.title);

  // Detect repeated hook/chorus sections ONCE per loaded lyrics array
  const chorusLineSet = useMemo(
    () => detectChorusLines(activeLyrics.lines),
    [activeLyrics.lines],
  );

  const isInstrumentalBreakNow = useMemo(() => {
    if (activeLyrics.lines.length === 0) return false;
    return (
      computeInstrumentalGap(
        activeLyrics.lines,
        stageTime,
        activeIndices.line,
        activePlayback.duration,
      ) !== null
    );
  }, [activeLyrics.lines, stageTime, activeIndices.line, activePlayback.duration]);

  const prefersReducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  const clearStyleTransition = useCallback(() => {
    if (transitionOutTimerRef.current !== null) {
      window.clearTimeout(transitionOutTimerRef.current);
      transitionOutTimerRef.current = null;
    }
    if (transitionInTimerRef.current !== null) {
      window.clearTimeout(transitionInTimerRef.current);
      transitionInTimerRef.current = null;
    }
    if (transitionRafRef.current !== null) {
      cancelAnimationFrame(transitionRafRef.current);
      transitionRafRef.current = null;
    }
  }, []);

  // Smooth GPU-composited style dissolve (~235ms: 75ms out -> swap -> 160ms in).
  // Strictly single-mounted (never runs two Canvas/WebGL styles simultaneously).
  useEffect(() => {
    if (settings.activeStyle === renderedStyle) {
      return;
    }

    clearStyleTransition();

    if (settings.lightweightMode || prefersReducedMotion) {
      setRenderedStyle(settings.activeStyle);
      setTransitionPhase("idle");
      return;
    }

    const enterNewStyle = (target: StyleId) => {
      setRenderedStyle(target);
      transitionRafRef.current = requestAnimationFrame(() => {
        transitionRafRef.current = null;
        setTransitionPhase("in");
        transitionInTimerRef.current = window.setTimeout(() => {
          transitionInTimerRef.current = null;
          setTransitionPhase("idle");
        }, 160);
      });
    };

    // Rapid-tap safety: if already fading out, swap immediately to latest target
    if (transitionPhaseRef.current === "out") {
      enterNewStyle(settings.activeStyle);
      return;
    }

    setTransitionPhase("out");
    const targetStyle = settings.activeStyle;
    transitionOutTimerRef.current = window.setTimeout(() => {
      transitionOutTimerRef.current = null;
      enterNewStyle(targetStyle);
    }, 75);
  }, [
    settings.activeStyle,
    renderedStyle,
    settings.lightweightMode,
    prefersReducedMotion,
    clearStyleTransition,
  ]);

  useEffect(() => clearStyleTransition, [clearStyleTransition]);

  const effectiveStageSettings = useMemo(
    () =>
      renderedStyle === settings.activeStyle
        ? settings
        : { ...settings, activeStyle: renderedStyle },
    [settings, renderedStyle],
  );

  const stageDissolveStyle: CSSProperties =
    transitionPhase === "out"
      ? {
          position: "absolute",
          inset: 0,
          opacity: 0,
          transform: "scale(0.992)",
          transition: "opacity 75ms ease-out, transform 75ms ease-out",
          willChange: "opacity, transform",
        }
      : transitionPhase === "in"
        ? {
            position: "absolute",
            inset: 0,
            opacity: 1,
            transform: "scale(1)",
            transition:
              "opacity 160ms cubic-bezier(0.22, 1, 0.36, 1), transform 160ms cubic-bezier(0.22, 1, 0.36, 1)",
            willChange: "opacity, transform",
          }
        : {
            position: "absolute",
            inset: 0,
          };

  const isChorusActive =
    settings.chorusLiftEnabled &&
    !settings.lightweightMode &&
    !prefersReducedMotion &&
    activePlayback.isPlaying &&
    !isInstrumentalBreakNow &&
    activeIndices.line >= 0 &&
    chorusLineSet.has(activeIndices.line);

  const isVinylDesk = renderedStyle === "vinyl-desk";

  const isLockedNativeStyle =
    renderedStyle === "messages" ||
    renderedStyle === "native-map" ||
    renderedStyle === "native-money" ||
    isVinylDesk;

  const hasNoLyrics =
    !isDemoMode &&
    Boolean(activePlayback.title) &&
    !lyricsLoading &&
    activeLyrics.lines.length === 0;

  // Exclusive Vinyl Desk bypass: only when a track is actually loaded/connected.
  // All other 19 styles keep their exact existing no-lyrics / loading / InstrumentalBreak behavior.
  const hasActiveTrack = isDemoMode || Boolean(activePlayback.title.trim());
  const isVinylDeskBypass = isVinylDesk && hasActiveTrack;
  const showAlbumArtOverlay = !isVinylDeskBypass && (isSyncingLyrics || hasNoLyrics);

  // Unmount hidden AlbumArtView / CoverArtCanvas after its 620ms slide-out finishes
  // so zero canvases, observers, or decoded artwork grids sit idle in RAM during lyrics.
  const [mountAlbumArtOverlay, setMountAlbumArtOverlay] = useState(showAlbumArtOverlay);
  useEffect(() => {
    if (showAlbumArtOverlay) {
      setMountAlbumArtOverlay(true);
      return;
    }
    const id = window.setTimeout(() => {
      setMountAlbumArtOverlay(false);
    }, 660);
    return () => window.clearTimeout(id);
  }, [showAlbumArtOverlay]);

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
    onPrevStyle: handlePrevStyleCycle,
    onNextStyle: handleNextStyleCycle,
    onCycleBorderMode: handleCycleBorderMode,
    onToggleDemoMode: handleToggleDemoMode,
    onReturnToLyrics: handleReturnToLyrics,
    onOpenSettings: handleOpenSettings,
  };

  return (
    <main
      ref={appRootRef}
      className="vybr-app-root"
      data-lightweight={settings.lightweightMode ? "true" : undefined}
      data-chorus={isChorusActive ? "true" : "false"}
      style={
        {
          "--vybr-chorus-lift": isChorusActive ? "1" : "0",
        } as CSSProperties
      }
    >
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
              <div style={stageDissolveStyle}>
                <StyleStage
                  videoId={activePlayback.videoId}
                  currentTime={stageTime}
                  isPlaying={activePlayback.isPlaying}
                  lines={activeLyrics.lines}
                  activeLineIndex={activeIndices.line}
                  activeWordIndex={activeIndices.word}
                  palette={effectivePalette}
                  settings={effectiveStageSettings}
                  lyricsStatusLabel={lyricsStatusLabel}
                  isWaitingForTrack={!activePlayback.title}
                  trackTitle={activePlayback.title}
                  trackArtist={activePlayback.artist}
                  trackDuration={activePlayback.duration}
                  trackArtworkUrl={activePlayback.artworkUrl}
                  isLoadingLyrics={isSyncingLyrics}
                  isInstrumentalBreak={isInstrumentalBreakNow}
                  chorusActive={isChorusActive}
                  recentTracksVersion={recentTracksVersion}
                />
              </div>
            )}
          </div>

          {/* Album Art Layer — slides out smoothly then unmounts to free canvas/VRAM */}
          {mountAlbumArtOverlay && (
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
          )}
        </>
      ) : viewMode === "split" ? (
        <div
          style={{
            position: "fixed",
            inset: 0,
            display: "flex",
            flexDirection: "row",
            background: "#000000",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              flex: 1,
              minWidth: 0,
              position: "relative",
              overflow: "hidden",
              transform: "translateZ(0)",
            }}
          >
            <AlbumArtView {...sharedAlbumArtProps} />
          </div>
          <div
            className="vybr-stage-root"
            style={{
              flex: 1,
              minWidth: 0,
              position: "relative",
              overflow: "hidden",
              transform: "translateZ(0)",
              borderLeft: "1px solid rgba(255, 255, 255, 0.08)",
            }}
            onPointerDown={handleStagePointerDown}
            onPointerUp={handleStagePointerUp}
            onPointerCancel={handleStagePointerCancel}
          >
            <div style={stageDissolveStyle}>
              <StyleStage
                videoId={activePlayback.videoId}
                currentTime={stageTime}
                isPlaying={activePlayback.isPlaying}
                lines={activeLyrics.lines}
                activeLineIndex={activeIndices.line}
                activeWordIndex={activeIndices.word}
                palette={effectivePalette}
                settings={effectiveStageSettings}
                lyricsStatusLabel={lyricsStatusLabel}
                isWaitingForTrack={!activePlayback.title}
                trackTitle={activePlayback.title}
                trackArtist={activePlayback.artist}
                trackDuration={activePlayback.duration}
                trackArtworkUrl={activePlayback.artworkUrl}
                isLoadingLyrics={isSyncingLyrics}
                isInstrumentalBreak={isInstrumentalBreakNow}
                chorusActive={isChorusActive}
                recentTracksVersion={recentTracksVersion}
              />
            </div>
          </div>
        </div>
      ) : (
        <AlbumArtView {...sharedAlbumArtProps} />
      )}

      {/* 2. Lumn 2-Layer Asymmetric Screen-Perimeter Neon Border (suppressed on locked warm Vinyl Desk) */}
      {!isLockedNativeStyle && (
        <div className="vybr-chorus-ambient" aria-hidden="true" />
      )}
      {!isVinylDesk && (
        <NeonBorder
          settings={settings}
          palette={effectivePalette}
          isPlaying={activePlayback.isPlaying}
          pulseTrigger={pulseTrigger}
          trackKey={activePlayback.videoId}
          isPhraseStart={isPhraseStart}
          chorusActive={isChorusActive}
        />
      )}

      {/* 3. Auto-Hiding Frosted Liquid Glass Dynamic Island Pill */}
      <DynamicIsland
        playback={activePlayback}
        isDemoMode={isDemoMode}
        palette={effectivePalette}
        settings={settings}
        trackOffsetSec={trackOffsetSec}
        candidateInfo={isDemoMode ? EMPTY_CANDIDATE_INFO : candidateInfo}
        providerLabel={isDemoMode ? "Demo" : providerLabel}
        matchInfo={isDemoMode ? null : matchInfo}
        isSettingsOpen={isSettingsOpen}
        isStylesOpen={isStylesOpen}
        isFullscreen={isFullscreen}
        viewMode={viewMode}
        touchWakeSignal={touchWakeSignal}
        getCurrentTime={getCurrentTime}
        onToggleAlbumArt={handleToggleAlbumArt}
        onTogglePlay={handleTogglePlay}
        onPrev={handlePrev}
        onNext={handleNext}
        onSeek={handleSeek}
        onChangeTrackOffset={handleChangeTrackOffset}
        onSyncToFirstLine={handleSyncToFirstLine}
        onCycleAltSync={handleCycleAltSync}
        onToggleSettings={handleToggleSettings}
        onMinimize={handleMinimize}
        onToggleFullscreen={handleToggleFullscreen}
        onClose={handleClose}
      />

      {/* 3B. Auto-Hiding Bottom Floating Liquid Glass Studio Dock */}
      <StudioDock
        settings={settings}
        albumPalette={baseAlbumPalette}
        effectivePalette={effectivePalette}
        trackOffsetSec={trackOffsetSec}
        isDemoMode={isDemoMode}
        isModalOpen={isSettingsOpen || isStylesOpen}
        isStylesOpen={isStylesOpen}
        touchWakeSignal={touchWakeSignal}
        isCapturingPoster={isCapturingPoster}
        isStyleLocked={isCurrentStyleLocked}
        canLockStyle={Boolean(currentLockKey)}
        onSelectStyle={handleManualStyleSelect}
        onOpenStyles={handleOpenStyles}
        onUpdateSettings={handleUpdateSettings}
        onSetAutoStyleMode={handleSetAutoStyleMode}
        onChangeTrackOffset={handleChangeTrackOffset}
        onCapturePoster={handleCapturePoster}
        onToggleStyleLock={handleToggleStyleLock}
      />

      {/* 3C. Shared Visual Style Selector (triggered by Top Island or Bottom Dock) */}
      <StyleSelector
        isOpen={isStylesOpen}
        activeStyle={settings.activeStyle}
        randomStyle={settings.randomStyle}
        autoStyleMode={settings.autoStyleMode}
        pinnedStyles={settings.pinnedStyles}
        artworkStyle={settings.artworkStyle}
        microdotsMode={settings.microdotsMode}
        accentColor={effectivePalette.primary}
        onSelectLyricStyle={handleManualStyleSelect}
        onToggleRandomStyle={handleCycleAutoStyleMode}
        onCycleAutoStyleMode={handleCycleAutoStyleMode}
        onTogglePinStyle={handleTogglePinStyle}
        onSelectArtworkStyle={handleSelectArtworkStyle}
        onSelectMicrodotsMode={handleSelectMicrodotsMode}
        onClose={handleCloseStyles}
      />

      {/* 4. Non-Blocking Translucent Settings Popover */}
      {isSettingsOpen && (
        <SettingsPanel
          settings={settings}
          trackOffsetSec={trackOffsetSec}
          hasActiveLiveTrack={Boolean(activeVideoId)}
          candidateInfo={isDemoMode ? EMPTY_CANDIDATE_INFO : candidateInfo}
          providerLabel={isDemoMode ? "Demo" : providerLabel}
          durationMismatchSec={isDemoMode ? 0 : durationMismatchSec}
          matchInfo={isDemoMode ? null : matchInfo}
          albumPalette={baseAlbumPalette}
          effectivePalette={effectivePalette}
          connectionStatus={livePlayback.connectionStatus}
          isFullscreen={isFullscreen}
          viewMode={viewMode === "album-art" ? "album-art" : "lyrics"}
          onToggleViewMode={() =>
            setViewMode((prev) => (prev === "album-art" ? "lyrics" : "album-art"))
          }
          onUpdateSettings={(updater) => setSettings(updater)}
          onChangeTrackOffset={handleChangeTrackOffset}
          onCycleAltSync={handleCycleAltSync}
          onRetryLyrics={handleRetryLyrics}
          onToggleFullscreen={handleToggleFullscreen}
          onToggleAlwaysOnTop={handleToggleAlwaysOnTop}
          onClose={() => setIsSettingsOpen(false)}
          lanRunning={lanRunning}
          lanUrl={lanUrl}
          onStartLanHost={onStartLanHost}
          onStopLanHost={onStopLanHost}
          savedStyleLockCount={savedStyleLockCount}
          onClearStyleLocks={handleClearStyleLocks}
        />
      )}
      {/* 4B. Subtle Transient Smart Auto Toast Pill (2.5s) */}
      {smartToast && !settings.lightweightMode && (
        <div
          data-snapshot-ignore="true"
          aria-live="polite"
          style={{
            position: "fixed",
            top: "calc(var(--safe-top, 0px) + 64px)",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 36,
            pointerEvents: "none",
            padding: "6px 13px",
            borderRadius: "999px",
            background: "rgba(16, 16, 20, 0.78)",
            backdropFilter: "blur(16px) saturate(1.3)",
            WebkitBackdropFilter: "blur(16px) saturate(1.3)",
            border: "1px solid rgba(255, 255, 255, 0.1)",
            boxShadow:
              "0 10px 28px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.14)",
            color: "rgba(255, 255, 255, 0.88)",
            fontSize: "11.5px",
            fontWeight: 500,
            letterSpacing: "0.01em",
            whiteSpace: "nowrap",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {smartToast}
        </div>
      )}

      {/* 4C. Subtle 110ms Camera Shutter Flash (excluded from snapshots & Eco/reduced motion) */}
      {posterFlash && (
        <div
          data-snapshot-ignore="true"
          aria-hidden="true"
          style={{
            position: "fixed",
            inset: 0,
            background: "#FFFFFF",
            opacity: 0.14,
            pointerEvents: "none",
            zIndex: 90,
            transition: "opacity 110ms ease-out",
          }}
        />
      )}

      {/* 4D. Minimal Glass Toast Pill for Poster Snapshot */}
      {posterToast && (
        <div
          data-snapshot-ignore="true"
          aria-live="polite"
          style={{
            position: "fixed",
            bottom: "calc(var(--safe-bottom, 0px) + 76px)",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 91,
            pointerEvents: "none",
            padding: "6px 14px",
            borderRadius: "999px",
            background: "rgba(16, 16, 20, 0.84)",
            backdropFilter: settings.lightweightMode ? undefined : "blur(16px) saturate(1.3)",
            WebkitBackdropFilter: settings.lightweightMode ? undefined : "blur(16px) saturate(1.3)",
            border: "1px solid rgba(255, 255, 255, 0.12)",
            boxShadow:
              "0 10px 28px rgba(0, 0, 0, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.14)",
            color: "rgba(255, 255, 255, 0.92)",
            fontSize: "11.5px",
            fontWeight: 500,
            letterSpacing: "0.01em",
            whiteSpace: "nowrap",
          }}
        >
          {posterToast}
        </div>
      )}

      {/* 5. Dismissible Caption Align / Video Intro Hint Pill */}
      {showAnyHint && activeVideoId && (
        <div
          data-hud="true"
          style={{
            position: "fixed",
            bottom: "calc(var(--safe-bottom, 0px) + 76px)",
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
      {/* Subtle remote browser disconnected pill */}
      {!isTauriRuntime() && !hostLinkConnected && (
        <div
          aria-live="polite"
          style={{
            position: "fixed",
            top: "calc(var(--safe-top, 0px) + 64px)",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 38,
            pointerEvents: "none",
            display: "inline-flex",
            alignItems: "center",
            gap: "7px",
            padding: "6px 12px",
            borderRadius: "999px",
            background: "rgba(24, 18, 18, 0.88)",
            border: "1px solid rgba(239, 68, 68, 0.35)",
            color: "#FCA5A5",
            fontSize: "11.5px",
            fontWeight: 500,
            whiteSpace: "nowrap",
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: "6px",
              height: "6px",
              borderRadius: "50%",
              background: "#EF4444",
            }}
          />
          Reconnecting to Vybr Host…
        </div>
      )}
    </main>
  );
}

/**
 * Thin zero-render Host Mode gate.
 * When LAN Host Mode is running and local rendering is OFF (always the default on
 * launch, server start, and hide-to-tray), VybrStageApp is completely unmounted:
 * zero rAF loops, zero canvases, zero WebGL shaders, zero syncClock subscriptions.
 */
export function App() {
  const [lanStatus, setLanStatus] = useState<LanStatus>(DEFAULT_LAN_STATUS);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    let unlisten: (() => void) | null = null;

    void invoke<LanStatus>("get_lan_status")
      .then((status) => {
        if (active && status) {
          setLanStatus(status);
        }
      })
      .catch(() => {});

    void listen<LanStatus>("vybr:lan-status", (event) => {
      if (active && event.payload) {
        setLanStatus(event.payload);
      }
    }).then((fn) => {
      if (active) {
        unlisten = fn;
      } else {
        fn();
      }
    });

    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, []);

  const handleStartLanHost = useCallback(() => {
    if (!isTauriRuntime()) return;
    void invoke("start_lan_server").catch(() => {});
  }, []);

  const handleStopLanHost = useCallback(() => {
    if (!isTauriRuntime()) return;
    void invoke("stop_lan_server").catch(() => {});
  }, []);

  const handleToggleHostRender = useCallback((next: boolean) => {
    if (!isTauriRuntime()) return;
    void invoke("set_host_render_enabled", { enabled: next }).catch(() => {});
  }, []);

  const handleMinimizeToTray = useCallback(() => {
    if (!isTauriRuntime()) return;
    void invoke("hide_to_tray").catch(() => {});
  }, []);

  if (isTauriRuntime() && lanStatus.running && !lanStatus.hostRenderEnabled) {
    return (
      <HostStatusCard
        url={lanStatus.url}
        connectedClients={lanStatus.connectedClients}
        hostRenderEnabled={lanStatus.hostRenderEnabled}
        onToggleHostRender={handleToggleHostRender}
        onMinimizeToTray={handleMinimizeToTray}
        onStopServer={handleStopLanHost}
      />
    );
  }

  return (
    <VybrStageApp
      lanRunning={lanStatus.running}
      lanUrl={lanStatus.url}
      onStartLanHost={isTauriRuntime() ? handleStartLanHost : undefined}
      onStopLanHost={isTauriRuntime() ? handleStopLanHost : undefined}
    />
  );
}

export default App;
