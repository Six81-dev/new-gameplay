import { describe, expect, it } from 'vitest';
import { CREST, HOT, LaunchSim, makeBells, swellAt } from '../launch/launchSim';
import { createInitialSimState, getWaveField } from '../sim/stepSim';

const DT = 1 / 60;

/** With the whole set already in the pool unless `fresh`. */
function toy(round = 2, fresh = false) {
  const state = createInitialSimState('trials', 1);
  state.phase = 'playing';
  state.bells = makeBells(state.bells[0]!);
  const sim = new LaunchSim(state, getWaveField(state));
  sim.reset(round);
  if (!fresh) sim.spawnAll();
  const go = (down: boolean, x = 0, z = 0, tap?: number): void => sim.step(DT, { down, x, z, taps: tap === undefined ? [] : [tap] });
  for (let i = 0; i < 30; i++) go(false);
  return { state, sim, go };
}

describe('Launch toy', () => {
  /** Someone playing the whole loop, with sloppy timing. `skill` 0..1. */
  function play(round: number, skill: number, seconds = 90) {
    const { state, sim, go } = toy(round, true);
    let seed = 11;
    const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let hold = 0;
    let wait = 0;
    let px = 0;
    let pz = 0;
    let t = 0;
    let best = 0;
    let swells = 0;
    let thrown = 0;
    let volleys = 0;
    let shots = 0;
    let far = 0;
    for (; t < seconds && !sim.done(); t += DT) {
      wait -= DT;
      let tap: number | undefined;
      const wet = state.enemies.filter((e) => sim.tappable(e) && e.vy < 5);
      if (hold > 0) hold -= DT;
      else if (wet.length > 0) {
        if (wait <= 0) { wait = 0.22 + (1 - skill) * 0.35; if (rnd() < 0.7 + 0.3 * skill) tap = wet.sort((a, b) => a.y - b.y)[0]!.id; }
      } else if (sim.links.length === 0 && wait < -0.3) {
        const f = state.enemies.filter((e) => !e.airborne);
        if (f.length > 0) {
          // Press where the most of them are
          const c = f.map((a) => ({ a, n: f.filter((b) => Math.hypot(a.x - b.x, a.z - b.z) < 2.4) })).sort((p, q) => q.n.length - p.n.length)[0]!.n;
          px = c.reduce((s, e) => s + e.x, 0) / c.length;
          pz = c.reduce((s, e) => s + e.z, 0) / c.length;
          if (sim.ready()) sim.release(px, pz);
          else hold = 0.85 + (rnd() - 0.5) * (1 - skill) * 0.8;
          wait = 0.5;
          swells++;
        }
      }
      go(hold > 0, px, pz, tap);
      const ev = sim.events;
      if (ev.erupted) thrown += ev.erupted.hit;
      if (ev.crack) { volleys++; shots += ev.crack; }
      best = Math.max(best, sim.chain);
      for (const e of state.enemies) far = Math.max(far, e.airborne ? 0 : Math.hypot(e.x, e.z));
    }
    return { round, skill, t: Math.round(t), melted: sim.done(), best, swells, perSwell: +(thrown / swells).toFixed(1), perVolley: +(shots / volleys).toFixed(1), far: +far.toFixed(1), heat: sim.heat.map((h) => +h.toFixed(2)) };
  }

  it('can be played round the whole loop, better the better you are', () => {
    const rows = [[0, 0.2], [0, 0.6], [0, 1], [1, 0.6], [2, 0.6], [2, 1], [3, 1]].map(([r, k]) => play(r!, k!, 240));
    console.log(rows.map((r) => JSON.stringify(r)).join('\n'));
    expect(rows[1]!.melted).toBe(true);
    expect(rows[3]!.melted).toBe(true);
    expect(rows[5]!.melted).toBe(true);
  }, 90_000);

  it('raises a real mound that gathers things and throws them together', () => {
    const lift = (hold: number) => {
      const { state, sim, go } = toy();
      const start = state.enemies.map((e) => Math.hypot(e.x, e.z + 0.2));
      let h = 0;
      for (let i = 0; i < hold * 60; i++) { go(true, 0, -0.2); h = Math.max(h, getWaveField(state).sampleHeight(0, -0.2)); }
      const near = state.enemies.map((e) => Math.hypot(e.x, e.z + 0.2));
      go(false, 0, -0.2);
      const hit = sim.events.erupted!.hit;
      let top = 0;
      for (let i = 0; i < 80; i++) { go(false); top = Math.max(top, ...state.enemies.map((e) => e.y)); }
      return { h, closer: near.filter((d, i) => d < start[i]! - 0.1 || d < 0.8).length, hit, top };
    };
    const good = lift(0.85);
    const early = lift(0.3);
    console.log('swell', JSON.stringify(good), JSON.stringify(early));
    expect(good.h).toBeGreaterThan(0.45);
    expect(good.hit).toBeGreaterThanOrEqual(3);
    expect(good.top).toBeGreaterThan(early.top + 1.5);
    expect(swellAt(0.85)).toBeGreaterThan(CREST);
    expect(swellAt(1.45)).toBeLessThan(CREST);
  });

  it('carries floating things along with passing waves', () => {
    const { state, sim, go } = toy();
    void sim;
    const e = state.enemies[0]!;
    state.enemies.splice(1);
    Object.assign(e, { x: 1.2, z: 0, vx: 0, vz: 0, airborne: false, y: 0 });
    getWaveField(state).injectRadialImpulse(-0.6, 0, 1.1, 0.9);
    let far = 0;
    for (let i = 0; i < 90; i++) { go(false); far = Math.max(far, e.x); }
    console.log('carried', far - 1.2);
    expect(far - 1.2).toBeGreaterThan(0.3);
  });

  it('needs water before lightning will hold something again', () => {
    const { state, sim, go } = toy();
    const e = state.enemies[0]!;
    Object.assign(e, { airborne: true, y: 3, vy: 2 });
    go(false, 0, 0, 1);
    let i = 0;
    while (sim.events.rings.length === 0 && i++ < 200) go(false);
    expect(e.airborne && sim.isDry(1)).toBe(true);
    expect(sim.tappable(e)).toBe(false);
    while (e.airborne && i++ < 600) go(false);
    expect(sim.isDry(1)).toBe(false);
  });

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
    const tops = [1, 2, 4, 5].map((f) => { sim.fires = f; return height(); });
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

  it('starts with one and gains another with every strike until the set is complete', () => {
    const { state, sim, go } = toy(0, true);
    expect(state.enemies.length).toBe(1);
    const counts: number[] = [];
    for (let k = 0; k < 4; k++) {
      Object.assign(state.enemies[0]!, { airborne: true, y: 3, x: 0, z: 1, vx: 0, vz: 0, vy: 1 });
      go(false, 0, 0, 1);
      for (let i = 0; i < 60 * 5; i++) go(false);
      counts.push(state.enemies.length);
    }
    expect(counts).toEqual([2, 3, 3, 3]);
    // However often it is struck, a lone shot never finishes the bell
    expect(sim.heat[0]!).toBeLessThanOrEqual(HOT);
    expect(sim.ready()).toBe(true);
  });

  it('melts only when the whole set is chained at a hot bell', () => {
    const chain = (n: number, heat: number) => {
      const { state, sim, go } = toy(2);
      sim.heat[0] = heat;
      state.enemies.forEach((e, i) => Object.assign(e, { airborne: i < n, y: i < n ? 3 + i * 0.2 : 0, vy: i < n ? 3 : 0 }));
      for (let i = 0; i < 60 * 8; i++) go(false, 0, 0, i % 8 === 0 && i / 8 < n ? i / 8 + 1 : undefined);
      return sim.melt[0]! >= 1;
    };
    expect(chain(5, 0.85)).toBe(true);
    expect(chain(4, 0.85)).toBe(false);
    expect(chain(5, 0)).toBe(false);
  }, 30_000);

  it('cools the bell with splashes near it, not far from it, and not with time', () => {
    const splash = (z: number, hold: number) => {
      const { sim, state, go } = toy(0, true);
      Object.assign(state.enemies[0]!, { x: 1.5, z: 2.5 });
      sim.heat[0] = 0.8;
      for (let i = 0; i < hold * 60; i++) go(true, 0, z);
      go(false, 0, z);
      return +(0.8 - sim.heat[0]!).toFixed(3);
    };
    const near = splash(-3.6, 0.6);
    const nearCrest = splash(-3.6, 0.85);
    const far = splash(1, 0.6);
    console.log('cooled', near, nearCrest, far);
    expect(near).toBeGreaterThan(0.08);
    expect(nearCrest).toBeLessThan(near);
    expect(far).toBe(0);
    const { sim, go } = toy(0, true);
    sim.heat[0] = 0.8;
    for (let i = 0; i < 600; i++) go(false);
    expect(sim.heat[0]!).toBe(0.8);
  });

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
      if (i % 700 === 0) { sim.fires = sim.need; sim.release(); }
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
