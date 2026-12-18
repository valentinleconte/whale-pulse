import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { checkWhales } from '../src/engine/selectWhales';
import { prepareReplay } from '../src/engine/replayPlan';
import { isMover } from '../src/engine/classify';
import type { ReplayFile } from '../src/sources/replay';
import type { Whale } from '../src/types';

const read = (f: string) => JSON.parse(readFileSync(`public/data/${f}`, 'utf8'));
const replays = readdirSync('public/data/replays').filter((f) => f !== 'index.json');

// These run before every deploy and before the weekly refresh commits its list.
describe('committed data', () => {
  it('whales.json is a full, valid list', () => expect(checkWhales(read('whales.json').whales)).toEqual([]));
  it.each(replays)('%s carries every whale it plays', (f) => {
    const file = read(`replays/${f}`) as ReplayFile;
    const known = new Set(file.roster!.map((w) => w.address));
    expect(file.events.flatMap((e) => e.whales).filter((a) => a !== 'anon' && !known.has(a))).toEqual([]);
    expect(file.roster).toHaveLength(file.meta.whales);
  });
  it.each(replays)('%s has orders to play, and the menu announces the right number', (f) => {
    const file = read(`replays/${f}`) as ReplayFile;
    const movers = file.events.filter(isMover).length;
    expect(movers).toBeGreaterThan(0);
    const entry = read('replays/index.json').find((d: { date: string }) => d.date === file.meta.date);
    expect(entry).toMatchObject({ orders: file.events.length, movers, incomplete: file.meta.incomplete.length });
  });
  it('prepareReplay keeps the roster', () => {
    const file = read(`replays/${replays[0]}`) as ReplayFile;
    expect(prepareReplay(file, { maxGapMs: 1000 }).roster).toEqual(file.roster);
  });
});

describe('checkWhales', () => {
  const list = (n: number): Whale[] => Array.from({ length: n }, (_, i) => ({ address: '0x' + String(i).padStart(40, '0'), label: 'w', accountValue: 2e6, rank: i + 1 }));
  it('accepts a full list', () => expect(checkWhales(list(50))).toEqual([]));
  it('refuses a short list (leaderboard broken or changed)', () => expect(checkWhales(list(12))).toEqual(['12 whales instead of 50']));
  it('refuses duplicates, bad addresses and missing account values', () => {
    const l = list(50);
    l[1] = { ...l[1], address: l[0].address };
    l[2] = { ...l[2], address: '0xABC' };
    l[3] = { ...l[3], accountValue: NaN };
    expect(checkWhales(l)).toHaveLength(3);
  });
});
