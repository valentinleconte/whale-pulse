# Engineering log

Real findings and bugs, in order: symptom → root cause → decision/fix. Nothing here is hypothetical.

## 1. The trade feed's real shape, and where liquidations are (not) visible

**What I checked:** before writing any parsing code, I recorded 200 live BTC trades from
`wss://api.hyperliquid.xyz/ws` (`npm run capture` → `tests/fixtures/ws-trades.json`) and compared
them with the documented `WsTrade` type.

**Finding:** every message has exactly `coin, side, px, sz, time, hash, tid, users`.
`users` is `[buyer, seller]` — this is what makes the whole project possible: each trade is
attributable to two public addresses. Prices and sizes are **strings**, so they are parsed once,
at the edge (`classifyTrade`).

**Finding:** nothing in a trade says "this was a liquidation". So:
- **Replay:** liquidations come from each whale's own fills (`userFillsByTime`), which carry a
  `liquidation` object when the fill was a liquidation.
- **Live:** a whale's BTC position is polled every 60 s (`clearinghouseState`). If it was open, its
  last-known `liquidationPx` is within 1 % of the current price, and it is now gone, it is flagged
  as a liquidation. That's a heuristic — documented as such in the README's *Limits*.

## 2. "Top by account value" picked the wrong people

**Symptom:** the first cut of the whale list — the biggest accounts on the public leaderboard — was
dominated by accounts that **don't trade at all** (zero monthly volume: bridges, vaults, passive
holders; #1 is a $13 B account) and by **market makers** (one account turns its $58 M over 856× a
month). The first group would be silent forever; the second would turn the piece into constant noise.

**Root cause:** account size isn't the same thing as "top trader". The leaderboard row also carries
monthly volume and all-time PnL, which separate the two.

**Fix:** a whale is now an account with ≥ $1 M, *some* volume this month, monthly turnover
(volume ÷ account value) ≤ 50×, all-time PnL > 0, and ≥ 1 BTC fill in the last 30 days — the 50
biggest of those (`src/engine/selectWhales.ts`, constants in `src/config.ts`). Out of 48 185
leaderboard rows, 697 pass the first four filters; walking them biggest-first, 114 had to be checked
to find 50 that actually trade BTC.

## 3. Three traps in the fills history (replay)

Found by probing the real API with an active trader before writing the replay builder:

1. **`userFillsByTime` returns the *newest* 2 000 fills of the window**, not the oldest. A very
   active account filled 2 000 times in 32 minutes. Paging therefore goes *backwards* (`endTime` =
   oldest fill − 1), and since only the 10 000 most recent fills are served at all, a busy trader's
   past day can be out of reach. The builder detects that (last page full and still not at the
   day's start) and lists the whale in `meta.incomplete`; the UI says so. The turnover cap from §2
   also keeps the list to traders whose history reaches back far enough — for the 2026-12-04 replay,
   0 of 50 whales were incomplete.
2. **A fill's `liquidation` field doesn't mean the whale was liquidated** — in the first sample, the
   whale was the *liquidator* (`liquidatedUser` was someone else). An event is a liquidation only
   when `liquidatedUser` is the whale itself (`src/engine/fills.ts`, tested).
3. **The live feed's `side` is the aggressor's side.** A whale passively selling into an aggressive
   buyer showed up as a *buy*. `classifyTrade` now uses the whale's own side whenever exactly one
   side is a whale (tested both ways).

## 4. Rate limit on the first real run

**Symptom:** `npm run whales` died on the first request with HTTP 429.
**Root cause:** `userFillsByTime` is weighted by the number of fills it returns (up to ~120 of the
1 200-per-minute budget per call), and 300 ms between calls was far too fast.
**Fix:** `postInfo` retries 429s with exponential backoff (tested), and the scripts wait 1.5 s
between calls. The full whale build now takes ~3 minutes.

## 5. Choosing the replay day

BTC's daily range over the last 30 days (from `candleSnapshot`, 1d candles) peaked on
**2026-12-04 at 22.5 %** (next: 12-03 at 14.9 %). That day's replay: 3 335 whale events from 24 of
the 50 whales over 273 active minutes — median 8 events/min, 95th percentile 31, peak **216 in a
single minute**. That peak is exactly the burst the audio engine has to keep musical.
