import { HL_INFO_URL } from '../config';

/**
 * POST to Hyperliquid's public info endpoint (no key needed).
 * Retries on HTTP 429 (rate limit) with exponential backoff.
 */
export async function postInfo<T>(
  body: object,
  fetchFn: typeof fetch = fetch,
  { retries = 4, baseDelayMs = 2000 }: { retries?: number; baseDelayMs?: number } = {},
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetchFn(HL_INFO_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok) return (await res.json()) as T;
    if (res.status !== 429 || attempt >= retries) {
      throw new Error(`info ${JSON.stringify(body).slice(0, 80)} → HTTP ${res.status}`);
    }
    await new Promise((r) => setTimeout(r, baseDelayMs * 2 ** attempt));
  }
}

export interface ClearinghouseState {
  assetPositions: { position: { coin: string; szi: string; entryPx: string; liquidationPx: string | null } }[];
}
