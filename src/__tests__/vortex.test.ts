import { describe, expect, it } from 'vitest';
import { createEnemy } from '../sim/entities';
import {
  applyVortexForcesToEnemies,
  computeRankineTangentialSpeed,
  computeRankineVelocityVector,
  VORTEX_CIRCULATION_DECAY_TAU,
  VORTEX_CORE_RADIUS,
  VORTEX_MIN_CIRCULATION,
  VORTEX_STATIONARY_TTL,
  VortexEntity,
} from '../sim/vortex';

describe('Analytical Rankine VortexEntity', () => {
  it('is strictly continuous at r_core and has zero singularity at d = 0', () => {
    const gamma = 6.5;
    const rCore = VORTEX_CORE_RADIUS;

    expect(computeRankineTangentialSpeed(0, gamma, rCore)).toBe(0);
    const vecOrigin = computeRankineVelocityVector(0, 0, 0, 0, gamma, rCore);
    expect(Number.isFinite(vecOrigin.ux)).toBe(true);
    expect(Number.isFinite(vecOrigin.uz)).toBe(true);
    expect(vecOrigin.tangentialSpeed).toBe(0);

    const eps = 1e-5;
    const inside = computeRankineTangentialSpeed(rCore - eps, gamma, rCore);
    const atCore = computeRankineTangentialSpeed(rCore, gamma, rCore);
    const outside = computeRankineTangentialSpeed(rCore + eps, gamma, rCore);
    expect(inside).toBeCloseTo(atCore, 3);
    expect(outside).toBeCloseTo(atCore, 3);

    // Falls off as 1/d outside core
    const doubleR = computeRankineTangentialSpeed(rCore * 2, gamma, rCore);
    expect(doubleR).toBeCloseTo(atCore * 0.5, 5);
  });

  it('decays circulation smoothly with τ = 0.80 s and transitions swirl-to-linear fling', () => {
    const v = new VortexEntity();
    v.charge({ x: 0, z: 0 }, 5.0, 0.25);
    expect(v.state.active).toBe(true);
    expect(v.state.circulation).toBeGreaterThanOrEqual(VORTEX_MIN_CIRCULATION);

    // Launch straight North (-Z)
    const launched = v.release(false, { x: 0, z: -1 });
    expect(launched).toBe(true);
    expect(v.state.stationary).toBe(false);
    expect(v.state.vz).toBeLessThan(0);

    const gammaStart = v.state.circulation;
    const steps = 48; // 0.80 s at 60 Hz
    for (let i = 0; i < steps; i++) {
      v.step(1 / 60);
    }
    expect(v.state.circulation).toBeCloseTo(gammaStart * Math.exp(-0.8 / VORTEX_CIRCULATION_DECAY_TAU), 2);
    expect(v.state.z).toBeLessThan(-1.5);
  });

  it('spawns a ~2.0 s stationary foaming vortex on un-aimed lift and captures chain-mines into a spinning bola', () => {
    const v = new VortexEntity();
    v.charge({ x: 0.5, z: 0.5 }, 4.5, 0.35);
    const ok = v.release(true, null);
    expect(ok).toBe(true);
    expect(v.state.stationary).toBe(true);
    expect(v.state.maxLife).toBeCloseTo(VORTEX_STATIONARY_TTL, 3);

    const mine = createEnemy(1, 'chain_mine', 1.4, 0.5);
    applyVortexForcesToEnemies(v.state, [mine], 1 / 60);
    expect(mine.capturedByVortex).toBe(true);
    expect(mine.bolaSpin).toBeGreaterThan(1.2);

    // Step past 2.0 s TTL -> deactivates cleanly
    for (let i = 0; i < 130; i++) {
      v.step(1 / 60);
    }
    expect(v.state.active).toBe(false);
  });
});
