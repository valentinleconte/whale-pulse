import { ANON_MIN_NOTIONAL } from '../config';
import type { WhaleEvent, WsTrade } from '../types';

/**
 * Side: the whale's own side when one whale is involved, else the aggressor's.
 * Keeps a BTC trade if a tracked whale is on either side, or if it is big enough
 * (>= ANON_MIN_NOTIONAL) to count as an anonymous whale. Returns null otherwise.
 * `whaleSet` must hold lower-case addresses.
 */
export function classifyTrade(t: WsTrade, whaleSet: ReadonlySet<string>): WhaleEvent | null {
  const px = Number(t.px);
  const sz = Number(t.sz);
  const notional = px * sz;
  const [buyer, seller] = t.users.map((u) => u.toLowerCase());
  const involved = [...new Set([buyer, seller])].filter((u) => whaleSet.has(u));
  if (involved.length === 0 && !(notional >= ANON_MIN_NOTIONAL)) return null;
  // The feed's `side` is the aggressor's. When exactly one side is a whale, use the whale's own side.
  let side: WhaleEvent['side'] = t.side === 'B' ? 'buy' : 'sell';
  if (involved.length === 1) side = involved[0] === buyer ? 'buy' : 'sell';
  return {
    time: t.time,
    side,
    px,
    sz,
    notional,
    whales: involved.length ? involved : ['anon'],
    isLiquidation: false,
  };
}

/**
 * One aggressive order that sweeps several resting orders shows up as several trades with the same
 * timestamp. Merge those (same time, side and whales) into one event: size and notional summed,
 * price = VWAP. Liquidation if any part was.
 */
export function mergeBatch(events: WhaleEvent[]): WhaleEvent[] {
  const out = new Map<string, WhaleEvent>();
  for (const e of events) {
    const k = `${e.time}|${e.side}|${[...e.whales].sort().join(',')}`;
    const m = out.get(k);
    if (!m) { out.set(k, { ...e, whales: [...e.whales] }); continue; }
    m.sz += e.sz;
    m.notional += e.notional;
    m.px = m.notional / m.sz;
    m.isLiquidation ||= e.isLiquidation;
  }
  return [...out.values()];
}
