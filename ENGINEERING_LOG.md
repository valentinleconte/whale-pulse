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
