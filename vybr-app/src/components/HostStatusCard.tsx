import { type FC, useState } from "react";

export interface HostStatusCardProps {
  url: string;
  connectedClients: number;
  hostRenderEnabled: boolean;
  onToggleHostRender: (next: boolean) => void;
  onMinimizeToTray: () => void;
  onStopServer: () => void;
}

/**
 * Ultra-lightweight Host Status Card rendered ONLY on the host laptop while
 * LAN Host Mode is active and local rendering is disabled.
 * Zero blur, zero animations, zero rAF loops, zero canvases (~0% CPU/GPU).
 */
export const HostStatusCard: FC<HostStatusCardProps> = ({
  url,
  connectedClients,
  hostRenderEnabled,
  onToggleHostRender,
  onMinimizeToTray,
  onStopServer,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (!url) return;
    void navigator.clipboard
      ?.writeText(url)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      })
      .catch(() => {});
  };

  const clientLabel =
    connectedClients === 0
      ? "Waiting for device…"
      : connectedClients === 1
        ? "1 device connected"
        : `${connectedClients} devices connected`;

  return (
    <main
      style={{
        position: "fixed",
        inset: 0,
        background: "#09090B",
        color: "#F4F4F5",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
        fontFamily:
          '"Inter", "Segoe UI Variable", "Segoe UI", system-ui, sans-serif',
        userSelect: "none",
      }}
    >
      <div
        style={{
          width: "min(460px, 100%)",
          background: "#111114",
          border: "1px solid rgba(255, 255, 255, 0.1)",
          borderRadius: "18px",
          padding: "28px 26px 22px",
          display: "flex",
          flexDirection: "column",
          gap: "18px",
        }}
      >
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span
              aria-hidden="true"
              style={{
                width: "9px",
                height: "9px",
                borderRadius: "50%",
                background: "#22C55E",
                flexShrink: 0,
              }}
            />
            <h1 style={{ margin: 0, fontSize: "16px", fontWeight: 600, letterSpacing: "-0.01em" }}>
              Vybr LAN Host Active
            </h1>
          </div>
          <span
            style={{
              fontSize: "11.5px",
              color: connectedClients > 0 ? "#4ADE80" : "rgba(255,255,255,0.5)",
              fontWeight: 500,
              whiteSpace: "nowrap",
            }}
          >
            {clientLabel}
          </span>
        </div>

        {/* Copyable LAN URL */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px",
            background: "#09090B",
            border: "1px solid rgba(255, 255, 255, 0.12)",
            borderRadius: "12px",
            padding: "12px 14px",
          }}
        >
          <span
            style={{
              fontSize: "18px",
              fontWeight: 600,
              fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
              color: "#FFFFFF",
              userSelect: "text",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {url || "Starting…"}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            disabled={!url}
            style={{
              border: "1px solid rgba(255, 255, 255, 0.16)",
              borderRadius: "8px",
              background: copied ? "rgba(34, 197, 94, 0.2)" : "rgba(255, 255, 255, 0.08)",
              color: copied ? "#4ADE80" : "#FFFFFF",
              fontSize: "12px",
              fontWeight: 600,
              padding: "7px 12px",
              cursor: "pointer",
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            {copied ? "Copied" : "Copy URL"}
          </button>
        </div>

        {/* Session-only dual render opt-in */}
        <label
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            padding: "10px 12px",
            borderRadius: "10px",
            background: "rgba(255, 255, 255, 0.03)",
            border: "1px solid rgba(255, 255, 255, 0.07)",
            cursor: "pointer",
            fontSize: "13px",
            color: "rgba(255, 255, 255, 0.86)",
          }}
        >
          <span>Show Lyrics on Both Devices</span>
          <input
            type="checkbox"
            checked={hostRenderEnabled}
            onChange={(e) => onToggleHostRender(e.target.checked)}
            style={{ width: "16px", height: "16px", cursor: "pointer" }}
          />
        </label>

        {/* Actions */}
        <div style={{ display: "flex", gap: "10px" }}>
          <button
            type="button"
            onClick={onMinimizeToTray}
            style={{
              flex: 1,
              height: "36px",
              borderRadius: "10px",
              border: "1px solid rgba(255, 255, 255, 0.14)",
              background: "rgba(255, 255, 255, 0.08)",
              color: "#FFFFFF",
              fontSize: "12.5px",
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            Minimize to Tray
          </button>
          <button
            type="button"
            onClick={onStopServer}
            style={{
              flex: 1,
              height: "36px",
              borderRadius: "10px",
              border: "1px solid rgba(239, 68, 68, 0.38)",
              background: "rgba(239, 68, 68, 0.14)",
              color: "#FCA5A5",
              fontSize: "12.5px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Stop LAN Host
          </button>
        </div>

        {/* Subtle note */}
        <p
          style={{
            margin: 0,
            fontSize: "11.5px",
            lineHeight: 1.45,
            color: "rgba(255, 255, 255, 0.44)",
            textAlign: "center",
          }}
        >
          Local rendering is paused to keep CPU/GPU near zero. Allow port 47292 on Private Networks if Windows Firewall prompts.
        </p>
      </div>
    </main>
  );
};
