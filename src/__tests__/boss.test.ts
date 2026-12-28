import { describe, expect, it } from 'vitest';
import { createInitialSimState, startMode, startWaveDirect, stepSim } from '../sim/stepSim';
import { createEmptyInputFrame, type InputFrame, type SimState } from '../sim/types';

const DT = 1 / 60;
const boss = (s: SimState) => s.enemies.find((e) => e.type === 'boss');

function fight(seconds: number, act: (f: number, s: SimState) => Partial<InputFrame>, wipe = false) {
  const s = createInitialSimState('trials', 7);
  startMode(s, 'trials');
  startWaveDirect(s, 8);
  let escorts = 0;
  for (let f = 0; f < seconds * 60 && s.phase === 'playing'; f++) {
    s.seals = 3; // this checks the boss, not survival
    if (wipe) {
      escorts += s.enemies.filter((e) => e.type !== 'boss').length;
      s.enemies = s.enemies.filter((e) => e.type === 'boss');
    }
    stepSim(s, Object.assign(createEmptyInputFrame('desktop'), act(f, s)), DT);
  }
  return { s, escorts };
}

describe('Tidal Boss', () => {
  it('can be beaten with hammers and plunges alone', () => {
    let beaten = 0;
    const { s } = fight(150, (f, st) => {
      const b = boss(st);
      beaten = f / 60;
      return {
        stylusX: b?.x ?? 0,
        stylusZ: (b?.z ?? 0) + 0.9,
        hammersTriggered: f % 90 === 0 ? ['NW', 'NE'] : [],
        plungeHolding: f % 90 < 70,
        plungeChargeNorm: Math.min(1, (f % 90) / 50),
        plungeRelease: f % 90 === 70,
      };
    });
    expect(s.phase).toBe('victory');
    expect(beaten).toBeGreaterThan(14); // a fight, not a formality
  }, 60_000);

  it('does not fall over by itself, or to one mashed button', () => {
    const idle = boss(fight(60, () => ({})).s);
    expect(idle?.hp).toBeGreaterThanOrEqual(5);
    const mash = fight(20, (f) => ({ cathedralRingTrigger: f % 40 === 0 })).s;
    expect(boss(mash)?.alive).toBe(true);
  }, 60_000);

  it('never leaves the player with nothing to throw', () => {
    const { s, escorts } = fight(90, () => ({}), true);
    expect(boss(s)?.alive).toBe(true);
    expect(escorts).toBeGreaterThan(20);
  }, 60_000);
});
