/**
 * Wave-Interactive Enemy Archetypes, Ampoules & Sanctuary Brazier — src/sim/entities.ts
 * 100% DOM-free, Three-free, zero external imports.
 *
 * Archetypes:
 *  - rammer: 200 kg iron torpedo hull driving toward Sanctuary Brazier
 *  - pinger: tripod brass-and-iron buoy emitting anti-phase canceling rings
 *  - chain_mine: 3-sphere tethered bola capturing into Rankine VortexEntity
 *  - boss: Tidal Automaton w/ 3 rotating wave-deflecting shutters + radial surges
 */

import { getBellBodyPos, strikeBell } from './bells';
import { awardScore } from './scoring';
import { WORLD_CONSTANTS, type AmpouleState, type EnemyState, type EnemyType, type SimState } from './types';
import type { WaveField } from './waveField';

const GRAVITY = 15.5;

/** Spawn a new wave-interactive enemy entity with calibrated archetype stats. */
export function createEnemy(
  id: number,
  type: EnemyType,
  x: number,
  z: number,
): EnemyState {
  switch (type) {
    case 'rammer':
      return {
        id,
        type,
        x,
        y: 0,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        rotY: Math.atan2(WORLD_CONSTANTS.BRAZIER_POS.x - x, WORLD_CONSTANTS.BRAZIER_POS.z - z),
        tiltX: 0,
        tiltZ: 0,
        radius: 0.48,
        mass: 200,
        hp: 1,
        maxHp: 1,
        airborne: false,
        staggerTimer: 0,
        capturedByVortex: false,
        pingTimer: 0,
        pingTelegraph: 0,
        mineAngles: [0, 2.094, 4.188],
        bolaSpin: 0,
        bossShutterAngle: 0,
        bossShuttersBroken: [false, false, false],
        bossSurgeTimer: 0,
        hitFlash: 0,
        alive: true,
      };
    case 'pinger':
      return {
        id,
        type,
        x,
        y: 0,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        rotY: 0,
        tiltX: 0,
        tiltZ: 0,
        radius: 0.52,
        mass: 160,
        hp: 1,
        maxHp: 1,
        airborne: false,
        staggerTimer: 0,
        capturedByVortex: false,
        pingTimer: 2.2,
        pingTelegraph: 0,
        mineAngles: [0, 2.094, 4.188],
        bolaSpin: 0,
        bossShutterAngle: 0,
        bossShuttersBroken: [false, false, false],
        bossSurgeTimer: 0,
        hitFlash: 0,
        alive: true,
      };
    case 'chain_mine':
      return {
        id,
        type,
        x,
        y: 0,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        rotY: 0,
        tiltX: 0,
        tiltZ: 0,
        radius: 0.56,
        mass: 120,
        hp: 1,
        maxHp: 1,
        airborne: false,
        staggerTimer: 0,
        capturedByVortex: false,
        pingTimer: 0,
        pingTelegraph: 0,
        mineAngles: [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3],
        bolaSpin: 1.2,
        bossShutterAngle: 0,
        bossShuttersBroken: [false, false, false],
        bossSurgeTimer: 0,
        hitFlash: 0,
        alive: true,
      };
    case 'boss':
      return {
        id,
        type,
        x,
        y: 0,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        rotY: 0,
        tiltX: 0,
        tiltZ: 0,
        radius: 1.15,
        mass: 1800,
        hp: 6,
        maxHp: 6,
        airborne: false,
        staggerTimer: 0,
        capturedByVortex: false,
        pingTimer: 0,
        pingTelegraph: 0,
        mineAngles: [0, 2.094, 4.188],
        bolaSpin: 0,
        bossShutterAngle: 0,
        bossShuttersBroken: [false, false, false],
        bossSurgeTimer: 3.6,
        hitFlash: 0,
        alive: true,
      };
  }
}

/** Create a glass ampoule for Precision Studies (never used in core Arcade/Endless). */
export function createAmpoule(id: number, x: number, z: number): AmpouleState {
  return { id, x, z, vx: 0, vz: 0, intact: true, docked: false };
}

/**
 * Push an enemy strictly inward toward basin origin (0, 0) until its distance
 * to the Sanctuary Brazier (0, 5.35) is guaranteed >= BRAZIER_PUSHBACK_DIST (3.8 m).
 */
export function enforceBrazierPushback(
  enemy: EnemyState,
  minDist: number = WORLD_CONSTANTS.BRAZIER_PUSHBACK_DIST,
): void {
  const bx = WORLD_CONSTANTS.BRAZIER_POS.x;
  const bz = WORLD_CONSTANTS.BRAZIER_POS.z;
  const distNow = Math.hypot(enemy.x - bx, enemy.z - bz);
  if (distNow >= minDist) return;

  // Direction strictly inward toward basin origin (0, 0)
  let dx = -enemy.x;
  let dz = -enemy.z;
  const lenToOrigin = Math.hypot(dx, dz);
  if (lenToOrigin < 0.05) {
    dx = 0;
    dz = -1;
  } else {
    dx /= lenToOrigin;
    dz /= lenToOrigin;
  }

  // Solve |p + t*d - B|^2 = minDist^2 for smallest positive t
  const ox = enemy.x - bx;
  const oz = enemy.z - bz;
  const b = 2 * (ox * dx + oz * dz);
  const c = ox * ox + oz * oz - minDist * minDist;
  const disc = b * b - 4 * c;
  let t = minDist - distNow + 0.1;
  if (disc >= 0) {
    const tPos = (-b + Math.sqrt(disc)) * 0.5;
    if (tPos > 0) t = tPos + 0.05;
  }

  enemy.x += dx * t;
  enemy.z += dz * t;

  // Clamp cleanly inside basin rim while guaranteeing distanceToBrazier >= minDist
  const maxR = WORLD_CONSTANTS.BASIN_RADIUS - 0.55;
  const r = Math.hypot(enemy.x, enemy.z);
  if (r > maxR) {
    enemy.x = (enemy.x / r) * maxR;
    enemy.z = (enemy.z / r) * maxR;
  }

  // Final safety guarantee against corner rounding near curved rim
  const finalDist = Math.hypot(enemy.x - bx, enemy.z - bz);
  if (finalDist < minDist) {
    const fx = enemy.x - bx;
    const fz = enemy.z - bz;
    const fl = Math.hypot(fx, fz);
    if (fl < 1e-4) {
      enemy.x = 0;
      enemy.z = bz - minDist;
    } else {
      enemy.x = bx + (fx / fl) * minDist;
      enemy.z = bz + (fz / fl) * minDist;
    }
  }

  // Impart outward velocity away from Brazier
  enemy.vx = dx * 3.8;
  enemy.vz = dz * 3.8;
  enemy.staggerTimer = Math.max(enemy.staggerTimer, 0.65);
}

/** Kill an enemy and emit score + kill events. */
function killEnemy(state: SimState, enemy: EnemyState, scoreValue: number): void {
  if (!enemy.alive) return;
  enemy.alive = false;
  awardScore(state, scoreValue, scoreValue * 0.4);
  state.events.enemyKilled.push({
    id: enemy.id,
    type: enemy.type,
    x: enemy.x,
    y: enemy.y,
    z: enemy.z,
    score: scoreValue,
  });
}

/**
 * Trigger Sanctuary Brazier seal loss and push ALL threats to distanceToBrazier >= 3.8 m.
 */
export function triggerBrazierHit(state: SimState, waveField: WaveField): void {
  if (state.brazierInvulnTimer > 0) return;

  state.seals = Math.max(0, state.seals - 1);
  state.brazierInvulnTimer = 1.5;
  state.brazierHitFlash = 1.0;
  state.events.brazierHit = true;
  state.events.cameraTraumaAdd += 0.68;

  // Steam burst wave outward from Sanctuary Brazier
  waveField.injectRingImpulse(
    WORLD_CONSTANTS.BRAZIER_POS.x,
    WORLD_CONSTANTS.BRAZIER_POS.z,
    1.2,
    0.8,
    0.85,
  );

  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (!e || !e.alive || e.type === 'boss') continue;
    enforceBrazierPushback(e, WORLD_CONSTANTS.BRAZIER_PUSHBACK_DIST);
  }

  if (state.seals <= 0) {
    state.phase = 'gameover';
  }
}

/** Step all enemies, wave coupling, bell collisions, boss shutters, and Brazier protection. */
export function stepEnemies(state: SimState, waveField: WaveField, dt: number): void {
  state.brazierInvulnTimer = Math.max(0, state.brazierInvulnTimer - dt);
  state.brazierHitFlash = Math.max(0, state.brazierHitFlash - dt * 2.4);

  const bx = WORLD_CONSTANTS.BRAZIER_POS.x;
  const bz = WORLD_CONSTANTS.BRAZIER_POS.z;
  const boss = state.enemies.find((e) => e.alive && e.type === 'boss') ?? null;
  const triadWaveActive = state.triadShockwaveTimer > 0;

  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (!e || !e.alive) continue;

    e.hitFlash = Math.max(0, e.hitFlash - dt * 3.0);
    e.staggerTimer = Math.max(0, e.staggerTimer - dt);
    e.tiltX *= Math.max(0, 1 - dt * 3.5);
    e.tiltZ *= Math.max(0, 1 - dt * 3.5);

    // Apply Triad Mega-Detonation sweeping shockwave
    if (triadWaveActive && e.type !== 'boss') {
      const dr = Math.hypot(e.x, e.z);
      if (Math.abs(dr - state.triadShockwaveRadius) < 1.1) {
        const nx = dr > 0.05 ? e.x / dr : 0;
        const nz = dr > 0.05 ? e.z / dr : -1;
        e.vx += nx * 10.5 * dt * 10;
        e.vz += nz * 10.5 * dt * 10;
        e.vy = Math.max(e.vy, 3.8);
        e.airborne = true;
        e.staggerTimer = Math.max(e.staggerTimer, 1.0);
        if (e.type !== 'chain_mine') {
          killEnemy(state, e, 350);
          continue;
        }
      }
    }

    // Archetype AI & special mechanics
    if (e.type === 'boss') {
      e.bossShutterAngle += dt * 0.82;
      e.bossSurgeTimer -= dt;
      if (e.bossSurgeTimer <= 0) {
        e.bossSurgeTimer = 3.8;
        waveField.injectRingImpulse(e.x, e.z, 1.35, 0.55, 0.62);
      }
      // Keep boss anchored near northern oculus
      e.x += (0 - e.x) * dt * 1.5;
      e.z += (-0.8 - e.z) * dt * 1.5;
      e.vx *= 0.85;
      e.vz *= 0.85;
    } else if (!e.airborne && e.staggerTimer <= 0 && !e.capturedByVortex) {
      // Drive radially toward Sanctuary Brazier
      const tx = bx - e.x;
      const tz = bz - e.z;
      const dist = Math.hypot(tx, tz);
      if (dist > 0.05) {
        const speed = e.type === 'rammer' ? 1.12 : e.type === 'pinger' ? 0.58 : 0.72;
        e.vx += ((tx / dist) * speed - e.vx) * Math.min(1, dt * 2.2);
        e.vz += ((tz / dist) * speed - e.vz) * Math.min(1, dt * 2.2);
        e.rotY = Math.atan2(tx, tz);
      }
    }

    // Counter-Pinger anti-phase canceling ring
    if (e.type === 'pinger' && !e.airborne && e.staggerTimer <= 0) {
      e.pingTimer -= dt;
      if (e.pingTimer < 0.75) {
        e.pingTelegraph = Math.max(0, Math.min(1, 1 - e.pingTimer / 0.75));
      } else {
        e.pingTelegraph = 0;
      }
      if (e.pingTimer <= 0) {
        e.pingTimer = 3.4;
        e.pingTelegraph = 0;
        // Inject canceling negative anti-phase pulse ring
        waveField.injectRingImpulse(e.x, e.z, 1.35, 0.55, -0.45);
        state.events.pingerPulse.push({ x: e.x, z: e.z });
      }
    }

    // Chain-Mine Cluster spinning bola links
    if (e.type === 'chain_mine') {
      const spinRate = e.capturedByVortex ? e.bolaSpin : 1.1;
      for (let m = 0; m < 3; m++) {
        e.mineAngles[m] = (e.mineAngles[m] ?? 0) + spinRate * dt;
      }
      if (!e.capturedByVortex) {
        e.bolaSpin = Math.max(1.1, e.bolaSpin - dt * 2.2);
      }
    }

    // Wave gradient buoyant push when grounded in water
    if (!e.airborne) {
      const h = waveField.sampleHeight(e.x, e.z);
      // Ride the surface (small freeboard), but never clip through the basin floor in a crater
      e.y = Math.max(h + 0.06, -0.45);
      const grad = waveField.sampleGradient(e.x, e.z);
      const slopeFactor = e.type === 'boss' ? 0.05 : e.type === 'rammer' ? 1.9 : 2.5;
      e.vx -= grad.dhdx * slopeFactor * dt;
      e.vz -= grad.dhdz * slopeFactor * dt;

      // Water drag
      const drag = e.capturedByVortex ? 0.96 : 0.92;
      e.vx *= Math.pow(drag, dt * 60);
      e.vz *= Math.pow(drag, dt * 60);
    } else {
      // Airborne ballistic gravity
      e.vy -= GRAVITY * dt;
      e.y += e.vy * dt;
      if (e.y <= 0 && e.vy < 0) {
        e.y = 0;
        e.vy = 0;
        e.airborne = false;
        waveField.injectRadialImpulse(e.x, e.z, -0.25, 0.65);
      }
    }

    // Integrate horizontal motion
    e.x += e.vx * dt;
    e.z += e.vz * dt;

    // Chain-Mine Bola impact against Tidal Boss!
    if (
      boss &&
      e.id !== boss.id &&
      e.type === 'chain_mine' &&
      (e.capturedByVortex || Math.hypot(e.vx, e.vz) > 3.2) &&
      Math.hypot(e.x - boss.x, e.z - boss.z) < boss.radius + e.radius + 0.3
    ) {
      const allBroken = boss.bossShuttersBroken.every(Boolean);
      const dmg = allBroken ? 2 : 1;
      boss.hp = Math.max(0, boss.hp - dmg);
      boss.hitFlash = 1.0;
      boss.staggerTimer = 0.8;
      state.events.cameraTraumaAdd += 0.55;
      awardScore(state, 900, 380);
      waveField.injectRadialImpulse(boss.x, boss.z, 0.85, 1.4);
      killEnemy(state, e, 600);
      if (boss.hp <= 0) {
        killEnemy(state, boss, 3000);
      }
      continue;
    }

    // Check collisions against the 6 hanging cathedral bells!
    let hitBell = false;
    const speed = Math.hypot(e.vx, e.vz);
    if (e.type !== 'boss' && (e.airborne || speed > 3.6 || e.capturedByVortex)) {
      for (let b = 0; b < state.bells.length; b++) {
        const bell = state.bells[b];
        if (!bell) continue;
        const bp = getBellBodyPos(bell);
        const horizDist = Math.hypot(e.x - bp.x, e.z - bp.z);
        if (horizDist < bell.radius + e.radius + 0.32 && (e.y > 0.35 || speed > 4.2 || e.capturedByVortex)) {
          const viaBola = e.type === 'chain_mine';
          const intensity = viaBola ? 1.5 : Math.min(1.4, 0.65 + speed * 0.08);
          strikeBell(state, bell, intensity, viaBola);
          killEnemy(state, e, viaBola ? 600 : 250);
          hitBell = true;
          break;
        }
      }
    }
    if (hitBell) continue;

    // Bank-shot wall bounce inside basin rim
    const maxR = WORLD_CONSTANTS.BASIN_RADIUS - 0.35;
    const r = Math.hypot(e.x, e.z);
    if (r > maxR && !e.airborne) {
      const nx = e.x / r;
      const nz = e.z / r;
      e.x = nx * maxR;
      e.z = nz * maxR;
      const vn = e.vx * nx + e.vz * nz;
      if (vn > 0) {
        e.vx -= 1.65 * vn * nx;
        e.vz -= 1.65 * vn * nz;
        if (vn > 2.6) {
          awardScore(state, 400, 150); // Bank-shot wall bounce bonus!
        }
      }
    }

    // Check Sanctuary Brazier breach (strictly grounded enemies in active play)
    if (
      state.phase === 'playing' &&
      e.type !== 'boss' &&
      !e.airborne &&
      Math.hypot(e.x - bx, e.z - bz) < 0.85 + e.radius
    ) {
      triggerBrazierHit(state, waveField);
    }
  }

  // Prune dead enemies cleanly
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i];
    if (e && !e.alive) {
      state.enemies.splice(i, 1);
    }
  }
}

/** Step Precision Study glass ampoules (isolated from core modes). */
export function stepAmpoules(state: SimState, waveField: WaveField, dt: number): void {
  for (let i = 0; i < state.ampoules.length; i++) {
    const a = state.ampoules[i];
    if (!a || !a.intact || a.docked) continue;
    const grad = waveField.sampleGradient(a.x, a.z);
    a.vx -= grad.dhdx * 1.45 * dt;
    a.vz -= grad.dhdz * 1.45 * dt;
    a.vx *= Math.pow(0.94, dt * 60);
    a.vz *= Math.pow(0.94, dt * 60);
    a.x += a.vx * dt;
    a.z += a.vz * dt;

    const r = Math.hypot(a.x, a.z);
    const maxR = WORLD_CONSTANTS.BASIN_RADIUS - 0.5;
    if (r > maxR) {
      a.x = (a.x / r) * maxR;
      a.z = (a.z / r) * maxR;
      const vn = (a.vx * a.x + a.vz * a.z) / maxR;
      if (vn > 2.2) {
        a.intact = false;
      } else {
        a.vx *= -0.5;
        a.vz *= -0.5;
      }
    }

    // Northern docking alcove check
    if (a.z < -4.2 && Math.abs(a.x) < 1.2) {
      a.docked = true;
      awardScore(state, 500, 200);
    }
  }
}
