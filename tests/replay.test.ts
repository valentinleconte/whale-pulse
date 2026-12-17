import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createReplaySource, type ReplayFile } from '../src/sources/replay';
import { mergeFills, fillsToEvents, type Fill } from '../src/engine/fills';
import type { WhaleEvent, SourceStatus, Bias } from '../src/types';

const W1 = '0x' + 'a'.repeat(40);
const W2 = '0x' + 'b'.repeat(40);
const ev = (time: number, px = 45000): WhaleEvent => ({ time, side: 'buy', px, sz: 1, notional: px, whales: [W1], isLiquidation: false });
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

const fill = (o: Partial<Fill>): Fill => ({ coin: 'BTC', px: '45000', sz: '1', side: 'B', time: 1000, tid: 1, ...o });

describe('mergeFills', () => {
  it('marks incomplete when the last page is full and does not reach startTime', () => {
    const page = Array.from({ length: 2000 }, (_, i) => fill({ time: 5000 + i, tid: i }));
    expect(mergeFills([page], 1000).complete).toBe(false);
  });
  it('is complete when the last page is short', () => {
    expect(mergeFills([[fill({ time: 5000 })]], 1000).complete).toBe(true);
  });
  it('keeps only BTC, sorted ascending, dedup by tid', () => {
    const r = mergeFills([[fill({ time: 3000, tid: 2 }), fill({ coin: 'ETH', tid: 3 })], [fill({ time: 2000, tid: 1 }), fill({ time: 3000, tid: 2 })]], 0);
    expect(r.fills.map((f) => f.tid)).toEqual([1, 2]);
  });
});

describe('fillsToEvents', () => {
  it('uses the whale side and merges a trade between two whales into one event', () => {
    const evs = fillsToEvents(new Map([[W1, [fill({ tid: 9, side: 'B' })]], [W2, [fill({ tid: 9, side: 'A' })]]]));
    expect(evs).toHaveLength(1);
    expect(new Set(evs[0].whales)).toEqual(new Set([W1, W2]));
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
