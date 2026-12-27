import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type {
  ConnectionStatus,
  PlaybackState,
  WsCommand,
  WsPlaybackPayload,
} from "../types/vybr";

const INITIAL_STATE: PlaybackState = {
  videoId: null,
  title: "",
  artist: "",
  artworkUrl: null,
  currentTime: 0,
  duration: 0,
  isPlaying: false,
  playbackRate: 1.0,
  sentAt: 0,
  firstVocalSec: null,
  isVideoMode: undefined,
  connectionStatus: "disconnected",
};

interface SyncSnapshot {
  connectionStatus: ConnectionStatus;
  playback: WsPlaybackPayload | null;
}

// 3-tier monotonic drift correction thresholds (seconds)
const DRIFT_DEADBAND_SEC = 0.012; // < 12ms: ignore Chromium audio-buffer jitter
const DRIFT_HARD_SNAP_SEC = 0.12; // > 120ms: hard-snap immediately

// Imperative timing state kept outside React for 60-144fps polling.
let anchorMediaTime = 0;
let anchorPerfNow = 0;
let slewRemainingSec = 0;
let lastSlewPerfNow = 0;
let hasAnchor = false;
let currentVideoId: string | null = null;
let playing = false;
let playbackRate = 1.0;
let duration = 0;
let lastDriftMs = 0;

// Coarse metadata snapshot emitted to React subscribers.
let snapshotState: PlaybackState = { ...INITIAL_STATE };
const listeners = new Set<() => void>();
let initPromise: Promise<void> | null = null;

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function advanceSlew(now: number): void {
  if (!playing || !hasAnchor || slewRemainingSec === 0) {
    lastSlewPerfNow = now;
    return;
  }

  const dt = Math.max(0, (now - lastSlewPerfNow) / 1000);
  lastSlewPerfNow = now;
  if (dt <= 0) return;

  if (slewRemainingSec > 0) {
    // Behind Brave: converge cleanly in ~80ms without overshooting.
    const step = Math.min(
      slewRemainingSec,
      Math.max(slewRemainingSec * (dt / 0.08), dt * 0.4),
    );
    anchorMediaTime += step;
    slewRemainingSec -= step;
  } else {
    // Ahead of Brave: slow down without ever ticking backward (>= 0.5x speed).
    const maxBack = 0.5 * dt * playbackRate;
    const step = Math.min(-slewRemainingSec, maxBack);
    anchorMediaTime -= step;
    slewRemainingSec += step;
  }

  if (Math.abs(slewRemainingSec) < 0.0005) {
    slewRemainingSec = 0;
  }
}

function getRawTimeAt(now: number): number {
  advanceSlew(now);
  const elapsed =
    playing && hasAnchor ? ((now - anchorPerfNow) / 1000) * playbackRate : 0;
  const raw = anchorMediaTime + elapsed;
  if (duration > 0) {
    return Math.max(0, Math.min(duration, raw));
  }
  return Math.max(0, raw);
}

function getRawTime(): number {
  return getRawTimeAt(performance.now());
}

function notifySubscribers(): void {
  for (const listener of listeners) {
    listener();
  }
}

function updateSnapshotIfChanged(next: PlaybackState): void {
  const prev = snapshotState;
  const changed =
    prev.connectionStatus !== next.connectionStatus ||
    prev.videoId !== next.videoId ||
    prev.title !== next.title ||
    prev.artist !== next.artist ||
    prev.album !== next.album ||
    prev.artworkUrl !== next.artworkUrl ||
    prev.duration !== next.duration ||
    prev.isPlaying !== next.isPlaying ||
    prev.playbackRate !== next.playbackRate ||
    prev.isVideoMode !== next.isVideoMode ||
    prev.firstVocalSec !== next.firstVocalSec;

  if (changed) {
    snapshotState = next;
    notifySubscribers();
  }
}

function applyConnectionStatus(status: ConnectionStatus): void {
  if (status === "disconnected" || status === "connected_idle") {
    const now = performance.now();
    // Freeze the local monotonic anchor immediately and cancel any pending slew.
    anchorMediaTime = getRawTimeAt(now);
    anchorPerfNow = now;
    lastSlewPerfNow = now;
    slewRemainingSec = 0;
    playing = false;
    lastDriftMs = 0;

    if (status === "connected_idle") {
      currentVideoId = null;
      duration = 0;
      hasAnchor = false;
      anchorMediaTime = 0;
      updateSnapshotIfChanged({
        ...INITIAL_STATE,
        connectionStatus: "connected_idle",
      });
    } else {
      updateSnapshotIfChanged({
        ...snapshotState,
        isPlaying: false,
        connectionStatus: "disconnected",
      });
    }
    return;
  }

  updateSnapshotIfChanged({
    ...snapshotState,
    connectionStatus: status,
  });
}

function applyPlaybackPayload(payload: WsPlaybackPayload): void {
  const safeRate =
    Number.isFinite(payload.playbackRate) && payload.playbackRate > 0
      ? payload.playbackRate
      : 1.0;
  const safeDuration =
    Number.isFinite(payload.duration) && payload.duration >= 0 ? payload.duration : 0;
  const safeTime =
    Number.isFinite(payload.currentTime) && payload.currentTime >= 0
      ? payload.currentTime
      : 0;
  const safeSentAt = Number.isFinite(payload.sentAt) ? payload.sentAt : Date.now();
  const safePlaying = Boolean(payload.isPlaying);

  const now = performance.now();
  const transitSec = Math.max(0, Math.min(0.25, (Date.now() - safeSentAt) / 1000));
  const targetTime = safePlaying ? safeTime + transitSec * safeRate : safeTime;
  const predictedRawNow = getRawTimeAt(now);
  const driftSec = targetTime - predictedRawNow;

  const isSteadyState =
    hasAnchor &&
    payload.videoId === currentVideoId &&
    safePlaying === playing &&
    safeRate === playbackRate &&
    safePlaying &&
    Math.abs(driftSec) <= DRIFT_HARD_SNAP_SEC;

  if (isSteadyState) {
    lastDriftMs = Math.round(driftSec * 1000);
    if (Math.abs(driftSec) >= DRIFT_DEADBAND_SEC) {
      // 12ms-120ms drift: smoothly slew instead of jumping.
      slewRemainingSec = driftSec;
      lastSlewPerfNow = now;
    }
    // < 12ms deadband: ignore audio-buffer staircase jitter cleanly.
  } else {
    // Track switch, play/pause/buffer toggle, rate change, paused update, or >120ms jump.
    anchorMediaTime = targetTime;
    anchorPerfNow = now;
    lastSlewPerfNow = now;
    slewRemainingSec = 0;
    lastDriftMs = 0;
  }

  currentVideoId = payload.videoId;
  playing = safePlaying;
  playbackRate = safeRate;
  duration = safeDuration;
  hasAnchor = true;

  updateSnapshotIfChanged({
    videoId: payload.videoId,
    title: payload.title,
    artist: payload.artist,
    album: payload.album,
    artworkUrl: payload.artworkUrl,
    currentTime: safeTime,
    duration: safeDuration,
    isPlaying: safePlaying,
    playbackRate: safeRate,
    sentAt: safeSentAt,
    firstVocalSec:
      typeof payload.firstVocalSec === "number" &&
      Number.isFinite(payload.firstVocalSec)
        ? payload.firstVocalSec
        : null,
    isVideoMode:
      typeof payload.isVideoMode === "boolean" ? payload.isVideoMode : undefined,
    connectionStatus: "active",
  });
}

function isValidConnectionStatus(value: unknown): value is ConnectionStatus {
  return value === "disconnected" || value === "connected_idle" || value === "active";
}

function ensureInitialized(): Promise<void> {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    if (!isTauriRuntime()) {
      return;
    }

    try {
      await listen<string>("vybr:connection", (event) => {
        if (isValidConnectionStatus(event.payload)) {
          applyConnectionStatus(event.payload);
        }
      });

      await listen<WsPlaybackPayload>("vybr:playback", (event) => {
        if (event.payload && typeof event.payload === "object") {
          applyPlaybackPayload(event.payload);
        }
      });

      const snapshot = await invoke<SyncSnapshot>("get_sync_snapshot");
      if (snapshot && isValidConnectionStatus(snapshot.connectionStatus)) {
        if (snapshot.connectionStatus === "active" && snapshot.playback) {
          applyPlaybackPayload(snapshot.playback);
        } else {
          applyConnectionStatus(snapshot.connectionStatus);
        }
      }
    } catch (err) {
      console.error("[vybr-sync] Failed to initialize sync clock:", err);
    }
  })();

  return initPromise;
}

export const syncClock = {
  getCurrentTime(syncOffsetSec = 0): number {
    const raw = getRawTime();
    const shifted = raw + syncOffsetSec;
    if (duration > 0) {
      return Math.max(0, Math.min(duration, shifted));
    }
    return Math.max(0, shifted);
  },

  getLastDriftMs(): number {
    return lastDriftMs;
  },

  getSnapshot(): PlaybackState {
    return snapshotState;
  },

  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    void ensureInitialized();
    return () => {
      listeners.delete(listener);
    };
  },
};

export function usePlaybackSync(): PlaybackState {
  const [state, setState] = useState<PlaybackState>(() => syncClock.getSnapshot());

  useEffect(() => {
    setState(syncClock.getSnapshot());
    return syncClock.subscribe(() => {
      setState(syncClock.getSnapshot());
    });
  }, []);

  return state;
}

export async function sendPlaybackCommand(cmd: WsCommand): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }
  await invoke("send_ws_command", { cmd });
}
