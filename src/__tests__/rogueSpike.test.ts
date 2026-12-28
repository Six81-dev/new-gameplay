import { describe, expect, it } from 'vitest';
import { createInitialBells } from '../sim/bells';
import { createEnemy, enforceBrazierPushback } from '../sim/entities';
import {
  applyBellAimBias,
  applyPeakMagnetism,
  computePhaseAlignment,
  computeSpikeBoost,
  triggerRogueSpike,
} from '../sim/rogueSpike';
import { createInitialSimState, getWaveField } from '../sim/stepSim';
import { WORLD_CONSTANTS } from '../sim/types';

describe('Rogue Spike steepening, magnetism, aim bias & Brazier pushback', () => {
  it('steepens smoothly between 0.55x and 1.38x over the ±130 ms phase window', () => {
    expect(computeSpikeBoost(0)).toBeCloseTo(0.55, 5);
    expect(computeSpikeBoost(1)).toBeCloseTo(1.38, 5);
    expect(computeSpikeBoost(0.5)).toBeCloseTo((0.55 + 1.38) * 0.5, 3);

    const alignZero = computePhaseAlignment(0, 1.25);
    const alignEdge = computePhaseAlignment(0.125, 0.72);
    const alignOut = computePhaseAlignment(0.20, 1.0);
    expect(alignZero).toBeCloseTo(1.0, 3);
    expect(alignEdge).toBeGreaterThan(0);
    expect(alignEdge).toBeLessThan(alignZero);
    expect(alignOut).toBe(0);
  });

  it('applies <= 18 cm peak magnetism toward nearest heavy enemy', () => {
    const rammer = createEnemy(1, 'rammer', 0.40, 0);
    const mag = applyPeakMagnetism(0, 0, [rammer]);
    const pullDist = Math.hypot(mag.x, mag.z);
    expect(pullDist).toBeCloseTo(WORLD_CONSTANTS.SPIKE_MAGNETISM_M, 5);
    expect(mag.targetId).toBe(1);

    // Closer than 18 cm snaps cleanly without overshooting
    const closeRammer = createEnemy(2, 'rammer', 0.10, 0);
    const magClose = applyPeakMagnetism(0, 0, [closeRammer]);
    expect(magClose.x).toBeCloseTo(0.10, 5);
  });

  it('biases upward launch up to ±10° toward nearest northern bell', () => {
    const bells = createInitialBells();
    const northBell = bells[2]!; // -21° azimuth
    const dirToBell = { x: northBell.x, z: northBell.z - 0 };
    const bellAngle = Math.atan2(dirToBell.z, dirToBell.x);
    // Aim 8° off from bell
    const offsetAngle = bellAngle + (8 * Math.PI) / 180;
    const vx = Math.cos(offsetAngle) * 10;
    const vz = Math.sin(offsetAngle) * 10;

    const biased = applyBellAimBias(0, 0, vx, vz, bells, WORLD_CONSTANTS.BELL_AIM_CONE_DEG);
    const newAngle = Math.atan2(biased.vz, biased.vx);
    expect(Math.abs(newAngle - bellAngle)).toBeLessThan(0.01);
  });

  it('staggers and spins an Armored Rammer even on a 0.55x edge-of-window near-miss spike', () => {
    const state = createInitialSimState('trials', 42);
    const field = getWaveField(state);
    const rammer = createEnemy(state.nextEntityId++, 'rammer', 0.35, -0.5);
    const prevRotY = rammer.rotY;
    state.enemies.push(rammer);

    triggerRogueSpike(state, field, 0, -0.5, 0.55, false);

    expect(rammer.staggerTimer).toBeGreaterThan(0.5);
    expect(Math.abs(rammer.rotY - prevRotY)).toBeGreaterThan(0.3);
    expect(Math.abs(rammer.tiltX) + Math.abs(rammer.tiltZ)).toBeGreaterThan(0.5);
    expect(state.events.enemyStaggered.length).toBe(1);
    expect(state.events.spikes.length).toBe(1);
  });

  it('pushes all breached enemies strictly inward toward (0, 0) to distanceToBrazier >= 3.8 m', () => {
    const bx = WORLD_CONSTANTS.BRAZIER_POS.x;
    const bz = WORLD_CONSTANTS.BRAZIER_POS.z;

    const spots = [
      { x: 0.0, z: 5.0 },
      { x: -1.1, z: 4.5 },
      { x: 1.4, z: 4.1 },
      { x: 0.2, z: 2.2 },
    ];

    for (let i = 0; i < spots.length; i++) {
      const s = spots[i]!;
      const e = createEnemy(i + 1, 'rammer', s.x, s.z);
      const startZ = e.z;
      enforceBrazierPushback(e, WORLD_CONSTANTS.BRAZIER_PUSHBACK_DIST);
      const dist = Math.hypot(e.x - bx, e.z - bz);
      expect(dist).toBeGreaterThanOrEqual(WORLD_CONSTANTS.BRAZIER_PUSHBACK_DIST - 1e-4);
      expect(e.z).toBeLessThan(startZ); // pushed northward toward (0, 0)
    }
  });
});
