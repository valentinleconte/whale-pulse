import type { Whale } from '../types';

/** Stable 0..2π angle from an address (FNV-1a), so a whale keeps its place across reloads. */
export function phaseOf(address: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < address.length; i++) h = Math.imul(h ^ address.charCodeAt(i), 0x01000193) >>> 0;
  return (h / 0xffffffff) * Math.PI * 2;
}

/** Half-size of the price block at the centre (price + caption), and how far its middle sits below h/2. */
const PRICE_HALF_W = 80;
const PRICE_HALF_H = 36;
const PRICE_DY = 8;
const MARGIN = 8;

/** Rank 1 orbits closest to the price; bigger accounts are bigger orbs; inner orbits turn faster. */
export function orbitFor(whale: Whale, total: number, w: number, h: number) {
  const R = Math.min(w, h) / 2;
  const inner = Math.max(R * 0.2, Math.min(PRICE_HALF_W, R * 0.5)); // small screens: stay clear of the price
  const t = total > 1 ? (whale.rank - 1) / (total - 1) : 0;
  return {
    radius: inner + (R * 0.92 - inner) * t,
    angularSpeed: 0.02 + 0.08 / Math.sqrt(whale.rank), // rad/s
    size: Math.min(12, Math.max(2, 2 + 3 * Math.log10(Math.max(whale.accountValue, 1e6) / 1e6))),
    phase: phaseOf(whale.address),
  };
}

/**
 * Where to write a name of width `textW` next to an orb at (x, y): on its right, else on its left,
 * else (small screens) wherever it fits, moved above or below the price. `x` is the text's left edge.
 */
export function placeTag(x: number, y: number, gap: number, textW: number, w: number, h: number): { x: number; y: number } {
  const cy = h / 2 + PRICE_DY;
  const onScreen = (left: number) => left >= MARGIN && left + textW <= w - MARGIN;
  const onPrice = (left: number) =>
    Math.abs(y - cy) < PRICE_HALF_H && left < w / 2 + PRICE_HALF_W && left + textW > w / 2 - PRICE_HALF_W;
  for (const left of [x + gap, x - gap - textW]) if (onScreen(left) && !onPrice(left)) return { x: left, y };
  const left = Math.max(MARGIN, Math.min(x + gap, w - MARGIN - textW));
  return { x: left, y: onPrice(left) ? cy + (y < cy ? -PRICE_HALF_H : PRICE_HALF_H) : y };
}

/** Would this one-line text run into one already written? */
export function collides(t: { x: number; y: number; w: number }, placed: { x: number; y: number; w: number }[]): boolean {
  return placed.some((p) => Math.abs(p.y - t.y) < 14 && t.x < p.x + p.w && p.x < t.x + t.w);
}

/**
 * Where the corner texts go. Under 900 px wide, the gauge, the control bar and the trade list no
 * longer fit side by side: the list moves to the top and the gauge sits above the bar.
 */
export function hudLayout(w: number, h: number) {
  return w < 900
    ? { recentY: 72, recentStep: 16, recentCount: 4, paceBottom: h - 84 }
    : { recentY: h - 28, recentStep: -16, recentCount: 5, paceBottom: h - 28 };
}
