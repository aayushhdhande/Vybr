import {
  type CSSProperties,
  type FC,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { resolvePhraseEmojis } from "../core/iconMap";
import type { RendererProps } from "../types/vybr";
import { resolveStyleFont } from "./fontRegistry";
import {
  extractWordsSafe,
  hashString,
  usePrefersReducedMotion,
} from "./styleUtils";
import "./PixelPoster.css";

interface PosterWord {
  origIndex: number;
  text: string;
  startTime: number;
  endTime: number;
}

export interface PixelPosterSplit {
  buildup: PosterWord[];
  heroWords: PosterWord[];
  heroText: string;
  heroStartTime: number;
}

const WEAK_HERO_PARTICLES = new Set<string>([
  "it",
  "up",
  "in",
  "on",
  "to",
  "me",
  "my",
  "so",
  "oh",
  "uh",
]);

const REF_FONT_PX = 100;
const FALLBACK_MONO_ACCENTS = ["#38BDF8", "#FF4D9D"] as const;

let measureCtxCache: CanvasRenderingContext2D | null = null;

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (typeof document === "undefined") return null;
  if (!measureCtxCache) {
    const canvas = document.createElement("canvas");
    measureCtxCache = canvas.getContext("2d");
  }
  return measureCtxCache;
}

function cleanHeroWord(raw: string): string {
  const trimmed = raw.trim();
  // Strip trailing graphic-clutter punctuation (. , ; : " ' ” ’) while preserving ! and ?
  const stripped = trimmed.replace(/[.,;:"'”’]+$/, "");
  return stripped.length > 0 ? stripped : trimmed;
}

function stripForParticleCheck(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "");
}

/**
 * Deterministic chronological split keeping strict reading order:
 * - 1-word line -> solo giant Hero Word
 * - 2+ word line -> last word as Hero Word, all preceding words in buildup
 * - Smart 2-word Hero exception -> ONLY for 3+ word lines ending in a tiny
 *   weak particle preceded by a short word (<= 5 chars), e.g. "LET GO", "HOLD ON"
 */
export function splitLineForPixelPoster(
  words: ReadonlyArray<{ text: string; startTime: number; endTime: number }>,
): PixelPosterSplit {
  if (words.length === 0) {
    return { buildup: [], heroWords: [], heroText: "", heroStartTime: 0 };
  }

  const indexed: PosterWord[] = words.map((w, origIndex) => ({
    origIndex,
    text: w.text,
    startTime: w.startTime,
    endTime: w.endTime,
  }));

  if (indexed.length === 1) {
    const heroText = cleanHeroWord(indexed[0].text).toUpperCase();
    return {
      buildup: [],
      heroWords: indexed,
      heroText,
      heroStartTime: indexed[0].startTime,
    };
  }

  const lastIdx = indexed.length - 1;
  const lastParticle = stripForParticleCheck(indexed[lastIdx].text);
  const prevWord = stripForParticleCheck(indexed[lastIdx - 1].text);
  const useTwoWordHero =
    indexed.length >= 3 &&
    lastParticle.length > 0 &&
    lastParticle.length <= 2 &&
    WEAK_HERO_PARTICLES.has(lastParticle) &&
    prevWord.length > 0 &&
    prevWord.length <= 5;

  const splitAt = useTwoWordHero ? lastIdx - 1 : lastIdx;
  const buildup = indexed.slice(0, splitAt);
  const heroWords = indexed.slice(splitAt);
  const heroText = heroWords
    .map((w) => cleanHeroWord(w.text))
    .join(" ")
    .toUpperCase();

  return {
    buildup,
    heroWords,
    heroText,
    heroStartTime: heroWords[0].startTime,
  };
}

function hasRealWordTimings(
  words: ReadonlyArray<{ startTime: number }>,
): boolean {
  if (words.length < 2) return false;
  const first = words[0].startTime;
  for (let i = 1; i < words.length; i += 1) {
    if (Math.abs(words[i].startTime - first) > 0.02) {
      return true;
    }
  }
  return false;
}

function parseHexRgb(hex: string): [number, number, number] {
  const cleaned = (hex || "").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return [
      parseInt(cleaned[0] + cleaned[0], 16),
      parseInt(cleaned[1] + cleaned[1], 16),
      parseInt(cleaned[2] + cleaned[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return [
      parseInt(cleaned.slice(0, 2), 16),
      parseInt(cleaned.slice(2, 4), 16),
      parseInt(cleaned.slice(4, 6), 16),
    ];
  }
  return [56, 189, 248];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;

  if (delta === 0) return [0, 0, l];
  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let h = 0;
  if (max === rn) h = ((gn - bn) / delta + (gn < bn ? 6 : 0)) / 6;
  else if (max === gn) h = ((bn - rn) / delta + 2) / 6;
  else h = ((rn - gn) / delta + 4) / 6;

  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hueToChannel = (t: number) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };
  return [
    Math.round(hueToChannel(h + 1 / 3) * 255),
    Math.round(hueToChannel(h) * 255),
    Math.round(hueToChannel(h - 1 / 3) * 255),
  ];
}

function toHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

/**
 * Ensures Pixel Poster's Hero Word stays neon-crisp on matte #050507:
 * - Monochrome/grayscale covers fall back deterministically to cyan or hot pink
 * - Otherwise enforces saturation >= 72% and lightness clamped to [58%, 72%]
 */
function resolvePosterAccent(
  hex: string,
  videoId: string | null,
): { hex: string; rgb: string } {
  const [r, g, b] = parseHexRgb(hex);
  const delta = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
  const [h, s, l] = rgbToHsl(r, g, b);

  if (delta < 0.08 || s < 0.14) {
    const fallbackHex =
      FALLBACK_MONO_ACCENTS[hashString(videoId ?? "pixel-poster") % FALLBACK_MONO_ACCENTS.length];
    const [fr, fg, fb] = parseHexRgb(fallbackHex);
    return { hex: fallbackHex, rgb: `${fr}, ${fg}, ${fb}` };
  }

  const nextS = Math.max(0.72, Math.min(1.0, s));
  const nextL = Math.max(0.58, Math.min(0.72, l));
  const [nr, ng, nb] = hslToRgb(h, nextS, nextL);
  return { hex: toHex(nr, ng, nb), rgb: `${nr}, ${ng}, ${nb}` };
}

function getBuildupScaleFactor(wordCount: number): number {
  if (wordCount >= 16) return 0.62;
  if (wordCount >= 13) return 0.7;
  if (wordCount >= 10) return 0.8;
  if (wordCount >= 7) return 0.9;
  return 1.0;
}

const SCENE_SLIDE_MS = 320;

interface PosterSnapshot {
  key: string;
  videoId: string | null;
  lineIdx: number;
  split: PixelPosterSplit;
  heroEmoji: string | null;
  heroFontSizePx: number;
  buildupFactor: number;
}

export const PixelPoster: FC<RendererProps> = ({
  videoId,
  currentTime,
  isPlaying,
  lines,
  activeLineIndex,
  palette,
  settings,
}) => {
  const prefersReduced = usePrefersReducedMotion();
  const isReduced = settings.lightweightMode || prefersReduced;

  const posterRef = useRef<HTMLDivElement | null>(null);
  const [containerSize, setContainerSize] = useState<{ w: number; h: number }>({
    w: 1120,
    h: 520,
  });
  const [fontGen, setFontGen] = useState(0);

  // Measure safe container bounds via ResizeObserver (never inside rAF)
  useLayoutEffect(() => {
    const el = posterRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(120, Math.round(rect.width));
      const h = Math.max(120, Math.round(rect.height));
      setContainerSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };

    update();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Re-measure once Silkscreen (or any user-selected bundled font) finishes loading
  useEffect(() => {
    if (typeof document === "undefined" || !document.fonts) return;
    let active = true;

    void document.fonts.ready.then(() => {
      if (active) setFontGen((g) => g + 1);
    });

    const onLoadingDone = () => {
      if (active) setFontGen((g) => g + 1);
    };
    document.fonts.addEventListener?.("loadingdone", onLoadingDone);
    return () => {
      active = false;
      document.fonts.removeEventListener?.("loadingdone", onLoadingDone);
    };
  }, [settings.fontFamily]);

  const fontFamily = resolveStyleFont("pixel-poster", settings.fontFamily);
  const accent = useMemo(
    () => resolvePosterAccent(palette.primary, videoId),
    [palette.primary, videoId],
  );
  const secondaryAccent = useMemo(
    () => resolvePosterAccent(palette.secondary, `${videoId ?? "pixel-poster"}:sec`),
    [palette.secondary, videoId],
  );

  // Deterministic active/held line resolution (seek-safe)
  let displayLineIdx = activeLineIndex;
  if (displayLineIdx < 0 && lines.length > 0) {
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      if (lines[i].startTime <= currentTime) {
        displayLineIdx = i;
        break;
      }
    }
  }

  const activeLine =
    displayLineIdx >= 0 && displayLineIdx < lines.length
      ? lines[displayLineIdx]
      : null;

  const parsed = useMemo(() => {
    if (!activeLine) return null;
    const rawWords = extractWordsSafe(activeLine);
    if (rawWords.length === 0) return null;
    const split = splitLineForPixelPoster(rawWords);
    const wordSynced =
      activeLine.words.length > 0 && hasRealWordTimings(activeLine.words);

    // Resolve contextual emoji across the full line for accurate phrase/negation matching,
    // then read only the match belonging to the Hero Word(s).
    const lineEmojis = resolvePhraseEmojis(
      rawWords.map((w) => ({
        text: w.text,
        lineIdx: displayLineIdx,
        explicitIconKey: w.iconKey,
      })),
    );
    let heroEmoji: string | null = null;
    for (let i = split.heroWords.length - 1; i >= 0; i -= 1) {
      const match = lineEmojis[split.heroWords[i].origIndex];
      if (match) {
        heroEmoji = match;
        break;
      }
    }

    return {
      split,
      heroEmoji,
      wordSynced,
      lineStart: activeLine.startTime,
    };
  }, [activeLine, displayLineIdx]);

  // Cached offscreen Canvas measurement (runs ONLY on line/font/size change)
  const heroFontSizePx = useMemo(() => {
    if (!parsed || !parsed.split.heroText) return 64;
    const ctx = getMeasureContext();
    const hasBuildup = parsed.split.buildup.length > 0;
    const fitByHeight = containerSize.h * (hasBuildup ? 0.44 : 0.56);
    const minFloor = containerSize.w >= 600 ? 48 : 28;

    if (!ctx) {
      return Math.max(minFloor, Math.min(containerSize.w * 0.16, fitByHeight));
    }

    ctx.font = `700 ${REF_FONT_PX}px ${fontFamily}`;
    const measuredW = ctx.measureText(parsed.split.heroText).width;
    const baseMeasured =
      Number.isFinite(measuredW) && measuredW > 1
        ? measuredW
        : parsed.split.heroText.length * REF_FONT_PX * 0.72;
    // Reserve space for the contextual emoji beside the hero word so nothing clips
    const safeMeasured = baseMeasured + (parsed.heroEmoji ? REF_FONT_PX * 0.92 : 0);

    const fitByWidth = (containerSize.w * 0.9) * (REF_FONT_PX / safeMeasured);
    return Math.round(Math.max(minFloor, Math.min(fitByWidth, fitByHeight)));
  }, [parsed, fontFamily, containerSize.w, containerSize.h, fontGen]);

  const buildupFactor = parsed
    ? getBuildupScaleFactor(parsed.split.buildup.length)
    : 1;

  const currentSnapshot = useMemo<PosterSnapshot | null>(() => {
    if (!parsed || !parsed.split.heroText || displayLineIdx < 0) return null;
    return {
      key: `pp-${videoId ?? "d"}-${displayLineIdx}`,
      videoId,
      lineIdx: displayLineIdx,
      split: parsed.split,
      heroEmoji: parsed.heroEmoji,
      heroFontSizePx,
      buildupFactor,
    };
  }, [parsed, videoId, displayLineIdx, heroFontSizePx, buildupFactor]);

  const [exitingScene, setExitingScene] = useState<PosterSnapshot | null>(null);
  const prevSceneRef = useRef<PosterSnapshot | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const shouldSlideIn =
    !isReduced &&
    isPlaying &&
    currentSnapshot !== null &&
    prevSceneRef.current !== null &&
    prevSceneRef.current.videoId === currentSnapshot.videoId &&
    prevSceneRef.current.lineIdx !== currentSnapshot.lineIdx &&
    Math.abs(currentSnapshot.lineIdx - prevSceneRef.current.lineIdx) <= 2;

  useEffect(() => {
    const prev = prevSceneRef.current;
    prevSceneRef.current = currentSnapshot;

    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }

    const canSlide =
      !isReduced &&
      isPlaying &&
      prev !== null &&
      currentSnapshot !== null &&
      prev.videoId === currentSnapshot.videoId &&
      prev.lineIdx !== currentSnapshot.lineIdx &&
      Math.abs(currentSnapshot.lineIdx - prev.lineIdx) <= 2;

    if (canSlide) {
      setExitingScene(prev);
      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null;
        setExitingScene(null);
      }, SCENE_SLIDE_MS);
    } else {
      setExitingScene(null);
    }

    return () => {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
    };
  }, [currentSnapshot?.key, isReduced, isPlaying]);

  const stageStyle = {
    fontFamily,
    "--vybr-text-scale": settings.textScale,
    "--pp-accent": accent.hex,
    "--pp-accent-rgb": accent.rgb,
    "--pp-secondary-rgb": secondaryAccent.rgb,
    "--pp-buildup-factor": buildupFactor,
  } as CSSProperties;

  if (!parsed || !parsed.split.heroText || !currentSnapshot) {
    return (
      <div
        className={`pp-stage${isReduced ? " is-reduced" : ""}`}
        style={stageStyle}
      >
        <div ref={posterRef} className="pp-poster" />
      </div>
    );
  }

  const { split, heroEmoji, wordSynced, lineStart } = parsed;
  const hasBuildup = split.buildup.length > 0;
  const isMidLineScrub = !wordSynced && currentTime - lineStart > 0.35;
  const useLineAnim =
    !wordSynced && isPlaying && !isReduced && !isMidLineScrub && activeLineIndex >= 0;
  const isInstant = !isPlaying || isMidLineScrub;

  // Fast crisp stagger capped so buildup finishes within ~160ms
  const buildupStepMs =
    split.buildup.length > 1 ? Math.min(22, 160 / (split.buildup.length - 1)) : 0;
  const heroDelayMs = hasBuildup ? 150 : 0;

  return (
    <div
      className={`pp-stage${isInstant ? " is-instant" : ""}${isReduced ? " is-reduced" : ""}`}
      style={stageStyle}
    >
      <div ref={posterRef} className="pp-poster">
        {exitingScene && (
          <div
            key={`exit-${exitingScene.key}`}
            className="pp-poster-group is-exiting"
            style={
              {
                "--pp-buildup-factor": exitingScene.buildupFactor,
              } as CSSProperties
            }
            aria-hidden="true"
          >
            {exitingScene.split.buildup.length > 0 && (
              <div className="pp-buildup">
                {exitingScene.split.buildup.map((w) => (
                  <span
                    key={`ex-${exitingScene.lineIdx}-b-${w.origIndex}`}
                    className="pp-buildup-word is-shown"
                  >
                    {w.text}
                  </span>
                ))}
              </div>
            )}
            <div
              className={`pp-hero-wrap${
                exitingScene.split.buildup.length > 0 ? "" : " is-solo"
              }`}
            >
              <span
                className="pp-hero is-shown"
                style={{ fontSize: `${exitingScene.heroFontSizePx}px` }}
              >
                {exitingScene.split.heroText}
                {exitingScene.heroEmoji && (
                  <span className="pp-hero-emoji" aria-hidden="true">
                    {exitingScene.heroEmoji}
                  </span>
                )}
              </span>
            </div>
          </div>
        )}

        <div
          key={currentSnapshot.key}
          className={`pp-poster-group${shouldSlideIn ? " is-entering" : ""}`}
        >
          {hasBuildup && (
            <div className="pp-buildup">
              {split.buildup.map((w, idx) => {
                const isShown = wordSynced ? currentTime >= w.startTime : true;
                const wordStyle: CSSProperties | undefined = useLineAnim
                  ? { animationDelay: `${Math.round(idx * buildupStepMs)}ms` }
                  : undefined;

                return (
                  <span
                    key={`${displayLineIdx}-b-${w.origIndex}`}
                    className={`pp-buildup-word${isShown ? " is-shown" : ""}${
                      useLineAnim ? " is-line-anim" : ""
                    }`}
                    style={wordStyle}
                  >
                    {w.text}
                  </span>
                );
              })}
            </div>
          )}

          <div className={`pp-hero-wrap${hasBuildup ? "" : " is-solo"}`}>
            <span
              className={`pp-hero${
                !wordSynced || currentTime >= split.heroStartTime ? " is-shown" : ""
              }${useLineAnim ? " is-line-anim" : ""}`}
              style={{
                fontSize: `${heroFontSizePx}px`,
                ...(useLineAnim ? { animationDelay: `${heroDelayMs}ms` } : undefined),
              }}
            >
              {split.heroText}
              {heroEmoji && (
                <span className="pp-hero-emoji" aria-hidden="true">
                  {heroEmoji}
                </span>
              )}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
