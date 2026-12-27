import { type FC, useEffect, useState } from "react";
import { type CanonicalIconId, ICON_GRAPHICS } from "../core/iconMap";
import type { LyricLine } from "../types/vybr";

export function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function parseHex(hex: string): [number, number, number] {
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
  return [255, 59, 92];
}

/** WCAG contrast floor (>= 4.5:1 against #000000; relative lum >= 0.175). */
export function ensureContrastHex(hex: string): string {
  let [r, g, b] = parseHex(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  let lum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  let guard = 0;
  while (lum < 0.22 && guard < 12) {
    r = Math.round(r + (255 - r) * 0.18);
    g = Math.round(g + (255 - g) * 0.18);
    b = Math.round(b + (255 - b) * 0.18);
    lum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
    guard += 1;
  }
  const to2 = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0");
  return `#${to2(r)}${to2(g)}${to2(b)}`;
}

export function extractWordsSafe(line: LyricLine): Array<{
  text: string;
  startTime: number;
  endTime: number;
  iconKey?: string;
}> {
  if (line.words.length > 0) {
    return line.words;
  }
  const tokens = line.text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  // Do NOT fabricate fake word timestamps: mark start/end to line bounds.
  return tokens.map((text) => ({
    text,
    startTime: line.startTime,
    endTime: line.endTime,
  }));
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return reduced;
}

export const InlineIconSvg: FC<{
  iconId: CanonicalIconId;
  size?: number | string;
  className?: string;
}> = ({ iconId, size = "0.9em", className }) => {
  const spec = ICON_GRAPHICS[iconId];
  if (!spec) return null;
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {spec.paths?.map((d, idx) => (
        <path key={`p-${idx}`} d={d} />
      ))}
      {spec.circles?.map((c, idx) => (
        <circle key={`c-${idx}`} cx={c.cx} cy={c.cy} r={c.r} />
      ))}
      {spec.lines?.map((l, idx) => (
        <line key={`l-${idx}`} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} />
      ))}
      {spec.polylines?.map((pts, idx) => (
        <polyline key={`pl-${idx}`} points={pts} />
      ))}
    </svg>
  );
};
