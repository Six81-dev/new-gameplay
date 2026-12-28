/**
 * Pure Multi-Touch Disambiguation State Machine — src/controls/touchGestures.ts
 * 100% DOM-free, Three-free, zero external imports (testable in headless Node/Vitest).
 * Implements every v1.1 rule from docs/03-design/mobile-controls-spec.md.
 */

import type { ProjectedBasinMetrics, ScreenToWaterFn, TouchZoneHitbox } from '../contracts';
import {
  createEmptyInputFrame,
  WORLD_CONSTANTS,
  type HammerCorner,
  type InputDeviceKind,
  type InputFrame,
  type OcclusionPreset,
  type Vec2,
} from '../sim/types';

export type PointerRole =
  | 'RIM_HAMMER'
  | 'BRIDGE_ALL'
  | 'CATHEDRAL_SEAL'
  | 'STYLUS_GLIDE_CHARGE'
  | 'VORTEX_SWIRL_CHARGE'
  | 'VORTEX_LINEAR_AIM'
  | 'PINCH_DRAIN'
  | 'OIL_TRIGGER'
  | 'VACUUM_SEAL_PRESS'
  | 'STUDY_PRESET'
  | 'IGNORED';

export interface TouchPointerSample {
  pointerId: number;
  pointerType: 'touch' | 'pen' | 'mouse';
  x: number;
  y: number;
  timeMs: number;
}

interface PathSample {
  x: number;
  y: number;
  t: number;
}

interface TrackedPointer {
  id: number;
  pointerType: 'touch' | 'pen' | 'mouse';
  role: PointerRole;
  x: number;
  y: number;
  startX: number;
  startY: number;
  startTimeMs: number;
  lastX: number;
  lastY: number;
  lastTimeMs: number;
  vx: number;
  vy: number;
  activeCorner: HammerCorner | null;
  lastCornerTimeMs: number;
  studyPreset: 1 | 2 | 3 | null;
  path: PathSample[];
  signedThetaAccum: number;
  peakAbsTheta: number;
  swirlRate: number;
  swirlCenter: Vec2 | null;
  vortexAimDir: Vec2 | null;
  prevEffectiveOffset: number | null;
  prevRawY: number | null;
}

const SWIRL_WINDOW_MS = 480;
const SWIRL_LOCK_RAD = (160 * Math.PI) / 180;
const SWIRL_ABORT_RAD = (90 * Math.PI) / 180;
const SWIRL_MIN_SEG_PX = 5;
const LINEAR_EXIT_KAPPA = 0.020; // rad/px
const LINEAR_EXIT_DISP_PX = 18;
const LINEAR_EXIT_WINDOW_MS = 100;
const AIM_SMOOTH_WINDOW_MS = 140;

const PINCH_MIN_SPAN_PX = 75;
const PINCH_MAX_SPAN_PX = 280;
const PINCH_DELTA_SPAN_PX = -36;
const PINCH_WINDOW_MS = 220;
const PINCH_MIN_CLOSING_SPEED_PX_S = 140;
const PINCH_MIN_FINGER_INWARD_PX_S = 35;

const SLIDE_CHORD_WINDOW_MS = 110;
const DIAGONAL_DOUBLE_TAP_MS = 260;
const DIRECT_HAMMER_MAX_PX = 28;
const DIRECT_HAMMER_MIN_RADIUS_M = 5.45;
const SYNTH_MOUSE_DEBOUNCE_MS = 500;
const OIL_HOLD_THRESHOLD_MS = 200;
const MAX_ACTIVE_POINTERS_STORM = 5;
const MAX_OFFSET_VEL_GAIN_EXTRA = 0.18; // keeps d(y_eff)/d(y_touch) <= 1.18x

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function normalizeAngleDiff(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function isHammerCorner(id: TouchZoneHitbox['id']): id is HammerCorner {
  return id === 'NW' || id === 'NE' || id === 'SW' || id === 'SE';
}

function isAdjacentCorner(a: HammerCorner, b: HammerCorner): boolean {
  return (
    (a === 'NW' && (b === 'NE' || b === 'SW')) ||
    (a === 'NE' && (b === 'NW' || b === 'SE')) ||
    (a === 'SW' && (b === 'NW' || b === 'SE')) ||
    (a === 'SE' && (b === 'NE' || b === 'SW'))
  );
}

function isOpposingCorner(a: HammerCorner, b: HammerCorner): boolean {
  return (a === 'NW' && b === 'SE') || (a === 'SE' && b === 'NW') || (a === 'NE' && b === 'SW') || (a === 'SW' && b === 'NE');
}

/**
 * Compute basin-proportional upward finger-occlusion offset (in CSS pixels, negative = north).
 * `pointerType === 'pen'` strictly returns 0 px.
 * Eases smoothly using projected basin bounds [northY, southY] — identical on Landscape & Portrait.
 */
export function computeOcclusionOffsetPx(
  touchY: number,
  metrics: ProjectedBasinMetrics,
  preset: OcclusionPreset,
  pointerType: 'touch' | 'pen' | 'mouse',
): number {
  if (pointerType === 'pen' || pointerType === 'mouse' || preset <= 0) {
    return 0;
  }
  const heightPx = Math.max(1, metrics.heightPx || metrics.southY - metrics.northY);
  const southY = metrics.southY > metrics.northY ? metrics.southY : metrics.northY + heightPx;
  const yRel = Math.max(0, Math.min(1, (touchY - metrics.northY) / Math.max(1, southY - metrics.northY)));
  const tSouth = smoothstep(0.76, 1.0, yRel);
  return -preset * heightPx * (1.0 - 0.55 * tSouth);
}

/**
 * Verify responsive camera framing math (Gate G2: vFOV in [27°, 53°]) and
 * Portrait outer 6.45 m yoke clearance. Pure helper shared by tests & camera rig.
 */
export function computeResponsiveCameraProfile(viewportW: number, viewportH: number): {
  mode: 'desktop' | 'landscape' | 'portrait';
  vFovDeg: number;
  hFovDeg: number;
  pitchDeg: number;
  distance: number;
  targetZ: number;
  visibleWidthAtTarget: number;
} {
  const aspect = Math.max(0.25, viewportW / Math.max(1, viewportH));
  if (aspect < 1.0) {
    const vFovDeg = 52.0;
    const distance = 33.5;
    const vRad = (vFovDeg * Math.PI) / 180;
    const hRad = 2 * Math.atan(Math.tan(vRad / 2) * aspect);
    const visibleWidthAtTarget = 2 * distance * Math.tan(hRad / 2);
    return {
      mode: 'portrait',
      vFovDeg,
      hFovDeg: (hRad * 180) / Math.PI,
      pitchDeg: 48,
      distance,
      targetZ: 1.4,
      visibleWidthAtTarget,
    };
  }
  if (aspect > 1.9) {
    const vFovDeg = 38.0;
    const distance = 21.6;
    const vRad = (vFovDeg * Math.PI) / 180;
    const hRad = 2 * Math.atan(Math.tan(vRad / 2) * aspect);
    const visibleWidthAtTarget = 2 * distance * Math.tan(hRad / 2);
    return {
      mode: 'landscape',
      vFovDeg,
      hFovDeg: (hRad * 180) / Math.PI,
      pitchDeg: 45,
      distance,
      targetZ: -0.35,
      visibleWidthAtTarget,
    };
  }
  const vFovDeg = 35.11;
  const distance = 21.0;
  const vRad = (vFovDeg * Math.PI) / 180;
  const hRad = 2 * Math.atan(Math.tan(vRad / 2) * aspect);
  const visibleWidthAtTarget = 2 * distance * Math.tan(hRad / 2);
  return {
    mode: 'desktop',
    vFovDeg,
    hFovDeg: (hRad * 180) / Math.PI,
    pitchDeg: 45,
    distance,
    targetZ: -0.35,
    visibleWidthAtTarget,
  };
}

export class TouchGestureFSM {
  private pointers = new Map<number, TrackedPointer>();
  private occlusionPreset: OcclusionPreset = 0.11;
  private vortexModifierMode = false;
  private lastTouchMs = -10000;

  // Pinch baseline
  private pinchPairKey: string | null = null;
  private pinchStartSpan = 0;
  private pinchStartTimeMs = 0;

  // Pending single-tick edge events drained by sampleFrame()
  private queuedHammers: HammerCorner[] = [];
  private queuedCathedralRing = false;
  private queuedVacuumTarget: Vec2 | null = null;
  private queuedVacuum = false;
  private queuedOverdriveToggle = false;
  private queuedPlungeRelease: { holdTime: number; softAbort: boolean; worldPos: Vec2 } | null = null;
  private queuedVortexRelease: { stationary: boolean; aimDir: Vec2 | null } | null = null;
  private queuedStudyPreset: 1 | 2 | 3 | null = null;

  // Opposing pair chord / double-tap tracking
  private lastHammerTap: { corner: HammerCorner; timeMs: number } | null = null;
  private lastOpposingPairTimeMs = -10000;

  // Last stylus position for feedback & VAC seal target
  private lastStylusWorld: Vec2 = { x: 0, z: 0 };
  private lastFeedbackScreen = { x: 0, y: 0, active: false, chargeNorm: 0, vortexLocked: false };

  // Portrait override flag (optional; derived automatically from viewport if omitted)
  private isPortrait = false;

  setOcclusionPreset(preset: OcclusionPreset): void {
    this.occlusionPreset = preset;
  }

  getOcclusionPreset(): OcclusionPreset {
    return this.occlusionPreset;
  }

  setVortexModifierMode(enabled: boolean): void {
    this.vortexModifierMode = enabled;
  }

  getVortexModifierMode(): boolean {
    return this.vortexModifierMode;
  }

  setPortraitMode(portrait: boolean): void {
    this.isPortrait = portrait;
  }

  getActivePointerCount(): number {
    return this.pointers.size;
  }

  getActiveRole(pointerId: number): PointerRole | null {
    return this.pointers.get(pointerId)?.role ?? null;
  }

  /** Returns true if a compatibility mouse event arrived within 500 ms of real touch input. */
  shouldIgnoreSyntheticMouse(nowMs: number): boolean {
    return nowMs - this.lastTouchMs < SYNTH_MOUSE_DEBOUNCE_MS;
  }

  /** Get current primary pointer visual feedback for diegetic reticle/collar ring. */
  getPointerFeedback(): { x: number; y: number; active: boolean; chargeNorm: number; vortexLocked: boolean } {
    return { ...this.lastFeedbackScreen };
  }

  /** Cleanly flush all active pointers and pending latches (pointercancel / storm / blur). */
  resetAll(): void {
    this.pointers.clear();
    this.pinchPairKey = null;
    this.pinchStartSpan = 0;
    this.pinchStartTimeMs = 0;
    this.queuedHammers.length = 0;
    this.queuedCathedralRing = false;
    this.queuedVacuum = false;
    this.queuedVacuumTarget = null;
    this.queuedOverdriveToggle = false;
    this.queuedPlungeRelease = null;
    this.queuedVortexRelease = null;
    this.queuedStudyPreset = null;
    this.lastHammerTap = null;
    this.lastFeedbackScreen.active = false;
    this.lastFeedbackScreen.chargeNorm = 0;
    this.lastFeedbackScreen.vortexLocked = false;
  }

  /** Compute effective water-plane coordinates with basin-proportional occlusion easing. */
  resolveWaterPoint(
    ptr: TrackedPointer,
    screenToWater: ScreenToWaterFn,
    metrics: ProjectedBasinMetrics,
  ): { world: Vec2; effY: number; offsetPx: number } | null {
    const rawOffset = computeOcclusionOffsetPx(
      ptr.y,
      metrics,
      this.occlusionPreset,
      ptr.pointerType,
    );

    // Rate-limit southern taper so vertical stylus velocity gain stays strictly <= 1.18x
    let effOffset = rawOffset;
    if (ptr.prevEffectiveOffset !== null && ptr.prevRawY !== null) {
      const dyRaw = Math.abs(ptr.y - ptr.prevRawY);
      const maxDelta = dyRaw * MAX_OFFSET_VEL_GAIN_EXTRA;
      const dOff = rawOffset - ptr.prevEffectiveOffset;
      if (Math.abs(dOff) > maxDelta && dyRaw > 0) {
        effOffset = ptr.prevEffectiveOffset + Math.sign(dOff) * maxDelta;
      }
    }
    ptr.prevEffectiveOffset = effOffset;
    ptr.prevRawY = ptr.y;

    const effY = ptr.y + effOffset;
    const hit = screenToWater(ptr.x, effY);
    if (!hit) return null;

    // Inner boundary clamp onto stylus max radius (5.55 m)
    const maxR = WORLD_CONSTANTS.STYLUS_MAX_RADIUS;
    const r = Math.hypot(hit.x, hit.z);
    if (r > maxR && r > 1e-5) {
      return {
        world: { x: (hit.x / r) * maxR, z: (hit.z / r) * maxR },
        effY,
        offsetPx: effOffset,
      };
    }
    return { world: hit, effY, offsetPx: effOffset };
  }

  private hitTestPad(x: number, y: number, zones: TouchZoneHitbox[]): TouchZoneHitbox | null {
    // Check explicit safe-area pads first
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      if (!z) continue;
      if (x >= z.left && x <= z.right && y >= z.top && y <= z.bottom) {
        return z;
      }
    }
    return null;
  }

  private hitTestDirectHammer(
    x: number,
    y: number,
    metrics: ProjectedBasinMetrics,
    screenToWater: ScreenToWaterFn,
  ): HammerCorner | null {
    if (this.isPortrait) return null;
    const rawWater = screenToWater(x, y);
    if (rawWater && Math.hypot(rawWater.x, rawWater.z) <= DIRECT_HAMMER_MIN_RADIUS_M) {
      return null; // Never hijack open water inside r <= 5.45 m!
    }

    const corners: readonly HammerCorner[] = ['NW', 'NE', 'SW', 'SE'];
    let best: HammerCorner | null = null;
    let bestD = DIRECT_HAMMER_MAX_PX;
    for (let i = 0; i < corners.length; i++) {
      const c = corners[i]!;
      const pos = metrics.hammerScreenPos[c];
      if (!pos || !pos.visible) continue;
      const d = Math.hypot(x - pos.x, y - pos.y);
      if (d <= bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  private hasActiveLinearAim(): boolean {
    for (const p of this.pointers.values()) {
      if (p.role === 'VORTEX_LINEAR_AIM') return true;
    }
    return false;
  }

  private triggerHammerCorner(corner: HammerCorner, timeMs: number): void {
    this.queuedHammers.push(corner);
    if (this.lastHammerTap && this.lastHammerTap.corner !== corner) {
      const dt = timeMs - this.lastHammerTap.timeMs;
      if (dt <= SLIDE_CHORD_WINDOW_MS && isOpposingCorner(this.lastHammerTap.corner, corner)) {
        // Check 2x opposing-pair double-tap inside 260 ms -> Cathedral Ring!
        if (timeMs - this.lastOpposingPairTimeMs <= DIAGONAL_DOUBLE_TAP_MS) {
          this.queuedCathedralRing = true;
          this.lastOpposingPairTimeMs = -10000;
        } else {
          this.lastOpposingPairTimeMs = timeMs;
        }
      }
    }
    this.lastHammerTap = { corner, timeMs };
  }

  /** Handle pointerdown event from DOM or headless test harness. */
  onPointerDown(
    sample: TouchPointerSample,
    zones: TouchZoneHitbox[],
    metrics: ProjectedBasinMetrics,
    screenToWater: ScreenToWaterFn,
  ): PointerRole {
    if (sample.pointerType === 'touch') {
      this.lastTouchMs = sample.timeMs;
    }

    // >= 5-pointer OS gesture storm cleanup
    if (this.pointers.size + 1 >= MAX_ACTIVE_POINTERS_STORM) {
      this.resetAll();
      return 'IGNORED';
    }

    // Classify safe-area pads first
    const pad = this.hitTestPad(sample.x, sample.y, zones);
    let role: PointerRole = 'STYLUS_GLIDE_CHARGE';
    let activeCorner: HammerCorner | null = null;
    let studyPreset: 1 | 2 | 3 | null = null;

    if (pad) {
      if (isHammerCorner(pad.id)) {
        role = 'RIM_HAMMER';
        activeCorner = pad.id;
        this.triggerHammerCorner(pad.id, sample.timeMs);
      } else if (pad.id === 'BRIDGE_ALL' || pad.id === 'CATHEDRAL_SEAL') {
        role = pad.id;
        this.queuedCathedralRing = true;
      } else if (pad.id === 'OIL') {
        role = 'OIL_TRIGGER';
      } else if (pad.id === 'VAC') {
        role = 'VACUUM_SEAL_PRESS';
      } else if (pad.id === 'STUDY_1') {
        role = 'STUDY_PRESET';
        studyPreset = 1;
        this.queuedStudyPreset = 1;
      } else if (pad.id === 'STUDY_2') {
        role = 'STUDY_PRESET';
        studyPreset = 2;
        this.queuedStudyPreset = 2;
      } else if (pad.id === 'STUDY_3') {
        role = 'STUDY_PRESET';
        studyPreset = 3;
        this.queuedStudyPreset = 3;
      }
    } else {
      const directCorner = this.hitTestDirectHammer(sample.x, sample.y, metrics, screenToWater);
      if (directCorner) {
        role = 'RIM_HAMMER';
        activeCorner = directCorner;
        this.triggerHammerCorner(directCorner, sample.timeMs);
      } else if (this.hasActiveLinearAim()) {
        // Aim-protection rule: ignore extra open-water pointerdown during VORTEX_LINEAR_AIM
        role = 'IGNORED';
      } else if (this.vortexModifierMode && sample.pointerType === 'touch') {
        role = 'VORTEX_SWIRL_CHARGE';
      } else {
        role = 'STYLUS_GLIDE_CHARGE';
      }
    }

    const ptr: TrackedPointer = {
      id: sample.pointerId,
      pointerType: sample.pointerType,
      role,
      x: sample.x,
      y: sample.y,
      startX: sample.x,
      startY: sample.y,
      startTimeMs: sample.timeMs,
      lastX: sample.x,
      lastY: sample.y,
      lastTimeMs: sample.timeMs,
      vx: 0,
      vy: 0,
      activeCorner,
      lastCornerTimeMs: sample.timeMs,
      studyPreset,
      path: [{ x: sample.x, y: sample.y, t: sample.timeMs }],
      signedThetaAccum: 0,
      peakAbsTheta: 0,
      swirlRate: 0,
      swirlCenter: null,
      vortexAimDir: null,
      prevEffectiveOffset: null,
      prevRawY: null,
    };

    if (role === 'STYLUS_GLIDE_CHARGE' || role === 'VORTEX_SWIRL_CHARGE') {
      const resolved = this.resolveWaterPoint(ptr, screenToWater, metrics);
      if (resolved) {
        this.lastStylusWorld = resolved.world;
        if (role === 'VORTEX_SWIRL_CHARGE') {
          ptr.swirlCenter = resolved.world;
        }
      }
    }

    this.pointers.set(sample.pointerId, ptr);
    this.updatePinchBaseline();
    return role;
  }

  private getOpenWaterPointers(): TrackedPointer[] {
    const out: TrackedPointer[] = [];
    for (const p of this.pointers.values()) {
      if (
        p.role === 'STYLUS_GLIDE_CHARGE' ||
        p.role === 'VORTEX_SWIRL_CHARGE'
      ) {
        out.push(p);
      }
    }
    return out;
  }

  private updatePinchBaseline(): void {
    const water = this.getOpenWaterPointers();
    if (water.length !== 2) {
      this.pinchPairKey = null;
      return;
    }
    const a = water[0]!;
    const b = water[1]!;
    const key = a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
    if (key !== this.pinchPairKey) {
      this.pinchPairKey = key;
      this.pinchStartSpan = Math.hypot(b.x - a.x, b.y - a.y);
      this.pinchStartTimeMs = Math.max(a.lastTimeMs, b.lastTimeMs);
    }
  }

  private checkPinchVacuum(timeMs: number, screenToWater: ScreenToWaterFn): boolean {
    const water = this.getOpenWaterPointers();
    if (water.length !== 2) return false;
    const a = water[0]!;
    const b = water[1]!;

    if (
      this.pinchStartSpan < PINCH_MIN_SPAN_PX ||
      this.pinchStartSpan > PINCH_MAX_SPAN_PX
    ) {
      return false;
    }

    const dtMs = timeMs - this.pinchStartTimeMs;
    if (dtMs <= 0 || dtMs > PINCH_WINDOW_MS) {
      return false;
    }

    const curSpan = Math.hypot(b.x - a.x, b.y - a.y);
    const deltaSpan = curSpan - this.pinchStartSpan;
    if (deltaSpan > PINCH_DELTA_SPAN_PX) return false;

    const vPinch = deltaSpan / (dtMs / 1000);
    if (vPinch > -PINCH_MIN_CLOSING_SPEED_PX_S) return false;

    // Opposing inward radial velocity gate: BOTH pointers must move inward >= 35 px/s!
    const midX = (a.x + b.x) * 0.5;
    const midY = (a.y + b.y) * 0.5;

    const adx = midX - a.x;
    const ady = midY - a.y;
    const aLen = Math.hypot(adx, ady);
    const bdx = midX - b.x;
    const bdy = midY - b.y;
    const bLen = Math.hypot(bdx, bdy);
    if (aLen < 1 || bLen < 1) return false;

    const aInward = (a.vx * adx + a.vy * ady) / aLen;
    const bInward = (b.vx * bdx + b.vy * bdy) / bLen;

    if (aInward < PINCH_MIN_FINGER_INWARD_PX_S || bInward < PINCH_MIN_FINGER_INWARD_PX_S) {
      return false;
    }

    // Fire PINCH_VACUUM and immediately tag BOTH pointers PINCH_DRAIN!
    const targetWorld = screenToWater(midX, midY) ?? this.lastStylusWorld;
    const maxR = WORLD_CONSTANTS.STYLUS_MAX_RADIUS;
    const tr = Math.hypot(targetWorld.x, targetWorld.z);
    this.queuedVacuum = true;
    this.queuedVacuumTarget =
      tr > maxR && tr > 1e-5
        ? { x: (targetWorld.x / tr) * maxR, z: (targetWorld.z / tr) * maxR }
        : { x: targetWorld.x, z: targetWorld.z };

    a.role = 'PINCH_DRAIN';
    b.role = 'PINCH_DRAIN';
    this.pinchPairKey = null;
    return true;
  }

  private updateSwirlAndAim(
    ptr: TrackedPointer,
    metrics: ProjectedBasinMetrics,
    screenToWater: ScreenToWaterFn,
  ): void {
    // Trim path to rolling 480 ms window
    const cutoff = ptr.lastTimeMs - SWIRL_WINDOW_MS;
    while (ptr.path.length > 0 && (ptr.path[0]?.t ?? Infinity) < cutoff) {
      ptr.path.shift();
    }

    if (ptr.path.length < 3) return;

    // Compute rolling centroid & bounding box (for 2D non-collinearity check)
    let cx = 0;
    let cy = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < ptr.path.length; i++) {
      const s = ptr.path[i]!;
      cx += s.x;
      cy += s.y;
      if (s.x < minX) minX = s.x;
      if (s.x > maxX) maxX = s.x;
      if (s.y < minY) minY = s.y;
      if (s.y > maxY) maxY = s.y;
    }
    cx /= ptr.path.length;
    cy /= ptr.path.length;

    const spanX = maxX - minX;
    const spanY = maxY - minY;
    const majorSpan = Math.max(spanX, spanY);
    const minorSpan = Math.min(spanX, spanY);
    const aspect2D = majorSpan > 1 ? minorSpan / majorSpan : 0;

    // Compute signed unwrapped tangent turning angle (rotation-center-invariant!)
    // A 120° arc always yields ~120°, a 200° arc yields ~200°, and collinear zig-zags cancel out.
    let signedTheta = 0;
    let prevSegAngle: number | null = null;
    let lastValid = ptr.path[0]!;
    let rSum = 0;
    let rCount = 0;

    for (let i = 0; i < ptr.path.length; i++) {
      const s = ptr.path[i]!;
      rSum += Math.hypot(s.x - cx, s.y - cy);
      rCount += 1;
      if (i === 0) continue;
      const dx = s.x - lastValid.x;
      const dy = s.y - lastValid.y;
      const segLen = Math.hypot(dx, dy);
      if (segLen < SWIRL_MIN_SEG_PX) continue;

      const segAngle = Math.atan2(dy, dx);
      if (prevSegAngle !== null) {
        const dTheta = normalizeAngleDiff(segAngle - prevSegAngle);
        // Ignore sharp ~180° back-and-forth reversals (zig-zag scrub cancellation)
        if (Math.abs(dTheta) < (145 * Math.PI) / 180) {
          signedTheta += dTheta;
        }
      }
      prevSegAngle = segAngle;
      lastValid = s;
    }

    // Approximate true circle radius from arc span & angle (robust even on 160°–200° partial arcs)
    const rCentroid = rCount > 0 ? rSum / rCount : 0;
    const rRadiusEst = majorSpan > 4 ? majorSpan * 0.5 : rCentroid;
    const basinDiam = Math.max(80, metrics.diameterPx || metrics.heightPx);
    const rMin = 0.06 * basinDiam;
    const rMax = 0.30 * basinDiam;

    const absTheta = Math.abs(signedTheta);
    // Only record curvature when path actually encloses 2D area (rejects 1D zig-zag lines)
    if (aspect2D >= 0.22) {
      ptr.signedThetaAccum = signedTheta;
      if (absTheta > ptr.peakAbsTheta) {
        ptr.peakAbsTheta = absTheta;
      }
    } else {
      ptr.signedThetaAccum = 0;
    }

    // Swirl lock check: |ΣΔθ| >= 160° inside 480 ms with basin-relative radius
    if (ptr.role === 'STYLUS_GLIDE_CHARGE') {
      if (
        aspect2D >= 0.22 &&
        absTheta >= SWIRL_LOCK_RAD &&
        rRadiusEst >= rMin &&
        rRadiusEst <= rMax
      ) {
        ptr.role = 'VORTEX_SWIRL_CHARGE';
        ptr.swirlRate = Math.max(2.6, (absTheta / (SWIRL_WINDOW_MS / 1000)) * 0.9);
        const centerWorld = screenToWater(cx, cy) ?? this.lastStylusWorld;
        ptr.swirlCenter = { x: centerWorld.x, z: centerWorld.z };
        ptr.path = [{ x: ptr.x, y: ptr.y, t: ptr.lastTimeMs }];
      }
      return;
    }

    // Linear-aim exit check from VORTEX_SWIRL_CHARGE
    if (ptr.role === 'VORTEX_SWIRL_CHARGE') {
      ptr.swirlRate = Math.max(1.8, (absTheta / (SWIRL_WINDOW_MS / 1000)) * 0.85);
      if (ptr.path.length < 3) return;

      const recentCutoff = ptr.lastTimeMs - LINEAR_EXIT_WINDOW_MS;
      let anchorIdx = 0;
      for (let i = ptr.path.length - 1; i >= 0; i--) {
        anchorIdx = i;
        if (ptr.path[i]!.t <= recentCutoff) break;
      }
      const anchor = ptr.path[anchorIdx]!;
      const disp = Math.hypot(ptr.x - anchor.x, ptr.y - anchor.y);

      // Compute arc length along recent window to measure true straightness (chord / arc)
      let arcLen = 0;
      for (let i = anchorIdx + 1; i < ptr.path.length; i++) {
        const pPrev = ptr.path[i - 1]!;
        const pCur = ptr.path[i]!;
        arcLen += Math.hypot(pCur.x - pPrev.x, pCur.y - pPrev.y);
      }
      const straightness = arcLen > 1 ? disp / arcLen : 0;

      // Measure path curvature κ = |turnAngle| / segLen over last 3 spaced points
      let curvature = Infinity;
      const len = ptr.path.length;
      const p0 = ptr.path[len - 3]!;
      const p1 = ptr.path[len - 2]!;
      const p2 = ptr.path[len - 1]!;
      const d1x = p1.x - p0.x;
      const d1y = p1.y - p0.y;
      const d2x = p2.x - p1.x;
      const d2y = p2.y - p1.y;
      const l1 = Math.hypot(d1x, d1y);
      const l2 = Math.hypot(d2x, d2y);
      if (l1 >= 3 && l2 >= 3) {
        const turn = Math.abs(normalizeAngleDiff(Math.atan2(d2y, d2x) - Math.atan2(d1y, d1x)));
        curvature = turn / Math.max(1, (l1 + l2) * 0.5);
      }

      if (
        (curvature < LINEAR_EXIT_KAPPA && disp >= 10) ||
        (disp >= LINEAR_EXIT_DISP_PX && straightness >= 0.92)
      ) {
        ptr.role = 'VORTEX_LINEAR_AIM';
        const aimDir = this.computeSmoothedWorldAim(ptr, screenToWater);
        if (aimDir) ptr.vortexAimDir = aimDir;
      }
      return;
    }

    if (ptr.role === 'VORTEX_LINEAR_AIM') {
      const aimDir = this.computeSmoothedWorldAim(ptr, screenToWater);
      if (aimDir) ptr.vortexAimDir = aimDir;
    }
  }

  private computeSmoothedWorldAim(ptr: TrackedPointer, screenToWater: ScreenToWaterFn): Vec2 | null {
    const cutoff = ptr.lastTimeMs - AIM_SMOOTH_WINDOW_MS;
    let start = ptr.path[0] ?? { x: ptr.startX, y: ptr.startY, t: ptr.startTimeMs };
    for (let i = ptr.path.length - 1; i >= 0; i--) {
      const s = ptr.path[i]!;
      start = s;
      if (s.t <= cutoff) break;
    }
    const w0 = screenToWater(start.x, start.y);
    const w1 = screenToWater(ptr.x, ptr.y);
    if (!w0 || !w1) return ptr.vortexAimDir;
    const dx = w1.x - w0.x;
    const dz = w1.z - w0.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) return ptr.vortexAimDir;
    return { x: dx / len, z: dz / len };
  }

  /** Handle pointermove event from DOM or headless test harness. */
  onPointerMove(
    sample: TouchPointerSample,
    zones: TouchZoneHitbox[],
    metrics: ProjectedBasinMetrics,
    screenToWater: ScreenToWaterFn,
  ): void {
    const ptr = this.pointers.get(sample.pointerId);
    if (!ptr) return;
    if (sample.pointerType === 'touch') {
      this.lastTouchMs = sample.timeMs;
    }

    const dtS = Math.max(0.001, (sample.timeMs - ptr.lastTimeMs) / 1000);
    ptr.vx = (sample.x - ptr.lastX) / dtS;
    ptr.vy = (sample.y - ptr.lastY) / dtS;
    ptr.lastX = ptr.x;
    ptr.lastY = ptr.y;
    ptr.x = sample.x;
    ptr.y = sample.y;
    ptr.lastTimeMs = sample.timeMs;

    if (ptr.role === 'PINCH_DRAIN' || ptr.role === 'IGNORED') {
      return;
    }

    // Slide-chord across adjacent rim hammer pads within <= 110 ms
    if (ptr.role === 'RIM_HAMMER' && ptr.activeCorner) {
      const pad = this.hitTestPad(sample.x, sample.y, zones);
      if (pad && isHammerCorner(pad.id) && pad.id !== ptr.activeCorner) {
        if (
          isAdjacentCorner(ptr.activeCorner, pad.id) &&
          sample.timeMs - ptr.lastCornerTimeMs <= SLIDE_CHORD_WINDOW_MS
        ) {
          this.triggerHammerCorner(pad.id, sample.timeMs);
          ptr.activeCorner = pad.id;
          ptr.lastCornerTimeMs = sample.timeMs;
        }
      }
      return;
    }

    if (
      ptr.role === 'STYLUS_GLIDE_CHARGE' ||
      ptr.role === 'VORTEX_SWIRL_CHARGE' ||
      ptr.role === 'VORTEX_LINEAR_AIM'
    ) {
      ptr.path.push({ x: sample.x, y: sample.y, t: sample.timeMs });
      const resolved = this.resolveWaterPoint(ptr, screenToWater, metrics);
      if (resolved) {
        this.lastStylusWorld = resolved.world;
      }

      // Check two-finger opposing inward pinch first
      if (this.checkPinchVacuum(sample.timeMs, screenToWater)) {
        return;
      }

      // Single-pointer swirl/aim disambiguation
      if (this.getOpenWaterPointers().length <= 1 || ptr.role === 'VORTEX_LINEAR_AIM') {
        this.updateSwirlAndAim(ptr, metrics, screenToWater);
      }
    }
  }

  /** Handle pointerup event from DOM or headless test harness. */
  onPointerUp(
    sample: TouchPointerSample,
    metrics: ProjectedBasinMetrics,
    screenToWater: ScreenToWaterFn,
  ): void {
    const ptr = this.pointers.get(sample.pointerId);
    if (!ptr) return;
    if (sample.pointerType === 'touch') {
      this.lastTouchMs = sample.timeMs;
    }

    this.pointers.delete(sample.pointerId);
    this.updatePinchBaseline();

    if (ptr.role === 'PINCH_DRAIN' || ptr.role === 'IGNORED') {
      return; // Drains silently: zero phantom plunge or vortex!
    }

    const holdSec = Math.max(0, (sample.timeMs - ptr.startTimeMs) / 1000);

    if (ptr.role === 'OIL_TRIGGER') {
      if (sample.timeMs - ptr.startTimeMs < OIL_HOLD_THRESHOLD_MS) {
        this.queuedOverdriveToggle = true;
      }
      return;
    }

    if (ptr.role === 'VACUUM_SEAL_PRESS') {
      this.queuedVacuum = true;
      this.queuedVacuumTarget = { ...this.lastStylusWorld };
      return;
    }

    if (ptr.role === 'VORTEX_SWIRL_CHARGE') {
      // Un-aimed lift spawns stationary ~2.0 s foaming vortex
      this.queuedVortexRelease = { stationary: true, aimDir: null };
      return;
    }

    if (ptr.role === 'VORTEX_LINEAR_AIM') {
      this.queuedVortexRelease = {
        stationary: false,
        aimDir: ptr.vortexAimDir ?? this.computeSmoothedWorldAim(ptr, screenToWater),
      };
      return;
    }

    if (ptr.role === 'STYLUS_GLIDE_CHARGE') {
      const resolved = this.resolveWaterPoint(ptr, screenToWater, metrics);
      const worldPos = resolved?.world ?? this.lastStylusWorld;
      this.lastStylusWorld = worldPos;

      // Anti-bomb failed-swirl rule: 90°–159° cumulative curvature aborts to 0.08 s soft ripple
      const softAbort = ptr.peakAbsTheta >= SWIRL_ABORT_RAD && ptr.peakAbsTheta < SWIRL_LOCK_RAD;
      this.queuedPlungeRelease = {
        holdTime: softAbort ? WORLD_CONSTANTS.PLUNGE_HOLD_MIN : holdSec,
        softAbort,
        worldPos,
      };
    }
  }

  /** Handle pointercancel / lostpointercapture interrupt cleanly. */
  onPointerCancel(pointerId: number): void {
    if (this.pointers.has(pointerId)) {
      this.resetAll();
    }
  }

  /** Drain queued discrete triggers and active continuous state into a unified InputFrame. */
  sampleFrame(nowMs: number, device: InputDeviceKind): InputFrame {
    const frame = createEmptyInputFrame(device);
    frame.stylusX = this.lastStylusWorld.x;
    frame.stylusZ = this.lastStylusWorld.z;

    // Drain hammer & cathedral triggers
    if (this.queuedHammers.length > 0) {
      frame.hammersTriggered = this.queuedHammers.slice();
      this.queuedHammers.length = 0;
    }
    if (this.queuedCathedralRing) {
      frame.cathedralRingTrigger = true;
      this.queuedCathedralRing = false;
    }

    // Drain vacuum trigger
    if (this.queuedVacuum) {
      frame.vacuumTrigger = true;
      frame.vacuumTarget = this.queuedVacuumTarget;
      this.queuedVacuum = false;
      this.queuedVacuumTarget = null;
    }

    // Drain overdrive toggle
    if (this.queuedOverdriveToggle) {
      frame.overdriveToggle = true;
      this.queuedOverdriveToggle = false;
    }

    // Drain study harmonic preset
    if (this.queuedStudyPreset !== null) {
      frame.studyHarmonicPreset = this.queuedStudyPreset;
      this.queuedStudyPreset = null;
    }

    // Drain plunge release
    if (this.queuedPlungeRelease) {
      const rel = this.queuedPlungeRelease;
      this.queuedPlungeRelease = null;
      frame.stylusX = rel.worldPos.x;
      frame.stylusZ = rel.worldPos.z;
      frame.stylusActive = true;
      frame.plungeRelease = true;
      frame.plungeSoftAbort = rel.softAbort;
      const clampedHold = Math.max(
        WORLD_CONSTANTS.PLUNGE_HOLD_MIN,
        Math.min(WORLD_CONSTANTS.PLUNGE_HOLD_MAX, rel.holdTime),
      );
      frame.plungeHoldTime = clampedHold;
      frame.plungeChargeNorm = rel.softAbort
        ? 0
        : (clampedHold - WORLD_CONSTANTS.PLUNGE_HOLD_MIN) /
          (WORLD_CONSTANTS.PLUNGE_HOLD_MAX - WORLD_CONSTANTS.PLUNGE_HOLD_MIN);
    }

    // Drain vortex release
    if (this.queuedVortexRelease) {
      frame.vortexRelease = true;
      frame.vortexReleaseStationary = this.queuedVortexRelease.stationary;
      frame.vortexAimDir = this.queuedVortexRelease.aimDir;
      this.queuedVortexRelease = null;
    }

    // Sample continuous active pointers
    let feedbackActive = false;
    let feedbackX = this.lastFeedbackScreen.x;
    let feedbackY = this.lastFeedbackScreen.y;
    let feedbackCharge = 0;
    let feedbackVortex = false;

    for (const p of this.pointers.values()) {
      if (p.role === 'OIL_TRIGGER') {
        if (nowMs - p.startTimeMs >= OIL_HOLD_THRESHOLD_MS) {
          frame.overdriveHold = true;
        }
      } else if (p.role === 'STYLUS_GLIDE_CHARGE') {
        const holdSec = Math.max(0, (nowMs - p.startTimeMs) / 1000);
        const clamped = Math.max(
          WORLD_CONSTANTS.PLUNGE_HOLD_MIN,
          Math.min(WORLD_CONSTANTS.PLUNGE_HOLD_MAX, holdSec),
        );
        const norm =
          (clamped - WORLD_CONSTANTS.PLUNGE_HOLD_MIN) /
          (WORLD_CONSTANTS.PLUNGE_HOLD_MAX - WORLD_CONSTANTS.PLUNGE_HOLD_MIN);
        frame.stylusActive = true;
        frame.plungeHolding = true;
        frame.plungeHoldTime = clamped;
        frame.plungeChargeNorm = norm;

        feedbackActive = true;
        feedbackX = p.x;
        feedbackY = p.y;
        feedbackCharge = norm;
      } else if (p.role === 'VORTEX_SWIRL_CHARGE' || p.role === 'VORTEX_LINEAR_AIM') {
        frame.stylusActive = true;
        frame.vortexActive = true;
        frame.vortexSwirlRate = p.role === 'VORTEX_SWIRL_CHARGE' ? p.swirlRate : 0;
        frame.vortexCenter = p.swirlCenter ?? { ...this.lastStylusWorld };
        frame.vortexAimDir = p.role === 'VORTEX_LINEAR_AIM' ? p.vortexAimDir : null;

        feedbackActive = true;
        feedbackX = p.x;
        feedbackY = p.y;
        feedbackVortex = true;
      }
    }

    this.lastFeedbackScreen = {
      x: feedbackX,
      y: feedbackY,
      active: feedbackActive,
      chargeNorm: feedbackCharge,
      vortexLocked: feedbackVortex,
    };

    return frame;
  }
}
