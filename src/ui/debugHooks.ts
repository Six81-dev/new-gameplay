/**
 * Cleanly typed QA & visual-audit debug hook installer exposing `window.__ANTINODE_QA__`.
 * Zero external dependencies, strict-mode safe, reversible teardown.
 */

import type {
  CameraShotId,
  FrameStats,
  GraphicsQuality,
  MemoryBaseline,
  TouchZoneHitbox,
} from '../contracts';
import type {
  GameMode,
  GamePhase,
  HammerCorner,
  MoodId,
  OcclusionPreset,
  SimState,
} from '../sim/types';

export interface AntinodeDebugApi {
  getState: () => SimState;
  getFrameStats: () => FrameStats;
  getMemoryBaseline: () => MemoryBaseline;
  getTouchZones: () => TouchZoneHitbox[];
  setMood: (id: MoodId) => void;
  setCameraShot: (shotId: CameraShotId) => void;
  setAoDebug: (enabled: boolean) => void;
  setPlanarReflectionEnabled: (enabled: boolean) => void;
  setGraphicsQuality?: (quality: GraphicsQuality) => void;
  getGraphicsQuality?: () => GraphicsQuality;
  setGrayscaleAudit: (enabled: boolean) => void;
  triggerFreezeFrame: (ms: number) => void;
  startMode: (mode: GameMode) => void;
  restart: () => void;
  togglePause: () => void;
  toggleMute: () => void;
  setForceTouchPreview: (enabled: boolean) => void;
  showPhaseOverlay: (visible: boolean) => void;
  setPhase?: (phase: GamePhase) => void;
  setOcclusionPreset?: (preset: OcclusionPreset) => void;
  setVortexMode?: (modifierMode: boolean) => void;
  startDemo?: (chapterIndex?: number) => void;
  advanceDemo?: (seconds: number) => void;
  stopDemo?: () => void;
  stepTicks?: (count: number) => void;
  fireHammer?: (corner: HammerCorner) => void;
  triggerVacuum?: (x: number, z: number) => void;
  triggerTriadBloom?: () => void;
  setPointerFeedback?: (
    x: number,
    y: number,
    active: boolean,
    chargeNorm: number,
    vortexLocked: boolean,
  ) => void;
}

declare global {
  interface Window {
    __ANTINODE_QA__?: AntinodeDebugApi;
  }
}

/**
 * Installs `window.__ANTINODE_QA__` and returns a disposer removing the hook
 * only if it still references the installed API instance.
 */
export function installDebugHooks(api: AntinodeDebugApi): () => void {
  if (typeof window === 'undefined') {
    return () => {
      // No-op in headless/non-DOM environments
    };
  }

  window.__ANTINODE_QA__ = api;

  return () => {
    if (window.__ANTINODE_QA__ === api) {
      delete window.__ANTINODE_QA__;
    }
  };
}
