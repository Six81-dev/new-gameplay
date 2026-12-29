import { describe, expect, it } from 'vitest';
import { FIRES, LaunchSim, makeBells, predict, shotFor } from '../launch/launchSim';
import { createInitialSimState, getWaveField } from '../sim/stepSim';

const DT = 1 / 60;

function toy(round = 0) {
  const state = createInitialSimState('trials', 1);
  state.phase = 'playing';
  state.bells = makeBells(state.bells[0]!);
  const sim = new LaunchSim(state, getWaveField(state));
  if (round) sim.reset(round);
  const go = (down: boolean, x = 0, z = 0, catchId?: number): void => sim.step(DT, { down, x, z, catchId });
  for (let i = 0; i < 30; i++) go(false);
  return { state, sim, go };
}

/** Press `off` metres from floater n, `deg` away from the exact line behind it, then release. */
function shoot(n: number, off: number, deg: number, hold: number) {
  const { state, sim, go } = toy();
  const e = state.enemies[n]!;
  const a = Math.atan2(-6.1 - e.z, -e.x) + Math.PI + (deg * Math.PI) / 180;
  const px = e.x + Math.cos(a) * off;
  const pz = e.z + Math.sin(a) * off;
  let rang = false;
  let promised = false;
  let top = 0;
  for (let t = 0; t < 2.6 && !rang; t += DT) {
    const down = t < hold;
    if (down && sim.press.active) {
      const s = shotFor(sim.press, e, sim.bells());
      promised = !!s && predict(e, s, sim.bells()).bell >= 0;
    }
    go(down, px, pz);
    rang = sim.events.rings.some((r) => r.id === e.id);
    top = Math.max(top, e.y);
  }
  return { rang, promised, top };
}

describe('Launch toy', () => {
  it('makes a roughly aimed, held throw work and a sideways or short one miss', () => {
    let good = 0;
    let all = 0;
    let bad = 0;
    for (let n = 0; n < 4; n++) {
      for (const off of [0.45, 0.7, 1.0]) {
        for (const deg of [-14, 0, 14]) { all++; good += shoot(n, off, deg, 0.8).rang ? 1 : 0; }
        bad += shoot(n, off, 75, 0.8).rang ? 1 : 0;
        bad += shoot(n, off, 180, 0.8).rang ? 1 : 0;
        bad += shoot(n, off, 0, 0.1).rang ? 1 : 0;
      }
    }
    console.log('good', good, 'of', all, 'bad', bad);
    expect(good / all).toBeGreaterThan(0.6);
    expect(bad).toBe(0);
  }, 60_000);

  it('only shows a golden arc when the throw really rings', () => {
    let wrong = 0;
    let n = 0;
    for (const off of [0.3, 0.6, 0.9]) for (const deg of [0, 20, 40]) for (const hold of [0.4, 0.6, 0.8]) {
      const r = shoot(0, off, deg, hold);
      n++;
      if (r.rang !== r.promised) wrong++;
    }
    console.log('arc wrong', wrong, 'of', n);
    expect(wrong / n).toBeLessThan(0.12);
  }, 60_000);

  it('catches with one tap and throws at a bell, building a chain and lighting every fire', () => {
    const { state, sim, go } = toy();
    const e = state.enemies[0]!;
    const a = Math.atan2(-6.1 - e.z, -e.x) + Math.PI;
    const px = e.x + Math.cos(a) * 0.7;
    const pz = e.z + Math.sin(a) * 0.7;
    const chains: number[] = [];
    let held = 0;
    for (let i = 0; i < 60 * 20 && sim.fires < FIRES; i++) {
      if (i < 48) go(true, px, pz);
      else if (held > 0) { go(true); held--; }
      else if (e.airborne && e.vy < -1 && chains.length > 0) { go(true, 0, 0, e.id); held = 8; }
      else go(false);
      for (const r of sim.events.rings) chains.push(r.chain);
    }
    expect(chains.slice(0, 4)).toEqual([1, 2, 3, 4]);
    expect(sim.fires).toBe(FIRES);
  });

  it('uses different bells in later rounds', () => {
    const { state, sim, go } = toy(1);
    expect(sim.bells().length).toBe(3);
    const e = state.enemies[0]!;
    const seen = new Set<number>();
    Object.assign(e, { airborne: true, y: 3, vy: -1 });
    let held = 0;
    for (let i = 0; i < 60 * 12; i++) {
      if (held > 0) { go(true); held--; }
      else if (e.airborne && e.vy < -1) { go(true, 0, 0, e.id); held = 8; }
      else go(false);
      for (const r of sim.events.rings) seen.add(r.bell);
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it('settles back within reach with nothing lost', () => {
    const { state, sim, go } = toy(2);
    let seed = 5;
    const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let x = 0;
    let z = 0;
    for (let i = 0; i < 60 * 30; i++) {
      if (i % 50 === 0) { x = rnd() * 6 - 3; z = rnd() * 6 - 3; }
      if (i % 700 === 0) sim.finale();
      go(i % 50 < 35, x, z);
      for (const e of state.enemies) expect(Number.isFinite(e.x + e.y + e.z)).toBe(true);
    }
    for (let i = 0; i < 60 * 9; i++) go(false);
    for (const e of state.enemies) {
      expect(e.airborne).toBe(false);
      expect(Math.hypot(e.x, e.z)).toBeLessThan(3.7);
    }
  }, 30_000);
});
