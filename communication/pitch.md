# Pitch

## 30 seconds

Whale alerts tell you a big trade happened. whale-pulse lets you *feel* it. It follows the 50 top
traders on Hyperliquid — real, identified wallets, because on-chain every trade carries both
addresses — and turns their BTC trading into sound and light. The heartbeat is their pace, buys and
sells are notes, liquidations hit like a drum. It's a static web page: free, no key, opens in one
click.

## 90 seconds

Add to the 30 s version:

- **The non-obvious part was choosing the whales.** The biggest accounts on the leaderboard mostly
  don't trade, and the ones that trade most are market makers. Filtering on turnover and profit
  turned 48 000 accounts into 50 directional traders who actually move BTC.
- **The hard design problem is noise.** On the most volatile day of the month, the whales placed 208
  orders in a single minute. Notes are quantized and capped at 8 voices per 16th note, so a cascade
  sounds like a heavier hit, not static.
- **Everything is measured and logged**: the API's real behaviour (it returns the newest fills
  first, it caps history at 10 000 fills, a "liquidation" field can mean the whale was the
  liquidator) is in the engineering log, with the fix for each.

## Video (to record)

Plan for a ~60–90 s capture, with sound: open the page, choose *Replay → 2026-12-04 → 60×*, and
record the screen through the day's busiest stretch (the peak minute, 23:07 UTC, had 208 whale orders;
at 60× it arrives about 23 minutes into the replay — a `?from=` parameter to jump there would
make recording easier). macOS's built-in recorder (`Cmd+Shift+5`) doesn't capture system audio,
so use OBS, or a loopback device such as BlackHole. Save it here as `pitch.mp4` and add a
thumbnail.
