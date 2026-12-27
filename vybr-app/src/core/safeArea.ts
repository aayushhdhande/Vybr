export interface SafeAreaInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

let probeEl: HTMLDivElement | null = null;

function ensureProbe(): HTMLDivElement | null {
  if (typeof document === "undefined" || !document.body) return null;
  if (probeEl && document.body.contains(probeEl)) return probeEl;

  const el = document.createElement("div");
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = [
    "position: fixed",
    "top: 0",
    "left: 0",
    "width: 0",
    "height: 0",
    "visibility: hidden",
    "pointer-events: none",
    "padding-top: env(safe-area-inset-top, 0px)",
    "padding-right: env(safe-area-inset-right, 0px)",
    "padding-bottom: env(safe-area-inset-bottom, 0px)",
    "padding-left: env(safe-area-inset-left, 0px)",
  ].join(";");
  document.body.appendChild(el);
  probeEl = el;
  return el;
}

/**
 * Reads resolved numeric safe-area inset pixels from a hidden probe element.
 * (Reading CSS custom properties directly returns the raw "env(...)" string,
 * which parses as NaN.)
 */
export function getSafeAreaInsets(): SafeAreaInsets {
  const el = ensureProbe();
  if (!el) {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
  const cs = window.getComputedStyle(el);
  return {
    top: parseFloat(cs.paddingTop) || 0,
    right: parseFloat(cs.paddingRight) || 0,
    bottom: parseFloat(cs.paddingBottom) || 0,
    left: parseFloat(cs.paddingLeft) || 0,
  };
}
