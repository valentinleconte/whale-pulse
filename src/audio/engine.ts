import * as Tone from 'tone';
import { MAX_VOICES, MIN_BPM } from '../config';
import { biasToScale, DORIAN, eventToNote, quantizeBurst } from './mapping';
import { TickThrottle, tickVelocity } from './texture';
import type { Bias, MarketTrade, WhaleEvent } from '../types';

const DRONE_LEVEL = 0.12;
/** One 4-beat bar per cycle. */
const barHz = (bpm: number) => bpm / 60 / 4;

/**
 * The sound of the piece:
 * - a heartbeat on every quarter note — its tempo IS the money the whales trade per minute;
 * - a drone (root + fifth + a third that turns major/minor with the whales' bias),
 *   whose filter breathes once per bar;
 * - one note per whale order that moves the market, quantized to 16th notes, at most MAX_VOICES per 16th;
 * - a deep hit for each liquidation;
 * - underneath, a faint rain of noise ticks: every BTC trade on the venue (live only).
 */
export class AudioEngine {
  private scale = DORIAN;
  private buffer: WhaleEvent[] = [];
  private nodes: { dispose(): unknown }[] = [];
  private keys!: Tone.PolySynth;
  private perc!: Tone.MembraneSynth;
  private third!: Tone.FatOscillator;
  private rain!: { buy: Tone.NoiseSynth; sell: Tone.NoiseSynth; panner: Tone.Panner };
  private droneGain!: Tone.Gain;
  private lfo!: Tone.LFO;
  private throttle = new TickThrottle(14);
  private transport = Tone.getTransport();

  async start(): Promise<void> {
    await Tone.start();
    const limiter = new Tone.Limiter(-3).toDestination();
    const reverb = new Tone.Reverb({ decay: 6, wet: 0.35 }).connect(limiter);

    // drone
    const droneFilter = new Tone.Filter(300, 'lowpass').connect(reverb);
    const droneGain = (this.droneGain = new Tone.Gain(DRONE_LEVEL)).connect(droneFilter);
    const root = new Tone.FatOscillator('C2', 'sawtooth', 20).connect(droneGain).start();
    const fifth = new Tone.FatOscillator('G2', 'sawtooth', 20).connect(droneGain).start();
    this.third = new Tone.FatOscillator('Eb3', 'triangle', 10).connect(droneGain).start();
    const lfo = (this.lfo = new Tone.LFO({ frequency: barHz(MIN_BPM), min: 180, max: 900 }).connect(droneFilter.frequency).start());

    // trades
    this.keys = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.005, decay: 0.3, sustain: 0.1, release: 0.8 },
      volume: -10,
    }).connect(reverb);
    this.keys.maxPolyphony = 128; // 8 voices per 16th × ~1 s of note+release at up to 140 bpm
    this.perc = new Tone.MembraneSynth({ octaves: 6, pitchDecay: 0.08, envelope: { attack: 0.001, decay: 1.2, sustain: 0 }, volume: -4 }).connect(reverb);

    // market rain: buys a little brighter (high band), sells a little darker (low band)
    const panner = new Tone.Panner(0).connect(reverb);
    const mkRain = (freq: number) => {
      const f = new Tone.Filter({ frequency: freq, type: 'bandpass', Q: 4 }).connect(panner);
      const n = new Tone.NoiseSynth({ noise: { type: 'pink' }, envelope: { attack: 0.001, decay: 0.035, sustain: 0 }, volume: -20 }).connect(f);
      this.nodes.push(f);
      return n;
    };
    this.rain = { buy: mkRain(5200), sell: mkRain(1700), panner };

    // heartbeat
    const heart = new Tone.MembraneSynth({ octaves: 2, pitchDecay: 0.03, envelope: { attack: 0.001, decay: 0.25, sustain: 0 }, volume: -16 }).connect(limiter);
    const beat = new Tone.Loop((time) => heart.triggerAttackRelease('A1', '16n', time, 0.6), '4n').start(0);
    const flush = new Tone.Loop((time) => this.flush(time), '16n').start(0);

    this.nodes.push(this.rain.buy, this.rain.sell, panner, limiter, reverb, droneFilter, droneGain, root, fifth, this.third, lfo, this.keys, this.perc, heart, beat, flush);
    this.transport.bpm.value = MIN_BPM;
    this.transport.start();
  }

  /** For debugging / the README's "measured" section. */
  state() {
    return { context: Tone.getContext().state, transport: this.transport.state, bpm: Math.round(this.transport.bpm.value), scale: this.scale.join(' ') };
  }

  /** 0..1, applied to the master output (with a gentle curve). */
  setVolume(v: number): void {
    Tone.getDestination().volume.rampTo(v <= 0 ? -Infinity : 20 * Math.log10(v), 0.1);
  }

  setMuted(m: boolean): void {
    Tone.getDestination().mute = m;
  }

  /** Stops the beat and fades the drone out; already-ringing notes fade out naturally. */
  setPaused(p: boolean): void {
    if (p) this.transport.pause();
    else this.transport.start();
    this.droneGain.gain.rampTo(p ? 0 : DRONE_LEVEL, 0.4);
    this.buffer = [];
  }

  setPace(bpm: number): void {
    this.transport.bpm.rampTo(bpm, 2);
    this.lfo.frequency.rampTo(barHz(bpm), 2);
  }

  setBias(b: Bias): void {
    this.scale = biasToScale(b.ratio);
    // major third when whales lean long, minor third otherwise
    this.third.frequency.rampTo(b.ratio > 0.15 ? 'E3' : 'Eb3', 3);
  }

  /** One BTC trade by anyone → maybe one faint tick (at most 14 per second). */
  tick(t: MarketTrade): void {
    if (!this.rain || !this.throttle.allow(performance.now())) return;
    this.rain.panner.pan.value = Math.random() * 1.6 - 0.8;
    const synth = t.side === 'buy' ? this.rain.buy : this.rain.sell;
    try {
      synth.triggerAttackRelease(0.03, Tone.now(), tickVelocity(t.notional));
    } catch {
      /* NoiseSynth is monophonic: a tick landing on the previous one's start time is skipped */
    }
  }

  play(e: WhaleEvent): void {
    this.buffer.push(e);
  }

  private flush(time: number) {
    if (!this.buffer.length) return;
    const [voices] = quantizeBurst(this.buffer.map((e) => ({ ...e, time: 0 })), 1, MAX_VOICES);
    this.buffer = [];
    voices.forEach((e, i) => {
      const n = eventToNote(e, this.scale);
      const t = time + i * 0.012; // tiny strum so simultaneous notes don't phase
      if (n.kind === 'perc') this.perc.triggerAttackRelease('C1', '2n', t, n.velocity);
      else this.keys.triggerAttackRelease(n.note, '8n', t, n.velocity);
    });
  }

  dispose(): void {
    this.transport.stop();
    this.nodes.forEach((n) => n.dispose());
    this.nodes = [];
  }
}
