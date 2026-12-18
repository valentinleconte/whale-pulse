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
  crossed: boolean; // true = the user's order was the aggressive one
  liquidation?: { liquidatedUser: string };
}

/**
 * Per-whale fills → time-ordered events. Partial fills of one order at the same instant (same oid +
 * time) become one event: size summed, VWAP price — one decision by the trader, one event.
 * A trade between two whales is an order for each of them; at most one is aggressive.
 */
export function fillsToEvents(byWhale: Map<string, Fill[]>): WhaleEvent[] {
  const events: WhaleEvent[] = [];
  for (const [whale, fills] of byWhale) {
    const orders = new Map<string, WhaleEvent>();
    for (const f of fills) {
      const px = Number(f.px);
      const sz = Number(f.sz);
      const isLiquidation = f.liquidation?.liquidatedUser?.toLowerCase() === whale;
      const k = `${f.oid ?? `t${f.tid}`}|${f.time}`;
      const e = orders.get(k);
      if (e) {
        e.sz += sz;
        e.notional += px * sz;
        e.px = e.notional / e.sz;
        e.isLiquidation ||= isLiquidation;
        e.taker ||= f.crossed;
      } else {
        orders.set(k, { time: f.time, side: f.side === 'B' ? 'buy' : 'sell', px, sz, notional: px * sz, whales: [whale], isLiquidation, taker: f.crossed });
      }
    }
    events.push(...orders.values());
  }
  return events.sort((a, b) => a.time - b.time);
}
