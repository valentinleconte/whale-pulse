import { describe, it, expect } from 'vitest';
import { nicknameFor, displayName, formatPosition, usd } from '../src/visual/names';

const addr = (i: number) => '0x' + i.toString(16).padStart(40, '0');

describe('nicknameFor', () => {
  it('is stable for an address', () => expect(nicknameFor(addr(7))).toBe(nicknameFor(addr(7))));
  it('looks like "Adjective Creature"', () => expect(nicknameFor(addr(3))).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/));
  it('rarely collides across 50 whales', () => {
    expect(new Set(Array.from({ length: 50 }, (_, i) => nicknameFor(addr(i * 7919)))).size).toBeGreaterThanOrEqual(45);
  });
});

describe('displayName', () => {
  it('keeps a real leaderboard name, replaces a short address', () => {
    expect(displayName({ address: addr(1), label: 'Moby', accountValue: 1, rank: 1 })).toBe('Moby');
    expect(displayName({ address: addr(1), label: '0x0000…0001', accountValue: 1, rank: 1 })).toBe(nicknameFor(addr(1)));
  });
});

describe('formatPosition', () => {
  it('reads long, short and flat', () => {
    expect(formatPosition(12.345)).toBe('long 12.3 BTC');
    expect(formatPosition(-4)).toBe('short 4.0 BTC');
    expect(formatPosition(0)).toBe('flat on BTC');
    expect(formatPosition(undefined)).toBe('BTC position unknown');
  });
});

describe('usd', () => {
  it('never rounds money down to nothing', () => {
    expect([usd(0), usd(37.4), usd(999), usd(1500), usd(450_000), usd(999_900), usd(1_250_000)]).toEqual(['$0', '$37', '$999', '$2k', '$450k', '$1.0M', '$1.3M']);
  });
});
