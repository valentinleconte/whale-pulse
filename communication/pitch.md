# Pitch

## 30 seconds

Whale alerts tell you a big trade happened. whale-pulse lets you *feel* it. It follows the 50 top
traders on Hyperliquid — real, identified wallets, because on-chain every trade carries both
addresses — and turns the orders that really move the price into sound and light. The heartbeat is the money
they trade, buys and sells are notes, liquidations hit like a drum. It's a static web page: free, no key, opens in one
click.

## 90 seconds

Add to the 30 s version:

- **The non-obvious part was choosing the whales.** The biggest accounts on the leaderboard mostly
  don't trade, and the ones that trade most are market makers. Filtering on turnover and profit
  turned 48 000 accounts into 50 directional traders who actually trade BTC.
- **The hard design problem is noise.** I measured 31 548 whale orders: 72 % are under $10k and carry 2 % of the
  money, and only aggressive orders of $300k or more push the price. Those are the only notes. Notes are quantized and capped at 8 voices per 16th note, so a cascade
  sounds like a heavier hit, not static.
- **Everything is measured and logged**: the API's real behaviour (it returns the oldest fills
  first, which cost me a quarter of the first replay; a "liquidation" field can mean the whale was the
  liquidator) is in the engineering log, with the fix for each.

## Video (to record)

Plan for a ~60–90 s capture, with sound: open the page, choose *Replay → 2026-12-04 → 60×*, and
record the screen through the whole day: it lasts 2.2 minutes. *From the busiest moment* starts at 15:16 UTC; the
stretch around 23:08 UTC, with several whales at once, comes about a minute later. macOS's built-in recorder (`Cmd+Shift+5`) doesn't capture system audio,
so use OBS, or a loopback device such as BlackHole. Save it here as `pitch.mp4` and add a
thumbnail.
