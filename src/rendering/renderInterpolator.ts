/**
 * src/rendering/renderInterpolator.ts
 * Smooths the fixed 60 Hz simulation onto any display rate. Poses are blended for the
 * duration of one render call and then restored, so the simulation stays bit-exact.
 */

import type { SimState } from '../sim/types';

const TELEPORT_M = 1.2; // spawns and resets snap instead of sliding

interface EnemyPose { x: number; y: number; z: number; rotY: number; tiltX: number; tiltZ: number }
const POSE_KEYS = ['x', 'y', 'z', 'rotY', 'tiltX', 'tiltZ'] as const;
const ANGLE_KEYS: ReadonlySet<string> = new Set(['rotY', 'tiltX', 'tiltZ']);

function lerpAngle(a: number, b: number, t: number): number {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return b - d * (1 - t);
}

export class RenderInterpolator {
  readonly prevWave: Uint16Array;
  private readonly prevEnemies = new Map<number, EnemyPose>();
  private readonly prevBells: number[] = [];
  private prevStylus = { x: 0, z: 0, lift: 0 };
  private readonly undo: Array<() => void> = [];
  private valid = false;

  constructor(waveTexels: number) {
    this.prevWave = new Uint16Array(waveTexels * 4);
  }

  /** Call right before every stepSim(). */
  capture(state: SimState): void {
    this.prevWave.set(state.waveField.packedRGBA16F);
    this.prevEnemies.clear();
    for (const e of state.enemies) {
      this.prevEnemies.set(e.id, { x: e.x, y: e.y, z: e.z, rotY: e.rotY, tiltX: e.tiltX, tiltZ: e.tiltZ });
    }
    state.bells.forEach((b, i) => { this.prevBells[i] = b.angle; });
    this.prevStylus = { x: state.stylusX, z: state.stylusZ, lift: state.stylusLift };
    this.valid = true;
  }

  /** Drop history after a mode change, chapter jump or restart. */
  reset(): void {
    this.valid = false;
  }

  /** Blend towards the current tick, run `draw(waveMix)`, then restore the exact sim values. */
  render(state: SimState, alpha: number, draw: (waveMix: number) => void): void {
    if (!this.valid) {
      draw(1);
      return;
    }
    const t = Math.max(0, Math.min(1, alpha));
    for (const e of state.enemies) {
      const p = this.prevEnemies.get(e.id);
      if (!p || Math.hypot(e.x - p.x, e.y - p.y, e.z - p.z) > TELEPORT_M) continue;
      const now: EnemyPose = { x: e.x, y: e.y, z: e.z, rotY: e.rotY, tiltX: e.tiltX, tiltZ: e.tiltZ };
      this.undo.push(() => Object.assign(e, now));
      for (const k of POSE_KEYS) {
        e[k] = ANGLE_KEYS.has(k) ? lerpAngle(p[k], now[k], t) : p[k] + (now[k] - p[k]) * t;
      }
    }
    state.bells.forEach((b, i) => {
      const now = b.angle;
      this.undo.push(() => { b.angle = now; });
      b.angle = (this.prevBells[i] ?? now) + (now - (this.prevBells[i] ?? now)) * t;
    });
    const { stylusX, stylusZ, stylusLift } = state;
    this.undo.push(() => Object.assign(state, { stylusX, stylusZ, stylusLift }));
    const s = this.prevStylus;
    if (Math.hypot(stylusX - s.x, stylusZ - s.z) <= TELEPORT_M) {
      state.stylusX = s.x + (stylusX - s.x) * t;
      state.stylusZ = s.z + (stylusZ - s.z) * t;
      state.stylusLift = s.lift + (stylusLift - s.lift) * t;
    }
    try {
      draw(t);
    } finally {
      for (const f of this.undo) f();
      this.undo.length = 0;
    }
  }
}
