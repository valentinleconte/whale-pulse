import { describe, it, expect } from 'vitest';
import { readParams } from '../src/ui/overlay';

const days = [{ date: '2026-12-04', orders: 3335, movers: 84, incomplete: 0 }];
describe('readParams', () => {
  it('defaults to live', () => expect(readParams('', days)).toEqual({ mode: 'live', date: '2026-12-04', speed: 60, start: 'day' }));
  it('reads a replay', () => expect(readParams('?mode=replay&date=2026-12-04&speed=10', days)).toEqual({ mode: 'replay', date: '2026-12-04', speed: 10, start: 'day' }));
  it('falls back to live when no replay exists', () => expect(readParams('?mode=replay', []).mode).toBe('live'));
  it('ignores an unknown date', () => expect(readParams('?mode=replay&date=1999-01-01', days).date).toBe('2026-12-04'));
});

describe('readParams start', () => {
  it('reads start=peak, defaults to the start of the day', () => {
    expect(readParams('?mode=replay&start=peak', days).start).toBe('peak');
    expect(readParams('?mode=replay', days).start).toBe('day');
  });
});
