import { describe, it, expect } from 'vitest';
import { computeBias } from '../src/engine/bias';

describe('computeBias', () => {
  it('weights longs and shorts by notional', () => {
    const b = computeBias([{ szi: 2, px: 100 }, { szi: -1, px: 100 }]);
    expect(b.longNtl).toBe(200);
    expect(b.shortNtl).toBe(100);
    expect(b.ratio).toBeCloseTo(1 / 3);
  });
  it('is neutral when empty', () => {
    expect(computeBias([]).ratio).toBe(0);
  });
});
