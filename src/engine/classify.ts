import { ANON_MIN_NOTIONAL, LOUDEST_NOTIONAL, MOVER_MIN_NOTIONAL } from '../config';
import type { WhaleEvent, WsTrade } from '../types';

const isAnon = (e: WhaleEvent) => e.whales[0] === 'anon';

/**
 * Trades of one feed message → orders. One aggressive order that sweeps several resting ones shows up
 * as several trades with the same timestamp: they are added up (size summed, VWAP price).
 * Kept: every order of a tracked whale, aggressive or passive, on the whale's own side; and a
 * stranger's aggressive order when it reaches ANON_MIN_NOTIONAL. `whaleSet` holds lower-case addresses.
 */
export function ordersIn(trades: WsTrade[], whaleSet: ReadonlySet<string>): WhaleEvent[] {
  const orders = new Map<string, WhaleEvent>();
  for (const t of trades) {
    const px = Number(t.px);
    const sz = Number(t.sz);
    const [buyer, seller] = t.users.map((u) => u.toLowerCase());
    const aggressor = t.side === 'B' ? buyer : seller; // the feed's `side` is the aggressor's
    for (const user of new Set([buyer, seller])) {
      const taker = user === aggressor;
      if (!taker && !whaleSet.has(user)) continue;
      const k = `${t.time}|${user}|${taker}`;
      const o = orders.get(k);
      if (o) {
        o.sz += sz;
        o.notional += px * sz;
        o.px = o.notional / o.sz;
        continue;
      }
      const side = taker === (t.side === 'B') ? 'buy' : 'sell';
      orders.set(k, { time: t.time, side, px, sz, notional: px * sz, whales: [whaleSet.has(user) ? user : 'anon'], isLiquidation: false, taker });
    }
  }
  return [...orders.values()].filter((e) => !isAnon(e) || e.notional >= ANON_MIN_NOTIONAL);
}

/**
 * Is this an order that moves the market? Measured (docs/study): only aggressive orders of
 * MOVER_MIN_NOTIONAL or more push the price. Only these become a note and a ring.
 */
export function isMover(e: WhaleEvent): boolean {
  return e.taker && e.notional >= (isAnon(e) ? ANON_MIN_NOTIONAL : MOVER_MIN_NOTIONAL);
}

/** Size of a played order, 0 (just big enough) … 1 (LOUDEST_NOTIONAL and up), log scale. */
export function magnitude(notional: number): number {
  const m = Math.log(Math.max(notional, 1) / MOVER_MIN_NOTIONAL) / Math.log(LOUDEST_NOTIONAL / MOVER_MIN_NOTIONAL);
  return Math.min(1, Math.max(0, m));
}
