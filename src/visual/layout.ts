import type { Whale } from '../types';

/** Stable 0..2π angle from an address (FNV-1a), so a whale keeps its place across reloads. */
export function phaseOf(address: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < address.length; i++) h = Math.imul(h ^ address.charCodeAt(i), 0x01000193) >>> 0;
  return (h / 0xffffffff) * Math.PI * 2;
}

/** Rank 1 orbits closest to the price; bigger accounts are bigger orbs; inner orbits turn faster. */
export function orbitFor(whale: Whale, total: number, w: number, h: number) {
  const R = Math.min(w, h) / 2;
  const t = total > 1 ? (whale.rank - 1) / (total - 1) : 0;
  return {
    radius: R * (0.2 + 0.72 * t),
    angularSpeed: 0.02 + 0.08 / Math.sqrt(whale.rank), // rad/s
    size: Math.min(12, Math.max(2, 2 + 3 * Math.log10(Math.max(whale.accountValue, 1e6) / 1e6))),
    phase: phaseOf(whale.address),
  };
}

/** Which side of an orb its name goes: right, unless it sits just left of the central price. */
export function tagSide(x: number, y: number, w: number, h: number): 'left' | 'right' {
  return x < w / 2 && x > w / 2 - 330 && Math.abs(y - h / 2) < 50 ? 'left' : 'right';
}
