/**
 * Tidal Boss rules in one place — src/sim/boss.ts (DOM-free, Three-free)
 *
 * Six hits win the fight. The first three each knock a shutter off; after that the core is open.
 * Anything heavy counts: a strong Rogue Spike beside it, any launched enemy, a flung mine or a triad.
 * Escorts keep arriving while it stands, so there is always something left to throw.
 */

import { awardScore } from './scoring';
import type { EnemyState, EnemyType, SimState } from './types';

/** A spike must be at least this strong to hurt the boss. */
const BOSS_SPIKE_MIN = 0.95;
/** After a spike or triad lands, how long until the next one counts. */
const BOSS_RECOVER_S = 2.2;
/** The boss's own surges raise spikes too; only ones following a plunge may hurt it. */
const PLUNGE_CREDIT_S = 0.9;
const ESCORT_EVERY_S = 3.4;
const ESCORT_MAX = 3;
const ESCORTS: ReadonlyArray<{ type: EnemyType; angleDeg: number }> = [
  { type: 'rammer', angleDeg: -30 },
  { type: 'chain_mine', angleDeg: 34 },
  { type: 'rammer', angleDeg: 14 },
  { type: 'rammer', angleDeg: 40 },
  { type: 'chain_mine', angleDeg: -38 },
];

export function findBoss(state: SimState): EnemyState | null {
  return state.enemies.find((e) => e.alive && e.type === 'boss') ?? null;
}

/** Land a hit. `recovers` hits (spikes, triads) are rate-limited; thrown enemies always count. */
export function hitBoss(state: SimState, boss: EnemyState, damage: number, recovers: boolean): boolean {
  if (!boss.alive || (recovers && (boss.bossRecoverTimer ?? 0) > 0)) return false;
  if (recovers) boss.bossRecoverTimer = BOSS_RECOVER_S;

  const shutter = boss.bossShuttersBroken.findIndex((broken) => !broken);
  if (shutter >= 0) {
    boss.bossShuttersBroken[shutter] = true;
    state.events.bossShutterCracked = shutter;
  }
  boss.hp = Math.max(0, boss.hp - damage);
  boss.hitFlash = 1.0;
  boss.staggerTimer = Math.max(boss.staggerTimer, 0.8);
  state.events.cameraTraumaAdd += 0.4;
  awardScore(state, 900, 380);

  if (boss.hp <= 0) {
    boss.alive = false;
    awardScore(state, 3000, 1200);
    state.events.enemyKilled.push({ id: boss.id, type: 'boss', x: boss.x, y: boss.y, z: boss.z, score: 3000 });
  }
  return true;
}

/** A Rogue Spike went up within reach of the boss. */
export function spikeBoss(state: SimState, boss: EnemyState, strength: number): void {
  const byPlayer = (boss.bossPlungeTimer ?? 0) > 0 || state.events.plungeFired.length > 0;
  if (!byPlayer || strength < BOSS_SPIKE_MIN || !hitBoss(state, boss, 1, true)) {
    boss.hitFlash = Math.max(boss.hitFlash, 0.4);
  }
}

/** Tick recovery and send the next escort once the scripted wave has run dry. */
export function stepBossFight(state: SimState, dt: number): void {
  const boss = findBoss(state);
  if (!boss) return;
  const plunged = state.events.plungeFired.some((p) => !p.softAbort);
  boss.bossPlungeTimer = plunged ? PLUNGE_CREDIT_S : Math.max(0, (boss.bossPlungeTimer ?? 0) - dt);
  boss.bossRecoverTimer = Math.max(0, (boss.bossRecoverTimer ?? 0) - dt);
  if (state.pendingSpawns.length > 0 || state.enemies.length - 1 >= ESCORT_MAX) return;
  boss.bossEscortTimer = (boss.bossEscortTimer ?? ESCORT_EVERY_S * 0.5) - dt;
  if (boss.bossEscortTimer > 0) return;
  boss.bossEscortTimer = ESCORT_EVERY_S;
  const n = boss.bossEscortCount ?? 0;
  boss.bossEscortCount = n + 1;
  const next = ESCORTS[n % ESCORTS.length]!;
  state.pendingSpawns.push({ type: next.type, delay: 0, angle: (next.angleDeg * Math.PI) / 180 });
}
