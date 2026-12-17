/** Builds public/data/replays/<date>.json from the whales' own fills. Usage: npm run replay -- 2026-12-04 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { postInfo } from '../src/sources/hlInfo';
import { FILLS_CAP, FILLS_PAGE, fillsToEvents, mergeFills, type Fill } from '../src/engine/fills';
import type { Whale } from '../src/types';
import type { ReplayFile } from '../src/sources/replay';

const date = process.argv[2];
if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) throw new Error('usage: npm run replay -- YYYY-MM-DD');
const startTime = Date.parse(`${date}T00:00:00Z`);
const endTime = startTime + 86_400_000 - 1;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const { whales } = JSON.parse(readFileSync('public/data/whales.json', 'utf8')) as { whales: Whale[] };

const byWhale = new Map<string, Fill[]>();
const incomplete: string[] = [];
for (const w of whales) {
  const pages: Fill[][] = [];
  let end = endTime;
  while (pages.length * FILLS_PAGE < FILLS_CAP) {
    const page = await postInfo<Fill[]>({ type: 'userFillsByTime', user: w.address, startTime, endTime: end, aggregateByTime: true });
    await sleep(1500);
    pages.push(page);
    if (page.length < FILLS_PAGE) break;
    end = Math.min(...page.map((f) => f.time)) - 1; // next page: strictly older
  }
  const { fills, complete } = mergeFills(pages, startTime);
  if (!complete) incomplete.push(w.address);
  byWhale.set(w.address, fills);
  process.stdout.write(`\r${byWhale.size}/${whales.length} whales`);
}

const events = fillsToEvents(byWhale);
const file: ReplayFile = { meta: { date, startTime, endTime, whales: whales.length, incomplete }, events };
writeFileSync(`public/data/replays/${date}.json`, JSON.stringify(file));

const indexPath = 'public/data/replays/index.json';
const index: { date: string; events: number; incomplete: number }[] = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, 'utf8')) : [];
const next = [...index.filter((d) => d.date !== date), { date, events: events.length, incomplete: incomplete.length }].sort((a, b) => b.date.localeCompare(a.date));
writeFileSync(indexPath, JSON.stringify(next, null, 1) + '\n');
console.log(`\n${date}: ${events.length} events, ${events.filter((e) => e.isLiquidation).length} liquidations, ${incomplete.length} whales incomplete`);
