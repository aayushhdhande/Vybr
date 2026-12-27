const WS_URL = "ws://127.0.0.1:47291";
const BACKOFF_MS = [1000, 2000, 5000];
const PING_INTERVAL_MS = 20000;
const WATCHDOG_ALARM_NAME = "vybr-ws-watchdog";

/** @type {WebSocket | null} */
let ws = null;
let backoffIndex = 0;
let reconnectTimer = null;
let pingTimer = null;

/**
 * Connected YouTube Music tab ports and their latest state.
 * @type {Map<chrome.runtime.Port, { payload: object | null, isIdle: boolean, updatedAt: number }>}
 */
const ports = new Map();

function ensureWatchdogAlarm() {
  try {
    chrome.alarms.get(WATCHDOG_ALARM_NAME, (existing) => {
      if (!existing) {
        chrome.alarms.create(WATCHDOG_ALARM_NAME, { periodInMinutes: 1 });
      }
    });
  } catch {
    // Ignore alarm registration failures during worker teardown.
  }
}

function clearTimers() {
  if (pingTimer !== null) {
    clearInterval(pingTimer);
    pingTimer = null;
  }
}

function clearReconnectTimer() {
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function sendWs(message) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Choose the preferred YouTube Music tab:
 * 1. Currently playing tab (most recently updated)
 * 2. Any tab with a loaded track (most recently updated)
 * 3. null
 */
function selectActiveEntry() {
  let bestPlaying = null;
  let bestLoaded = null;

  for (const [port, state] of ports.entries()) {
    if (state.isIdle || !state.payload) continue;
    if (state.payload.isPlaying) {
      if (!bestPlaying || state.updatedAt > bestPlaying.state.updatedAt) {
        bestPlaying = { port, state };
      }
    } else if (!bestLoaded || state.updatedAt > bestLoaded.state.updatedAt) {
      bestLoaded = { port, state };
    }
  }

  return bestPlaying || bestLoaded;
}

function selectCommandTargetPort() {
  const active = selectActiveEntry();
  if (active) return active.port;

  let latestPort = null;
  let latestTime = -1;
  for (const [port, state] of ports.entries()) {
    if (state.updatedAt > latestTime) {
      latestTime = state.updatedAt;
      latestPort = port;
    }
  }
  return latestPort;
}

function pushActiveOrIdle() {
  const active = selectActiveEntry();
  if (active && active.state.payload) {
    sendWs({ type: "playback", payload: active.state.payload });
  } else {
    sendWs({ type: "idle" });
  }
}

function scheduleReconnect() {
  if (reconnectTimer !== null) return;
  const delay = BACKOFF_MS[Math.min(backoffIndex, BACKOFF_MS.length - 1)];
  backoffIndex = Math.min(backoffIndex + 1, BACKOFF_MS.length - 1);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectWebSocket();
  }, delay);
}

function isValidCommand(msg) {
  if (!msg || typeof msg !== "object" || typeof msg.type !== "string") {
    return false;
  }
  if (msg.type === "togglePlay" || msg.type === "next" || msg.type === "prev") {
    return true;
  }
  if (msg.type === "seek" && typeof msg.time === "number" && Number.isFinite(msg.time)) {
    return true;
  }
  return false;
}

function connectWebSocket() {
  if (
    ws &&
    (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)
  ) {
    return;
  }

  clearReconnectTimer();

  let socket;
  try {
    socket = new WebSocket(WS_URL);
  } catch {
    scheduleReconnect();
    return;
  }

  ws = socket;

  socket.addEventListener("open", () => {
    if (ws !== socket) return;
    backoffIndex = 0;
    clearTimers();

    pingTimer = setInterval(() => {
      sendWs({ type: "ping" });
    }, PING_INTERVAL_MS);

    pushActiveOrIdle();
  });

  socket.addEventListener("message", (event) => {
    if (ws !== socket || typeof event.data !== "string") return;
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }

    if (!msg || msg.type === "pong") {
      return;
    }

    if (isValidCommand(msg)) {
      const targetPort = selectCommandTargetPort();
      if (targetPort) {
        try {
          targetPort.postMessage(msg);
        } catch {
          ports.delete(targetPort);
          pushActiveOrIdle();
        }
      }
    }
  });

  socket.addEventListener("close", () => {
    if (ws === socket) {
      ws = null;
      clearTimers();
    }
    scheduleReconnect();
  });

  socket.addEventListener("error", () => {
    // 'close' event will handle cleanup and scheduling reconnect.
  });
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "vybr-ytm") return;

  ports.set(port, { payload: null, isIdle: true, updatedAt: Date.now() });
  ensureWatchdogAlarm();
  connectWebSocket();

  port.onMessage.addListener((msg) => {
    if (!msg || typeof msg !== "object") return;
    const entry = ports.get(port);
    if (!entry) return;

    if (msg.type === "playback" && msg.payload && typeof msg.payload === "object") {
      entry.payload = msg.payload;
      entry.isIdle = false;
      entry.updatedAt = Date.now();
      connectWebSocket();

      const active = selectActiveEntry();
      if (active && active.port === port) {
        sendWs({ type: "playback", payload: msg.payload });
      }
    } else if (msg.type === "idle") {
      entry.payload = null;
      entry.isIdle = true;
      entry.updatedAt = Date.now();
      pushActiveOrIdle();
    }
  });

  port.onDisconnect.addListener(() => {
    ports.delete(port);
    pushActiveOrIdle();
  });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === WATCHDOG_ALARM_NAME) {
    connectWebSocket();
  }
});

chrome.runtime.onInstalled.addListener(() => {
  ensureWatchdogAlarm();
  connectWebSocket();
});

chrome.runtime.onStartup.addListener(() => {
  ensureWatchdogAlarm();
  connectWebSocket();
});

// Initial wake setup
ensureWatchdogAlarm();
connectWebSocket();
