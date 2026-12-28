/**
 * src/rendering/actionShots.ts
 * Short water-level close-ups on big moments: launches, bells, triads, vacuums, brazier hits
 * and enemy arrivals. The view drops from the play camera, time slows, then it climbs back.
 *
 * Playing always wins:
 *  - no shot starts while the player is charging or swirling, and any press ends one fast
 *  - pointer aiming never uses this pose (see steadyCamera in renderEngine)
 *  - shots get rarer the more a wave has already shown
 */

import * as THREE from 'three';
import { getBellBodyPos } from '../sim/bells';
import type { EnemyState, SimState } from '../sim/types';
import { float16ToFloat32 } from '../sim/waveField';

export type ShotKind = 'arrival' | 'boss' | 'launch' | 'bell' | 'triad' | 'vacuum' | 'brazier';

interface ShotSpec {
  /** Higher interrupts lower. */
  priority: number;
  /** Seconds held at the close-up, in real time. */
  hold: number;
  /** Simulation speed while close. */
  slow: number;
  fov: number;
  /** Big moments may play even if another shot was recent. */
  special?: boolean;
}

const SPECS: Record<ShotKind, ShotSpec> = {
  vacuum: { priority: 1, hold: 0.9, slow: 0.4, fov: 46 },
  bell: { priority: 2, hold: 0.9, slow: 0.35, fov: 40 },
  arrival: { priority: 2, hold: 1.3, slow: 0.55, fov: 42 },
  launch: { priority: 3, hold: 1.25, slow: 0.3, fov: 46 },
  brazier: { priority: 4, hold: 0.9, slow: 0.35, fov: 44 },
  boss: { priority: 5, hold: 2.2, slow: 0.5, fov: 46, special: true },
  triad: { priority: 6, hold: 1.7, slow: 0.35, fov: 54, special: true },
};

const DROP_S = 0.42;
const RETURN_S = 0.6;
const GLIDE_S = 0.45;
const CANCEL_S = 0.24;
const REST_S = 6;
const REST_STEP_S = 2;
const REST_MAX_S = 14;
const SPECIAL_REST_S = 2;
const MAX_R = 4.7; // stay over the water, clear of rim machinery
const CLEARANCE = 0.34; // above the local wave

function ease(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

export class ActionShots {
  private enabled = true;
  private kind: ShotKind | null = null;
  private weight = 0;
  private held = 0;
  private holdFor = 0;
  private returning = false;
  private returnS = RETURN_S;
  private rest = 0;
  private sinceShot = SPECIAL_REST_S;
  private shotsThisWave = 0;
  private waveKey = '';
  private arrivalPending = false;
  private bossSeen = false;

  private subjectId = -1;
  private bellIndex = -1;
  private readonly subject = new THREE.Vector3();
  private readonly pos = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly drift = new THREE.Vector3();
  private floorY = CLEARANCE;

  private readonly playPos = new THREE.Vector3();
  private readonly playQuat = new THREE.Quaternion();
  private readonly shotQuat = new THREE.Quaternion();
  private readonly mat = new THREE.Matrix4();
  private readonly shotPos = new THREE.Vector3();
  /** When one close-up takes over from another, glide from the old pose. */
  private readonly fromPos = new THREE.Vector3();
  private readonly fromQuat = new THREE.Quaternion();
  private fromFov = 40;
  private shotFov = 40;
  private glide = 1;
  private readonly up = new THREE.Vector3(0, 1, 0);

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) this.cancel();
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  /** 0 = play camera, 1 = fully in the close-up. */
  getWeight(): number {
    return ease(this.weight);
  }

  getKind(): ShotKind | null {
    return this.kind;
  }

  /** Simulation speed multiplier for this frame. */
  timeScale(): number {
    return this.kind ? 1 + (SPECS[this.kind].slow - 1) * this.getWeight() : 1;
  }

  /** Any player action: give the play view back quickly. */
  cancel(): void {
    if (!this.kind) return;
    this.returning = true;
    this.returnS = CANCEL_S;
  }

  reset(): void {
    this.kind = null;
    this.weight = 0;
    this.rest = 0;
    this.sinceShot = SPECIAL_REST_S;
    this.waveKey = '';
    this.bossSeen = false;
  }

  /** Call after every simulation tick. */
  onTick(state: SimState): void {
    if (!this.enabled || state.phase !== 'playing') return;

    const key = `${state.mode}:${state.seed}:${state.wave}`;
    if (key !== this.waveKey) {
      if (state.wave === 1) this.bossSeen = false;
      this.waveKey = key;
      this.shotsThisWave = 0;
      this.arrivalPending = true;
    }

    const ev = state.events;
    if (ev.triadCompleted) this.start('triad', state);
    if (ev.brazierHit) this.start('brazier', state);

    const launched = ev.enemyStaggered.find((s) => {
      const e = state.enemies.find((x) => x.id === s.id);
      return e !== undefined && e.alive && e.airborne && e.vy > 4;
    });
    if (launched) this.start('launch', state, launched.id);

    const hit = ev.bellHits[0];
    if (hit) {
      const idx = state.bells.findIndex((b) => b.id === hit.bellId);
      if (this.kind === 'launch' && !this.returning) {
        // The launch paid off: stay with it and ride the strike
        this.bellIndex = idx;
        this.holdFor = Math.max(this.holdFor, this.held + 0.7);
      } else {
        this.start('bell', state, -1, idx);
      }
    }
    if (ev.vacuumFired) this.start('vacuum', state);

    const boss = state.enemies.find((e) => e.alive && e.type === 'boss');
    if (boss && !this.bossSeen) {
      this.bossSeen = true;
      this.arrivalPending = false;
      this.start('boss', state, boss.id);
    } else if (this.arrivalPending) {
      const first = state.enemies.find((e) => e.alive);
      if (first) {
        this.arrivalPending = false;
        this.start('arrival', state, first.id);
      }
    }
  }

  /** Advance in real (unslowed) time. */
  update(state: SimState, realDt: number): void {
    if (state.phase === 'paused') return;
    this.rest = Math.max(0, this.rest - realDt);
    this.sinceShot += realDt;
    if (!this.kind) return;
    if (state.phase !== 'playing') this.cancel();

    this.glide = Math.min(1, this.glide + realDt / GLIDE_S);
    if (this.returning) {
      this.weight -= realDt / this.returnS;
      if (this.weight <= 0) {
        this.weight = 0;
        this.kind = null;
        this.sinceShot = 0;
        this.rest = Math.min(REST_MAX_S, REST_S + REST_STEP_S * (this.shotsThisWave - 1));
        return;
      }
    } else if (this.weight < 1) {
      this.weight = Math.min(1, this.weight + realDt / DROP_S);
    } else {
      this.held += realDt;
      if (this.held >= this.holdFor) {
        this.returning = true;
        this.returnS = RETURN_S;
      }
    }
    this.track(state, realDt);
  }

  /** Blend the camera from its current play pose towards the close-up. */
  apply(camera: THREE.PerspectiveCamera): void {
    if (!this.kind) return;
    const w = this.getWeight();
    const portrait = camera.aspect < 1;
    this.playPos.copy(camera.position);
    this.playQuat.copy(camera.quaternion);

    this.shotPos.copy(this.pos);
    if (portrait) {
      // Tall screens are narrow: step back a little, staying over the water
      this.shotPos.sub(this.look).multiplyScalar(1.2).add(this.look);
      this.keepOverWater(this.shotPos);
    }
    this.shotPos.y = Math.max(this.shotPos.y, this.floorY);
    this.mat.lookAt(this.shotPos, this.look, this.up);
    this.shotQuat.setFromRotationMatrix(this.mat);

    this.shotFov = SPECS[this.kind].fov + (portrait ? 16 : 0);
    if (this.glide < 1) {
      const g = ease(this.glide);
      this.shotPos.lerpVectors(this.fromPos, this.shotPos, g);
      this.shotPos.y = Math.max(this.shotPos.y, this.floorY * g);
      this.shotQuat.slerpQuaternions(this.fromQuat, this.shotQuat, g);
      this.shotFov = this.fromFov + (this.shotFov - this.fromFov) * g;
    }

    camera.position.lerpVectors(this.playPos, this.shotPos, w);
    camera.quaternion.slerpQuaternions(this.playQuat, this.shotQuat, w);
    camera.fov += (this.shotFov - camera.fov) * w;
  }

  private start(kind: ShotKind, state: SimState, enemyId = -1, bellIndex = -1): void {
    const spec = SPECS[kind];
    const busy = state.stylusLift > 0.05 || state.plungeChargeNorm > 0 || state.vortex.active;
    if (busy) return;
    if (this.kind) {
      // Cutting between close-ups only happens for something clearly bigger
      if (this.returning || spec.priority <= SPECS[this.kind].priority) return;
    } else if (spec.special ? this.sinceShot < SPECIAL_REST_S : this.rest > 0) {
      return;
    }

    if (this.kind) {
      this.fromPos.copy(this.shotPos);
      this.fromQuat.copy(this.shotQuat);
      this.fromFov = this.shotFov;
      this.glide = 0;
    } else {
      this.glide = 1;
    }

    const enemy = state.enemies.find((e) => e.id === enemyId);
    this.kind = kind;
    this.returning = false;
    this.held = 0;
    this.holdFor = spec.hold;
    this.subjectId = enemyId;
    this.bellIndex = bellIndex;
    this.shotsThisWave++;
    this.frame(kind, state, enemy);
    this.floorY = this.surfaceAt(state, this.pos.x, this.pos.z) + CLEARANCE;
  }

  /** Choose where the camera sits; `track` keeps it aimed. */
  private frame(kind: ShotKind, state: SimState, e: EnemyState | undefined): void {
    this.drift.set(0, 0, 0);
    switch (kind) {
      case 'launch': {
        // Beside and slightly behind the flight path, looking up from the waterline
        const v = Math.max(0.1, Math.hypot(e!.vx, e!.vz));
        const dx = e!.vx / v;
        const dz = e!.vz / v;
        const side = -dz * e!.x + dx * e!.z > 0 ? -1 : 1; // the side nearer the middle of the pool
        this.pos.set(e!.x - dz * side * 2.5 - dx * 2.1, 0.55, e!.z + dx * side * 2.5 - dz * 2.1);
        this.drift.set(dx * 0.35, 0, dz * 0.35);
        break;
      }
      case 'arrival':
      case 'boss': {
        // In its path, backing away as it comes
        const r = Math.max(0.1, Math.hypot(e!.x, e!.z));
        const ix = -e!.x / r;
        const iz = -e!.z / r;
        const d = kind === 'boss' ? 4.2 : 2.3;
        const lat = kind === 'boss' ? 2.4 : 2.3;
        this.pos.set(e!.x + ix * d - iz * lat, kind === 'boss' ? 0.6 : 0.48, e!.z + iz * d + ix * lat);
        this.drift.set(ix * 0.25 + iz * 0.5, 0, iz * 0.25 - ix * 0.5);
        break;
      }
      case 'bell': {
        const b = state.bells[this.bellIndex]!;
        const r = Math.hypot(b.x, b.z);
        this.pos.set(b.x - (b.x / r) * 3.6 - (b.z / r) * 1.1, 0.7, b.z - (b.z / r) * 3.6 + (b.x / r) * 1.1);
        this.drift.set((b.x / r) * 0.5, 0.1, (b.z / r) * 0.5);
        break;
      }
      case 'triad':
        // South end of the pool: the golden ring sweeps past with every bell swinging behind it
        this.pos.set(0, 0.8, 4.2);
        this.drift.set(0.25, 0.45, -0.5);
        break;
      case 'vacuum': {
        const c = state.events.vacuumFired!;
        const r = Math.hypot(c.x, c.z);
        const ax = r > 0.6 ? -c.x / r : 0;
        const az = r > 0.6 ? -c.z / r : 1;
        this.pos.set(c.x + ax * 3.3, 0.85, c.z + az * 3.3);
        this.subject.set(c.x, -0.15, c.z);
        this.drift.set(-ax * 0.45, 0, -az * 0.45);
        break;
      }
      case 'brazier':
        this.pos.set(1.7, 0.65, 2.7);
        this.subject.set(0, 0.95, 5.35);
        this.drift.set(-0.6, 0, 0.1);
        break;
    }
    this.keepOverWater(this.pos);
    this.aimPoint(state);
    this.look.copy(this.subject);
  }

  private track(state: SimState, dt: number): void {
    this.pos.addScaledVector(this.drift, dt);
    this.keepOverWater(this.pos);
    const surface = Math.max(
      this.surfaceAt(state, this.pos.x, this.pos.z),
      this.surfaceAt(state, this.shotPos.x, this.shotPos.z),
    );
    const want = surface + CLEARANCE;
    // Rise quickly with a crest, sink back lazily
    this.floorY += (want - this.floorY) * Math.min(1, dt * (want > this.floorY ? 16 : 2.5));
    this.floorY = Math.max(this.floorY, surface + 0.14); // a sudden crest must never cover the lens

    this.aimPoint(state);
    this.look.lerp(this.subject, Math.min(1, dt * 11));
  }

  private aimPoint(state: SimState): void {
    const bell = this.bellIndex >= 0 ? state.bells[this.bellIndex] : undefined;
    const e = this.subjectId >= 0 ? state.enemies.find((x) => x.id === this.subjectId && x.alive) : undefined;
    if (this.kind === 'triad') {
      this.subject.set(0, 1.55, -5);
    } else if (bell) {
      const b = getBellBodyPos(bell);
      this.subject.set(b.x, b.y - 0.1, b.z);
    } else if (e) {
      this.subject.set(e.x, e.y + (e.type === 'boss' ? 1.15 : 0.12), e.z);
    }
    // Otherwise hold the last known point (subject destroyed, or a fixed spot)
  }

  private keepOverWater(p: THREE.Vector3): void {
    const r = Math.hypot(p.x, p.z);
    if (r > MAX_R) {
      p.x *= MAX_R / r;
      p.z *= MAX_R / r;
    }
  }

  /** Highest water around a point, from the packed field the shader draws. */
  private surfaceAt(state: SimState, x: number, z: number): number {
    const { size, worldSpan, packedRGBA16F } = state.waveField;
    let top = 0;
    for (let j = -2; j <= 2; j++) {
      for (let i = -2; i <= 2; i++) {
        const gx = Math.round(((x + i * 0.16) / worldSpan + 0.5) * size);
        const gz = Math.round(((z + j * 0.16) / worldSpan + 0.5) * size);
        if (gx < 0 || gz < 0 || gx >= size || gz >= size) continue;
        top = Math.max(top, float16ToFloat32(packedRGBA16F[(gz * size + gx) * 4] ?? 0));
      }
    }
    return top;
  }
}

const STORAGE_KEY = 'antinode_action_shots';

export function loadActionShots(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function saveActionShots(on: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    // Preference simply lasts for this session
  }
}
