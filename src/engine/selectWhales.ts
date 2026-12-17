import { MAX_MONTHLY_TURNOVER, MIN_ACCOUNT_VALUE, WHALE_COUNT } from '../config';
import type { Whale } from '../types';

/** One row of https://stats-data.hyperliquid.xyz/Mainnet/leaderboard (unofficial endpoint). */
export interface LeaderboardRow {
  ethAddress: string;
  accountValue: string;
  displayName: string | null;
  windowPerformances: [string, { pnl: string; roi: string; vlm: string }][];
}

const perf = (r: LeaderboardRow, w: string) => r.windowPerformances.find(([k]) => k === w)?.[1];

/**
 * Active, directional, profitable traders, biggest first:
 * account >= MIN_ACCOUNT_VALUE, traded this month, monthly turnover <= MAX_MONTHLY_TURNOVER
 * (excludes market makers), all-time PnL > 0.
 */
export function candidates(rows: LeaderboardRow[]): LeaderboardRow[] {
  return rows
    .filter((r) => {
      const av = Number(r.accountValue);
      const monthVlm = Number(perf(r, 'month')?.vlm ?? 0);
      const allPnl = Number(perf(r, 'allTime')?.pnl ?? 0);
      return av >= MIN_ACCOUNT_VALUE && monthVlm > 0 && monthVlm / av <= MAX_MONTHLY_TURNOVER && allPnl > 0;
    })
    .sort((a, b) => Number(b.accountValue) - Number(a.accountValue));
}

export const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** Keeps candidates with at least one BTC fill in the last 30 days (counts keyed by lower-case address). */
export function selectWhales(rows: LeaderboardRow[], btcFillCounts: Map<string, number>, n = WHALE_COUNT): Whale[] {
  return candidates(rows)
    .map((r) => ({ ...r, ethAddress: r.ethAddress.toLowerCase() }))
    .filter((r) => (btcFillCounts.get(r.ethAddress) ?? 0) > 0)
    .slice(0, n)
    .map((r, i) => ({
      address: r.ethAddress,
      label: r.displayName ?? shortAddress(r.ethAddress),
      accountValue: Number(r.accountValue),
      rank: i + 1,
    }));
}
