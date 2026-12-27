import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { ConnectionStatus, WsCommand, WsPlaybackPayload } from "../types/vybr";

export interface TransportSnapshot {
  connectionStatus: ConnectionStatus;
  playback: WsPlaybackPayload | null;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const BACKOFF_MS = [1000, 2000, 5000] as const;
const PING_INTERVAL_MS = 20000;

type PlaybackListener = (payload: WsPlaybackPayload) => void;
type ConnectionListener = (status: ConnectionStatus) => void;
type HostLinkListener = (connected: boolean) => void;

const playbackListeners = new Set<PlaybackListener>();
const connectionListeners = new Set<ConnectionListener>();
const hostLinkListeners = new Set<HostLinkListener>();

let ws: WebSocket | null = null;
let wsStarted = false;
let wsBackoffIdx = 0;
let wsReconnectTimer: number | null = null;
let wsPingTimer: number | null = null;
let wsConnectedToHost = false;
let lastBrowserSnapshot: TransportSnapshot = {
  connectionStatus: "disconnected",
  playback: null,
};

function notifyHostLink(connected: boolean): void {
  if (wsConnectedToHost === connected) return;
  wsConnectedToHost = connected;
  for (const fn of hostLinkListeners) {
    fn(connected);
  }
}

function clearWsTimers(): void {
  if (wsPingTimer !== null) {
    window.clearInterval(wsPingTimer);
    wsPingTimer = null;
  }
}

function scheduleWsReconnect(): void {
  if (wsReconnectTimer !== null) return;
  const delay = BACKOFF_MS[Math.min(wsBackoffIdx, BACKOFF_MS.length - 1)];
  wsBackoffIdx = Math.min(wsBackoffIdx + 1, BACKOFF_MS.length - 1);
  wsReconnectTimer = window.setTimeout(() => {
    wsReconnectTimer = null;
    connectBrowserWs();
  }, delay);
}

function isValidStatus(v: unknown): v is ConnectionStatus {
  return v === "disconnected" || v === "connected_idle" || v === "active";
}

function connectBrowserWs(): void {
  if (typeof window === "undefined") return;
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
    return;
  }

  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  const url = `${proto}//${window.location.host}/ws`;

  let socket: WebSocket;
  try {
    socket = new WebSocket(url);
  } catch {
    notifyHostLink(false);
    scheduleWsReconnect();
    return;
  }
  ws = socket;

  socket.addEventListener("open", () => {
    if (ws !== socket) return;
    wsBackoffIdx = 0;
    notifyHostLink(true);
    clearWsTimers();
    wsPingTimer = window.setInterval(() => {
      if (socket.readyState === WebSocket.OPEN) {
        try {
          socket.send(JSON.stringify({ type: "ping" }));
        } catch {
          // Ignore send errors; close handler reconnects cleanly.
        }
      }
    }, PING_INTERVAL_MS);
  });

  socket.addEventListener("message", (event) => {
    if (ws !== socket || typeof event.data !== "string") return;
    try {
      const msg = JSON.parse(event.data) as {
        type?: string;
        status?: unknown;
        payload?: unknown;
      };
      if (msg.type === "connection" && isValidStatus(msg.status)) {
        lastBrowserSnapshot = {
          ...lastBrowserSnapshot,
          connectionStatus: msg.status,
          playback:
            msg.status === "connected_idle" ? null : lastBrowserSnapshot.playback,
        };
        for (const fn of connectionListeners) {
          fn(msg.status);
        }
      } else if (
        msg.type === "playback" &&
        msg.payload &&
        typeof msg.payload === "object"
      ) {
        const pb = msg.payload as WsPlaybackPayload;
        lastBrowserSnapshot = {
          connectionStatus: "active",
          playback: pb,
        };
        for (const fn of playbackListeners) {
          fn(pb);
        }
      }
    } catch {
      // Ignore malformed frame safely.
    }
  });

  socket.addEventListener("close", () => {
    if (ws !== socket) return;
    ws = null;
    clearWsTimers();
    notifyHostLink(false);
    for (const fn of connectionListeners) {
      fn("disconnected");
    }
    scheduleWsReconnect();
  });

  socket.addEventListener("error", () => {
    if (ws !== socket) return;
    try {
      socket.close();
    } catch {
      // Close handler triggers reconnect.
    }
  });
}

function ensureBrowserWs(): void {
  if (wsStarted || isTauriRuntime() || typeof window === "undefined") return;
  wsStarted = true;
  connectBrowserWs();
  window.addEventListener("beforeunload", () => {
    clearWsTimers();
    if (wsReconnectTimer !== null) {
      window.clearTimeout(wsReconnectTimer);
      wsReconnectTimer = null;
    }
    if (ws) {
      try {
        ws.close();
      } catch {
        // Ignore teardown error.
      }
      ws = null;
    }
  });
}

export function subscribeHostLink(listener: HostLinkListener): () => void {
  if (isTauriRuntime()) {
    listener(true);
    return () => {};
  }
  ensureBrowserWs();
  hostLinkListeners.add(listener);
  listener(wsConnectedToHost);
  return () => {
    hostLinkListeners.delete(listener);
  };
}

export async function subscribeConnection(
  listener: ConnectionListener,
): Promise<() => void> {
  if (isTauriRuntime()) {
    return listen<string>("vybr:connection", (event) => {
      if (isValidStatus(event.payload)) {
        listener(event.payload);
      }
    });
  }
  ensureBrowserWs();
  connectionListeners.add(listener);
  return () => {
    connectionListeners.delete(listener);
  };
}

export async function subscribePlayback(
  listener: PlaybackListener,
): Promise<() => void> {
  if (isTauriRuntime()) {
    return listen<WsPlaybackPayload>("vybr:playback", (event) => {
      if (event.payload && typeof event.payload === "object") {
        listener(event.payload);
      }
    });
  }
  ensureBrowserWs();
  playbackListeners.add(listener);
  return () => {
    playbackListeners.delete(listener);
  };
}

export async function fetchInitialSnapshot(): Promise<TransportSnapshot | null> {
  if (isTauriRuntime()) {
    return invoke<TransportSnapshot>("get_sync_snapshot");
  }
  ensureBrowserWs();
  return lastBrowserSnapshot;
}

export async function sendTransportCommand(cmd: WsCommand): Promise<void> {
  if (isTauriRuntime()) {
    await invoke("send_ws_command", { cmd });
    return;
  }
  ensureBrowserWs();
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: "command", cmd }));
  }
}

/**
 * Exact contract matching src-tauri/src/net_fetch.rs `fetch_lyrics_api`:
 * - returns `string` body on HTTP 200
 * - returns `null` on HTTP 404
 * - throws `Error` on non-200 / non-404 or network failure
 */
export async function fetchLyricsApi(url: string): Promise<string | null> {
  if (isTauriRuntime()) {
    return invoke<string | null>("fetch_lyrics_api", { url });
  }
  const resp = await fetch(`/api/proxy?url=${encodeURIComponent(url)}`);
  if (resp.status === 200) {
    return resp.text();
  }
  if (resp.status === 404) {
    return null;
  }
  throw new Error(`Proxy returned HTTP ${resp.status}`);
}

/**
 * Fetch album artwork as a CORS-safe data URL in both Tauri desktop and
 * LAN remote browsers (via the strictly allowlisted /api/artwork endpoint).
 */
export async function fetchArtworkDataUrl(url: string): Promise<string> {
  if (isTauriRuntime()) {
    return invoke<string>("fetch_artwork_data_url", { url });
  }
  const resp = await fetch(`/api/artwork?url=${encodeURIComponent(url)}`);
  if (!resp.ok) {
    throw new Error(`Artwork proxy returned HTTP ${resp.status}`);
  }
  return resp.text();
}
