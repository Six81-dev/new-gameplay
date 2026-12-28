/**
 * Deterministic PRNG & Simulation State Checksum — src/sim/prng.ts
 * 100% DOM-free, Three-free, zero external imports.
 */

import type { SimState } from './types';

const FLOAT_SCRATCH = new Float32Array(1);
const UINT_SCRATCH = new Uint32Array(FLOAT_SCRATCH.buffer);

/** Convert a finite float to deterministic IEEE-754 float32 bits (normalizing -0 to +0). */
export function floatToBits(v: number): number {
  const safe = Number.isFinite(v) ? (v === 0 ? 0 : v) : 0;
  FLOAT_SCRATCH[0] = safe;
  return UINT_SCRATCH[0] ?? 0;
}

/** Pure stateless Mulberry32 transition returning normalized [0, 1) float and next uint32 state. */
export function mulberry32Step(state: number): { value: number; state: number } {
  let s = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, state: s >>> 0 };
}

/** Deterministic Mulberry32 PRNG class. */
export class Mulberry32 {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  getState(): number {
    return this.state;
  }

  setState(state: number): void {
    this.state = state >>> 0;
  }

  /** Returns a float in [0, 1). */
  next(): number {
    const res = mulberry32Step(this.state);
    this.state = res.state;
    return res.value;
  }

  /** Returns a float in [min, max). */
  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  /** Returns an integer in [min, maxInclusive]. */
  int(min: number, maxInclusive: number): number {
    return min + Math.floor(this.next() * (maxInclusive - min + 1));
  }
}

/** Mix a 32-bit unsigned value into an FNV-1a rolling hash. */
export function hashMix32(hash: number, value: number): number {
  let h = hash ^ (value >>> 0);
  h = Math.imul(h, 0x01000193) >>> 0;
  return h;
}

/** Compute a deterministic Daily Seed from a UTC calendar date (defaults to today). */
export function getDailySeed(date: Date = new Date()): number {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + 1;
  const d = date.getUTCDate();
  const key = y * 10000 + m * 100 + d;
  let h = 0x811c9dc5;
  h = hashMix32(h, key);
  h = hashMix32(h, 0x9e3779b9);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/** Format a 32-bit state hash as an 8-character uppercase hex string. */
export function formatStateHash(hash: number): string {
  return (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

/**
 * Compute a deterministic 32-bit checksum over authoritative simulation state
 * for Daily Seed replay verification across different display refresh rates.
 */
export function hashState(state: SimState): number {
  let h = 0x811c9dc5;
  h = hashMix32(h, state.seed);
  h = hashMix32(h, state.prngState);
  h = hashMix32(h, state.tick);
  h = hashMix32(h, state.wave);
  h = hashMix32(h, state.score);
  h = hashMix32(h, state.seals);
  h = hashMix32(h, state.triadProgress);
  h = hashMix32(h, state.currentTriadChain);
  h = hashMix32(h, state.bestTriadChain);
  h = hashMix32(h, state.overdriveActive ? 1 : 0);
  h = hashMix32(h, floatToBits(state.overdriveCharge));
  h = hashMix32(h, floatToBits(state.vacuumCooldown));
  h = hashMix32(h, floatToBits(state.hitStopTimer));
  h = hashMix32(h, floatToBits(state.stylusX));
  h = hashMix32(h, floatToBits(state.stylusZ));

  // Sample vortex
  h = hashMix32(h, state.vortex.active ? 1 : 0);
  if (state.vortex.active) {
    h = hashMix32(h, floatToBits(state.vortex.x));
    h = hashMix32(h, floatToBits(state.vortex.z));
    h = hashMix32(h, floatToBits(state.vortex.circulation));
  }

  // Enemies
  h = hashMix32(h, state.enemies.length);
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (!e) continue;
    h = hashMix32(h, e.id);
    h = hashMix32(h, e.alive ? 1 : 0);
    h = hashMix32(h, floatToBits(e.x));
    h = hashMix32(h, floatToBits(e.y));
    h = hashMix32(h, floatToBits(e.z));
    h = hashMix32(h, floatToBits(e.hp));
  }

  // Bells
  for (let i = 0; i < state.bells.length; i++) {
    const b = state.bells[i];
    if (!b) continue;
    h = hashMix32(h, floatToBits(b.angle));
    h = hashMix32(h, floatToBits(b.angVel));
  }

  // Sparse sample of packed RGBA16F wave texture for fast full-field sensitivity
  const tex = state.waveField.packedRGBA16F;
  h = hashMix32(h, floatToBits(state.waveField.maxAbsHeight));
  const stride = 257 * 4;
  for (let i = 0; i < tex.length; i += stride) {
    h = hashMix32(h, tex[i] ?? 0);
  }

  return h >>> 0;
}
