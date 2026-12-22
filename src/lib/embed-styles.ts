/** The card styles an embedded calendar can use. */
export const CARD_STYLES = ["modern", "compact", "image", "minimal", "poster"] as const;
export type CardStyle = (typeof CARD_STYLES)[number];

/** Relative luminance (0 dark … 1 light) of a #rgb or #rrggbb color. */
export function luminance(hex: string): number {
  let h = hex.replace("#", "").trim();
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  if (!/^[0-9a-f]{6}$/i.test(h)) return 0.2;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Black or white, whichever reads better on the given color. */
export function textOn(hex: string): string {
  return luminance(hex) > 0.45 ? "#111827" : "#ffffff";
}

/**
 * The organizer's brand color, swapped for a light gray in dark mode when
 * the brand color is too dark to see against a dark background.
 */
export function accentFor(hex: string, darkMode: boolean): string {
  return darkMode && luminance(hex) < 0.04 ? "#e5e7eb" : hex;
}

/** The color as #rrggbbaa with the given opacity (0–1), for soft tints. */
export function withAlpha(hex: string, alpha: number): string {
  let h = hex.replace("#", "").trim();
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  if (!/^[0-9a-f]{6}$/i.test(h)) h = "9ca3af";
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
    .toString(16)
    .padStart(2, "0");
  return `#${h}${a}`;
}
