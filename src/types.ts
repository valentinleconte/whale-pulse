export type Side = 'buy' | 'sell';

/** One element of the `trades` WebSocket channel (strings as sent by Hyperliquid). */
export interface WsTrade {
  coin: string;
  side: 'B' | 'A'; // aggressing side: B = buy, A = sell
  px: string;
  sz: string;
  time: number;
  hash: string;
  tid: number;
  users: [string, string]; // [buyer, seller]
}

export interface Whale {
  address: string; // lower-case
  label: string;
  accountValue: number;
  rank: number; // 1 = biggest
}

export interface WhaleEvent {
  time: number;
  side: Side;
  px: number;
  sz: number;
  notional: number;
  whales: string[]; // the whale's address, or 'anon'
  taker: boolean; // aggressive: executed at once against resting orders
  isLiquidation: boolean;
  realTime?: number; // replay with compressed silences: when it really happened
}

export interface Bias {
  longNtl: number;
  shortNtl: number;
  ratio: number; // (long - short) / (long + short), 0 if both 0
}

export type SourceStatus = 'connecting' | 'live' | 'reconnecting' | 'replay' | 'ended';

/** Any BTC trade on the venue (whale or not) — feeds the background texture. */
export interface MarketTrade {
  time: number;
  side: Side; // aggressor side
  notional: number;
}

export interface SourceHandlers {
  onTrade?(t: MarketTrade): void;
  /** Whales' current BTC position (signed size), by address. */
  onPositions?(p: Map<string, number>): void;
  /** An order that moves the market: to be played. */
  onEvent(e: WhaleEvent): void;
  /** Every order of the tracked whales, small and passive ones included: feeds the heartbeat. */
  onFlow?(e: WhaleEvent): void;
  onBias(b: Bias): void;
  onPrice(px: number): void;
  onStatus(s: SourceStatus): void;
}

export interface EventSource {
  start(h: SourceHandlers): void;
  stop(): void;
  /** Replay only: live markets don't pause. */
  pause?(): void;
  resume?(): void;
}
