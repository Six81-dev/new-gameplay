import { describe, expect, it } from 'vitest';
import { QualityGovernor } from '../rendering/qualityGovernor';
import { RenderInterpolator } from '../rendering/renderInterpolator';
import { INPUT_BUFFER_S, createInitialSimState, getWaveField, queueBellStrike, startMode, stepSim } from '../sim/stepSim';
import { WORLD_CONSTANTS, createEmptyInputFrame, type InputFrame, type SimState } from '../sim/types';

const DT = WORLD_CONSTANTS.FIXED_DT;
const N = WORLD_CONSTANTS.GRID_SIZE;

function press(patch: Partial<InputFrame>): InputFrame {
  return Object.assign(createEmptyInputFrame('desktop'), patch);
}

function meanLevel(state: SimState): number {
  const field = getWaveField(state);
  let sum = 0;
  let n = 0;
  for (let i = 0; i < 60; i++) {
    for (let j = 0; j < 60; j++) {
      const x = (i / 59 - 0.5) * 11.5;
      const z = (j / 59 - 0.5) * 11.5;
      if (Math.hypot(x, z) > 5.6) continue;
      sum += field.sampleHeight(x, z);
      n++;
    }
  }
  return sum / n;
}

function run(state: SimState, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) stepSim(state, press({}), DT);
}

describe('Basin volume', () => {
  it('neither drains after vacuums nor overfills from hammers', () => {
    const state = createInitialSimState('trials', 7);
    startMode(state, 'trials');
    for (let k = 0; k < 4; k++) {
      stepSim(state, press({ vacuumTrigger: true, vacuumTarget: { x: 0, z: 0 } }), DT);
      run(state, 3.4);
      expect(Math.abs(meanLevel(state))).toBeLessThan(0.08);
    }
    for (let k = 0; k < 20; k++) {
      stepSim(state, press({ hammersTriggered: ['NW', 'SE'] }), DT);
      run(state, 0.7);
    }
    expect(Math.abs(meanLevel(state))).toBeLessThan(0.08);
  });
});

describe('Input buffering', () => {
  const pressAtRemaining = (remaining: number): number => {
    const state = createInitialSimState('trials', 7);
    startMode(state, 'trials');
    stepSim(state, press({ hammersTriggered: ['NW'] }), DT);
    while (state.hammers.NW.cooldown > remaining) stepSim(state, press({}), DT);
    let fired = 0;
    stepSim(state, press({ hammersTriggered: ['NW'] }), DT);
    fired += state.events.hammersFired.length;
    for (let i = 0; i < 40; i++) {
      stepSim(state, press({}), DT);
      fired += state.events.hammersFired.length;
    }
    return fired;
  };
  it('fires a slightly early press exactly once when the hammer re-cocks', () => {
    expect(pressAtRemaining(INPUT_BUFFER_S - 0.04)).toBe(1);
  });
  it('still ignores presses that are far too early', () => {
    expect(pressAtRemaining(INPUT_BUFFER_S + 0.15)).toBe(0);
  });
});

describe('Scripted bell strikes', () => {
  it('leave their events readable after the tick (sound + sparks)', () => {
    const state = createInitialSimState('trials', 7);
    startMode(state, 'trials');
    queueBellStrike(state, state.bells[3]!.id, 1.15, false);
    stepSim(state, press({}), DT);
    expect(state.events.bellHits.length).toBe(1);
  });
});

describe('RenderInterpolator', () => {
  it('blends for the draw only and restores exact sim values', () => {
    const state = createInitialSimState('trials', 7);
    startMode(state, 'trials');
    const interp = new RenderInterpolator(N * N);
    interp.capture(state);
    const from = state.stylusX;
    for (let i = 0; i < 1; i++) stepSim(state, press({ stylusX: 1, stylusActive: true }), DT);
    const to = state.stylusX;
    expect(to).not.toBe(from);
    let seen = NaN;
    interp.render(state, 0.5, () => { seen = state.stylusX; });
    expect(seen).toBeCloseTo((from + to) / 2, 6);
    expect(state.stylusX).toBe(to);
  });
});

describe('QualityGovernor', () => {
  const feed = (g: QualityGovernor, frameMs: (step: number) => number, frames: number): void => {
    for (let i = 0; i < frames; i++) g.sample(frameMs(g.step));
  };
  it('steps down until a slow GPU holds 60 fps', () => {
    const g = new QualityGovernor(5);
    feed(g, (s) => (s >= 3 ? 16.7 : 33), 600);
    expect(g.step).toBe(3);
  });
  it('gives quality back when the display itself is capped at 30 fps', () => {
    const g = new QualityGovernor(5, 1);
    feed(g, () => 33.3, 3000);
    expect(g.step).toBe(1);
  });
  it('recovers after a temporary slowdown', () => {
    const g = new QualityGovernor(5);
    feed(g, () => 28, 200);
    expect(g.step).toBeGreaterThan(0);
    feed(g, () => 16.7, 8000);
    expect(g.step).toBe(0);
  });
});
