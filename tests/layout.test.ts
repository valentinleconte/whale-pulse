import { describe, it, expect } from 'vitest';
import { tagSide, orbitFor } from '../src/visual/layout';
import { Renderer } from '../src/visual/renderer';
import type { Whale } from '../src/types';

const whale = (rank: number, address = '0x' + String(rank).padStart(40, '0')): Whale => ({ address, label: 'w', accountValue: 1e7 * (51 - rank), rank });
const whales = Array.from({ length: 50 }, (_, i) => whale(i + 1));

describe('orbitFor', () => {
  it('rank 1 has the smallest radius', () => {
    const r = whales.map((w) => orbitFor(w, 50, 1600, 900).radius);
    expect(Math.min(...r)).toBe(r[0]);
  });
  it('radii stay inside min(w,h)/2', () => {
    for (const w of whales) expect(orbitFor(w, 50, 1600, 900).radius).toBeLessThanOrEqual(450);
  });
  it('same address → same phase', () => {
    expect(orbitFor(whale(3, '0xabc'), 50, 800, 800).phase).toBe(orbitFor(whale(7, '0xabc'), 50, 800, 800).phase);
  });
  it('handles a single whale', () => {
    expect(Number.isFinite(orbitFor(whale(1), 1, 800, 800).radius)).toBe(true);
  });
});

// a 2D context where every method is a no-op and every property accepts writes
const stubCtx = () =>
  new Proxy({} as Record<string | symbol, unknown>, {
    get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })),
    set: (t, k, v) => ((t[k] = v), true),
  });
const stubCanvas = () => ({ width: 800, height: 600, clientWidth: 800, clientHeight: 600, getContext: () => stubCtx() }) as unknown as HTMLCanvasElement;

describe('Renderer', () => {
  it('anon events and unknown whales never crash; rings are capped and expire', () => {
    const r = new Renderer(stubCanvas(), whales, stubCanvas());
    r.setPrice(45000);
    r.setPace(12);
    r.setStatus('reconnecting');
    for (let i = 0; i < 1000; i++) {
      r.onEvent({ time: i, side: i % 2 ? 'buy' : 'sell', px: 45000, sz: 1, notional: 1e6, whales: i % 3 ? ['anon'] : ['0xunknown', whales[0].address], isLiquidation: i % 50 === 0 });
    }
    expect(() => r.frame(1000)).not.toThrow();
    expect(r.ringCount()).toBeLessThanOrEqual(300);
    r.frame(10_000);
    expect(r.ringCount()).toBe(0);
  });
});

describe('Renderer market rain', () => {
  it('caps and expires drops', () => {
    const r = new Renderer(stubCanvas(), whales, stubCanvas());
    for (let i = 0; i < 500; i++) r.onMarketTrade(i % 2 ? 'buy' : 'sell');
    expect(r.dropCount()).toBeLessThanOrEqual(200);
    r.frame(5000);
    expect(r.dropCount()).toBe(0);
  });
});

describe('Renderer.orbAt', () => {
  it('finds the whale under the pointer and nothing in empty space', () => {
    const r = new Renderer(stubCanvas(), whales, stubCanvas());
    r.frame(0);
    const w = whales[4];
    const o = orbitFor(w, 50, 800, 600);
    const x = 400 + Math.cos(o.phase) * o.radius, y = 300 + Math.sin(o.phase) * o.radius;
    expect(r.orbAt(x + 2, y - 2)?.address).toBe(w.address);
    expect(r.orbAt(-50, -50)).toBeNull();
  });
});

describe('tagSide', () => {
  it('writes to the right of an orb, except where that would run over the price', () => {
    expect(tagSide(100, 50, 800, 600)).toBe('right'); // far above the price
    expect(tagSide(330, 300, 800, 600)).toBe('left'); // just left of the price
    expect(tagSide(470, 300, 800, 600)).toBe('right'); // right of the price: already outward
  });
});

describe('Renderer HUD', () => {
  it('never blacks out part of the field', () => {
    const opaque: number[][] = [];
    const canvas = stubCanvas();
    const ctx = new Proxy({ fillStyle: '' } as Record<string, unknown>, {
      get: (t, k) => (k === 'fillRect' ? (...a: number[]) => { if (t.fillStyle === '#000') opaque.push(a); } : k in t ? t[k as string] : () => ({ addColorStop() {} })),
      set: (t, k, v) => { t[k as string] = v; return true; },
    });
    (canvas as unknown as { getContext: () => unknown }).getContext = () => ctx;
    const r = new Renderer(canvas, whales, stubCanvas());
    r.setPrice(45000);
    r.frame(0);
    expect(opaque).toEqual([]);
  });
});
