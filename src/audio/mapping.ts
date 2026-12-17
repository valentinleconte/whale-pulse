import { MAX_VOICES } from '../config';
import type { WhaleEvent } from '../types';

/** Pitch classes, ascending within one octave. */
export const MAJOR_PENTA = ['C', 'D', 'E', 'G', 'A'];
export const MINOR_PENTA = ['C', 'Eb', 'F', 'G', 'Bb'];
export const DORIAN = ['C', 'D', 'Eb', 'F', 'G', 'A', 'Bb'];

const PC: Record<string, number> = { C: 0, D: 2, Eb: 3, E: 4, F: 5, G: 7, A: 9, Bb: 10 };
export const noteToMidi = (n: string) => {
  const m = /^([A-G]b?)(-?\d)$/.exec(n)!;
  return (Number(m[2]) + 1) * 12 + PC[m[1]];
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const mag = (notional: number) => clamp01((Math.log10(Math.max(notional, 1)) - 4) / 4); // $10k → 0, $100M → 1

/**
 * Buy → upper half of the scale, sell → lower half (the degree follows the price, so the melody
 * moves with BTC). Bigger trade → lower octave, louder. Liquidation → percussion.
 */
export function eventToNote(e: WhaleEvent, scale: string[]): { note: string; velocity: number; kind: 'melodic' | 'perc' } {
  const m = mag(e.notional);
  const octave = 5 - Math.round(m * 3); // 5 (small) … 2 (huge)
  const half = Math.ceil(scale.length / 2);
  const pool = e.side === 'buy' ? scale.slice(scale.length - half) : scale.slice(0, scale.length - half);
  const pc = pool[Math.floor(Math.abs(e.px)) % pool.length];
  return { note: `${pc}${octave}`, velocity: 0.2 + 0.8 * m, kind: e.isLiquidation ? 'perc' : 'melodic' };
}

export function biasToScale(ratio: number): string[] {
  if (ratio > 0.15) return MAJOR_PENTA;
  if (ratio < -0.15) return MINOR_PENTA;
  return DORIAN;
}

/**
 * Groups events into time slots and caps each slot at `maxVoices`: liquidations and the biggest
 * trades keep their own voice, the rest is folded into the slot's loudest event (notional summed),
 * so a cascade sounds like one heavier hit instead of noise.
 */
export function quantizeBurst(events: WhaleEvent[], slotMs: number, maxVoices = MAX_VOICES): WhaleEvent[][] {
  const slots = new Map<number, WhaleEvent[]>();
  for (const e of events) {
    const k = Math.floor(e.time / slotMs);
    (slots.get(k) ?? slots.set(k, []).get(k)!).push(e);
  }
  return [...slots.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, evs]) => {
      const sorted = [...evs].sort((a, b) => Number(b.isLiquidation) - Number(a.isLiquidation) || b.notional - a.notional);
      if (sorted.length <= maxVoices) return sorted;
      const kept = sorted.slice(0, maxVoices).map((e) => ({ ...e }));
      const loudest = kept.find((e) => !e.isLiquidation) ?? kept[0];
      for (const e of sorted.slice(maxVoices)) loudest.notional += e.notional;
      return kept;
    });
}
