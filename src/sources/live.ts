import { BIAS_POLL_MS, HL_WS_URL } from '../config';
import { isMover, ordersIn } from '../engine/classify';
import { computeBias } from '../engine/bias';
import { postInfo, type ClearinghouseState } from './hlInfo';
import type { EventSource, SourceHandlers, Whale, WhaleEvent, WsTrade } from '../types';

export function nextBackoffMs(attempt: number): number {
  return Math.min(1000 * 2 ** attempt, 30_000);
}

interface Deps {
  WebSocketCtor?: typeof WebSocket;
  fetchFn?: typeof fetch;
  now?: () => number;
}

interface Pos { szi: number; entryPx: number; liqPx: number | null }

const POLL_BATCH = 10;
const STALE_MS = 30_000; // BTC trades arrive several times a second; 30 s of silence = dead socket
const SEEN_TRADES = 2000; // far more than the 30 trades Hyperliquid re-sends on each subscription
const LIQ_PROXIMITY = 0.01; // within 1% of the last-known liquidation price

/** Live BTC whale activity from Hyperliquid's public WebSocket + periodic position polls. */
export function createLiveSource(whales: Whale[], deps: Deps = {}): EventSource {
  const WS = deps.WebSocketCtor ?? WebSocket;
  const fetchFn = deps.fetchFn ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const now = deps.now ?? Date.now;
  const whaleSet = new Set(whales.map((w) => w.address.toLowerCase()));

  let h: SourceHandlers;
  let ws: WebSocket | null = null;
  let stopped = false;
  let attempt = 0;
  let lastPx = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  let pollTimer: ReturnType<typeof setInterval> | undefined;
  let watchdog: ReturnType<typeof setInterval> | undefined;
  let lastMessageAt = 0;
  const prev = new Map<string, Pos>();
  const polled = new Set<string>(); // whales whose position was read at least once
  const seen = new Set<number>(); // trade ids already played, oldest first

  /** True the first time a trade id shows up. */
  function isNew(tid: number): boolean {
    if (seen.has(tid)) return false;
    seen.add(tid);
    if (seen.size > SEEN_TRADES) seen.delete(seen.values().next().value!);
    return true;
  }

  function reconnect() {
    if (stopped) return;
    h.onStatus('reconnecting');
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connect, nextBackoffMs(attempt++));
  }

  function connect() {
    lastMessageAt = now();
    ws = new WS(HL_WS_URL);
    ws.onopen = () => {
      attempt = 0;
      ws!.send(JSON.stringify({ method: 'subscribe', subscription: { type: 'trades', coin: 'BTC' } }));
      h.onStatus('live');
    };
    ws.onmessage = (m: MessageEvent) => {
      lastMessageAt = now();
      const msg = JSON.parse(String(m.data));
      if (msg.channel !== 'trades') return;
      const fresh: WsTrade[] = [];
      for (const t of msg.data as WsTrade[]) {
        if (!isNew(t.tid)) continue;
        lastPx = Number(t.px);
        h.onPrice(lastPx);
        h.onTrade?.({ time: t.time, side: t.side === 'B' ? 'buy' : 'sell', notional: lastPx * Number(t.sz) });
        fresh.push(t);
      }
      for (const e of ordersIn(fresh, whaleSet)) {
        if (e.whales[0] !== 'anon') h.onFlow?.(e);
        if (isMover(e)) h.onEvent(e);
      }
    };
    ws.onerror = () => ws?.close();
    ws.onclose = reconnect;
  }

  async function fetchPos(address: string): Promise<Pos | null> {
    const st = await postInfo<ClearinghouseState>({ type: 'clearinghouseState', user: address }, fetchFn);
    const p = st.assetPositions.find((a) => a.position.coin === 'BTC')?.position;
    if (!p || Number(p.szi) === 0) return null;
    return { szi: Number(p.szi), entryPx: Number(p.entryPx), liqPx: p.liquidationPx ? Number(p.liquidationPx) : null };
  }

  async function poll() {
    const addrs = [...whaleSet];
    const current = new Map<string, Pos | null>();
    for (let i = 0; i < addrs.length; i += POLL_BATCH) {
      const batch = addrs.slice(i, i + POLL_BATCH);
      const res = await Promise.allSettled(batch.map(fetchPos));
      res.forEach((r, j) => { if (r.status === 'fulfilled') current.set(batch[j], r.value); });
    }
    if (stopped) return;
    for (const [addr, pos] of current) {
      polled.add(addr);
      const before = prev.get(addr);
      if (before && !pos && before.liqPx && lastPx && Math.abs(lastPx - before.liqPx) / before.liqPx <= LIQ_PROXIMITY) {
        const sz = Math.abs(before.szi);
        const e: WhaleEvent = { time: now(), side: before.szi > 0 ? 'sell' : 'buy', px: lastPx, sz, notional: sz * lastPx, whales: [addr], isLiquidation: true, taker: true };
        if (isMover(e)) h.onEvent(e);
      }
      if (pos) prev.set(addr, pos); else prev.delete(addr);
    }
    h.onPositions?.(new Map([...polled].map((a) => [a, prev.get(a)?.szi ?? 0])));
    h.onBias(computeBias([...prev.values()].map((p) => ({ szi: p.szi, px: lastPx || p.entryPx }))));
  }

  return {
    start(handlers) {
      h = handlers;
      stopped = false;
      h.onStatus('connecting');
      connect();
      // a half-open socket (laptop sleep, Wi-Fi change) may never fire 'close': detect silence instead
      watchdog = setInterval(() => {
        if (!ws || now() - lastMessageAt < STALE_MS) return;
        const dead = ws;
        ws = null;
        dead.onclose = null;
        dead.onmessage = null;
        dead.close();
        reconnect();
      }, 5000);
      poll().catch(() => {});
      pollTimer = setInterval(() => poll().catch(() => {}), BIAS_POLL_MS);
    },
    stop() {
      stopped = true;
      clearTimeout(reconnectTimer);
      clearInterval(pollTimer);
      clearInterval(watchdog);
      ws?.close();
    },
  };
}
