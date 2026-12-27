import { type CSSProperties, type FC, useEffect, useMemo, useRef, useState } from "react";
import type { RendererProps } from "../types/vybr";
import { resolveStyleFont } from "./fontRegistry";
import {
  MAP_HEIGHT,
  MAP_WIDTH,
  SF_ELEVATION_PATH,
  SF_LAND_PATH,
  SF_NEIGHBORHOODS,
  SF_PARKS,
  SF_WAYPOINTS,
} from "./sfMapRoute";
import { extractWordsSafe, usePrefersReducedMotion } from "./styleUtils";
import "./NativeDesignMap.css";

export interface NativeDesignMapProps extends RendererProps {
  trackTitle?: string;
  trackArtist?: string;
  trackDuration?: number;
}

function formatRemaining(duration: number | undefined, currentTime: number): string {
  if (!duration || duration <= 0) return "";
  const rem = Math.max(0, Math.round(duration - currentTime));
  const m = Math.floor(rem / 60);
  const s = rem % 60;
  return `${m}:${String(s).padStart(2, "0")} left`;
}

export const NativeDesignMap: FC<NativeDesignMapProps> = ({
  videoId,
  currentTime,
  isPlaying,
  lines,
  activeLineIndex,
  activeWordIndex,
  settings,
  trackTitle,
  trackArtist,
  trackDuration,
}) => {
  const reducedMotion = usePrefersReducedMotion();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<HTMLDivElement | null>(null);
  const puckRef = useRef<SVGGElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameMsRef = useRef<number>(0);
  const springRef = useRef<{
    x: number;
    y: number;
    vx: number;
    vy: number;
    scale: number;
    vScale: number;
    hopDist: number;
    hopStartDist: number;
    initialized: boolean;
  }>({
    x: SF_WAYPOINTS[0].x,
    y: SF_WAYPOINTS[0].y,
    vx: 0,
    vy: 0,
    scale: 1,
    vScale: 0,
    hopDist: 0,
    hopStartDist: 1,
    initialized: false,
  });
  const [viewport, setViewport] = useState<{ w: number; h: number }>({
    w: typeof window !== "undefined" ? window.innerWidth : 1280,
    h: typeof window !== "undefined" ? window.innerHeight : 720,
  });

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (!r) return;
      setViewport({ w: Math.max(1, r.width), h: Math.max(1, r.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Deterministic line index (fallback to last started line on breaths/pauses)
  let displayLineIdx = activeLineIndex;
  if (displayLineIdx < 0 && lines.length > 0) {
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      if (lines[i].startTime <= currentTime) {
        displayLineIdx = i;
        break;
      }
    }
  }
  const safeLineIdx = Math.max(0, displayLineIdx);
  const wpCount = SF_WAYPOINTS.length;
  const activeWp = SF_WAYPOINTS[safeLineIdx % wpCount];
  const prevWp =
    safeLineIdx > 0 ? SF_WAYPOINTS[(safeLineIdx - 1) % wpCount] : null;

  // Completed trail (last 5 visited stops)
  const visitedTrail = useMemo(() => {
    const out: typeof SF_WAYPOINTS[number][] = [];
    const start = Math.max(0, safeLineIdx - 5);
    for (let i = start; i <= safeLineIdx; i += 1) {
      out.push(SF_WAYPOINTS[i % wpCount]);
    }
    return out;
  }, [safeLineIdx, wpCount]);

  const trailPathD = useMemo(() => {
    if (visitedTrail.length < 2) return "";
    let d = `M ${visitedTrail[0].x} ${visitedTrail[0].y}`;
    for (let i = 1; i < visitedTrail.length; i += 1) {
      d += ` L ${visitedTrail[i].x} ${visitedTrail[i].y}`;
    }
    return d;
  }, [visitedTrail]);

  const activeSegmentD = prevWp
    ? `M ${prevWp.x} ${prevWp.y} L ${activeWp.x} ${activeWp.y}`
    : "";

  // Base framing scale (pin at 50% W, 60% H)
  const baseCamScale = Math.max(
    0.88,
    Math.min(1.22, Math.min(viewport.w, viewport.h) / 680),
  );

  // Store latest target in ref so the spring rAF loop never restarts velocity mid-flight
  const targetRef = useRef({
    wx: activeWp.x,
    wy: activeWp.y,
    baseScale: baseCamScale,
    vw: viewport.w,
    vh: viewport.h,
    isPlaying,
    reducedMotion,
    videoId,
  });
  targetRef.current = {
    wx: activeWp.x,
    wy: activeWp.y,
    baseScale: baseCamScale,
    vw: viewport.w,
    vh: viewport.h,
    isPlaying,
    reducedMotion,
    videoId,
  };

  const applyCameraDom = (wx: number, wy: number, scale: number) => {
    const camEl = cameraRef.current;
    const puckEl = puckRef.current;
    const { vw, vh } = targetRef.current;
    if (camEl) {
      const tx = vw * 0.5 - wx * scale;
      const ty = vh * 0.6 - wy * scale;
      camEl.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
    }
    if (puckEl) {
      puckEl.setAttribute("transform", `translate(${wx.toFixed(2)}, ${wy.toFixed(2)})`);
    }
  };

  const stopSpring = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  // Critically-damped spring camera loop (stiffness: 42, damping: 13 -> ~850ms zero-overshoot settle)
  const startSpring = () => {
    if (rafRef.current !== null || document.visibilityState === "hidden") return;
    lastFrameMsRef.current = performance.now();

    const step = (now: number) => {
      rafRef.current = null;
      if (document.visibilityState === "hidden") return;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameMsRef.current) / 1000));
      lastFrameMsRef.current = now;

      const s = springRef.current;
      const t = targetRef.current;

      const dx = t.wx - s.x;
      const dy = t.wy - s.y;
      const remDist = Math.hypot(dx, dy);

      // Subtle Apple Maps fly-to zoom arc (skip on reduced motion)
      let targetScale = t.baseScale;
      if (!t.reducedMotion && s.hopDist > 12) {
        const progress = Math.max(0, Math.min(1, 1 - remDist / Math.max(1, s.hopStartDist)));
        const minDip = Math.max(0.88, Math.min(0.97, 1 - s.hopDist * 0.00025));
        const arc = Math.sin(progress * Math.PI);
        targetScale = t.baseScale * (1 - (1 - minDip) * arc);
      }

      const stiffness = t.reducedMotion ? 160 : 42;
      const damping = t.reducedMotion ? 26 : 13;

      // Velocity-preserving spring integration (vx, vy, vScale are never reset mid-flight)
      const ax = (t.wx - s.x) * stiffness - s.vx * damping;
      const ay = (t.wy - s.y) * stiffness - s.vy * damping;
      s.vx += ax * dt;
      s.vy += ay * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;

      const aScale = (targetScale - s.scale) * stiffness - s.vScale * damping;
      s.vScale += aScale * dt;
      s.scale += s.vScale * dt;

      applyCameraDom(s.x, s.y, s.scale);

      const settledPos =
        Math.abs(t.wx - s.x) < 0.25 &&
        Math.abs(t.wy - s.y) < 0.25 &&
        Math.abs(s.vx) < 0.25 &&
        Math.abs(s.vy) < 0.25;
      const settledScale =
        Math.abs(t.baseScale - s.scale) < 0.0005 &&
        Math.abs(s.vScale) < 0.0005;

      if (settledPos && settledScale) {
        s.x = t.wx;
        s.y = t.wy;
        s.vx = 0;
        s.vy = 0;
        s.scale = t.baseScale;
        s.vScale = 0;
        s.hopDist = 0;
        applyCameraDom(s.x, s.y, s.scale);
        return;
      }

      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  };

  // Trigger or redirect the spring whenever the active waypoint, viewport, or playback state changes
  useEffect(() => {
    const s = springRef.current;

    if (!s.initialized) {
      s.initialized = true;
      s.x = activeWp.x;
      s.y = activeWp.y;
      s.vx = 0;
      s.vy = 0;
      s.scale = baseCamScale;
      s.vScale = 0;
      s.hopDist = 0;
      applyCameraDom(s.x, s.y, s.scale);
      return;
    }

    if (!isPlaying || document.visibilityState === "hidden") {
      stopSpring();
      s.x = activeWp.x;
      s.y = activeWp.y;
      s.vx = 0;
      s.vy = 0;
      s.scale = baseCamScale;
      s.vScale = 0;
      s.hopDist = 0;
      applyCameraDom(s.x, s.y, s.scale);
      return;
    }

    const dist = Math.hypot(activeWp.x - s.x, activeWp.y - s.y);
    if (dist > 0.25 || Math.abs(baseCamScale - s.scale) > 0.0005) {
      s.hopDist = dist;
      s.hopStartDist = Math.max(1, dist);
      startSpring();
    } else {
      applyCameraDom(s.x, s.y, s.scale);
    }
  }, [activeWp.x, activeWp.y, baseCamScale, viewport.w, viewport.h, isPlaying, reducedMotion]);

  // Cancel rAF immediately when tab/window hides or component unmounts
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        stopSpring();
      } else {
        const s = springRef.current;
        const t = targetRef.current;
        if (Math.hypot(t.wx - s.x, t.wy - s.y) > 0.25 && t.isPlaying) {
          startSpring();
        } else {
          applyCameraDom(t.wx, t.wy, t.baseScale);
        }
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopSpring();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const activeLine =
    displayLineIdx >= 0 && displayLineIdx < lines.length
      ? lines[displayLineIdx]
      : null;
  const words = activeLine ? extractWordsSafe(activeLine) : [];
  const hasNativeWords = Boolean(activeLine && activeLine.words.length > 0);
  const clampedWordIdx =
    activeLineIndex >= 0 && hasNativeWords && activeWordIndex >= 0
      ? Math.min(activeWordIndex, Math.max(0, words.length - 1))
      : -1;

  // Line-level fallback progress [0..100%]
  let lineProgressPct = 0;
  if (activeLine && !hasNativeWords && activeLine.endTime > activeLine.startTime) {
    lineProgressPct = Math.max(
      0,
      Math.min(
        100,
        ((currentTime - activeLine.startTime) /
          (activeLine.endTime - activeLine.startTime)) *
          100,
      ),
    );
  }

  const etaLabel = formatRemaining(trackDuration, currentTime);

  const calloutFont = resolveStyleFont("native-map", settings.fontFamily);

  return (
    <div
      ref={stageRef}
      className="ndm-stage"
      style={{
        "--vybr-text-scale": settings.textScale,
        "--ndm-callout-font": calloutFont,
      } as CSSProperties}
    >
      {/* GPU-composited San Francisco vector map world */}
      <div
        ref={cameraRef}
        className="ndm-camera"
      >
        <svg
          className="ndm-map-svg"
          viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
          aria-hidden="true"
        >
          {/* Water background (Bay & Pacific edge) */}
          <rect x="0" y="0" width={MAP_WIDTH} height={MAP_HEIGHT} fill="#0E1B2A" />

          {/* Subtle Bay Bridge span heading east */}
          <line x1="1960" y1="860" x2="2400" y2="735" stroke="#4A4A50" strokeWidth="9" />
          <line x1="1960" y1="860" x2="2400" y2="735" stroke="#6E6E73" strokeWidth="2.5" />

          {/* Shoreline highlight + SF Peninsula landmass */}
          <path d={SF_LAND_PATH} fill="#1C1C1E" stroke="#1A2F45" strokeWidth="10" />
          <path d={SF_ELEVATION_PATH} fill="#212124" opacity="0.6" />

          {/* Parks & green spaces */}
          {SF_PARKS.map((park) => (
            <path key={park.name} d={park.d} fill="#192F22" />
          ))}

          {/* Local street grid */}
          <g stroke="#2A2A2D" strokeWidth="1.5">
            {Array.from({ length: 16 }).map((_, i) => (
              <line key={`v-${i}`} x1={220 + i * 115} y1="280" x2={220 + i * 115} y2="1760" />
            ))}
            {Array.from({ length: 13 }).map((_, i) => (
              <line key={`h-${i}`} x1="0" y1={340 + i * 110} x2="2020" y2={340 + i * 110} />
            ))}
            {/* SoMa diagonal grid south of Market St */}
            {Array.from({ length: 8 }).map((_, i) => (
              <line
                key={`soma-${i}`}
                x1={1150 + i * 105}
                y1="940"
                x2={1470 + i * 105}
                y2="1280"
              />
            ))}
          </g>

          {/* Major arterials (Market St diagonal spine, Van Ness, Embarcadero, Valencia, Geary, Columbus) */}
          <g stroke="#38383C" strokeWidth="3.5" strokeLinecap="round">
            <line x1="760" y1="1260" x2="1930" y2="690" /> {/* Market St */}
            <line x1="1080" y1="300" x2="1080" y2="1750" /> {/* Van Ness */}
            <line x1="1020" y1="300" x2="1930" y2="690" /> {/* North Waterfront */}
            <line x1="1930" y1="690" x2="2035" y2="1390" /> {/* Embarcadero / Mission Bay */}
            <line x1="1085" y1="1150" x2="1085" y2="1750" /> {/* Valencia St */}
            <line x1="0" y1="740" x2="1780" y2="740" /> {/* Geary */}
            <line x1="1190" y1="320" x2="1585" y2="660" /> {/* Columbus Ave */}
          </g>

          {/* Highways with dark casing (US-101, I-80, I-280) */}
          <g strokeLinecap="round" fill="none">
            <path d="M 1960 860 L 1460 1120 L 1380 1800" stroke="#151517" strokeWidth="8.5" />
            <path d="M 1960 860 L 1460 1120 L 1380 1800" stroke="#4A4A50" strokeWidth="5.5" />
            <path d="M 2020 1300 L 1850 1480 L 1780 1800" stroke="#151517" strokeWidth="8.5" />
            <path d="M 2020 1300 L 1850 1480 L 1780 1800" stroke="#4A4A50" strokeWidth="5.5" />
          </g>

          {/* Neighborhood labels */}
          <g
            fill="#636366"
            fontSize="16"
            fontWeight="600"
            letterSpacing="2.2"
            textAnchor="middle"
          >
            {SF_NEIGHBORHOODS.map((nb) => (
              <text key={nb.name} x={nb.x} y={nb.y}>
                {nb.name}
              </text>
            ))}
          </g>

          {/* Completed walking trail (last 5 stops) */}
          {trailPathD && (
            <path
              d={trailPathD}
              fill="none"
              stroke="rgba(10, 132, 255, 0.34)"
              strokeWidth="4"
              strokeDasharray="2 10"
              strokeLinecap="round"
            />
          )}

          {/* Active route segment */}
          {activeSegmentD && (
            <>
              <path
                d={activeSegmentD}
                fill="none"
                stroke="rgba(10, 132, 255, 0.28)"
                strokeWidth="12"
                strokeLinecap="round"
              />
              <path
                key={`seg-${safeLineIdx}`}
                d={activeSegmentD}
                className="ndm-route-active"
                fill="none"
                stroke="#0A84FF"
                strokeWidth="4.5"
                strokeLinecap="round"
              />
            </>
          )}

          {/* Previous visited waypoint breadcrumbs */}
          {visitedTrail.slice(0, -1).map((wp, idx) => (
            <circle
              key={`crumb-${wp.id}-${idx}`}
              cx={wp.x}
              cy={wp.y}
              r="5"
              fill="#0A84FF"
              stroke="#1C1C1E"
              strokeWidth="2"
            />
          ))}

          {/* Pulsing Apple Maps blue location puck (glides in lockstep with camera spring) */}
          <g ref={puckRef} transform={`translate(${activeWp.x}, ${activeWp.y})`}>
            <circle
              className={`ndm-puck-radar ${!isPlaying || reducedMotion ? "is-paused" : ""}`}
              r="11"
              fill="rgba(10, 132, 255, 0.36)"
            />
            <circle r="6.5" fill="#0A84FF" stroke="#FFFFFF" strokeWidth="2.5" />
          </g>

          {/* Active red teardrop pin anchored at its bottom tip */}
          <g key={`pin-${videoId ?? "d"}-${safeLineIdx}`} transform={`translate(${activeWp.x}, ${activeWp.y})`}>
            <ellipse cx="0" cy="1" rx="8" ry="3.2" fill="rgba(0, 0, 0, 0.55)" />
            <g className="ndm-pin-drop">
              <path
                d="M 0 0 C -11 -13 -16 -21 -16 -30 A 16 16 0 1 1 16 -30 C 16 -21 11 -13 0 0 Z"
                fill="#FF3B30"
              />
              <circle cx="0" cy="-30" r="6" fill="#FFFFFF" />
            </g>
          </g>
        </svg>
      </div>

      {/* Top Floating Route Pill */}
      {(trackTitle || trackArtist) && (
        <div className="ndm-route-pill" aria-hidden="true">
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#0A84FF"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ flexShrink: 0 }}
          >
            <circle cx="13" cy="5" r="2" fill="#0A84FF" />
            <path d="m10 21 2-5 3 2v3" />
            <path d="m13 10-3 4 4 2" />
          </svg>
          <span className="ndm-route-pill-text">
            {trackTitle}
            {trackArtist ? ` · ${trackArtist}` : ""}
          </span>
          {etaLabel && <span className="ndm-route-pill-eta">{etaLabel}</span>}
        </div>
      )}

      {/* Floating DOM Lyric Callout Bubble */}
      {activeLine && (
        <div
          key={`callout-${videoId ?? "d"}-${displayLineIdx}`}
          className="ndm-callout"
        >
          <div className="ndm-callout-head">
            <span className="ndm-callout-loc">
              <span className="ndm-callout-dot" />
              <span>
                {activeWp.streetName} · {activeWp.neighborhood}
              </span>
            </span>
            <span className="ndm-callout-walk">
              Stop {safeLineIdx + 1} · {activeWp.walkMinsFromPrev} min walk
            </span>
          </div>

          <div className="ndm-callout-body">
            {hasNativeWords
              ? words.map((w, idx) => {
                  const stateClass =
                    activeLineIndex < 0 || clampedWordIdx < 0
                      ? "ndm-word--sung"
                      : idx === clampedWordIdx
                        ? "ndm-word--active"
                        : idx < clampedWordIdx
                          ? "ndm-word--sung"
                          : "ndm-word--upcoming";
                  return (
                    <span key={`w-${idx}`} className={`ndm-word ${stateClass}`}>
                      {w.text}
                    </span>
                  );
                })
              : activeLine.text}
          </div>

          {!hasNativeWords && (
            <div className="ndm-line-progress">
              <div
                className="ndm-line-progress-fill"
                style={{ width: `${lineProgressPct}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* Bottom-right Apple Maps scale bar & compass badge */}
      <div className="ndm-map-chrome" aria-hidden="true">
        <div className="ndm-compass">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
            <path d="M12 3 15 12H9l3-9Z" fill="#FF3B30" />
            <path d="M12 21 9 12h6l-3 9Z" fill="#E5E5EA" />
          </svg>
        </div>
        <div className="ndm-scale-bar">
          <span>200 ft</span>
          <div className="ndm-scale-line" />
        </div>
      </div>
    </div>
  );
};
