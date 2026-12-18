import { AudioEngine } from './audio/engine';
import { PaceMeter, paceToBpm, paceWindowMs } from './engine/pace';
import { TickThrottle } from './audio/texture';
import { createLiveSource } from './sources/live';
import { createReplaySource, replayStart, type ReplayFile } from './sources/replay';
import { Renderer } from './visual/renderer';
import { loadJson } from './sources/loadJson';
import { readParams, showError, showOverlay, type Choice, type ReplayIndexEntry } from './ui/overlay';
import { showControls } from './ui/controls';
import { busiestStart, prepareReplay } from './engine/replayPlan';
import { isMover } from './engine/classify';
import { REPLAY_MAX_GAP_MS } from './config';
import type { EventSource, Whale } from './types';

async function boot() {
  const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
  const overlay = document.querySelector<HTMLElement>('#overlay')!;
  let whales: Whale[];
  try {
    whales = (await loadJson<{ whales: Whale[] }>('./data/whales.json')).whales;
  } catch (err) {
    console.error(err);
    showError(overlay, "The list of whales didn't load. Check your connection and try again.", 'Try again', () => location.reload());
    return;
  }
  const days = await loadJson<ReplayIndexEntry[]>('./data/replays/index.json').catch(() => []); // no replays: live still works

  const renderer = new Renderer(canvas, whales, document.createElement('canvas'));
  addEventListener('resize', () => renderer.resize());
  canvas.addEventListener('mousemove', (e) => canvas.classList.toggle('pointer', renderer.setHover(e.clientX, e.clientY)));
  canvas.addEventListener('mouseleave', () => renderer.setHover(-1e6, -1e6));
  const loop = (t: number) => {
    renderer.frame(t);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  const menu = () => {
    overlay.style.display = '';
    showOverlay(overlay, days, readParams(location.search, days), (c) => {
      start(c, whales, renderer).catch((err) => {
        console.error(err);
        const what = c.mode === 'replay' ? `The replay of ${c.date} didn't load.` : "The live piece didn't start.";
        showError(overlay, `${what} Check your connection and try again.`, 'Back to the menu', menu);
      });
    });
  };
  menu();
}

async function start(c: Choice, whales: Whale[], renderer: Renderer) {
  const audio = new AudioEngine();
  await audio.start(); // first: browsers only allow sound right after the click
  let raw: ReplayFile | undefined;
  if (c.mode === 'replay') {
    try {
      raw = await loadJson<ReplayFile>(`./data/replays/${c.date}.json`);
    } catch (err) {
      audio.dispose(); // or the heartbeat would go on behind the error message
      throw err;
    }
    renderer.setWhales(raw.roster ?? whales);
  }

  let source: EventSource;
  // pace is measured on the source's own clock: wall time in live, simulated time in replay
  let clock = () => Date.now();
  let replayPause: (p: boolean) => void = () => {};
  if (raw) {
    if (raw.meta.incomplete.length) renderer.setNote(`history incomplete for ${raw.meta.incomplete.length} of ${raw.meta.whales} whales on this day`);
    // play from the busiest moment if asked, with long silences shrunk to REPLAY_MAX_GAP_MS
    const file = prepareReplay(raw, { from: c.start === 'peak' ? busiestStart(raw.events.filter(isMover)) : undefined, maxGapMs: REPLAY_MAX_GAP_MS });
    source = createReplaySource(file, c.speed);
    // pace is counted on the playback timeline (silences compressed), the day's pace played faster
    let t0 = Date.now();
    let pausedAt: number | null = null;
    clock = () => replayStart(file) + ((pausedAt ?? Date.now()) - t0) * c.speed;
    replayPause = (p) => {
      if (p) pausedAt = Date.now();
      else if (pausedAt !== null) { t0 += Date.now() - pausedAt; pausedAt = null; }
    };
  } else {
    source = createLiveSource(whales);
  }

  const pace = new PaceMeter(paceWindowMs(c.mode === 'replay' ? c.speed : 1));
  const market = new PaceMeter();
  const dropThrottle = new TickThrottle(20);
  source.start({
    onTrade: (t) => {
      market.push({ ...t, time: Date.now(), px: 0, sz: 0, whales: [], isLiquidation: false, taker: true });
      audio.tick(t);
      if (dropThrottle.allow(performance.now())) renderer.onMarketTrade(t.side);
    },
    onFlow: (e) => {
      if (e.realTime) renderer.setClock(new Date(e.realTime).toISOString().slice(11, 16) + ' UTC');
      pace.push(e);
    },
    onEvent: (e) => {
      audio.play(e);
      renderer.onEvent(e);
    },
    onBias: (b) => audio.setBias(b),
    onPositions: (p) => renderer.setPositions(p),
    onPrice: (px) => renderer.setPrice(px),
    onStatus: (s) => renderer.setStatus(s),
  });

  showControls(document.querySelector<HTMLElement>('#controls')!, {
    canPause: !!source.pause,
    onPause: (p) => {
      if (p) source.pause?.();
      else source.resume?.();
      replayPause(p);
      audio.setPaused(p);
      renderer.setPaused(p);
    },
    onVolume: (v) => audio.setVolume(v),
    onMute: (m) => audio.setMuted(m),
    onMenu: () => location.reload(), // the URL keeps the current choice, so the menu reopens pre-filled
  });
  audio.setVolume(0.8);

  if (import.meta.env.DEV) Object.assign(window, { __whalePulse: { audio, pace, clock, renderer, whales } });

  setInterval(() => {
    const usdPerMin = pace.notionalPerMin(clock());
    audio.setPace(paceToBpm(usdPerMin));
    renderer.setPace(usdPerMin);
    renderer.setMarketPace(market.tradesPerMin(Date.now()));
  }, 1000);
}

boot();
