import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PaceMeter, paceToBpm, paceWindowMs } from '../src/engine/pace';
import { prepareReplay } from '../src/engine/replayPlan';
import { MIN_BPM, MAX_BPM, PACE_MIN_USD, PACE_MAX_USD, REPLAY_MAX_GAP_MS } from '../src/config';
import type { WhaleEvent } from '../src/types';

const ev = (time: number, notional = 1000): WhaleEvent =>
  ({ time, side: 'buy', px: 1, sz: notional, notional, whales: ['anon'], isLiquidation: false, taker: true });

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

describe('paceToBpm — dollars per minute traded by the whales', () => {
  it('rests at MIN_BPM up to PACE_MIN_USD and caps at PACE_MAX_USD', () => {
    expect(paceToBpm(0)).toBe(MIN_BPM);
    expect(paceToBpm(PACE_MIN_USD)).toBe(MIN_BPM);
    expect(paceToBpm(PACE_MAX_USD)).toBe(MAX_BPM);
    expect(paceToBpm(1e12)).toBe(MAX_BPM);
  });
  it('is monotonic', () => {
    const v = [1e4, 1e5, 1e6, 1e7].map(paceToBpm);
    for (let i = 1; i < v.length; i++) expect(v[i]).toBeGreaterThan(v[i - 1]);
  });
  it('a hundred tiny orders no longer race the heart', () => {
    const p = new PaceMeter(60_000);
    for (let i = 0; i < 100; i++) p.push(ev(i, 50));
    expect(paceToBpm(p.notionalPerMin(1000))).toBe(MIN_BPM);
  });
});

describe('paceWindowMs', () => {
  it('is one minute in live, and at least 10 s of listening in a fast replay', () => {
    expect(paceWindowMs(1)).toBe(60_000);
    expect(paceWindowMs(10)).toBe(100_000);
    expect(paceWindowMs(60)).toBe(600_000);
  });
  it('keeps the heartbeat steady at 60× on the real day, without flattening it', () => {
    const speed = 60;
    const { events } = prepareReplay(JSON.parse(readFileSync('public/data/replays/2026-12-04.json', 'utf8')), { maxGapMs: REPLAY_MAX_GAP_MS });
    const meter = new PaceMeter(paceWindowMs(speed));
    const bpms: number[] = [];
    let i = 0;
    for (let now = events[0].time; now <= events.at(-1)!.time; now += 1000 * speed) {
      while (i < events.length && events[i].time <= now) meter.push(events[i++]);
      bpms.push(paceToBpm(meter.notionalPerMin(now)));
    }
    const jumps = bpms.filter((b, k) => k > 0 && Math.abs(b - bpms[k - 1]) > 20).length;
    expect(jumps / bpms.length).toBeLessThan(0.05);
    expect(Math.max(...bpms)).toBeGreaterThan(125);
  });
});
