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
import { createRenderEngine } from './rendering/renderEngine';
import { getDailySeed, hashState, formatStateHash } from './sim/prng';
import { loadLeaderboard, saveLeaderboardEntry } from './sim/scoring';
import { createInitialSimState, startMode, stepSim } from './sim/stepSim';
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
  let currentProjected: ProjectedBasinMetrics = engine.getProjectedMetrics(state);

  const handleRestart = (): void => {
    dailySeed = getDailySeed();
    startMode(state, state.mode, state.mode === 'endless' ? dailySeed : undefined);
    lastSavedPhaseKey = '';
    input.resetLatches();
    hud.showPhaseOverlay(false);
    phaseOverlayVisible = false;
  };

  const handleStartMode = (mode: GameMode): void => {
    sound.unlock();
    dailySeed = getDailySeed();
    startMode(state, mode, mode === 'endless' ? dailySeed : undefined);
    lastSavedPhaseKey = '';
    input.resetLatches();
    hud.showPhaseOverlay(false);
    phaseOverlayVisible = false;
  };

  const handleTogglePause = (): void => {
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

  const hud = createHud(hudRoot, {
    onStartMode: handleStartMode,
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
  const applyResize = (): void => {
    if (disposed) return;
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
  let accumulator = 0;
  let lastNow = performance.now();
  let renderTime = 0;

  const tick = (now: number): void => {
    if (disposed) return;
    rafId = window.requestAnimationFrame(tick);
    if (contextLost) return;

    const rawDt = (now - lastNow) / 1000;
    lastNow = now;
    const frameDt = Math.max(0, Math.min(MAX_DT, rawDt));
    renderTime += frameDt;

    const simStart = performance.now();
    if (state.phase !== 'paused') {
      accumulator += frameDt;
      // Cap sub-steps per animation frame to avoid spiral of death after tab sleep
      let substeps = 0;
      while (accumulator >= FIXED_DT && substeps < 4) {
        const inputFrame = input.sampleFrame(FIXED_DT, state);
        stepSim(state, inputFrame, FIXED_DT);
        engine.processSimEvents(state);
        sound.processEvents(state.events, state);
        accumulator -= FIXED_DT;
        substeps++;
      }
      sound.updateContinuous(state, frameDt);
    }
    const simMs = performance.now() - simStart;

    // Persist Daily Seed leaderboard entry exactly once per finished run
    if (state.phase === 'gameover' || state.phase === 'victory') {
      const phaseKey = `${state.phase}:${state.seed}:${state.score}:${state.wave}`;
      if (phaseKey !== lastSavedPhaseKey) {
        lastSavedPhaseKey = phaseKey;
        const deviceTag = input.getDeviceKind() === 'desktop' ? 'desktop' : 'touch';
        leaderboard = saveLeaderboardEntry({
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

    // Render frame & refresh projected basin metrics + HUD
    engine.renderFrame(state, frameDt, renderTime, simMs);
    currentProjected = engine.getProjectedMetrics(state);

    const ptrFb = input.getPointerFeedback();
    hud.setPointerFeedback(ptrFb.x, ptrFb.y, ptrFb.active, ptrFb.chargeNorm, ptrFb.vortexLocked);
    hud.showPhaseOverlay(phaseOverlayVisible || state.phase === 'title' || state.phase === 'paused' || state.phase === 'gameover' || state.phase === 'victory');
    hud.update(
      state,
      input.getDeviceKind(),
      input.getKeyCluster(),
      sound.isMuted(),
      input.getOcclusionPreset(),
      input.getVortexModifierMode(),
      currentProjected,
      leaderboard,
      forceTouchPreview,
    );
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

    removeDebugHooks();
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
