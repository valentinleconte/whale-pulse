import type { WhaleEvent } from '../types';

/** A fill from the info endpoint's `userFillsByTime` (only the fields we use). */
export interface Fill {
  coin: string;
  px: string;
  sz: string;
  side: 'B' | 'A'; // the user's own side
  time: number;
  tid: number;
  liquidation?: { liquidatedUser: string };
}

export const FILLS_PAGE = 2000; // max fills per response
export const FILLS_CAP = 10_000; // only the most recent fills are served

/**
 * Pages are fetched newest-first (each one ends just before the previous one's oldest fill).
 * `complete` is false when the last page was full and still didn't reach `startTime`,
 * i.e. the API's history limit cut the day short.
 */
export function mergeFills(pages: Fill[][], startTime: number): { fills: Fill[]; complete: boolean } {
  const last = pages.at(-1) ?? [];
  const oldest = Math.min(...last.map((f) => f.time));
  const complete = last.length < FILLS_PAGE || oldest <= startTime;
  const byTid = new Map<number, Fill>();
  for (const f of pages.flat()) if (f.coin === 'BTC' && f.time >= startTime) byTid.set(f.tid, f);
  return { fills: [...byTid.values()].sort((a, b) => a.time - b.time), complete };
}

/** Per-whale fills → time-ordered events; a trade between two whales becomes one event. */
export function fillsToEvents(byWhale: Map<string, Fill[]>): WhaleEvent[] {
  const byTid = new Map<number, WhaleEvent>();
  for (const [whale, fills] of byWhale) {
    for (const f of fills) {
      const existing = byTid.get(f.tid);
      const liq = f.liquidation?.liquidatedUser?.toLowerCase() === whale;
      if (existing) {
        existing.whales.push(whale);
        existing.isLiquidation ||= liq;
        continue;
      }
      const px = Number(f.px);
      const sz = Number(f.sz);
      byTid.set(f.tid, { time: f.time, side: f.side === 'B' ? 'buy' : 'sell', px, sz, notional: px * sz, whales: [whale], isLiquidation: liq });
    }
  }
  return [...byTid.values()].sort((a, b) => a.time - b.time);
}
