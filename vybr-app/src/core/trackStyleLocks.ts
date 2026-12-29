import { STYLE_OPTIONS } from "./settingsStore";
import type { StyleId } from "../types/vybr";

export interface TrackStyleLockEntry {
  styleId: StyleId;
  title?: string;
  artist?: string;
  updatedAt: number;
}

const STORAGE_KEY = "vybr:track-style-locks:v1";
const MAX_LOCKED_TRACKS = 300;

const VALID_STYLE_IDS = new Set<string>(STYLE_OPTIONS.map((s) => s.id));

function readLockMap(): Record<string, TrackStyleLockEntry> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const clean: Record<string, TrackStyleLockEntry> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (!key || !val || typeof val !== "object") continue;
      const entry = val as Partial<TrackStyleLockEntry>;
      if (typeof entry.styleId !== "string" || !VALID_STYLE_IDS.has(entry.styleId)) {
        continue;
      }
      clean[key] = {
        styleId: entry.styleId as StyleId,
        title: typeof entry.title === "string" ? entry.title : undefined,
        artist: typeof entry.artist === "string" ? entry.artist : undefined,
        updatedAt:
          typeof entry.updatedAt === "number" && Number.isFinite(entry.updatedAt)
            ? entry.updatedAt
            : 0,
      };
    }
    return clean;
  } catch {
    return {};
  }
}

function writeLockMap(map: Record<string, TrackStyleLockEntry>): void {
  try {
    const entries = Object.entries(map);
    if (entries.length > MAX_LOCKED_TRACKS) {
      entries.sort((a, b) => a[1].updatedAt - b[1].updatedAt);
      const dropCount = entries.length - MAX_LOCKED_TRACKS;
      for (let i = 0; i < dropCount; i += 1) {
        delete map[entries[i][0]];
      }
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or private-browsing errors safely.
  }
}

export function getTrackStyleLock(trackKey: string | null | undefined): StyleId | null {
  if (!trackKey) return null;
  const map = readLockMap();
  const entry = map[trackKey];
  if (!entry || !VALID_STYLE_IDS.has(entry.styleId)) return null;
  return entry.styleId;
}

export function setTrackStyleLock(
  trackKey: string,
  styleId: StyleId,
  meta?: { title?: string; artist?: string },
): void {
  if (!trackKey || !VALID_STYLE_IDS.has(styleId)) return;
  const map = readLockMap();
  map[trackKey] = {
    styleId,
    title: meta?.title?.trim() || undefined,
    artist: meta?.artist?.trim() || undefined,
    updatedAt: Date.now(),
  };
  writeLockMap(map);
}

export function removeTrackStyleLock(trackKey: string): void {
  if (!trackKey) return;
  const map = readLockMap();
  if (!(trackKey in map)) return;
  delete map[trackKey];
  writeLockMap(map);
}

export function clearAllTrackStyleLocks(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors safely.
  }
}

export function getTrackStyleLockCount(): number {
  return Object.keys(readLockMap()).length;
}
