import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CameraRig, type CameraFraming } from '../rendering/cameraRig';
import { createInitialSimState, startMode } from '../sim/stepSim';
import { HAMMER_POSITIONS, type SimState } from '../sim/types';

const LAYOUTS: Record<string, { aspect: number; f: CameraFraming }> = {
  desktop: { aspect: 16 / 9, f: { pitchDeg: 34, dist: 14.2, fov: 43, targetY: 0.6, targetZ: 0, room: 1, yawMax: 17 } },
  landscape: { aspect: 844 / 390, f: { pitchDeg: 34, dist: 14.6, fov: 43, targetY: 0.6, targetZ: 0, room: 1, yawMax: 17 } },
  portrait: { aspect: 390 / 844, f: { pitchDeg: 36, dist: 24.8, fov: 62, targetY: 0.6, targetZ: 0.6, room: 0.3, yawMax: 12 } },
};

function play(): SimState {
  const s = createInitialSimState('trials', 7);
  startMode(s, 'trials');
  s.enemies.length = 0;
  return s;
}
function enemyAt(s: SimState, x: number, z: number): void {
  s.enemies.push({ alive: true, x, z } as SimState['enemies'][number]);
}
function pose(rig: CameraRig, name: string): THREE.PerspectiveCamera {
  const { aspect, f } = LAYOUTS[name]!;
  const cam = new THREE.PerspectiveCamera(35, aspect, 0.1, 120);
  rig.apply(cam, new THREE.Vector3(), f);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  return cam;
}
function run(rig: CameraRig, s: SimState, seconds: number, each?: () => void): void {
  for (let i = 0; i < seconds * 60; i++) {
    rig.update(s, 1 / 60);
    each?.();
  }
}

describe('CameraRig', () => {
  it('keeps every hammer, bell and the brazier on screen at the extremes of the lean', () => {
    for (const name of Object.keys(LAYOUTS)) for (let wave = 1; wave <= 8; wave++) {
      for (const [x, z] of [[5, -4], [-5, -4], [5, 4], [-5, 4], [0, 5]] as const) {
        const s = play();
        s.wave = wave;
        enemyAt(s, x, z);
        s.stylusX = x;
        s.stylusZ = z;
        const rig = new CameraRig();
        run(rig, s, 8);
        const cam = pose(rig, name);
        const pts: Array<[string, THREE.Vector3]> = [
          ...Object.entries(HAMMER_POSITIONS).map(([k, p]): [string, THREE.Vector3] => [k, new THREE.Vector3(p.x, 0.5, p.z)]),
          ...s.bells.map((b): [string, THREE.Vector3] => [`bell${b.id}`, new THREE.Vector3(b.x, b.y - b.ropeLength, b.z)]),
          ['brazier', new THREE.Vector3(0, 0.8, 5.4)],
        ];
        for (const [label, p] of pts) {
          p.project(cam);
          expect(Math.max(Math.abs(p.x), Math.abs(p.y)), `${name} wave ${wave} ${label} @${x},${z}`).toBeLessThan(1);
        }
      }
    }
  });

  it('holds the aimed point still on screen through a full charge', () => {
    const s = play();
    enemyAt(s, -3, 1);
    const rig = new CameraRig();
    run(rig, s, 5);
    s.stylusX = 2.4;
    s.stylusZ = -1.8;
    s.stylusLift = 0.5;
    const aim = (): THREE.Vector3 => new THREE.Vector3(2.4, 0, -1.8).project(pose(rig, 'desktop'));
    run(rig, s, 0.02);
    const before = aim();
    const startZ = pose(rig, 'desktop').position.z;
    enemyAt(s, 4, 4); // the action moving must not drag the view mid-aim
    s.plungeChargeNorm = 1;
    run(rig, s, 1, () => {
      const p = aim();
      expect(Math.hypot((p.x - before.x) * 640, (p.y - before.y) * 360)).toBeLessThan(1.5); // px at 720p
    });
    expect(pose(rig, 'desktop').position.z).toBeLessThan(startZ - 0.5);
  });

  it('never jumps, even when an opening sweep is interrupted or a triad lands', () => {
    const s = play();
    const rig = new CameraRig();
    rig.update(s, 1 / 60);
    let last = pose(rig, 'desktop').position.clone();
    let maxStep = 0;
    const track = (): void => {
      const p = pose(rig, 'desktop').position;
      maxStep = Math.max(maxStep, p.distanceTo(last));
      last = p.clone();
    };
    run(rig, s, 0.8, track);
    s.stylusLift = 1;
    run(rig, s, 1, track);
    s.stylusLift = 0;
    s.events.triadCompleted = true;
    rig.onEvents(s.events);
    run(rig, s, 3, track);
    s.wave++;
    run(rig, s, 4, track);
    expect(maxStep).toBeLessThan(0.45); // metres per frame, from ~14 m away
  });

  it('is completely still when motion is off', () => {
    const s = play();
    const rig = new CameraRig();
    rig.setMotion('off');
    rig.update(s, 1 / 60);
    const a = pose(rig, 'desktop').position.clone();
    enemyAt(s, 5, 4);
    s.events.triadCompleted = true;
    rig.onEvents(s.events);
    run(rig, s, 2);
    expect(pose(rig, 'desktop').position.distanceTo(a)).toBeLessThan(1e-9);
  });
});
