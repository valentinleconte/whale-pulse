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

*(Point 1 is wrong: the API returns the oldest fills first. See §11.)*

1. **`userFillsByTime` returns the *newest* 2 000 fills of the window**, not the oldest. A very
   active account filled 2 000 times in 32 minutes. Paging therefore goes *backwards* (`endTime` =
   oldest fill − 1), and since only the 10 000 most recent fills are served at all, a busy trader's
   past day can be out of reach. The builder lists such a whale in `meta.incomplete` and the UI
   says so. *(My first version of that check was wrong — see §6.)*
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

*(The order counts below come from an incomplete download, see §11.)*

BTC's daily range over the last 30 days (from `candleSnapshot`, 1d candles) peaked on
**2026-12-04 at 22.5 %** (next: 12-03 at 14.9 %). That day's replay (final version, after §6): 2 314
whale orders from 24 of the 50 whales over 201 active minutes — median 6/min, 95th percentile 32,
peak **208 in a single minute** (23:07 UTC). That peak is exactly the burst the audio engine has to
keep musical.

## 6. What an independent review caught

Before calling it done, a fresh reviewer read the whole branch. No critical issue; these were
real and are fixed, each with a test that failed first:

1. **The "incomplete history" check was wrong.** I treated the 10 000-fill cap as if it applied to
   the window I queried. It applies to the account, counted from *today*: fills made after the
   replayed day use up the budget too. A whale could silently vanish from a replay with no warning,
   and my "0 incomplete" claim wasn't actually checked. **Fix:** page back from now and mark the
   whale incomplete if the budget runs out before the day starts (`mergeFills`, 3 new tests).
2. **That fix exposed a second problem.** To count fills in the cap's unit I dropped
   `aggregateByTime`, and the day jumped from 3 335 to **14 759 events**, peaking at 792 per minute:
   one order executed against several counterparties was counted once per counterparty. The live
   feed had the same bias. **Fix:** one order = one event — fills of the same order at the same
   instant are merged in replay (`oid` + time) and in live (same time, side and whales in one
   message), size summed, VWAP price. Final day: 2 314 orders, 0 whales incomplete — now a measured
   number.
3. **A half-open socket would freeze the piece.** After a laptop sleep the browser may not fire
   `close` for minutes: status stuck on "live", price frozen. **Fix:** a watchdog — BTC trades
   arrive several times a second, so 30 s of silence means a dead socket; reconnect.
4. **The end of a replay froze silently.** It now says *REPLAY ENDED*.
5. **Dropped notes in bursts.** 32 voices of polyphony with a 1.2 s release couldn't hold 8 notes
   per 16th; Tone.js dropped notes and logged warnings. Now 128 voices, 0.8 s release. *(Not
   unit-testable — Tone needs a browser audio context.)*

Deferred, judged minor (listed so nothing is hidden): replay bias for whale-vs-whale trades (4
such events on 12-04), position polls can overlap under heavy rate limiting, live pace compares
exchange timestamps with the visitor's clock, a failed data load shows a blank page instead of an
error, and a live inferred liquidation can double-count with the trades it caused.

## 7. "I always hear the same sound"

**Symptom (first listener, live mode):** a constant heartbeat and drone, nothing else.
**Root cause:** not a bug, a design gap. On a calm morning the 50 whales simply don't trade: two
measurements (`scripts/measure-live.ts`) found 726 and 297 BTC trades on the venue and **0** whale
orders. With no whale activity, the heartbeat sits at 50 bpm and the drone only changes when the
whales' positions do.
**Fix:** a *market rain* under the whales. Every BTC trade on the venue becomes a faint
filtered-noise tick (buys in a high band, sells in a low band, randomly panned, quiet by design,
at most 14 per second) plus a faint dot. The whales are still the only notes, and they now stand out
against a living background instead of silence. Pure parts (`tickVelocity`, `TickThrottle`) are
tested; a 10 s browser check gave 203 market trades → 95 ticks, no errors. Live-only: replay files
don't contain the whole market.

## 8. A replay that was mostly silence

**Symptom (audit, 2026-12-17):** on the 2026-12-04 replay, 18.5 h of the 23.6 h day are gaps of more
than 10 minutes without a single whale order; the longest is 115 min — nearly two minutes of an empty
screen even at 60×. The whole day took 142 min at 10×.
**Root cause:** the replay played the day's clock faithfully. Whales trade in bursts, so a faithful
clock is mostly waiting.
**Fix:** `src/engine/replayPlan.ts` rewrites the timeline before playback: any gap longer than
`REPLAY_MAX_GAP_MS` (2 min of day time) becomes exactly 2 min; each event keeps its real time in
`realTime`, shown as a UTC clock at the top. 142 → 28 min at 10×, 24 → 4.6 min at 60×. A *busiest
moment* start (2 min before the densest 10-minute window — 23:04 UTC on that day) is offered for demos.
Pause / resume shifts the playback origin by the paused span, both in the source and in the pace
clock, so the pace doesn't jump after a pause (checked in the browser: 0 ms of day time in 2 s paused).

## 9. Text that ghosted, then a fix that cut the picture

**Symptom:** changing text (price, recent trades) left ghosts of its previous values. The first fix
removed the ghosts but left black rectangles that cut through rings and whale names near the price —
noticed while taking the README screenshot.
**Root cause:** the field fades slowly on purpose (trails), and text was drawn on the same canvas. Wiping
the text areas in solid black also wiped the orbs and rings under them.
**Fix:** two layers. Orbs and rings keep their trails on an offscreen canvas; each frame copies it to the
screen and draws the text on top, so text never leaves a trace and nothing is hidden. Names of whales just left of the price
are written on their left (`tagSide`, now `placeTag`), so they don't run over it.

## 10. What a technical audit caught

**The weekly refresh would never have reached the site.**
*Symptom:* none yet, the workflow had not run; found by reading it. *Root cause:* GitHub starts no workflow
for a push made with `GITHUB_TOKEN`, so the refresh would commit a list that is never deployed. It also
committed without checking. *Fix:* the job runs the tests, then starts `deploy.yml` itself
(`workflow_dispatch` is the documented exception). `checkWhales` refuses a short, duplicated or malformed list.

**Trades heard twice after a reconnection.**
*Symptom:* after a dropped socket, the last trades played again. *Root cause:* Hyperliquid re-sends the
last 30 trades on every subscription. *Fix:* trade ids (`tid`) already played are skipped; trades missed
while disconnected are still played.

**A failed download left a blank page.**
*Symptom:* no `whales.json` → black page; no replay file → "CONNECTING…" forever. *Root cause:* nobody
handled the rejected `fetch`, and a 404 wasn't treated as an error. *Fix:* `loadJson` rejects anything but a
good file, and the page says what didn't load, with a button to retry.

**"Flat on BTC" for a whale we knew nothing about.**
*Symptom:* with the positions API down, every hover card said *flat*. *Root cause:* a missing position
defaulted to 0. *Fix:* only whales read at least once are reported; the others say *BTC position unknown*.

**A heartbeat that jumped every second at 60×.**
*Symptom:* the target tempo moved by more than 20 bpm in 54 % of seconds. *Root cause:* the 60 s window is in
the day's time: at 60× it is one second of listening. *Fix:* the window covers at least 10 s of listening
(`MIN_LISTEN_WINDOW_MS`) → 1.4 %.

**A replay that depended on this week's whales.**
*Symptom:* a list rebuilt one day later had lost 4 of the 50 whales, and 7 of the 2 314 events had no orb.
*Root cause:* the replay was drawn with the current `whales.json`. *Fix:* each replay file carries its own `roster`.

**Phones.**
*Symptom:* at 390×844 the bottom texts overlapped, names were cut at the edge, inner orbs ran over the price.
*Root cause:* a layout designed for wide screens only. *Fix:* `hudLayout` and `placeTag` (pure, tested), and a
minimum inner orbit. When two names collide, the older one gives way.

**Pause and controls.**
*Symptom:* the drone kept playing on pause; its filter didn't follow the tempo; `M` did nothing after touching
the volume slider; the hidden bar was still clickable. *Root cause:* the drone isn't on the transport, the LFO's
`1m` was converted once at creation, the key handler ignored everything typed on an input, and the bar was only
transparent. *Fix:* small changes in `engine.ts`, `controls.ts` and `style.css`.

## 11. A quarter of the replay was missing

**Symptom.** A month of fills downloaded for the study (§12) contained more whale orders on 4 December than the
published replay of that day: 954 instead of 423 for one whale, 807 instead of 510 for another.
**Root cause.** §3 says `userFillsByTime` returns the *newest* 2 000 fills of a window. It returns the **oldest**, and I
never checked the total against another way of counting. Paging backwards from the first page therefore asked for what came *before* it, got nothing, and
concluded "complete": very active whales lost everything after their first 2 000 fills. The "0 incomplete" of the
README was false, and the tests encoded the same wrong assumption.
**Fix.** `src/sources/fillHistory.ts` pages forward, each page starting at the instant where the last one ended
(that instant may be cut in two, so fills are deduplicated by `tid`). Its tests run against a fake API that behaves like the
real one. The day, with the same whale list as the study, has **3 374** orders instead of 2 314.

**Is a past day still reachable?** The docs give 10 000 fills per account; we were served up to
67 000, and for one account the oldest fill available moved forward by three hours in an afternoon. So
`historyCovers` doesn't rely on the number: it looks at the oldest fill served, and calls the day out of reach when
that fill is younger than the day *and* the account has at least 10 000 fills. Five whales of 2026-12-04 are in that case.

**The same mistake in the whale selection.** `build-whales` read one page to see if an account trades BTC: an active
trader whose first 2 000 fills were on other coins could be refused. It now reads on until a BTC fill shows up.

**Trades between two whales.** When two whales traded with each other, the second one's *whole* order was dropped, even if
only a part of it had met the first whale, and the position of both moved in the same direction. Each whale
now has its own order, on its own side.

## 12. Small orders were noise

**Symptom (listener).** *"SELL $0k"* on screen, then the right question: do the whales' small orders mean anything?
**Finding.** No measurable push on the price under $300k, nor for passive orders of any size; +3.4 bps within 10 s for
aggressive orders of $300k or more ([docs/study](docs/study/README.md)). 72 % of what the piece played was under $10k.
**Fix.** `isMover` decides what is played; the heartbeat follows dollars per minute instead of a number of orders, so
a hundred $50 orders no longer make it race. Amounts under $1k are written in full. In live, a stranger's order is
now judged on its total, not trade by trade.
**A first version of the study was wrong.** On the truncated download of §11, minutes with only small orders looked
like ordinary minutes. With complete data, that result didn't hold: small orders do come when the market is moving. What holds is
that they don't push it.
**Side effect.** The replay had up to 74 s without a note at 60×, because tiny orders kept silences open. Gaps are now
measured between orders of $300k or more: 11 s at most.
