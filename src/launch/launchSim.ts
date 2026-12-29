/**
 * src/launch/launchSim.ts
 * One tool: press the water, let go, and whatever floats nearby is thrown away from your finger.
 * No enemies, score, timers or upgrades. DOM-free and Three-free so it can be tested alone.
 */

import { getBellBodyPos } from '../sim/bells';
import type { BellState, EnemyState, EnemyType, SimState } from '../sim/types';
import type { WaveField } from '../sim/waveField';

export const GRAVITY = 9.8;
export const CHARGE_S = 0.7;
/** Floaters are kept inside this radius so they are always within thumb reach. */
export const ARENA_R = 2.9;
const RIM_R = 5.45;
const FAR_R = 7.1;

export interface LaunchEvents {
  pressed: boolean;
  /** Eruption strength 0..1, or null. */
  erupted: { x: number; z: number; power: number; hit: number } | null;
  /** `chain` counts rings close together, whichever floater made them. */
  rings: Array<{ x: number; y: number; z: number; bell: number; id: number; chain: number; speed: number }>;
  /** Floaters batted back at a bell by a tap. */
  batted: number[];
  /** Floaters that jumped in because the juggle is going well. */
  joined: Array<{ x: number; z: number }>;
  /** The stored-up energy was let go. */
  wave: boolean;
  splashes: Array<{ x: number; z: number; size: number }>;
  skips: number;
  knocks: number;
}

export interface Press {
  active: boolean;
  x: number;
  z: number;
  charge: number;
  /** The floater this press is mainly about, or -1. */
  target: number;
}

export interface PressInput {
  down: boolean;
  x: number;
  z: number;
  /** Floaters tapped in mid-air since the last step. Several fingers are fine. */
  taps?: readonly number[];
}

export interface Shot { vx: number; vy: number; vz: number }

export function reach(charge: number): number {
  return 1.15 + 0.35 * charge;
}

/** How high up the column still catches something falling. */
export function columnHeight(charge: number): number {
  return 1.0 + 1.9 * charge;
}

/** Where a floater would go if the press ended now, or null when it is out of reach. */
export function shotFor(press: Press, o: { x: number; y: number; z: number }, bells: readonly BellState[] = []): Shot | null {
  const dx = o.x - press.x;
  const dz = o.z - press.z;
  const d = Math.hypot(dx, dz);
  const r = reach(press.charge);
  if (d > r || o.y > columnHeight(press.charge)) return null;
  const off = d / r;
  // Under the middle it goes straight up; a little off-centre is already a proper throw
  const lean = Math.min(1, Math.max(0, (off - 0.06) / 0.3));
  const out = lean * (1.7 + 2.5 * press.charge) + Math.max(0, off - 0.36) * 1.9;
  const vy = 4.0 + 5.7 * press.charge;
  if (d < 1e-4) return { vx: 0, vy, vz: 0 };
  let nx = dx / d;
  let nz = dz / d;
  // Roughly at a bell means at the bell: fingers are wide
  let best = ASSIST_OUTER;
  let toX = 0;
  let toZ = 0;
  let aimed: BellState | null = null;
  for (const b of bells) {
    const bx = b.x - o.x;
    const bz = b.z - o.z;
    const bd = Math.hypot(bx, bz);
    const ang = Math.acos(Math.max(-1, Math.min(1, (bx * nx + bz * nz) / bd)));
    if (ang < best) {
      best = ang;
      toX = bx / bd;
      toZ = bz / bd;
      aimed = b;
    }
  }
  // Lined up with enough push behind it: lock on. Holding longer never overshoots.
  if (aimed && best < ASSIST_INNER && lean > 0.5 && press.charge >= LOCK_CHARGE) return shotAtBell(o, aimed);
  if (best < ASSIST_OUTER) {
    const k = best < ASSIST_INNER ? 1 : 1 - (best - ASSIST_INNER) / (ASSIST_OUTER - ASSIST_INNER);
    nx += (toX - nx) * k;
    nz += (toZ - nz) * k;
    const n = Math.hypot(nx, nz);
    nx /= n;
    nz /= n;
  }
  return { vx: nx * out, vy, vz: nz * out };
}

const ASSIST_INNER = 0.33;
const ASSIST_OUTER = 0.5;
const LOCK_CHARGE = 0.55;

/** A sure line to the bell, from anywhere. The skill is in the timing and the juggling. */
export function shotAtBell(o: { x: number; y: number; z: number }, bell: BellState): Shot {
  const b = getBellBodyPos(bell);
  const t = 0.55 + Math.hypot(b.x - o.x, b.z - o.z) * 0.065;
  return { vx: (b.x - o.x) / t, vy: (b.y - o.y) / t + 0.5 * GRAVITY * t, vz: (b.z - o.z) / t };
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

export interface Prediction { points: Array<{ x: number; y: number; z: number }>; bell: number }

/** Follow a shot until it rings something, lands or hits stone. */
export function predict(o: { x: number; y: number; z: number; radius: number }, s: Shot, bells: readonly BellState[]): Prediction {
  const b: Body = { x: o.x, y: Math.max(o.y, 0.1), z: o.z, radius: o.radius, ...s };
  const points: Prediction['points'] = [];
  for (let i = 1; i <= 170; i++) {
    const rung = fly(b, bells, 1 / 60);
    if (i % 4 === 0 || rung >= 0) points.push({ x: b.x, y: b.y, z: b.z });
    if (rung >= 0) return { points, bell: rung };
    if ((b.vy < 0 && b.y < 0.05) || Math.hypot(b.x, b.z) > FAR_R) break;
  }
  return { points, bell: -1 };
}

function floater(id: number, type: EnemyType, x: number, z: number): EnemyState {
  return {
    id, type, x, y: 0, z, vx: 0, vy: 0, vz: 0, rotY: id * 1.7, tiltX: 0, tiltZ: 0,
    radius: type === 'chain_mine' ? 0.5 : 0.42, mass: 100, hp: 1, maxHp: 1, airborne: false,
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

/** Fires to light before the finish. */
export const FIRES = 6;
/** How long a run survives with nothing in the air. */
const CHAIN_GRACE_S = 1.2;

const HOMES: ReadonlyArray<[EnemyType, number, number]> = [
  ['rammer', -1.25, -0.5],
  ['pinger', 1.35, -1.0],
  ['rammer', 0.55, 1.15],
  ['chain_mine', -1.7, 1.5],
  ['pinger', -0.4, -2.1],
  ['rammer', 1.9, 1.7],
];

export class LaunchSim {
  readonly press: Press = { active: false, x: 0, z: 0, charge: 0, target: -1 };
  events: LaunchEvents = LaunchSim.noEvents();
  /** Rings close together, across all floaters. */
  chain = 0;
  private chainLeft = 0;
  round = 0;
  /** 0..FIRES lit so far this round. */
  fires = 0;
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
  private readonly inbound = new Set<number>();
  private lastBell = -1;
  private readonly skipCount = new Map<number, number>();
  private readonly bellRest = new Map<number, number>();
  time = 0;

  constructor(private readonly state: SimState, private readonly field: WaveField) {
    this.reset();
  }

  static noEvents(): LaunchEvents {
    return { pressed: false, erupted: null, rings: [], splashes: [], skips: 0, knocks: 0, batted: [], joined: [], wave: false };
  }

  /** Bells in play this round. */
  bells(): BellState[] {
    return this.state.bells.slice(0, this.round === 0 ? 1 : 3);
  }

  reset(round = 0): void {
    this.round = round;
    this.fires = 0;
    this.waves = 0;
    this.waveR = 0;
    this.tremble = 0;
    this.chain = 0;
    this.lastBell = -1;
    this.state.enemies = HOMES.slice(0, Math.min(HOMES.length, 5 + round)).map(([t, x, z], i) => floater(i + 1, t, x, z));
    this.skipCount.clear();
    this.bellRest.clear();
    this.inbound.clear();
    Object.assign(this.press, { active: false, charge: 0, target: -1 });
    this.field.clear();
  }

  /** Enough ringing stored in the water to let go. */
  ready(): boolean {
    return this.fires >= FIRES && this.waveR === 0;
  }

  /** Let the stored ringing go: a circular wave sweeps out and throws up all it passes. */
  release(): boolean {
    if (!this.ready()) return false;
    this.fires = 0;
    this.waves++;
    this.waveR = 0.05;
    this.lifted.clear();
    this.releasing = true;
    return true;
  }
  private releasing = false;

  private shake(dt: number): void {
    const goal = this.waveR > 0 ? 0 : this.fires / FIRES;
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
    this.waveR += dt * 4.2;
    const n = Math.max(8, Math.round(this.waveR * 9));
    if (this.waveR < 4) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        this.field.injectRadialImpulse(Math.cos(a) * this.waveR, Math.sin(a) * this.waveR, 0.085, 0.55);
      }
    }
    for (const e of this.state.enemies) {
      if (this.lifted.has(e.id) || this.inbound.has(e.id) || Math.hypot(e.x, e.z) > this.waveR) continue;
      this.lifted.add(e.id);
      e.airborne = true;
      e.y = Math.max(e.y, 0.1);
      // Different heights, so they come down one after another
      e.vy = 8.8 + ((e.id * 5) % 7) * 0.42;
      e.vx = -e.x * 0.22;
      e.vz = -e.z * 0.22 - 0.4;
      this.skipCount.set(e.id, 0);
    }
    if (this.waveR > 5.2) this.waveR = 0;
  }

  /** Everything afloat goes up at once. */
  finale(): void {
    for (const e of this.state.enemies) {
      e.airborne = true;
      e.y = Math.max(e.y, 0.1);
      e.vy = 9 + (e.id % 3) * 0.8;
      e.vx = -e.x * 0.25;
      e.vz = -e.z * 0.25;
    }
    this.field.injectRadialImpulse(0, 0, 1.3, 2.4);
  }

  /** The bell a caught floater will be thrown at: a different one from last time, if there is one. */
  nextBell(e: { x: number }): number {
    const bells = this.bells();
    let best = 0;
    let score = Infinity;
    bells.forEach((b, i) => {
      const c = Math.abs(b.x - e.x) + (i === this.lastBell && bells.length > 1 ? 50 : 0);
      if (c < score) { score = c; best = i; }
    });
    return best;
  }

  step(dt: number, input: PressInput): void {
    const { state, field, press } = this;
    const ev = (this.events = LaunchSim.noEvents());
    this.time += dt;
    // A run lives for as long as something is in the air
    if (this.inAir() > 0) this.chainLeft = CHAIN_GRACE_S;
    else if ((this.chainLeft -= dt) <= 0) this.chain = 0;
    ev.wave = this.releasing;
    this.releasing = false;
    this.shake(dt);
    this.sweep(dt);
    for (const id of input.taps ?? []) this.bat(id, ev);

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
        press.charge = 0;
        this.aimLog.length = 0;
        ev.pressed = true;
      }
      this.aimLog.push({ x, z });
      if (this.aimLog.length > 6) this.aimLog.shift();
      press.x = x;
      press.z = z;
      press.charge = Math.min(1, press.charge + dt / CHARGE_S);
      press.target = this.nearest(x, z);
      // The water sinks under your finger: you can see the energy going in
      field.injectRadialImpulse(x, z, -0.034 - 0.022 * press.charge, 0.75 + 0.25 * press.charge);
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
    for (const b of state.bells) this.stepBell(b, dt);
    field.step(dt, false);
  }

  private nearest(x: number, z: number): number {
    let id = -1;
    let best = reach(this.press.charge);
    for (const e of this.state.enemies) {
      const d = Math.hypot(e.x - x, e.z - z);
      if (d < best && e.y <= columnHeight(this.press.charge)) {
        best = d;
        id = e.id;
      }
    }
    return id;
  }

  inAir(): number {
    return this.state.enemies.reduce((n, e) => n + (e.airborne ? 1 : 0), 0);
  }

  /** In the air and not already flying at a bell. */
  tappable(e: EnemyState): boolean {
    return e.airborne && e.y > 0.35 && !this.inbound.has(e.id);
  }

  private bat(id: number, ev: LaunchEvents): void {
    const e = this.state.enemies.find((o) => o.id === id);
    if (!e || !this.tappable(e)) return;
    Object.assign(e, shotAtBell(e, this.bells()[this.nextBell(e)]!));
    e.hitFlash = 1;
    this.bellRest.set(id, 0);
    this.inbound.add(id);
    ev.batted.push(id);
  }

  /** The longer the run, the more things want to be in it. */
  private invite(ev: LaunchEvents): void {
    if (this.chain < 2) return;
    const want = Math.min(3, 2 + Math.floor((this.chain - 2) / 4) + (this.round > 0 ? 1 : 0));
    if (this.inAir() >= want) return;
    let pick: EnemyState | undefined;
    for (const e of this.state.enemies) {
      if (e.airborne || e.id === this.press.target) continue;
      if (!pick || Math.hypot(e.x, e.z) < Math.hypot(pick.x, pick.z)) pick = e;
    }
    if (!pick) return;
    pick.airborne = true;
    pick.y = Math.max(pick.y, 0.1);
    pick.vx = -pick.x * 0.3;
    pick.vz = -pick.z * 0.3 - 0.5;
    pick.vy = 8.2;
    this.field.injectRadialImpulse(pick.x, pick.z, 0.6, 0.8);
    ev.joined.push({ x: pick.x, z: pick.z });
  }

  private erupt(ev: LaunchEvents): void {
    const { press, state, field } = this;
    let hit = 0;
    for (const e of state.enemies) {
      const s = shotFor(press, e, e.id === press.target ? this.bells() : []);
      if (!s) continue;
      hit++;
      // A mid-air catch replaces the fall, it never fights it
      e.vx = s.vx;
      e.vy = s.vy;
      e.vz = s.vz;
      e.y = Math.max(e.y, 0.1);
      e.airborne = true;
      e.hitFlash = 1;
      this.skipCount.set(e.id, 0);
    }
    field.injectRadialImpulse(press.x, press.z, 0.75 + 0.75 * press.charge, 0.6 + 0.3 * press.charge);
    ev.erupted = { x: press.x, z: press.z, power: press.charge, hit };
    press.active = false;
    press.charge = 0;
    press.target = -1;
  }

  private stepFloater(e: EnemyState, dt: number, ev: LaunchEvents): void {
    const { field } = this;
    e.hitFlash = Math.max(0, e.hitFlash - dt * 3);
    this.bellRest.set(e.id, Math.max(0, (this.bellRest.get(e.id) ?? 0) - dt));
    for (let m = 0; m < 3; m++) e.mineAngles[m] = (e.mineAngles[m] ?? 0) + (e.airborne ? 7 : 1.1) * dt;

    if (!e.airborne) {
      const h = field.sampleHeight(e.x, e.z);
      const g = field.sampleGradient(e.x, e.z);
      e.y += (Math.max(h, -0.4) + 0.05 - e.y) * Math.min(1, dt * 14);
      e.tiltX = Math.max(-0.5, Math.min(0.5, g.dhdz * 0.7));
      e.tiltZ = Math.max(-0.5, Math.min(0.5, -g.dhdx * 0.7));
      e.vx -= g.dhdx * 1.1 * dt;
      e.vz -= g.dhdz * 1.1 * dt;
      const r = Math.hypot(e.x, e.z);
      if (r > ARENA_R) {
        // The pool gently brings strays back within reach
        const pull = Math.min(3.2, (r - ARENA_R) * 2.4 + 0.5) * dt;
        e.vx -= (e.x / r) * pull;
        e.vz -= (e.z / r) * pull;
      }
      const aimed = this.press.active && shotFor(this.press, e) !== null;
      const drag = Math.pow(aimed ? 0.8 : 0.965, dt * 60); // hold still while being aimed at
      e.vx *= drag;
      e.vz *= drag;
      e.rotY += dt * 0.12;
      e.x += e.vx * dt;
      e.z += e.vz * dt;
      return;
    }

    const resting = (this.bellRest.get(e.id) ?? 0) > 0;
    const rung = fly(e, resting ? [] : this.bells(), dt);
    if (rung >= 0) this.ring(e, rung, ev);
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

    const h = field.sampleHeight(e.x, e.z);
    if (e.vy < 0 && e.y <= h && r <= RIM_R) {
      const impact = -e.vy;
      const flat = Math.hypot(e.vx, e.vz);
      const skips = this.skipCount.get(e.id) ?? 0;
      const size = Math.min(1, impact / 11);
      ev.splashes.push({ x: e.x, z: e.z, size });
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

  private ring(e: EnemyState, index: number, ev: LaunchEvents): void {
    const bell = this.state.bells[index]!;
    const b = getBellBodyPos(bell);
    const speed = Math.hypot(e.vx, e.vy, e.vz);
    this.chain++;
    this.inbound.delete(e.id);
    this.lastBell = index;
    this.fires = Math.min(FIRES, this.fires + 1);
    this.bellRest.set(e.id, 0.5);
    bell.angVel = Math.min(5.5, 1.8 + speed * 0.35); // positive swings away from the pool
    bell.hitFlash = 1;
    ev.rings.push({ x: b.x, y: b.y, z: b.z, bell: index, id: e.id, chain: this.chain, speed });
    // Bounce high, back over the pool: an invitation to catch it
    const r = Math.hypot(bell.x, bell.z);
    e.vx = (-bell.x / r) * 3.1 + (e.x - b.x) * 0.5;
    e.vz = (-bell.z / r) * 3.1;
    e.vy = 5.6;
    this.skipCount.set(e.id, 0);
    this.invite(ev);
  }

  private collide(ev: LaunchEvents): void {
    const es = this.state.enemies;
    for (let i = 0; i < es.length; i++) {
      for (let j = i + 1; j < es.length; j++) {
        const a = es[i]!;
        const b = es[j]!;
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
        if (rel < -2.2) {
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
