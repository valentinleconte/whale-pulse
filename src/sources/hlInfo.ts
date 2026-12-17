import { HL_INFO_URL } from '../config';

/** POST to Hyperliquid's public info endpoint (no key needed). */
export async function postInfo<T>(body: object, fetchFn: typeof fetch = fetch): Promise<T> {
  const res = await fetchFn(HL_INFO_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`info ${JSON.stringify(body).slice(0, 80)} → HTTP ${res.status}`);
  return (await res.json()) as T;
}

export interface ClearinghouseState {
  assetPositions: { position: { coin: string; szi: string; entryPx: string; liquidationPx: string | null } }[];
}
