import { type CSSProperties, type FC } from "react";
import type { RendererProps } from "../types/vybr";
import { resolveStyleFont } from "./fontRegistry";
import { extractWordsSafe, usePrefersReducedMotion } from "./styleUtils";
import "./NativeDesignNotifications.css";

export interface NativeDesignNotificationsProps extends RendererProps {
  trackTitle?: string;
  trackArtist?: string;
  trackArtworkUrl?: string | null;
  trackDuration?: number;
}

type AppKind = "messages" | "music" | "mail" | "reminders" | "album";

function getAppMeta(
  lineIdx: number,
  artworkUrl?: string | null,
): { kind: AppKind; label: string } {
  const cycle: ReadonlyArray<{ kind: AppKind; label: string }> = artworkUrl
    ? [
        { kind: "messages", label: "Messages" },
        { kind: "music", label: "Music" },
        { kind: "mail", label: "Mail" },
        { kind: "reminders", label: "Reminders" },
        { kind: "album", label: "Music" },
      ]
    : [
        { kind: "messages", label: "Messages" },
        { kind: "music", label: "Music" },
        { kind: "mail", label: "Mail" },
        { kind: "reminders", label: "Reminders" },
      ];
  return cycle[lineIdx % cycle.length];
}

function AppSquircle({
  kind,
  artworkUrl,
}: {
  kind: AppKind;
  artworkUrl?: string | null;
}) {
  if (kind === "album" && artworkUrl) {
    return (
      <div className="ndnd-sq ndnd-sq--album" aria-hidden="true">
        <img src={artworkUrl} alt="" className="ndnd-sq-img" draggable={false} />
      </div>
    );
  }
  if (kind === "messages") {
    return (
      <div className="ndnd-sq ndnd-sq--messages" aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="#FFFFFF">
          <path d="M12 3C6.48 3 2 6.82 2 11.5c0 2.34 1.12 4.46 2.94 6.02-.17 1.32-.66 2.52-1.2 3.36-.12.19.04.43.26.38 1.66-.34 3.2-.98 4.35-1.66.96.26 2.02.4 3.15.4 5.52 0 10-3.82 10-8.5S17.52 3 12 3z" />
        </svg>
      </div>
    );
  }
  if (kind === "music") {
    return (
      <div className="ndnd-sq ndnd-sq--music" aria-hidden="true">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="#FFFFFF">
          <path d="M18.5 3.5L9 5.6v9.55A3.25 3.25 0 1 0 11 18.2V9.9l6-1.3v5.55a3.25 3.25 0 1 0 2 3.05V4.2c0-.46-.4-.8-.84-.7z" />
        </svg>
      </div>
    );
  }
  if (kind === "mail") {
    return (
      <div className="ndnd-sq ndnd-sq--mail" aria-hidden="true">
        <svg
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="6" width="18" height="12" rx="2.5" />
          <path d="m3.5 7 8.5 6 8.5-6" />
        </svg>
      </div>
    );
  }
  return (
    <div className="ndnd-sq ndnd-sq--reminders" aria-hidden="true">
      <svg
        width="19"
        height="19"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
      >
        <path d="M9 6h11M9 12h11M9 18h11" />
        <circle cx="4.5" cy="6" r="1.4" fill="#FFFFFF" stroke="none" />
        <circle cx="4.5" cy="12" r="1.4" fill="#FFFFFF" stroke="none" />
        <circle cx="4.5" cy="18" r="1.4" fill="#FFFFFF" stroke="none" />
      </svg>
    </div>
  );
}

export const NativeDesignNotifications: FC<NativeDesignNotificationsProps> = ({
  videoId,
  currentTime,
  lines,
  activeLineIndex,
  activeWordIndex,
  palette,
  settings,
  trackArtworkUrl,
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

  const fontFamily = resolveStyleFont("native-notifications", settings.fontFamily);
  const stageStyle = {
    fontFamily,
    "--vybr-text-scale": settings.textScale,
    "--ndnd-glow": palette.primary,
  } as CSSProperties;

  // Previous 3 lines flowing smoothly upward above the active hero notification
  const visibleIndices: number[] = [];
  if (displayLineIdx >= 0) {
    const start = Math.max(0, displayLineIdx - 3);
    for (let i = start; i <= displayLineIdx; i += 1) {
      visibleIndices.push(i);
    }
  }

  const totalCount = displayLineIdx >= 0 ? displayLineIdx + 1 : 0;

  return (
    <div
      className={`ndnd-stage ${reducedMotion ? "is-reduced" : ""}`}
      style={stageStyle}
    >
      {/* Whisper-subtle deeply diffused ambient glow behind active card */}
      <div className="ndnd-aura" aria-hidden="true" />

      <div className="ndnd-column">
        <div className="ndnd-feed">
          {visibleIndices.map((lIdx) => {
            const line = lines[lIdx];
            const depth = displayLineIdx - lIdx; // 0 = hero, 1..3 = history above
            const isHero = depth === 0;
            const isCurrentLine = lIdx === activeLineIndex;
            const words = extractWordsSafe(line);
            const hasNativeWords = line.words.length > 0;
            const appMeta = getAppMeta(lIdx, trackArtworkUrl);
            const timeLabel = isHero ? "now" : `${depth}m ago`;

            const scale = [1.0, 0.96, 0.92, 0.88][depth] ?? 0.88;
            const opacity = [1.0, 0.52, 0.26, 0.1][depth] ?? 0.1;

            return (
              <div
                key={`ndnd-${videoId ?? "d"}-${lIdx}`}
                className={`ndnd-item ${isHero ? "is-hero" : ""}`}
                style={{
                  transform: `scale(${scale})`,
                  opacity,
                }}
              >
                <div className="ndnd-card">
                  <AppSquircle
                    kind={appMeta.kind}
                    artworkUrl={trackArtworkUrl}
                  />
                  <div className="ndnd-content">
                    <div className="ndnd-head">
                      <span className="ndnd-app">{appMeta.label}</span>
                      <span className="ndnd-time">{timeLabel}</span>
                    </div>
                    <div className="ndnd-lyric">
                      {hasNativeWords && isCurrentLine
                        ? words.map((w, wIdx) => {
                            const isWordActive = wIdx === activeWordIndex;
                            const isWordSung =
                              activeWordIndex >= 0 && wIdx < activeWordIndex;
                            const cls = isWordActive
                              ? "is-active"
                              : isWordSung
                                ? "is-sung"
                                : "is-upcoming";
                            return (
                              <span key={wIdx} className={`ndnd-word ${cls}`}>
                                {w.text}
                              </span>
                            );
                          })
                        : line.text}
                    </div>
                  </div>
                </div>

                {/* 2 tucked iOS stack lips directly beneath the active hero card */}
                {isHero && (
                  <>
                    <div className="ndnd-lip ndnd-lip--1" aria-hidden="true" />
                    <div className="ndnd-lip ndnd-lip--2" aria-hidden="true" />
                  </>
                )}
              </div>
            );
          })}
        </div>

        {totalCount > 0 && (
          <div className="ndnd-footer" aria-hidden="true">
            {totalCount === 1
              ? "1 notification"
              : `${totalCount} notifications`}
          </div>
        )}
      </div>
    </div>
  );
};
