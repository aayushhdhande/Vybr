import { toCanvas } from "html-to-image";
import type { StyleId } from "../types/vybr";

export interface PosterSnapshotOptions {
  /** Root DOM container holding the active stage and NeonBorder. */
  rootEl: HTMLElement;
  trackTitle: string;
  trackArtist: string;
  artworkUrl: string | null;
  styleId: StyleId;
}

export interface PosterSnapshotResult {
  filename: string;
  usedThumbnail: boolean;
}

function sanitizeFilenameSegment(raw: string, fallback: string): string {
  const cleaned = (raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return cleaned || fallback;
}

function loadCorsSafeImage(
  url: string | null,
  timeoutMs = 2500,
): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const done = (img: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(img);
    };

    const timer = window.setTimeout(() => done(null), timeoutMs);

    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.referrerPolicy = "no-referrer";
      img.onload = () => done(img);
      img.onerror = () => done(null);
      img.src = url;
    } catch {
      done(null);
    }
  });
}

function shouldIncludeNode(node: HTMLElement | Node): boolean {
  if (!(node instanceof HTMLElement)) return true;
  if (node.getAttribute("data-snapshot-ignore") === "true") return false;
  if (node.getAttribute("data-hud") === "true") return false;
  return true;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (!text || ctx.measureText(text).width <= maxWidth) return text;
  let clipped = text;
  while (clipped.length > 1 && ctx.measureText(`${clipped}…`).width > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  return `${clipped}…`;
}

/**
 * Captures the live lyric stage (with NeonBorder glow, minus all HUD chrome),
 * composites an editorial bottom credit bar with CORS-safe album thumbnail,
 * and triggers an instant PNG download via object URL (zero backend changes).
 */
export async function captureLyricPoster(
  options: PosterSnapshotOptions,
): Promise<PosterSnapshotResult> {
  const { rootEl, trackTitle, trackArtist, artworkUrl, styleId } = options;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

  // Kick off CORS-safe thumbnail load concurrently with DOM rasterization.
  const thumbPromise = loadCorsSafeImage(artworkUrl);

  let capturedCanvas: HTMLCanvasElement;
  try {
    capturedCanvas = await toCanvas(rootEl, {
      pixelRatio,
      backgroundColor: "#050507",
      cacheBust: false,
      filter: shouldIncludeNode,
    });
  } catch {
    // Fallback retry skipping embedded font inlining on strict browsers
    capturedCanvas = await toCanvas(rootEl, {
      pixelRatio,
      backgroundColor: "#050507",
      skipFonts: true,
      filter: shouldIncludeNode,
    });
  }

  const outW = capturedCanvas.width;
  const outH = capturedCanvas.height;
  const exportCanvas = document.createElement("canvas");
  exportCanvas.width = outW;
  exportCanvas.height = outH;
  const ctx = exportCanvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not initialize export 2D canvas context");
  }

  // 1. Matte dark backdrop + captured lyric stage / border frame
  ctx.fillStyle = "#050507";
  ctx.fillRect(0, 0, outW, outH);
  ctx.drawImage(capturedCanvas, 0, 0, outW, outH);

  // 2. Subtle editorial bottom vignette
  const vigHeight = Math.round(Math.min(outH * 0.28, 168 * pixelRatio));
  const vigGrad = ctx.createLinearGradient(0, outH - vigHeight, 0, outH);
  vigGrad.addColorStop(0, "rgba(0, 0, 0, 0)");
  vigGrad.addColorStop(1, "rgba(0, 0, 0, 0.72)");
  ctx.fillStyle = vigGrad;
  ctx.fillRect(0, outH - vigHeight, outW, vigHeight);

  // 3. Bottom-left credit block (32px inset)
  const pad = Math.round(32 * pixelRatio);
  const thumbSize = Math.round(40 * pixelRatio);
  const thumbRadius = Math.round(8 * pixelRatio);
  const thumbImg = await thumbPromise;

  let usedThumbnail = false;
  let textStartX = pad;
  const baselineBottom = outH - pad;

  if (thumbImg) {
    const tx = pad;
    const ty = baselineBottom - thumbSize;
    ctx.save();
    try {
      drawRoundedRectPath(ctx, tx, ty, thumbSize, thumbSize, thumbRadius);
      ctx.clip();
      ctx.drawImage(thumbImg, tx, ty, thumbSize, thumbSize);
      ctx.restore();

      ctx.save();
      drawRoundedRectPath(ctx, tx, ty, thumbSize, thumbSize, thumbRadius);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
      ctx.lineWidth = Math.max(1, pixelRatio * 0.8);
      ctx.stroke();
      ctx.restore();

      usedThumbnail = true;
      textStartX = tx + thumbSize + Math.round(13 * pixelRatio);
    } catch {
      ctx.restore();
      usedThumbnail = false;
      textStartX = pad;
    }
  }

  // Bottom-right subtle Vybr micro-wordmark
  ctx.save();
  const markSize = Math.round(11 * pixelRatio);
  ctx.font = `600 ${markSize}px "Inter", "Segoe UI", sans-serif`;
  ctx.fillStyle = "rgba(255, 255, 255, 0.38)";
  ctx.textAlign = "right";
  ctx.textBaseline = "bottom";
  const wordmark = "V Y B R";
  const markWidth = ctx.measureText(wordmark).width;
  ctx.fillText(wordmark, outW - pad, baselineBottom - Math.round(4 * pixelRatio));
  ctx.restore();

  // Track title & artist text (clamped cleanly clear of right wordmark)
  const maxTextWidth = Math.max(
    80 * pixelRatio,
    outW - textStartX - pad - markWidth - Math.round(24 * pixelRatio),
  );
  const titleStr = trackTitle.trim() || "Untitled Track";
  const artistStr = trackArtist.trim();

  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const titlePx = Math.round(15 * pixelRatio);
  const artistPx = Math.round(12.5 * pixelRatio);

  if (artistStr) {
    ctx.font = `600 ${titlePx}px "Inter", "Segoe UI", sans-serif`;
    ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
    ctx.fillText(
      truncateText(ctx, titleStr, maxTextWidth),
      textStartX,
      baselineBottom - Math.round(21 * pixelRatio),
    );

    ctx.font = `400 ${artistPx}px "Inter", "Segoe UI", sans-serif`;
    ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
    ctx.fillText(
      truncateText(ctx, artistStr, maxTextWidth),
      textStartX,
      baselineBottom - Math.round(4 * pixelRatio),
    );
  } else {
    ctx.font = `600 ${titlePx}px "Inter", "Segoe UI", sans-serif`;
    ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
    ctx.fillText(
      truncateText(ctx, titleStr, maxTextWidth),
      textStartX,
      baselineBottom - Math.round(12 * pixelRatio),
    );
  }
  ctx.restore();

  // 4. Export to PNG Blob and trigger portable download
  const safeTrack = sanitizeFilenameSegment(titleStr, "track");
  const safeStyle = sanitizeFilenameSegment(styleId, "style");
  const filename = `vybr-${safeTrack}-${safeStyle}.png`;

  const blob = await new Promise<Blob>((resolve, reject) => {
    try {
      exportCanvas.toBlob((b) => {
        if (b) resolve(b);
        else reject(new Error("Canvas toBlob returned null"));
      }, "image/png");
    } catch (err) {
      reject(err);
    }
  });

  const objUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objUrl;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(objUrl), 1500);

  return { filename, usedThumbnail };
}
