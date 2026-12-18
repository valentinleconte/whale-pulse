/** Every tunable threshold lives here — the README quotes these values. */
export const WHALE_COUNT = 50;
/** An order is played (note + ring) if it is aggressive and at least this big: below, no measurable push on the price (docs/study). */
export const MOVER_MIN_NOTIONAL = 300_000; // USD
/** Same, for someone who isn't one of the 50 whales. */
export const ANON_MIN_NOTIONAL = 1_000_000; // USD
/** Orders this big get the loudest, lowest note and the widest ring. */
export const LOUDEST_NOTIONAL = 10_000_000; // USD
export const PACE_WINDOW_MS = 60_000;
/** In a fast replay the pace window also covers at least this much listening, or the tempo jumps every second. */
export const MIN_LISTEN_WINDOW_MS = 10_000;
export const MIN_BPM = 50;
export const MAX_BPM = 140;
/** Heartbeat: dollars per minute traded by the 50 whales. At rest up to PACE_MIN_USD, fastest from PACE_MAX_USD. */
export const PACE_MIN_USD = 10_000;
export const PACE_MAX_USD = 10_000_000;
export const BIAS_POLL_MS = 60_000;
export const MAX_VOICES = 8;

export const HL_INFO_URL = 'https://api.hyperliquid.xyz/info';
export const HL_WS_URL = 'wss://api.hyperliquid.xyz/ws';
export const HL_LEADERBOARD_URL = 'https://stats-data.hyperliquid.xyz/Mainnet/leaderboard';

/** Whale selection (see README "How whales are chosen"). */
export const MIN_ACCOUNT_VALUE = 1_000_000; // USD
export const MAX_MONTHLY_TURNOVER = 50; // month volume / account value; above = market-maker-like

/** Replay: gaps between big whale orders longer than this (on the day's own clock) are shrunk to it. */
export const REPLAY_MAX_GAP_MS = 120_000;
