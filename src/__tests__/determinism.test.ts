import { describe, expect, it } from 'vitest';
import { strikeBell } from '../sim/bells';
import { createEnemy } from '../sim/entities';
import { getDailySeed, hashState, Mulberry32 } from '../sim/prng';
import { loadLeaderboard, multiplierToGrade, saveLeaderboardEntry } from '../sim/scoring';
import { createInitialSimState, startMode, stepSim } from '../sim/stepSim';
import { createEmptyInputFrame, WORLD_CONSTANTS } from '../sim/types';

function runWithRefreshRate(hz: number, totalSeconds: number, seed: number): number {
  const state = createInitialSimState('endless', seed);
  startMode(state, 'endless', seed);

  const frameDt = 1 / hz;
  const fixedDt = WORLD_CONSTANTS.FIXED_DT;
  let accumulator = 0;
  let fixedTick = 0;
  const totalFrames = Math.round(totalSeconds * hz);

  for (let f = 0; f < totalFrames; f++) {
    accumulator += Math.min(frameDt, WORLD_CONSTANTS.MAX_FRAME_DT);
    while (accumulator + 1e-9 >= fixedDt) {
      const input = createEmptyInputFrame('desktop');
      input.stylusX = Math.sin(fixedTick * 0.08) * 1.4;
      input.stylusZ = Math.cos(fixedTick * 0.06) * 1.2;
      input.stylusActive = true;
      if (fixedTick === 10) input.hammersTriggered = ['NW', 'NE'];
      if (fixedTick === 28) {
        input.plungeRelease = true;
        input.plungeChargeNorm = 0.75;
        input.plungeHoldTime = 0.4;
      }
      if (fixedTick === 55) input.vacuumTrigger = true;
      if (fixedTick === 75) input.overdriveToggle = true;

      stepSim(state, input, fixedDt);
      accumulator -= fixedDt;
      fixedTick += 1;
    }
  }
  return hashState(state);
}

describe('Determinism, Triad Mega-Detonation & Scoring', () => {
  it('produces identical Daily Seed replay hashes across 60 Hz, 120 Hz, and 144 Hz accumulator feeds', () => {
    const seed = getDailySeed(new Date('2026-12-28T00:00:00Z'));
    expect(seed).toBe(getDailySeed(new Date('2026-12-28T18:30:00Z')));

    const rngA = new Mulberry32(seed);
    const rngB = new Mulberry32(seed);
    for (let i = 0; i < 20; i++) {
      expect(rngA.next()).toBe(rngB.next());
    }

    const h60 = runWithRefreshRate(60, 2.0, seed);
    const h120 = runWithRefreshRate(120, 2.0, seed);
    const h144 = runWithRefreshRate(144, 2.0, seed);

    expect(h120).toBe(h60);
    expect(h144).toBe(h60);
  });

  it('triggers I → IV → V Triad Mega-Detonation (42 ms hit-stop, +30% Oil-Film charge, Boss shutter crack)', () => {
    const state = createInitialSimState('trials', 7);
    startMode(state, 'trials', 7);
    state.overdriveCharge = 0.1;

    const boss = createEnemy(state.nextEntityId++, 'boss', 0, -0.8);
    state.enemies.push(boss);

    const bellI = state.bells.find((b) => b.degree === 'I')!;
    const bellIV = state.bells.find((b) => b.degree === 'IV')!;
    const bellV = state.bells.find((b) => b.degree === 'V')!;

    expect(bellI.nextInTriad).toBe(true);
    expect(strikeBell(state, bellI, 1.0)).toBe(false);
    expect(bellIV.nextInTriad).toBe(true);
    expect(strikeBell(state, bellIV, 1.0)).toBe(false);
    expect(bellV.nextInTriad).toBe(true);

    const chargeBeforeV = state.overdriveCharge;
    const completed = strikeBell(state, bellV, 1.0);
    expect(completed).toBe(true);
    expect(state.events.triadCompleted).toBe(true);
    expect(state.hitStopTimer).toBeCloseTo(0.042, 4);
    expect(state.events.hitStopTriggeredMs).toBe(42);
    expect(state.overdriveCharge).toBeCloseTo(Math.min(1, chargeBeforeV + 0.08 + 0.3), 3);
    expect(boss.bossShuttersBroken[0]).toBe(true);
    expect(state.bestTriadChain).toBe(1);
  });

  it('maps style multipliers 1..12 to C..Ω and safely handles missing localStorage in Node', () => {
    expect(multiplierToGrade(1)).toBe('C');
    expect(multiplierToGrade(2)).toBe('B');
    expect(multiplierToGrade(4)).toBe('A');
    expect(multiplierToGrade(6)).toBe('S');
    expect(multiplierToGrade(9)).toBe('SS');
    expect(multiplierToGrade(12)).toBe('Ω');

    expect(loadLeaderboard()).toEqual([]);
    const saved = saveLeaderboardEntry({
      score: 4200,
      grade: 'S',
      wave: 4,
      seed: 123,
      device: 'touch',
      date: '2026-12-28',
      hash: 'ABCD1234',
    });
    expect(saved).toHaveLength(1);
    expect(saved[0]?.device).toBe('touch');
  });
});
