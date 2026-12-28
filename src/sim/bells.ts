/**
 * 6 Sightline-Safe Horseshoe Cathedral Bells & I→IV→V Triad System — src/sim/bells.ts
 * 100% DOM-free, Three-free, zero external imports.
 *
 * All 6 bells hang along the northern/flanking 210° arc (zero south-side bells
 * obstructing camera sightline to SW/SE water) with top mount constraint y <= 4.65 m.
 * Harmonics: D2 = 73.42 Hz [I], G2 = 98.00 Hz [IV], A2 = 110.00 Hz [V].
 */

import { awardScore } from './scoring';
import { WORLD_CONSTANTS, type BellState, type SimState, type TriadDegree, type Vec3 } from './types';

export const BELL_FREQUENCIES: Record<TriadDegree, number> = {
  I: 73.42,
  IV: 98.0,
  V: 110.0,
};

export const TRIAD_ORDER: readonly TriadDegree[] = ['I', 'IV', 'V'] as const;

const BELL_MOUNT_RADIUS = 5.95;
const BELL_GRAVITY = 9.81;
const BELL_PENDULUM_DAMPING = 1.15;
const BELL_MAX_ANGLE = 0.85; // radians

/** Azimuths measured from due North (-Z) clockwise toward East (+X): 210° total horseshoe. */
const BELL_LAYOUT: ReadonlyArray<{ azimuthDeg: number; degree: TriadDegree; mountY: number }> = [
  { azimuthDeg: -105, degree: 'I', mountY: 4.35 },
  { azimuthDeg: -63, degree: 'IV', mountY: 4.50 },
  { azimuthDeg: -21, degree: 'V', mountY: 4.60 },
  { azimuthDeg: 21, degree: 'I', mountY: 4.60 },
  { azimuthDeg: 63, degree: 'IV', mountY: 4.50 },
  { azimuthDeg: 105, degree: 'V', mountY: 4.35 },
];

/** Create the 6 sightline-safe horseshoe cathedral bells (all y <= 4.65 m). */
export function createInitialBells(): BellState[] {
  return BELL_LAYOUT.map((spec, idx) => {
    const az = (spec.azimuthDeg * Math.PI) / 180;
    const x = Math.sin(az) * BELL_MOUNT_RADIUS;
    const z = -Math.cos(az) * BELL_MOUNT_RADIUS;
    const y = Math.min(WORLD_CONSTANTS.BELL_MAX_TOP_Y, spec.mountY);
    return {
      id: idx,
      degree: spec.degree,
      freqHz: BELL_FREQUENCIES[spec.degree],
      x,
      y,
      z,
      azimuthRad: az,
      angle: 0,
      angVel: 0,
      ropeLength: 1.15,
      radius: 0.72,
      hitFlash: 0,
      nextInTriad: spec.degree === 'I',
      sympatheticPhase: idx * 1.0472,
    };
  });
}

/** World position of the hanging bell body center (including pendulum swing). */
export function getBellBodyPos(bell: BellState): Vec3 {
  const swing = Math.sin(bell.angle) * bell.ropeLength;
  const drop = Math.cos(bell.angle) * bell.ropeLength;
  // Swing radially outward along bell azimuth
  const nx = Math.sin(bell.azimuthRad);
  const nz = -Math.cos(bell.azimuthRad);
  return {
    x: bell.x + nx * swing,
    y: bell.y - drop,
    z: bell.z + nz * swing,
  };
}

/** Update required `nextInTriad` visual markers on all 6 bells. */
export function syncTriadMarkers(state: SimState): void {
  const required = TRIAD_ORDER[state.triadProgress] ?? 'I';
  for (let i = 0; i < state.bells.length; i++) {
    const bell = state.bells[i];
    if (bell) {
      bell.nextInTriad = bell.degree === required;
    }
  }
}

/** Advance 1-DOF damped pendulum dynamics, triad timer, and shockwave expansion. */
export function stepBellsAndTriad(state: SimState, dt: number): void {
  // Triad resonance window countdown
  if (state.triadProgress > 0) {
    state.triadWindowTimer -= dt;
    if (state.triadWindowTimer <= 0) {
      state.triadProgress = 0;
      state.triadWindowTimer = 0;
      state.currentTriadChain = 0;
    }
  }

  // Triad shockwave sweep
  if (state.triadShockwaveTimer > 0) {
    state.triadShockwaveTimer = Math.max(0, state.triadShockwaveTimer - dt);
    state.triadShockwaveRadius += dt * 13.5;
  }

  const required = TRIAD_ORDER[state.triadProgress] ?? 'I';
  for (let i = 0; i < state.bells.length; i++) {
    const bell = state.bells[i];
    if (!bell) continue;

    bell.nextInTriad = bell.degree === required;
    bell.hitFlash = Math.max(0, bell.hitFlash - dt * 2.2);
    bell.sympatheticPhase += dt * (bell.nextInTriad ? 4.2 : 1.6);

    // 1-DOF physical pendulum: θ'' = -(g/L)·sin(θ) - b·θ'
    const alpha =
      -(BELL_GRAVITY / Math.max(0.25, bell.ropeLength)) * Math.sin(bell.angle) -
      BELL_PENDULUM_DAMPING * bell.angVel;
    bell.angVel += alpha * dt;
    bell.angle += bell.angVel * dt;

    if (bell.angle > BELL_MAX_ANGLE) {
      bell.angle = BELL_MAX_ANGLE;
      if (bell.angVel > 0) bell.angVel *= -0.35;
    } else if (bell.angle < -BELL_MAX_ANGLE) {
      bell.angle = -BELL_MAX_ANGLE;
      if (bell.angVel < 0) bell.angVel *= -0.35;
    }
  }
}

/**
 * Strike a specific cathedral bell, emitting sparks, sound events, score,
 * and advancing the I → IV → V Triad Mega-Detonation sequence.
 */
export function strikeBell(
  state: SimState,
  bell: BellState,
  intensity: number,
  viaBola: boolean = false,
): boolean {
  const clampedIntensity = Math.max(0.35, Math.min(2.0, intensity));
  bell.hitFlash = 1.0;
  bell.angVel += (bell.angVel >= 0 ? 1 : -1) * (3.6 * clampedIntensity);
  bell.angVel = Math.max(-6.5, Math.min(6.5, bell.angVel));

  const bodyPos = getBellBodyPos(bell);
  const nx = -Math.sin(bell.azimuthRad);
  const nz = Math.cos(bell.azimuthRad);

  state.events.bellHits.push({
    bellId: bell.id,
    degree: bell.degree,
    freqHz: bell.freqHz,
    x: bodyPos.x,
    y: bodyPos.y,
    z: bodyPos.z,
    intensity: clampedIntensity,
    viaBola,
  });

  state.events.sparkBursts.push({
    x: bodyPos.x,
    y: bodyPos.y - 0.15,
    z: bodyPos.z,
    dirX: nx,
    dirY: -0.35,
    dirZ: nz,
    intensity: clampedIntensity,
    bellDegree: bell.degree,
  });

  state.events.cameraTraumaAdd += viaBola ? 0.42 : 0.24;
  state.overdriveCharge = Math.min(1.0, state.overdriveCharge + (viaBola ? 0.16 : 0.08));

  // Score base reward
  awardScore(state, viaBola ? 600 : 250, viaBola ? 260 : 110);

  if (state.onboarding.active && state.onboarding.step === 1) {
    state.onboarding.bellRung = true;
  }

  // Advance I -> IV -> V Triad state machine
  const expected = TRIAD_ORDER[state.triadProgress] ?? 'I';
  let triadCompleted = false;

  if (bell.degree === expected) {
    state.triadProgress += 1;
    state.triadWindowTimer = WORLD_CONSTANTS.TRIAD_WINDOW_S;

    if (state.triadProgress >= 3) {
      // TRIAD MEGA-DETONATION!
      triadCompleted = true;
      state.triadProgress = 0;
      state.triadWindowTimer = 0;
      state.currentTriadChain += 1;
      if (state.currentTriadChain > state.bestTriadChain) {
        state.bestTriadChain = state.currentTriadChain;
      }

      state.events.triadCompleted = true;
      state.hitStopTimer = Math.max(state.hitStopTimer, 0.042);
      state.events.hitStopTriggeredMs = Math.max(state.events.hitStopTriggeredMs, 42);
      state.events.cameraTraumaAdd += 0.85;

      state.triadShockwaveTimer = 1.1;
      state.triadShockwaveRadius = 0.6;
      state.overdriveCharge = Math.min(1.0, state.overdriveCharge + 0.30);

      awardScore(state, 1500, 620);

      // Ring all 6 bells sympathetically
      for (let i = 0; i < state.bells.length; i++) {
        const b = state.bells[i];
        if (!b) continue;
        b.hitFlash = Math.max(b.hitFlash, 0.85);
        b.angVel += (i % 2 === 0 ? 1 : -1) * 2.4;
      }

      // Crack one intact Tidal Boss shutter if present
      for (let i = 0; i < state.enemies.length; i++) {
        const e = state.enemies[i];
        if (e && e.alive && e.type === 'boss') {
          const idx = e.bossShuttersBroken.findIndex((broken) => !broken);
          if (idx >= 0) {
            e.bossShuttersBroken[idx] = true;
            e.hitFlash = 1.0;
            e.staggerTimer = Math.max(e.staggerTimer, 1.2);
            state.events.bossShutterCracked = idx;
          }
        }
      }
    }
  } else if (bell.degree === 'I') {
    // Re-anchoring cleanly on tonic I restarts sequence at IV
    state.triadProgress = 1;
    state.triadWindowTimer = WORLD_CONSTANTS.TRIAD_WINDOW_S;
  }

  syncTriadMarkers(state);
  return triadCompleted;
}

/**
 * Find the nearest overhead northern bell within the launch hemisphere.
 * Returns normalized horizontal aim vector toward that bell (or null).
 */
export function findNearestBellInCone(
  bells: BellState[],
  originX: number,
  originZ: number,
  dirX: number,
  dirZ: number,
  maxConeDeg: number = WORLD_CONSTANTS.BELL_AIM_CONE_DEG,
): { bell: BellState; dirX: number; dirZ: number; dot: number } | null {
  const dirLen = Math.hypot(dirX, dirZ);
  if (dirLen < 1e-4) return null;
  const ndx = dirX / dirLen;
  const ndz = dirZ / dirLen;
  const cosLimit = Math.cos((maxConeDeg * Math.PI) / 180);

  let best: { bell: BellState; dirX: number; dirZ: number; dot: number } | null = null;
  for (let i = 0; i < bells.length; i++) {
    const bell = bells[i];
    if (!bell) continue;
    const tx = bell.x - originX;
    const tz = bell.z - originZ;
    const tLen = Math.hypot(tx, tz);
    if (tLen < 0.1) continue;
    const ntx = tx / tLen;
    const ntz = tz / tLen;
    const dot = ndx * ntx + ndz * ntz;
    if (dot >= cosLimit && (!best || dot > best.dot)) {
      best = { bell, dirX: ntx, dirZ: ntz, dot };
    }
  }
  return best;
}
