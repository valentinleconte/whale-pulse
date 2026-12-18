import { collides, hudLayout, orbitFor, placeTag } from './layout';
import { shortAddress } from '../engine/selectWhales';
import { displayName, formatPosition } from './names';
import type { SourceStatus, Whale, WhaleEvent } from '../types';

const BUY = '#3ddc97';
const SELL = '#ff5c7a';
const LIQ = '#ffffff';
const RING_LIFE_MS = 1500;
const MAX_RINGS = 300;
const TAG_MIN_NOTIONAL = 250_000; // big trades get the whale's name next to its orb
const TAG_LIFE_MS = 2500;

interface Ring { x: number; y: number; born: number; maxR: number; color: string; width: number }
interface Orb { whale: Whale; radius: number; speed: number; size: number; phase: number; flash: number; color: string }

const usd = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1e3)}k`);

/** Black field, BTC price at the centre, one orb per whale, a ring for every trade. */
export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private fieldCtx: CanvasRenderingContext2D;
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
  private hovered: string | null = null;
  private positions = new Map<string, number>();
  private tags: { addr: string; born: number; text: string; color: string }[] = [];
  private clock = '';
  private paused = false;
  private w = 0;
  private h = 0;

  /** `field` is an offscreen canvas: orbs and rings leave trails there, text is drawn over a fresh copy. */
  constructor(private canvas: HTMLCanvasElement, private whales: Whale[], private field: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.fieldCtx = field.getContext('2d')!;
    this.resize();
  }

  resize(): void {
    const dpr = (globalThis as { devicePixelRatio?: number }).devicePixelRatio ?? 1;
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    this.canvas.width = this.w * dpr;
    this.canvas.height = this.h * dpr;
    this.field.width = this.canvas.width;
    this.field.height = this.canvas.height;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.fieldCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const old = this.orbs;
    this.orbs = new Map(
      this.whales.map((wh) => {
        const o = orbitFor(wh, this.whales.length, this.w, this.h);
        const prev = old.get(wh.address);
        return [wh.address, { whale: wh, radius: o.radius, speed: o.angularSpeed, size: o.size, phase: o.phase, flash: prev?.flash ?? -1e9, color: prev?.color ?? BUY }];
      }),
    );
  }

  /** A replay brings the whale list of its own day. */
  setWhales(whales: Whale[]): void {
    this.whales = whales;
    this.resize();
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
    const firstOrb = this.orbs.get(first);
    const who = first === 'anon' ? 'anon' : firstOrb ? displayName(firstOrb.whale) : shortAddress(first);
    if (firstOrb && e.notional >= TAG_MIN_NOTIONAL) {
      this.tags = [...this.tags.filter((t) => t.addr !== first), { addr: first, born: this.now, text: `${who} · ${e.side} ${usd(e.notional)}`, color }].slice(-6);
    }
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

  /** The whale orb under (x, y) in CSS pixels, or null. */
  orbAt(x: number, y: number): Whale | null {
    let best: Whale | null = null;
    let bestD = Infinity;
    for (const o of this.orbs.values()) {
      const p = this.posOf(o, this.now);
      const d = Math.hypot(p.x - x, p.y - y);
      if (d <= Math.max(14, o.size * 2) && d < bestD) {
        best = o.whale;
        bestD = d;
      }
    }
    return best;
  }

  setHover(x: number, y: number): boolean {
    this.hovered = this.orbAt(x, y)?.address ?? null;
    return this.hovered !== null;
  }
  setPositions(p: Map<string, number>): void { this.positions = new Map(p); }
  /** Replay: the day's real time being played, e.g. "12:20 UTC". */
  setClock(text: string): void { this.clock = text; }
  setPaused(p: boolean): void { this.paused = p; }
  setMarketPace(tradesPerMin: number): void { this.marketPace = tradesPerMin; }
  dropCount(): number { return this.drops.length; }
  setPrice(px: number): void { this.price = px; }
  setPace(tradesPerMin: number): void { this.pace = tradesPerMin; }
  setStatus(s: SourceStatus): void { this.status = s; }
  /** A small persistent caption (e.g. "replay incomplete for 3 whales"). */
  setNote(text: string): void { this.note = text; }

  frame(t: number): void {
    this.now = t;
    this.drawField(t);
    this.ctx.drawImage(this.field, 0, 0, this.w, this.h);
    this.drawText(t);
  }

  private drawField(t: number): void {
    const { fieldCtx: ctx, w, h } = this;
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
  }

  private drawText(t: number): void {
    const { ctx, w, h } = this;
    // names next to whales that just made a big trade
    ctx.font = '500 11px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    this.tags = this.tags.filter((g) => t - g.born < TAG_LIFE_MS);
    const placed: { x: number; y: number; w: number }[] = [];
    for (const g of [...this.tags].reverse()) { // newest first: an older name gives way
      const o = this.orbs.get(g.addr);
      if (!o) continue;
      const p = this.posOf(o, t);
      ctx.globalAlpha = Math.min(1, 2 * (1 - (t - g.born) / TAG_LIFE_MS));
      ctx.fillStyle = g.color;
      const textW = ctx.measureText(g.text).width;
      const at = { ...placeTag(p.x, p.y, o.size + 8, textW, w, h), w: textW };
      if (collides(at, placed)) continue;
      placed.push(at);
      ctx.fillText(g.text, at.x, at.y);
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

    const hud = hudLayout(w, h);
    ctx.textAlign = 'left';
    ctx.fillText(`PACE  ${this.pace.toFixed(0)} whale trades / min`, 24, hud.paceBottom - 12);
    if (this.marketPace) {
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillText(`market  ${this.marketPace.toFixed(0)} BTC trades / min`, 24, hud.paceBottom - 30);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(24, hud.paceBottom, 160, 3);
    ctx.fillStyle = BUY;
    ctx.fillRect(24, hud.paceBottom, 160 * Math.min(1, Math.log1p(this.pace) / Math.log1p(60)), 3);

    ctx.textAlign = 'right';
    this.recent.slice(0, hud.recentCount).forEach((line, i) => {
      ctx.fillStyle = `rgba(255,255,255,${0.55 - i * 0.1})`;
      ctx.fillText(line, w - 24, hud.recentY + i * hud.recentStep);
    });

    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    const top = this.paused
      ? 'PAUSED'
      : this.status === 'live'
        ? ''
        : this.status === 'replay'
          ? `REPLAY${this.clock ? ` · ${this.clock}` : ''}`
          : this.status === 'ended'
            ? 'REPLAY ENDED — open the menu to choose another'
            : `${this.status.toUpperCase()}…`;
    if (top) ctx.fillText(top, w / 2, 28, w - 16);
    if (this.note) ctx.fillText(this.note, w / 2, 46, w - 16);

    // hover card, drawn last so it sits above everything
    ctx.textAlign = 'left';
    const ho = this.hovered ? this.orbs.get(this.hovered) : undefined;
    if (ho) {
      const p = this.posOf(ho, t);
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, ho.size * 2 + 4, 0, Math.PI * 2);
      ctx.stroke();
      const lines = [
        displayName(ho.whale),
        `#${ho.whale.rank} · account ${usd(ho.whale.accountValue)}`,
        formatPosition(this.positions.get(ho.whale.address)),
        shortAddress(ho.whale.address),
      ];
      const bx = Math.min(p.x + 16, w - 230);
      const by = Math.min(Math.max(p.y - 36, 8), h - 84);
      ctx.fillStyle = 'rgba(10,10,10,0.88)';
      ctx.fillRect(bx, by, 220, 76);
      ctx.strokeStyle = 'rgba(255,255,255,0.15)';
      ctx.strokeRect(bx, by, 220, 76);
      lines.forEach((l, i) => {
        ctx.fillStyle = i === 0 ? '#ffffff' : 'rgba(255,255,255,0.6)';
        ctx.font = i === 0 ? '600 13px ui-sans-serif, system-ui, sans-serif' : '500 11px ui-monospace, monospace';
        ctx.fillText(l, bx + 12, by + 14 + i * 17);
      });
    }
  }
}
