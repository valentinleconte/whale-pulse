/**
 * The "market rain": every BTC trade on the venue (~300/min on a calm morning) becomes a tiny
 * filtered-noise tick, far below the whales' notes. It keeps the piece alive when the whales are
 * quiet, and makes them stand out by contrast when they move.
 */

/** Quiet by design: $10 → 0.03, $10M+ → 0.35 (log scale). */
export function tickVelocity(notional: number): number {
  const m = Math.min(1, Math.max(0, (Math.log10(Math.max(notional, 1)) - 1) / 6));
  return 0.03 + 0.32 * m;
}

/** Sliding one-second window: lets at most `maxPerSec` ticks through, drops the rest. */
export class TickThrottle {
  private times: number[] = [];
  constructor(private maxPerSec: number) {}

  allow(nowMs: number): boolean {
    while (this.times.length && nowMs - this.times[0] >= 1000) this.times.shift();
    if (this.times.length >= this.maxPerSec) return false;
    this.times.push(nowMs);
    return true;
  }
}
