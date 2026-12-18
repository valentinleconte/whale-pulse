import { computeBias } from '../engine/bias';
import { isMover } from '../engine/classify';
import type { EventSource, Whale, WhaleEvent } from '../types';

export interface ReplayFile {
  meta: { date: string; startTime: number; endTime: number; whales: number; incomplete: string[] };
  /** Every order of the whales; `isMover` picks the ones that are played. */
  events: WhaleEvent[];
  /** The whales as they were when the file was built: whales.json changes every week, a recorded day doesn't. */
  roster?: Whale[];
}

const TICK_MS = 50;

/** Skip the silent start of the day: begin one (simulated) minute before the first whale trade. */
export function replayStart(file: ReplayFile): number {
  const first = file.events[0]?.time;
  return first === undefined ? file.meta.startTime : Math.max(file.meta.startTime, first - 60_000);
}

/**
 * Plays a recorded day back at `speed`× real time. Bias is approximated from the
 * whales' net size accumulated during the replay (positions before the day are unknown).
 */
export function createReplaySource(file: ReplayFile, speed: number, deps: { now?: () => number } = {}): EventSource {
  const now = deps.now ?? Date.now;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let t0 = 0;
  let pausedAt: number | null = null;
  let tick = () => {};
  return {
    pause() {
      if (pausedAt !== null) return;
      pausedAt = now();
      clearTimeout(timer);
    },
    resume() {
      if (pausedAt === null) return;
      t0 += now() - pausedAt; // the paused span never happened, on the playback clock
      pausedAt = null;
      tick();
    },
    start(h) {
      h.onStatus('replay');
      t0 = now();
      const from = replayStart(file);
      let i = 0;
      const net = new Map<string, number>();
      let lastBias = 0;
      tick = () => {
        if (pausedAt !== null) return;
        const simTime = from + (now() - t0) * speed;
        let px = 0;
        while (i < file.events.length && file.events[i].time <= simTime) {
          const e = file.events[i++];
          h.onFlow?.(e);
          if (isMover(e)) h.onEvent(e);
          px = e.px;
          for (const w of e.whales) net.set(w, (net.get(w) ?? 0) + (e.side === 'buy' ? e.sz : -e.sz));
        }
        if (px) h.onPositions?.(net);
        if (px) h.onPrice(px);
        if (px && now() - lastBias >= 1000) {
          lastBias = now();
          h.onBias(computeBias([...net.values()].map((szi) => ({ szi, px }))));
        }
        if (i < file.events.length) timer = setTimeout(tick, TICK_MS);
        else h.onStatus('ended');
      };
      tick();
    },
    stop() {
      clearTimeout(timer);
    },
  };
}
