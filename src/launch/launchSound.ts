/**
 * src/launch/launchSound.ts
 * Every sound is caused by something you did, and then it stops. The one exception is the
 * quiet courtyard behind it all. Bell notes climb a D major pentatonic, so any run of hits
 * sounds like a tune. Recordings do the work (samples.ts); the synth covers until they load.
 */

import { BELL_PITCH, Samples } from './samples';

const NOTES = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.26, 739.99, 880.0];
/** Tuned hand-bell partials: ratio, level, decay seconds. All consonant with the strike note. */
const PARTIALS: ReadonlyArray<[number, number, number]> = [
  [0.5, 0.34, 4.2],
  [1, 0.6, 3.2],
  [2, 0.34, 1.9],
  [3, 0.17, 1.1],
  [4, 0.09, 0.7],
  [5.02, 0.05, 0.35],
];

/** The shaking-water loop sits just under D; this brings it into tune with the bells. */
const HUM_RATE = 146.83 / 145.1;
/** A little different every time. */
const vary = (by = 0.06): number => 1 - by + Math.random() * by * 2;

type Loop = { src: AudioBufferSourceNode; gain: GainNode };

export class LaunchSound {
  private samples: Samples | null = null;
  private swellLoop: Loop | null = null;
  private humLoop: Loop | null = null;
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private room: ConvolverNode | null = null;
  private noise: AudioBuffer | null = null;
  private charge: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private hum: { gain: GainNode; pulse: OscillatorNode; depth: GainNode; filter: BiquadFilterNode } | null = null;
  muted = false;

  /** Must be called from a tap or click. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    comp.connect(ctx.destination);
    this.out = ctx.createGain();
    this.out.gain.value = this.muted ? 0 : 0.85;
    this.out.connect(comp);

    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) nd[i] = Math.random() * 2 - 1;

    // Stone court: short, dark reverb
    const irLen = Math.floor(ctx.sampleRate * 1.9);
    const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < irLen; i++) {
        lp += ((Math.random() * 2 - 1) - lp) * 0.28;
        d[i] = lp * Math.pow(1 - i / irLen, 3.2);
      }
    }
    this.room = ctx.createConvolver();
    this.room.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.5;
    this.room.connect(wet);
    wet.connect(this.out);

    // Water drawing back while you hold: soft filtered noise, silent otherwise
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 200;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.out);
    src.start();
    this.charge = { gain, filter };

    // The pool humming along with the bells: a low D and A that shiver faster as they build
    const humGain = ctx.createGain();
    humGain.gain.value = 0;
    const shiver = ctx.createGain();
    shiver.gain.value = 0.7;
    const depth = ctx.createGain();
    depth.gain.value = 0.3;
    const pulse = ctx.createOscillator();
    pulse.frequency.value = 4;
    pulse.connect(depth).connect(shiver.gain);
    const humFilter = ctx.createBiquadFilter();
    humFilter.type = 'lowpass';
    humFilter.frequency.value = 240;
    for (const [f, a, type] of [[73.42, 0.5, 'sine'], [146.83, 0.4, 'triangle'], [220, 0.22, 'triangle']] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = a;
      o.connect(g).connect(humFilter);
      o.start();
    }
    humFilter.connect(shiver).connect(humGain).connect(this.out);
    pulse.start();
    this.hum = { gain: humGain, pulse, depth, filter: humFilter };
    void ctx.resume().catch(() => undefined);

    const samples = new Samples(ctx, this.out, this.room);
    this.samples = samples;
    void samples.load().then(() => {
      const out = this.out!;
      // Swap the synthesised loops for the recorded ones
      this.swellLoop = samples.loop('swell', out);
      if (this.swellLoop) gain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      this.humLoop = samples.loop('hum', out, HUM_RATE);
      if (this.humLoop) humGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      const court = samples.loop('court', out);
      court?.gain.gain.setTargetAtTime(0.35, ctx.currentTime, 2);
    });
  }

  /** For checks: how many recordings are ready, and how many failed. */
  get sampleState(): { loaded: number; failed: number } {
    return { loaded: this.samples?.loaded ?? 0, failed: this.samples?.failed ?? 0 };
  }

  /** One bell note, from the recording if it is there. */
  private note(f: number, level: number, delay = 0, wet = 0.4): void {
    if (this.samples?.play('bell', { rate: f / BELL_PITCH, level: level * 1.5, delay, wet })) return;
    for (const [ratio, amp, decay] of PARTIALS) this.tone(f * ratio, f * ratio, amp * level, decay, delay, wet);
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx && this.out) this.out.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.02);
  }

  suspend(hidden: boolean): void {
    if (!this.ctx) return;
    void (hidden ? this.ctx.suspend() : this.ctx.resume()).catch(() => undefined);
  }

  setCharge(active: boolean, amount: number): void {
    if (!this.ctx || !this.charge) return;
    const t = this.ctx.currentTime;
    if (this.swellLoop) {
      this.swellLoop.gain.gain.setTargetAtTime(active ? 0.12 + 0.33 * amount : 0, t, active ? 0.08 : 0.03);
      this.swellLoop.src.playbackRate.setTargetAtTime(0.7 + 0.5 * amount, t, 0.08);
      return;
    }
    this.charge.gain.gain.setTargetAtTime(active ? 0.05 + 0.07 * amount : 0, t, active ? 0.05 : 0.015);
    this.charge.filter.frequency.setTargetAtTime(180 + 620 * amount, t, 0.05);
  }

  /** How hard the water is shaking, 0..1. */
  setTremble(k: number): void {
    if (!this.ctx || !this.hum) return;
    const t = this.ctx.currentTime;
    if (this.humLoop) {
      this.humLoop.gain.gain.setTargetAtTime(k < 0.02 ? 0 : 0.06 + 0.49 * k * k, t, 0.12);
      return;
    }
    this.hum.gain.gain.setTargetAtTime(k < 0.02 ? 0 : 0.02 + 0.13 * k * k, t, 0.12);
    this.hum.pulse.frequency.setTargetAtTime(3.5 + 7 * k, t, 0.15);
    this.hum.filter.frequency.setTargetAtTime(200 + 700 * k, t, 0.15);
  }

  /** The big wave: a deep push, then water rushing outwards. */
  wave(): void {
    if (this.samples?.play('wave', { level: 0.95, wet: 0.25 })) {
      this.tone(90, 34, 0.45, 1.0);
      [0, 3, 5].forEach((n, i) => this.note(NOTES[n]!, 0.16, i * 0.06, 0.6));
      return;
    }
    this.tone(110, 34, 0.75, 1.2);
    this.burst(260, 3400, 0.5, 1.1, 0.4);
    this.tone(NOTES[0]!, NOTES[0]!, 0.2, 2.6, 0, 0.7);
    this.tone(NOTES[3]!, NOTES[3]!, 0.16, 2.6, 0.06, 0.7);
    this.tone(NOTES[5]!, NOTES[5]!, 0.14, 2.6, 0.12, 0.7);
  }

  private tone(freq: number, to: number, level: number, decay: number, delay = 0, wet = 0, type: OscillatorType = 'sine'): void {
    const { ctx, out, room } = this;
    if (!ctx || !out) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to !== freq) o.frequency.exponentialRampToValueAtTime(to, t + decay * 0.6);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    o.connect(g).connect(out);
    if (wet > 0 && room) {
      const w = ctx.createGain();
      w.gain.value = wet;
      g.connect(w).connect(room);
    }
    o.start(t);
    o.stop(t + decay + 0.05);
  }

  private burst(from: number, to: number, level: number, decay: number, wet = 0.2): void {
    const { ctx, out, room, noise } = this;
    if (!ctx || !out || !noise) return;
    const t = ctx.currentTime;
    const s = ctx.createBufferSource();
    s.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + decay);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    s.connect(f).connect(g).connect(out);
    if (room) {
      const w = ctx.createGain();
      w.gain.value = wet;
      g.connect(w).connect(room);
    }
    s.start(t, Math.random());
    s.stop(t + decay + 0.05);
  }

  erupt(power: number, hit: number): void {
    if (this.samples?.play('burst', { level: 0.35 + 0.6 * power, rate: (1.2 - 0.3 * power) * vary(0.04) })) {
      this.tone(110, 42, 0.3 + 0.3 * power, 0.3); // the thump you feel under it
      return;
    }
    const v = 0.95 + Math.random() * 0.1;
    this.tone((120 + 40 * power) * v, 42, 0.5 + 0.35 * power, 0.32 + 0.15 * power);
    this.burst(2600 + 3200 * power, 320, 0.2 + 0.22 * power, 0.4 + 0.35 * power);
    if (hit > 0) this.tone(210 * v, 150, 0.28, 0.12, 0.012, 0.2, 'triangle');
  }

  ring(chain: number, speed: number): void {
    // Climb the scale once, then keep dancing around its top half
    const i = chain - 1;
    const f = NOTES[i < NOTES.length ? i : 4 + ((i * 3) % 5)]!;
    this.note(f, 0.34 + Math.min(0.2, speed * 0.015));
  }

  /** The swell is at its crest: a light tap to let go on. */
  align(): void {
    const f = NOTES[5]!;
    this.tone(f, f, 0.05, 0.16, 0, 0.3);
  }

  /** One more thing caught in the lightning: a crackle that climbs. */
  zap(count: number): void {
    if (this.samples?.play('zap', { level: 0.6, rate: Math.min(1.7, 0.85 + 0.09 * count) * vary(0.02), wet: 0.3 })) {
      this.note(NOTES[Math.min(NOTES.length - 1, count + 1)]!, 0.1);
      return;
    }
    const f = NOTES[Math.min(NOTES.length - 1, count + 1)]!;
    this.burst(7000, 2600, 0.22, 0.09, 0.25);
    this.tone(f * 3, f, 0.05, 0.16, 0, 0.3, 'sawtooth');
    this.tone(f, f, 0.14, 0.3, 0, 0.4);
  }

  /** The chain lets go. */
  crack(count: number): void {
    const k = Math.min(1, count / 5);
    // A single link is all snap; the thunder comes in as the chain gets longer
    if (this.samples?.play('zap', { level: 0.85, rate: 0.8 * vary(), wet: 0.4 })) {
      this.tone(180, 45, 0.18 + 0.2 * k, 0.3);
      if (count > 1) this.samples.play('thunder', { level: Math.min(1, 0.15 + 0.17 * count), rate: Math.max(0.75, 1.2 - 0.08 * count) * vary(0.04), wet: 0.35 });
      return;
    }
    this.burst(9000, 700, 0.3 + 0.45 * k, 0.14 + 0.2 * k, 0.6);
    this.tone(180, 45, 0.25 + 0.4 * k, 0.35 + 0.3 * k);
  }

  /** A gilded toy doing its thing: a bright little double chime. */
  power(): void {
    if (this.samples?.play('shimmer', { level: 0.5, rate: 1.25 * vary(), length: 1.2 })) return;
    this.tone(NOTES[7]!, NOTES[7]!, 0.09, 0.5, 0, 0.5);
    this.tone(NOTES[8]! * 1.5, NOTES[8]! * 1.5, 0.05, 0.7, 0.07, 0.6);
  }

  /** Bronze running up into the great bell. */
  pour(): void {
    if (this.samples?.play('pour', { level: 0.85, wet: 0.3 })) return;
    this.burst(300, 1500, 0.16, 1.7, 0.4);
    this.tone(NOTES[0]! / 2, NOTES[3]! / 2, 0.16, 2.4, 0, 0.6);
  }

  /** The great bell. Everything about it is low and long. */
  great(full: boolean): void {
    // Slowed to a D, which also makes it sound as big as it looks
    if (this.samples?.play('great', full ? { level: 0.95, rate: 0.68, wet: 0.35 } : { level: 0.35, rate: 0.68, length: 3.5 })) return;
    const f = NOTES[0]! / 2;
    for (const [ratio, amp, decay] of PARTIALS) this.tone(f * ratio, f * ratio, amp * (full ? 0.55 : 0.2), decay * (full ? 2 : 0.7), 0, 0.9);
    if (full) this.tone(55, 48, 0.4, 2.2);
  }

  /** One note for each great bell cast so far, slowest and biggest last. */
  peal(count: number): void {
    const tune = [0, 2, 3, 5, 4, 3, 5, 8];
    for (let i = 0; i < Math.min(count, tune.length); i++) {
      const f = NOTES[tune[i]!]!;
      this.note(f, 0.42, i * 0.42, 0.5);
    }
  }

  /** The bell did not want that one. */
  wrong(): void {
    this.tone(220, 150, 0.16, 0.28, 0, 0.2, 'triangle');
  }

  /** Out of the bronze, shining. */
  gilded(): void {
    this.samples?.play('shimmer', { level: 0.8, wet: 0.4 });
    [0, 2, 4, 5, 7].forEach((n, i) => {
      this.note(NOTES[n]!, 0.18, i * 0.09, 0.5);
    });
  }

  /** Something new bobs up. */
  pop(count: number): void {
    if (this.samples?.play('pop', { level: 0.5, rate: 0.9 + 0.06 * Math.min(8, count) })) return;
    const f = NOTES[Math.min(NOTES.length - 1, count + 1)]!;
    this.tone(f * 0.5, f, 0.24, 0.22);
    this.tone(f, f, 0.1, 0.5, 0.08, 0.5);
    this.burst(900, 2400, 0.1, 0.15);
  }

  /** Hot metal meeting water. */
  hiss(size: number): void {
    if (this.samples?.play('hiss', { level: 0.25 + 0.75 * size, rate: (1.25 - 0.4 * size) * vary(), length: 0.35 + 1.1 * size })) return;
    this.burst(6500, 1900, 0.06 + 0.2 * size, 0.35 + 1.5 * size, 0.35);
  }

  /** The bell gives way: its own note, sinking. */
  melt(): void {
    if (this.samples?.play('sizzle', { level: 1.15, rate: 0.85 })) {
      this.samples.play('bell', { level: 0.6, rate: NOTES[0]! / 2 / BELL_PITCH, wet: 0.7 });
      return;
    }
    this.tone(NOTES[0]!, NOTES[0]! / 2, 0.22, 3.2, 0, 0.7);
    this.tone(NOTES[3]!, NOTES[3]! / 2, 0.12, 3.0, 0.05, 0.7);
    this.tone(70, 38, 0.4, 2.4);
  }

  catch(): void {
    if (this.samples?.play('whoosh', { level: 0.6, rate: 1.1 * vary() })) return;
    this.tone(240, 520, 0.2, 0.2);
    this.burst(900, 2600, 0.12, 0.25);
  }

  fire(): void {
    if (this.samples?.play('fire', { level: 0.32, rate: 1.1 * vary() })) return;
    this.burst(500, 1500, 0.2, 0.5, 0.35);
  }

  finale(): void {
    this.tone(70, 36, 0.7, 1.1);
    this.burst(5200, 300, 0.4, 1.5, 0.5);
    [0, 2, 3, 5, 7, 8].forEach((n, i) => {
      this.note(NOTES[n]!, 0.3, 0.25 + i * 0.19, 0.5);
    });
  }

  splash(size: number): void {
    if (this.samples?.play('plop', { level: 0.25 + 0.65 * size, rate: (1.35 - 0.6 * size) * vary() })) return;
    this.burst(1500 + 1800 * size, 260, 0.06 + 0.2 * size, 0.22 + 0.3 * size);
    // The bubble closing over it
    const f = 380 - 170 * size;
    this.tone(f, f * 1.9, 0.12 + 0.12 * size, 0.13, 0.05);
  }

  skip(): void {
    this.burst(4200, 1500, 0.1, 0.09);
    this.tone(520, 760, 0.07, 0.07);
  }

  knock(): void {
    const v = 0.9 + Math.random() * 0.2;
    this.tone(330 * v, 300 * v, 0.16, 0.09, 0, 0.3, 'triangle');
    this.tone(880 * v, 860 * v, 0.05, 0.14, 0, 0.3);
  }
}
