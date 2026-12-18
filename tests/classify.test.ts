import { describe, it, expect } from 'vitest';
import { isMover, magnitude, ordersIn } from '../src/engine/classify';
import { ANON_MIN_NOTIONAL, MOVER_MIN_NOTIONAL } from '../src/config';
import type { WhaleEvent, WsTrade } from '../src/types';
import fixture from './fixtures/ws-trades.json';

const W1 = '0x' + 'a'.repeat(40);
const W2 = '0x' + 'b'.repeat(40);
const X = '0x' + '1'.repeat(40);
const Y = '0x' + '2'.repeat(40);
// users = [buyer, seller]; side B = the buyer is the aggressor
const t = (o: Partial<WsTrade>): WsTrade => ({ coin: 'BTC', side: 'B', px: '100000', sz: '0.1', time: 1, hash: 'h', tid: 1, users: [X, Y], ...o });

describe('ordersIn', () => {
  it('ignores a small trade between strangers', () => {
    expect(ordersIn([t({})], new Set([W1]))).toEqual([]);
  });
  it('reports an aggressive whale as a taker, on its own side', () => {
    expect(ordersIn([t({ users: [W1, X] })], new Set([W1]))).toMatchObject([{ whales: [W1], side: 'buy', taker: true, notional: 10_000 }]);
    expect(ordersIn([t({ side: 'A', users: [X, W1] })], new Set([W1]))).toMatchObject([{ whales: [W1], side: 'sell', taker: true }]);
  });
  it('reports a whale whose resting order was hit as passive, on its own side', () => {
    expect(ordersIn([t({ side: 'B', users: [X, W1] })], new Set([W1]))).toMatchObject([{ whales: [W1], side: 'sell', taker: false }]);
    expect(ordersIn([t({ side: 'A', users: [W1, X] })], new Set([W1]))).toMatchObject([{ whales: [W1], side: 'buy', taker: false }]);
  });
  it('a trade between two whales is one order for each, only one of them aggressive', () => {
    const out = ordersIn([t({ users: [W1, W2] })], new Set([W1, W2]));
    expect(out.map((e) => [e.whales[0], e.side, e.taker])).toEqual([[W1, 'buy', true], [W2, 'sell', false]]);
  });
  it('one order that sweeps several resting ones is one event: size summed, average price', () => {
    const out = ordersIn([t({ users: [W1, X], px: '100', sz: '1' }), t({ users: [W1, Y], px: '102', sz: '1' }), t({ users: [W1, Y], time: 2 })], new Set([W1]));
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ sz: 2, notional: 202, px: 101 });
  });
  it('counts a whale trading with itself once', () => {
    expect(ordersIn([t({ users: [W1, W1] })], new Set([W1]))).toHaveLength(1);
  });
  it('compares addresses case-insensitively', () => {
    expect(ordersIn([t({ users: [W1.toUpperCase().replace('0X', '0x'), X] })], new Set([W1]))[0].whales).toEqual([W1]);
  });
  it('keeps a stranger only when the whole order reaches ANON_MIN_NOTIONAL', () => {
    const half = { users: [X, Y] as [string, string], px: '100000', sz: String(ANON_MIN_NOTIONAL / 2 / 100_000) };
    expect(ordersIn([t(half)], new Set())).toEqual([]);
    expect(ordersIn([t(half), t(half)], new Set())).toMatchObject([{ whales: ['anon'], notional: ANON_MIN_NOTIONAL, taker: true }]);
  });
  it('reads the real captured feed', () => {
    for (const e of ordersIn(fixture as WsTrade[], new Set())) expect(e.notional).toBeGreaterThanOrEqual(ANON_MIN_NOTIONAL);
  });
});

describe('isMover — the orders that move the market (docs/study)', () => {
  const e = (o: Partial<WhaleEvent>): WhaleEvent => ({ time: 1, side: 'buy', px: 1, sz: 1, notional: MOVER_MIN_NOTIONAL, whales: [W1], isLiquidation: false, taker: true, ...o });
  it('an aggressive order from the threshold up', () => expect(isMover(e({}))).toBe(true));
  it('not a smaller one', () => expect(isMover(e({ notional: MOVER_MIN_NOTIONAL - 1 }))).toBe(false));
  it('not a passive one, whatever its size', () => expect(isMover(e({ taker: false, notional: 5e7 }))).toBe(false));
});

describe('magnitude', () => {
  it('spreads the played sizes over 0..1 and never leaves it', () => {
    expect(magnitude(MOVER_MIN_NOTIONAL)).toBe(0);
    expect(magnitude(1e6)).toBeGreaterThan(0.2);
    expect(magnitude(1e6)).toBeLessThan(0.5);
    expect([magnitude(0), magnitude(1e12)]).toEqual([0, 1]);
  });
});
