import type { WhaleEvent } from '../types';

/** A fill from the info endpoint's `userFillsByTime` (only the fields we use). */
export interface Fill {
  coin: string;
  px: string;
  sz: string;
  side: 'B' | 'A'; // the user's own side
  time: number;
  tid: number;
  oid?: number;
  liquidation?: { liquidatedUser: string };
}

export const FILLS_PAGE = 2000; // max fills per response
export const FILLS_CAP = 10_000; // only the most recent fills are served

/**
 * Pages are fetched newest-first, starting from *now* (each one ends just before the previous
 * one's oldest fill), because the API only serves an account's FILLS_CAP most recent fills
 * overall — fills made after the replayed day use up that budget too.
 * `complete`: we reached `startTime`, or the account's whole history was served (short last page
 * before hitting the cap). Otherwise the start of the day is out of reach.
 */
export function mergeFills(pages: Fill[][], startTime: number, endTime = Infinity): { fills: Fill[]; complete: boolean } {
  const last = pages.at(-1) ?? [];
  const total = pages.reduce((s, p) => s + p.length, 0);
  const oldest = last.length ? Math.min(...last.map((f) => f.time)) : Infinity;
  const complete = oldest <= startTime || (last.length < FILLS_PAGE && total < FILLS_CAP);
  const byTid = new Map<number, Fill>();
  for (const f of pages.flat()) if (f.coin === 'BTC' && f.time >= startTime && f.time <= endTime) byTid.set(f.tid, f);
  return { fills: [...byTid.values()].sort((a, b) => a.time - b.time), complete };
}

/**
 * Per-whale fills → time-ordered events.
 * - Partial fills of one order at the same instant (same oid + time) become one event:
 *   size summed, VWAP price — one decision by the trader, one note.
 * - A trade between two whales (a shared tid) becomes one event listing both.
 */
export function fillsToEvents(byWhale: Map<string, Fill[]>): WhaleEvent[] {
  const events: WhaleEvent[] = [];
  const byTid = new Map<number, WhaleEvent>();
  for (const [whale, fills] of byWhale) {
    const orders = new Map<string, { e: WhaleEvent; tids: number[] }>();
    for (const f of fills) {
      const px = Number(f.px);
      const sz = Number(f.sz);
      const liq = f.liquidation?.liquidatedUser?.toLowerCase() === whale;
      const k = `${f.oid ?? `t${f.tid}`}|${f.time}`;
      const o = orders.get(k);
      if (o) {
        o.e.sz += sz;
        o.e.notional += px * sz;
        o.e.px = o.e.notional / o.e.sz;
        o.e.isLiquidation ||= liq;
        o.tids.push(f.tid);
      } else {
        orders.set(k, { e: { time: f.time, side: f.side === 'B' ? 'buy' : 'sell', px, sz, notional: px * sz, whales: [whale], isLiquidation: liq }, tids: [f.tid] });
      }
    }
    for (const { e, tids } of orders.values()) {
      const other = tids.map((t) => byTid.get(t)).find(Boolean);
      if (other) {
        if (!other.whales.includes(whale)) other.whales.push(whale);
        other.isLiquidation ||= e.isLiquidation;
        continue;
      }
      events.push(e);
      for (const t of tids) byTid.set(t, e);
    }
  }
  return events.sort((a, b) => a.time - b.time);
}
