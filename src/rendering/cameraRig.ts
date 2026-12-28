/**
 * src/rendering/cameraRig.ts
 * Reactive gameplay camera: leans towards the action, pushes in on charges, kicks on impacts
 * and sweeps in at the start of each wave.
 *
 * Aiming comes first:
 *  - while the player charges or swirls, all drift freezes
 *  - the charge push-in slides along the line to the aimed point, so that point never moves on screen
 *  - opening sweeps end early as soon as the player acts
 */

import * as THREE from 'three';
import type { CameraMotion } from '../contracts';
import type { SimEvents, SimState } from '../sim/types';

const DEG = Math.PI / 180;
const BASIN_R = 5.75;
const BRAZIER_Z = 5.35;
const MOTION_SCALE: Record<CameraMotion, number> = { full: 1, subtle: 0.4, off: 0 };
const SWEEP_S = 2.6;
/** Each wave is seen from its own side of the pool; the boss is faced head-on. */
const WAVE_YAW = [0, -13, 13, -9, 15, -15, 10, 0];
const TRIAD_S = 1.5;
const PUSH_IN = 0.075;

export interface CameraFraming {
  pitchDeg: number;
  dist: number;
  fov: number;
  targetY: number;
  targetZ: number;
  /** 0..1: how much sideways room this layout has before bells leave the screen. */
  room: number;
  /** Degrees the play view may orbit before something important leaves the screen. */
  yawMax: number;
}

/** Critically damped spring; `v` can be kicked for impacts. */
class Spring {
  x = 0;
  v = 0;
  constructor(private readonly omega: number) {}
  step(target: number, dt: number): void {
    const n = Math.max(1, Math.ceil(dt * 120));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (this.omega * this.omega * (target - this.x) - 2 * this.omega * this.v) * h;
      this.x += this.v * h;
    }
  }
  reset(): void {
    this.x = 0;
    this.v = 0;
  }
}

function smooth01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * c * (c * (c * 6 - 15) + 10);
}

export class CameraRig {
  private motion: CameraMotion = 'full';
  // Slow framing
  private readonly panX = new Spring(1.7);
  private readonly panZ = new Spring(1.7);
  private readonly yaw = new Spring(1.5);
  private readonly pitch = new Spring(2.2);
  private readonly zoom = new Spring(2.2);
  private readonly fov = new Spring(3.5);
  private readonly side = new Spring(0.9);
  private roam = 0;
  // Fast, self-returning impact layer
  private readonly kickX = new Spring(8);
  private readonly kickZ = new Spring(8);
  private readonly kickZoom = new Spring(6);
  private readonly push = new Spring(9);
  private readonly aim = new THREE.Vector3();
  private readonly held = { x: 0, z: 0, yaw: 0 };

  private triadTimer = 0;
  private triadSide = 1;
  /** 0..1 progress of the wave-opening sweep; 1 = finished. */
  private sweepT = 1;
  private sweepFast = false;
  private sweepOpening = true;
  private sweepSide = 1;
  private lastWaveKey = '';
  private menuTime = 0;
  private menuWeight = 0;

  setMotion(motion: CameraMotion): void {
    this.motion = motion;
  }

  getMotion(): CameraMotion {
    return this.motion;
  }

  /** Forget all motion (demo exit, restarts). */
  reset(): void {
    for (const s of [this.panX, this.panZ, this.yaw, this.pitch, this.zoom, this.fov, this.side,
      this.kickX, this.kickZ, this.kickZoom, this.push]) s.reset();
    this.triadTimer = 0;
    this.sweepT = 1;
    this.lastWaveKey = '';
  }

  onEvents(ev: SimEvents): void {
    for (const hit of ev.bellHits) {
      const k = Math.min(1.4, hit.intensity);
      this.kickX.v += (hit.x / BASIN_R) * 3.4 * k;
      this.kickZ.v += (hit.z / BASIN_R) * 1.6 * k;
      this.kickZoom.v -= 0.42 * k;
    }
    for (const sp of ev.spikes) this.kickZoom.v -= 0.16 * Math.min(1.5, sp.strength);
    if (ev.vacuumFired) this.kickZoom.v -= 0.75;
    if (ev.brazierHit) {
      this.kickZ.v += 3.2;
      this.kickZoom.v -= 0.5;
    }
    if (ev.triadCompleted) {
      if (this.triadTimer <= 0) {
        this.triadTimer = TRIAD_S;
        this.triadSide = -this.triadSide;
      }
    }
    // Acting hurries an opening sweep to its end
    if (ev.hammersFired.length > 0 || ev.plungeFired.length > 0 || ev.vacuumFired) {
      this.sweepFast = true;
    }
  }

  update(state: SimState, dt: number): void {
    if (state.phase === 'paused' || dt <= 0) return;
    const inMenu = state.phase === 'title' || state.phase === 'victory' || state.phase === 'gameover';
    this.menuTime += dt;
    this.menuWeight += ((inMenu ? 1 : 0) - this.menuWeight) * Math.min(1, dt * 1.8);

    const waveKey = `${state.mode}:${state.seed}:${state.wave}`;
    const aiming = state.stylusLift > 0.02 || state.plungeChargeNorm > 0 || state.vortex.active;
    if (!inMenu && waveKey !== this.lastWaveKey) {
      // A new game opens on the sweep; later waves drift out and back without cutting
      this.sweepOpening = this.lastWaveKey === '';
      this.lastWaveKey = waveKey;
      this.sweepT = aiming && !this.sweepOpening ? 1 : 0;
      this.sweepFast = false;
      this.sweepSide = state.wave % 2 === 0 ? -1 : 1;
    } else if (inMenu) {
      this.lastWaveKey = '';
    }

    if (aiming) this.sweepFast = true;
    this.sweepT = Math.min(1, this.sweepT + (dt / SWEEP_S) * (this.sweepFast ? 4 : 1));
    this.triadTimer = Math.max(0, this.triadTimer - dt);

    // Where is the action? Enemies closest to the brazier matter most; the stylus adds a light lead.
    let fx = state.stylusX * 0.6;
    let fz = state.stylusZ * 0.6;
    let weight = 0.6;
    let danger = 0;
    for (const e of state.enemies) {
      if (!e.alive) continue;
      const near = Math.max(0, 1 - Math.hypot(e.x, e.z - BRAZIER_Z) / 11);
      const w = 0.35 + near * near * 2;
      fx += e.x * w;
      fz += e.z * w;
      weight += w;
      danger = Math.max(danger, near);
    }
    fx /= weight * BASIN_R;
    fz /= weight * BASIN_R;

    if (inMenu) {
      this.held.x = this.held.z = this.held.yaw = 0;
    } else if (!aiming) {
      this.held.x = fx * 0.95;
      this.held.z = fz * 0.45;
      // Orbit away from the action so foreground columns slide past it
      this.held.yaw = -fx * 6.5;
    } else {
      // Freeze exactly where the camera is
      this.held.x = this.panX.x;
      this.held.z = this.panZ.x;
      this.held.yaw = this.yaw.x;
      this.panX.v = this.panZ.v = this.yaw.v = 0;
    }
    if (!aiming) {
      // Slow orbit on top of the wave's own angle, so the view is never parked
      this.roam += dt;
      const base = inMenu ? 0 : WAVE_YAW[(state.wave - 1) % WAVE_YAW.length]!;
      this.side.step(base + (inMenu ? 0 : Math.sin(this.roam * 0.16) * 5), dt);
    } else {
      this.side.v = 0;
    }
    this.panX.step(this.held.x, dt);
    this.panZ.step(this.held.z, dt);
    this.yaw.step(this.held.yaw, dt);

    const triad = this.triadTimer > 0 ? 1 : 0;
    const tense = Math.max(0, (danger - 0.55) / 0.45);
    if (!aiming) {
      this.pitch.step((state.overdriveActive ? -3.5 : 0) - triad * 5, dt);
      this.zoom.step(triad * 0.07 - tense * 0.03, dt);
    }
    this.fov.step(state.overdriveActive ? 1.6 : 0, dt);
    this.kickX.step(0, dt);
    this.kickZ.step(0, dt);
    this.kickZoom.step(0, dt);

    this.push.step(state.plungeChargeNorm, dt);
    if (state.plungeChargeNorm > 0) this.aim.set(state.stylusX, 0, state.stylusZ);
  }

  /** Write the steady (unshaken) pose for this layout. */
  apply(camera: THREE.PerspectiveCamera, target: THREE.Vector3, f: CameraFraming): void {
    const m = MOTION_SCALE[this.motion];
    const sweep =
      m * (this.sweepOpening ? smooth01(1 - this.sweepT) : 0.45 * Math.sin(Math.PI * smooth01(this.sweepT)) ** 2);
    const menu = smooth01(this.menuWeight) * m;
    const side = m * f.room;

    const triadSwing = this.triadTimer > 0 ? Math.sin((1 - this.triadTimer / TRIAD_S) * Math.PI) * 5 * this.triadSide : 0;
    const play = Math.max(-f.yawMax, Math.min(f.yawMax, this.side.x + this.yaw.x + triadSwing));
    const yaw =
      play * m +
      sweep * 24 * this.sweepSide * f.room +
      menu * Math.sin(this.menuTime * 0.11) * 13 * f.room;
    const pitch = Math.max(
      17,
      f.pitchDeg + this.pitch.x * m - sweep * 15 - menu * (5 + 3 * Math.sin(this.menuTime * 0.083)),
    );
    const dist =
      f.dist * (1 + (this.zoom.x + this.kickZoom.x) * m - sweep * 0.16);

    target.set(
      (this.panX.x + this.kickX.x) * side,
      f.targetY + sweep * 0.7,
      f.targetZ + (this.panZ.x + this.kickZ.x) * m,
    );
    const cp = Math.cos(pitch * DEG);
    camera.position.set(
      target.x + Math.sin(yaw * DEG) * cp * dist,
      target.y + Math.sin(pitch * DEG) * dist,
      target.z + Math.cos(yaw * DEG) * cp * dist,
    );
    camera.fov = f.fov + this.fov.x * m;
    camera.up.set(0, 1, 0);
    camera.lookAt(target);

    // Slide along the sight line to the aimed point: rotation is unchanged, so it stays under the cursor
    const k = this.push.x * PUSH_IN * m;
    if (k > 1e-4) {
      camera.position.lerp(this.aim, k);
    }
  }
}

const STORAGE_KEY = 'antinode_camera_motion';

export function loadCameraMotion(): CameraMotion {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'full' || saved === 'subtle' || saved === 'off') return saved;
  } catch {
    // Storage blocked: fall through to the system preference
  }
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'off' : 'full';
}

export function saveCameraMotion(motion: CameraMotion): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, motion);
  } catch {
    // Preference simply lasts for this session
  }
}
