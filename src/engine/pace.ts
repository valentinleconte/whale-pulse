import { MAX_BPM, MIN_BPM, MIN_LISTEN_WINDOW_MS, PACE_WINDOW_MS } from '../config';
import type { WhaleEvent } from '../types';

/** Sliding-window rate of whale activity. */
export class PaceMeter {
  private events: { time: number; notional: number }[] = [];
  constructor(private windowMs = PACE_WINDOW_MS) {}

  push(e: WhaleEvent): void {
    this.events.push({ time: e.time, notional: e.notional });
  }

  private live(now: number) {
    const from = now - this.windowMs;
    // drop what is out of the window for good (events arrive roughly in time order)
    while (this.events.length && this.events[0].time <= from) this.events.shift();
    return this.events.filter((e) => e.time <= now);
  }

  tradesPerMin(now: number): number {
    return (this.live(now).length * 60_000) / this.windowMs;
  }

  notionalPerMin(now: number): number {
    return (this.live(now).reduce((s, e) => s + e.notional, 0) * 60_000) / this.windowMs;
  }
}

/** Pace window on the source's clock, for a source played at `speed`× (live = 1). */
export function paceWindowMs(speed: number): number {
  return Math.max(PACE_WINDOW_MS, MIN_LISTEN_WINDOW_MS * speed);
}

/** Log curve: 0 trades/min → MIN_BPM, >= 60 trades/min → MAX_BPM. */
export function paceToBpm(tradesPerMin: number): number {
  const x = Math.min(Math.max(tradesPerMin, 0), 60);
  return MIN_BPM + ((MAX_BPM - MIN_BPM) * Math.log1p(x)) / Math.log1p(60);
}
