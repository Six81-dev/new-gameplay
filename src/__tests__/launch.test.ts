import { describe, expect, it } from 'vitest';
import { LaunchSim, makeBell, shotFor } from '../launch/launchSim';
import { createInitialSimState, getWaveField } from '../sim/stepSim';

const DT = 1 / 60;

function toy() {
  const state = createInitialSimState('trials', 1);
  state.phase = 'playing';
  state.bells = [makeBell(state.bells[0]!)];
  const sim = new LaunchSim(state, getWaveField(state));
  for (let i = 0; i < 30; i++) sim.step(DT, false, 0, 0);
  return { state, sim };
}

/** Press `off` metres behind floater 0 on the line to the bell, hold, release; report what happened. */
function shoot(off: number, hold: number, side = 0) {
  const { state, sim } = toy();
  const e = state.enemies[0]!;
  const dx = 0 - e.x;
  const dz = -6.1 - e.z;
  const d = Math.hypot(dx, dz);
  const px = e.x - (dx / d) * off + (dz / d) * side;
  const pz = e.z - (dz / d) * off - (dx / d) * side;
  let rings = 0;
  let top = 0;
  for (let t = 0; t < 3; t += DT) {
    sim.step(DT, t < hold, px, pz);
    rings += sim.events.rings.length;
    top = Math.max(top, e.y);
  }
  return { rings, top, state };
}

describe('Launch toy', () => {
  it('rewards aim: a sensible shot rings the bell and a careless one does not', () => {
    let good = 0;
    let n = 0;
    for (let off = 0.1; off <= 1.4; off += 0.13) {
      for (const hold of [0.1, 0.25, 0.4, 0.55, 0.75]) {
        const r = shoot(off, hold);
        good += r.rings ? 1 : 0;
        n++;
      }
    }
    expect(good / n).toBeGreaterThan(0.08);
    expect(good / n).toBeLessThan(0.5);
    expect(shoot(0.7, 0.75, 0.6).rings).toBe(0);
  }, 60_000);

  it('launches high enough to be exciting', () => {
    expect(shoot(0.3, 0.75).top).toBeGreaterThan(4);
  });

  it('can be kept in the air by catching a falling floater', () => {
    const { state, sim } = toy();
    const e = state.enemies[0]!;
    let hits = 0;
    let down = false;
    for (let i = 0; i < 60 * 12; i++) {
      const falling = e.airborne && e.vy < 0 && e.y < 3.2;
      const want = !e.airborne ? sim.press.charge < 0.6 : falling && e.y > 1.4;
      down = want;
      sim.step(DT, down, e.x, e.z);
      if (sim.events.erupted?.hit) hits++;
    }
    expect(hits).toBeGreaterThan(4);
  });

  it('always settles back within reach, with no lost floaters', () => {
    const { state, sim } = toy();
    let seed = 5;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    let x = 0, z = 0;
    for (let i = 0; i < 60 * 60; i++) {
      if (i % 50 === 0) { x = rnd() * 6 - 3; z = rnd() * 6 - 3; }
      sim.step(DT, i % 50 < 35, x, z);
      for (const e of state.enemies) expect(Number.isFinite(e.x + e.y + e.z)).toBe(true);
    }
    for (let i = 0; i < 60 * 9; i++) sim.step(DT, false, 0, 0);
    for (const e of state.enemies) {
      expect(e.airborne).toBe(false);
      expect(Math.hypot(e.x, e.z)).toBeLessThan(3.6);
    }
  }, 30_000);

  it('previews exactly the throw it makes', () => {
    const { state, sim } = toy();
    const e = state.enemies[0]!;
    for (let i = 0; i < 40; i++) sim.step(DT, true, e.x + 0.5, e.z + 0.3);
    const s = shotFor(sim.press, e)!;
    sim.step(DT, false, e.x, e.z);
    expect(e.vx).toBeCloseTo(s.vx, 5);
    expect(e.vz).toBeCloseTo(s.vz, 5);
  });
});
