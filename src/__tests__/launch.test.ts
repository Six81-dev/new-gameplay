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
  const go = (down: boolean, x = 0, z = 0, tap?: number): void => sim.step(DT, { down, x, z, taps: tap === undefined ? [] : [tap] });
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

  /** Someone tapping the most urgent thing they can see, `gap` seconds between taps, missing some. */
  function juggle(round: number, gap: number, miss: number, seconds = 60) {
    const { state, sim, go } = toy(round);
    let seed = 7;
    const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const e0 = state.enemies[0]!;
    Object.assign(e0, { airborne: true, y: 3, vy: 2 });
    let wait = 0;
    let best = 0;
    let most = 0;
    let runs = 0;
    let end = 0;
    const seen = new Set<number>();
    for (let t = 0; t < seconds; t += DT) {
      wait -= DT;
      let tap: number | undefined;
      const c = state.enemies.filter((e) => sim.tappable(e) && e.vy < 1).sort((a, b) => a.y - b.y)[0];
      if (wait <= 0 && c) {
        wait = gap * (0.8 + rnd() * 0.5);
        if (rnd() > miss) tap = c.id;
      }
      const before = sim.chain;
      go(false, 0, 0, tap);
      for (const r of sim.events.rings) seen.add(r.bell);
      if (before > 0 && sim.chain === 0) { runs++; end ||= t; if (sim.inAir() === 0) break; }
      best = Math.max(best, sim.chain);
      most = Math.max(most, sim.inAir());
    }
    return { best, most, runs, end, fires: sim.fires, seen: seen.size };
  }

  it('turns a run of taps into a growing juggle', () => {
    const table = [[0, 0.35, 0.1], [0, 0.5, 0.2], [0, 0.8, 0.3], [1, 0.35, 0.1], [1, 0.6, 0.25]].map(([r, g, x]) => ({ r, g, x, ...juggle(r!, g!, x!) }));
    console.log(table.map((t) => JSON.stringify(t)).join('\n'));
    expect(table[0]!.best).toBeGreaterThan(8);
    expect(table[0]!.most).toBeGreaterThanOrEqual(3);
    expect(table[0]!.fires).toBe(FIRES);
    expect(table[3]!.seen).toBeGreaterThan(1);
  }, 60_000);

  it('shakes harder with every ring, then one wave throws everything up', () => {
    const { state, sim, go } = toy();
    const field = getWaveField(state);
    const height = (): number => {
      let top = 0;
      for (let t = 0; t < 90; t++) {
        go(false);
        if (t > 45) for (let x = -3; x <= 3; x += 0.25) for (let z = -3; z <= 3; z += 0.25) top = Math.max(top, Math.abs(field.sampleHeight(x, z)));
      }
      return top;
    };
    const tops = [0, 2, 4, 6].map((f) => { sim.fires = f; return height(); });
    console.log('ripple', tops.map((t) => t.toFixed(3)).join(' '));
    expect(tops[1]!).toBeGreaterThan(tops[0]!);
    expect(tops[2]!).toBeGreaterThan(tops[1]!);
    expect(tops[3]!).toBeGreaterThan(tops[2]!);
    expect(tops[3]!).toBeLessThan(0.6);
    expect(state.enemies.every((e) => !e.airborne)).toBe(true);
    expect(sim.release()).toBe(true);
    expect(sim.release()).toBe(false);
    const up = new Set<number>();
    let together = 0;
    for (let i = 0; i < 100; i++) {
      go(false);
      for (const e of state.enemies) if (e.airborne) up.add(e.id);
      together = Math.max(together, sim.inAir());
    }
    expect(up.size).toBe(state.enemies.length);
    expect(together).toBe(state.enemies.length);
  });

  it('links up to five and fires them at the bell one after another', () => {
    const { state, sim, go } = toy();
    for (const e of state.enemies) Object.assign(e, { airborne: true, y: 3 + e.id * 0.2, vy: 3 });
    const counts: number[] = [];
    const shots: number[] = [];
    let crack = 0;
    let rings = 0;
    const at: number[] = [];
    for (let i = 0; i < 260; i++) {
      go(false, 0, 0, i % 8 === 0 && i < 40 ? i / 8 + 1 : undefined);
      counts.push(...sim.events.frozen.map((f) => f.count));
      if (sim.events.batted.length) at.push(i);
      shots.push(...sim.events.batted.map((b) => b.id));
      crack = Math.max(crack, sim.events.crack);
      rings += sim.events.rings.length;
    }
    expect(counts).toEqual([1, 2, 3, 4, 5]);
    expect(crack).toBe(5);
    expect(shots).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(at).size).toBe(5);
    expect(rings).toBeGreaterThanOrEqual(5);
  });

  it('freezes a tapped floater, then lets it go on its own', () => {
    const { state, sim, go } = toy();
    const e = state.enemies[0]!;
    Object.assign(e, { airborne: true, y: 3, vy: -2 });
    go(false, 0, 0, 1);
    const y = e.y;
    for (let i = 0; i < 6; i++) go(false);
    expect(e.y).toBe(y);
    let rang = false;
    for (let i = 0; i < 120; i++) { go(false); rang ||= sim.events.rings.length > 0; }
    expect(rang).toBe(true);
  });

  it('heats the bell with every strike until it melts and boils the pool down', () => {
    const { state, sim, go } = toy();
    let strikes = 0;
    let last = 0;
    let melted = 0;
    const e = state.enemies[0]!;
    Object.assign(e, { airborne: true, y: 3, vy: 2 });
    for (let i = 0; i < 60 * 90 && !sim.done(); i++) {
      const c = state.enemies.find((o) => sim.tappable(o) && o.vy < 0);
      go(false, 0, 0, c?.id);
      strikes += sim.events.rings.length;
      melted += sim.events.melted.length;
      expect(sim.heat[0]!).toBeGreaterThanOrEqual(last);
      last = sim.heat[0]!;
    }
    console.log('strikes to melt', strikes);
    expect(melted).toBe(1);
    expect(strikes).toBeGreaterThan(9);
    expect(strikes).toBeLessThan(20);
    expect(sim.bells().length).toBe(0);
    for (let i = 0; i < 240; i++) go(false, 0, 0, 1);
    expect(sim.level).toBeLessThan(-0.3);
    sim.reset(1);
    expect(sim.level).toBe(0);
    expect(sim.bells().length).toBe(3);
  }, 30_000);

  it('ends the run once everything is back in the water', () => {
    const { state, sim, go } = toy();
    Object.assign(state.enemies[0]!, { airborne: true, y: 3, vy: 2 });
    go(false, 0, 0, 1);
    for (let i = 0; i < 90; i++) go(false);
    expect(sim.chain).toBe(1);
    for (let i = 0; i < 60 * 8; i++) go(false);
    expect(sim.chain).toBe(0);
  });

  it('settles back within reach with nothing lost', () => {
    const { state, sim, go } = toy(2);
    let seed = 5;
    const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let x = 0;
    let z = 0;
    for (let i = 0; i < 60 * 30; i++) {
      if (i % 50 === 0) { x = rnd() * 6 - 3; z = rnd() * 6 - 3; }
      if (i % 700 === 0) { sim.fires = FIRES; sim.release(); }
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
