(() => {
  const PORT_NAME = "vybr-ytm";
  const BACKOFF_MS = [1000, 2000, 5000];
  const HEARTBEAT_MS = 100;
  const CONFIRM_PUSH_DELAY_MS = 150;
  const META_CACHE_MAX_AGE_MS = 500;
  const TIMEUPDATE_MIN_GAP_MS = 80;
  const VIDEO_EVENTS = [
    "play",
    "playing",
    "pause",
    "waiting",
    "stalled",
    "seeking",
    "seeked",
    "canplay",
    "ratechange",
    "ended",
    "loadedmetadata",
    "durationchange",
    "timeupdate",
  ];

  /** @type {chrome.runtime.Port | null} */
  let port = null;
  let backoffIndex = 0;
  let reconnectTimer = null;
  let heartbeatTimer = null;
  let confirmTimer = null;
  let metadataDebounceTimer = null;

  /** @type {HTMLVideoElement | null} */
  let currentVideo = null;
  /** @type {Element | null} */
  let currentPlayerBar = null;
  /** @type {Element | null} */
  let currentPlayerContainer = null;

  /** @type {MutationObserver | null} */
  let playerBarObserver = null;
  /** @type {MutationObserver | null} */
  let adObserver = null;

  let isBuffering = false;
  let lastSentIdle = false;
  let lastAdShowing = false;
  let contextInvalidated = false;

  /** @type {{ videoId: string, title: string, artist: string, album?: string, artworkUrl: string | null } | null} */
  let cachedMeta = null;
  let lastMetaScrapeMs = 0;
  let lastVideoId = null;
  let videoIdChangedPerfMs = -Infinity;
  let lastPushPerfMs = 0;
  let lastTimeUpdateVal = NaN;

  const LABEL_CHANNEL_RE =
    /vevo|topic|records|official|music|lyrics|soundtrack|t-series|sony|zee|yrf|tips|saregama|atlantic|warner|universal/i;
  const VERSION_SUFFIX_RE =
    /\b(from\b|official|lyric|audio|video|full\s+(song|video)|remix|mix|acoustic|live|single|radio\s+edit|instrumental|slowed|sped\s+up|reprise|unplugged|version|edit|remaster|deluxe|ost|theme|soundtrack)\b/i;
  const NOISE_SEGMENT_RE =
    /\bviews?\b|\blikes?\b|\bplays?\b|^\d{4}$|^\d+:\d{2}(:\d{2})?$/i;

  function normalizeCompare(str) {
    return (str || "")
      .toLowerCase()
      .replace(/[®™©]/g, "")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function cleanArtistText(raw) {
    return (raw || "")
      .replace(/\s*-\s*topic\b/gi, "")
      .replace(/\s*\bvevo\b/gi, "")
      .replace(/\s*\bofficial\b/gi, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function maybeSplitArtistTitle(rawTitle, rawArtist) {
    let title = (rawTitle || "").replace(/\s+/g, " ").trim();
    let artist = cleanArtistText(rawArtist);
    const sepIdx = title.indexOf(" - ");
    if (sepIdx > 0 && sepIdx < title.length - 3) {
      const left = cleanArtistText(title.slice(0, sepIdx));
      const right = title.slice(sepIdx + 3).trim();
      const leftNorm = normalizeCompare(left);
      const artistNorm = normalizeCompare(artist);
      const leftMatchesArtist =
        leftNorm.length >= 2 &&
        artistNorm.length >= 2 &&
        (leftNorm.includes(artistNorm) || artistNorm.includes(leftNorm));
      const channelUpload =
        LABEL_CHANNEL_RE.test(rawArtist || "") && !VERSION_SUFFIX_RE.test(right);
      if (leftMatchesArtist || channelUpload) {
        if (!artist || channelUpload) {
          artist = left;
        }
        title = right;
      }
    }
    return { title, artist };
  }

  function hashString(input) {
    let hash = 2166136261;
    for (let i = 0; i < input.length; i += 1) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return `ytm_${(hash >>> 0).toString(16)}`;
  }

  function extractWatchParam(href) {
    if (!href || typeof href !== "string") return null;
    try {
      const url = new URL(href, window.location.origin);
      const v = url.searchParams.get("v");
      return v && v.trim() ? v.trim() : null;
    } catch {
      return null;
    }
  }

  function extractArtworkUrl() {
    const img =
      document.querySelector("ytmusic-player-bar .middle-controls img.image") ||
      document.querySelector("ytmusic-player-bar img.image");
    const raw = img ? img.getAttribute("src") || img.src || "" : "";
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith("data:")) {
      return null;
    }
    if (/=w\d+-h\d+/.test(trimmed)) {
      return trimmed.replace(/=w\d+-h\d+/, "=w544-h544");
    }
    return trimmed;
  }

  function extractVideoId(title, artist, artworkUrl) {
    const titleLink = document.querySelector(
      '#movie_player a.ytp-title-link[href*="watch?v="]'
    );
    const fromTitleLink = extractWatchParam(
      titleLink ? titleLink.getAttribute("href") : null
    );
    if (fromTitleLink) return fromTitleLink;

    const barLink = document.querySelector(
      'ytmusic-player-bar a[href*="watch?v="]'
    );
    const fromBarLink = extractWatchParam(
      barLink ? barLink.getAttribute("href") : null
    );
    if (fromBarLink) return fromBarLink;

    const fromLocation = extractWatchParam(window.location.href);
    if (fromLocation) return fromLocation;

    if (artworkUrl) {
      const match = artworkUrl.match(/i\.ytimg\.com\/vi\/([^/]+)\//);
      if (match && match[1]) {
        return match[1];
      }
    }

    return hashString(`${title}::${artist}`);
  }

  function isAdShowing() {
    return Boolean(document.querySelector(".html5-video-player.ad-showing"));
  }

  function extractMetadata() {
    const titleEl = document.querySelector(
      "ytmusic-player-bar yt-formatted-string.title"
    );
    const domTitle = titleEl ? (titleEl.textContent || "").trim() : "";
    if (!domTitle) {
      return null;
    }

    let artist = "";
    let album = "";

    // Use MediaSession metadata ONLY when its title matches the DOM player-bar title.
    const msMeta =
      typeof navigator !== "undefined" && navigator.mediaSession
        ? navigator.mediaSession.metadata
        : null;
    if (
      msMeta &&
      msMeta.title &&
      normalizeCompare(msMeta.title) === normalizeCompare(domTitle)
    ) {
      if (typeof msMeta.artist === "string") {
        artist = msMeta.artist.trim();
      }
      if (typeof msMeta.album === "string") {
        const candidateAlbum = msMeta.album.trim();
        if (candidateAlbum && !NOISE_SEGMENT_RE.test(candidateAlbum)) {
          album = candidateAlbum;
        }
      }
    }

    const bylineEl =
      document.querySelector(".byline.ytmusic-player-bar") ||
      document.querySelector("ytmusic-player-bar .byline");

    if (bylineEl) {
      const rawByline = bylineEl.textContent || "";
      const segments = rawByline
        .split("•")
        .map((s) => s.replace(/\s+/g, " ").trim())
        .filter((s) => s.length > 0 && !NOISE_SEGMENT_RE.test(s));

      if (!artist && segments.length > 0) {
        artist = segments[0];
      }

      if (!album) {
        const albumLink = bylineEl.querySelector('a[href*="browse/MPREb_"]');
        const linkText = albumLink
          ? (albumLink.textContent || "").replace(/\s+/g, " ").trim()
          : "";
        if (linkText && !NOISE_SEGMENT_RE.test(linkText)) {
          album = linkText;
        } else if (segments.length >= 2) {
          album = segments[1];
        }
      }
    }

    const split = maybeSplitArtistTitle(domTitle, artist);
    const title = split.title;
    const cleanedArtist = split.artist;

    const artworkUrl = extractArtworkUrl();
    const videoId = extractVideoId(title, cleanedArtist, artworkUrl);

    const meta = {
      videoId,
      title,
      artist: cleanedArtist,
      artworkUrl,
    };
    if (album) {
      meta.album = album;
    }
    return meta;
  }

  function getMetadata(forceRefresh) {
    const now = performance.now();
    const inPostSwitchWindow = now - videoIdChangedPerfMs < 2000;
    if (
      !forceRefresh &&
      !inPostSwitchWindow &&
      cachedMeta !== null &&
      now - lastMetaScrapeMs <= META_CACHE_MAX_AGE_MS
    ) {
      return cachedMeta;
    }
    const meta = extractMetadata();
    if (meta && meta.videoId !== lastVideoId) {
      lastVideoId = meta.videoId;
      videoIdChangedPerfMs = now;
    } else if (!meta && lastVideoId !== null) {
      lastVideoId = null;
      videoIdChangedPerfMs = now;
    }
    cachedMeta = meta;
    lastMetaScrapeMs = now;
    return meta;
  }

  function safePostMessage(message) {
    if (!port) return false;
    try {
      port.postMessage(message);
      return true;
    } catch {
      handlePortDisconnect();
      return false;
    }
  }

  function stopHeartbeat() {
    if (heartbeatTimer !== null) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  }

  function clearConfirmTimer() {
    if (confirmTimer !== null) {
      clearTimeout(confirmTimer);
      confirmTimer = null;
    }
  }

  function scheduleConfirmPush() {
    clearConfirmTimer();
    confirmTimer = setTimeout(() => {
      confirmTimer = null;
      emitState();
    }, CONFIRM_PUSH_DELAY_MS);
  }

  function syncHeartbeat(isPlaying) {
    if (isPlaying && !isAdShowing() && !isBuffering) {
      if (heartbeatTimer === null) {
        heartbeatTimer = setInterval(() => {
          emitState();
        }, HEARTBEAT_MS);
      }
    } else {
      stopHeartbeat();
    }
  }

  function emitState(forceMetaRefresh) {
    if (contextInvalidated) {
      stopHeartbeat();
      clearConfirmTimer();
      return;
    }

    const adNow = isAdShowing();
    if (adNow) {
      lastAdShowing = true;
      stopHeartbeat();
      clearConfirmTimer();
      return;
    }
    lastAdShowing = false;

    const meta = getMetadata(Boolean(forceMetaRefresh));
    if (!meta) {
      stopHeartbeat();
      clearConfirmTimer();
      if (!lastSentIdle && safePostMessage({ type: "idle" })) {
        lastSentIdle = true;
      }
      return;
    }

    const video = findVideo();
    const currentTime =
      video && Number.isFinite(video.currentTime) ? video.currentTime : 0;
    const duration =
      video && Number.isFinite(video.duration) ? video.duration : 0;
    const playbackRate =
      video && Number.isFinite(video.playbackRate) && video.playbackRate > 0
        ? video.playbackRate
        : 1.0;
    const isPlaying = Boolean(
      video &&
        !video.paused &&
        !video.ended &&
        !isBuffering &&
        video.readyState >= 3
    );

    const payload = {
      videoId: meta.videoId,
      title: meta.title,
      artist: meta.artist,
      artworkUrl: meta.artworkUrl,
      currentTime,
      duration,
      isPlaying,
      playbackRate,
      sentAt: Date.now(),
    };
    if (meta.album) {
      payload.album = meta.album;
    }

    if (safePostMessage({ type: "playback", payload })) {
      lastSentIdle = false;
      lastPushPerfMs = performance.now();
    }
    syncHeartbeat(isPlaying);
  }

  function scheduleMetadataPush() {
    if (metadataDebounceTimer !== null) {
      clearTimeout(metadataDebounceTimer);
    }
    metadataDebounceTimer = setTimeout(() => {
      metadataDebounceTimer = null;
      emitState(true);
    }, 50);
  }

  function findVideo() {
    return (
      document.querySelector("#movie_player video.html5-main-video") ||
      document.querySelector("video.html5-main-video") ||
      document.querySelector("video")
    );
  }

  function handleVideoEvent(event) {
    const type = event && event.type ? event.type : "";
    if (type === "timeupdate") {
      const video = currentVideo || findVideo();
      if (!video) return;

      const curTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
      if (
        isBuffering &&
        !video.paused &&
        !video.ended &&
        video.readyState >= 3 &&
        Number.isFinite(lastTimeUpdateVal) &&
        Math.abs(curTime - lastTimeUpdateVal) > 0.01
      ) {
        isBuffering = false;
      }
      lastTimeUpdateVal = curTime;

      const activePlaying =
        !video.paused && !video.ended && !isBuffering && video.readyState >= 3;
      if (
        activePlaying &&
        !isAdShowing() &&
        performance.now() - lastPushPerfMs >= TIMEUPDATE_MIN_GAP_MS
      ) {
        emitState(false);
      }
      return;
    }

    if (type === "waiting" || type === "stalled" || type === "seeking") {
      isBuffering = true;
      clearConfirmTimer();
      emitState(false);
      return;
    }
    if (type === "playing") {
      isBuffering = false;
      emitState(false);
      scheduleConfirmPush();
      return;
    }
    if (type === "seeked") {
      isBuffering = false;
      emitState(true);
      scheduleConfirmPush();
      return;
    }
    if (type === "canplay") {
      isBuffering = false;
      emitState(false);
      return;
    }
    if (type === "pause" || type === "ended") {
      isBuffering = false;
      clearConfirmTimer();
      emitState(false);
      return;
    }
    if (type === "play" || type === "loadedmetadata" || type === "durationchange") {
      emitState(true);
      return;
    }
    emitState(false);
  }

  function attachVideo(video) {
    if (video === currentVideo) return;

    if (currentVideo) {
      for (const evt of VIDEO_EVENTS) {
        currentVideo.removeEventListener(evt, handleVideoEvent);
      }
    }

    currentVideo = video;
    isBuffering = false;
    lastTimeUpdateVal = video && Number.isFinite(video.currentTime) ? video.currentTime : NaN;
    clearConfirmTimer();

    if (currentVideo) {
      for (const evt of VIDEO_EVENTS) {
        currentVideo.addEventListener(evt, handleVideoEvent);
      }
    }
  }

  function attachPlayerBarObserver(playerBar) {
    if (playerBar === currentPlayerBar) return;

    if (playerBarObserver) {
      playerBarObserver.disconnect();
      playerBarObserver = null;
    }

    currentPlayerBar = playerBar;
    if (!currentPlayerBar) return;

    playerBarObserver = new MutationObserver(() => {
      scheduleMetadataPush();
    });

    playerBarObserver.observe(currentPlayerBar, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["src", "href"],
    });
  }

  function attachAdObserver(playerContainer) {
    if (playerContainer === currentPlayerContainer) return;

    if (adObserver) {
      adObserver.disconnect();
      adObserver = null;
    }

    currentPlayerContainer = playerContainer;
    if (!currentPlayerContainer) return;

    adObserver = new MutationObserver(() => {
      const adNow = isAdShowing();
      if (adNow !== lastAdShowing) {
        lastAdShowing = adNow;
        if (adNow) {
          stopHeartbeat();
          clearConfirmTimer();
        } else {
          emitState();
        }
      }
    });

    adObserver.observe(currentPlayerContainer, {
      attributes: true,
      attributeFilter: ["class"],
    });
  }

  function syncDomHooks() {
    const video = findVideo();
    if (video !== currentVideo) {
      attachVideo(video);
      emitState(true);
    }

    const playerBar = document.querySelector("ytmusic-player-bar");
    if (playerBar !== currentPlayerBar) {
      attachPlayerBarObserver(playerBar);
      emitState(true);
    }

    const playerContainer = document.querySelector(".html5-video-player");
    if (playerContainer !== currentPlayerContainer) {
      attachAdObserver(playerContainer);
    }
  }

  function handleCommand(cmd) {
    if (!cmd || typeof cmd !== "object" || typeof cmd.type !== "string") {
      return;
    }

    const video = findVideo();

    if (cmd.type === "togglePlay") {
      const btn = document.querySelector("ytmusic-player-bar #play-pause-button");
      if (btn && typeof btn.click === "function") {
        btn.click();
      } else if (video) {
        if (video.paused) {
          video.play().catch(() => {});
        } else {
          video.pause();
        }
      }
      setTimeout(emitState, 60);
    } else if (cmd.type === "next") {
      const btn = document.querySelector("ytmusic-player-bar .next-button");
      if (btn && typeof btn.click === "function") {
        btn.click();
      }
      setTimeout(emitState, 120);
    } else if (cmd.type === "prev") {
      const btn = document.querySelector("ytmusic-player-bar .previous-button");
      if (btn && typeof btn.click === "function") {
        btn.click();
      }
      setTimeout(emitState, 120);
    } else if (cmd.type === "seek" && video && Number.isFinite(cmd.time)) {
      const maxTime =
        Number.isFinite(video.duration) && video.duration > 0
          ? video.duration
          : null;
      const clamped = Math.max(
        0,
        maxTime !== null ? Math.min(maxTime, cmd.time) : cmd.time
      );
      video.currentTime = clamped;
      emitState();
      scheduleConfirmPush();
    }
  }

  function scheduleReconnect() {
    if (contextInvalidated || reconnectTimer !== null) return;
    const delay = BACKOFF_MS[Math.min(backoffIndex, BACKOFF_MS.length - 1)];
    backoffIndex = Math.min(backoffIndex + 1, BACKOFF_MS.length - 1);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connectPort();
    }, delay);
  }

  function handlePortDisconnect() {
    port = null;
    stopHeartbeat();
    clearConfirmTimer();
    if (!contextInvalidated) {
      scheduleReconnect();
    }
  }

  function connectPort() {
    if (contextInvalidated || port) return;

    try {
      if (typeof chrome === "undefined" || !chrome.runtime || !chrome.runtime.id) {
        contextInvalidated = true;
        stopHeartbeat();
        clearConfirmTimer();
        return;
      }

      const nextPort = chrome.runtime.connect({ name: PORT_NAME });
      port = nextPort;
      backoffIndex = 0;

      nextPort.onMessage.addListener((msg) => {
        handleCommand(msg);
      });

      nextPort.onDisconnect.addListener(() => {
        if (port === nextPort) {
          handlePortDisconnect();
        }
      });

      lastSentIdle = false;
      emitState(true);
    } catch {
      port = null;
      if (typeof chrome === "undefined" || !chrome.runtime || !chrome.runtime.id) {
        contextInvalidated = true;
        stopHeartbeat();
        clearConfirmTimer();
        return;
      }
      scheduleReconnect();
    }
  }

  const rootObserver = new MutationObserver(() => {
    syncDomHooks();
  });

  if (document.body) {
    rootObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  syncDomHooks();
  connectPort();
})();
