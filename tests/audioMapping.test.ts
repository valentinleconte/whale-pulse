import { describe, it, expect } from 'vitest';
import { eventToNote, biasToScale, quantizeBurst, noteToMidi, MAJOR_PENTA, MINOR_PENTA, DORIAN } from '../src/audio/mapping';
import type { WhaleEvent } from '../src/types';

const ev = (o: Partial<WhaleEvent>): WhaleEvent => ({ time: 0, side: 'buy', px: 45000, sz: 1, notional: 45_000, whales: ['anon'], isLiquidation: false, taker: true, ...o });

describe('eventToNote', () => {
  it('buy note is higher than sell note for the same size and price', () => {
    for (const px of [45000, 45001, 45002, 45003, 45004]) {
      const b = eventToNote(ev({ side: 'buy', px }), MAJOR_PENTA);
      const s = eventToNote(ev({ side: 'sell', px }), MAJOR_PENTA);
      expect(noteToMidi(b.note)).toBeGreaterThan(noteToMidi(s.note));
    }
  });
  it('bigger notional → higher velocity and a lower octave, velocity within [0.2, 1]', () => {
    const small = eventToNote(ev({ notional: 400_000 }), MAJOR_PENTA);
    const big = eventToNote(ev({ notional: 50_000_000 }), MAJOR_PENTA);
    expect(big.velocity).toBeGreaterThan(small.velocity);
    expect(noteToMidi(big.note)).toBeLessThan(noteToMidi(small.note));
    for (const n of [1, 1e3, 1e5, 1e7, 1e12]) {
      const v = eventToNote(ev({ notional: n }), MAJOR_PENTA).velocity;
      expect(v).toBeGreaterThanOrEqual(0.2);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
  it('liquidation maps to perc', () => {
    expect(eventToNote(ev({ isLiquidation: true }), MAJOR_PENTA).kind).toBe('perc');
    expect(eventToNote(ev({}), MAJOR_PENTA).kind).toBe('melodic');
  });
});

describe('biasToScale', () => {
  it('major when whales lean long, minor when short, dorian when neutral', () => {
    expect(biasToScale(0.5)).toBe(MAJOR_PENTA);
    expect(biasToScale(-0.5)).toBe(MINOR_PENTA);
    expect(biasToScale(0)).toBe(DORIAN);
  });
});

describe('quantizeBurst', () => {
  it('100 events in one slot → one group of ≤ 8 voices with the same total notional', () => {
    const evs = Array.from({ length: 100 }, (_, i) => ev({ time: i, notional: 1000 + i }));
    const groups = quantizeBurst(evs, 125, 8);
    expect(groups).toHaveLength(1);
    expect(groups[0].length).toBeLessThanOrEqual(8);
    const total = (xs: WhaleEvent[]) => xs.reduce((s, e) => s + e.notional, 0);
    expect(total(groups[0])).toBeCloseTo(total(evs));
  });
  it('separates events into time slots', () => {
    expect(quantizeBurst([ev({ time: 0 }), ev({ time: 200 })], 125, 8)).toHaveLength(2);
  });
  it('never merges a liquidation away', () => {
    const evs = [...Array.from({ length: 20 }, (_, i) => ev({ time: i, notional: 1e6 })), ev({ time: 5, notional: 10, isLiquidation: true })];
    expect(quantizeBurst(evs, 125, 8)[0].some((e) => e.isLiquidation)).toBe(true);
  });
});
