/**
 * src/launch/launchSim.ts
 * Raise a swell to gather things and throw them up, link the wet ones with lightning, fire them at a bell.
 * Firing dries them out, so everything has to come back through the water.
 * It starts with one floater. Every strike adds another, and only the whole set in one chain melts a bell.
 * No enemies, score, timers or upgrades. DOM-free and Three-free so it can be tested alone.
 */

import { getBellBodyPos } from '../sim/bells';
import type { BellState, EnemyState, SimState } from '../sim/types';
import type { WaveField } from '../sim/waveField';

export const GRAVITY = 9.8;
/** Time for a swell to reach its first crest, then how often it crests again while held. */
export const CREST_S = 0.85;
const CREST_EVERY_S = 1.2;
/** Letting go above this counts as catching the crest. */
export const CREST = 0.86;
const SWELL_R = 1.5;
/** How strongly slopes and passing crests move things. */
const WAVE_SLIDE = 6;
const WAVE_CARRY = 9;
const GATHER_R = 2.6;
/** Floaters are kept inside this radius so they are always within thumb reach. */
export const ARENA_R = 2.9;
const RIM_R = 5.45;
const FAR_R = 7.1;

export interface LaunchEvents {
  pressed: boolean;
  /** Eruption strength 0..1, or null. */
  erupted: { x: number; z: number; power: number; hit: number; crest: boolean } | null;
  /** `chain` counts rings close together, whichever floater made them. */
  rings: Array<{ x: number; y: number; z: number; bell: number; id: number; chain: number; speed: number }>;
  /** Floaters frozen by a tap this step, with how many are now linked. */
  frozen: Array<{ id: number; count: number }>;
  /** A toy tapped out of the order the bell wants. */
  wrong: number | null;
  /** The whole set was chained, but the bell had not been heated enough to finish. */
  tooCold: boolean;
  /** The great bell rang in full: 1, 2, then done at 3. */
  greatRang: number;
  /** The link lets go: how many are about to be fired. */
  crack: number;
  /** Floaters fired at a bell this step. */
  batted: Array<{ id: number; bell: number }>;
  /** Bells that just got too hot to hold together. */
  melted: number[];
  /** New floaters popping up out of the water. */
  spawned: Array<{ id: number; x: number; z: number }>;
  /** Water thrown over a hot bell. */
  cooled: Array<{ bell: number; x: number; z: number; loss: number }>;
  /** A gilded toy just did its thing. */
  powers: Array<{ id: number; x: number; y: number; z: number; bell: number }>;
  /** Going into the bronze, and coming out of it. */
  dipped: { x: number; z: number } | null;
  gilded: number | null;
  /** The stored-up energy was let go. */
  wave: boolean;
  /** Dry, hot things that just got wet again. */
  quenched: Array<{ x: number; z: number }>;
  splashes: Array<{ x: number; z: number; size: number }>;
  skips: number;
  knocks: number;
}

export interface Press {
  active: boolean;
  x: number;
  z: number;
  /** How high the swell stands right now, 0..1. */
  charge: number;
  /** Seconds held. */
  held: number;
}

export interface PressInput {
  down: boolean;
  x: number;
  z: number;
  /** Floaters tapped in mid-air since the last step. Several fingers are fine. */
  taps?: readonly number[];
}

export interface Shot { vx: number; vy: number; vz: number }

/** Height of a swell held for `t` seconds: up to a crest, then breathing. */
export function swellAt(t: number): number {
  if (t < CREST_S) {
    const k = t / CREST_S;
    return k * k * (3 - 2 * k);
  }
  return 0.72 + 0.28 * Math.cos(((t - CREST_S) * Math.PI * 2) / CREST_EVERY_S);
}

/** A sure line to the bell, from anywhere. The skill is in the timing. */
export function shotAtBell(o: { x: number; y: number; z: number }, bell: BellState): Shot {
  // Where it hangs, not where it happens to be swinging
  const b = getBellBodyPos({ ...bell, angle: 0 });
  const t = flightTime(o, bell);
  return { vx: (b.x - o.x) / t, vy: (b.y - o.y) / t + 0.5 * GRAVITY * t, vz: (b.z - o.z) / t };
}

function flightTime(o: { x: number; z: number }, bell: BellState): number {
  return 0.55 + Math.hypot(bell.x - o.x, bell.z - o.z) * 0.065;
}

interface Body { x: number; y: number; z: number; vx: number; vy: number; vz: number; radius: number }

/** One tick of free flight, shared by the real thing and the preview so they cannot disagree. Returns a rung bell or -1. */
function fly(o: Body, bells: readonly BellState[], dt: number): number {
  o.vy -= GRAVITY * dt;
  o.x += o.vx * dt;
  o.y += o.vy * dt;
  o.z += o.vz * dt;
  for (let i = 0; i < bells.length; i++) {
    const b = getBellBodyPos(bells[i]!);
    const dx = b.x - o.x;
    const dy = b.y - o.y;
    const dz = b.z - o.z;
    const d = Math.hypot(dx, dy, dz);
    if (d < bells[i]!.radius + o.radius + 0.12) return i;
    // Near misses bend in a little; clean misses stay misses
    if (d < 2.1 && dx * o.vx + dy * o.vy + dz * o.vz > 0.5 * d) {
      const k = ((1 - d / 2.1) * 9 * dt) / d;
      o.vx += dx * k * 2;
      o.vy += dy * k;
      o.vz += dz * k;
    }
  }
  return -1;
}

function floater(id: number, x: number, z: number): EnemyState {
  return {
    id, type: 'rammer', x, y: 0, z, vx: 0, vy: 0, vz: 0, rotY: -0.65 + (id - 1) * 0.3, tiltX: 0, tiltZ: 0,
    radius: 0.45, mass: 100, hp: 1, maxHp: 1, airborne: false,
    staggerTimer: 0, capturedByVortex: false, pingTimer: 9, pingTelegraph: 0,
    mineAngles: [0, 2.094, 4.188], bolaSpin: 1.1, bossShutterAngle: 0,
    bossShuttersBroken: [false, false, false], bossSurgeTimer: 0, hitFlash: 0, alive: true,
  };
}

/** Bells hang over the far rim: one straight ahead, then one either side in later rounds. */
export function makeBells(template: BellState): BellState[] {
  return [0, -34, 34].map((deg, id) => {
    const a = (deg * Math.PI) / 180;
    return {
      ...template, id, x: Math.sin(a) * 6.1, y: 4.65, z: -Math.cos(a) * 6.1,
      azimuthRad: a, angle: 0, angVel: 0, nextInTriad: false,
    };
  });
}

export interface Round { need: number; bells: number }

/** How many floaters make the full set, and how many bells there are to melt. The last is the great bell. */
const ROUNDS: readonly Round[] = [
  { need: 3, bells: 1 }, { need: 4, bells: 1 }, { need: 5, bells: 1 }, { need: 5, bells: 3 }, { need: 6, bells: 1 }, { need: 6, bells: 1 },
];
export const POURS = 5;
/** Full chains to finish the great bell. */
export const GREAT_CHAINS = 3;
export const GREAT_ID = 3;

/** What is odd about a round's bells. Each one suits different toys. */
export type Trait = 'plain' | 'thick' | 'cracked' | 'order' | 'rough';
const ODD: readonly Trait[] = ['thick', 'cracked', 'order', 'rough'];
const CRACK_RATE = 0.045;
/** Extra linking time when the order matters. */
const ORDER_TIME = 1.7;
export const MAX_ITEMS = 6;
/** As hot as a bell gets without the full chain, and how hot it must be for the full chain to finish it. */
export const HOT = 0.88;
export const FINISH_FROM = 0.5;
/** How long a run survives with nothing in the air. */
const CHAIN_GRACE_S = 4;
/** Heat lost to a full-size splash right in front of a bell. */
const SPLASH_COOL = 0.2;

/** Time to tap another one before the chain lets go. */
const LINK_S = 0.75;
/** The same, when there is nothing else to tap. */
const LINK_ALONE_S = 0.2;
const VOLLEY_GAP_S = 0.13;
/** From red hot to a puddle. */
export const MELT_S = 2.8;
/** How far the pool drops once every bell has boiled it. */
/** The toys by number, in the order they join. */
export const TOY = { duck: 1, apple: 2, ball: 3, star: 4, boat: 5, fish: 6 } as const;
const STAR_TIME = 1.7;
const TOW_R = 2.7;
/** From tapping a toy to having it back, gilded. */
export const DIP_S = 2.7;
const BOILED_LEVEL = -0.42;

export class LaunchSim {
  readonly press: Press = { active: false, x: 0, z: 0, charge: 0, held: 0 };
  events: LaunchEvents = LaunchSim.noEvents();
  /** Rings close together, across all floaters. */
  chain = 0;
  private chainLeft = 0;
  round = 0;
  /** Strikes stored in the water, up to the size of the set. */
  fires = 0;
  need = 3;
  private toSpawn = 0;
  private spawnIn = 0;
  /** 0..1, how hard the water is shaking with stored-up ringing. */
  tremble = 0;
  /** Crest radius of the big wave, or 0. */
  waveR = 0;
  /** Big waves let go this round. */
  waves = 0;
  private readonly lifted = new Set<number>();
  /** Recent aim, so the wobble of a lifting finger does not spoil the throw. */
  private readonly aimLog: Array<{ x: number; z: number }> = [];
  /** Already on their way to a bell: tapping these again would only spoil it. */
  private readonly inbound = new Map<number, { bell: number; left: number }>();
  /** Frozen floaters in the order they were tapped. */
  readonly links: number[] = [];
  private linkLeft = 0;
  /** The chain has cracked and is emptying, one shot at a time. */
  firing = false;
  private volley = 0;
  private readonly volleyOf = new Map<number, number>();
  /** 0..1 per bell; at 1 it melts. */
  readonly heat = [0, 0, 0, 0];
  /** 0..1 per bell, how far it has melted. */
  readonly melt = [0, 0, 0, 0];
  /** One per round. */
  traits: Trait[] = ROUNDS.map(() => 'plain');
  /** The order to link in, when the bell asks for one. */
  order: number[] = [];
  private roughIn = 0;
  /** Full chains that have rung the great bell. */
  greatRings = 0;
  readonly great: BellState;
  /** Water level, 0 or below once it starts boiling away. */
  level = 0;
  /** Floaters stay this close to the middle line, so a tall screen never loses one off its side. */
  halfWidth = 9;
  /** Out of the bell and out of water: lightning has nothing to hold. */
  private readonly dry = new Set<number>();
  private readonly lastH = new Map<number, number>();
  private volleyBell = -1;
  /** Toys dipped in bronze, kept for the whole run. */
  readonly gilded = new Set<number>();
  /** Second hits on their way from a split apple. */
  private readonly echoes: Array<{ id: number; bell: number; left: number; n: number }> = [];
  /** Beach ball on its second leg. */
  private rebound = false;
  /** The choice between rounds: toys on show, and the one picked. */
  showing: { ids: number[]; picked: number; t: number; wet: boolean } | null = null;
  private volleyLeft = 0;
  /** Where the big wave started. */
  waveX = 0;
  waveZ = 0;
  private readonly skipCount = new Map<number, number>();
  private readonly bellRest = new Map<number, number>();
  time = 0;

  constructor(private readonly state: SimState, private readonly field: WaveField) {
    this.great = { ...state.bells[0]!, id: GREAT_ID, x: 0, y: 8.5, z: -5.2, azimuthRad: 0, angle: 0, angVel: 0, ropeLength: 1.6, radius: 1.35, nextInTriad: false };
    this.reset();
  }

  static noEvents(): LaunchEvents {
    return { pressed: false, erupted: null, rings: [], quenched: [], splashes: [], skips: 0, knocks: 0, frozen: [], wrong: null, tooCold: false, greatRang: 0, crack: 0, batted: [], melted: [], spawned: [], cooled: [], powers: [], dipped: null, gilded: null, wave: false };
  }

  get trait(): Trait {
    return this.traits[this.round] ?? 'plain';
  }

  /** Every bell melted and cast: this round rings the result. */
  isFinal(): boolean {
    return this.round >= POURS;
  }

  /** Shuffles which odd bell comes when, for a new run. */
  deal(pick: () => number = Math.random): void {
    const odd = [...ODD];
    this.traits = ROUNDS.map((_, i) => (i === 0 || i >= POURS ? 'plain' : odd.splice(Math.floor(pick() * odd.length), 1)[0]!));
  }

  bellById(id: number): BellState {
    return id === GREAT_ID ? this.great : this.state.bells[id]!;
  }

  /** Bells hung this round, melted or not. */
  hung(): BellState[] {
    return this.isFinal() ? [this.great] : this.state.bells.slice(0, ROUNDS[this.round]!.bells);
  }

  /** Bells still solid enough to ring. */
  bells(): BellState[] {
    return this.hung().filter((b) => this.heat[b.id]! < 1);
  }

  /** Everything has melted. */
  done(): boolean {
    if (this.isFinal()) return this.greatRings >= GREAT_CHAINS;
    return this.hung().every((b) => this.melt[b.id]! >= 1);
  }

  /** 0..1 over all the bells this round. */
  totalHeat(): number {
    const h = this.hung();
    return h.reduce((s, b) => s + this.heat[b.id]!, 0) / h.length;
  }

  reset(round = 0): void {
    this.round = Math.min(round, ROUNDS.length - 1);
    this.need = ROUNDS[this.round]!.need;
    this.fires = 1;
    this.greatRings = 0;
    this.roughIn = 2;
    this.order = [];
    if (this.trait === 'order') {
      const ids = Array.from({ length: this.need }, (_, i) => i + 1);
      while (ids.length) this.order.push(ids.splice(Math.floor(Math.random() * ids.length), 1)[0]!);
    }
    this.toSpawn = 0;
    this.volleyBell = -1;
    this.echoes.length = 0;
    this.rebound = false;
    this.showing = null;
    this.waves = 0;
    this.waveR = 0;
    this.tremble = 0;
    this.chain = 0;
    this.links.length = 0;
    this.firing = false;
    this.volleyOf.clear();
    this.heat.fill(0);
    this.melt.fill(0);
    this.level = 0;
    this.state.enemies = [floater(1, 0, 0.9)];
    this.skipCount.clear();
    this.bellRest.clear();
    this.inbound.clear();
    this.dry.clear();
    this.lastH.clear();
    Object.assign(this.press, { active: false, charge: 0, held: 0 });
    this.field.clear();
  }

  /** Up to three toys worth dipping: not gilded yet, and in the next round's set. */
  offer(pick: () => number = Math.random): number[] {
    if (this.round >= POURS - 1) return [];
    const next = ROUNDS[Math.min(this.round + 1, ROUNDS.length - 1)]!.need;
    const ids: number[] = [];
    for (let id = 1; id <= next; id++) if (!this.gilded.has(id)) ids.push(id);
    while (ids.length > 3) ids.splice(Math.floor(pick() * ids.length), 1);
    return ids;
  }

  show(ids: number[]): void {
    this.links.length = 0;
    this.firing = false;
    this.inbound.clear();
    this.dry.clear();
    this.showing = { ids, picked: -1, t: 0, wet: false };
    this.state.enemies = ids.map((id, i) => ({ ...floater(id, (i - (ids.length - 1) / 2) * 1.6, 0.4), y: -1 }));
  }

  dip(id: number): boolean {
    const s = this.showing;
    if (!s || s.picked >= 0 || s.t < 0.5 || !s.ids.includes(id)) return false;
    s.picked = id;
    s.t = 0;
    return true;
  }

  private stepShow(dt: number, ev: LaunchEvents): void {
    const s = this.showing!;
    s.t += dt;
    const ease = (k: number): number => Math.min(1, dt * k);
    this.state.enemies.forEach((e, i) => {
      e.hitFlash = Math.max(0, e.hitFlash - dt * 2);
      if (s.picked < 0) {
        const up = s.t > i * 0.14;
        e.y += ((up ? 0.62 + Math.sin(this.time * 2 + i) * 0.05 : -1) - e.y) * ease(5);
        e.rotY = -0.35 + Math.sin(this.time * 1.1 + i) * 0.45; // turn a little, never edge-on
        return;
      }
      if (e.id !== s.picked) {
        e.y += (-1.6 - e.y) * ease(3);
        return;
      }
      e.x += (0 - e.x) * ease(6);
      // Up for a breath, down into the bronze, and out again
      const goal = s.t < 0.45 ? 1.7 : s.t < 1.15 ? -1.1 : 1.35;
      e.y += (goal - e.y) * ease(s.t < 0.45 ? 7 : s.t < 1.15 ? 9 : 5);
      e.rotY += dt * (s.t < 1.15 ? 2 : 5 * Math.max(0.15, 2.2 - s.t));
      if (!s.wet && s.t > 0.45 && e.y < this.level + 0.1) {
        s.wet = true;
        this.field.injectRadialImpulse(e.x, e.z, -0.5, 0.8);
        ev.dipped = { x: e.x, z: e.z };
      }
      if (s.t >= 1.15 && !this.gilded.has(e.id)) {
        this.gilded.add(e.id);
        e.hitFlash = 1;
        this.field.injectRadialImpulse(e.x, e.z, 0.7, 0.8);
        ev.gilded = e.id;
      }
    });
  }

  private power(e: EnemyState, ev: LaunchEvents, bell = -1): void {
    ev.powers.push({ id: e.id, x: e.x, y: e.y, z: e.z, bell });
  }

  /** The whole set is in the pool. */
  complete(): boolean {
    return this.state.enemies.length >= this.need;
  }

  /** Adds everything still missing at once. */
  spawnAll(): void {
    while (!this.complete()) this.spawn();
    this.toSpawn = 0;
  }

  private spawn(): { id: number; x: number; z: number } {
    const id = this.state.enemies.length + 1;
    // Somewhere with room around it, away from the bell
    let x = 0;
    let z = 0;
    let room = -1;
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4 + id * 1.3;
      const r = 0.5 + (i % 5) * 0.4;
      const px = Math.cos(a) * Math.min(r, 1.6);
      const pz = Math.sin(a) * r * 0.8 + 0.5;
      const near = Math.min(9, ...this.state.enemies.map((e) => Math.hypot(e.x - px, e.z - pz)));
      if (near > room) { room = near; x = px; z = pz; }
    }
    this.state.enemies.push(floater(id, x, z));
    return { id, x, z };
  }

  private stepSpawn(dt: number, ev: LaunchEvents): void {
    if (this.toSpawn === 0 || (this.spawnIn -= dt) > 0) return;
    this.toSpawn--;
    this.spawnIn = 0.35;
    const s = this.spawn();
    const e = this.state.enemies[this.state.enemies.length - 1]!;
    Object.assign(e, { airborne: true, y: 0.1, vy: 3.6 });
    this.field.injectRadialImpulse(s.x, s.z, 0.45, 0.6);
    ev.spawned.push(s);
  }

  /** Water landing on a bell takes heat out of it. The nearer the splash, the more. */
  private splashBells(x: number, z: number, size: number, ev: LaunchEvents): void {
    if (this.isFinal()) return;
    for (const b of this.bells()) {
      const near = Math.max(0, Math.min(1, 1 - (Math.hypot(b.x - x, b.z - z) - 1.8) / 3));
      const loss = Math.min(this.heat[b.id]!, near * size * SPLASH_COOL);
      if (loss < 0.012) continue;
      this.heat[b.id]! -= loss;
      ev.cooled.push({ bell: b.id, x, z, loss });
    }
  }

  /** Enough ringing stored in the water to let go. */
  ready(): boolean {
    return this.fires >= this.need && this.complete() && this.waveR === 0 && this.bells().length > 0;
  }

  /** Let the stored ringing go: a circular wave sweeps out and throws up all it passes. */
  release(x = 0, z = 0): boolean {
    if (!this.ready()) return false;
    this.fires = 0;
    this.waves++;
    this.waveR = 0.05;
    const r = Math.hypot(x, z);
    const k = r > 3.8 ? 3.8 / r : 1;
    this.waveX = x * k;
    this.waveZ = z * k;
    this.lifted.clear();
    this.releasing = true;
    return true;
  }
  private releasing = false;

  private shake(dt: number): void {
    const goal = this.waveR > 0 || this.fires < 1 ? 0 : (this.fires - 1) / (this.need - 1);
    this.tremble += (goal - this.tremble) * Math.min(1, dt * (goal < this.tremble ? 9 : 4));
    const k = this.tremble;
    if (k < 0.02) return;
    // Rings from the middle and three points around it cross and stand, faster and taller with every bell
    const s = Math.sin(this.time * (17 + 11 * k)) * (0.004 + 0.022 * k * k);
    this.field.injectRadialImpulse(0, 0, s, 0.6);
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3 + 0.5;
      this.field.injectRadialImpulse(Math.cos(a) * 2.3, Math.sin(a) * 2.3, -s, 0.55);
    }
  }

  private sweep(dt: number): void {
    if (this.waveR === 0) return;
    this.waveR += dt * 4.6;
    const n = Math.max(8, Math.round(this.waveR * 9));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = this.waveX + Math.cos(a) * this.waveR;
      const z = this.waveZ + Math.sin(a) * this.waveR;
      if (Math.hypot(x, z) < 4.2) this.field.injectRadialImpulse(x, z, 0.085, 0.55);
    }
    for (const e of this.state.enemies) {
      const dx = e.x - this.waveX;
      const dz = e.z - this.waveZ;
      const d = Math.hypot(dx, dz);
      if (this.links.includes(e.id) || this.lifted.has(e.id) || this.inbound.has(e.id) || d > this.waveR) continue;
      this.lifted.add(e.id);
      e.airborne = true;
      e.y = Math.max(e.y, 0.1);
      this.dry.delete(e.id);
      // Up at different heights, and away from where the wave began
      e.vy = 8.8 + ((e.id * 5) % 7) * 0.42;
      e.vx = (d > 0.2 ? dx / d : 0) * 0.9 - e.x * 0.15;
      e.vz = (d > 0.2 ? dz / d : 0) * 0.9 - e.z * 0.15 - 0.3;
      this.skipCount.set(e.id, 0);
    }
    if (this.waveR > 8.5) this.waveR = 0;
  }

  /** The bell a chain goes for: the hottest one left. */
  target(): number {
    let best = -1;
    for (const b of this.bells()) if (best < 0 || this.heat[b.id]! > this.heat[best]! + 0.001) best = b.id;
    return best;
  }

  step(dt: number, input: PressInput): void {
    const { state, field, press } = this;
    const ev = (this.events = LaunchSim.noEvents());
    this.time += dt;
    // A run lives while something is in the air or a swell is building, and a little after
    if (this.inAir() > 0 || press.active) this.chainLeft = CHAIN_GRACE_S;
    else if ((this.chainLeft -= dt) <= 0) this.chain = 0;
    ev.wave = this.releasing;
    if (this.releasing) this.splashBells(this.waveX, this.waveZ, 1.6, ev);
    this.releasing = false;
    this.stepSpawn(dt, ev);
    this.shake(dt);
    this.sweep(dt);
    for (const id of input.taps ?? []) this.freeze(id, ev);
    this.stepLinks(dt, ev);
    this.stepMelt(dt);

    if (this.showing) {
      this.stepShow(dt, ev);
      for (const b of [...state.bells, this.great]) this.stepBell(b, dt);
      field.step(dt, false);
      return;
    }
    this.stepEchoes(dt, ev);
    this.stepTrait(dt);

    let { x, z } = input;
    const r = Math.hypot(x, z);
    const lim = 4.6;
    if (r > lim) {
      x *= lim / r;
      z *= lim / r;
    }

    if (input.down) {
      if (!press.active) {
        press.active = true;
        press.held = 0;
        this.aimLog.length = 0;
        ev.pressed = true;
      }
      this.aimLog.push({ x, z });
      if (this.aimLog.length > 6) this.aimLog.shift();
      press.x = x;
      press.z = z;
      press.held += dt;
      press.charge = swellAt(press.held);
      // Hold a mound of water up under the finger; dragging carries it along
      const lack = 0.14 + 0.95 * press.charge - field.sampleHeight(x, z);
      field.injectRadialImpulse(x, z, Math.max(-0.05, Math.min(0.09, lack * 0.16)), SWELL_R);
    } else if (press.active) {
      const steady = this.aimLog[0];
      if (steady) {
        press.x = steady.x;
        press.z = steady.z;
      }
      this.erupt(ev);
    }

    for (const e of state.enemies) this.stepFloater(e, dt, ev);
    this.collide(ev);
    for (const b of [...state.bells, this.great]) this.stepBell(b, dt);
    field.step(dt, false);
  }

  inAir(): number {
    return this.state.enemies.reduce((n, e) => n + (e.airborne ? 1 : 0), 0);
  }

  isDry(id: number): boolean {
    return this.dry.has(id);
  }

  /** In the air, still dripping, and not already flying at a bell. */
  tappable(e: EnemyState): boolean {
    return e.airborne && e.y > 0.35 && !this.dry.has(e.id) && !this.inbound.has(e.id) && !this.links.includes(e.id)
      && !this.firing && this.links.length < this.need && this.bells().length > 0;
  }

  /** A tap stops it dead in the air, and links it to whatever was stopped just before. */
  private freeze(id: number, ev: LaunchEvents): void {
    const e = this.state.enemies.find((o) => o.id === id);
    if (!e || !this.tappable(e)) return;
    // With the whole set there, a fussy bell takes them in its own order and shrugs off the rest
    if (this.complete() && this.order.length > 0 && this.nextInOrder() !== id) {
      ev.wrong = id;
      return;
    }
    this.links.push(id);
    this.linkLeft = LINK_S * (this.gilded.has(TOY.star) && this.state.enemies.length >= TOY.star ? STAR_TIME : 1) * (this.order.length > 0 ? ORDER_TIME : 1);
    e.vx = e.vy = e.vz = 0;
    e.hitFlash = 1;
    ev.frozen.push({ id, count: this.links.length });
  }

  private stepLinks(dt: number, ev: LaunchEvents): void {
    if (this.links.length === 0) return;
    this.linkLeft -= dt;
    if (!this.firing) {
      if (!this.state.enemies.some((e) => this.tappable(e))) this.linkLeft = Math.min(this.linkLeft, LINK_ALONE_S);
      if (this.linkLeft > 0) return;
      this.firing = true;
      this.volley = this.links.length;
      this.volleyBell = this.target();
      // The whole set, on a bell that is already hot, is the end of it
      this.volleyLeft = this.volley >= this.need && this.volleyBell >= 0 && (this.isFinal() || this.heat[this.volleyBell]! >= FINISH_FROM) ? this.volley : 0;
      this.linkLeft = this.volley > 1 ? 0.12 : 0;
      ev.crack = this.volley;
      ev.tooCold = this.volley >= this.need && this.volleyLeft === 0;
      return;
    }
    if (this.linkLeft > 0) return;
    this.linkLeft = VOLLEY_GAP_S;
    const id = this.links.shift()!;
    if (this.links.length === 0) this.firing = false;
    const e = this.state.enemies.find((o) => o.id === id);
    const bell = this.bells().find((b) => b.id === this.volleyBell);
    if (!e || !bell) return;
    this.inbound.set(id, { bell: bell.id, left: flightTime(e, bell) });
    Object.assign(e, shotAtBell(e, bell));
    e.hitFlash = 1;
    this.bellRest.set(id, 0);
    this.volleyOf.set(id, this.volley);
    ev.batted.push({ id, bell: bell.id });
  }

  private stepTrait(dt: number): void {
    if (this.trait === 'cracked') {
      for (const b of this.bells()) this.heat[b.id] = Math.max(0, this.heat[b.id]! - CRACK_RATE * dt);
    }
    if (this.trait === 'rough' && (this.roughIn -= dt) <= 0) {
      this.roughIn = 1.5 + Math.random();
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 2.4;
      this.field.injectRadialImpulse(Math.cos(a) * r, Math.sin(a) * r, 0.75, 0.85);
      this.roughAt = { x: Math.cos(a) * r, z: Math.sin(a) * r };
    }
  }
  /** Where the rough water last heaved; cleared by whoever draws it. */
  roughAt: { x: number; z: number } | null = null;

  /** The toy an ordered bell wants next, or -1. */
  nextInOrder(): number {
    if (this.order.length === 0 || !this.complete()) return -1;
    const last = this.links[this.links.length - 1];
    return this.order[last === undefined ? 0 : this.order.indexOf(last) + 1] ?? -1;
  }

  private stepMelt(dt: number): void {
    if (this.isFinal()) return;
    const hung = this.hung();
    let gone = 0;
    for (const b of hung) {
      if (this.heat[b.id]! >= 1) this.melt[b.id] = Math.min(1, this.melt[b.id]! + dt / MELT_S);
      gone += this.melt[b.id]!;
    }
    this.level += ((gone / hung.length) * BOILED_LEVEL - this.level) * Math.min(1, dt * 1.2);
  }

  private erupt(ev: LaunchEvents): void {
    const { press, state, field } = this;
    const q = press.charge;
    const crest = q > CREST;
    let hit = 0;
    const caught = (e: EnemyState): boolean =>
      Math.hypot(e.x - press.x, e.z - press.z) <= SWELL_R && e.y <= 1.6 + q && !this.inbound.has(e.id) && !this.links.includes(e.id);
    const boat = this.gilded.has(TOY.boat) ? state.enemies.find((e) => e.id === TOY.boat && caught(e)) : undefined;
    const lifted = state.enemies.filter(caught);
    for (const e of state.enemies) {
      const dx = e.x - press.x;
      const dz = e.z - press.z;
      const d = Math.min(SWELL_R, Math.hypot(dx, dz));
      if (!lifted.includes(e)) {
        if (e.airborne || this.links.includes(e.id)) continue;
        // The gilded boat brings its neighbours up with it, and the gilded fish needs no asking
        const towed = boat && Math.hypot(e.x - boat.x, e.z - boat.z) < TOW_R;
        const leaps = e.id === TOY.fish && this.gilded.has(TOY.fish) && lifted.length > 0 && q > 0.25;
        if (!towed && !leaps) continue;
        this.power(towed && !leaps ? boat : e, ev);
      }
      hit++;
      // On the crest they rise high and close together; off it they scatter low
      const loose = (1 - q) * 3.2 + 0.25;
      e.vy = 3.6 + 6 * q + (crest ? 0.7 : 0) - (d / SWELL_R) * 0.9;
      e.vx = (d > 0.05 ? dx / d : 0) * loose - e.x * 0.12;
      e.vz = (d > 0.05 ? dz / d : 0) * loose - e.z * 0.12 - 0.3;
      e.y = Math.max(e.y, 0.1);
      e.airborne = true;
      e.hitFlash = crest ? 1 : 0.5;
      this.dry.delete(e.id);
      this.skipCount.set(e.id, 0);
    }
    // The mound collapses and throws a ring across the pool
    field.injectRadialImpulse(press.x, press.z, 0.35 + 0.75 * q, 0.7 + 0.4 * q);
    // A clean crest lifts; anything less slops water about
    if (q > 0.25) this.splashBells(press.x, press.z, crest ? 0.45 : 1.1, ev);
    ev.erupted = { x: press.x, z: press.z, power: q, hit, crest };
    press.active = false;
    press.charge = 0;
    press.held = 0;
  }

  /** The swell draws things in, afloat or falling. */
  private gather(e: EnemyState, dt: number): void {
    const { press } = this;
    if (!press.active) return;
    const dx = press.x - e.x;
    const dz = press.z - e.z;
    const d = Math.hypot(dx, dz);
    if (d > GATHER_R || d < 0.05) return;
    const k = Math.min(1, press.held / 0.3);
    if (e.airborne) {
      if (e.vy > 0 || e.y > 3.5 || this.inbound.has(e.id)) return;
      e.vx += (dx * 2.2 - e.vx) * Math.min(1, dt * 5) * k;
      e.vz += (dz * 2.2 - e.vz) * Math.min(1, dt * 5) * k;
      return;
    }
    const want = Math.min(3.4, 0.9 + d * 2.2) * Math.min(1, d / 0.35);
    e.vx += ((dx / d) * want - e.vx) * Math.min(1, dt * 7) * k;
    e.vz += ((dz / d) * want - e.vz) * Math.min(1, dt * 7) * k;
  }

  private stepFloater(e: EnemyState, dt: number, ev: LaunchEvents): void {
    const { field } = this;
    e.hitFlash = Math.max(0, e.hitFlash - dt * 3);
    this.bellRest.set(e.id, Math.max(0, (this.bellRest.get(e.id) ?? 0) - dt));
    for (let m = 0; m < 3; m++) e.mineAngles[m] = (e.mineAngles[m] ?? 0) + (e.airborne ? 7 : 1.1) * dt;

    this.gather(e, dt);
    const tug = this.gilded.has(TOY.boat) && e.id !== TOY.boat && !e.airborne ? this.state.enemies.find((o) => o.id === TOY.boat && !o.airborne) : undefined;
    if (tug) {
      // Toys fall in behind the gilded boat
      const dx = tug.x - e.x;
      const dz = tug.z - e.z;
      const d = Math.hypot(dx, dz);
      if (d > 1.05 && d < TOW_R) {
        e.vx += (dx / d) * 1.5 * dt;
        e.vz += (dz / d) * 1.5 * dt;
      }
    }
    if (!e.airborne) {
      const h = field.sampleHeight(e.x, e.z);
      const g = field.sampleGradient(e.x, e.z);
      e.y += (Math.max(h, -0.4) + this.level + 0.05 - e.y) * Math.min(1, dt * 14);
      e.tiltX = Math.max(-0.5, Math.min(0.5, g.dhdz * 0.7));
      e.tiltZ = Math.max(-0.5, Math.min(0.5, -g.dhdx * 0.7));
      // Things slide down slopes, and every passing crest carries them the way it is going
      const rise = (h - (this.lastH.get(e.id) ?? h)) / dt;
      this.lastH.set(e.id, h);
      const riding = this.press.active && Math.hypot(e.x - this.press.x, e.z - this.press.z) < SWELL_R + 0.4;
      if (!riding) {
        const push = Math.max(-1.5, Math.min(1.5, rise)) * WAVE_CARRY;
        const cap = (v: number): number => Math.max(-9, Math.min(9, v));
        e.vx += cap(-g.dhdx * (WAVE_SLIDE + push)) * dt;
        e.vz += cap(-g.dhdz * (WAVE_SLIDE + push)) * dt;
      }
      const r = Math.hypot(e.x, e.z);
      if (r > ARENA_R) {
        // The pool gently brings strays back within reach
        const pull = Math.min(9, (r - ARENA_R) * 6 + 0.5) * dt;
        e.vx -= (e.x / r) * pull;
        e.vz -= (e.z / r) * pull;
      }
      if (Math.abs(e.x) > this.halfWidth) e.vx -= Math.sign(e.x) * Math.min(9, (Math.abs(e.x) - this.halfWidth) * 8 + 0.4) * dt;
      const drag = Math.pow(0.975, dt * 60);
      e.vx *= drag;
      e.vz *= drag;
      e.rotY += dt * 0.12;
      e.x += e.vx * dt;
      e.z += e.vz * dt;
      return;
    }

    if (this.links.includes(e.id)) {
      // Held by lightning: a hard shiver on the spot
      e.vx = e.vy = e.vz = 0;
      e.rotY += Math.sin(this.time * 90 + e.id) * 0.05;
      e.tiltX += Math.sin(this.time * 77 + e.id * 2) * 0.03;
      return;
    }

    const resting = (this.bellRest.get(e.id) ?? 0) > 0;
    // While you look for the next one a fussy bell wants, the rest drift down slowly
    if (this.order.length > 0 && this.links.length > 0 && !this.inbound.has(e.id)) e.vy += GRAVITY * 0.6 * dt;
    const bells = resting ? [] : this.bells();
    const rung = fly(e, bells, dt);
    const due = this.inbound.get(e.id);
    if (rung >= 0) this.ring(e, bells[rung]!.id, ev);
    // A fired shot always lands, even if the last one has knocked the bell aside
    else if (due && (due.left -= dt) <= 0) {
      this.inbound.delete(e.id);
      if (this.heat[due.bell]! < 1) this.ring(e, due.bell, ev);
    }
    e.rotY += dt * 2.2;
    e.tiltX += (e.vz * 0.55 + 0.8) * dt;
    e.tiltZ -= e.vx * 0.55 * dt;

    // Architecture: knock off it, back over the pool
    const r = Math.hypot(e.x, e.z);
    if (r > FAR_R || (r > RIM_R && e.y < 0.5 && e.vy < 0)) {
      const nx = e.x / r;
      const nz = e.z / r;
      const back = Math.min(r, r > FAR_R ? FAR_R : r);
      e.x = nx * back;
      e.z = nz * back;
      e.vx = -nx * 2.7;
      e.vz = -nz * 2.7;
      e.vy = e.y < 0.5 ? 3.6 : Math.min(e.vy, 1.5);
      e.y = Math.max(e.y, 0.5);
      this.inbound.delete(e.id);
      ev.knocks++;
      return;
    }

    const h = field.sampleHeight(e.x, e.z) + this.level;
    if (e.vy < 0 && e.y <= h && r <= RIM_R) {
      const impact = -e.vy;
      const flat = Math.hypot(e.vx, e.vz);
      const skips = this.skipCount.get(e.id) ?? 0;
      const size = Math.min(1, impact / 11);
      ev.splashes.push({ x: e.x, z: e.z, size });
      this.splashBells(e.x, e.z, size * 0.6, ev);
      if (flat > 3.0 && impact < 9 && skips < 2) {
        // Skim like a flat stone
        e.vy = impact * 0.42;
        e.vx *= 0.72;
        e.vz *= 0.72;
        e.y = h + 0.05;
        this.skipCount.set(e.id, skips + 1);
        ev.skips++;
        field.injectRadialImpulse(e.x, e.z, -0.16, 0.5);
        return;
      }
      e.airborne = false;
      if (this.dry.delete(e.id)) ev.quenched.push({ x: e.x, z: e.z });
      this.lastH.delete(e.id);
      this.inbound.delete(e.id);
      e.vy = 0;
      e.vx *= 0.35;
      e.vz *= 0.35;
      e.tiltX = 0;
      e.tiltZ = 0;
      e.y = h - 0.25 * size; // plunge under, then bob up
      field.injectRadialImpulse(e.x, e.z, -0.25 - 0.45 * size, 0.65);
      // A heavy landing pops its neighbours up
      if (size > 0.6) {
        for (const o of this.state.enemies) {
          const d = Math.hypot(o.x - e.x, o.z - e.z);
          if (o === e || o.airborne || d > 1.5 || d < 1e-3) continue;
          const k = 1 - d / 1.5;
          o.airborne = true;
          o.vy = 2.6 + 2.6 * k;
          o.vx = ((o.x - e.x) / d) * 1.6;
          o.vz = ((o.z - e.z) / d) * 1.6;
          o.y = Math.max(o.y, 0.1);
        }
      }
    }
  }

  /** Everything a hit does to the bell and the round, whoever or whatever made it. */
  private strike(id: number, index: number, n: number, speed: number, ev: LaunchEvents, extra: boolean): void {
    const bell = this.bellById(index);
    const b = getBellBodyPos(bell);
    this.chain++;
    this.fires = Math.min(this.need, this.fires + 1);
    if (this.state.enemies.length + this.toSpawn < this.need) {
      if (this.toSpawn++ === 0) this.spawnIn = 0.45;
    }
    if (index === GREAT_ID) {
      if (!extra && n >= this.need && this.volleyLeft > 0 && --this.volleyLeft === 0) {
        this.greatRings++;
        this.heat[GREAT_ID] = Math.min(0.99, this.greatRings / GREAT_CHAINS);
        ev.greatRang = this.greatRings;
      }
      bell.angVel = 0;
      ev.rings.push({ x: b.x, y: b.y - 0.6, z: b.z + 1.2, bell: index, id, chain: this.chain, speed });
      return;
    }
    // Bigger volleys hit hotter
    const gain = this.trait === 'thick' ? 0.28 : 1;
    this.heat[index] = Math.max(this.heat[index]!, Math.min(HOT, this.heat[index]! + gain * (HOT / (this.need - 1)) * (1 + 0.15 * (n - 1))));
    if (!extra && index === this.volleyBell && n >= this.need && this.volleyLeft > 0) {
      // Each shot of the full chain drives it further, and the last one breaks it
      this.volleyLeft--;
      this.heat[index] = this.volleyLeft === 0 ? 1 : Math.max(this.heat[index]!, HOT + 0.02);
    }
    if (this.heat[index]! > 0.999) {
      this.heat[index] = 1;
      ev.melted.push(index);
      // Anything still on its way there is free to be tapped again
      this.inbound.clear();
    }
    bell.angVel = Math.min(5.5, 1.8 + speed * 0.35); // positive swings away from the pool
    bell.hitFlash = 1;
    ev.rings.push({ x: b.x, y: b.y, z: b.z, bell: index, id, chain: this.chain, speed });
  }

  private stepEchoes(dt: number, ev: LaunchEvents): void {
    for (let i = this.echoes.length - 1; i >= 0; i--) {
      const o = this.echoes[i]!;
      if ((o.left -= dt) > 0) continue;
      this.echoes.splice(i, 1);
      if (this.heat[o.bell]! < 1) this.strike(o.id, o.bell, o.n, 6, ev, true);
    }
  }

  private ring(e: EnemyState, index: number, ev: LaunchEvents): void {
    const bell = this.bellById(index);
    const b = getBellBodyPos(bell);
    const speed = Math.hypot(e.vx, e.vy, e.vz);
    this.inbound.delete(e.id);
    const n = this.volleyOf.get(e.id) ?? 1;
    this.volleyOf.delete(e.id);
    const second = e.id === TOY.ball && this.rebound;
    this.strike(e.id, index, n, speed, ev, second);
    if (e.id === TOY.apple && this.gilded.has(TOY.apple) && this.heat[index]! < 1) {
      this.echoes.push({ id: e.id, bell: index, left: 0.42, n });
      this.power(e, ev, index);
    }
    if (e.id === TOY.ball && this.gilded.has(TOY.ball)) {
      const solid = this.bells();
      const next = solid.filter((o) => o.id !== index).sort((p, q) => this.heat[q.id]! - this.heat[p.id]!)[0] ?? solid[0];
      this.rebound = !second && next !== undefined;
      if (this.rebound && next) {
        // Straight on to the next bell, or up and back down onto the only one
        const same = next.id === index;
        const t = same ? 0.95 : flightTime(e, next);
        if (same) Object.assign(e, { vx: 0, vz: 0, vy: 0.5 * GRAVITY * t });
        else Object.assign(e, shotAtBell(e, next));
        this.inbound.set(e.id, { bell: next.id, left: t });
        this.volleyOf.set(e.id, n);
        this.bellRest.set(e.id, same ? t * 0.9 : 0.25);
        this.power(e, ev, next.id);
        return;
      }
    }
    this.bellRest.set(e.id, 0.5);
    if (e.id === TOY.duck && this.gilded.has(TOY.duck)) this.power(e, ev);
    else this.dry.add(e.id);
    // Bounce high, back over the pool: an invitation to catch it
    const r = Math.hypot(bell.x, bell.z);
    e.vx = (-bell.x / r) * 3.1 + (e.x - b.x) * 0.5;
    e.vz = (-bell.z / r) * 3.1;
    e.vy = 5.6;
    this.skipCount.set(e.id, 0);
  }

  private collide(ev: LaunchEvents): void {
    const es = this.state.enemies;
    for (let i = 0; i < es.length; i++) {
      for (let j = i + 1; j < es.length; j++) {
        const a = es[i]!;
        const b = es[j]!;
        // Fired and frozen things pass through the crowd
        if ([a, b].some((o) => this.inbound.has(o.id) || this.links.includes(o.id))) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dy, dz);
        const min = a.radius + b.radius + 0.08;
        if (d >= min || d < 1e-4) continue;
        const nx = dx / d;
        const ny = a.airborne || b.airborne ? dy / d : 0;
        const nz = dz / d;
        const push = (min - d) * 0.5;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + (b.vz - a.vz) * nz;
        if (rel >= 0) continue;
        const k = rel * 0.92;
        a.vx += k * nx;
        a.vy += k * ny;
        a.vz += k * nz;
        b.vx -= k * nx;
        b.vy -= k * ny;
        b.vz -= k * nz;
        if (rel < -2.2 && !this.press.active) {
          ev.knocks++;
          for (const o of [a, b]) {
            if (!o.airborne) {
              o.airborne = true;
              o.vy = Math.max(o.vy, 2.4);
              o.y = Math.max(o.y, 0.1);
            }
          }
        }
      }
    }
  }

  private stepBell(b: BellState, dt: number): void {
    b.hitFlash = Math.max(0, b.hitFlash - dt * 1.6);
    b.angVel += (-(GRAVITY / b.ropeLength) * Math.sin(b.angle) - 0.55 * b.angVel) * dt;
    b.angle = Math.max(-1.05, Math.min(1.05, b.angle + b.angVel * dt));
  }
}
