import { ANON_MIN_NOTIONAL } from '../config';
import type { WhaleEvent, WsTrade } from '../types';

/**
 * Keeps a BTC trade if a tracked whale is on either side, or if it is big enough
 * (>= ANON_MIN_NOTIONAL) to count as an anonymous whale. Returns null otherwise.
 * `whaleSet` must hold lower-case addresses.
 */
export function classifyTrade(t: WsTrade, whaleSet: ReadonlySet<string>): WhaleEvent | null {
  const px = Number(t.px);
  const sz = Number(t.sz);
  const notional = px * sz;
  const involved = [...new Set(t.users.map((u) => u.toLowerCase()))].filter((u) => whaleSet.has(u));
  if (involved.length === 0 && !(notional >= ANON_MIN_NOTIONAL)) return null;
  return {
    time: t.time,
    side: t.side === 'B' ? 'buy' : 'sell',
    px,
    sz,
    notional,
    whales: involved.length ? involved : ['anon'],
    isLiquidation: false,
  };
}
