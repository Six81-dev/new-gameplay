/**
 * Decoupled Analytical Rankine Vortex Entity — src/sim/vortex.ts
 * 100% DOM-free, Three-free, zero external imports.
 *
 * Velocity profile:
 *   d < r_core:  v_θ(d) = (Γ / 2π) · (d / r_core²)
 *   d >= r_core: v_θ(d) = (Γ / 2π) / d
 * Continuous at d = r_core, strictly zero singularity at d = 0.
 */

import {
  WORLD_CONSTANTS,
  type EnemyState,
  type InputFrame,
  type SimEvents,
  type Vec2,
  type VortexState,
} from './types';
import type { WaveField } from './waveField';

export const VORTEX_CORE_RADIUS = 0.72;
export const VORTEX_CIRCULATION_DECAY_TAU = 0.80;
export const VORTEX_MIN_CIRCULATION = 0.85;
export const VORTEX_MAX_CIRCULATION = 14.0;
export const VORTEX_STATIONARY_TTL = 2.0;
export const VORTEX_LAUNCHED_TTL = 2.4;
export const VORTEX_LAUNCH_SPEED = 6.2;
export const VORTEX_CAPTURE_RADIUS = 2.35;

const INV_TWO_PI = 1.0 / (2.0 * Math.PI);

/** Create default idle VortexState. */
export function createInitialVortexState(): VortexState {
  return {
    active: false,
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    circulation: 0,
    coreRadius: VORTEX_CORE_RADIUS,
    age: 0,
    maxLife: VORTEX_STATIONARY_TTL,
    stationary: true,
    aimDir: null,
    charging: false,
    lockGlint: 0,
  };
}

/**
 * Analytical Rankine tangential speed v_θ(d).
 * Strictly continuous at d = r_core and zero at d = 0 (no singularity).
 */
export function computeRankineTangentialSpeed(
  distance: number,
  circulation: number,
  coreRadius: number = VORTEX_CORE_RADIUS,
): number {
  if (distance <= 0 || coreRadius <= 0 || circulation === 0) return 0;
  const gammaOver2Pi = circulation * INV_TWO_PI;
  if (distance < coreRadius) {
    return gammaOver2Pi * (distance / (coreRadius * coreRadius));
  }
  return gammaOver2Pi / distance;
}

/**
 * Compute swirling velocity vector and gentle inward radial capture pull
 * exerted by a Rankine vortex centered at (vx, vz) on a body at (bx, bz).
 */
export function computeRankineVelocityVector(
  vx: number,
  vz: number,
  bx: number,
  bz: number,
  circulation: number,
  coreRadius: number = VORTEX_CORE_RADIUS,
): { ux: number; uz: number; tangentialSpeed: number; distance: number } {
  const dx = bx - vx;
  const dz = bz - vz;
  const d = Math.hypot(dx, dz);
  if (d < 1e-6) {
    return { ux: 0, uz: 0, tangentialSpeed: 0, distance: 0 };
  }

  const speed = computeRankineTangentialSpeed(d, circulation, coreRadius);
  const rx = dx / d;
  const rz = dz / d;
  // Perpendicular tangent vector (counter-clockwise for positive circulation)
  const tx = -rz;
  const tz = rx;

  // Mild radial pull toward vortex eye (strongest near 1.0–2.2 m)
  const pullStrength = Math.abs(circulation) * 0.28 * Math.min(1.0, d / coreRadius);
  const ux = tx * speed - rx * pullStrength;
  const uz = tz * speed - rz * pullStrength;

  return { ux, uz, tangentialSpeed: speed, distance: d };
}

/**
 * Normalize an aim vector safely; returns null if magnitude is negligible.
 */
function normalizeDir(dir: Vec2 | null): Vec2 | null {
  if (!dir) return null;
  const len = Math.hypot(dir.x, dir.z);
  if (len < 1e-4) return null;
  return { x: dir.x / len, z: dir.z / len };
}

/**
 * Object-oriented wrapper exposing Rankine vortex state transitions for direct
 * headless tests while sharing the exact math used by stepSim().
 */
export class VortexEntity {
  readonly state: VortexState;

  constructor(initial?: VortexState) {
    this.state = initial ?? createInitialVortexState();
  }

  charge(center: Vec2, swirlRate: number, dt: number, aimDir: Vec2 | null = null): void {
    const v = this.state;
    const wasCharging = v.charging;
    v.active = true;
    v.charging = true;
    v.stationary = true;
    v.x = center.x;
    v.z = center.z;
    v.vx = 0;
    v.vz = 0;
    v.age = 0;
    v.maxLife = VORTEX_STATIONARY_TTL;
    v.aimDir = normalizeDir(aimDir);

    const gammaDelta = Math.max(0, Math.abs(swirlRate)) * 2.85 * dt;
    v.circulation = Math.min(VORTEX_MAX_CIRCULATION, v.circulation + gammaDelta);
    if (!wasCharging && v.circulation >= VORTEX_MIN_CIRCULATION) {
      v.lockGlint = 1.0;
    }
  }

  release(stationary: boolean, aimDir: Vec2 | null = null): boolean {
    const v = this.state;
    v.charging = false;

    if (v.circulation < VORTEX_MIN_CIRCULATION) {
      v.active = false;
      v.circulation = 0;
      v.aimDir = null;
      return false;
    }

    const dir = stationary ? null : normalizeDir(aimDir ?? v.aimDir);
    if (!dir) {
      // Un-aimed lift -> ~2.0 s stationary foaming vortex
      v.stationary = true;
      v.aimDir = null;
      v.vx = 0;
      v.vz = 0;
      v.age = 0;
      v.maxLife = VORTEX_STATIONARY_TTL;
    } else {
      // Swirl-to-linear fling launch
      const speedScale = 0.7 + 0.5 * Math.min(1.0, v.circulation / VORTEX_MAX_CIRCULATION);
      v.stationary = false;
      v.aimDir = dir;
      v.vx = dir.x * VORTEX_LAUNCH_SPEED * speedScale;
      v.vz = dir.z * VORTEX_LAUNCH_SPEED * speedScale;
      v.age = 0;
      v.maxLife = VORTEX_LAUNCHED_TTL;
    }
    return true;
  }

  step(dt: number, waveField?: WaveField): void {
    const v = this.state;
    v.lockGlint = Math.max(0, v.lockGlint - dt * 2.6);
    if (!v.active) return;

    // Gentle exponential circulation decay (τ = 0.80 s) when not actively swirling
    if (!v.charging) {
      const decay = Math.exp(-dt / VORTEX_CIRCULATION_DECAY_TAU);
      v.circulation *= decay;
      v.age += dt;
    }

    if (!v.stationary && !v.charging) {
      v.x += v.vx * dt;
      v.z += v.vz * dt;

      // Reflect off basin rim gently
      const maxR = WORLD_CONSTANTS.BASIN_RADIUS - 0.35;
      const dist = Math.hypot(v.x, v.z);
      if (dist > maxR) {
        const nx = v.x / dist;
        const nz = v.z / dist;
        v.x = nx * maxR;
        v.z = nz * maxR;
        const vn = v.vx * nx + v.vz * nz;
        if (vn > 0) {
          v.vx -= 1.8 * vn * nx;
          v.vz -= 1.8 * vn * nz;
        }
      }
    }

    // Subtle minor wake injection (<= 15% hammer amplitude)
    if (waveField && v.circulation > 0.25) {
      const wakeAmp = Math.min(0.06, v.circulation * 0.0045);
      waveField.injectRingImpulse(v.x, v.z, v.coreRadius * 0.9, 0.34, -wakeAmp);
    }

    // Deactivate on TTL expiry or depleted circulation
    if (!v.charging && (v.age >= v.maxLife || v.circulation < 0.15)) {
      v.active = false;
      v.circulation = 0;
      v.vx = 0;
      v.vz = 0;
      v.aimDir = null;
      v.stationary = true;
    }
  }
}

/** Update VortexState inside the authoritative stepSim() loop from InputFrame. */
export function updateVortexFromInput(
  vortex: VortexState,
  input: InputFrame,
  waveField: WaveField,
  dt: number,
  events: SimEvents,
): void {
  const entity = new VortexEntity(vortex);
  const wasActive = vortex.active;
  const wasCharging = vortex.charging;
  const wasBelowMin = vortex.circulation < VORTEX_MIN_CIRCULATION;

  if (input.vortexActive) {
    const center = input.vortexCenter ?? { x: input.stylusX, z: input.stylusZ };
    const rate = input.vortexSwirlRate > 0 ? input.vortexSwirlRate : (wasCharging ? 0 : 2.5);
    entity.charge(center, rate, dt, input.vortexAimDir);

    // Slight gentle decay when held in straight linear aim without new swirl input
    if (input.vortexAimDir && input.vortexSwirlRate <= 0.1) {
      const decay = Math.exp((-dt * 0.35) / VORTEX_CIRCULATION_DECAY_TAU);
      vortex.circulation = Math.max(VORTEX_MIN_CIRCULATION, vortex.circulation * decay);
    }

    if ((!wasActive || wasBelowMin) && vortex.circulation >= VORTEX_MIN_CIRCULATION) {
      events.vortexLocked = true;
    }
  }

  if (input.vortexRelease && (wasActive || wasCharging || input.vortexActive)) {
    const launched = entity.release(input.vortexReleaseStationary, input.vortexAimDir);
    if (launched && !vortex.stationary) {
      events.vortexLaunched = true;
    }
  } else if (!input.vortexActive && vortex.charging) {
    // Safety fallback if pointer released without explicit vortexRelease flag
    const launched = entity.release(true, null);
    if (launched && !vortex.stationary) {
      events.vortexLaunched = true;
    }
  }

  entity.step(dt, waveField);
}

/**
 * Apply analytical Rankine vortex swirl + capture force to all alive enemies.
 * Chain-Mine clusters whip tightly into spinning bolas when captured!
 */
export function applyVortexForcesToEnemies(
  vortex: VortexState,
  enemies: EnemyState[],
  dt: number,
): void {
  if (!vortex.active || vortex.circulation < 0.25) {
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e) e.capturedByVortex = false;
    }
    return;
  }

  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (!e || !e.alive) continue;

    const dx = e.x - vortex.x;
    const dz = e.z - vortex.z;
    const d = Math.hypot(dx, dz);

    if (d > VORTEX_CAPTURE_RADIUS + e.radius) {
      e.capturedByVortex = false;
      continue;
    }

    const { ux, uz } = computeRankineVelocityVector(
      vortex.x,
      vortex.z,
      e.x,
      e.z,
      vortex.circulation,
      vortex.coreRadius,
    );

    const invMass = e.type === 'boss' ? 0.12 : 1.0 / Math.max(0.5, e.mass / 120.0);
    const forceScale = e.type === 'chain_mine' ? 4.8 : 2.9;

    e.vx += (ux * forceScale + vortex.vx * 1.45) * invMass * dt;
    e.vz += (uz * forceScale + vortex.vz * 1.45) * invMass * dt;

    if (d < VORTEX_CAPTURE_RADIUS * 0.85 && e.type !== 'boss') {
      e.capturedByVortex = true;
      if (e.type === 'chain_mine') {
        e.bolaSpin = Math.min(18.0, e.bolaSpin + dt * 12.0);
        // Whip tightly toward traveling vortex eye so flung bolas strike cleanly
        if (!vortex.stationary) {
          e.vx += (vortex.vx - e.vx) * Math.min(1.0, dt * 5.0);
          e.vz += (vortex.vz - e.vz) * Math.min(1.0, dt * 5.0);
        }
      }
    } else {
      e.capturedByVortex = false;
    }
  }
}
