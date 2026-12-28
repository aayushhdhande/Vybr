import {
  type CSSProperties,
  type FC,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { getLineContext } from "../core/iconMap";
import type { RendererProps } from "../types/vybr";
import { resolveStyleFont } from "./fontRegistry";
import {
  ensureContrastHex,
  extractWordsSafe,
  hashString,
  mulberry32,
  usePrefersReducedMotion,
} from "./styleUtils";
import "./WebStyle.css";

function toMonoSymbol(sym: string | null): string | null {
  if (!sym) return null;
  return sym === "⚡" ? "⚡\uFE0E" : sym;
}

type WebTopology = 0 | 1 | 2 | 3; // 0=Orb, 1=CornerCanopy, 2=TwinHub, 3=Spiral

interface WebNode {
  wordIdx: number;
  text: string;
  x: number;
  y: number;
  hubIdx: number;
  angleRad: number;
  align: "left" | "right" | "center";
  dyOffset: number;
  swayPhase: number;
}

interface WebHub {
  x: number;
  y: number;
}

interface WebGeometry {
  topology: WebTopology;
  hubs: WebHub[];
  bridgePath: string;
  spokes: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  rings: string[];
  nodes: WebNode[];
}

const VB_W = 1000;
const VB_H = 700;
const MAX_WORDS_PER_WEB = 12;

function pickTopology(lineIdx: number, seedKey: string): WebTopology {
  const base = hashString(seedKey) % 4;
  if (lineIdx <= 0) return base as WebTopology;
  const prevBase = hashString(`topo-${lineIdx - 1}`) % 4;
  const candidate = (base + (lineIdx % 3 === 0 ? 1 : 0)) % 4;
  return (candidate === prevBase ? (candidate + 1) % 4 : candidate) as WebTopology;
}

function buildWebGeometry(
  words: Array<{ text: string }>,
  lineIdx: number,
  seedKey: string,
): WebGeometry {
  const rng = mulberry32(hashString(seedKey));
  const topology = pickTopology(lineIdx, seedKey);
  const count = Math.max(1, words.length);
  const spokes: WebGeometry["spokes"] = [];
  const rings: string[] = [];
  const nodes: WebNode[] = [];
  const hubs: WebHub[] = [];
  let bridgePath = "";

  if (topology === 0) {
    // 0: Asymmetric Orb-Weaver — off-center hub, elliptical stretch
    const hx = 380 + rng() * 240;
    const hy = 266 + rng() * 168;
    const rx = 285 + rng() * 75;
    const ry = 185 + rng() * 55;
    hubs.push({ x: hx, y: hy });

    const spokeCount = Math.max(6, count);
    const rot = rng() * Math.PI * 2;
    const angles: number[] = [];
    for (let i = 0; i < spokeCount; i += 1) {
      angles.push(rot + (i / spokeCount) * Math.PI * 2 + (rng() - 0.5) * 0.24);
    }
    for (const a of angles) {
      spokes.push({
        x1: hx,
        y1: hy,
        x2: hx + Math.cos(a) * rx * 1.12,
        y2: hy + Math.sin(a) * ry * 1.12,
      });
    }
    for (const rf of [0.3, 0.58, 0.84]) {
      const pts = angles.map(
        (a) =>
          `${(hx + Math.cos(a) * rx * rf).toFixed(1)},${(hy + Math.sin(a) * ry * rf).toFixed(1)}`,
      );
      rings.push(`M ${pts[0]} L ${pts.slice(1).join(" L ")} Z`);
    }

    for (let i = 0; i < count; i += 1) {
      const t = count === 1 ? 0.55 : i / (count - 1);
      const rf = 0.34 + t * 0.52;
      const a = angles[i % spokeCount];
      nodes.push({
        wordIdx: i,
        text: words[i].text,
        x: Math.max(120, Math.min(VB_W - 120, hx + Math.cos(a) * rx * rf)),
        y: Math.max(82, Math.min(VB_H - 82, hy + Math.sin(a) * ry * rf)),
        hubIdx: 0,
        angleRad: a,
        align: Math.cos(a) > 0.25 ? "left" : Math.cos(a) < -0.25 ? "right" : "center",
        dyOffset: Math.sin(a) < 0 ? -18 : 18,
        swayPhase: rng() * Math.PI * 2,
      });
    }
  } else if (topology === 1) {
    // 1: Corner Canopy Web — hub anchored toward a corner quadrant fanning wide rays
    const corner = Math.floor(rng() * 4);
    const hx = corner === 0 || corner === 2 ? 175 + rng() * 65 : 825 - rng() * 65;
    const hy = corner === 0 || corner === 1 ? 145 + rng() * 45 : 555 - rng() * 45;
    hubs.push({ x: hx, y: hy });

    const fanCenter = Math.atan2(350 - hy, 500 - hx);
    const fanSpread = Math.PI * 0.68;
    const spokeCount = Math.max(6, count);
    const angles: number[] = [];
    for (let i = 0; i < spokeCount; i += 1) {
      const u = spokeCount === 1 ? 0.5 : i / (spokeCount - 1);
      angles.push(fanCenter + (u - 0.5) * fanSpread + (rng() - 0.5) * 0.08);
    }
    for (const a of angles) {
      spokes.push({
        x1: hx,
        y1: hy,
        x2: hx + Math.cos(a) * 690,
        y2: hy + Math.sin(a) * 470,
      });
    }
    for (const rf of [0.28, 0.52, 0.78]) {
      const pts = angles.map(
        (a) =>
          `${(hx + Math.cos(a) * 640 * rf).toFixed(1)},${(hy + Math.sin(a) * 430 * rf).toFixed(1)}`,
      );
      rings.push(`M ${pts.join(" L ")}`);
    }

    for (let i = 0; i < count; i += 1) {
      const u = count === 1 ? 0.5 : i / (count - 1);
      const rf = 0.3 + u * 0.6;
      const a = angles[i % spokeCount];
      nodes.push({
        wordIdx: i,
        text: words[i].text,
        x: Math.max(125, Math.min(VB_W - 125, hx + Math.cos(a) * 640 * rf)),
        y: Math.max(84, Math.min(VB_H - 84, hy + Math.sin(a) * 430 * rf)),
        hubIdx: 0,
        angleRad: a,
        align: hx < 500 ? "left" : "right",
        dyOffset: hy < 350 ? 18 : -18,
        swayPhase: rng() * Math.PI * 2,
      });
    }
  } else if (topology === 2) {
    // 2: Twin-Hub Bridge Web — two linked focal hubs splitting words naturally
    const tilt = (rng() - 0.5) * 140;
    const h0 = { x: 300 + (rng() - 0.5) * 40, y: 350 - tilt * 0.5 };
    const h1 = { x: 700 + (rng() - 0.5) * 40, y: 350 + tilt * 0.5 };
    hubs.push(h0, h1);
    const midX = (h0.x + h1.x) * 0.5;
    const midY = (h0.y + h1.y) * 0.5 + 32;
    bridgePath = `M ${h0.x.toFixed(1)} ${h0.y.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${h1.x.toFixed(1)} ${h1.y.toFixed(1)}`;

    const splitAt = Math.ceil(count * 0.5);
    for (let hIdx = 0; hIdx < 2; hIdx += 1) {
      const hub = hubs[hIdx];
      const localCount = hIdx === 0 ? splitAt : Math.max(1, count - splitAt);
      const sCount = Math.max(5, localCount + 2);
      const a0 = rng() * Math.PI * 2;
      const pts: string[] = [];
      for (let s = 0; s < sCount; s += 1) {
        const ang = a0 + (s / sCount) * Math.PI * 2;
        const ex = hub.x + Math.cos(ang) * 195;
        const ey = hub.y + Math.sin(ang) * 165;
        spokes.push({ x1: hub.x, y1: hub.y, x2: ex, y2: ey });
        pts.push(`${(hub.x + Math.cos(ang) * 145).toFixed(1)},${(hub.y + Math.sin(ang) * 120).toFixed(1)}`);
      }
      rings.push(`M ${pts[0]} L ${pts.slice(1).join(" L ")} Z`);
    }

    for (let i = 0; i < count; i += 1) {
      const hIdx = i < splitAt ? 0 : 1;
      const hub = hubs[hIdx];
      const localI = hIdx === 0 ? i : i - splitAt;
      const localN = hIdx === 0 ? splitAt : Math.max(1, count - splitAt);
      const baseA = hIdx === 0 ? -Math.PI * 0.78 : -Math.PI * 0.22;
      const ang =
        baseA + (localN === 1 ? 0 : (localI / (localN - 1)) * Math.PI * 1.45) + (rng() - 0.5) * 0.14;
      const radX = 115 + (localI % 2) * 58;
      const radY = 100 + (localI % 2) * 48;
      nodes.push({
        wordIdx: i,
        text: words[i].text,
        x: Math.max(120, Math.min(VB_W - 120, hub.x + Math.cos(ang) * radX)),
        y: Math.max(82, Math.min(VB_H - 82, hub.y + Math.sin(ang) * radY)),
        hubIdx: hIdx,
        angleRad: ang,
        align: hIdx === 0 ? "right" : "left",
        dyOffset: Math.sin(ang) < 0 ? -16 : 16,
        swayPhase: rng() * Math.PI * 2,
      });
    }
  } else {
    // 3: Fractured Geometric Spiral — tight inner coil stepping outward dramatically
    const hx = 460 + rng() * 80;
    const hy = 315 + rng() * 70;
    hubs.push({ x: hx, y: hy });

    const turns = 1.65;
    const startA = rng() * Math.PI * 2;
    const spiralPts: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const u = count === 1 ? 0.5 : i / (count - 1);
      const ang = startA + u * Math.PI * 2 * turns + (rng() - 0.5) * 0.16;
      const rx = 75 + u * 305;
      const ry = 55 + u * 195;
      const nx = Math.max(120, Math.min(VB_W - 120, hx + Math.cos(ang) * rx));
      const ny = Math.max(82, Math.min(VB_H - 82, hy + Math.sin(ang) * ry));
      spiralPts.push(`${nx.toFixed(1)},${ny.toFixed(1)}`);
      spokes.push({
        x1: hx,
        y1: hy,
        x2: hx + Math.cos(ang) * 410,
        y2: hy + Math.sin(ang) * 265,
      });
      nodes.push({
        wordIdx: i,
        text: words[i].text,
        x: nx,
        y: ny,
        hubIdx: 0,
        angleRad: ang,
        align: Math.cos(ang) > 0.2 ? "left" : Math.cos(ang) < -0.2 ? "right" : "center",
        dyOffset: Math.sin(ang) < 0 ? -18 : 18,
        swayPhase: rng() * Math.PI * 2,
      });
    }
    if (spiralPts.length > 1) {
      rings.push(`M ${spiralPts.join(" L ")}`);
    }
  }

  // Gentle collision-clearance pass across all nodes
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const dx = nodes[j].x - nodes[i].x;
        const dy = nodes[j].y - nodes[i].y;
        const dist = Math.hypot(dx, dy);
        if (dist < 108 && dist > 0.1) {
          const push = (108 - dist) * 0.42;
          const ux = dx / dist;
          const uy = dy / dist;
          nodes[j].x = Math.max(120, Math.min(VB_W - 120, nodes[j].x + ux * push));
          nodes[j].y = Math.max(80, Math.min(VB_H - 80, nodes[j].y + uy * push * 0.72));
        }
      }
    }
  }

  return { topology, hubs, bridgePath, spokes, rings, nodes };
}

export const WebStyle: FC<RendererProps> = ({
  videoId,
  currentTime,
  isPlaying,
  lines,
  activeLineIndex,
  activeWordIndex,
  palette,
  settings,
}) => {
  const reducedMotion = usePrefersReducedMotion();
  const strandRefs = useRef<Array<SVGPathElement | null>>([]);
  const sparkRef = useRef<SVGCircleElement | null>(null);
  const glintRef = useRef<SVGCircleElement | null>(null);
  const outerGroupRef = useRef<SVGGElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const pluckStartMsRef = useRef<number>(0);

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
    displayLineIdx >= 0 && displayLineIdx < lines.length ? lines[displayLineIdx] : null;
  const prevLine =
    displayLineIdx > 0 && displayLineIdx - 1 < lines.length ? lines[displayLineIdx - 1] : null;

  const activeColor = ensureContrastHex(palette.primary);
  const secondaryColor = ensureContrastHex(palette.secondary);
  const fontFamily = resolveStyleFont("web", settings.fontFamily);

  const stageStyle = {
    fontFamily,
    "--vybr-text-scale": settings.textScale,
    "--web-active": activeColor,
    "--web-secondary": secondaryColor,
    "--web-glow": palette.glow,
  } as CSSProperties;

  const allWords = activeLine ? extractWordsSafe(activeLine) : [];
  const hasNativeWords = Boolean(activeLine && activeLine.words.length > 0);
  const isCurrentLine = displayLineIdx === activeLineIndex;

  let rawActiveWord = -1;
  if (activeLine && allWords.length > 0) {
    if (hasNativeWords) {
      rawActiveWord = isCurrentLine
        ? Math.max(-1, Math.min(allWords.length - 1, activeWordIndex))
        : allWords.length - 1;
    } else {
      const dur = Math.max(0.25, activeLine.endTime - activeLine.startTime);
      const frac = Math.max(0, Math.min(1, (currentTime - activeLine.startTime) / dur));
      rawActiveWord = Math.min(allWords.length - 1, Math.floor(frac * allWords.length));
    }
  }

  const subWebIdx =
    rawActiveWord >= 0 ? Math.floor(rawActiveWord / MAX_WORDS_PER_WEB) : 0;
  const subStart = subWebIdx * MAX_WORDS_PER_WEB;
  const subWords = allWords.slice(subStart, subStart + MAX_WORDS_PER_WEB);
  const localActiveWord = rawActiveWord >= 0 ? rawActiveWord - subStart : -1;

  const geometry = useMemo(() => {
    if (!activeLine || subWords.length === 0) return null;
    return buildWebGeometry(
      subWords,
      displayLineIdx,
      `${videoId ?? "d"}|${displayLineIdx}|${subWebIdx}|${activeLine.text}`,
    );
  }, [activeLine, displayLineIdx, subWebIdx, subWords, videoId]);

  // Very restrained monochrome glyph anchored near primary hub on strong mood hits only
  const moodSymbol = useMemo<string | null>(() => {
    if (!activeLine) return null;
    const ctx = getLineContext(activeLine.text, displayLineIdx);
    return ctx.score >= 2 ? toMonoSymbol(ctx.symbol) : null;
  }, [activeLine, displayLineIdx]);

  const ghostGeometry = useMemo(() => {
    if (!prevLine) return null;
    const prevWords = extractWordsSafe(prevLine).slice(0, MAX_WORDS_PER_WEB);
    if (prevWords.length === 0) return null;
    return buildWebGeometry(
      prevWords,
      displayLineIdx - 1,
      `${videoId ?? "d"}|${displayLineIdx - 1}|0|${prevLine.text}`,
    );
  }, [displayLineIdx, prevLine, videoId]);

  // Lightweight rAF loop for damped-sine silk pluck physics, traveling spark, and gentle breeze sway.
  // Halts immediately when paused, hidden, reduced-motion, or unmounted.
  useEffect(() => {
    if (reducedMotion || !isPlaying || !geometry || document.visibilityState === "hidden") {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    pluckStartMsRef.current = performance.now();
    let lastAmbientDrawMs = 0;

    const animate = (now: number) => {
      rafRef.current = null;
      if (document.visibilityState === "hidden") return;

      const tSec = Math.max(0, (now - pluckStartMsRef.current) / 1000);
      const isAmbientOnly = tSec >= 0.48;

      // Full 60fps during silk pluck, spark & dewdrop glint (0..0.48s);
      // gently throttle pure ±2.4px ambient breeze sway to ~30fps afterward.
      if (isAmbientOnly && now - lastAmbientDrawMs < 32) {
        rafRef.current = requestAnimationFrame(animate);
        return;
      }
      lastAmbientDrawMs = now;

      // 1. Subtle ambient breeze sway on outer web group (±2.5px)
      if (outerGroupRef.current) {
        const swayX = Math.sin(now * 0.0011) * 2.4;
        const swayY = Math.cos(now * 0.00085) * 1.8;
        outerGroupRef.current.setAttribute(
          "transform",
          `translate(${swayX.toFixed(2)}, ${swayY.toFixed(2)})`,
        );
      }

      // 2. Damped-sine silk twang on the newly plucked cross-strand (~380ms)
      if (localActiveWord > 0 && geometry.nodes[localActiveWord] && geometry.nodes[localActiveWord - 1]) {
        const p0 = geometry.nodes[localActiveWord - 1];
        const p1 = geometry.nodes[localActiveWord];
        const hub = geometry.hubs[p1.hubIdx] ?? geometry.hubs[0];
        const mx = (p0.x + p1.x) * 0.5;
        const my = (p0.y + p1.y) * 0.5;
        const baseCx = mx + (hub.x - mx) * 0.22;
        const baseCy = my + (hub.y - my) * 0.22;

        const dx = p1.x - p0.x;
        const dy = p1.y - p0.y;
        const len = Math.max(1, Math.hypot(dx, dy));
        const nx = -dy / len;
        const ny = dx / len;
        const pluck = tSec < 0.45 ? Math.sin(tSec * 28) * Math.exp(-tSec * 8) * 11 : 0;

        const cx = baseCx + nx * pluck;
        const cy = baseCy + ny * pluck;
        const pathEl = strandRefs.current[localActiveWord];
        if (pathEl) {
          pathEl.setAttribute(
            "d",
            `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`,
          );
        }

        // 3. Traveling luminous spark racing along the silk strand (0..150ms)
        if (sparkRef.current) {
          if (tSec <= 0.16) {
            const u = Math.min(1, tSec / 0.15);
            const inv = 1 - u;
            const sx = inv * inv * p0.x + 2 * inv * u * cx + u * u * p1.x;
            const sy = inv * inv * p0.y + 2 * inv * u * cy + u * u * p1.y;
            sparkRef.current.setAttribute("cx", sx.toFixed(1));
            sparkRef.current.setAttribute("cy", sy.toFixed(1));
            sparkRef.current.setAttribute("opacity", "1");
          } else {
            sparkRef.current.setAttribute("opacity", "0");
          }
        }

        // 4. Radial dewdrop glint right as word i ignites
        if (glintRef.current) {
          if (tSec >= 0.1 && tSec <= 0.45) {
            const gU = Math.max(0, Math.min(1, (tSec - 0.1) / 0.35));
            glintRef.current.setAttribute("cx", p1.x.toFixed(1));
            glintRef.current.setAttribute("cy", p1.y.toFixed(1));
            glintRef.current.setAttribute("r", (3.5 + gU * 9.5).toFixed(2));
            glintRef.current.setAttribute("opacity", ((1 - gU) * 0.9).toFixed(2));
          } else {
            glintRef.current.setAttribute("opacity", "0");
          }
        }
      }

      rafRef.current = requestAnimationFrame(animate);
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
      } else if (rafRef.current === null) {
        rafRef.current = requestAnimationFrame(animate);
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    rafRef.current = requestAnimationFrame(animate);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [geometry, localActiveWord, isPlaying, reducedMotion]);

  if (!activeLine || !geometry) {
    return <div className="vybr-web-stage" style={stageStyle} />;
  }

  strandRefs.current.length = geometry.nodes.length;

  return (
    <div
      className={`vybr-web-stage ${reducedMotion ? "is-reduced" : ""}`}
      style={stageStyle}
    >
      {/* Layered ghost continuum of previous completed web */}
      {ghostGeometry && !reducedMotion && (
        <div
          key={`ghost-${videoId ?? "d"}-${displayLineIdx - 1}`}
          className="vybr-web-ghost"
          aria-hidden="true"
        >
          <svg
            className="vybr-web-svg"
            viewBox={`0 0 ${VB_W} ${VB_H}`}
            preserveAspectRatio="xMidYMid meet"
          >
            {ghostGeometry.spokes.map((sp, i) => (
              <line
                key={`gsp-${i}`}
                x1={sp.x1}
                y1={sp.y1}
                x2={sp.x2}
                y2={sp.y2}
                stroke="rgba(255,255,255,0.45)"
                strokeWidth="0.9"
              />
            ))}
            {ghostGeometry.rings.map((d, i) => (
              <path
                key={`grg-${i}`}
                d={d}
                fill="none"
                stroke="rgba(255,255,255,0.35)"
                strokeWidth="0.9"
              />
            ))}
          </svg>
        </div>
      )}

      <div
        key={`web-${videoId ?? "d"}-${displayLineIdx}-${subWebIdx}`}
        className="vybr-web-viewport"
      >
        <svg
          className="vybr-web-svg"
          viewBox={`0 0 ${VB_W} ${VB_H}`}
          preserveAspectRatio="xMidYMid meet"
          aria-hidden="true"
        >
          <g ref={outerGroupRef}>
            {/* Faint structural blueprint */}
            <g>
              {geometry.spokes.map((sp, i) => (
                <line
                  key={`sp-${i}`}
                  x1={sp.x1}
                  y1={sp.y1}
                  x2={sp.x2}
                  y2={sp.y2}
                  stroke="rgba(255, 255, 255, 0.085)"
                  strokeWidth="1"
                />
              ))}
              {geometry.rings.map((d, i) => (
                <path
                  key={`rg-${i}`}
                  d={d}
                  fill="none"
                  stroke="rgba(255, 255, 255, 0.07)"
                  strokeWidth="1"
                />
              ))}
              {geometry.bridgePath && (
                <path
                  d={geometry.bridgePath}
                  fill="none"
                  stroke={secondaryColor}
                  strokeOpacity="0.45"
                  strokeWidth="1.6"
                  strokeDasharray="4 5"
                />
              )}
            </g>

            {/* Focal hubs */}
            {geometry.hubs.map((h, i) => (
              <circle
                key={`hub-${i}`}
                cx={h.x}
                cy={h.y}
                r="3.4"
                fill="rgba(255, 255, 255, 0.34)"
              />
            ))}
            {moodSymbol && geometry.hubs.length > 0 && (
              <text
                x={geometry.hubs[0].x}
                y={geometry.hubs[0].y - 16}
                textAnchor="middle"
                fill={secondaryColor}
                fillOpacity="0.34"
                fontSize="13"
                fontFamily='"Segoe UI Symbol", "Segoe UI", sans-serif'
                pointerEvents="none"
              >
                {moodSymbol}
              </text>
            )}

            {/* Illuminated radial spokes + plucked quadratic Bézier cross-strands */}
            {geometry.nodes.map((node, i) => {
              const revealed = localActiveWord >= 0 && i <= localActiveWord;
              const isActive = i === localActiveWord && isCurrentLine;
              const hub = geometry.hubs[node.hubIdx] ?? geometry.hubs[0];
              const spokeLen = Math.hypot(node.x - hub.x, node.y - hub.y);
              const spokeD = `M ${hub.x.toFixed(1)} ${hub.y.toFixed(1)} L ${node.x.toFixed(1)} ${node.y.toFixed(1)}`;

              let catD = "";
              let catLen = 0;
              if (i > 0) {
                const prev = geometry.nodes[i - 1];
                const mx = (prev.x + node.x) * 0.5;
                const my = (prev.y + node.y) * 0.5;
                const cx = mx + (hub.x - mx) * 0.22;
                const cy = my + (hub.y - my) * 0.22;
                catD = `M ${prev.x.toFixed(1)} ${prev.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${node.x.toFixed(1)} ${node.y.toFixed(1)}`;
                catLen = Math.hypot(node.x - prev.x, node.y - prev.y) * 1.22;
              }

              return (
                <g key={`strand-${i}`}>
                  <path
                    d={spokeD}
                    className="vybr-web-strand"
                    fill="none"
                    stroke={isActive ? activeColor : secondaryColor}
                    strokeWidth={isActive ? 1.7 : 1.05}
                    strokeOpacity={revealed ? (isActive ? 0.85 : 0.4) : 0}
                    strokeDasharray={spokeLen}
                    strokeDashoffset={revealed ? 0 : spokeLen}
                  />
                  {catD && (
                    <path
                      ref={(el) => {
                        strandRefs.current[i] = el;
                      }}
                      d={catD}
                      className="vybr-web-strand"
                      fill="none"
                      stroke={isActive ? activeColor : secondaryColor}
                      strokeWidth={isActive ? 2 : 1.25}
                      strokeOpacity={revealed ? (isActive ? 0.94 : 0.52) : 0}
                      strokeDasharray={catLen}
                      strokeDashoffset={revealed ? 0 : catLen}
                    />
                  )}
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={isActive ? 4.5 : revealed ? 3.2 : 1.8}
                    fill={
                      isActive
                        ? activeColor
                        : revealed
                          ? secondaryColor
                          : "rgba(255,255,255,0.16)"
                    }
                    className={`vybr-web-node ${isActive ? "is-active" : ""}`}
                  />
                </g>
              );
            })}

            {/* Traveling spark + radial glint */}
            <circle
              ref={sparkRef}
              r="3.2"
              fill="#FFFFFF"
              opacity="0"
              style={{ filter: `drop-shadow(0 0 6px ${activeColor})` }}
            />
            <circle
              ref={glintRef}
              r="3.5"
              fill="none"
              stroke={activeColor}
              strokeWidth="1.8"
              opacity="0"
            />
          </g>
        </svg>

        {/* Crisp DOM word labels anchored safely at intersections */}
        <div className="vybr-web-labels">
          {geometry.nodes.map((node, i) => {
            const isActive = i === localActiveWord && isCurrentLine;
            const isSung =
              localActiveWord >= 0 && (i < localActiveWord || !isCurrentLine);
            const stateClass = isActive
              ? "is-active"
              : isSung
                ? "is-sung"
                : "is-upcoming";

            const leftPct = (node.x / VB_W) * 100;
            const topPct = ((node.y + node.dyOffset) / VB_H) * 100;
            const xTranslate =
              node.align === "left"
                ? "8px"
                : node.align === "right"
                  ? "calc(-100% - 8px)"
                  : "-50%";

            return (
              <span
                key={`lbl-${i}`}
                className={`vybr-web-label ${stateClass}`}
                style={{
                  left: `${leftPct.toFixed(2)}%`,
                  top: `${topPct.toFixed(2)}%`,
                  transform: `translate(${xTranslate}, -50%) scale(${
                    isActive ? 1.06 : isSung ? 1.0 : 0.92
                  })`,
                }}
              >
                {node.text}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
};
