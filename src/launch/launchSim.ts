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
  rings: Array<{ x: number; y: number; z: number; streak: number; speed: number }>;
  splashes: Array<{ x: number; z: number; size: number }>;
  skips: number;
  knocks: number;
}

export interface Press {
  active: boolean;
  x: number;
  z: number;
  charge: number;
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
export function shotFor(press: Press, o: { x: number; y: number; z: number }): Shot | null {
  const dx = o.x - press.x;
  const dz = o.z - press.z;
  const d = Math.hypot(dx, dz);
  const r = reach(press.charge);
  if (d > r || o.y > columnHeight(press.charge)) return null;
  const off = d / r;
  const out = off * (2.6 + 4.4 * press.charge);
  const n = d > 1e-4 ? 1 / d : 0;
  return { vx: dx * n * out, vy: 4.0 + 5.9 * press.charge - off * 0.6, vz: dz * n * out };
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

/** The single bell hangs over the far rim, straight ahead of the camera. */
export function makeBell(template: BellState): BellState {
  return { ...template, id: 0, x: 0, y: 4.65, z: -6.1, azimuthRad: 0, angle: 0, angVel: 0, nextInTriad: false };
}

const HOMES: ReadonlyArray<[EnemyType, number, number]> = [
  ['rammer', -1.25, -0.5],
  ['pinger', 1.35, -1.0],
  ['rammer', 0.55, 1.15],
  ['chain_mine', -1.7, 1.5],
];

export class LaunchSim {
  readonly press: Press = { active: false, x: 0, z: 0, charge: 0 };
  events: LaunchEvents = LaunchSim.noEvents();
  /** Bell rings per floater since it last touched the water. */
  private readonly streaks = new Map<number, number>();
  private readonly skipCount = new Map<number, number>();
  private readonly bellRest = new Map<number, number>();
  time = 0;

  constructor(private readonly state: SimState, private readonly field: WaveField) {
    this.reset();
  }

  static noEvents(): LaunchEvents {
    return { pressed: false, erupted: null, rings: [], splashes: [], skips: 0, knocks: 0 };
  }

  reset(): void {
    this.state.enemies = HOMES.map(([t, x, z], i) => floater(i + 1, t, x, z));
    this.streaks.clear();
    this.skipCount.clear();
    this.press.active = false;
    this.press.charge = 0;
    this.field.clear();
  }

  /** `down` is the finger or mouse button; x/z is the water under it. */
  step(dt: number, down: boolean, x: number, z: number): void {
    const { state, field, press } = this;
    const ev = (this.events = LaunchSim.noEvents());
    this.time += dt;

    const r = Math.hypot(x, z);
    const lim = 4.6;
    if (r > lim) {
      x *= lim / r;
      z *= lim / r;
    }

    if (down) {
      if (!press.active) {
        press.active = true;
        press.charge = 0;
        ev.pressed = true;
      }
      press.x = x;
      press.z = z;
      press.charge = Math.min(1, press.charge + dt / CHARGE_S);
      // The water sinks under your finger: you can see the energy going in
      field.injectRadialImpulse(x, z, -0.034 - 0.022 * press.charge, 0.75 + 0.25 * press.charge);
    } else if (press.active) {
      this.erupt(ev);
    }

    for (const e of state.enemies) this.stepFloater(e, dt, ev);
    this.collide(ev);
    this.stepBell(dt);
    field.step(dt, false);
  }

  private erupt(ev: LaunchEvents): void {
    const { press, state, field } = this;
    let hit = 0;
    for (const e of state.enemies) {
      const s = shotFor(press, e);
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

    e.vy -= GRAVITY * dt;
    e.x += e.vx * dt;
    e.y += e.vy * dt;
    e.z += e.vz * dt;
    e.rotY += dt * 2.2;
    e.tiltX += (e.vz * 0.55 + 0.8) * dt;
    e.tiltZ -= e.vx * 0.55 * dt;

    this.tryBell(e, dt, ev);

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
      e.vy = 0;
      e.vx *= 0.35;
      e.vz *= 0.35;
      e.tiltX = 0;
      e.tiltZ = 0;
      e.y = h - 0.25 * size; // plunge under, then bob up
      this.streaks.set(e.id, 0);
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

  private tryBell(e: EnemyState, dt: number, ev: LaunchEvents): void {
    const bell = this.state.bells[0];
    if (!bell || (this.bellRest.get(e.id) ?? 0) > 0) return;
    const b = getBellBodyPos(bell);
    const dx = b.x - e.x;
    const dy = b.y - e.y;
    const dz = b.z - e.z;
    const d = Math.hypot(dx, dy, dz);
    const speed = Math.hypot(e.vx, e.vy, e.vz);
    if (d < bell.radius + e.radius + 0.12) {
      const streak = (this.streaks.get(e.id) ?? 0) + 1;
      this.streaks.set(e.id, streak);
      this.bellRest.set(e.id, 0.5);
      bell.angVel = Math.min(5.5, 1.8 + speed * 0.35); // positive swings away from the pool
      bell.hitFlash = 1;
      ev.rings.push({ x: b.x, y: b.y, z: b.z, streak, speed });
      // Bounce back high over the pool: an invitation to keep it up
      e.vx = -e.x * 0.25 + (e.x - b.x) * 1.2;
      e.vz = 3.4;
      e.vy = Math.max(4.6, e.vy * 0.4 + 4.2);
      this.skipCount.set(e.id, 0);
      return;
    }
    // Near misses bend in a little; clean misses stay misses
    const closing = (dx * e.vx + dy * e.vy + dz * e.vz) / Math.max(d, 1e-3);
    if (d < 2.1 && closing > 0.5) {
      const k = (1 - d / 2.1) * 9 * dt;
      e.vx += (dx / d) * k * 2;
      e.vy += (dy / d) * k;
      e.vz += (dz / d) * k;
    }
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

  private stepBell(dt: number): void {
    const b = this.state.bells[0];
    if (!b) return;
    b.hitFlash = Math.max(0, b.hitFlash - dt * 1.6);
    b.angVel += (-(GRAVITY / b.ropeLength) * Math.sin(b.angle) - 0.55 * b.angVel) * dt;
    b.angle = Math.max(-1.05, Math.min(1.05, b.angle + b.angVel * dt));
  }
}
