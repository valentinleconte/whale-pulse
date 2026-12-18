import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createReplaySource, type ReplayFile } from '../src/sources/replay';
import { fillsToEvents, type Fill } from '../src/engine/fills';
import type { WhaleEvent, SourceStatus, Bias } from '../src/types';

const W1 = '0x' + 'a'.repeat(40);
const W2 = '0x' + 'b'.repeat(40);
const ev = (time: number, px = 45000): WhaleEvent => ({ time, side: 'buy', px, sz: 10, notional: 10 * px, whales: [W1], isLiquidation: false, taker: true });
const file: ReplayFile = { meta: { date: '2026-12-04', startTime: 0, endTime: 120_000, whales: 1, incomplete: [] }, events: [ev(0), ev(60_000, 45100), ev(120_000)] };

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('replay source', () => {
  it("emits an event recorded 60 s after start after 1 s of wall time at speed 60, with status 'replay' and prices", async () => {
    const got: WhaleEvent[] = []; const st: SourceStatus[] = []; const px: number[] = []; const b: Bias[] = [];
    const src = createReplaySource(file, 60, { now: () => Date.now() });
    src.start({ onEvent: (e) => got.push(e), onStatus: (s) => st.push(s), onPrice: (p) => px.push(p), onBias: (x) => b.push(x) });
    await vi.advanceTimersByTimeAsync(500);
    expect(got).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(600);
    expect(got).toHaveLength(2);
    expect(st[0]).toBe('replay');
    expect(px).toContain(45100);
    expect(b.length).toBeGreaterThan(0);
    src.stop();
  });
});

const fill = (o: Partial<Fill>): Fill => ({ coin: 'BTC', px: '45000', sz: '1', side: 'B', time: 1000, tid: 1, crossed: true, ...o });

describe('fillsToEvents', () => {
  it('a trade between two whales is one order for each, on its own side; only one is aggressive', () => {
    const evs = fillsToEvents(new Map([[W1, [fill({ tid: 9, side: 'B' })]], [W2, [fill({ tid: 9, side: 'A', crossed: false })]]]));
    expect(evs.map((e) => [e.whales[0], e.side, e.taker])).toEqual([[W1, 'buy', true], [W2, 'sell', false]]);
  });
  it('keeps the whole of an order that was only partly filled by another whale', () => {
    const evs = fillsToEvents(new Map([
      [W1, [fill({ tid: 9, oid: 1, sz: '1', crossed: false })]],
      [W2, [fill({ tid: 9, oid: 2, side: 'A', sz: '1' }), fill({ tid: 10, oid: 2, side: 'A', sz: '50' })]],
    ]));
    expect(evs.find((e) => e.whales[0] === W2)!.sz).toBe(51);
  });
  it('flags a liquidation only when the whale itself is the liquidated user', () => {
    const evs = fillsToEvents(new Map([
      [W1, [fill({ tid: 1, liquidation: { liquidatedUser: W1 } })]],
      [W2, [fill({ tid: 2, liquidation: { liquidatedUser: '0xsomeoneelse' } })]],
    ]));
    expect(evs.find((e) => e.whales[0] === W1)!.isLiquidation).toBe(true);
    expect(evs.find((e) => e.whales[0] === W2)!.isLiquidation).toBe(false);
  });
});

describe('replayStart', () => {
  it('starts one minute before the first event, never before the day', async () => {
    const { replayStart } = await import('../src/sources/replay');
    expect(replayStart({ ...file, events: [ev(5 * 60_000)] })).toBe(4 * 60_000);
    expect(replayStart({ ...file, events: [ev(10_000)] })).toBe(0);
    expect(replayStart({ ...file, events: [] })).toBe(0);
  });
});

describe('replay end (review fix)', () => {
  it("reports 'ended' after the last event", async () => {
    const st: SourceStatus[] = [];
    const src = createReplaySource(file, 60, { now: () => Date.now() });
    src.start({ onEvent() {}, onStatus: (s) => st.push(s), onPrice() {}, onBias() {} });
    await vi.advanceTimersByTimeAsync(3000);
    expect(st.at(-1)).toBe('ended');
  });
});

describe('fillsToEvents — one order, one event', () => {
  it('merges partial fills of the same order at the same time into one event (size summed, VWAP price)', () => {
    const evs = fillsToEvents(new Map([[W1, [
      fill({ tid: 1, oid: 7, time: 100, px: '100', sz: '1' }),
      fill({ tid: 2, oid: 7, time: 100, px: '102', sz: '1' }),
      fill({ tid: 3, oid: 8, time: 100, px: '100', sz: '1' }),
    ]]]));
    expect(evs).toHaveLength(2);
    expect(evs[0].sz).toBe(2);
    expect(evs[0].px).toBe(101);
    expect(evs[0].notional).toBe(202);
  });
});

describe('replay pause / resume', () => {
  it('emits nothing while paused and continues where it stopped', async () => {
    const got: WhaleEvent[] = [];
    const src = createReplaySource(file, 60, { now: () => Date.now() });
    src.start({ onEvent: (e) => got.push(e), onStatus() {}, onPrice() {}, onBias() {} });
    await vi.advanceTimersByTimeAsync(100);
    expect(got).toHaveLength(1);
    src.pause!();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(got).toHaveLength(1);
    src.resume!();
    await vi.advanceTimersByTimeAsync(500);
    expect(got).toHaveLength(1); // 0.6 s of play so far → next event (60 s sim) not yet
    await vi.advanceTimersByTimeAsync(500);
    expect(got).toHaveLength(2);
  });
});

describe('replay — what is played and what is only counted', () => {
  it('plays the orders that move the market, and counts every whale order in the flow and the positions', async () => {
    const small = { ...ev(0), sz: 1, notional: 45_000 };
    const passive = { ...ev(0), side: 'sell' as const, taker: false };
    const played: WhaleEvent[] = []; const flow: WhaleEvent[] = []; let net = 0;
    const src = createReplaySource({ ...file, events: [small, passive, ev(0)] }, 60, { now: () => Date.now() });
    src.start({ onEvent: (e) => played.push(e), onFlow: (e) => flow.push(e), onPositions: (p) => (net = p.get(W1)!), onStatus() {}, onPrice() {}, onBias() {} });
    await vi.advanceTimersByTimeAsync(100);
    expect(played).toEqual([ev(0)]);
    expect(flow).toHaveLength(3);
    expect(net).toBe(1);
    src.stop();
  });
});
