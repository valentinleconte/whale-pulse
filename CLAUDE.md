# whale-pulse — notes for AI assistants

Static site (Vite + TypeScript). No backend, no API key. BTC only.

- `npm test` — Vitest, must stay green. Pure logic is in `src/engine`, `src/audio/mapping.ts`,
  `src/audio/texture.ts`, `src/visual/layout.ts`, `src/visual/names.ts`; keep I/O (`src/sources`) and rendering thin around it.
- `npm run whales` / `npm run replay -- YYYY-MM-DD` hit Hyperliquid's public API; they sleep 1.5 s
  between calls on purpose (rate limit, see ENGINEERING_LOG §4). Don't speed them up.
- All thresholds live in `src/config.ts`; the README quotes them — update both together.
- Every real bug or surprising API behaviour goes in `ENGINEERING_LOG.md` as
  symptom → root cause → fix. Don't write claims in the README that aren't measured.
- Never add anything that places orders or reads private data.
