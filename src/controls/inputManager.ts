/**
 * Unified Desktop + Touch Input Router — src/controls/inputManager.ts
 * Connects DOM pointer/keyboard events to the pure TouchGestureFSM & InputFrame contract.
 * Includes event-based hit-stop queuing so fast taps inside 28–42 ms freeze frames are never dropped.
 */

import type { ProjectedBasinMetrics, ScreenToWaterFn, TouchZoneHitbox } from '../contracts';
import {
  createEmptyInputFrame,
  WORLD_CONSTANTS,
  type HammerCorner,
  type InputDeviceKind,
  type InputFrame,
  type KeyCluster,
  type OcclusionPreset,
  type SimState,
  type Vec2,
} from '../sim/types';
import { TouchGestureFSM } from './touchGestures';

const KEY_CLUSTER_ORDER: readonly KeyCluster[] = ['QWAS', 'IOKL', 'UIJK'] as const;

const CLUSTER_MAPS: Record<KeyCluster, Record<string, HammerCorner>> = {
  QWAS: { KeyQ: 'NW', KeyW: 'NE', KeyA: 'SW', KeyS: 'SE' },
  IOKL: { KeyI: 'NW', KeyO: 'NE', KeyK: 'SW', KeyL: 'SE' },
  UIJK: { KeyU: 'NW', KeyI: 'NE', KeyJ: 'SW', KeyK: 'SE' },
};

const SHIFT_TAP_THRESHOLD_MS = 200;
const RMB_SWIRL_MIN_SEG_PX = 4;

interface QueuedDesktopEvents {
  hammers: HammerCorner[];
  vacuum: boolean;
  overdriveToggle: boolean;
  plungeRelease: { holdTime: number; x: number; z: number } | null;
  vortexRelease: { stationary: boolean; aimDir: Vec2 | null } | null;
  studyPreset: 1 | 2 | 3 | null;
}

export class InputManager {
  private readonly canvas: HTMLCanvasElement;
  private readonly getScreenToWater: ScreenToWaterFn;
  private readonly getTouchZones: () => TouchZoneHitbox[];
  private readonly getProjectedMetrics: () => ProjectedBasinMetrics;
  private readonly onUserGesture: () => void;

  private readonly touchFsm = new TouchGestureFSM();

  private device: InputDeviceKind = 'desktop';
  private keyCluster: KeyCluster = 'QWAS';
  private disposed = false;

  // Desktop mouse state
  private mouseX = 0;
  private mouseY = 0;
  private mouseWorld: Vec2 = { x: 0, z: 0 };
  private mouseOverCanvas = false;

  private lmbDown = false;
  private lmbStartMs = 0;

  private rmbDown = false;
  private rmbCenter: Vec2 | null = null;
  private rmbStartScreen: { x: number; y: number } = { x: 0, y: 0 };
  private rmbLastScreen: { x: number; y: number } = { x: 0, y: 0 };
  private rmbSwirlRate = 0;
  private rmbAimDir: Vec2 | null = null;
  private rmbLastMoveMs = 0;
  private rmbLinearLocked = false;
  private rmbAccumDist = 0;

  // Desktop keyboard state
  private shiftDown = false;
  private shiftStartMs = 0;

  // Event-based hit-stop queue (prevents dropping fast taps/releases inside 28–42 ms freeze frames)
  private queue: QueuedDesktopEvents = {
    hammers: [],
    vacuum: false,
    overdriveToggle: false,
    plungeRelease: null,
    vortexRelease: null,
    studyPreset: null,
  };

  private readonly boundKeyDown: (e: KeyboardEvent) => void;
  private readonly boundKeyUp: (e: KeyboardEvent) => void;
  private readonly boundPointerDown: (e: PointerEvent) => void;
  private readonly boundPointerMove: (e: PointerEvent) => void;
  private readonly boundPointerUp: (e: PointerEvent) => void;
  private readonly boundPointerCancel: (e: PointerEvent) => void;
  private readonly boundLostCapture: (e: PointerEvent) => void;
  private readonly boundContextMenu: (e: MouseEvent) => void;
  private readonly boundBlur: () => void;
  private readonly boundVisibilityChange: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    getScreenToWater: ScreenToWaterFn,
    getTouchZones: () => TouchZoneHitbox[],
    getProjectedMetrics: () => ProjectedBasinMetrics,
    onUserGesture: () => void,
  ) {
    this.canvas = canvas;
    this.getScreenToWater = getScreenToWater;
    this.getTouchZones = getTouchZones;
    this.getProjectedMetrics = getProjectedMetrics;
    this.onUserGesture = onUserGesture;

    this.boundKeyDown = (e) => this.handleKeyDown(e);
    this.boundKeyUp = (e) => this.handleKeyUp(e);
    this.boundPointerDown = (e) => this.handlePointerDown(e);
    this.boundPointerMove = (e) => this.handlePointerMove(e);
    this.boundPointerUp = (e) => this.handlePointerUp(e);
    this.boundPointerCancel = (e) => this.handlePointerCancel(e);
    this.boundLostCapture = (e) => this.handlePointerCancel(e);
    this.boundContextMenu = (e) => {
      e.preventDefault();
    };
    this.boundBlur = () => this.resetLatches();
    this.boundVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        this.resetLatches();
      }
    };

    window.addEventListener('keydown', this.boundKeyDown, { passive: false });
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);
    document.addEventListener('visibilitychange', this.boundVisibilityChange);

    this.canvas.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);
    window.addEventListener('pointercancel', this.boundPointerCancel);
    this.canvas.addEventListener('lostpointercapture', this.boundLostCapture);
    this.canvas.addEventListener('contextmenu', this.boundContextMenu);
  }

  getDeviceKind(): InputDeviceKind {
    return this.device;
  }

  getKeyCluster(): KeyCluster {
    return this.keyCluster;
  }

  cycleKeyCluster(): KeyCluster {
    const idx = KEY_CLUSTER_ORDER.indexOf(this.keyCluster);
    const next = KEY_CLUSTER_ORDER[(idx + 1) % KEY_CLUSTER_ORDER.length] ?? 'QWAS';
    this.keyCluster = next;
    return next;
  }

  getOcclusionPreset(): OcclusionPreset {
    return this.touchFsm.getOcclusionPreset();
  }

  setOcclusionPreset(p: OcclusionPreset): void {
    this.touchFsm.setOcclusionPreset(p);
  }

  getVortexModifierMode(): boolean {
    return this.touchFsm.getVortexModifierMode();
  }

  setVortexModifierMode(b: boolean): void {
    this.touchFsm.setVortexModifierMode(b);
  }

  getPointerFeedback(): { x: number; y: number; active: boolean; chargeNorm: number; vortexLocked: boolean } {
    if (this.device === 'touch' || this.device === 'pen') {
      return this.touchFsm.getPointerFeedback();
    }
    const holdSec = this.lmbDown ? Math.max(0, (performance.now() - this.lmbStartMs) / 1000) : 0;
    const clamped = Math.max(
      WORLD_CONSTANTS.PLUNGE_HOLD_MIN,
      Math.min(WORLD_CONSTANTS.PLUNGE_HOLD_MAX, holdSec),
    );
    const chargeNorm = this.lmbDown
      ? (clamped - WORLD_CONSTANTS.PLUNGE_HOLD_MIN) /
        (WORLD_CONSTANTS.PLUNGE_HOLD_MAX - WORLD_CONSTANTS.PLUNGE_HOLD_MIN)
      : 0;
    return {
      x: this.mouseX,
      y: this.mouseY,
      active: this.mouseOverCanvas || this.lmbDown || this.rmbDown,
      chargeNorm,
      vortexLocked: this.rmbDown,
    };
  }

  resetLatches(): void {
    this.touchFsm.resetAll();
    this.lmbDown = false;
    this.rmbDown = false;
    this.rmbCenter = null;
    this.rmbAimDir = null;
    this.rmbSwirlRate = 0;
    this.rmbLinearLocked = false;
    this.rmbAccumDist = 0;
    this.shiftDown = false;
    this.queue.hammers.length = 0;
    this.queue.vacuum = false;
    this.queue.overdriveToggle = false;
    this.queue.plungeRelease = null;
    this.queue.vortexRelease = null;
    this.queue.studyPreset = null;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.resetLatches();

    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
    document.removeEventListener('visibilitychange', this.boundVisibilityChange);

    this.canvas.removeEventListener('pointerdown', this.boundPointerDown);
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
    window.removeEventListener('pointercancel', this.boundPointerCancel);
    this.canvas.removeEventListener('lostpointercapture', this.boundLostCapture);
    this.canvas.removeEventListener('contextmenu', this.boundContextMenu);
  }

  /** Produce one unified InputFrame for stepSim(). Queued events are held across hit-stop ticks. */
  sampleFrame(_dt: number, state: SimState): InputFrame {
    const nowMs = performance.now();
    const isHitStop = state.hitStopTimer > 0;

    if (this.device === 'touch' || this.device === 'pen') {
      if (isHitStop) {
        // Keep queued touch releases/taps intact until exact first post-freeze tick!
        const holdFrame = createEmptyInputFrame(this.device);
        holdFrame.stylusX = state.stylusX;
        holdFrame.stylusZ = state.stylusZ;
        return holdFrame;
      }
      return this.touchFsm.sampleFrame(nowMs, this.device);
    }

    // The camera moves under a resting cursor, so re-read what the cursor is over every tick
    if (this.mouseOverCanvas) {
      const under = this.getScreenToWater(this.mouseX, this.mouseY);
      if (under) this.mouseWorld = under;
    }

    const frame = createEmptyInputFrame('desktop');
    frame.stylusX = this.mouseWorld.x;
    frame.stylusZ = this.mouseWorld.z;
    frame.stylusActive = this.mouseOverCanvas || this.lmbDown || this.rmbDown;

    // Continuous hold states
    if (this.lmbDown) {
      const holdSec = Math.max(0, (nowMs - this.lmbStartMs) / 1000);
      const clamped = Math.max(
        WORLD_CONSTANTS.PLUNGE_HOLD_MIN,
        Math.min(WORLD_CONSTANTS.PLUNGE_HOLD_MAX, holdSec),
      );
      frame.plungeHolding = true;
      frame.plungeHoldTime = clamped;
      frame.plungeChargeNorm =
        (clamped - WORLD_CONSTANTS.PLUNGE_HOLD_MIN) /
        (WORLD_CONSTANTS.PLUNGE_HOLD_MAX - WORLD_CONSTANTS.PLUNGE_HOLD_MIN);
    }

    if (this.rmbDown) {
      frame.vortexActive = true;
      frame.vortexCenter = this.rmbCenter ?? { ...this.mouseWorld };
      // Decay swirl rate cleanly if mouse pauses
      const sinceMove = (nowMs - this.rmbLastMoveMs) / 1000;
      frame.vortexSwirlRate = sinceMove < 0.14 ? this.rmbSwirlRate : 0;
      frame.vortexAimDir = this.rmbLinearLocked ? this.rmbAimDir : null;
    }

    if (this.shiftDown && nowMs - this.shiftStartMs >= SHIFT_TAP_THRESHOLD_MS) {
      frame.overdriveHold = true;
    }

    // Do not flush discrete edge events during hit-stop freeze frames
    if (isHitStop) {
      return frame;
    }

    if (this.queue.hammers.length > 0) {
      frame.hammersTriggered = this.queue.hammers.slice();
      this.queue.hammers.length = 0;
    }
    if (this.queue.vacuum) {
      frame.vacuumTrigger = true;
      frame.vacuumTarget = null; // Desktop uses stylus position
      this.queue.vacuum = false;
    }
    if (this.queue.overdriveToggle) {
      frame.overdriveToggle = true;
      this.queue.overdriveToggle = false;
    }
    if (this.queue.plungeRelease) {
      const rel = this.queue.plungeRelease;
      this.queue.plungeRelease = null;
      const clamped = Math.max(
        WORLD_CONSTANTS.PLUNGE_HOLD_MIN,
        Math.min(WORLD_CONSTANTS.PLUNGE_HOLD_MAX, rel.holdTime),
      );
      frame.stylusX = rel.x;
      frame.stylusZ = rel.z;
      frame.stylusActive = true;
      frame.plungeRelease = true;
      frame.plungeHoldTime = clamped;
      frame.plungeChargeNorm =
        (clamped - WORLD_CONSTANTS.PLUNGE_HOLD_MIN) /
        (WORLD_CONSTANTS.PLUNGE_HOLD_MAX - WORLD_CONSTANTS.PLUNGE_HOLD_MIN);
    }
    if (this.queue.vortexRelease) {
      frame.vortexRelease = true;
      frame.vortexReleaseStationary = this.queue.vortexRelease.stationary;
      frame.vortexAimDir = this.queue.vortexRelease.aimDir;
      this.queue.vortexRelease = null;
    }
    if (this.queue.studyPreset !== null) {
      frame.studyHarmonicPreset = this.queue.studyPreset;
      this.queue.studyPreset = null;
    }

    return frame;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.repeat) return;

    this.onUserGesture();
    this.device = 'desktop';

    const map = CLUSTER_MAPS[this.keyCluster];
    const corner = map[e.code];
    if (corner) {
      e.preventDefault();
      this.queue.hammers.push(corner);
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      this.queue.vacuum = true;
      return;
    }

    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      if (!this.shiftDown) {
        this.shiftDown = true;
        this.shiftStartMs = performance.now();
      }
      return;
    }

    if (e.code === 'Digit1') {
      this.queue.studyPreset = 1;
    } else if (e.code === 'Digit2') {
      this.queue.studyPreset = 2;
    } else if (e.code === 'Digit3') {
      this.queue.studyPreset = 3;
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      if (this.shiftDown) {
        const heldMs = performance.now() - this.shiftStartMs;
        if (heldMs < SHIFT_TAP_THRESHOLD_MS) {
          this.queue.overdriveToggle = true;
        }
        this.shiftDown = false;
      }
    }
  }

  private syncPortraitMode(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.touchFsm.setPortraitMode(rect.height > rect.width);
  }

  private handlePointerDown(e: PointerEvent): void {
    this.onUserGesture();
    const nowMs = performance.now();

    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      this.device = e.pointerType;
      this.syncPortraitMode();
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Safari/WebKit may throw InvalidStateError on synthetic/rapidly cancelled pointers
      }
      this.touchFsm.onPointerDown(
        {
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          x: e.clientX,
          y: e.clientY,
          timeMs: nowMs,
        },
        this.getTouchZones(),
        this.getProjectedMetrics(),
        this.getScreenToWater,
      );
      return;
    }

    // Genuine hardware mouse click switches back to Desktop
    this.device = 'desktop';
    this.mouseX = e.clientX;
    this.mouseY = e.clientY;
    this.mouseOverCanvas = true;
    const hit = this.getScreenToWater(e.clientX, e.clientY);
    if (hit) this.mouseWorld = hit;

    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Safe capture fallback
    }

    if (e.button === 0) {
      this.lmbDown = true;
      this.lmbStartMs = nowMs;
    } else if (e.button === 2) {
      this.rmbDown = true;
      this.rmbCenter = hit ? { ...hit } : { ...this.mouseWorld };
      this.rmbStartScreen = { x: e.clientX, y: e.clientY };
      this.rmbLastScreen = { x: e.clientX, y: e.clientY };
      this.rmbLastMoveMs = nowMs;
      this.rmbSwirlRate = 0;
      this.rmbAimDir = null;
      this.rmbLinearLocked = false;
      this.rmbAccumDist = 0;
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    const nowMs = performance.now();

    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      this.device = e.pointerType;
      this.syncPortraitMode();
      this.touchFsm.onPointerMove(
        {
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          x: e.clientX,
          y: e.clientY,
          timeMs: nowMs,
        },
        this.getTouchZones(),
        this.getProjectedMetrics(),
        this.getScreenToWater,
      );
      return;
    }

    // Ignore synthetic compatibility mousemove for 500 ms after real touch input
    if (this.touchFsm.shouldIgnoreSyntheticMouse(nowMs)) {
      return;
    }

    this.device = 'desktop';
    this.mouseX = e.clientX;
    this.mouseY = e.clientY;
    this.mouseOverCanvas = true;
    const hit = this.getScreenToWater(e.clientX, e.clientY);
    if (hit) this.mouseWorld = hit;

    if (this.rmbDown) {
      const dx = e.clientX - this.rmbLastScreen.x;
      const dy = e.clientY - this.rmbLastScreen.y;
      const dist = Math.hypot(dx, dy);
      if (dist >= RMB_SWIRL_MIN_SEG_PX) {
        const dtS = Math.max(0.008, (nowMs - this.rmbLastMoveMs) / 1000);
        this.rmbAccumDist += dist;
        this.rmbSwirlRate = Math.min(8.5, (dist / dtS) * 0.018);

        // Transition smoothly from swirl-charge to straight linear aim on sustained pull
        const pullFromStart = Math.hypot(
          e.clientX - this.rmbStartScreen.x,
          e.clientY - this.rmbStartScreen.y,
        );
        if (this.rmbAccumDist > 42 && pullFromStart > 38 && this.rmbCenter && hit) {
          this.rmbLinearLocked = true;
          const ax = hit.x - this.rmbCenter.x;
          const az = hit.z - this.rmbCenter.z;
          const alen = Math.hypot(ax, az);
          if (alen > 0.1) {
            this.rmbAimDir = { x: ax / alen, z: az / alen };
          }
        }
        this.rmbLastScreen = { x: e.clientX, y: e.clientY };
        this.rmbLastMoveMs = nowMs;
      }
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    const nowMs = performance.now();

    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      this.touchFsm.onPointerUp(
        {
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          x: e.clientX,
          y: e.clientY,
          timeMs: nowMs,
        },
        this.getProjectedMetrics(),
        this.getScreenToWater,
      );
      return;
    }

    const hit = this.getScreenToWater(e.clientX, e.clientY);
    if (hit) this.mouseWorld = hit;

    if (e.button === 0 && this.lmbDown) {
      const holdTime = Math.max(0, (nowMs - this.lmbStartMs) / 1000);
      this.lmbDown = false;
      this.queue.plungeRelease = {
        holdTime,
        x: this.mouseWorld.x,
        z: this.mouseWorld.z,
      };
    } else if (e.button === 2 && this.rmbDown) {
      this.rmbDown = false;
      this.queue.vortexRelease = {
        stationary: !this.rmbLinearLocked || !this.rmbAimDir,
        aimDir: this.rmbAimDir,
      };
      this.rmbCenter = null;
      this.rmbAimDir = null;
      this.rmbLinearLocked = false;
      this.rmbSwirlRate = 0;
      this.rmbAccumDist = 0;
    }
  }

  private handlePointerCancel(e: PointerEvent): void {
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      this.touchFsm.onPointerCancel(e.pointerId);
    } else {
      this.lmbDown = false;
      this.rmbDown = false;
    }
  }
}
