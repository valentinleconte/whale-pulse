import { describe, it, expect } from 'vitest';
import { classifyTrade } from '../src/engine/classify';
import type { WsTrade } from '../src/types';
import fixture from './fixtures/ws-trades.json';

const W1 = '0x' + 'a'.repeat(40);
const W2 = '0x' + 'b'.repeat(40);
const X = '0x' + '1'.repeat(40);
const Y = '0x' + '2'.repeat(40);
const t = (o: Partial<WsTrade>): WsTrade => ({
  coin: 'BTC', side: 'B', px: '100000', sz: '0.1', time: 1, hash: 'h', tid: 1, users: [X, Y], ...o,
});

describe('classifyTrade', () => {
  it('returns null for a small trade between non-whales', () => {
    expect(classifyTrade(t({}), new Set([W1]))).toBeNull();
  });
  it('keeps a small trade when the buyer is a whale', () => {
    const e = classifyTrade(t({ users: [W1, X] }), new Set([W1]))!;
    expect(e.whales).toEqual([W1]);
    expect(e.side).toBe('buy');
    expect(e.notional).toBeCloseTo(10_000);
    expect(e.isLiquidation).toBe(false);
  });
  it('maps side A to sell', () => {
    expect(classifyTrade(t({ side: 'A', users: [X, W1] }), new Set([W1]))!.side).toBe('sell');
  });
  it('keeps an anonymous trade at exactly 1_000_000 notional', () => {
    const e = classifyTrade(t({ px: '100000', sz: '10' }), new Set())!;
    expect(e.whales).toEqual(['anon']);
  });
  it('trade between two whales lists both, once each', () => {
    const e = classifyTrade(t({ users: [W1, W2] }), new Set([W1, W2]))!;
    expect(e.whales).toHaveLength(2);
    expect(new Set(e.whales)).toEqual(new Set([W1, W2]));
  });
  it('same whale on both sides is listed once', () => {
    expect(classifyTrade(t({ users: [W1, W1] }), new Set([W1]))!.whales).toEqual([W1]);
  });
  it('addresses compare case-insensitively', () => {
    const e = classifyTrade(t({ users: [W1.toUpperCase().replace('0X', '0x'), X] }), new Set([W1]));
    expect(e?.whales).toEqual([W1]);
  });
  it('handles the real captured feed without throwing', () => {
    for (const tr of fixture as WsTrade[]) {
      const e = classifyTrade(tr, new Set());
      if (e) expect(e.notional).toBeGreaterThanOrEqual(1_000_000);
    }
  });
});

describe('classifyTrade — side is the whale\'s own side', () => {
  it('whale as passive seller of an aggressive buy is a sell', () => {
    expect(classifyTrade(t({ side: 'B', users: [X, W1] }), new Set([W1]))!.side).toBe('sell');
  });
  it('whale as passive buyer of an aggressive sell is a buy', () => {
    expect(classifyTrade(t({ side: 'A', users: [W1, X] }), new Set([W1]))!.side).toBe('buy');
  });
});

import { mergeBatch } from '../src/engine/classify';
describe('mergeBatch — one aggressive order sweeping several makers is one event', () => {
  it('merges same time, side and whales; keeps different ones apart', () => {
    const e = (o: object) => ({ time: 1, side: 'buy' as const, px: 100, sz: 1, notional: 100, whales: [W1], isLiquidation: false, ...o });
    const out = mergeBatch([e({}), e({ px: 102, notional: 102 }), e({ side: 'sell' }), e({ time: 2 })]);
    expect(out).toHaveLength(3);
    expect(out[0]).toMatchObject({ sz: 2, notional: 202, px: 101 });
  });
});
