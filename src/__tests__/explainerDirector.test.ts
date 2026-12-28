import { describe, expect, it } from 'vitest';
import { ExplainerDirector } from '../demo/explainerDirector';
import { createInitialSimState, stepSim } from '../sim/stepSim';
import { WORLD_CONSTANTS } from '../sim/types';

function assertFiniteVec3(v: [number, number, number], label: string): void {
  expect(Number.isFinite(v[0]), `${label}[0] finite`).toBe(true);
  expect(Number.isFinite(v[1]), `${label}[1] finite`).toBe(true);
  expect(Number.isFinite(v[2]), `${label}[2] finite`).toBe(true);
}

describe('ExplainerDirector', () => {
  it('runs all 7 chapters through real stepSim with zero NaNs and FOV inside Gate G2 (27°-53°)', () => {
    const state = createInitialSimState('trials', 424242);
    const director = new ExplainerDirector();
    director.start(state, 0);

    expect(director.isActive()).toBe(true);
    expect(director.getChapterCount()).toBe(7);

    const chapterStats = Array.from({ length: 7 }, () => ({
      sawSlowMo: false,
      sawHammers: false,
      sawSpike: false,
      sawBellHit: false,
      sawTriadComplete: false,
      sawVortex: false,
      sawVacuum: false,
      sawOverdrive: false,
      sawCathedralRing: false,
      minFov: Infinity,
      maxFov: -Infinity,
      maxCallouts: 0,
    }));

    const dt = 0.05; // 20 Hz test step driving 3x fixed substeps
    for (let ch = 0; ch < 7; ch++) {
      director.goToChapter(state, ch);
      const stats = chapterStats[ch]!;

      for (let i = 0; i < 140; i++) {
        const res = director.update(state, dt, 'desktop');
        if (res.view.chapterIndex !== ch) break; // auto-advanced cleanly

        assertFiniteVec3(res.camera.pos, `ch${ch}.cam.pos`);
        assertFiniteVec3(res.camera.target, `ch${ch}.cam.target`);
        expect(res.camera.fov).toBeGreaterThanOrEqual(27);
        expect(res.camera.fov).toBeLessThanOrEqual(53);
        stats.minFov = Math.min(stats.minFov, res.camera.fov);
        stats.maxFov = Math.max(stats.maxFov, res.camera.fov);
        stats.maxCallouts = Math.max(stats.maxCallouts, res.view.callouts.length);

        for (const c of res.view.callouts) {
          assertFiniteVec3(c.worldPos, `ch${ch}.callout.${c.id}`);
        }

        if (res.view.slowMoActive) stats.sawSlowMo = true;
        if (res.input.hammersTriggered.length > 0) stats.sawHammers = true;
        if (res.input.vortexActive) stats.sawVortex = true;
        if (res.input.vacuumTrigger) stats.sawVacuum = true;
        if (res.input.cathedralRingTrigger) stats.sawCathedralRing = true;

        stepSim(state, res.input, Math.max(WORLD_CONSTANTS.FIXED_DT, Math.min(0.05, res.simDt)));

        if (state.activeSpikes.length > 0 || state.events.spikes.length > 0) {
          stats.sawSpike = true;
        }
        if (state.events.bellHits.length > 0) stats.sawBellHit = true;
        if (state.events.triadCompleted || state.triadShockwaveTimer > 0) {
          stats.sawTriadComplete = true;
        }
        if (state.overdriveActive) stats.sawOverdrive = true;
      }

      expect(Number.isFinite(state.stylusX)).toBe(true);
      expect(Number.isFinite(state.stylusZ)).toBe(true);
      expect(stats.maxCallouts).toBeGreaterThanOrEqual(1);
    }

    // Chapter-specific real-physics assertions
    expect(chapterStats[1]!.sawHammers).toBe(true); // Bronze Rim Hammers
    expect(chapterStats[2]!.sawSpike).toBe(true); // Rogue Spike eruption
    expect(chapterStats[2]!.sawSlowMo).toBe(true); // 0.30x slow-mo emphasis
    expect(chapterStats[3]!.sawBellHit).toBe(true); // Cathedral Bells struck
    expect(chapterStats[3]!.sawTriadComplete).toBe(true); // I -> IV -> V Triad detonation
    expect(chapterStats[4]!.sawVortex).toBe(true); // Rankine Vortex swirling
    expect(chapterStats[5]!.sawVacuum).toBe(true); // Localized Vacuum Crater
    expect(chapterStats[5]!.sawSlowMo).toBe(true); // 0.45x slow-mo implosion
    expect(chapterStats[6]!.sawOverdrive).toBe(true); // Oil-Film Overdrive active
    expect(chapterStats[6]!.sawCathedralRing).toBe(true); // All-4 Cathedral Ring finale
  });

  it('supports wrap-around navigation, pause freeze, touch hints, and clean stop()', () => {
    const state = createInitialSimState('trials', 7);
    const director = new ExplainerDirector();
    director.start(state, 0);

    director.prevChapter(state);
    expect(director.getChapterIndex()).toBe(6);

    director.nextChapter(state);
    expect(director.getChapterIndex()).toBe(0);

    const desktopView = director.update(state, 0.016, 'desktop').view;
    const touchView = director.update(state, 0.016, 'touch').view;
    expect(desktopView.controlHintDesktop).not.toBe(touchView.controlHintTouch);

    director.togglePause();
    expect(director.isPaused()).toBe(true);
    const p1 = director.update(state, 0.05, 'desktop');
    expect(p1.simDt).toBe(0);
    expect(p1.view.paused).toBe(true);

    director.stop(state);
    expect(director.isActive()).toBe(false);
    expect(director.isPaused()).toBe(false);
    expect(state.phase).toBe('title');
  });
});
