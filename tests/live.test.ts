import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createLiveSource, nextBackoffMs } from '../src/sources/live';
import { BIAS_POLL_MS } from '../src/config';
import type { Whale, WhaleEvent, Bias, SourceStatus } from '../src/types';

const W1 = '0x' + 'a'.repeat(40);
const X = '0x' + '1'.repeat(40);
const whales: Whale[] = [{ address: W1, label: 'w1', accountValue: 1e7, rank: 1 }];

class FakeWS {
  static last: FakeWS;
  static count = 0;
  sent: string[] = [];
  onopen?: () => void;
  onmessage?: (m: { data: string }) => void;
  onclose?: () => void;
  onerror?: () => void;
  constructor(public url: string) { FakeWS.last = this; FakeWS.count++; }
  send(s: string) { this.sent.push(s); }
  close() { this.onclose?.(); }
}

function rec() {
  const r = { events: [] as WhaleEvent[], prices: [] as number[], bias: [] as Bias[], status: [] as SourceStatus[] };
  return { r, h: { onEvent: (e: WhaleEvent) => r.events.push(e), onPrice: (p: number) => r.prices.push(p), onBias: (b: Bias) => r.bias.push(b), onStatus: (s: SourceStatus) => r.status.push(s) } };
}

const chState = (szi: string, liq = '40000') => ({ assetPositions: szi === '0' ? [] : [{ position: { coin: 'BTC', szi, entryPx: '45000', liquidationPx: liq } }] });

let positions: Record<string, unknown>;
const fetchFn = vi.fn(async (_u: string, init: { body: string }) => {
  const b = JSON.parse(init.body);
  return { ok: true, json: async () => positions[b.user] } as Response;
}) as unknown as typeof fetch;

beforeEach(() => { vi.useFakeTimers(); FakeWS.count = 0; positions = { [W1]: chState('0') }; });
afterEach(() => vi.useRealTimers());

const start = () => {
  const { r, h } = rec();
  const src = createLiveSource(whales, { WebSocketCtor: FakeWS as unknown as typeof WebSocket, fetchFn, now: () => Date.now() });
  src.start(h);
  return { r, src };
};
const trades = (data: object[]) => FakeWS.last.onmessage!({ data: JSON.stringify({ channel: 'trades', data }) });
let nextTid = 1000; // every real trade has its own tid
const tr = (o: object) => ({ coin: 'BTC', side: 'B', px: '45000', sz: '10', time: 1, hash: 'h', tid: nextTid++, users: [X, X], ...o });

describe('live source', () => {
  it('subscribes to BTC trades on open', () => {
    const { r } = start();
    expect(r.status[0]).toBe('connecting');
    FakeWS.last.onopen!();
    expect(JSON.parse(FakeWS.last.sent[0])).toEqual({ method: 'subscribe', subscription: { type: 'trades', coin: 'BTC' } });
    expect(r.status.at(-1)).toBe('live');
  });

  it('emits onEvent for a whale trade and onPrice for every trade', () => {
    const { r } = start();
    FakeWS.last.onopen!();
    trades([tr({ users: [W1, X] }), tr({ px: '45010' })]);
    expect(r.events).toHaveLength(1);
    expect(r.events[0].whales).toEqual([W1]);
    expect(r.prices).toEqual([45000, 45010]);
  });

  it("on close, reports 'reconnecting' and reconnects after nextBackoffMs(0)", async () => {
    const { r } = start();
    FakeWS.last.onopen!();
    FakeWS.last.close();
    expect(r.status.at(-1)).toBe('reconnecting');
    expect(FakeWS.count).toBe(1);
    await vi.advanceTimersByTimeAsync(nextBackoffMs(0));
    expect(FakeWS.count).toBe(2);
  });

  it('does not reconnect after stop()', async () => {
    const { src } = start();
    src.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeWS.count).toBe(1);
  });

  it('nextBackoffMs grows and caps at 30s', () => {
    expect(nextBackoffMs(0)).toBe(1000);
    expect(nextBackoffMs(2)).toBe(4000);
    expect(nextBackoffMs(10)).toBe(30_000);
  });

  it('polls clearinghouseState every BIAS_POLL_MS and emits onBias', async () => {
    positions[W1] = chState('2');
    const { r } = start();
    await vi.advanceTimersByTimeAsync(0);
    expect(r.bias).toHaveLength(1);
    expect(r.bias[0].ratio).toBe(1);
    await vi.advanceTimersByTimeAsync(BIAS_POLL_MS);
    expect(r.bias).toHaveLength(2);
  });

  it('flags a liquidation when a position vanishes near its liquidation price', async () => {
    positions[W1] = chState('20', '44800');
    const { r } = start();
    FakeWS.last.onopen!();
    await vi.advanceTimersByTimeAsync(0);
    trades([tr({ px: '44850' })]);
    positions[W1] = chState('0');
    await vi.advanceTimersByTimeAsync(BIAS_POLL_MS);
    const liq = r.events.filter((e) => e.isLiquidation);
    expect(liq).toHaveLength(1);
    expect(liq[0]).toMatchObject({ side: 'sell', whales: [W1], sz: 20 });
  });

  it('does not flag a normal close far from the liquidation price', async () => {
    positions[W1] = chState('2', '30000');
    const { r } = start();
    FakeWS.last.onopen!();
    await vi.advanceTimersByTimeAsync(0);
    trades([tr({ px: '45000' })]);
    positions[W1] = chState('0');
    await vi.advanceTimersByTimeAsync(BIAS_POLL_MS);
    expect(r.events.filter((e) => e.isLiquidation)).toHaveLength(0);
  });
});

describe('live source watchdog (review fix)', () => {
  it('reconnects when the socket goes silent without closing', async () => {
    const { r } = start();
    FakeWS.last.onopen!();
    FakeWS.last.close = () => {}; // a half-open socket: close() never fires onclose
    await vi.advanceTimersByTimeAsync(35_000);
    expect(r.status).toContain('reconnecting');
    await vi.advanceTimersByTimeAsync(2000);
    expect(FakeWS.count).toBe(2);
  });
  it('stays live while trades keep flowing', async () => {
    const { r } = start();
    FakeWS.last.onopen!();
    for (let i = 0; i < 10; i++) { trades([tr({})]); await vi.advanceTimersByTimeAsync(5000); }
    expect(r.status).not.toContain('reconnecting');
  });
});

describe('live batching', () => {
  it('a whale sweeping three makers in one message is one event', () => {
    const { r } = start();
    FakeWS.last.onopen!();
    trades([tr({ users: [W1, X], tid: 1 }), tr({ users: [W1, '0x' + '3'.repeat(40)], tid: 2 }), tr({ users: [W1, '0x' + '4'.repeat(40)], tid: 3 })]);
    expect(r.events).toHaveLength(1);
    expect(r.events[0].sz).toBe(30);
  });
});

describe('market texture feed', () => {
  it('reports every BTC trade to onTrade, whale or not', () => {
    const { h } = rec();
    const market: { side: string; notional: number }[] = [];
    const src = createLiveSource(whales, { WebSocketCtor: FakeWS as unknown as typeof WebSocket, fetchFn, now: () => Date.now() });
    src.start({ ...h, onTrade: (t) => market.push(t) });
    FakeWS.last.onopen!();
    trades([tr({ side: 'B', px: '100', sz: '2' }), tr({ side: 'A', users: [W1, X] })]);
    expect(market).toHaveLength(2);
    expect(market[0]).toMatchObject({ side: 'buy', notional: 200 });
    expect(market[1].side).toBe('sell');
  });
});

describe('reconnection snapshot', () => {
  it('plays only the trades missed while disconnected, not those already heard', async () => {
    const { h, r } = rec();
    const market: number[] = [];
    const src = createLiveSource(whales, { WebSocketCtor: FakeWS as unknown as typeof WebSocket, fetchFn, now: () => Date.now() });
    src.start({ ...h, onTrade: () => market.push(r.prices.at(-1)!) });
    FakeWS.last.onopen!();
    const heard = [tr({ users: [W1, X], px: '100', sz: '5000' }), tr({ px: '101' })];
    trades(heard);
    FakeWS.last.close();
    await vi.advanceTimersByTimeAsync(nextBackoffMs(0));
    FakeWS.last.onopen!();
    trades([...heard, tr({ users: [W1, X], px: '102', sz: '5000' })]); // Hyperliquid re-sends the last trades on subscribe
    expect(r.events.map((e) => e.px)).toEqual([100, 102]);
    expect(r.prices).toEqual([100, 101, 102]);
    expect(market).toEqual([100, 101, 102]);
  });
});

describe('positions', () => {
  const watch = () => {
    const { h } = rec();
    const seen: Map<string, number>[] = [];
    createLiveSource(whales, { WebSocketCtor: FakeWS as unknown as typeof WebSocket, fetchFn, now: () => Date.now() }).start({ ...h, onPositions: (p) => seen.push(p) });
    return seen;
  };
  it('leaves out a whale whose position could not be read, instead of calling it flat', async () => {
    positions = {}; // the API answers without a usable state
    const seen = watch();
    await vi.advanceTimersByTimeAsync(0);
    expect(seen.at(-1)!.has(W1)).toBe(false);
  });
  it('reports 0 for a whale that really has no BTC position', async () => {
    const seen = watch();
    await vi.advanceTimersByTimeAsync(0);
    expect(seen.at(-1)!.get(W1)).toBe(0);
  });
  it('keeps the last known position when a later poll fails', async () => {
    positions[W1] = chState('2');
    const seen = watch();
    await vi.advanceTimersByTimeAsync(0);
    positions = {};
    await vi.advanceTimersByTimeAsync(BIAS_POLL_MS);
    expect(seen).toHaveLength(2);
    expect(seen.at(-1)!.get(W1)).toBe(2);
  });
});

describe('live — what is played and what is only counted', () => {
  it('plays the orders that move the market, and counts every whale order in the flow', () => {
    const { h, r } = rec();
    const flow: WhaleEvent[] = [];
    createLiveSource(whales, { WebSocketCtor: FakeWS as unknown as typeof WebSocket, fetchFn, now: () => Date.now() }).start({ ...h, onFlow: (e) => flow.push(e) });
    FakeWS.last.onopen!();
    trades([
      tr({ users: [W1, X], sz: '1', time: 1 }), // too small
      tr({ users: [X, W1], time: 2 }), // passive
      tr({ users: [W1, X], time: 3 }), // aggressive, $450k
      tr({ users: [X, X], sz: '30', time: 4 }), // a stranger, $1.35M
    ]);
    expect(r.events.map((e) => [e.time, e.whales[0]])).toEqual([[3, W1], [4, 'anon']]);
    expect(flow.map((e) => e.time)).toEqual([1, 2, 3]); // the heartbeat is the 50 whales', not strangers'
  });
});
