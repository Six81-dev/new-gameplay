/**
 * src/main.ts
 * Application bootstrap for ANTINODE.
 * Wires deterministic 1/60 s simulation, two-layer WebGL2 RenderEngine,
 * unified Desktop + Touch InputManager, spatial Web Audio SoundEngine,
 * minimal matte HUD, QA debug hooks, viewport/orientation resilience,
 * auto-pause on background, loading curtain dismissal post-compileAsync,
 * and WebGL context-loss fallback handling.
 */

import { InputManager } from './controls/inputManager';
import { createSoundEngine } from './audio/soundEngine';
import { ExplainerDirector } from './demo/explainerDirector';
import { createRenderEngine } from './rendering/renderEngine';
import { loadActionShots } from './rendering/actionShots';
import { RenderInterpolator } from './rendering/renderInterpolator';
import { getDailySeed, hashState, formatStateHash } from './sim/prng';
import { loadLeaderboard, saveLeaderboardEntry } from './sim/scoring';
import { createInitialSimState, startMode, startWaveDirect, stepSim } from './sim/stepSim';
import {
  WORLD_CONSTANTS,
  createEmptyInputFrame,
  type GameMode,
  type HammerCorner,
  type LeaderboardEntry,
  type MoodId,
  type OcclusionPreset,
  type SimState,
} from './sim/types';
import { createDemoOverlay } from './ui/demoOverlay';
import { createHud } from './ui/hud';
import { installDebugHooks } from './ui/debugHooks';
import type { CameraShotId, ProjectedBasinMetrics } from './contracts';

function getViewportSize(): { w: number; h: number } {
  const vv = window.visualViewport;
  return {
    w: Math.max(2, Math.floor(vv?.width ?? window.innerWidth)),
    h: Math.max(2, Math.floor(vv?.height ?? window.innerHeight)),
  };
}

function showContextLostBanner(message: string): HTMLElement {
  const existing = document.getElementById('antinode-context-banner');
  if (existing) {
    existing.textContent = message;
    existing.style.display = 'flex';
    return existing;
  }
  const el = document.createElement('div');
  el.id = 'antinode-context-banner';
  el.style.cssText =
    'position:fixed;inset:0;z-index:80;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:rgba(11,13,17,0.92);color:#e8e1d3;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,system-ui,sans-serif;text-align:center;padding:24px;';
  el.innerHTML = `<div style="font-family:Georgia,serif;letter-spacing:0.26em;font-size:1.35rem;color:#ebe2cf;">ANTINODE</div><div style="max-width:340px;font-size:0.88rem;line-height:1.5;color:rgba(232,225,211,0.78);">${message}</div>`;
  const btn = document.createElement('button');
  btn.textContent = 'Reload Observatory';
  btn.style.cssText =
    'padding:10px 22px;border:1px solid rgba(198,154,92,0.7);background:rgba(198,154,92,0.12);color:#e4be82;font-size:0.8rem;letter-spacing:0.16em;text-transform:uppercase;cursor:pointer;';
  btn.addEventListener('click', () => window.location.reload());
  el.appendChild(btn);
  document.body.appendChild(el);
  return el;
}

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const hudRoot = document.getElementById('hud-root') as HTMLElement | null;
  const loadingCurtain = document.getElementById('loading-curtain');
  const loadingStatus = document.getElementById('loading-status');

  if (!canvas || !hudRoot) {
    throw new Error('ANTINODE root elements (#game-canvas, #hud-root) missing.');
  }

  /** `?wave=8` jumps straight to a trial wave for practice; those runs are not saved to the leaderboard. */
  const practiceWave = Math.min(8, Math.floor(Number(new URLSearchParams(window.location.search).get('wave')) || 1));
  let practiceRun = false;
  let dailySeed = getDailySeed();
  const state: SimState = createInitialSimState('trials', dailySeed);
  let leaderboard: LeaderboardEntry[] = loadLeaderboard();
  let lastSavedPhaseKey = '';
  let forceTouchPreview = false;
  let phaseOverlayVisible = true;
  let contextLost = false;
  let orientationTimer: number | null = null;
  let rafId = 0;
  let disposed = false;

  // WebGL context-loss resilience
  const onContextLost = (e: Event): void => {
    e.preventDefault();
    contextLost = true;
    input.resetLatches();
    sound.suspend();
    showContextLostBanner('WebGL2 rendering context was lost. Restoring or reload to continue.');
  };
  const onContextRestored = (): void => {
    contextLost = false;
    const banner = document.getElementById('antinode-context-banner');
    if (banner) banner.style.display = 'none';
    const { w, h } = getViewportSize();
    engine.resize(w, h);
  };
  canvas.addEventListener('webglcontextlost', onContextLost, false);
  canvas.addEventListener('webglcontextrestored', onContextRestored, false);

  // Initialize subsystems
  let engine: ReturnType<typeof createRenderEngine>;
  try {
    engine = createRenderEngine(canvas);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'WebGL2 initialization failed.';
    if (loadingCurtain) loadingCurtain.classList.add('hidden');
    showContextLostBanner(`Unable to start WebGL2 renderer: ${msg}`);
    return;
  }

  const sound = createSoundEngine();
  const director = new ExplainerDirector();
  const interpolator = new RenderInterpolator(WORLD_CONSTANTS.GRID_SIZE * WORLD_CONSTANTS.GRID_SIZE);
  let accumulator = 0;
  let currentProjected: ProjectedBasinMetrics = engine.getProjectedMetrics(state);

  const syncDemoMood = (): void => {
    engine.setMood(state.mood);
    engine.clearVfx();
    interpolator.reset();
    accumulator = 0;
  };

  const exitDemoVisuals = (): void => {
    engine.clearVfx();
    interpolator.reset();
    engine.setCameraOverride(null);
    engine.resetCameraRig();
    hud.setDemoHidden(false);
    demoOverlay.update(null, engine.projectWorldToScreen, input.getDeviceKind());
    accumulator = 0;
  };

  const handleRestart = (): void => {
    if (director.isActive()) {
      director.stop(state);
      exitDemoVisuals();
    }
    dailySeed = getDailySeed();
    engine.resetCameraRig();
    startMode(state, state.mode, state.mode === 'endless' ? dailySeed : undefined);
    if (practiceRun) startWaveDirect(state, practiceWave);
    interpolator.reset();
    engine.setMood(state.mood);
    lastSavedPhaseKey = '';
    input.resetLatches();
    hud.showPhaseOverlay(false);
    phaseOverlayVisible = false;
  };

  const handleStartMode = (mode: GameMode): void => {
    sound.unlock();
    if (director.isActive()) {
      director.stop(state);
      exitDemoVisuals();
    }
    dailySeed = getDailySeed();
    engine.resetCameraRig();
    startMode(state, mode, mode === 'endless' ? dailySeed : undefined);
    practiceRun = mode === 'trials' && practiceWave > 1;
    if (practiceRun) startWaveDirect(state, practiceWave);
    interpolator.reset();
    engine.setMood(state.mood);
    lastSavedPhaseKey = '';
    input.resetLatches();
    hud.showPhaseOverlay(false);
    phaseOverlayVisible = false;
  };

  const handleStartDemo = (chapterIndex = 0): void => {
    sound.unlock();
    input.resetLatches();
    director.start(state, chapterIndex);
    syncDemoMood();
    hud.showPhaseOverlay(false);
    hud.setDemoHidden(true);
    phaseOverlayVisible = false;
  };

  const handleExitDemoToTitle = (): void => {
    director.stop(state);
    exitDemoVisuals();
    startMode(state, 'trials', dailySeed);
    interpolator.reset();
    state.phase = 'title';
    state.mood = 'morning';
    engine.setMood('morning');
    input.resetLatches();
    sound.suspend();
    phaseOverlayVisible = true;
    hud.showPhaseOverlay(true);
  };

  const handlePlayFromDemo = (): void => {
    handleStartMode('trials');
  };

  const handleTogglePause = (): void => {
    if (director.isActive()) {
      director.togglePause();
      return;
    }
    if (state.phase === 'playing' || state.phase === 'onboarding') {
      state.phase = 'paused';
      input.resetLatches();
      sound.suspend();
      phaseOverlayVisible = true;
      hud.showPhaseOverlay(true);
    } else if (state.phase === 'paused') {
      state.phase = 'playing';
      phaseOverlayVisible = false;
      hud.showPhaseOverlay(false);
    }
  };

  const handleToggleMute = (): void => {
    sound.unlock();
    sound.setMuted(!sound.isMuted());
  };

  let actionShotsOn = loadActionShots();
  const letterbox = document.createElement('div');
  letterbox.className = 'antinode-letterbox';
  letterbox.setAttribute('aria-hidden', 'true');
  document.body.appendChild(letterbox);
  // Any press hands the play view back at once
  const endActionShot = (): void => engine.actionShots.cancel();
  window.addEventListener('pointerdown', endActionShot, true);
  window.addEventListener('keydown', endActionShot, true);

  const demoOverlay = createDemoOverlay(document.body, {
    onPrev: () => {
      director.prevChapter(state);
      syncDemoMood();
    },
    onNext: () => {
      director.nextChapter(state);
      syncDemoMood();
    },
    onTogglePause: () => {
      director.togglePause();
    },
    onSelectChapter: (idx: number) => {
      director.goToChapter(state, idx);
      syncDemoMood();
    },
    onPlayNow: handlePlayFromDemo,
    onExit: handleExitDemoToTitle,
  });

  const hud = createHud(hudRoot, {
    onStartMode: handleStartMode,
    onStartDemo: () => handleStartDemo(0),
    onRestart: handleRestart,
    onTogglePause: handleTogglePause,
    onToggleMute: handleToggleMute,
    onCycleKeyCluster: () => {
      input.cycleKeyCluster();
    },
    onSelectOcclusionPreset: (preset: OcclusionPreset) => {
      input.setOcclusionPreset(preset);
    },
    onToggleVortexMode: () => {
      input.setVortexModifierMode(!input.getVortexModifierMode());
    },
    getCameraMotion: () => engine.getCameraMotion(),
    onSelectCameraMotion: (motion) => engine.setCameraMotion(motion),
    getActionShots: () => actionShotsOn,
    onSelectActionShots: (on) => {
      actionShotsOn = on;
      engine.setActionShots(on);
    },
    getGraphicsQuality: () => engine.getGraphicsQuality(),
    onSelectGraphicsQuality: (q) => engine.setGraphicsQuality(q),
    onOpenLeaderboard: () => {
      leaderboard = loadLeaderboard();
    },
  });

  const input = new InputManager(
    canvas,
    engine.getScreenToWater,
    () => hud.getTouchZones(),
    () => currentProjected,
    () => sound.unlock(),
  );

  // Sync initial viewport size and compile all WebGL2 shaders behind loading curtain
  const initSize = getViewportSize();
  engine.resize(initSize.w, initSize.h);
  if (loadingStatus) {
    loadingStatus.textContent = 'Baking Procedural Stone & Compiling Shaders';
  }
  await engine.init(state);

  currentProjected = engine.getProjectedMetrics(state);

  // Dismiss loading curtain cleanly post-compileAsync (Gate C7)
  if (loadingCurtain) {
    loadingCurtain.classList.add('hidden');
  }

  // Install QA / visual-audit debug hooks
  const removeDebugHooks = installDebugHooks({
    getState: () => state,
    getFrameStats: () => engine.getFrameStats(),
    getMemoryBaseline: () => engine.getMemoryBaseline(),
    getTouchZones: () => hud.getTouchZones(),
    setMood: (id: MoodId) => {
      state.mood = id;
      engine.setMood(id);
    },
    setCameraShot: (shotId: CameraShotId) => engine.setCameraShot(shotId),
    setAoDebug: (enabled: boolean) => engine.setAoDebug(enabled),
    setPlanarReflectionEnabled: (enabled: boolean) => engine.setPlanarReflectionEnabled(enabled),
    setGraphicsQuality: (q) => engine.setGraphicsQuality(q),
    getGraphicsQuality: () => engine.getGraphicsQuality(),
    setGrayscaleAudit: (enabled: boolean) => engine.setGrayscaleAudit(enabled),
    triggerFreezeFrame: (ms: number) => engine.triggerFreezeFrame(ms),
    startMode: handleStartMode,
    restart: handleRestart,
    togglePause: handleTogglePause,
    toggleMute: handleToggleMute,
    setForceTouchPreview: (enabled: boolean) => {
      forceTouchPreview = enabled;
    },
    showPhaseOverlay: (visible: boolean) => {
      phaseOverlayVisible = visible;
      hud.showPhaseOverlay(visible);
    },
    setPhase: (phase) => {
      state.phase = phase;
    },
    setOcclusionPreset: (preset) => input.setOcclusionPreset(preset),
    setVortexMode: (modifierMode) => input.setVortexModifierMode(modifierMode),
    startDemo: (chapterIndex?: number) => {
      handleStartDemo(chapterIndex ?? 0);
    },
    advanceDemo: (seconds: number) => {
      if (!director.isActive()) return;
      const stepDt = 0.05;
      const steps = Math.max(0, Math.min(240, Math.ceil(seconds / stepDt)));
      const deviceKind = input.getDeviceKind();
      let lastRes: ReturnType<ExplainerDirector['update']> | null = null;
      for (let i = 0; i < steps; i++) {
        const res = director.update(state, stepDt, deviceKind);
        lastRes = res;
        if (res.moodChanged !== null) {
          engine.setMood(res.moodChanged);
        }
        engine.setCameraOverride(res.camera);
        accumulator += res.simDt;
        let substeps = 0;
        let usedInput = false;
        while (accumulator >= WORLD_CONSTANTS.FIXED_DT && substeps < 4) {
          const stepInput = usedInput
            ? {
                ...res.input,
                hammersTriggered: [],
                plungeRelease: false,
                vortexRelease: false,
                vacuumTrigger: false,
                overdriveToggle: false,
                cathedralRingTrigger: false,
              }
            : res.input;
          stepSim(state, stepInput, WORLD_CONSTANTS.FIXED_DT);
          engine.processSimEvents(state);
          engine.stepVfx(WORLD_CONSTANTS.FIXED_DT, state.elapsedTime, state);
          usedInput = true;
          accumulator -= WORLD_CONSTANTS.FIXED_DT;
          substeps++;
        }
      }
      if (lastRes !== null) {
        engine.renderFrame(state, lastRes.simDt, state.elapsedTime, 0);
        demoOverlay.update(lastRes.view, engine.projectWorldToScreen, deviceKind);
      }
    },
    stopDemo: () => {
      handleExitDemoToTitle();
    },
    stepTicks: (count: number) => {
      const steps = Math.max(0, Math.min(600, Math.round(count)));
      for (let i = 0; i < steps; i++) {
        const empty = createEmptyInputFrame(input.getDeviceKind());
        stepSim(state, empty, WORLD_CONSTANTS.FIXED_DT);
        engine.processSimEvents(state);
      }
      engine.renderFrame(state, WORLD_CONSTANTS.FIXED_DT, state.elapsedTime, 0);
    },
    fireHammer: (corner: HammerCorner) => {
      const frame = createEmptyInputFrame(input.getDeviceKind());
      frame.hammersTriggered = [corner];
      stepSim(state, frame, WORLD_CONSTANTS.FIXED_DT);
      engine.processSimEvents(state);
      sound.processEvents(state.events, state);
    },
    triggerVacuum: (x: number, z: number) => {
      const frame = createEmptyInputFrame(input.getDeviceKind());
      frame.vacuumTrigger = true;
      frame.vacuumTarget = { x, z };
      stepSim(state, frame, WORLD_CONSTANTS.FIXED_DT);
      engine.processSimEvents(state);
      sound.processEvents(state.events, state);
    },
    triggerTriadBloom: () => {
      state.triadShockwaveTimer = 1.1;
      state.triadShockwaveRadius = 0.2;
      state.events.triadCompleted = true;
      state.events.cameraTraumaAdd = 0.65;
      engine.processSimEvents(state);
      sound.processEvents(state.events, state);
    },
    setPointerFeedback: (x, y, active, chargeNorm, vortexLocked) => {
      hud.setPointerFeedback(x, y, active, chargeNorm, vortexLocked);
    },
  });

  // Resize & orientationchange resilience (80 ms debounced settle for iOS Safari)
  let resizePending = false;
  const applyResize = (): void => {
    resizePending = true; // done at the start of the next frame, right before drawing
  };
  const flushResize = (): void => {
    if (disposed || !resizePending) return;
    resizePending = false;
    const { w, h } = getViewportSize();
    engine.resize(w, h);
    currentProjected = engine.getProjectedMetrics(state);
  };

  const onOrientationChange = (): void => {
    input.resetLatches();
    if (orientationTimer !== null) {
      window.clearTimeout(orientationTimer);
    }
    orientationTimer = window.setTimeout(() => {
      orientationTimer = null;
      applyResize();
    }, 80);
  };

  window.addEventListener('resize', applyResize);
  window.visualViewport?.addEventListener('resize', applyResize);
  window.addEventListener('orientationchange', onOrientationChange);

  // Auto-pause & audio suspend when backgrounded
  const onVisibilityChange = (): void => {
    if (document.hidden) {
      input.resetLatches();
      sound.suspend();
      if (director.isActive()) {
        if (!director.isPaused()) director.togglePause();
        return;
      }
      if (state.phase === 'playing' || state.phase === 'onboarding') {
        state.phase = 'paused';
        phaseOverlayVisible = true;
        hud.showPhaseOverlay(true);
      }
    }
  };
  const onPageHide = (): void => {
    input.resetLatches();
    sound.suspend();
  };
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', onPageHide);

  // Fixed-timestep 1/60 s simulation accumulator (dt clamped <= 0.05 s)
  const FIXED_DT = WORLD_CONSTANTS.FIXED_DT;
  const MAX_DT = WORLD_CONSTANTS.MAX_FRAME_DT;
  let lastNow = performance.now();
  let renderTime = 0;
  let lastDemoChapterIndex = -1;

  const tick = (now: number): void => {
    if (disposed) return;
    rafId = window.requestAnimationFrame(tick);
    if (contextLost) return;
    flushResize();

    const rawDt = (now - lastNow) / 1000;
    lastNow = now;
    const frameDt = Math.max(0, Math.min(MAX_DT, rawDt));
    const shots = engine.actionShots;
    if (!director.isActive()) shots.update(state, frameDt);
    const playDt = director.isActive() ? frameDt : frameDt * shots.timeScale();
    renderTime += playDt;
    // Frame the shot: bars in, HUD mostly out (touch pads stay faintly visible and usable)
    hudRoot.style.opacity = director.isActive() ? '' : String(1 - 0.8 * shots.getWeight());
    letterbox.style.setProperty('--w', director.isActive() ? '0' : shots.getWeight().toFixed(3));

    const simStart = performance.now();
    const deviceKind = input.getDeviceKind();
    let demoRes: ReturnType<ExplainerDirector['update']> | null = null;

    if (director.isActive()) {
      demoRes = director.update(state, frameDt, deviceKind);
      if (demoRes.view.chapterIndex !== lastDemoChapterIndex) {
        lastDemoChapterIndex = demoRes.view.chapterIndex;
        engine.clearVfx();
      }
      if (demoRes.moodChanged !== null) {
        engine.setMood(demoRes.moodChanged);
      }
      engine.setCameraOverride(demoRes.camera);

      if (!director.isPaused()) {
        accumulator += demoRes.simDt;
        let substeps = 0;
        let usedInput = false;
        while (accumulator >= FIXED_DT && substeps < 4) {
          // Only trigger one-shot flags on the first substep to prevent duplicate bursts
          const stepInput = usedInput
            ? {
                ...demoRes.input,
                hammersTriggered: [],
                plungeRelease: false,
                vortexRelease: false,
                vacuumTrigger: false,
                overdriveToggle: false,
                cathedralRingTrigger: false,
              }
            : demoRes.input;
          interpolator.capture(state);
          stepSim(state, stepInput, FIXED_DT);
          engine.processSimEvents(state);
          sound.processEvents(state.events, state);
          usedInput = true;
          accumulator -= FIXED_DT;
          substeps++;
        }
        sound.updateContinuous(state, demoRes.simDt);
      }
    } else if (state.phase !== 'paused') {
      accumulator += playDt;
      // Cap sub-steps per animation frame to avoid spiral of death after tab sleep
      let substeps = 0;
      while (accumulator >= FIXED_DT && substeps < 4) {
        const inputFrame = input.sampleFrame(FIXED_DT, state);
        interpolator.capture(state);
        stepSim(state, inputFrame, FIXED_DT);
        engine.processSimEvents(state);
        sound.processEvents(state.events, state);
        accumulator -= FIXED_DT;
        substeps++;
      }
      sound.updateContinuous(state, playDt);
    }
    const simMs = performance.now() - simStart;

    // Persist Daily Seed leaderboard entry exactly once per finished run (never in demo mode)
    if (!director.isActive() && (state.phase === 'gameover' || state.phase === 'victory')) {
      const phaseKey = `${state.phase}:${state.seed}:${state.score}:${state.wave}`;
      if (phaseKey !== lastSavedPhaseKey) {
        lastSavedPhaseKey = phaseKey;
        phaseOverlayVisible = true;
        hud.showPhaseOverlay(true);
        const deviceTag = deviceKind === 'desktop' ? 'desktop' : 'touch';
        if (!practiceRun) leaderboard = saveLeaderboardEntry({
          score: state.score,
          grade: state.styleGrade,
          wave: state.wave,
          seed: state.seed,
          device: deviceTag,
          date: new Date().toISOString().slice(0, 10),
          hash: formatStateHash(hashState(state)),
        });
        phaseOverlayVisible = true;
        hud.showPhaseOverlay(true);
      }
    }

    // Render frame & refresh projected basin metrics + HUD / Demo Overlay
    const visualDt = demoRes !== null ? demoRes.simDt : playDt;
    interpolator.render(state, accumulator / FIXED_DT, (waveMix) =>
      engine.renderFrame(state, visualDt, renderTime, simMs, interpolator.prevWave, waveMix),
    );
    currentProjected = engine.getProjectedMetrics(state);

    if (demoRes !== null) {
      demoOverlay.update(demoRes.view, engine.projectWorldToScreen, deviceKind);
    } else {
      const ptrFb = input.getPointerFeedback();
      hud.setPointerFeedback(ptrFb.x, ptrFb.y, ptrFb.active && shots.getWeight() < 0.05, ptrFb.chargeNorm, ptrFb.vortexLocked);
      hud.showPhaseOverlay(phaseOverlayVisible || state.phase === 'title' || state.phase === 'paused' || state.phase === 'gameover' || state.phase === 'victory');
      hud.update(
        state,
        deviceKind,
        input.getKeyCluster(),
        sound.isMuted(),
        input.getOcclusionPreset(),
        input.getVortexModifierMode(),
        currentProjected,
        leaderboard,
        forceTouchPreview,
      );
    }
  };

  rafId = window.requestAnimationFrame(tick);

  // Clean recursive teardown on unload / HMR
  const cleanup = (): void => {
    if (disposed) return;
    disposed = true;
    window.cancelAnimationFrame(rafId);
    if (orientationTimer !== null) {
      window.clearTimeout(orientationTimer);
    }
    window.removeEventListener('resize', applyResize);
    window.visualViewport?.removeEventListener('resize', applyResize);
    window.removeEventListener('orientationchange', onOrientationChange);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', onPageHide);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    canvas.removeEventListener('webglcontextrestored', onContextRestored);

    window.removeEventListener('pointerdown', endActionShot, true);
    window.removeEventListener('keydown', endActionShot, true);
    letterbox.remove();
    removeDebugHooks();
    demoOverlay.dispose();
    input.dispose();
    hud.dispose();
    sound.dispose();
    engine.dispose();
  };

  window.addEventListener('beforeunload', cleanup, { once: true });
  const hot = (import.meta as unknown as { hot?: { dispose: (cb: () => void) => void } }).hot;
  hot?.dispose(cleanup);
}

void bootstrap().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err);
  const curtain = document.getElementById('loading-curtain');
  if (curtain) curtain.classList.add('hidden');
  showContextLostBanner(`Startup failed: ${msg}`);
});
