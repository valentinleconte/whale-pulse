import type { WhaleEvent } from '../types';
import type { ReplayFile } from '../sources/replay';

const MIN = 60_000;

/**
 * A whale day is mostly silence (2026-12-04: 18.5 h of its 23.6 h are gaps > 10 min). Shrink every
 * gap longer than `maxGapMs` to exactly `maxGapMs` on the playback timeline. `time` becomes the
 * playback time; `realTime` keeps when it really happened.
 */
export function compressSilences(events: WhaleEvent[], maxGapMs: number): WhaleEvent[] {
  let shift = 0;
  return events.map((e, i) => {
    const real = e.realTime ?? e.time;
    if (i > 0) {
      const prevReal = events[i - 1].realTime ?? events[i - 1].time;
      shift += Math.max(0, real - prevReal - maxGapMs);
    }
    return { ...e, realTime: real, time: real - shift };
  });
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
