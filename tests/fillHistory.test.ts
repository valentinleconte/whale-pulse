import { describe, it, expect } from 'vitest';
import { fetchFills, fillPages, historyCovers, FILLS_PAGE, type Post } from '../src/sources/fillHistory';
import type { Fill } from '../src/engine/fills';

const noWait = async () => {};
const fill = (o: Partial<Fill>): Fill => ({ coin: 'BTC', px: '45000', sz: '1', side: 'B', time: 1000, tid: 1, crossed: true, ...o });
const many = (n: number, from: number, coin = 'BTC') => Array.from({ length: n }, (_, i) => fill({ time: from + i, tid: from + i, coin }));

/** Behaves like Hyperliquid: only the `cap` latest fills exist, and a window returns its OLDEST 2 000. */
function api(history: Fill[], cap = 10_000) {
  const served = [...history].sort((a, b) => a.time - b.time).slice(-cap);
  const calls: { startTime: number }[] = [];
  const post: Post = async (b) => {
    calls.push(b);
    return served.filter((f) => f.time >= b.startTime && f.time <= (b.endTime ?? Infinity)).slice(0, FILLS_PAGE);
  };
  return { post, calls };
}

describe('fetchFills', () => {
  it('gets every fill of a window larger than one page, although pages come oldest first', async () => {
    const { post } = api(many(5000, 1000));
    expect(await fetchFills(post, 'u', 1000, 99_999, noWait)).toHaveLength(5000);
  });
  it('loses nothing and duplicates nothing when a page ends in the middle of one instant', async () => {
    const sameInstant = many(3000, 1000).map((f) => ({ ...f, time: f.time < 2990 ? f.time : f.time < 3010 ? 2990 : f.time }));
    const got = await fetchFills(api(sameInstant).post, 'u', 1000, 99_999, noWait);
    expect(new Set(got.map((f) => f.tid)).size).toBe(3000);
    expect(got).toHaveLength(3000);
  });
  it('stops at the end of the window and keeps BTC only, oldest first', async () => {
    const { post } = api([fill({ time: 5, tid: 5 }), fill({ time: 3, tid: 3 }), fill({ time: 4, tid: 4, coin: 'ETH' }), fill({ time: 99, tid: 99 })]);
    expect((await fetchFills(post, 'u', 1, 50, noWait)).map((f) => f.tid)).toEqual([3, 5]);
  });
});

describe('fillPages', () => {
  it('lets the caller stop early: a whale is kept at its first BTC fill, even past page one', async () => {
    const { post, calls } = api([...many(2500, 1000, 'ETH'), ...many(4000, 5000)]);
    let found = false;
    for await (const page of fillPages(post, 'u', 0, undefined, noWait)) if (page.some((f) => f.coin === 'BTC')) { found = true; break; }
    expect(found).toBe(true);
    expect(calls).toHaveLength(2);
  });
});

describe('historyCovers', () => {
  it('yes when the oldest fill served is older than the day', async () => {
    expect(await historyCovers(api(many(3000, 1000)).post, 'u', 1500, noWait)).toBe(true);
  });
  it('yes for a young account: its whole history is served', async () => {
    expect(await historyCovers(api(many(3000, 5000)).post, 'u', 1000, noWait)).toBe(true);
    expect(await historyCovers(api([]).post, 'u', 1000, noWait)).toBe(true);
  });
  it('no when the fills made since the day pushed it out of the served history', async () => {
    expect(await historyCovers(api(many(30_000, 1000)).post, 'u', 1500, noWait)).toBe(false);
  });
});
