<div align="center">

# whale-pulse

<h3><em>Hear and see the pace of Hyperliquid's top traders on BTC — live, in your browser</em></h3>

**[▶ Open the live piece](https://valentinleconte.github.io/whale-pulse/)** · click once to start the sound

<a href="https://valentinleconte.github.io/whale-pulse/?mode=replay&date=2026-12-04&speed=60&start=peak"><img src="docs/images/replay-peak.png" alt="whale-pulse replaying 4 December 2026 at 23:10 UTC: whales orbit the BTC price, green rings for buys, red rings for sells" width="860" /></a>

<sub>Replay of 2026-12-04, 23:10 UTC, near the busiest moment of the day. Green = buy, red = sell, bigger ring = bigger trade. Click the image to play it.</sub>

</div>

---

## Why this exists

Whale-watching usually means a feed of anonymous "🐋 $5M BTC moved" alerts. I wanted something
you could leave running and *feel*: when the biggest traders start moving, the room should speed
up and tighten; when they go quiet, it should breathe.

Hyperliquid makes that possible in a way most venues don't. It's an on-chain perpetuals exchange,
so **every trade carries the public addresses of both sides**, and the leaderboard of traders is
public. That means this follows **identified traders** — the same 50 wallets, each with its own orb
— rather than guessing who's behind a big print.

Built the way I build everything: €0, no API key, no backend, every number in this README
measured, every surprise written up in the [engineering log](ENGINEERING_LOG.md).

## What you hear and see

| Data | Sound | Image |
|---|---|---|
| **Pace** — whale trades per minute (60 s sliding window; in a fast replay, at least 10 s of listening — `MIN_LISTEN_WINDOW_MS`) | A heartbeat: its tempo goes from 50 bpm (silence) to 140 bpm (≥ 60 trades/min), log curve | Pace gauge, bottom-left |
| A whale **buys** | A note from the upper half of the scale | Its orb flashes, a **green** ring |
| A whale **sells** | A note from the lower half | A **red** ring |
| Trade **size** | Bigger = lower octave, louder | Bigger ring |
| Whales' net **long/short bias** | Harmony: major when they lean long, minor when short, dorian in between — the drone's third follows | — |
| A whale gets **liquidated** | A deep percussion hit | White flash |
| A ≥ $1 M trade by anyone else | A note like any whale | A free-floating ring (anonymous whale) |
| **Every other BTC trade** on the venue (live) | A faint rain of noise ticks — brighter for buys, darker for sells, at most 14 per second | Faint green/red dots; "market … trades/min" bottom-left |

The BTC price sits at the centre; rank 1 orbits closest to it.

**Two modes:** *Live* (the default) and *Replay*, which plays a past day at 10× or 60× — the
included day is **2026-12-04**, the most volatile day of the past month (22.5 % range).

**In a replay, silences are shrunk.** A whale day is mostly empty: on 2026-12-04, 18.5 h of the
23.6 h are gaps of more than 10 minutes. Any gap longer than 2 minutes of the day's time
(`REPLAY_MAX_GAP_MS`) is played as 2 minutes, so the day takes **28 min at 10×** instead of 142, and
**4.6 min at 60×** instead of 24. The top of the screen shows the real UTC time being played. You
can also start *from the busiest moment* (`&start=peak`): 2 minutes before the densest 10 minutes
of the day.

**Controls** (bottom bar, fades when the mouse is still): pause (replay only, `Space`), mute (`M`),
volume (`↑`/`↓`), back to the menu (`Esc`).

**Who's who.** Hover an orb to see the whale's name, rank, account size and current BTC position.
The leaderboard names only 3 of the 50; the others get a stable nickname made from their address
(e.g. *Pale Nautilus*) — a reading aid, not an identity. A trade of $250k or more writes the
whale's name next to its orb for 2.5 s.

## How whales are chosen

The obvious approach — the biggest accounts on the leaderboard — picks the wrong people: most of
them don't trade at all (bridges, vaults, passive holders), and the rest are market makers who would
turn the piece into noise ([log §2](ENGINEERING_LOG.md#2-top-by-account-value-picked-the-wrong-people)).
So a whale is a leaderboard account with:

| Criterion | Value (`src/config.ts`) |
|---|---|
| Account value | ≥ $1 M (`MIN_ACCOUNT_VALUE`) |
| Traded this month | monthly volume > 0 |
| Not a market maker | monthly volume ÷ account value ≤ 50 (`MAX_MONTHLY_TURNOVER`) |
| Profitable | all-time PnL > 0 |
| Actually trades BTC | ≥ 1 BTC fill in the last 30 days |
| How many | the 50 biggest that pass (`WHALE_COUNT`) |

Plus any single trade ≥ $1 M (`ANON_MIN_NOTIONAL`), whoever made it. The list lives in
[`public/data/whales.json`](public/data/whales.json) with the criteria and date it was built, and a
GitHub Action is scheduled to rebuild it every Monday: it runs the tests (which refuse a short or malformed
list), commits, then redeploys the site. Each replay file carries the whale list of the day it was built, so a
refresh doesn't change past replays.

> The leaderboard endpoint (`stats-data.hyperliquid.xyz`) is what Hyperliquid's own site uses, but
> it isn't part of the documented API — if it changes, `npm run whales` is the one thing that breaks.

## Architecture

```mermaid
flowchart LR
    subgraph HL["Hyperliquid — public, no key"]
        WS["WebSocket\ntrades · BTC"]
        INFO["info API\nclearinghouseState\nuserFillsByTime"]
        LB["leaderboard"]
    end

    subgraph Build["Build time — Node scripts + weekly GitHub Action"]
        BW["build-whales"] --> WJ[("whales.json")]
        BR["build-replay"] --> RJ[("replays/<day>.json")]
    end

    subgraph Browser["Browser — static page on GitHub Pages"]
        LIVE["live source\nfilter whale trades\npoll positions /60 s"]
        REPLAY["replay source\n10× / 60×"]
        PACE["pace + bias engine"]
        AUDIO["audio — Tone.js\nheartbeat · drone · notes"]
        VIS["visual — Canvas 2D\norbs · rings"]
    end

    LB --> BW
    INFO --> BW & BR
    WJ --> LIVE & BR
    RJ --> REPLAY
    WS --> LIVE
    INFO --> LIVE
    LIVE & REPLAY --> PACE --> AUDIO & VIS

    classDef hl fill:#1e2a3a,stroke:#6ea8d8,color:#dceaf6
    classDef data fill:#2a2416,stroke:#c9a876,color:#f2e9dc
    classDef web fill:#1e3a2a,stroke:#3ddc97,color:#dcf6e9
    class WS,INFO,LB hl
    class WJ,RJ data
    class LIVE,REPLAY,PACE,AUDIO,VIS web
```

Pure logic (trade classification, pace, note mapping, orbit layout, replay plan, nicknames) is isolated from I/O and
rendering, and that's where the tests are.

## Technical choices

**A static page, not a server.** The browser connects straight to Hyperliquid's WebSocket, so
there's nothing to host: GitHub Pages serves it for free and anyone can open it in one click. The
slow-moving data (whale list, replay days) is built by scripts and committed, so it's versioned and
reviewable like code.

Two alternatives I considered and dropped:

- **Python collector + WebSocket server + front-end.** Closer to my other projects, but it needs a
  machine running 24/7 — cost and friction for something meant to be opened casually.
- **TouchDesigner / Max/MSP.** Would look and sound richer, but a visitor can't run it from the
  repo, and it's hard to document and test as code.

**Tone.js + Canvas 2D** over heavier options (WebGL, a game engine): 50 orbs and a few hundred
rings don't need a GPU pipeline, and staying small keeps the whole thing readable.

**Keeping it musical, not noisy.** Notes are quantized to 16th notes, and a 16th note holds at most
8 voices. When more trades land in it, the biggest ones and every liquidation keep their own voice,
and the rest are folded into the loudest note, so a liquidation cascade sounds like a heavier hit,
not static.

## Measured, not just claimed

- **Whale selection:** 48 185 leaderboard rows → 697 pass the account filters → 114 checked
  biggest-first → 50 that trade BTC.
- **Replay day 2026-12-04:** 2 314 whale orders (partial fills of one order merged) from 24 of the
  50 whales over 201 active minutes — median 6/min, 95th percentile 32, **peak 208 in one minute**
  (23:07 UTC). 0 whales with an incomplete
  history.
- **Live, a calm moment (2026-12-17, ~10:55 UTC, 3 min):** 726 BTC trades on the venue, **0** by
  the 50 whales or ≥ $1 M. That's honest and worth knowing: on a quiet morning the live piece is
  mostly heartbeat and drone at 50 bpm — which is the point (it breathes), but it's also why the
  replay mode exists.
- **Why the rain exists:** in two live measurements on a calm morning (3 min, then 1 min), there
  were 726 and 297 BTC trades and **0** whale orders — the piece was a flat heartbeat. With the
  rain, a 10-second check in the browser gave 203 market trades → 95 audible ticks (bursts
  thinned to 14/s), no console errors.
- **In the browser** (replay at 60×): the audio context runs, the heartbeat moves from 50 to 53 bpm
  as the first trades come in, and the harmony switches from dorian to minor when the whales start
  selling. No console errors in live or replay.
- **Replay plan (2026-12-04):** silences shrunk to 2 min take the day from 142 to 28 min at 10×,
  and from 24 to 4.6 min at 60×. In the browser, pause froze the playback clock (0 ms advanced in
  2 s, transport paused) and resume carried on at 60× (60 s of day time per second).
- **Heartbeat in a 60× replay:** with the 60 s window, one minute of the day passes every second, so the
  target tempo jumped by more than 20 bpm in 54 % of seconds. With at least 10 s of listening in the
  window, 1.4 % (at 10×: 9 % → 5.4 %), and it still climbs to 136 bpm.
- **Reconnection:** on the real feed, closing the socket once re-sent 28 trades already heard
  (120 received, 92 distinct); 92 were played.
- **Tests:** 108 Vitest tests, including a real captured feed (`tests/fixtures/ws-trades.json`), a
  100-trade burst in one 16th note (capped at 8 voices, total size preserved), reconnection with
  backoff, a socket that goes silent without closing, and liquidation attribution.
- **Independent review:** a fresh reviewer read the whole branch before release; what it found and
  what changed is in [log §6](ENGINEERING_LOG.md#6-what-an-independent-review-caught).

## Limits

- **A few whales carry the replay.** On 2026-12-04, 4 whales make 72 % of the 2 314 events. The day has
  no liquidation, and no anonymous ≥ $1 M trade can appear: the file only holds the 50 whales' own fills.
- **The replayed whales were chosen with hindsight.** The list was built on 2026-12-17 from accounts
  that are big and profitable *then*, and applied to 4 December. It shows what today's winners did that
  day, not who looked like a whale at the time.
- **Live liquidations are inferred.** The trade feed doesn't flag liquidations, so live mode calls
  it a liquidation when a whale's BTC position disappears between two 60-second polls while the
  price is within 1 % of its last-known liquidation price. Replay uses the exact flag from the
  fills.
- **History is capped.** Hyperliquid only serves a trader's 10 000 most recent fills — counted from
  today, not from the replayed day — so very active traders' past days can be out of reach. The
  replay builder pages back from today, detects this, and the page says how many whales are
  incomplete.
- **The day clock in a replay is real, the spacing isn't.** Once silences are shrunk, the gap you
  hear between two trades far apart in time is not to scale; the UTC clock at the top stays exact.
- **Positions in the hover card:** live, they come from the last 60 s poll; in a replay, from the
  whale's net buying and selling since the replay started (its position before the day is unknown).
- **Replay bias is approximate.** It's built from the whales' net buying and selling during the day,
  since their positions before midnight aren't in the file.
- **The market rain is live-only.** Replay files hold the whales' own fills, not every trade on
  the venue, so a replay has no rain.
- BTC only, for now.

**Not a trading tool.** This describes public activity after the fact. It is not a signal and not
advice, and it never places orders.

## Run it locally

Requires Node ≥ 22.

```bash
npm install
npm run dev          # http://localhost:5173
npm test
npm run whales       # rebuild public/data/whales.json (~3 min, rate-limited on purpose)
npm run replay -- 2026-12-04   # rebuild a replay day
npx tsx scripts/measure-live.ts 3   # watch the live feed for 3 min and print the numbers above
```

## Repository map

```
src/engine/     classify trades · pace · bias · whale selection · fills → events
src/sources/    live (WebSocket + position polling) · replay · info API client
src/audio/      note mapping (pure) · Tone.js engine
src/visual/     orbit layout (pure) · Canvas renderer
src/ui/         start screen · control bar
scripts/        build-whales · build-replay · capture-fixture · measure-live
public/data/    whales.json · replays/
docs/           design spec and implementation plan
communication/  pitch
```

## License

[MIT](LICENSE) for the code. Market data belongs to its source and follows Hyperliquid's own terms.
