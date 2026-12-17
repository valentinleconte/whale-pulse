import { describe, it, expect } from 'vitest';
import { PaceMeter, paceToBpm } from '../src/engine/pace';
import { MIN_BPM, MAX_BPM } from '../src/config';
import type { WhaleEvent } from '../src/types';

const ev = (time: number, notional = 1000): WhaleEvent =>
  ({ time, side: 'buy', px: 1, sz: notional, notional, whales: ['anon'], isLiquidation: false });

describe('PaceMeter', () => {
  it('tradesPerMin counts only events inside the window', () => {
    const p = new PaceMeter(60_000);
    [0, 30_000, 70_000].forEach((t) => p.push(ev(t)));
    expect(p.tradesPerMin(80_000)).toBe(2);
  });
  it('notionalPerMin sums notional inside the window', () => {
    const p = new PaceMeter(60_000);
    p.push(ev(0, 5)); p.push(ev(10_000, 7));
    expect(p.notionalPerMin(20_000)).toBe(12);
  });
  it('is zero after a long silence', () => {
    const p = new PaceMeter(60_000);
    p.push(ev(0));
    expect(p.tradesPerMin(10 * 60_000)).toBe(0);
  });
});

describe('paceToBpm', () => {
  it('floors at MIN_BPM and caps at MAX_BPM', () => {
    expect(paceToBpm(0)).toBe(MIN_BPM);
    expect(paceToBpm(1000)).toBe(MAX_BPM);
  });
  it('is monotonic', () => {
    const v = [0, 1, 5, 20, 60].map(paceToBpm);
    for (let i = 1; i < v.length; i++) expect(v[i]).toBeGreaterThan(v[i - 1]);
  });
});
