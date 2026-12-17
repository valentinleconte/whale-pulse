import { AudioEngine } from './audio/engine';
import { PaceMeter, paceToBpm } from './engine/pace';
import { TickThrottle } from './audio/texture';
import { createLiveSource } from './sources/live';
import { createReplaySource, replayStart, type ReplayFile } from './sources/replay';
import { Renderer } from './visual/renderer';
import { readParams, showOverlay, type Choice, type ReplayIndexEntry } from './ui/overlay';
import type { EventSource, Whale } from './types';

async function boot() {
  const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
  const overlay = document.querySelector<HTMLElement>('#overlay')!;
  const { whales } = (await fetch('./data/whales.json').then((r) => r.json())) as { whales: Whale[] };
  const days = (await fetch('./data/replays/index.json').then((r) => r.json()).catch(() => [])) as ReplayIndexEntry[];

  const renderer = new Renderer(canvas, whales);
  addEventListener('resize', () => renderer.resize());
  const loop = (t: number) => {
    renderer.frame(t);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  showOverlay(overlay, days, readParams(location.search, days), (c) => start(c, whales, renderer));
}

async function start(c: Choice, whales: Whale[], renderer: Renderer) {
  const audio = new AudioEngine();
  await audio.start();

  let source: EventSource;
  // pace is measured on the source's own clock: wall time in live, simulated time in replay
  let clock = () => Date.now();
  if (c.mode === 'replay') {
    const file = (await fetch(`./data/replays/${c.date}.json`).then((r) => r.json())) as ReplayFile;
    if (file.meta.incomplete.length) renderer.setNote(`history incomplete for ${file.meta.incomplete.length} of ${file.meta.whales} whales on this day`);
    source = createReplaySource(file, c.speed);
    const t0 = Date.now();
    // trades per *simulated* minute: the day's real pace, just played faster
    clock = () => replayStart(file) + (Date.now() - t0) * c.speed;
  } else {
    source = createLiveSource(whales);
  }

  const pace = new PaceMeter();
  const market = new PaceMeter();
  const dropThrottle = new TickThrottle(20);
  source.start({
    onTrade: (t) => {
      market.push({ ...t, time: Date.now(), px: 0, sz: 0, whales: [], isLiquidation: false });
      audio.tick(t);
      if (dropThrottle.allow(performance.now())) renderer.onMarketTrade(t.side);
    },
    onEvent: (e) => {
      pace.push(e);
      audio.play(e);
      renderer.onEvent(e);
    },
    onBias: (b) => audio.setBias(b),
    onPrice: (px) => renderer.setPrice(px),
    onStatus: (s) => renderer.setStatus(s),
  });

  if (import.meta.env.DEV) Object.assign(window, { __whalePulse: { audio, pace, clock } });

  setInterval(() => {
    const tpm = pace.tradesPerMin(clock());
    audio.setPace(paceToBpm(tpm));
    renderer.setPace(tpm);
    renderer.setMarketPace(market.tradesPerMin(Date.now()));
  }, 1000);
}

boot();
