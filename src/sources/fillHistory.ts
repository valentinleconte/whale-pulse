import type { Fill } from '../engine/fills';

export const FILLS_PAGE = 2000; // max fills per response
/**
 * Hyperliquid keeps a limited, rolling number of fills per account, counted back from now. Its docs say
 * 10 000; we have been served up to ~67 000, so this is the number from which older fills may be missing.
 */
export const FILLS_CAP = 10_000;

export interface FillsQuery { type: 'userFillsByTime'; user: string; startTime: number; endTime?: number; aggregateByTime?: boolean }
export type Post = (body: FillsQuery) => Promise<Fill[]>;
export type Wait = (pageSize: number) => Promise<void>;

/** A full page costs ~120 of the 1 200-per-minute budget: wait longer after one (ENGINEERING_LOG §4). */
export const politeWait: Wait = (n) => new Promise((r) => setTimeout(r, n >= FILLS_PAGE ? 6000 : 1500));

/**
 * All fills of a window, page by page. A window returns its OLDEST 2 000 fills (ENGINEERING_LOG §11),
 * so each page starts at the instant where the previous one ended: the shared instant comes twice.
 */
export async function* fillPages(post: Post, user: string, startTime: number, endTime?: number, wait: Wait = politeWait, extra: Partial<FillsQuery> = {}): AsyncGenerator<Fill[]> {
  for (let start = startTime; ; ) {
    const page = await post({ type: 'userFillsByTime', user, startTime: start, endTime, ...extra });
    await wait(page.length);
    yield page;
    if (page.length < FILLS_PAGE) return;
    const last = Math.max(...page.map((f) => f.time));
    start = last === start ? last + 1 : last;
  }
}

/** One account's BTC fills in [startTime, endTime], oldest first, each once. */
export async function fetchFills(post: Post, user: string, startTime: number, endTime: number, wait?: Wait): Promise<Fill[]> {
  const byTid = new Map<number, Fill>();
  for await (const page of fillPages(post, user, startTime, endTime, wait)) {
    for (const f of page) if (f.coin === 'BTC') byTid.set(f.tid, f);
  }
  return [...byTid.values()].sort((a, b) => a.time - b.time);
}

/**
 * Does the history still served go back to `startTime`? Yes if its oldest fill is that old, or if there
 * are too few fills for any to have been dropped (an account that simply started later).
 */
export async function historyCovers(post: Post, user: string, startTime: number, wait?: Wait): Promise<boolean> {
  let served = 0;
  for await (const page of fillPages(post, user, 0, undefined, wait)) {
    if (served === 0 && page.some((f) => f.time <= startTime)) return true;
    served += page.length;
    if (served >= FILLS_CAP) return false;
  }
  return true;
}
