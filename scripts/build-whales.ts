/** Builds public/data/whales.json from Hyperliquid's public leaderboard. Usage: npm run whales */
import { writeFileSync } from 'node:fs';
import { HL_LEADERBOARD_URL, MAX_MONTHLY_TURNOVER, MIN_ACCOUNT_VALUE, WHALE_COUNT } from '../src/config';
import { candidates, checkWhales, selectWhales, type LeaderboardRow } from '../src/engine/selectWhales';
import { postInfo } from '../src/sources/hlInfo';
import type { Fill } from '../src/engine/fills';

const DAY = 86_400_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const { leaderboardRows } = (await (await fetch(HL_LEADERBOARD_URL)).json()) as { leaderboardRows: LeaderboardRow[] };
const pool = candidates(leaderboardRows);
console.log(`${leaderboardRows.length} leaderboard rows → ${pool.length} candidates`);

const counts = new Map<string, number>();
let found = 0;
for (const r of pool) {
  if (found >= WHALE_COUNT) break;
  const addr = r.ethAddress.toLowerCase();
  const fills = await postInfo<Fill[]>({ type: 'userFillsByTime', user: addr, startTime: Date.now() - 30 * DAY, aggregateByTime: true });
  const n = fills.filter((f) => f.coin === 'BTC').length;
  counts.set(addr, n);
  if (n > 0) found++;
  process.stdout.write(`\rchecked ${counts.size}, kept ${found}`);
  await sleep(1500); // userFillsByTime weighs up to ~120 of the 1200/min budget
}

const whales = selectWhales(pool, counts, WHALE_COUNT);
const problems = checkWhales(whales);
if (problems.length) throw new Error(`whales.json left untouched: ${problems.join('; ')}`);
writeFileSync(
  'public/data/whales.json',
  JSON.stringify({
    generatedAt: new Date().toISOString(),
    criteria: { WHALE_COUNT, MIN_ACCOUNT_VALUE, MAX_MONTHLY_TURNOVER, allTimePnl: '> 0', btcFillsLast30d: '>= 1', checked: counts.size },
    whales,
  }, null, 1) + '\n',
);
console.log(`\nwrote ${whales.length} whales`);
