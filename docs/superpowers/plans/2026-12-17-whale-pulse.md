# whale-pulse Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A full-screen web page that turns the live BTC activity of Hyperliquid's top traders into sound and image, with a replay mode, documented as a public GitHub repo.

**Architecture:** Static site (no backend). The browser subscribes to Hyperliquid's public WebSocket `trades` feed for BTC, keeps only whale trades, and feeds an event bus read by a pace engine, a Tone.js audio engine and a Canvas 2D renderer. Slow data (whale list, replay days) is produced by Node scripts into versioned JSON under `public/data/`, refreshed by a GitHub Action. Pure mapping logic (classification, pace, note/orbit mapping) is isolated and unit-tested; I/O and rendering are thin shells around it.

**Tech Stack:** TypeScript 5, Vite, Vitest, Tone.js, Canvas 2D, `tsx` for scripts, GitHub Actions + GitHub Pages.

**Spec:** `docs/specs/2026-12-17-whale-pulse-design.md`

## Global Constraints

- Zero API key, zero paid service, €0 running cost. Only `https://api.hyperliquid.xyz/info`, `wss://api.hyperliquid.xyz/ws` and the public leaderboard `https://stats-data.hyperliquid.xyz/Mainnet/leaderboard` (unofficial; document that in README).
- BTC only. No order placement, no signals, no advice; README says so.
- Whale = one of the top `WHALE_COUNT = 50` leaderboard addresses with ≥ 1 BTC fill in the last 30 days, **or** any trade with notional ≥ `ANON_MIN_NOTIONAL = 1_000_000` USD. All thresholds live in `src/config.ts`.
- Sound starts only after a user click (browser autoplay rule).
- Repo docs in English, following the user's house style: README sections *Why this exists / What I'm demonstrating / Architecture (mermaid) / technical choices with reasons / Measured, not just claimed*; an `ENGINEERING_LOG.md` with every real bug as symptom → root cause → fix; a `communication/` folder for the pitch.
- Every commit ends with the attribution line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **A burst of 100+ whale trades in a few seconds** (a liquidation cascade) → audio stays musical: at most `MAX_VOICES = 8` simultaneous notes, extra trades in the same 16th-note slot merge into one louder note. Test in Task 6.
2. **WebSocket drops or Hyperliquid restarts** → reconnect with backoff (1 s, 2 s, 4 s … capped at 30 s), re-subscribe, and the screen shows a discreet "reconnecting" state instead of freezing. Test in Task 4.
3. **Dead-quiet market (zero whale trades for 10 min)** → drone keeps breathing at the minimum tempo `MIN_BPM = 50`, visuals keep idle motion; nothing reads as broken. Test in Task 3 (pace floor).
4. **Same whale on both sides / trade between two whales** → counted once per side and attributed to both orbs, never double-counted in pace. Test in Task 2.
5. **Replay day beyond a whale's 10 000 most-recent fills limit** → build script warns and records the gap in the replay file's `meta.incomplete` list; the UI shows it. Test in Task 5.

---

### Task 1: Scaffold, shared types, real-data fixture

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts` (base `./` for Pages), `index.html`, `.gitignore`, `src/types.ts`, `src/config.ts`, `scripts/capture-fixture.ts`, `tests/fixtures/ws-trades.json`, `ENGINEERING_LOG.md`

**Interfaces:**
- Produces (`src/types.ts`):
  ```ts
  export type Side = 'buy' | 'sell';
  export interface WsTrade { coin: string; side: 'B' | 'A'; px: string; sz: string; time: number; hash: string; tid: number; users: [string, string] }
  export interface Whale { address: string; label: string; accountValue: number; rank: number }
  export interface WhaleEvent { time: number; side: Side; px: number; sz: number; notional: number; whales: string[] /* addresses, or ['anon'] */; isLiquidation: boolean }
  export interface Bias { longNtl: number; shortNtl: number; ratio: number /* (long-short)/(long+short), 0 if both 0 */ }
  export type SourceStatus = 'connecting' | 'live' | 'reconnecting' | 'replay';
  export interface EventSource { start(h: { onEvent(e: WhaleEvent): void; onBias(b: Bias): void; onPrice(px: number): void; onStatus(s: SourceStatus): void }): void; stop(): void }
  ```
- Produces (`src/config.ts`): `WHALE_COUNT=50`, `ANON_MIN_NOTIONAL=1_000_000`, `PACE_WINDOW_MS=60_000`, `MIN_BPM=50`, `MAX_BPM=140`, `BIAS_POLL_MS=60_000`, `MAX_VOICES=8`, `HL_INFO_URL`, `HL_WS_URL`, `HL_LEADERBOARD_URL`.

- [ ] **Step 1:** `npm init`, add deps `tone`, dev deps `typescript vite vitest tsx @types/node`; scripts `dev`, `build`, `test` (`vitest run`), `whales` (`tsx scripts/build-whales.ts`), `replay` (`tsx scripts/build-replay.ts`), `capture` (`tsx scripts/capture-fixture.ts`).
- [ ] **Step 2:** Write `scripts/capture-fixture.ts`: connects to `HL_WS_URL`, sends `{"method":"subscribe","subscription":{"type":"trades","coin":"BTC"}}`, writes the first 200 trades to `tests/fixtures/ws-trades.json`.
- [ ] **Step 3:** Run `npm run capture`. Expected: file with 200 objects. **Check the real shape against `WsTrade`** (notably `users` and whether any field flags liquidations). Fix `types.ts` to match reality, and write what you found as the first `ENGINEERING_LOG.md` entry (how liquidations are or aren't visible in the trade feed, and the decision taken: e.g. detect via `userFills` `liquidation` field in replay, and via a whale's BTC position vanishing between bias polls in live).
- [ ] **Step 4:** `npm run build` passes on an empty `src/main.ts`. `git init`, commit `chore: scaffold whale-pulse`.

### Task 2: Trade classification

**Files:** Create `src/engine/classify.ts`, Test `tests/classify.test.ts`

**Interfaces:**
- Consumes: `WsTrade`, `WhaleEvent`, config thresholds.
- Produces: `classifyTrade(t: WsTrade, whaleSet: ReadonlySet<string>): WhaleEvent | null`

- [ ] **Step 1: Failing tests**
  - `returns null for a small trade between non-whales` (px 100000, sz 0.1).
  - `keeps a small trade when the buyer is a whale` → `whales` equals `[buyer]`, `side` from `t.side` (`'B'`→`'buy'`).
  - `keeps an anonymous trade at exactly 1_000_000 notional` → `whales` equals `['anon']`.
  - `trade between two whales lists both, once each` → `whales.length === 2`.
  - `addresses compare case-insensitively`.
  - Plus one test running every trade in `tests/fixtures/ws-trades.json` through it with an empty set: no throw, every kept event has `notional >= 1_000_000`.
- [ ] **Step 2:** `npx vitest run tests/classify.test.ts` → FAIL.
- [ ] **Step 3:** Implement `classifyTrade` (lower-case addresses on both sides; `notional = px*sz`; `isLiquidation: false` here, set later by sources).
- [ ] **Step 4:** Tests PASS. Commit `feat: classify whale trades`.

### Task 3: Pace and bias engine

**Files:** Create `src/engine/pace.ts`, `src/engine/bias.ts`, Test `tests/pace.test.ts`, `tests/bias.test.ts`

**Interfaces:**
- Produces:
  - `class PaceMeter { constructor(windowMs = PACE_WINDOW_MS); push(e: WhaleEvent): void; tradesPerMin(now: number): number; notionalPerMin(now: number): number }`
  - `paceToBpm(tradesPerMin: number): number` — log curve from `MIN_BPM` (0 trades) to `MAX_BPM` (≥ 60 trades/min), clamped.
  - `computeBias(positions: { szi: number; px: number }[]): Bias`

- [ ] **Step 1: Failing tests**
  - `tradesPerMin counts only events inside the window` (3 events at t=0, 30s, 70s; at now=80s → 2).
  - `paceToBpm(0) === MIN_BPM`, `paceToBpm(1000) === MAX_BPM`, monotonic over [0, 1, 5, 20, 60].
  - `computeBias` of `[{szi: 2, px: 100}, {szi: -1, px: 100}]` → `ratio ≈ 1/3`; empty list → `ratio === 0`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** PASS. Commit `feat: pace and bias engine`.

### Task 4: Live source (WebSocket + bias polling)

**Files:** Create `src/sources/live.ts`, `src/sources/hlInfo.ts`, Test `tests/live.test.ts`

**Interfaces:**
- Consumes: `classifyTrade`, `computeBias`, `EventSource`, `Whale[]` (loaded from `public/data/whales.json`).
- Produces:
  - `postInfo<T>(body: object, fetchFn = fetch): Promise<T>` in `hlInfo.ts` (shared with scripts).
  - `createLiveSource(whales: Whale[], deps?: { WebSocketCtor?: typeof WebSocket; fetchFn?: typeof fetch; now?: () => number }): EventSource`
  - `nextBackoffMs(attempt: number): number` → 1000·2^attempt, max 30 000.

- [ ] **Step 1: Failing tests** (fake WebSocket class injected via `deps`)
  - `subscribes to BTC trades on open` (asserts the exact subscribe JSON from Task 1).
  - `emits onEvent for a whale trade and onPrice for every trade`.
  - `on close, reports 'reconnecting' and reconnects after nextBackoffMs(0)` (fake timers).
  - `nextBackoffMs(10) === 30_000`.
  - `polls clearinghouseState for each whale every BIAS_POLL_MS and emits onBias` (fake fetch returning one BTC position `szi: "2"`).
  - `flags a liquidation when a whale's BTC position goes from non-zero to zero and its last trade price is within 1% of the previous liquidationPx` → emits a `WhaleEvent` with `isLiquidation: true`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement (poll whales in batches of 10 to stay polite on rate limits). **Step 4:** PASS. Commit `feat: live hyperliquid source`.

### Task 5: Whale list and replay builders (scripts) + replay source

**Files:** Create `scripts/build-whales.ts`, `scripts/build-replay.ts`, `src/engine/selectWhales.ts`, `src/sources/replay.ts`, `public/data/whales.json`, `public/data/replays/index.json`, `public/data/replays/<date>.json`, Test `tests/selectWhales.test.ts`, `tests/replay.test.ts`

**Interfaces:**
- Consumes: `postInfo`, `WhaleEvent`, `EventSource`.
- Produces:
  - `selectWhales(rows: LeaderboardRow[], btcFillCounts: Map<string, number>, n = WHALE_COUNT): Whale[]` — sort by `accountValue` desc, drop rows with 0 BTC fills in 30 days, take `n`, `label` = `displayName ?? short address (0x12…abcd)`.
  - Replay file format: `{ meta: { date: string; startTime: number; endTime: number; whales: number; incomplete: string[] }, events: WhaleEvent[] }` (events sorted by time; liquidation from fill field verified in Task 1).
  - `createReplaySource(file: ReplayFile, speed: number, deps?: { now?: () => number; setTimeoutFn?: typeof setTimeout }): EventSource`

- [ ] **Step 1: Failing tests**
  - `selectWhales drops whales with no BTC activity and keeps order by accountValue`.
  - `selectWhales labels missing displayName as 0x1234…abcd`.
  - `replay at speed 60 emits an event recorded 60 s after start after 1 s of wall time` (fake timers).
  - `replay reports status 'replay' and emits onPrice from each event px`.
  - `build-replay marks a whale incomplete when userFillsByTime returns 2000 fills and paging can't reach startTime` (test the pure `mergeFills(pages, startTime)` helper exported from the script module).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. Scripts page `userFillsByTime` backwards by `endTime` until `startTime`; keep only `coin === 'BTC'`. **Step 4:** PASS.
- [ ] **Step 5:** Run `npm run whales` then `npm run replay -- --date <recent volatile day>`; pick the day by looking at BTC daily range in the last 30 days and say which day and why in `ENGINEERING_LOG.md`. Commit data + code: `feat: whale list, replay builder and replay source`.

### Task 6: Audio engine

**Files:** Create `src/audio/mapping.ts`, `src/audio/engine.ts`, Test `tests/audioMapping.test.ts`

**Interfaces:**
- Consumes: `WhaleEvent`, `Bias`, `paceToBpm`.
- Produces:
  - `eventToNote(e: WhaleEvent, scale: string[]): { note: string; velocity: number; kind: 'melodic' | 'perc' }` — buy picks from the upper half of the scale, sell from the lower; bigger notional → lower octave and higher velocity (log scale, velocity in [0.2, 1]); liquidation → `kind: 'perc'`.
  - `biasToScale(ratio: number): string[]` — `ratio > 0.15` → major pentatonic (C), `< -0.15` → minor pentatonic (C), else dorian.
  - `quantizeBurst(events: WhaleEvent[], slotMs: number, maxVoices = MAX_VOICES): WhaleEvent[][]` — group by slot, merge overflow into the loudest event of the slot (summing notional).
  - `class AudioEngine { start(): Promise<void> /* Tone.start() */; setPace(bpm: number): void; setBias(b: Bias): void; play(e: WhaleEvent): void; dispose(): void }`

- [ ] **Step 1: Failing tests**
  - `buy note is higher than sell note for the same size`.
  - `bigger notional → higher velocity`, velocity always within [0.2, 1].
  - `liquidation maps to perc`.
  - `biasToScale(0.5)` major, `(-0.5)` minor, `(0)` dorian.
  - `quantizeBurst of 100 events in one slot yields one group of ≤ 8 voices whose total notional equals the input total` (Review Focus 1).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement mapping; then `AudioEngine` with a `Tone.PolySynth` (melodic), a `Tone.MembraneSynth` (perc), a drone (`Tone.FatOscillator` → `Tone.Filter` → `Tone.Reverb`) whose LFO rate follows `Tone.Transport.bpm`; `play` buffers events and flushes through `quantizeBurst` on each 16th note. **Step 4:** PASS.
- [ ] **Step 5:** Manual check: `npm run dev`, open the page with replay ×60, listen for 2 min. Expected: audible acceleration on busy minutes, no clipping (add `Tone.Limiter` on master if any). Commit `feat: audio engine`.

### Task 7: Visual renderer

**Files:** Create `src/visual/layout.ts`, `src/visual/renderer.ts`, Test `tests/layout.test.ts`

**Interfaces:**
- Consumes: `Whale`, `WhaleEvent`, `SourceStatus`.
- Produces:
  - `orbitFor(whale: Whale, total: number, w: number, h: number): { radius: number; angularSpeed: number; size: number; phase: number }` — rank 1 closest to centre; size ∝ log(accountValue); phase deterministic from address hash (stable across reloads).
  - `class Renderer { constructor(canvas: HTMLCanvasElement, whales: Whale[]); onEvent(e: WhaleEvent): void; setPrice(px: number): void; setPace(tradesPerMin: number): void; setStatus(s: SourceStatus): void; frame(t: number): void }` — black background, price at centre, orbs, expanding rings (green buy `#3ddc97`, red sell `#ff5c7a`, white flash for liquidation), small pace gauge bottom-left, last 5 trades bottom-right in a muted font, status text only when not `live`.

- [ ] **Step 1: Failing tests:** `rank 1 has the smallest radius`, `radii stay inside min(w,h)/2`, `same address → same phase`, `anon events map to a free-floating ring at a random radius but never crash` (renderer with a stub 2D context).
- [ ] **Step 2:** FAIL. **Step 3:** Implement (rings live 1.5 s; cap at 300 alive rings). **Step 4:** PASS. Commit `feat: canvas renderer`.

### Task 8: App wiring

**Files:** Create `src/main.ts`, `src/ui/overlay.ts`; Modify `index.html`

**Interfaces:**
- Consumes: everything above.
- Produces: URL params `?mode=live|replay&date=YYYY-MM-DD&speed=10|60`; default `live`.

- [ ] **Step 1:** Overlay: full-screen "Click to listen" (title + one line explaining what you hear), mode/date/speed selectors read from `public/data/replays/index.json`.
- [ ] **Step 2:** On click: `audio.start()`, build source, route `onEvent` → `pace.push`, `audio.play`, `renderer.onEvent`; every 1 s `audio.setPace(paceToBpm(pace.tradesPerMin(now)))` and `renderer.setPace(...)`; `onBias` → `audio.setBias`; `onStatus` → `renderer.setStatus`; `requestAnimationFrame` → `renderer.frame`.
- [ ] **Step 3:** Manual check in the browser, both modes: live shows `connecting` then `live`; killing the network shows `reconnecting` then recovers (Review Focus 2); a calm live period still breathes (Review Focus 3); a replay file with `incomplete` entries shows a small note (Review Focus 5). `npm test` and `npm run build` pass. Commit `feat: wire live and replay into the app`.

### Task 9: CI, Pages, data refresh

**Files:** Create `.github/workflows/deploy.yml`, `.github/workflows/refresh-whales.yml`

- [ ] **Step 1:** `deploy.yml`: on push to `main` → `npm ci && npm test && npm run build` → `actions/upload-pages-artifact` (`dist/`) → `actions/deploy-pages`.
- [ ] **Step 2:** `refresh-whales.yml`: weekly cron (Monday 06:00 UTC) + manual dispatch → `npm run whales` → commit `public/data/whales.json` if changed.
- [ ] **Step 3:** Validate YAML with `npx action-validator` (or `actionlint` if installed). Commit `ci: pages deploy and weekly whale refresh`.

### Task 10: Documentation, pitch, publish

**Files:** Create `README.md`, `CLAUDE.md`, `communication/` (pitch video or GIF + `pitch.md`); Modify `ENGINEERING_LOG.md`; move `docs/specs/…` and `docs/superpowers/plans/…` into the repo's `docs/`.

- [ ] **Step 1:** README in the house style: one-click demo link (Pages), *Why this exists*, *What I'm demonstrating* (identified traders, not anonymous alerts; sound design mapping table: data → sound → image), mermaid architecture, *How whales are chosen* (exact thresholds from `config.ts`, leaderboard endpoint is unofficial), *Technical choices* (static site vs server vs TouchDesigner, from the spec), *Measured, not just claimed* (real numbers: whale trades/min observed on the replay day, number of whales kept, reconnection test result), *Limits* (10 000-fill cap, liquidation detection heuristic in live), disclaimer (no advice, no signal), run locally (`npm i`, `npm run dev`).
- [ ] **Step 2:** Record a ~60–90 s capture of replay ×60 (screen + audio) into `communication/`, with a Pages player page like the other repos.
- [ ] **Step 3:** **Ask the user before creating the GitHub repo** (`gh repo create valentinleconte/whale-pulse --public --source . --push`) and before enabling Pages.
- [ ] **Step 4:** After push, open the Pages URL and verify the demo loads, both modes play, and the README renders the mermaid diagram.
