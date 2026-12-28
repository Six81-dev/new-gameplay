/**
 * Sanctuary Trials, Endless Resonance & 10 Precision Studies — src/sim/waves.ts
 * 100% DOM-free, Three-free, zero external imports.
 */

import { createAmpoule, createEnemy } from './entities';
import { mulberry32Step } from './prng';
import type { EnemyType, MoodId, SimState, StudyDefinition } from './types';

export interface WaveDefinition {
  wave: number;
  mood: MoodId;
  elliptical: boolean;
  spawns: Array<{ type: EnemyType; delay: number; angleDeg: number }>;
}

/** 8 hand-crafted Sanctuary Trials spanning all 4 lighting moods. */
export const TRIAL_WAVES: readonly WaveDefinition[] = [
  {
    wave: 1,
    mood: 'morning',
    elliptical: false,
    spawns: [
      { type: 'rammer', delay: 0.4, angleDeg: 0 },
      { type: 'rammer', delay: 3.4, angleDeg: -28 },
      { type: 'rammer', delay: 6.2, angleDeg: 28 },
    ],
  },
  {
    wave: 2,
    mood: 'morning',
    elliptical: false,
    spawns: [
      { type: 'rammer', delay: 0.5, angleDeg: -20 },
      { type: 'pinger', delay: 2.2, angleDeg: 20 },
      { type: 'rammer', delay: 4.8, angleDeg: 0 },
      { type: 'rammer', delay: 7.2, angleDeg: -36 },
      { type: 'pinger', delay: 9.0, angleDeg: 32 },
    ],
  },
  {
    wave: 3,
    mood: 'noon',
    elliptical: true,
    spawns: [
      { type: 'rammer', delay: 0.5, angleDeg: -32 },
      { type: 'rammer', delay: 1.8, angleDeg: 32 },
      { type: 'chain_mine', delay: 3.6, angleDeg: 0 },
      { type: 'pinger', delay: 6.2, angleDeg: -24 },
      { type: 'rammer', delay: 8.0, angleDeg: 24 },
    ],
  },
  {
    wave: 4,
    mood: 'noon',
    elliptical: true,
    spawns: [
      { type: 'chain_mine', delay: 0.5, angleDeg: -25 },
      { type: 'chain_mine', delay: 1.9, angleDeg: 25 },
      { type: 'pinger', delay: 4.0, angleDeg: 0 },
      { type: 'rammer', delay: 5.5, angleDeg: -42 },
      { type: 'rammer', delay: 6.8, angleDeg: 42 },
      { type: 'rammer', delay: 8.5, angleDeg: 0 },
    ],
  },
  {
    wave: 5,
    mood: 'squall',
    elliptical: false,
    spawns: [
      { type: 'rammer', delay: 0.4, angleDeg: -40 },
      { type: 'rammer', delay: 1.0, angleDeg: 40 },
      { type: 'pinger', delay: 2.6, angleDeg: -15 },
      { type: 'chain_mine', delay: 4.4, angleDeg: 15 },
      { type: 'rammer', delay: 6.0, angleDeg: 0 },
      { type: 'pinger', delay: 7.8, angleDeg: 35 },
      { type: 'rammer', delay: 9.2, angleDeg: -35 },
    ],
  },
  {
    wave: 6,
    mood: 'squall',
    elliptical: false,
    spawns: [
      { type: 'chain_mine', delay: 0.5, angleDeg: -30 },
      { type: 'pinger', delay: 1.5, angleDeg: 0 },
      { type: 'chain_mine', delay: 2.5, angleDeg: 30 },
      { type: 'rammer', delay: 4.2, angleDeg: -48 },
      { type: 'rammer', delay: 4.8, angleDeg: 48 },
      { type: 'pinger', delay: 6.8, angleDeg: -20 },
      { type: 'rammer', delay: 8.2, angleDeg: 20 },
      { type: 'rammer', delay: 9.6, angleDeg: 0 },
    ],
  },
  {
    wave: 7,
    mood: 'twilight',
    elliptical: false,
    spawns: [
      { type: 'rammer', delay: 0.4, angleDeg: -42 },
      { type: 'pinger', delay: 1.2, angleDeg: -18 },
      { type: 'chain_mine', delay: 2.6, angleDeg: 18 },
      { type: 'rammer', delay: 3.4, angleDeg: 42 },
      { type: 'rammer', delay: 5.2, angleDeg: 0 },
      { type: 'pinger', delay: 6.4, angleDeg: 30 },
      { type: 'chain_mine', delay: 8.0, angleDeg: -30 },
      { type: 'rammer', delay: 9.4, angleDeg: -12 },
      { type: 'rammer', delay: 10.2, angleDeg: 12 },
    ],
  },
  {
    wave: 8,
    mood: 'twilight',
    elliptical: false,
    spawns: [
      { type: 'boss', delay: 0.2, angleDeg: 0 },
      { type: 'chain_mine', delay: 2.4, angleDeg: -38 },
      { type: 'chain_mine', delay: 4.6, angleDeg: 38 },
      { type: 'rammer', delay: 7.5, angleDeg: -22 },
      { type: 'pinger', delay: 10.0, angleDeg: 22 },
      { type: 'chain_mine', delay: 12.6, angleDeg: 0 },
    ],
  },
] as const;

/** 10 Optional Acoustic Precision Studies (elliptical bank-shots, Chladni traps, ampoules). */
export const STUDY_DEFINITIONS: readonly StudyDefinition[] = [
  { id: 1, title: 'Swell Focusing', mood: 'morning', elliptical: false, defaultPreset: 1, hasAmpoule: false },
  { id: 2, title: 'Twin Foci Bank', mood: 'noon', elliptical: true, defaultPreset: 1, hasAmpoule: false },
  { id: 3, title: 'Harmonic Node', mood: 'morning', elliptical: false, defaultPreset: 2, hasAmpoule: false },
  { id: 4, title: 'Chladni Snare', mood: 'squall', elliptical: false, defaultPreset: 3, hasAmpoule: false },
  { id: 5, title: 'Glass Ferry I', mood: 'noon', elliptical: true, defaultPreset: 1, hasAmpoule: true },
  { id: 6, title: 'Counter-Phase', mood: 'squall', elliptical: false, defaultPreset: 2, hasAmpoule: false },
  { id: 7, title: 'Bola Pendulum', mood: 'twilight', elliptical: false, defaultPreset: 2, hasAmpoule: false },
  { id: 8, title: 'Elliptical Ricochet', mood: 'noon', elliptical: true, defaultPreset: 3, hasAmpoule: false },
  { id: 9, title: 'Glass Ferry II', mood: 'morning', elliptical: true, defaultPreset: 3, hasAmpoule: true },
  { id: 10, title: 'Grand Nodal Study', mood: 'twilight', elliptical: true, defaultPreset: 3, hasAmpoule: true },
] as const;

const MOOD_CYCLE: readonly MoodId[] = ['morning', 'noon', 'squall', 'twilight'] as const;

function nextRand(state: SimState): number {
  const res = mulberry32Step(state.prngState);
  state.prngState = res.state;
  return res.value;
}

/** Queue wave spawns deterministically according to active GameMode. */
export function configureWave(state: SimState, waveNum: number): void {
  state.wave = Math.max(1, Math.floor(waveNum));
  state.waveTimer = 0;
  state.waveSpawnedCount = 0;
  state.pendingSpawns.length = 0;
  state.ampoules.length = 0;

  if (state.mode === 'studies') {
    const idx = (state.wave - 1) % STUDY_DEFINITIONS.length;
    const def = STUDY_DEFINITIONS[idx] ?? STUDY_DEFINITIONS[0]!;
    state.mood = def.mood;
    state.ellipticalBasin = def.elliptical;
    state.harmonicPreset = def.defaultPreset;
    if (def.hasAmpoule) {
      state.ampoules.push(createAmpoule(state.nextEntityId++, -1.2, 2.2));
      state.ampoules.push(createAmpoule(state.nextEntityId++, 1.2, 2.2));
    }
    state.pendingSpawns.push(
      { type: 'rammer', delay: 0.6, angle: -0.4 },
      { type: 'pinger', delay: 2.4, angle: 0.4 },
      { type: 'chain_mine', delay: 4.2, angle: 0.0 },
    );
    state.waveTargetCount = state.pendingSpawns.length;
    return;
  }

  if (state.mode === 'trials') {
    const clamped = Math.min(TRIAL_WAVES.length, state.wave);
    const def = TRIAL_WAVES[clamped - 1] ?? TRIAL_WAVES[0]!;
    state.mood = def.mood;
    state.ellipticalBasin = def.elliptical;
    for (let i = 0; i < def.spawns.length; i++) {
      const s = def.spawns[i];
      if (!s) continue;
      state.pendingSpawns.push({
        type: s.type,
        delay: s.delay,
        angle: (s.angleDeg * Math.PI) / 180,
      });
    }
    state.waveTargetCount = state.pendingSpawns.length;
    return;
  }

  // Endless Resonance: deterministic Mulberry32 wave generation
  const moodIdx = Math.floor((state.wave - 1) / 2) % MOOD_CYCLE.length;
  state.mood = MOOD_CYCLE[moodIdx] ?? 'morning';
  state.ellipticalBasin = state.mood === 'noon';

  const count = Math.min(18, 4 + state.wave * 2);
  let delay = 0.5;
  for (let i = 0; i < count; i++) {
    const roll = nextRand(state);
    let type: EnemyType = 'rammer';
    if (state.wave >= 3 && roll > 0.72) {
      type = 'chain_mine';
    } else if (state.wave >= 2 && roll > 0.48) {
      type = 'pinger';
    }
    const angle = (nextRand(state) - 0.5) * 1.65;
    state.pendingSpawns.push({ type, delay, angle });
    delay += Math.max(0.75, 2.2 - state.wave * 0.08);
  }
  if (state.wave % 5 === 0) {
    state.pendingSpawns.unshift({ type: 'boss', delay: 0.3, angle: 0 });
  }
  state.waveTargetCount = state.pendingSpawns.length;
}

/** Flush due spawns from `state.pendingSpawns` into `state.enemies`. */
export function processPendingSpawns(state: SimState, dt: number): void {
  state.waveTimer += dt;
  for (let i = state.pendingSpawns.length - 1; i >= 0; i--) {
    const p = state.pendingSpawns[i];
    if (!p) continue;
    if (state.waveTimer >= p.delay) {
      const spawnDist = p.type === 'boss' ? 0.8 : 4.65;
      const x = p.type === 'boss' ? 0 : Math.sin(p.angle) * spawnDist;
      const z = p.type === 'boss' ? -0.8 : -Math.cos(p.angle) * spawnDist;
      state.enemies.push(createEnemy(state.nextEntityId++, p.type, x, z));
      state.waveSpawnedCount += 1;
      state.pendingSpawns.splice(i, 1);
    }
  }
}
