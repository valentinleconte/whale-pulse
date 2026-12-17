import { orbitFor } from './layout';
import { shortAddress } from '../engine/selectWhales';
import type { SourceStatus, Whale, WhaleEvent } from '../types';

const BUY = '#3ddc97';
const SELL = '#ff5c7a';
const LIQ = '#ffffff';
const RING_LIFE_MS = 1500;
const MAX_RINGS = 300;

interface Ring { x: number; y: number; born: number; maxR: number; color: string; width: number }
interface Orb { whale: Whale; radius: number; speed: number; size: number; phase: number; flash: number; color: string }

const usd = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1e3)}k`);

/** Black field, BTC price at the centre, one orb per whale, a ring for every trade. */
export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private orbs = new Map<string, Orb>();
  private rings: Ring[] = [];
  private recent: string[] = [];
  private price = 0;
  private pace = 0;
  private marketPace = 0;
  private drops: { x: number; y: number; born: number; color: string }[] = [];
  private status: SourceStatus = 'connecting';
  private note = '';
  private now = 0;
  private liqFlash = -1e9;
  private w = 0;
  private h = 0;

  constructor(private canvas: HTMLCanvasElement, private whales: Whale[]) {
    this.ctx = canvas.getContext('2d')!;
    this.resize();
  }

  resize(): void {
    const dpr = (globalThis as { devicePixelRatio?: number }).devicePixelRatio ?? 1;
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    this.canvas.width = this.w * dpr;
    this.canvas.height = this.h * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const old = this.orbs;
    this.orbs = new Map(
      this.whales.map((wh) => {
        const o = orbitFor(wh, this.whales.length, this.w, this.h);
        const prev = old.get(wh.address);
        return [wh.address, { whale: wh, radius: o.radius, speed: o.angularSpeed, size: o.size, phase: o.phase, flash: prev?.flash ?? -1e9, color: prev?.color ?? BUY }];
      }),
    );
  }

  ringCount(): number {
    return this.rings.length;
  }

  private posOf(o: Orb, t: number) {
    const a = o.phase + (o.speed * t) / 1000;
    return { x: this.w / 2 + Math.cos(a) * o.radius, y: this.h / 2 + Math.sin(a) * o.radius };
  }

  onEvent(e: WhaleEvent): void {
    const color = e.isLiquidation ? LIQ : e.side === 'buy' ? BUY : SELL;
    const mag = Math.min(1, Math.max(0, (Math.log10(Math.max(e.notional, 1)) - 4) / 4));
    const ring = { born: this.now, maxR: 20 + 160 * mag, color, width: 1 + 3 * mag };
    if (e.isLiquidation) this.liqFlash = this.now;
    let placed = false;
    for (const addr of e.whales) {
      const o = this.orbs.get(addr);
      if (!o) continue;
      o.flash = this.now;
      o.color = color;
      this.rings.push({ ...this.posOf(o, this.now), ...ring });
      placed = true;
    }
    if (!placed) {
      // anonymous whale: a free-floating ring somewhere in the field
      const R = Math.min(this.w, this.h) / 2;
      const a = Math.random() * Math.PI * 2;
      const r = R * (0.2 + 0.75 * Math.random());
      this.rings.push({ x: this.w / 2 + Math.cos(a) * r, y: this.h / 2 + Math.sin(a) * r, ...ring });
    }
    if (this.rings.length > MAX_RINGS) this.rings = this.rings.slice(this.rings.length - MAX_RINGS);
    const first = e.whales[0];
    const who = first === 'anon' ? 'anon' : (this.orbs.get(first)?.whale.label ?? shortAddress(first));
    this.recent.unshift(`${e.isLiquidation ? 'LIQ ' : ''}${e.side === 'buy' ? 'BUY ' : 'SELL'} ${usd(e.notional).padStart(7)}  ${who}`);
    this.recent = this.recent.slice(0, 5);
  }

  /** Market rain: a faint dot somewhere in the field for a (throttled) BTC trade by anyone. */
  onMarketTrade(side: 'buy' | 'sell'): void {
    const R = Math.min(this.w, this.h) / 2;
    const a = Math.random() * Math.PI * 2;
    const r = R * Math.sqrt(Math.random()) * 0.98;
    this.drops.push({ x: this.w / 2 + Math.cos(a) * r, y: this.h / 2 + Math.sin(a) * r, born: this.now, color: side === 'buy' ? BUY : SELL });
    if (this.drops.length > 200) this.drops = this.drops.slice(-200);
  }

  setMarketPace(tradesPerMin: number): void { this.marketPace = tradesPerMin; }
  dropCount(): number { return this.drops.length; }
  setPrice(px: number): void { this.price = px; }
  setPace(tradesPerMin: number): void { this.pace = tradesPerMin; }
  setStatus(s: SourceStatus): void { this.status = s; }
  /** A small persistent caption (e.g. "replay incomplete for 3 whales"). */
  setNote(text: string): void { this.note = text; }

  frame(t: number): void {
    this.now = t;
    const { ctx, w, h } = this;
    ctx.fillStyle = 'rgba(0,0,0,0.28)'; // short trails
    ctx.fillRect(0, 0, w, h);

    const lf = 1 - (t - this.liqFlash) / 600; // liquidation flash
    if (lf > 0) {
      ctx.fillStyle = `rgba(255,255,255,${0.12 * lf})`;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.strokeStyle = 'rgba(255,255,255,0.035)'; // orbit guides
    ctx.lineWidth = 1;
    for (const o of this.orbs.values()) {
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, o.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    this.drops = this.drops.filter((d) => t - d.born < 600);
    for (const d of this.drops) {
      ctx.globalAlpha = 0.45 * (1 - (t - d.born) / 600);
      ctx.fillStyle = d.color;
      ctx.fillRect(d.x - 1, d.y - 1, 2, 2);
    }
    ctx.globalAlpha = 1;

    this.rings = this.rings.filter((r) => t - r.born < RING_LIFE_MS);
    for (const r of this.rings) {
      const k = (t - r.born) / RING_LIFE_MS;
      ctx.globalAlpha = (1 - k) * 0.9;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width;
      ctx.beginPath();
      ctx.arc(r.x, r.y, 2 + r.maxR * Math.sqrt(k), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    for (const o of this.orbs.values()) {
      const p = this.posOf(o, t);
      const f = Math.max(0, 1 - (t - o.flash) / 900);
      ctx.fillStyle = f > 0 ? o.color : 'rgba(255,255,255,0.35)';
      ctx.globalAlpha = 0.35 + 0.65 * f;
      ctx.beginPath();
      ctx.arc(p.x, p.y, o.size * (1 + f), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '200 34px ui-sans-serif, system-ui, sans-serif';
    if (this.price) ctx.fillText(this.price.toLocaleString('en-US', { maximumFractionDigits: 0 }), w / 2, h / 2);
    ctx.font = '500 11px ui-monospace, monospace';
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.fillText('BTC-PERP · HYPERLIQUID', w / 2, h / 2 + 30);

    ctx.textAlign = 'left';
    ctx.fillText(`PACE  ${this.pace.toFixed(0)} whale trades / min`, 24, h - 40);
    if (this.marketPace) {
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillText(`market  ${this.marketPace.toFixed(0)} BTC trades / min`, 24, h - 58);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(24, h - 28, 160, 3);
    ctx.fillStyle = BUY;
    ctx.fillRect(24, h - 28, 160 * Math.min(1, Math.log1p(this.pace) / Math.log1p(60)), 3);

    ctx.textAlign = 'right';
    this.recent.forEach((line, i) => {
      ctx.fillStyle = `rgba(255,255,255,${0.55 - i * 0.1})`;
      ctx.fillText(line, w - 24, h - 28 - i * 16);
    });

    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    if (this.status !== 'live') ctx.fillText(this.status === 'replay' ? 'REPLAY' : this.status === 'ended' ? 'REPLAY ENDED — reload to choose another' : `${this.status.toUpperCase()}…`, w / 2, 28);
    if (this.note) ctx.fillText(this.note, w / 2, 46);
  }
}
