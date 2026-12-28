import { type CSSProperties, type FC, useMemo } from "react";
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
import "./BranchesStyle.css";

function toMonoSymbol(sym: string | null): string | null {
  if (!sym) return null;
  return sym === "⚡" ? "⚡\uFE0E" : sym;
}

interface BranchNode {
  text: string;
  wordIdx: number;
  x: number; // % of viewport (14..86)
  y: number; // % of viewport (19..81)
  placeAbove: boolean;
  twigs: Array<{ dx: number; dy: number }>;
}

interface BranchCurve {
  nodes: BranchNode[];
  pathD: string;
  segProgressEnds: number[];
}

function buildBranchCurve(
  seedKey: string,
  words: Array<{ text: string; wordIdx: number }>,
): BranchCurve {
  const rng = mulberry32(hashString(seedKey));
  const count = words.length;
  const xMin = 14;
  const xMax = 86;
  const baseMidY = 50;
  const yAmp = 14;

  const nodes: BranchNode[] = words.map((w, i) => {
    const t = count > 1 ? i / (count - 1) : 0.5;
    const x = xMin + (xMax - xMin) * t;
    const wave = Math.sin(t * Math.PI * 2 + rng() * 0.9) * yAmp;
    const jitter = (rng() - 0.5) * 9;
    const y = Math.max(24, Math.min(76, baseMidY + wave + jitter));
    const placeAbove = i % 2 === 0 ? y > 50 : y >= 32;

    const twigCount = rng() < 0.55 ? 2 : 1;
    const twigs: Array<{ dx: number; dy: number }> = [];
    for (let tw = 0; tw < twigCount; tw += 1) {
      const ang = (placeAbove ? 1 : -1) * (0.45 + rng() * 1.1) + (tw === 0 ? 0.2 : -0.45);
      const len = 14 + rng() * 11;
      twigs.push({
        dx: Math.cos(ang) * len,
        dy: Math.sin(ang) * len,
      });
    }

    return {
      text: w.text,
      wordIdx: w.wordIdx,
      x,
      y,
      placeAbove,
      twigs,
    };
  });

  // Smooth cubic Bezier spline in normalized 0..1000 x 0..600 viewBox
  const sx = (nx: number) => nx * 10;
  const sy = (ny: number) => ny * 6;

  let pathD = "";
  if (nodes.length > 0) {
    pathD = `M ${sx(nodes[0].x).toFixed(1)} ${sy(nodes[0].y).toFixed(1)}`;
    for (let i = 1; i < nodes.length; i += 1) {
      const p0 = nodes[i - 1];
      const p1 = nodes[i];
      const midX = sx((p0.x + p1.x) * 0.5);
      pathD += ` C ${midX.toFixed(1)} ${sy(p0.y).toFixed(1)}, ${midX.toFixed(1)} ${sy(p1.y).toFixed(1)}, ${sx(p1.x).toFixed(1)} ${sy(p1.y).toFixed(1)}`;
    }
  }

  const segProgressEnds = nodes.map((_, i) =>
    count > 1 ? i / (count - 1) : 1,
  );

  return { nodes, pathD, segProgressEnds };
}

export const BranchesStyle: FC<RendererProps> = ({
  videoId,
  currentTime,
  lines,
  activeLineIndex,
  activeWordIndex,
  palette,
  settings,
}) => {
  const reducedMotion = usePrefersReducedMotion();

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

  const allWords = useMemo(
    () => (activeLine ? extractWordsSafe(activeLine) : []),
    [activeLine],
  );
  const hasNativeWords = Boolean(activeLine && activeLine.words.length > 0);
  const effectiveWordIdx =
    activeLineIndex >= 0 && hasNativeWords && activeWordIndex >= 0
      ? Math.min(activeWordIndex, Math.max(0, allWords.length - 1))
      : allWords.length - 1;

  // Split >10 words into 2 clean sequential sub-branches so nodes never crowd
  const subBranches = useMemo(() => {
    if (allWords.length === 0) return [];
    const indexed = allWords.map((w, idx) => ({ text: w.text, wordIdx: idx }));
    if (indexed.length <= 10) return [indexed];
    const mid = Math.ceil(indexed.length / 2);
    return [indexed.slice(0, mid), indexed.slice(mid)];
  }, [allWords]);

  const activeSubIdx =
    subBranches.length > 1 && effectiveWordIdx >= subBranches[0].length ? 1 : 0;
  const activeSubWords = subBranches[activeSubIdx] ?? [];

  const curve = useMemo(
    () =>
      buildBranchCurve(
        `${videoId ?? "demo"}-${displayLineIdx}-${activeSubIdx}-${activeLine?.text ?? ""}`,
        activeSubWords,
      ),
    [videoId, displayLineIdx, activeSubIdx, activeLine?.text, activeSubWords],
  );

  // Minimal monochrome accent glyph only on strong mood hits (skip neutral/weak lines)
  const moodSymbol = useMemo<string | null>(() => {
    if (!activeLine) return null;
    const ctx = getLineContext(activeLine.text, displayLineIdx);
    return ctx.score >= 2 ? toMonoSymbol(ctx.symbol) : null;
  }, [activeLine, displayLineIdx]);

  const activeColor = ensureContrastHex(palette.primary);
  const secondaryColor = ensureContrastHex(palette.secondary);

  if (!activeLine || curve.nodes.length === 0) {
    return <div className="vybr-branches-stage" />;
  }

  // Determine continuous illuminated path fraction [0..1]
  let illuminatedFrac = 1;
  if (hasNativeWords && activeLineIndex >= 0 && curve.nodes.length > 1) {
    const localIdx = curve.nodes.findIndex((n) => n.wordIdx === effectiveWordIdx);
    if (localIdx < 0) {
      illuminatedFrac = 0;
    } else if (localIdx >= curve.nodes.length - 1) {
      illuminatedFrac = 1;
    } else {
      const w = allWords[effectiveWordIdx];
      const dur = Math.max(0.05, w.endTime - w.startTime);
      const fracWithin = Math.max(0, Math.min(1, (currentTime - w.startTime) / dur));
      const p0 = curve.segProgressEnds[localIdx];
      const p1 = curve.segProgressEnds[localIdx + 1];
      illuminatedFrac = p0 + (p1 - p0) * fracWithin;
    }
  }

  const stageStyle = {
    fontFamily: resolveStyleFont("branches", settings.fontFamily),
    "--vybr-text-scale": settings.textScale,
  } as CSSProperties;

  return (
    <div className="vybr-branches-stage" style={stageStyle}>
      <div
        key={`${videoId ?? "d"}-${displayLineIdx}-${activeSubIdx}`}
        className="vybr-branches-layer"
      >
        <svg
          className="vybr-branches-svg"
          viewBox="0 0 1000 600"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {/* Base guide stem */}
          <path
            d={curve.pathD}
            fill="none"
            stroke="rgba(255, 255, 255, 0.14)"
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {/* Illuminated glowing stem */}
          <path
            d={curve.pathD}
            fill="none"
            stroke={activeColor}
            strokeWidth="3.2"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray="100"
            strokeDashoffset={String(100 - illuminatedFrac * 100)}
            style={{
              transition: reducedMotion
                ? "none"
                : "stroke-dashoffset 140ms linear",
            }}
          />

          {/* Nodes, halos & micro-twigs */}
          {curve.nodes.map((node) => {
            const nx = node.x * 10;
            const ny = node.y * 6;
            const isPast = node.wordIdx < effectiveWordIdx || !hasNativeWords || activeLineIndex < 0;
            const isActive = node.wordIdx === effectiveWordIdx && hasNativeWords && activeLineIndex >= 0;
            const isLit = isPast || isActive;

            return (
              <g key={`n-${node.wordIdx}`}>
                {isLit &&
                  node.twigs.map((tw, twIdx) => (
                    <line
                      key={`tw-${twIdx}`}
                      className="vybr-branch-twig"
                      x1={nx}
                      y1={ny}
                      x2={nx + tw.dx * 1.4}
                      y2={ny + tw.dy * 1.4}
                      stroke={isActive ? activeColor : secondaryColor}
                      strokeOpacity={isActive ? 0.85 : 0.45}
                      strokeWidth="1.6"
                      strokeLinecap="round"
                    />
                  ))}

                {isActive && !reducedMotion && (
                  <circle
                    key={`halo-${node.wordIdx}`}
                    className="vybr-branch-halo"
                    cx={nx}
                    cy={ny}
                    r="6"
                    fill="none"
                    stroke={activeColor}
                    strokeWidth="2"
                  />
                )}

                <circle
                  cx={nx}
                  cy={ny}
                  r={isActive ? 6 : isPast ? 4.5 : 3.5}
                  fill={isActive ? "#FFFFFF" : isPast ? activeColor : "rgba(255,255,255,0.28)"}
                  stroke={isActive ? activeColor : "none"}
                  strokeWidth={isActive ? 2.5 : 0}
                />
              </g>
            );
          })}
        </svg>

        {/* Crisp DirectWrite DOM labels anchored above/below nodes */}
        {curve.nodes.map((node) => {
          const isPast = node.wordIdx < effectiveWordIdx || !hasNativeWords || activeLineIndex < 0;
          const isActive = node.wordIdx === effectiveWordIdx && hasNativeWords && activeLineIndex >= 0;
          const stateClass = isActive
            ? "vybr-branch-label--active"
            : isPast
              ? "vybr-branch-label--sung"
              : "vybr-branch-label--upcoming";
          const topOffset = node.placeAbove
            ? `calc(${node.y}% - 16px)`
            : `calc(${node.y}% + 16px)`;

          return (
            <span
              key={`lbl-${node.wordIdx}`}
              className={`vybr-branch-label ${
                node.placeAbove ? "vybr-branch-label--above" : ""
              } ${stateClass}`}
              style={{
                left: `${node.x}%`,
                top: topOffset,
                color: isActive ? activeColor : isPast ? secondaryColor : "#FFFFFF",
              }}
            >
              {node.text}
            </span>
          );
        })}
        {moodSymbol && curve.nodes.length > 0 && (() => {
          const lastNode = curve.nodes[curve.nodes.length - 1];
          return (
            <span
              className={`vybr-branch-symbol${
                settings.lightweightMode || reducedMotion ? " is-reduced" : ""
              }`}
              style={{
                left: `calc(${lastNode.x}% + 16px)`,
                top: lastNode.placeAbove
                  ? `calc(${lastNode.y}% + 12px)`
                  : `calc(${lastNode.y}% - 22px)`,
                color: activeColor,
              }}
              aria-hidden="true"
            >
              {moodSymbol}
            </span>
          );
        })()}
      </div>
    </div>
  );
};
