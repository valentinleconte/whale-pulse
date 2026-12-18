import { MOVER_MIN_NOTIONAL } from '../config';
import type { WhaleEvent } from '../types';
import type { ReplayFile } from '../sources/replay';

const MIN = 60_000;

/**
 * A whale day is mostly silence. Every gap longer than `maxGapMs` between two big orders (aggressive or
 * not, >= MOVER_MIN_NOTIONAL) is played as exactly `maxGapMs`; the smaller orders in it only feed the
 * heartbeat, so they are squeezed along, in proportion. `time` becomes the playback time; `realTime`
 * keeps when it really happened.
 */
export function compressSilences(events: WhaleEvent[], maxGapMs: number): WhaleEvent[] {
  const real = (e: WhaleEvent) => e.realTime ?? e.time;
  const out: WhaleEvent[] = [];
  let from = 0; // last order that keeps its place: a big one, or the first of the day
  for (let i = 0; i < events.length; i++) {
    if (i === 0) { out.push({ ...events[0], realTime: real(events[0]) }); continue; }
    if (events[i].notional < MOVER_MIN_NOTIONAL && i < events.length - 1) continue;
    const gap = real(events[i]) - real(events[from]);
    const scale = gap > maxGapMs ? maxGapMs / gap : 1;
    for (let k = from + 1; k <= i; k++) {
      out.push({ ...events[k], realTime: real(events[k]), time: out[from].time + (real(events[k]) - real(events[from])) * scale });
    }
    from = i;
  }
  return out;
}

/** Real time 2 minutes before the densest 10-minute window of the day (never before the first event). */
export function busiestStart(events: WhaleEvent[], windowMs = 10 * MIN): number {
  if (!events.length) return 0;
  let best = 0;
  let bestCount = 0;
  let j = 0;
  for (let i = 0; i < events.length; i++) {
    while (events[j].time < events[i].time - windowMs) j++;
    if (i - j + 1 > bestCount) {
      bestCount = i - j + 1;
      best = j;
    }
  }
  return Math.max(events[0].time, events[best].time - 2 * MIN);
}

/** What the replay source actually plays: from `from` (real time) on, with silences compressed. */
export function prepareReplay(file: ReplayFile, { from, maxGapMs }: { from?: number; maxGapMs: number }): ReplayFile {
  const kept = from === undefined ? file.events : file.events.filter((e) => e.time >= from);
  const events = compressSilences(kept, maxGapMs);
  return { ...file, meta: { ...file.meta, startTime: events[0]?.time ?? file.meta.startTime }, events };
}
