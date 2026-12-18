/** Builds public/data/replays/<date>.json from the whales' own fills.
 *  Usage: npm run replay -- 2026-12-04 [whale-list.json]   (default list: today's public/data/whales.json) */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { postInfo } from '../src/sources/hlInfo';
import { fetchFills, historyCovers, type Post } from '../src/sources/fillHistory';
import { isMover } from '../src/engine/classify';
import { fillsToEvents, type Fill } from '../src/engine/fills';
import type { Whale } from '../src/types';
import type { ReplayFile } from '../src/sources/replay';
import type { ReplayIndexEntry } from '../src/ui/overlay';

const date = process.argv[2];
if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) throw new Error('usage: npm run replay -- YYYY-MM-DD [whale-list.json]');
const startTime = Date.parse(`${date}T00:00:00Z`);
const endTime = startTime + 86_400_000 - 1;
const post: Post = (body) => postInfo(body, fetch, { retries: 6, baseDelayMs: 5000 });
const { whales } = JSON.parse(readFileSync(process.argv[3] ?? 'public/data/whales.json', 'utf8')) as { whales: Whale[] };

const byWhale = new Map<string, Fill[]>();
const incomplete: string[] = [];
for (const w of whales) {
  byWhale.set(w.address, await fetchFills(post, w.address, startTime, endTime));
  if (!(await historyCovers(post, w.address, startTime))) incomplete.push(w.address);
  process.stdout.write(`\r${byWhale.size}/${whales.length} whales`);
}

const events = fillsToEvents(byWhale);
const file: ReplayFile = { meta: { date, startTime, endTime, whales: whales.length, incomplete }, events, roster: whales };
writeFileSync(`public/data/replays/${date}.json`, JSON.stringify(file));

const movers = events.filter(isMover).length;
const indexPath = 'public/data/replays/index.json';
const index: ReplayIndexEntry[] = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, 'utf8')) : [];
const next = [...index.filter((d) => d.date !== date), { date, orders: events.length, movers, incomplete: incomplete.length }].sort((a, b) => b.date.localeCompare(a.date));
writeFileSync(indexPath, JSON.stringify(next, null, 1) + '\n');
console.log(`\n${date}: ${events.length} orders, ${movers} that move the market, ${events.filter((e) => e.isLiquidation).length} liquidations, ${incomplete.length} whales incomplete`);
