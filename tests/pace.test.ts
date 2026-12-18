import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PaceMeter, paceToBpm, paceWindowMs } from '../src/engine/pace';
import { prepareReplay } from '../src/engine/replayPlan';
import { MIN_BPM, MAX_BPM, REPLAY_MAX_GAP_MS } from '../src/config';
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
      bpms.push(paceToBpm(meter.tradesPerMin(now)));
    }
    const jumps = bpms.filter((b, k) => k > 0 && Math.abs(b - bpms[k - 1]) > 20).length;
    expect(jumps / bpms.length).toBeLessThan(0.03); // was 54 % of seconds with a 60 s window
    expect(Math.max(...bpms)).toBeGreaterThan(130);
  });
});
