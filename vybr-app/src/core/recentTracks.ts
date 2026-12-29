export interface RecentTrackEntry {
  key: string;
  title: string;
  artist: string;
  artworkUrl: string;
}

const STORAGE_KEY = "vybr:recent-tracks:v1";
const MAX_RECENT_TRACKS = 6;

const IGNORED_TITLES = new Set<string>([
  "",
  "unknown",
  "unknown title",
  "unknown track",
  "youtube music",
  "untitled",
  "advertisement",
]);

/**
 * Normalizes a track's title + artist into a stable deduplication key.
 * Returns empty string for blank or placeholder tracks.
 */
export function normalizeTrackKey(
  title: string | null | undefined,
  artist: string | null | undefined,
): string {
  const cleanTitle = (title ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!cleanTitle || IGNORED_TITLES.has(cleanTitle)) {
    return "";
  }
  const cleanArtist = (artist ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  return `${cleanTitle}::${cleanArtist}`;
}

export function loadRecentTracks(): RecentTrackEntry[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: RecentTrackEntry[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const entry = item as Partial<RecentTrackEntry>;
      if (
        typeof entry.key !== "string" ||
        !entry.key ||
        typeof entry.title !== "string" ||
        !entry.title.trim() ||
        typeof entry.artworkUrl !== "string" ||
        !entry.artworkUrl.trim()
      ) {
        continue;
      }
      if (seen.has(entry.key)) continue;
      seen.add(entry.key);
      out.push({
        key: entry.key,
        title: entry.title.trim(),
        artist: typeof entry.artist === "string" ? entry.artist.trim() : "",
        artworkUrl: entry.artworkUrl.trim(),
      });
      if (out.length >= MAX_RECENT_TRACKS) break;
    }
    return out;
  } catch {
    return [];
  }
}

function saveRecentTracks(entries: readonly RecentTrackEntry[]): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_RECENT_TRACKS)),
    );
  } catch {
    // Ignore storage quota or private-browsing errors safely.
  }
}

/**
 * Push a previously played track onto the top of the recent stack (newest first),
 * deduplicating by normalized title+artist and excluding the active next track
 * so the currently playing album never appears on both left stand and right stack.
 */
export function recordRecentTrack(
  finishedTrack: {
    title: string;
    artist: string;
    artworkUrl: string | null;
  },
  activeTrack?: {
    title: string;
    artist: string;
  } | null,
): RecentTrackEntry[] {
  const finishedKey = normalizeTrackKey(finishedTrack.title, finishedTrack.artist);
  const artwork = (finishedTrack.artworkUrl ?? "").trim();
  const activeKey = activeTrack
    ? normalizeTrackKey(activeTrack.title, activeTrack.artist)
    : "";

  const current = loadRecentTracks();
  let next = current;

  if (finishedKey && artwork && finishedKey !== activeKey) {
    const newEntry: RecentTrackEntry = {
      key: finishedKey,
      title: finishedTrack.title.trim(),
      artist: (finishedTrack.artist ?? "").trim(),
      artworkUrl: artwork,
    };
    next = [newEntry, ...current.filter((item) => item.key !== finishedKey)];
  }

  if (activeKey) {
    next = next.filter((item) => item.key !== activeKey);
  }

  next = next.slice(0, MAX_RECENT_TRACKS);
  saveRecentTracks(next);
  return next;
}

/**
 * Returns recent tracks filtered so the currently playing track is never duplicated.
 */
export function getRecentTracksExcluding(
  currentTitle: string | null | undefined,
  currentArtist: string | null | undefined,
): RecentTrackEntry[] {
  const activeKey = normalizeTrackKey(currentTitle, currentArtist);
  const all = loadRecentTracks();
  return activeKey ? all.filter((item) => item.key !== activeKey) : all;
}
