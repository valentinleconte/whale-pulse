/**
 * Which whale orders really move the market? Method and results: docs/study/README.md.
 * Usage: npm run study                 downloads the last 30 days into .study/ (slow, rate-limited), then analyses
 *        npm run study -- --cached     analyses what is already in .study/
 *
 * For each order: how far does the price go in the order's direction within 10 s, beyond what it does at
 * comparable moments (same move over the past minute, within ±3 h)?
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fillsToEvents } from '../src/engine/fills';
import { fetchFills, historyCovers, type Post } from '../src/sources/fillHistory';
import { postInfo } from '../src/sources/hlInfo';
import type { Whale } from '../src/types';

interface Order { whale: string; time: number; buy: boolean; usd: number; taker: boolean }
interface Data { start: number; end: number; whales: number; partial: string[]; orders: Order[] }

const DAY = 86_400_000;
const DATA = '.study/orders.json';
const PRICES = '.study/prices.bin'; // one BTCUSDT close per second, float64
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function downloadOrders(start: number, end: number): Promise<Data> {
  const post: Post = (body) => postInfo(body, fetch, { retries: 6, baseDelayMs: 5000 });
  const { whales } = JSON.parse(readFileSync('public/data/whales.json', 'utf8')) as { whales: Whale[] };
  const orders: Order[] = [];
  const partial: string[] = [];
  for (const [i, w] of whales.entries()) {
    const events = fillsToEvents(new Map([[w.address, await fetchFills(post, w.address, start, end)]]));
    for (const e of events) orders.push({ whale: w.address, time: e.time, buy: e.side === 'buy', usd: e.notional, taker: e.taker });
    if (!(await historyCovers(post, w.address, start))) partial.push(w.address);
    process.stdout.write(`\r${i + 1}/${whales.length} whales, ${orders.length} orders`);
  }
  console.log();
  return { start, end, whales: whales.length, partial, orders };
}

/** Binance spot: Hyperliquid's own 1-minute candles only go back a few days, and 10 s needs finer ones. */
async function downloadPrices(start: number, end: number): Promise<Float64Array> {
  const px = new Float64Array((end - start) / 1000);
  for (let t = start; t < end; t += 1_000_000) {
    const url = `https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1s&startTime=${t}&endTime=${Math.min(end, t + 1_000_000) - 1}&limit=1000`;
    let res = await fetch(url);
    for (let k = 1; !res.ok && k <= 6; k++) {
      await sleep(3000 * k);
      res = await fetch(url);
    }
    if (!res.ok) throw new Error(`Binance → HTTP ${res.status}`);
    for (const row of (await res.json()) as [number, string, string, string, string][]) px[(row[0] - start) / 1000] = Number(row[4]);
    await sleep(120);
  }
  for (let i = 1; i < px.length; i++) px[i] ||= px[i - 1];
  return px;
}

function analyse(data: Data, px: Float64Array) {
  let seed = 5; // fixed, so that a rerun on the same data prints the same numbers
  const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const sec = (o: Order) => Math.floor((o.time - data.start) / 1000);
  const move = (i: number, h: number) => (px[i + h] / px[i - 1] - 1) * 1e4; // basis points
  const past = (i: number) => (px[i - 1] / px[i - 61] - 1) * 1e4;
  const margin = 14_000; // room for the controls on both sides
  const orders = data.orders.filter((o) => sec(o) > margin && sec(o) < px.length - margin).sort((a, b) => a.time - b.time);

  /** Push beyond the matched controls: mean and 95 % interval, resampling whole hours (orders of one burst aren't independent). */
  function push(sample: Order[], horizon = 10): string {
    const hours = new Map<number, [sum: number, n: number]>();
    for (const o of sample) {
      const i = sec(o);
      const p = past(i);
      let sum = 0;
      let n = 0;
      for (let k = 0; k < 400 && n < 20; k++) {
        const c = i + Math.floor((random() * 2 - 1) * 10_800);
        if (Math.abs(c - i) < 120 || Math.abs(past(c) - p) > Math.max(0.5, 0.1 * Math.abs(p))) continue;
        sum += move(c, horizon);
        n++;
      }
      if (n < 3) continue; // no comparable moment nearby
      const h = hours.get(Math.floor(i / 3600)) ?? [0, 0];
      hours.set(Math.floor(i / 3600), [h[0] + (o.buy ? 1 : -1) * (move(i, horizon) - sum / n), h[1] + 1]);
    }
    const blocks = [...hours.values()];
    const mean = (b: [number, number][]) => b.reduce((s, x) => s + x[0], 0) / b.reduce((s, x) => s + x[1], 0);
    const boot = Array.from({ length: 2000 }, () => mean(blocks.map(() => blocks[Math.floor(random() * blocks.length)]))).sort((a, b) => a - b);
    const f = (x: number) => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(2);
    return `${f(mean(blocks))} [${f(boot[50])}; ${f(boot[1949])}]`;
  }

  const total = orders.reduce((s, o) => s + o.usd, 0);
  const pct = (x: number) => `${(100 * x).toFixed(1)} %`;
  const row = (name: string, sample: Order[], horizon?: number) =>
    console.log(`| ${name} | ${sample.length} | ${new Set(sample.map((o) => o.whale)).size} | ${pct(sample.length / orders.length)} | ${pct(sample.reduce((s, o) => s + o.usd, 0) / total)} | ${push(sample, horizon)} |`);
  const header = '| Orders | Count | Whales | Share of orders | Share of money | Push, bps [95 % CI] |\n|---|---|---|---|---|---|';
  const between = (lo: number, hi: number, taker: boolean) => orders.filter((o) => o.taker === taker && o.usd >= lo && o.usd < hi);

  console.log(`${new Date(data.start).toISOString()} → ${new Date(data.end).toISOString()}, ${orders.length} orders, $${(total / 1e9).toFixed(2)}B, ${data.partial.length} of ${data.whales} whales with a partial history`);
  console.log(`\n${header}`);
  row('Aggressive, < $10k', between(0, 1e4, true));
  row('Aggressive, $10k–100k', between(1e4, 1e5, true));
  row('Aggressive, $100k–300k', between(1e5, 3e5, true));
  row('Aggressive, $300k–1M', between(3e5, 1e6, true));
  row('Aggressive, $1M–3M', between(1e6, 3e6, true));
  row('Aggressive, ≥ $3M', between(3e6, Infinity, true));
  row('**Aggressive, < $300k**', between(0, 3e5, true));
  const big = between(3e5, Infinity, true);
  row('**Aggressive, ≥ $300k**', big);
  row('Passive, ≥ $300k', between(3e5, Infinity, false));
  row('All orders < $10k', orders.filter((o) => o.usd < 1e4));

  console.log(`\nAggressive, ≥ $300k, checked differently:\n\n${header}`);
  const middle = big[big.length >> 1].time;
  row('First half', big.filter((o) => o.time < middle));
  row('Second half', big.filter((o) => o.time >= middle));
  const count = new Map<string, number>();
  for (const o of big) count.set(o.whale, (count.get(o.whale) ?? 0) + 1);
  const top2 = new Set([...count].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([w]) => w));
  row('Without the 2 most active whales', big.filter((o) => !top2.has(o.whale)));
  row('Only whales with a full history', big.filter((o) => !data.partial.includes(o.whale)));
  row('After 60 s instead of 10 s', big, 60);
  row('After 5 min instead of 10 s', big, 300);

  // Aggressive slices under $300k of one whale, same side, at most 5 min apart, adding up to $300k.
  const running = new Map<string, { buy: boolean; time: number; usd: number }>();
  const slices = orders.filter((o) => {
    if (!o.taker) return false;
    const r = running.get(o.whale);
    const sum = (r && r.buy === o.buy && o.time - r.time <= 300_000 ? r.usd : 0) + o.usd;
    running.set(o.whale, { buy: o.buy, time: o.time, usd: sum >= 3e5 ? 0 : sum });
    return sum >= 3e5 && o.usd < 3e5;
  });
  row('Smaller slices adding up to $300k', slices);

  const days = new Map<string, number>();
  const dayOf = (t: number) => new Date(t).toISOString().slice(0, 10);
  for (let t = data.start; t < data.end; t += DAY) days.set(dayOf(t), 0);
  for (const o of big) days.set(dayOf(o.time), (days.get(dayOf(o.time)) ?? 0) + 1);
  const perDay = [...days.values()].sort((a, b) => a - b);
  console.log(`\nper day: median ${perDay[perDay.length >> 1]}, min ${perDay[0]}, max ${perDay.at(-1)}, 2026-12-04: ${days.get('2026-12-04') ?? '-'}`);
}

if (!process.argv.includes('--cached')) {
  mkdirSync('.study', { recursive: true });
  const end = Math.floor(Date.now() / 60_000) * 60_000;
  const start = end - 30 * DAY;
  writeFileSync(PRICES, Buffer.from((await downloadPrices(start, end)).buffer));
  writeFileSync(DATA, JSON.stringify(await downloadOrders(start, end)));
}
const raw = readFileSync(PRICES);
analyse(JSON.parse(readFileSync(DATA, 'utf8')) as Data, new Float64Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)));
