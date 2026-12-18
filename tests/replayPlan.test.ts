import { describe, it, expect } from 'vitest';
import { compressSilences, busiestStart, prepareReplay } from '../src/engine/replayPlan';
import type { WhaleEvent } from '../src/types';
import type { ReplayFile } from '../src/sources/replay';

const MIN = 60_000;
const ev = (time: number): WhaleEvent => ({ time, side: 'buy', px: 1, sz: 1, notional: 1e6, whales: ['anon'], isLiquidation: false, taker: true });

describe('compressSilences', () => {
  it('shrinks every gap longer than maxGap to maxGap and keeps the real time', () => {
    const out = compressSilences([ev(0), ev(1 * MIN), ev(100 * MIN), ev(101 * MIN)], 2 * MIN);
    expect(out.map((e) => e.time)).toEqual([0, 1 * MIN, 3 * MIN, 4 * MIN]);
    expect(out.map((e) => e.realTime)).toEqual([0, 1 * MIN, 100 * MIN, 101 * MIN]);
  });
  it('small orders do not keep a silence open: they are squeezed between two big ones, in order', () => {
    const small = (t: number) => ({ ...ev(t), notional: 50 });
    const out = compressSilences([ev(0), small(20 * MIN), small(30 * MIN), ev(40 * MIN), ev(41 * MIN)], 2 * MIN);
    expect(out.map((e) => e.time)).toEqual([0, 1 * MIN, 1.5 * MIN, 2 * MIN, 3 * MIN]);
    expect(out[1].realTime).toBe(20 * MIN);
  });
  it('leaves short gaps untouched and does not mutate its input', () => {
    const input = [ev(0), ev(30_000)];
    expect(compressSilences(input, 2 * MIN).map((e) => e.time)).toEqual([0, 30_000]);
    expect(input[1].realTime).toBeUndefined();
  });
});

describe('busiestStart', () => {
  it('starts 2 minutes before the densest 10-minute window', () => {
    const events = [ev(0), ev(5 * MIN), ...Array.from({ length: 30 }, (_, i) => ev(60 * MIN + i * 1000)), ev(200 * MIN)];
    expect(busiestStart(events)).toBe(58 * MIN);
  });
  it('never starts before the first event, and handles an empty day', () => {
    expect(busiestStart([ev(MIN)])).toBe(MIN);
    expect(busiestStart([])).toBe(0);
  });
});

describe('prepareReplay', () => {
  const file: ReplayFile = { meta: { date: 'd', startTime: 0, endTime: 300 * MIN, whales: 1, incomplete: [] }, events: [ev(0), ev(100 * MIN), ev(101 * MIN)] };
  it('drops events before `from` and compresses what is left', () => {
    const p = prepareReplay(file, { from: 50 * MIN, maxGapMs: 2 * MIN });
    expect(p.events.map((e) => e.realTime)).toEqual([100 * MIN, 101 * MIN]);
    expect(p.events[1].time - p.events[0].time).toBe(MIN);
  });
  it('keeps the whole day without `from`', () => {
    expect(prepareReplay(file, { maxGapMs: 2 * MIN }).events).toHaveLength(3);
  });
});
