<div align="center">

# whale-pulse

<h3><em>Hear and see the pace of Hyperliquid's top traders on BTC — live, in your browser</em></h3>

**[▶ Open the live piece](https://valentinleconte.github.io/whale-pulse/)** · click once to start the sound

<a href="https://valentinleconte.github.io/whale-pulse/?mode=replay&date=2026-12-04&speed=60&start=peak"><img src="docs/images/replay-peak.png" alt="whale-pulse replaying 4 December 2026 at 23:08 UTC: whales orbit the BTC price, green rings for buys, red rings for sells" width="860" /></a>

<sub>Replay of 2026-12-04, 23:08 UTC. Green = buy, red = sell, bigger ring = bigger order. Click the image to play it.</sub>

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

**Only the orders that move the market are played.** I measured 31 548 orders by the 50 whales over a month:
72 % of them are under $10k and carry 2 % of the money. Only aggressive orders of about $300k or more push the
price (+3.4 bps within 10 s, 95 % CI 2.3 to 4.4); below that, or when the order just waits in the book, no push
shows up. Method, tables and limits: [docs/study](docs/study/README.md).

| Data | Sound | Image |
|---|---|---|
| **Pace** — dollars per minute traded by the 50 whales, all their orders included (60 s sliding window; in a fast replay, at least 10 s of listening — `MIN_LISTEN_WINDOW_MS`) | A heartbeat: from 50 bpm (≤ $10k/min, `PACE_MIN_USD`) to 140 bpm (≥ $10M/min, `PACE_MAX_USD`), log scale | Pace gauge, bottom-left |
| A whale **buys**: aggressive order ≥ $300k (`MOVER_MIN_NOTIONAL`) | A note from the upper half of the scale | Its orb flashes, a **green** ring |
| A whale **sells**: same rule | A note from the lower half | A **red** ring |
| Order **size**, from $300k to $10M and up (`LOUDEST_NOTIONAL`) | Bigger = lower octave, louder | Bigger ring |
| Whales' net **long/short bias** | Harmony: major when they lean long, minor when short, dorian in between — the drone's third follows | — |
| A whale gets **liquidated** (≥ $300k) | A deep percussion hit | White flash |
| An aggressive order ≥ $1M by anyone else (live) | A note like any whale | A free-floating ring (anonymous whale) |
| **Every other BTC trade** on the venue (live) | A faint rain of noise ticks — brighter for buys, darker for sells, at most 14 per second | Faint green/red dots; "market … trades/min" bottom-left |

The BTC price sits at the centre; rank 1 orbits closest to it.

**Two modes:** *Live* (the default) and *Replay*, which plays a past day at 10× or 60× — the
included day is **2026-12-04**, the most volatile day of the past month (22.5 % range).

**In a replay, silences are shrunk.** On 2026-12-04, 17.3 h of the 23.8 h are gaps of more than 10 minutes
without a single whale order. Any gap longer than 2 minutes of the day's time between two whale orders of $300k
or more (`REPLAY_MAX_GAP_MS`) is played as 2 minutes; the smaller orders in it only feed the heartbeat. The day
takes **13 min at 10×** instead of 143, and **2.2 min at 60×** instead of 24. The top of the screen shows the
real UTC time being played. You can also start *from the busiest moment* (`&start=peak`): 2 minutes before the
10 minutes with the most orders played.

**Controls** (bottom bar, fades when the mouse is still): pause (replay only, `Space`), mute (`M`),
volume (`↑`/`↓`), back to the menu (`Esc`).

**Who's who.** Hover an orb to see the whale's name, rank, account size and current BTC position.
The leaderboard names only 3 of the 50; the others get a stable nickname made from their address
(e.g. *Pale Nautilus*) — a reading aid, not an identity. Each order played writes the whale's name
next to its orb for 2.5 s.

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

Plus, in live, any aggressive order ≥ $1M (`ANON_MIN_NOTIONAL`), whoever placed it. The list lives in
[`public/data/whales.json`](public/data/whales.json) with the criteria and date it was built, and a
GitHub Action is scheduled to rebuild it every Monday: it runs the tests (which refuse a short or malformed
list), commits, then redeploys the site. Each replay file carries its own whale list, so a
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
        LIVE["live source\nwhale orders\npoll positions /60 s"]
        REPLAY["replay source\n10× / 60×"]
        PACE["what moves the market\npace + bias"]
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
8 voices. When more orders land in it, the biggest ones and every liquidation keep their own voice,
and the rest are folded into the loudest note, so a liquidation cascade sounds like a heavier hit,
not static.

## Measured, not just claimed

- **Whale selection (2026-12-18):** 48 208 leaderboard rows → 699 pass the account filters → 110 checked
  biggest-first → 50 that trade BTC.
- **Replay day 2026-12-04:** 3 374 whale orders (partial fills of one order merged) worth $667M, from 27 of the
  50 whales. **210 of them are played**, by 16 whales: 6 % of the orders, 65 % of the money. Busiest minute: 14 (18:04 UTC).
- **How often it plays:** over the month studied, 17 orders on the median day, from 0 to 275.
- **Live, a calm afternoon (2026-12-18, 5 min):** 1 094 BTC trades on the venue, 23 orders by the 50 whales
  worth $431 a minute in total, **nothing played**. Before the filter, those 23 would have been notes. Live is often only
  the market rain over a resting heartbeat, and that's why the replay exists.
- **In the browser** (replay at 60×, from the busiest moment): the first 37 notes were all aggressive, the
  smallest $922k, and the heartbeat moved between 105 and 130 bpm. No console errors in live or replay.
- **Replay plan (2026-12-04):** the longest wait between two notes at 60× is 11 s. When small orders could hold a
  silence open, it was 74 s.
- **Heartbeat in a 60× replay:** with the 60 s window, one minute of the day passes every second, so the target
  tempo jumped by more than 20 bpm in 50 % of seconds. With at least 10 s of listening in the window, 0.8 %.
- **Reconnection:** on the real feed, closing the socket once re-sent 28 trades already heard
  (120 received, 92 distinct); 92 were played.
- **Tests:** 117 Vitest tests, including a real captured feed (`tests/fixtures/ws-trades.json`), a
  100-trade burst in one 16th note (capped at 8 voices, total size preserved), reconnection with
  backoff, a socket that goes silent without closing, and liquidation attribution.
- **Independent review:** a fresh reviewer read the whole branch before release; what it found and
  what changed is in [log §6](ENGINEERING_LOG.md#6-what-an-independent-review-caught).

## Limits

- **The 300k threshold comes from one month of data**, and the push it rests on is small and gone within a
  minute ([limits of the study](docs/study/README.md#limits)).
- **One whale carries the replay.** On 2026-12-04, a single whale placed 125 of the 210 orders played. The day has
  no liquidation, and no order by a stranger can appear: the file only holds the 50 whales' own fills.
- **The replayed whales were chosen with hindsight.** The list is the one of 2026-12-18 at 10:57 UTC (the study's): accounts
  that are big and profitable *then*, applied to 4 December. It shows what today's winners did that
  day, not who looked like a whale at the time. Rebuilt a few hours later, the list had lost that busiest whale, which
  had just withdrawn most of its money; I kept the morning's list, since the account was big on the day replayed.
- **Live liquidations are inferred.** The trade feed doesn't flag liquidations, so live mode calls
  it a liquidation when a whale's BTC position disappears between two 60-second polls while the
  price is within 1 % of its last-known liquidation price. Replay uses the exact flag from the
  fills.
- **History is capped.** Hyperliquid only keeps a limited number of recent fills per trader, counted from today, so
  very active traders' past days go out of reach. The replay builder detects it: on 2026-12-04, **5 of the 50
  whales are incomplete** (#3, #10, #14, #26, #42), and the page says so.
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
npm run whales       # rebuild public/data/whales.json (several minutes, rate-limited on purpose)
npm run replay -- 2026-12-04   # rebuild a replay day
npm run study        # redo the study on the last 30 days (long)
npx tsx scripts/measure-live.ts 3   # watch the live feed for 3 min and print the numbers above
```

## Repository map

```
src/engine/     trades → orders · which ones move the market · pace · bias · whale selection · fills → events
src/sources/    live (WebSocket + position polling) · replay · info API client · fill history
src/audio/      note mapping (pure) · Tone.js engine
src/visual/     orbit layout (pure) · Canvas renderer
src/ui/         start screen · control bar
scripts/        build-whales · build-replay · study · capture-fixture · measure-live
public/data/    whales.json · replays/
docs/           the study, design spec and implementation plan
communication/  pitch
```

## License

[MIT](LICENSE) for the code. Market data belongs to its source and follows Hyperliquid's own terms.
