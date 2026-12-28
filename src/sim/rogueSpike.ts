/**
 * Constructive Interference Rogue Spike Detector — src/sim/rogueSpike.ts
 * 100% DOM-free, Three-free, zero external imports.
 *
 * Implements:
 * - Constructive peak detection (45 cm / ±130 ms window)
 * - Smooth nonlinear steepening: lerp(0.55, 1.38, smoothstep(0, 1, phaseAlignment))
 * - 18 cm peak magnetism toward nearest heavy enemy
 * - ±10° ballistic aim bias toward nearest overhead northern bell
 * - Guaranteed dramatic stagger & spin on 0.55× near-miss hits against Armored Rammers
 * - ~300 ms pre-peak convergenceNodes hints and peakTension [0..1]
 */

import { awardScore } from './scoring';
import { WORLD_CONSTANTS, type BellState, type EnemyState, type SimState } from './types';
import type { WaveField } from './waveField';

export const SPIKE_HEIGHT_THRESHOLD = 0.72;
export const SPIKE_LAPLACIAN_THRESHOLD = 14.0;
export const SPIKE_MIN_BOOST = 0.55;
export const SPIKE_MAX_BOOST = 1.38;
export const SPIKE_COOLDOWN_S = 0.24;
export const CONVERGENCE_LOOKAHEAD_S = 0.30;

export interface WaveFrontRecord {
  x: number;
  z: number;
  radius: number;
  speed: number;
  age: number;
  maxAge: number;
  amplitude: number;
}

/** Smooth cubic Hermite interpolation on [0, 1]. */
export function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/** Smooth nonlinear steepening boost: lerp(0.55, 1.38, smoothstep(0, 1, phaseAlignment)). */
export function computeSpikeBoost(phaseAlignment: number): number {
  const s = smoothstep01(phaseAlignment);
  return SPIKE_MIN_BOOST + (SPIKE_MAX_BOOST - SPIKE_MIN_BOOST) * s;
}

/**
 * Compute phase alignment [0..1] from timing offset within ±130 ms window
 * and peak amplitude relative to threshold.
 */
export function computePhaseAlignment(timeOffsetS: number, peakHeight: number = 1.0): number {
  const windowS = WORLD_CONSTANTS.SPIKE_PHASE_WINDOW_S;
  if (Math.abs(timeOffsetS) > windowS) return 0;
  const timingScore = 1.0 - Math.abs(timeOffsetS) / windowS;
  const ampScore = Math.max(0.35, Math.min(1.0, Math.abs(peakHeight) / 1.25));
  return Math.max(0, Math.min(1, timingScore * 0.75 + ampScore * 0.25));
}

/**
 * Apply <= 18 cm peak magnetism toward nearest heavy enemy within 45 cm (or 0.85 m pull margin).
 */
export function applyPeakMagnetism(
  sx: number,
  sz: number,
  enemies: EnemyState[],
  maxPull: number = WORLD_CONSTANTS.SPIKE_MAGNETISM_M,
  searchRadius: number = 0.90,
): { x: number; z: number; targetId: number | null } {
  let bestEnemy: EnemyState | null = null;
  let bestDist = searchRadius;

  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (!e || !e.alive) continue;
    const d = Math.hypot(e.x - sx, e.z - sz);
    if (d < bestDist) {
      bestDist = d;
      bestEnemy = e;
    }
  }

  if (!bestEnemy || bestDist < 1e-4) {
    return { x: sx, z: sz, targetId: bestEnemy ? bestEnemy.id : null };
  }

  const pull = Math.min(maxPull, bestDist);
  const nx = (bestEnemy.x - sx) / bestDist;
  const nz = (bestEnemy.z - sz) / bestDist;
  return {
    x: sx + nx * pull,
    z: sz + nz * pull,
    targetId: bestEnemy.id,
  };
}

/**
 * Apply subtle ±10° ballistic aim bias toward the nearest overhead northern bell
 * inside the forward launch hemisphere.
 */
export function applyBellAimBias(
  originX: number,
  originZ: number,
  launchVx: number,
  launchVz: number,
  bells: BellState[],
  maxBiasDeg: number = WORLD_CONSTANTS.BELL_AIM_CONE_DEG,
): { vx: number; vz: number; aimedBellId: number | null } {
  const speed = Math.hypot(launchVx, launchVz);
  if (speed < 0.05 || bells.length === 0) {
    return { vx: launchVx, vz: launchVz, aimedBellId: null };
  }

  const baseAngle = Math.atan2(launchVz, launchVx);
  const maxBiasRad = (maxBiasDeg * Math.PI) / 180;
  // Hemisphere allowance: pick closest bell within 42° so ±10° bias visibly helps aim
  const hemisphereRad = (42 * Math.PI) / 180;

  let bestBell: BellState | null = null;
  let bestDelta = hemisphereRad;

  for (let i = 0; i < bells.length; i++) {
    const b = bells[i];
    if (!b) continue;
    const bellAngle = Math.atan2(b.z - originZ, b.x - originX);
    let delta = bellAngle - baseAngle;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    if (Math.abs(delta) < Math.abs(bestDelta)) {
      bestDelta = delta;
      bestBell = b;
    }
  }

  if (!bestBell) {
    return { vx: launchVx, vz: launchVz, aimedBellId: null };
  }

  const clampedDelta = Math.max(-maxBiasRad, Math.min(maxBiasRad, bestDelta));
  const finalAngle = baseAngle + clampedDelta;
  return {
    vx: Math.cos(finalAngle) * speed,
    vz: Math.sin(finalAngle) * speed,
    aimedBellId: bestBell.id,
  };
}

/**
 * Trigger a Rogue Spike eruption at (sx, sz) with given strength (0.55..1.38).
 * Guarantees dramatic stagger & spin even on 0.55× near-miss hits against Armored Rammers!
 */
export function triggerRogueSpike(
  state: SimState,
  waveField: WaveField,
  rawX: number,
  rawZ: number,
  strength: number,
  deadCenter: boolean,
): void {
  const clampedStrength = Math.max(SPIKE_MIN_BOOST, Math.min(SPIKE_MAX_BOOST, strength));
  const magnetized = applyPeakMagnetism(rawX, rawZ, state.enemies);
  const sx = magnetized.x;
  const sz = magnetized.z;

  const id = state.nextEntityId++;
  const evt = {
    id,
    x: sx,
    z: sz,
    strength: clampedStrength,
    age: 0,
    duration: 0.45 + clampedStrength * 0.25,
    deadCenter,
  };
  state.activeSpikes.push(evt);
  state.events.spikes.push(evt);

  // Brief physical hit-stop & trauma
  const hitStopMs = deadCenter ? 32 : 24;
  state.hitStopTimer = Math.max(state.hitStopTimer, hitStopMs / 1000);
  state.events.hitStopTriggeredMs = Math.max(state.events.hitStopTriggeredMs, hitStopMs);
  state.events.cameraTraumaAdd += deadCenter ? 0.34 : 0.20;

  // Score reward
  awardScore(state, deadCenter ? 300 : 150, deadCenter ? 140 : 65);
  state.overdriveCharge = Math.min(1.0, state.overdriveCharge + (deadCenter ? 0.08 : 0.04));

  if (state.onboarding.active && state.onboarding.step === 1) {
    state.onboarding.spikeTriggered = true;
  }

  // Inject steep vertical crest kick back into wave field
  waveField.injectRadialImpulse(sx, sz, 0.28 * clampedStrength, 0.42);

  // Blast radius scales slightly above 45 cm for dramatic near-miss feedback
  const launchRadius = WORLD_CONSTANTS.SPIKE_RADIUS * (2.6 + clampedStrength * 0.65);

  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (!e || !e.alive) continue;

    const dx = e.x - sx;
    const dz = e.z - sz;
    const d = Math.hypot(dx, dz);
    if (d > launchRadius + e.radius) continue;

    const falloff = Math.max(0.45, 1.0 - d / (launchRadius + e.radius + 0.01));

    // Boss shutters only crack from Triad or heavy rear hits; still stagger/flash on spike
    if (e.type === 'boss') {
      e.hitFlash = 0.8;
      if (clampedStrength >= 1.1) {
        // Check if spike is behind the rotating shutter front arc
        const angleToSpike = Math.atan2(sz - e.z, sx - e.x);
        let rel = angleToSpike - e.bossShutterAngle;
        while (rel > Math.PI) rel -= Math.PI * 2;
        while (rel < -Math.PI) rel += Math.PI * 2;
        if (Math.abs(rel) > 1.25) {
          const brokenIdx = e.bossShuttersBroken.findIndex((b) => !b);
          if (brokenIdx >= 0) {
            e.bossShuttersBroken[brokenIdx] = true;
            state.events.bossShutterCracked = brokenIdx;
            e.hp = Math.max(0, e.hp - 1);
          }
        }
      }
      continue;
    }

    // Launch direction: away from spike center blended gently northward toward bells
    let ldx = d > 0.06 ? dx / d : 0;
    let ldz = d > 0.06 ? dz / d : -1;
    // Slight upward-northward preference when spike hits directly beneath enemy
    ldz -= 0.65;
    const norm = Math.hypot(ldx, ldz);
    if (norm > 1e-4) {
      ldx /= norm;
      ldz /= norm;
    }

    const baseSpeed = 8.4 * clampedStrength * falloff;
    const rawVx = ldx * baseSpeed;
    const rawVz = ldz * baseSpeed;

    // Apply ±10° ballistic aim bias toward nearest northern bell
    const biased = applyBellAimBias(e.x, e.z, rawVx, rawVz, state.bells);

    if (clampedStrength >= 0.78 || d < 0.75) {
      // Full airborne ballistic launch!
      e.vx = biased.vx;
      e.vz = biased.vz;
      e.vy = (6.6 + 2.8 * clampedStrength) * falloff;
      e.airborne = true;
    } else {
      // Even a 0.55× edge-of-window near-miss flips & staggers Armored Rammers!
      e.vx += biased.vx * 0.52;
      e.vz += biased.vz * 0.52;
      e.vy = Math.max(e.vy, 2.8 * clampedStrength);
      e.airborne = e.vy > 1.2;
    }

    // Guaranteed dramatic stagger & spin on all near-miss and direct hits
    e.staggerTimer = Math.max(e.staggerTimer, 0.72 * clampedStrength + 0.35);
    e.tiltX = (biased.vz >= 0 ? 1 : -1) * (0.45 + 0.35 * clampedStrength);
    e.tiltZ = (biased.vx >= 0 ? -1 : 1) * (0.45 + 0.35 * clampedStrength);
    e.rotY += (d >= 0 ? 1 : -1) * 1.35 * clampedStrength;
    e.hitFlash = 1.0;

    state.events.enemyStaggered.push({
      id: e.id,
      x: e.x,
      z: e.z,
      strength: clampedStrength,
    });
  }
}

/**
 * Predict ~300 ms pre-peak convergence nodes where two expanding wave fronts
 * are about to intersect, and update `state.events.peakTension` [0..1].
 */
export function updateConvergenceHints(
  state: SimState,
  fronts: WaveFrontRecord[],
  dt: number,
): void {
  const c = state.waveField.currentC;
  for (let i = fronts.length - 1; i >= 0; i--) {
    const f = fronts[i];
    if (!f) continue;
    f.age += dt;
    f.radius += f.speed * dt;
    if (f.age >= f.maxAge || f.radius > WORLD_CONSTANTS.WORLD_SPAN) {
      fronts.splice(i, 1);
    }
  }

  state.convergenceNodes.length = 0;
  let maxTension = 0;
  const maxR = WORLD_CONSTANTS.BASIN_RADIUS - 0.45;

  for (let i = 0; i < fronts.length; i++) {
    const a = fronts[i];
    if (!a) continue;
    const raFuture = a.radius + c * CONVERGENCE_LOOKAHEAD_S;
    for (let j = i + 1; j < fronts.length; j++) {
      const b = fronts[j];
      if (!b) continue;
      const rbFuture = b.radius + c * CONVERGENCE_LOOKAHEAD_S;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.25 || d > raFuture + rbFuture || d < Math.abs(raFuture - rbFuture)) {
        continue;
      }

      // Compute circle-circle intersection points
      const t = (raFuture * raFuture - rbFuture * rbFuture + d * d) / (2 * d);
      const hSq = raFuture * raFuture - t * t;
      if (hSq < 0) continue;
      const h = Math.sqrt(hSq);
      const mx = a.x + (t * dx) / d;
      const mz = a.z + (t * dz) / d;
      const px = (-dz * h) / d;
      const pz = (dx * h) / d;

      // Measure current proximity to peak intersection (tension rises toward 1.0)
      const gapNow = Math.abs(d - (a.radius + b.radius));
      const tension = Math.max(0.08, Math.min(1.0, 1.0 - gapNow / (c * CONVERGENCE_LOOKAHEAD_S * 2.2)));
      if (tension > maxTension) maxTension = tension;

      const c1x = mx + px;
      const c1z = mz + pz;
      if (c1x * c1x + c1z * c1z <= maxR * maxR && state.convergenceNodes.length < 8) {
        state.convergenceNodes.push({ x: c1x, z: c1z, intensity: tension });
      }
      const c2x = mx - px;
      const c2z = mz - pz;
      if (c2x * c2x + c2z * c2z <= maxR * maxR && state.convergenceNodes.length < 8) {
        state.convergenceNodes.push({ x: c2x, z: c2z, intensity: tension });
      }
    }
  }

  state.events.peakTension = maxTension;
}

/**
 * Scan active wave field & recent wave fronts for constructive interference peaks
 * (45 cm / ±130 ms window) and fire Rogue Spike eruptions.
 */
export function detectAndStepRogueSpikes(
  state: SimState,
  waveField: WaveField,
  fronts: WaveFrontRecord[],
  dt: number,
  spikeCooldowns: Array<{ x: number; z: number; timer: number }>,
): void {
  // Decay active spike visual events
  for (let i = state.activeSpikes.length - 1; i >= 0; i--) {
    const s = state.activeSpikes[i];
    if (!s) continue;
    s.age += dt;
    if (s.age >= s.duration) {
      state.activeSpikes.splice(i, 1);
    }
  }

  // Decay spatial spike cooldowns
  for (let i = spikeCooldowns.length - 1; i >= 0; i--) {
    const cd = spikeCooldowns[i];
    if (!cd) continue;
    cd.timer -= dt;
    if (cd.timer <= 0) spikeCooldowns.splice(i, 1);
  }

  // Sample coarse 16×16 interior lattice for sharp constructive crests (keep rim bounce quiet)
  if (state.activeSpikes.length >= 3) {
    return;
  }
  let peakX = 0;
  let peakZ = 0;
  let peakScore = 0;
  let peakH = 0;
  const maxR = WORLD_CONSTANTS.BASIN_RADIUS - 1.0; // 4.75 m (avoid wall-bounce ghost plumes)
  const step = 0.68;

  for (let z = -maxR; z <= maxR; z += step) {
    for (let x = -maxR; x <= maxR; x += step) {
      if (x * x + z * z > maxR * maxR) continue;
      const h = waveField.sampleHeight(x, z);
      if (h < SPIKE_HEIGHT_THRESHOLD + 0.08) continue;
      const negLap = -waveField.sampleLaplacian(x, z);
      if (negLap < SPIKE_LAPLACIAN_THRESHOLD + 4.0) continue;

      // Skip if near an active spatial spike cooldown
      let blocked = false;
      for (let k = 0; k < spikeCooldowns.length; k++) {
        const cd = spikeCooldowns[k];
        if (cd && Math.hypot(cd.x - x, cd.z - z) < 1.65) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      const score = h * 1.4 + Math.min(1.5, negLap / 30.0);
      if (score > peakScore) {
        peakScore = score;
        peakX = x;
        peakZ = z;
        peakH = h;
      }
    }
  }

  // Also lift peak tension slightly from raw field energy
  const fieldTension = Math.max(0, Math.min(1, waveField.maxAbsHeight / 1.1));
  if (fieldTension > state.events.peakTension) {
    state.events.peakTension = fieldTension;
  }

  if (peakScore > 0) {
    // Check alignment against crossing wave fronts inside ±130 ms window
    let minTimeOffset = WORLD_CONSTANTS.SPIKE_PHASE_WINDOW_S * 0.65;
    if (fronts.length >= 2) {
      for (let i = 0; i < fronts.length; i++) {
        const a = fronts[i];
        if (!a) continue;
        const da = Math.abs(Math.hypot(peakX - a.x, peakZ - a.z) - a.radius) / Math.max(1.0, a.speed);
        for (let j = i + 1; j < fronts.length; j++) {
          const b = fronts[j];
          if (!b) continue;
          const db = Math.abs(Math.hypot(peakX - b.x, peakZ - b.z) - b.radius) / Math.max(1.0, b.speed);
          const off = Math.max(da, db);
          if (off < minTimeOffset) minTimeOffset = off;
        }
      }
    }

    const align = computePhaseAlignment(minTimeOffset, peakH);
    const boost = computeSpikeBoost(align);
    const deadCenter = boost >= 1.15;
    triggerRogueSpike(state, waveField, peakX, peakZ, boost, deadCenter);
    spikeCooldowns.push({ x: peakX, z: peakZ, timer: SPIKE_COOLDOWN_S });
  }
}
