import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ActionShots } from '../rendering/actionShots';
import { createInitialSimState, getWaveField, startMode, stepSim } from '../sim/stepSim';
import { createEmptyInputFrame, type InputFrame, type SimState } from '../sim/types';

const DT = 1 / 60;

function playCam(aspect = 16 / 9): THREE.PerspectiveCamera {
  const c = new THREE.PerspectiveCamera(35.11, aspect, 0.1, 120);
  c.position.set(0, 15.25, 14.5);
  c.lookAt(0, 0.4, -0.35);
  return c;
}

/** One rendered frame of the real loop: slowed sim ticks, then the camera. */
function makeLoop(state: SimState, shots: ActionShots, input: (frame: number) => Partial<InputFrame>) {
  let acc = 0;
  let frame = 0;
  return (aspect?: number): THREE.PerspectiveCamera => {
    shots.update(state, DT);
    acc += DT * shots.timeScale();
    while (acc >= DT - 1e-9) {
      stepSim(state, Object.assign(createEmptyInputFrame('desktop'), input(frame)), DT);
      shots.onTick(state);
      acc -= DT;
    }
    frame++;
    const cam = playCam(aspect);
    shots.apply(cam);
    return cam;
  };
}

function game(seed = 7): SimState {
  const s = createInitialSimState('endless', seed);
  startMode(s, 'endless', seed);
  return s;
}

describe('ActionShots', () => {
  it('stays above the water, over the pool and jump-free through long play', () => {
    for (const aspect of [16 / 9, 390 / 844]) {
      const state = game();
      const shots = new ActionShots();
      const seen = new Set<string>();
      const corners = ['NW', 'NE', 'SE', 'SW'] as const;
      const loop = makeLoop(state, shots, (f) => {
        const e = state.enemies.find((x) => x.alive && !x.airborne);
        return {
          stylusX: e?.x ?? 0,
          stylusZ: e?.z ?? 0,
          hammersTriggered: f % 50 === 0 ? [corners[(f / 50) % 4]!] : [],
          plungeRelease: e !== undefined && f % 75 === 0,
          plungeChargeNorm: 1,
          vacuumTrigger: f % 900 === 0,
        };
      });
      let last = loop(aspect).position.clone();
      let shotFrames = 0;
      const frames = 60 * 45;
      for (let i = 0; i < frames; i++) {
        const cam = loop(aspect);
        if (shots.getKind()) seen.add(shots.getKind()!);
        const p = cam.position;
        // 22 m in 0.42 s peaks near 1.4 m per frame, 2.3 m on a fast hand-back
        expect(p.distanceTo(last)).toBeLessThan(2.4);
        last = p.clone();
        if (shots.getWeight() > 0.99) {
          shotFrames++;
          expect(Math.hypot(p.x, p.z)).toBeLessThan(4.9);
          expect(p.y - getWaveField(state).sampleHeight(p.x, p.z)).toBeGreaterThan(0.05);
          expect(p.y).toBeLessThan(2.5);
        }
      }
      expect(seen.has('launch')).toBe(true);
      expect(seen.has('arrival')).toBe(true);
      expect(shotFrames / frames).toBeLessThan(0.25); // mostly the play view
    }
  }, 60_000);

  it('hands control back within a quarter second of a press, at full speed', () => {
    const state = game();
    const shots = new ActionShots();
    const loop = makeLoop(state, shots, () => ({}));
    for (let i = 0; i < 600 && shots.getWeight() < 1; i++) loop();
    expect(shots.getKind()).toBe('arrival');
    expect(shots.timeScale()).toBeLessThan(0.6);
    shots.cancel();
    for (let i = 0; i < 16; i++) loop();
    expect(shots.getKind()).toBeNull();
    expect(shots.timeScale()).toBe(1);
  });

  it('never starts while the player is charging, or when switched off', () => {
    const state = game();
    const charging = new ActionShots();
    const loop = makeLoop(state, charging, () => ({ plungeHolding: true, plungeChargeNorm: 0.6 }));
    for (let i = 0; i < 600; i++) {
      loop();
      expect(charging.getKind()).toBeNull();
    }
    const off = new ActionShots();
    off.setEnabled(false);
    const s2 = game();
    const loop2 = makeLoop(s2, off, () => ({}));
    for (let i = 0; i < 600; i++) loop2();
    expect(off.getKind()).toBeNull();
  });
});
