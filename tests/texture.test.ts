import { describe, it, expect } from 'vitest';
import { TickThrottle, tickVelocity } from '../src/audio/texture';

describe('tickVelocity', () => {
  it('stays very quiet: within [0.03, 0.35], growing with size', () => {
    const v = [10, 1e3, 1e5, 1e7, 1e9].map(tickVelocity);
    for (const x of v) { expect(x).toBeGreaterThanOrEqual(0.03); expect(x).toBeLessThanOrEqual(0.35); }
    for (let i = 1; i < v.length; i++) expect(v[i]).toBeGreaterThanOrEqual(v[i - 1]);
  });
});

describe('TickThrottle', () => {
  it('lets at most maxPerSec through in any one-second window', () => {
    const t = new TickThrottle(12);
    let passed = 0;
    for (let i = 0; i < 300; i++) if (t.allow(i)) passed++; // 300 trades in 300 ms
    expect(passed).toBe(12);
  });
  it('lets trades through again once the window has moved on', () => {
    const t = new TickThrottle(2);
    expect([t.allow(0), t.allow(1), t.allow(2)]).toEqual([true, true, false]);
    expect(t.allow(1001)).toBe(true);
  });
});
