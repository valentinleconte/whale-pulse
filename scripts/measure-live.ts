/** Listens to the live feed for N minutes and reports what whale-pulse would have played. Usage: npx tsx scripts/measure-live.ts 3 */
import { readFileSync } from 'node:fs';
import { HL_WS_URL } from '../src/config';
import { isMover, ordersIn } from '../src/engine/classify';
import type { WhaleEvent, WsTrade } from '../src/types';

const minutes = Number(process.argv[2] ?? 3);
const { whales } = JSON.parse(readFileSync('public/data/whales.json', 'utf8'));
const set = new Set<string>(whales.map((w: { address: string }) => w.address));
let all = 0;
const kept: WhaleEvent[] = [];
const ws = new WebSocket(HL_WS_URL);
ws.onopen = () => ws.send(JSON.stringify({ method: 'subscribe', subscription: { type: 'trades', coin: 'BTC' } }));
ws.onmessage = (m) => {
  const msg = JSON.parse(String(m.data));
  if (msg.channel !== 'trades') return;
  const trades = msg.data as WsTrade[];
  all += trades.length;
  kept.push(...ordersIn(trades, set));
};
setTimeout(() => {
  const named = kept.filter((e) => e.whales[0] !== 'anon');
  const movers = kept.filter(isMover);
  console.log(JSON.stringify({
    minutes, btcTrades: all, whaleOrders: named.length, whaleUsdPerMin: Math.round(named.reduce((s, e) => s + e.notional, 0) / minutes),
    played: movers.length, playedAnon: movers.filter((e) => e.whales[0] === 'anon').length, distinctWhales: new Set(named.flatMap((e) => e.whales)).size,
  }));
  process.exit(0);
}, minutes * 60_000);
