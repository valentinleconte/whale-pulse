import { describe, it, expect } from 'vitest';
import { candidates, selectWhales, type LeaderboardRow } from '../src/engine/selectWhales';

const row = (addr: string, av: number, monthVlm: number, allPnl: number, name: string | null = null): LeaderboardRow => ({
  ethAddress: addr, accountValue: String(av), displayName: name,
  windowPerformances: [['day', { pnl: '0', roi: '0', vlm: '0' }], ['month', { pnl: '0', roi: '0', vlm: String(monthVlm) }], ['allTime', { pnl: String(allPnl), roi: '0', vlm: '0' }]],
});
const A = '0x1234' + 'a'.repeat(32) + 'abcd';

describe('candidates', () => {
  it('drops idle, market-maker-like, losing and small accounts; sorts by accountValue', () => {
    const rows = [
      row('0xidle', 5e8, 0, 1e6),          // idle
      row('0xmm', 5e7, 5e7 * 400, 1e6),    // turnover 400 → market maker
      row('0xloser', 4e7, 4e7, -1),        // unprofitable
      row('0xsmall', 5e5, 5e5, 1),         // < 1M
      row('0xok2', 2e7, 2e8, 1),
      row('0xok1', 3e7, 3e8, 1),
    ];
    expect(candidates(rows).map((r) => r.ethAddress)).toEqual(['0xok1', '0xok2']);
  });
});

describe('selectWhales', () => {
  it('drops whales with no BTC activity and keeps order by accountValue', () => {
    const rows = [row('0xa', 3e7, 3e7, 1), row('0xb', 2e7, 2e7, 1), row('0xc', 1e7, 1e7, 1)];
    const w = selectWhales(rows, new Map([['0xa', 3], ['0xb', 0], ['0xc', 1]]), 50);
    expect(w.map((x) => [x.address, x.rank])).toEqual([['0xa', 1], ['0xc', 2]]);
  });
  it('caps at n', () => {
    const rows = [row('0xa', 3e7, 3e7, 1), row('0xc', 1e7, 1e7, 1)];
    expect(selectWhales(rows, new Map([['0xa', 1], ['0xc', 1]]), 1)).toHaveLength(1);
  });
  it('labels missing displayName as 0x1234…abcd and lower-cases addresses', () => {
    const w = selectWhales([row(A.toUpperCase().replace('0X', '0x'), 3e7, 3e7, 1)], new Map([[A, 1]]), 5);
    expect(w[0].label).toBe('0x1234…abcd');
    expect(w[0].address).toBe(A);
  });
  it('keeps a displayName when present', () => {
    expect(selectWhales([row('0xa', 3e7, 3e7, 1, 'Moby')], new Map([['0xa', 1]]), 5)[0].label).toBe('Moby');
  });
});
