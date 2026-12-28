import { describe, expect, it } from 'vitest';
import type { ProjectedBasinMetrics, TouchZoneHitbox } from '../contracts';
import {
  computeOcclusionOffsetPx,
  computeResponsiveCameraProfile,
  TouchGestureFSM,
} from '../controls/touchGestures';
import { createInitialBells } from '../sim/bells';
import { WORLD_CONSTANTS } from '../sim/types';

function makeLandscapeMetrics(): ProjectedBasinMetrics {
  return {
    centerX: 422,
    centerY: 205,
    northY: 85,
    southY: 325,
    diameterPx: 240,
    heightPx: 240,
    hammerScreenPos: {
      NW: { x: 250, y: 120, visible: true },
      NE: { x: 594, y: 120, visible: true },
      SW: { x: 250, y: 290, visible: true },
      SE: { x: 594, y: 290, visible: true },
    },
    bellScreenPos: [],
  };
}

function makePortraitMetrics(): ProjectedBasinMetrics {
  return {
    centerX: 195,
    centerY: 340,
    northY: 200,
    southY: 480,
    diameterPx: 280,
    heightPx: 280,
    hammerScreenPos: {
      NW: { x: 80, y: 260, visible: true },
      NE: { x: 310, y: 260, visible: true },
      SW: { x: 80, y: 420, visible: true },
      SE: { x: 310, y: 420, visible: true },
    },
    bellScreenPos: [],
  };
}

function makePads(): TouchZoneHitbox[] {
  const pad = (
    id: TouchZoneHitbox['id'],
    cx: number,
    cy: number,
    r = 28,
  ): TouchZoneHitbox => ({
    id,
    left: cx - r,
    right: cx + r,
    top: cy - r,
    bottom: cy + r,
    cx,
    cy,
    radius: r,
  });
  return [
    pad('NW', 70, 120),
    pad('SW', 70, 220),
    pad('NE', 774, 120),
    pad('SE', 774, 220),
    pad('BRIDGE_ALL', 110, 170, 20),
    pad('CATHEDRAL_SEAL', 734, 170, 20),
    pad('OIL', 150, 310, 24),
    pad('VAC', 694, 310, 24),
  ];
}

const screenToWater = (sx: number, sy: number) => ({
  x: (sx - 422) / 38,
  z: (sy - 205) / 38,
});

describe('TouchGestureFSM — all 11 v1.1 spec verification cases', () => {
  it('1. isolates 2-hammer pad chords from PINCH_VACUUM and emits vacuumTarget midpoint on real pinch', () => {
    const fsm = new TouchGestureFSM();
    const zones = makePads();
    const metrics = makeLandscapeMetrics();

    // Simultaneous NW + NE pad taps -> chord, never vacuum
    fsm.onPointerDown({ pointerId: 1, pointerType: 'touch', x: 70, y: 120, timeMs: 0 }, zones, metrics, screenToWater);
    fsm.onPointerDown({ pointerId: 2, pointerType: 'touch', x: 774, y: 120, timeMs: 12 }, zones, metrics, screenToWater);
    const chordFrame = fsm.sampleFrame(20, 'touch');
    expect(chordFrame.hammersTriggered).toContain('NW');
    expect(chordFrame.hammersTriggered).toContain('NE');
    expect(chordFrame.vacuumTrigger).toBe(false);

    fsm.onPointerUp({ pointerId: 1, pointerType: 'touch', x: 70, y: 120, timeMs: 60 }, metrics, screenToWater);
    fsm.onPointerUp({ pointerId: 2, pointerType: 'touch', x: 774, y: 120, timeMs: 60 }, metrics, screenToWater);

    // Valid two-finger inward pinch on open water (span 160 -> 100 px in 150 ms)
    fsm.onPointerDown({ pointerId: 10, pointerType: 'touch', x: 342, y: 205, timeMs: 200 }, zones, metrics, screenToWater);
    fsm.onPointerDown({ pointerId: 11, pointerType: 'touch', x: 502, y: 205, timeMs: 200 }, zones, metrics, screenToWater);
    fsm.onPointerMove({ pointerId: 10, pointerType: 'touch', x: 372, y: 205, timeMs: 350 }, zones, metrics, screenToWater);
    fsm.onPointerMove({ pointerId: 11, pointerType: 'touch', x: 472, y: 205, timeMs: 350 }, zones, metrics, screenToWater);

    const vacFrame = fsm.sampleFrame(355, 'touch');
    expect(vacFrame.vacuumTrigger).toBe(true);
    expect(vacFrame.vacuumTarget).not.toBeNull();
    expect(vacFrame.vacuumTarget!.x).toBeCloseTo(0, 2);
    expect(vacFrame.vacuumTarget!.z).toBeCloseTo(0, 2);
  });

  it('2. rejects opposing-velocity pinch when one thumb is stationary', () => {
    const fsm = new TouchGestureFSM();
    const zones = makePads();
    const metrics = makeLandscapeMetrics();

    fsm.onPointerDown({ pointerId: 1, pointerType: 'touch', x: 342, y: 205, timeMs: 0 }, zones, metrics, screenToWater);
    fsm.onPointerDown({ pointerId: 2, pointerType: 'touch', x: 502, y: 205, timeMs: 0 }, zones, metrics, screenToWater);
    // Thumb 1 stays stationary (v=0), stylus 2 slides strongly inward
    fsm.onPointerMove({ pointerId: 1, pointerType: 'touch', x: 342, y: 205, timeMs: 140 }, zones, metrics, screenToWater);
    fsm.onPointerMove({ pointerId: 2, pointerType: 'touch', x: 442, y: 205, timeMs: 140 }, zones, metrics, screenToWater);

    const frame = fsm.sampleFrame(150, 'touch');
    expect(frame.vacuumTrigger).toBe(false);
  });

  it('3. enforces PINCH_DRAIN early-lift safety (zero phantom plunge or vortex)', () => {
    const fsm = new TouchGestureFSM();
    const zones = makePads();
    const metrics = makeLandscapeMetrics();

    fsm.onPointerDown({ pointerId: 1, pointerType: 'touch', x: 342, y: 205, timeMs: 0 }, zones, metrics, screenToWater);
    fsm.onPointerDown({ pointerId: 2, pointerType: 'touch', x: 502, y: 205, timeMs: 0 }, zones, metrics, screenToWater);
    fsm.onPointerMove({ pointerId: 1, pointerType: 'touch', x: 375, y: 205, timeMs: 150 }, zones, metrics, screenToWater);
    fsm.onPointerMove({ pointerId: 2, pointerType: 'touch', x: 469, y: 205, timeMs: 150 }, zones, metrics, screenToWater);
    expect(fsm.getActiveRole(1)).toBe('PINCH_DRAIN');
    expect(fsm.getActiveRole(2)).toBe('PINCH_DRAIN');

    // Lift finger 1 first, then finger 2
    fsm.onPointerUp({ pointerId: 1, pointerType: 'touch', x: 375, y: 205, timeMs: 180 }, metrics, screenToWater);
    fsm.onPointerUp({ pointerId: 2, pointerType: 'touch', x: 469, y: 205, timeMs: 260 }, metrics, screenToWater);

    const drained = fsm.sampleFrame(270, 'touch');
    expect(drained.vacuumTrigger).toBe(true);
    expect(drained.plungeRelease).toBe(false);
    expect(drained.vortexRelease).toBe(false);
    expect(fsm.getActivePointerCount()).toBe(0);
  });

  it('4. rejects horizontal zig-zag scrubbing and locks genuine 160° signed swirl inside 480 ms', () => {
    const fsm = new TouchGestureFSM();
    const zones = makePads();
    const metrics = makeLandscapeMetrics();

    // Back-and-forth zig-zag scrubbing
    fsm.onPointerDown({ pointerId: 1, pointerType: 'touch', x: 422, y: 205, timeMs: 0 }, zones, metrics, screenToWater);
    for (let i = 1; i <= 10; i++) {
      const x = 422 + (i % 2 === 0 ? -35 : 35);
      fsm.onPointerMove({ pointerId: 1, pointerType: 'touch', x, y: 205, timeMs: i * 35 }, zones, metrics, screenToWater);
    }
    expect(fsm.getActiveRole(1)).toBe('STYLUS_GLIDE_CHARGE');
    fsm.onPointerUp({ pointerId: 1, pointerType: 'touch', x: 422, y: 205, timeMs: 360 }, metrics, screenToWater);
    fsm.sampleFrame(365, 'touch');

    // Genuine 180° circular swirl around radius 35 px (inside [0.06, 0.30] * 240 = [14.4, 72])
    const cx = 422;
    const cy = 205;
    const r = 35;
    fsm.onPointerDown({ pointerId: 2, pointerType: 'touch', x: cx + r, y: cy, timeMs: 500 }, zones, metrics, screenToWater);
    for (let i = 1; i <= 10; i++) {
      const ang = ((i * 20) * Math.PI) / 180; // 200° total
      fsm.onPointerMove(
        { pointerId: 2, pointerType: 'touch', x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r, timeMs: 500 + i * 30 },
        zones,
        metrics,
        screenToWater,
      );
    }
    expect(fsm.getActiveRole(2)).toBe('VORTEX_SWIRL_CHARGE');
  });

  it('5. promotes 70 px thumb-pivot swirl cleanly to VORTEX_LINEAR_AIM and ignores extra open-water pointers', () => {
    const fsm = new TouchGestureFSM();
    const zones = makePads();
    const metrics = makeLandscapeMetrics();

    const cx = 422;
    const cy = 220;
    const r = 35; // 70 px diameter thumb-pivot arc
    fsm.onPointerDown({ pointerId: 1, pointerType: 'touch', x: cx + r, y: cy, timeMs: 0 }, zones, metrics, screenToWater);
    for (let i = 1; i <= 10; i++) {
      const ang = ((i * 20) * Math.PI) / 180;
      fsm.onPointerMove(
        { pointerId: 1, pointerType: 'touch', x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r, timeMs: i * 25 },
        zones,
        metrics,
        screenToWater,
      );
    }
    expect(fsm.getActiveRole(1)).toBe('VORTEX_SWIRL_CHARGE');

    // Pull straight north (>= 18 px in <= 100 ms)
    const lastAng = (200 * Math.PI) / 180;
    const lx = cx + Math.cos(lastAng) * r;
    const ly = cy + Math.sin(lastAng) * r;
    fsm.onPointerMove({ pointerId: 1, pointerType: 'touch', x: lx, y: ly - 15, timeMs: 280 }, zones, metrics, screenToWater);
    fsm.onPointerMove({ pointerId: 1, pointerType: 'touch', x: lx, y: ly - 35, timeMs: 310 }, zones, metrics, screenToWater);
    expect(fsm.getActiveRole(1)).toBe('VORTEX_LINEAR_AIM');

    // Extra open-water palm brush must be IGNORED
    const extraRole = fsm.onPointerDown({ pointerId: 9, pointerType: 'touch', x: 460, y: 210, timeMs: 320 }, zones, metrics, screenToWater);
    expect(extraRole).toBe('IGNORED');
    expect(fsm.getActiveRole(1)).toBe('VORTEX_LINEAR_AIM');

    fsm.onPointerUp({ pointerId: 1, pointerType: 'touch', x: lx, y: ly - 40, timeMs: 340 }, metrics, screenToWater);
    const frame = fsm.sampleFrame(345, 'touch');
    expect(frame.vortexRelease).toBe(true);
    expect(frame.vortexReleaseStationary).toBe(false);
    expect(frame.vortexAimDir).not.toBeNull();
  });

  it('6. aborts failed swirl (90°–159°) to soft 0.08 s ripple and releases un-aimed swirl as stationary vortex', () => {
    const fsm = new TouchGestureFSM();
    const zones = makePads();
    const metrics = makeLandscapeMetrics();

    // 120° arc (inside 90°–159° abort zone)
    const cx = 422;
    const cy = 205;
    const r = 35;
    fsm.onPointerDown({ pointerId: 1, pointerType: 'touch', x: cx + r, y: cy, timeMs: 0 }, zones, metrics, screenToWater);
    for (let i = 1; i <= 6; i++) {
      const ang = ((i * 20) * Math.PI) / 180; // 120° total
      fsm.onPointerMove(
        { pointerId: 1, pointerType: 'touch', x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r, timeMs: i * 45 },
        zones,
        metrics,
        screenToWater,
      );
    }
    expect(fsm.getActiveRole(1)).toBe('STYLUS_GLIDE_CHARGE');
    fsm.onPointerUp({ pointerId: 1, pointerType: 'touch', x: cx - 17, y: cy + 30, timeMs: 320 }, metrics, screenToWater);
    const abortFrame = fsm.sampleFrame(325, 'touch');
    expect(abortFrame.plungeRelease).toBe(true);
    expect(abortFrame.plungeSoftAbort).toBe(true);
    expect(abortFrame.plungeHoldTime).toBeCloseTo(0.08, 4);
    expect(abortFrame.plungeChargeNorm).toBe(0);

    // Full 190° swirl lifted without aiming -> stationary vortex
    fsm.onPointerDown({ pointerId: 2, pointerType: 'touch', x: cx + r, y: cy, timeMs: 500 }, zones, metrics, screenToWater);
    for (let i = 1; i <= 10; i++) {
      const ang = ((i * 19) * Math.PI) / 180;
      fsm.onPointerMove(
        { pointerId: 2, pointerType: 'touch', x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r, timeMs: 500 + i * 25 },
        zones,
        metrics,
        screenToWater,
      );
    }
    expect(fsm.getActiveRole(2)).toBe('VORTEX_SWIRL_CHARGE');
    fsm.onPointerUp({ pointerId: 2, pointerType: 'touch', x: cx, y: cy, timeMs: 780 }, metrics, screenToWater);
    const statFrame = fsm.sampleFrame(785, 'touch');
    expect(statFrame.vortexRelease).toBe(true);
    expect(statFrame.vortexReleaseStationary).toBe(true);
  });

  it('7. preserves 1-tap diagonal chords (NW+SE) and fires Cathedral Ring on bridge/seal/double-tap', () => {
    const fsm = new TouchGestureFSM();
    const zones = makePads();
    const metrics = makeLandscapeMetrics();

    // Single diagonal tap NW + SE -> 2-hammer chord, NOT Cathedral Ring
    fsm.onPointerDown({ pointerId: 1, pointerType: 'touch', x: 70, y: 120, timeMs: 0 }, zones, metrics, screenToWater);
    fsm.onPointerDown({ pointerId: 2, pointerType: 'touch', x: 774, y: 220, timeMs: 15 }, zones, metrics, screenToWater);
    const diag = fsm.sampleFrame(20, 'touch');
    expect(diag.hammersTriggered).toEqual(['NW', 'SE']);
    expect(diag.cathedralRingTrigger).toBe(false);
    fsm.onPointerUp({ pointerId: 1, pointerType: 'touch', x: 70, y: 120, timeMs: 40 }, metrics, screenToWater);
    fsm.onPointerUp({ pointerId: 2, pointerType: 'touch', x: 774, y: 220, timeMs: 40 }, metrics, screenToWater);

    // Second diagonal tap inside 260 ms -> Cathedral Ring!
    fsm.onPointerDown({ pointerId: 3, pointerType: 'touch', x: 70, y: 120, timeMs: 150 }, zones, metrics, screenToWater);
    fsm.onPointerDown({ pointerId: 4, pointerType: 'touch', x: 774, y: 220, timeMs: 165 }, zones, metrics, screenToWater);
    const cat = fsm.sampleFrame(170, 'touch');
    expect(cat.cathedralRingTrigger).toBe(true);

    // Cathedral Seal pad also fires directly
    fsm.onPointerDown({ pointerId: 5, pointerType: 'touch', x: 734, y: 170, timeMs: 400 }, zones, metrics, screenToWater);
    expect(fsm.sampleFrame(405, 'touch').cathedralRingTrigger).toBe(true);
  });

  it('8. computes proportional ~11% occlusion offset, Portrait basin-bound t_south easing, and pen=0px', () => {
    const landscape = makeLandscapeMetrics();
    const portrait = makePortraitMetrics();

    // ~11% of 240 px = -26.4 px
    const offMid = computeOcclusionOffsetPx(200, landscape, 0.11, 'touch');
    expect(offMid).toBeCloseTo(-26.4, 2);

    // Pen strictly 0 px
    expect(computeOcclusionOffsetPx(200, portrait, 0.11, 'pen')).toBe(0);
    expect(computeOcclusionOffsetPx(200, landscape, 0.15, 'pen')).toBe(0);

    // Portrait basin-bound southern taper eases from -30.8 px to -13.86 px (1 - 0.55 = 0.45)
    const pNorth = computeOcclusionOffsetPx(250, portrait, 0.11, 'touch');
    const pSouth = computeOcclusionOffsetPx(480, portrait, 0.11, 'touch');
    expect(pNorth).toBeCloseTo(-30.8, 2);
    expect(pSouth).toBeCloseTo(-30.8 * 0.45, 2);

    // Continuous velocity gain capped <= 1.18x across southern transition
    const fsm = new TouchGestureFSM();
    let prevEffY: number | null = null;
    const pWater = (sx: number, sy: number) => ({ x: (sx - 195) / 30, z: (sy - 340) / 30 });
    fsm.onPointerDown({ pointerId: 1, pointerType: 'touch', x: 195, y: 400, timeMs: 0 }, [], portrait, pWater);
    for (let y = 404; y <= 480; y += 4) {
      fsm.onPointerMove({ pointerId: 1, pointerType: 'touch', x: 195, y, timeMs: y }, [], portrait, pWater);
      const fb = fsm.sampleFrame(y, 'touch');
      const effY = 340 + fb.stylusZ * 30;
      if (prevEffY !== null) {
        const gain = Math.abs(effY - prevEffY) / 4;
        expect(gain).toBeLessThanOrEqual(1.185);
      }
      prevEffY = effY;
    }
  });

  it('9. debounces synthetic compatibility mousemove for 500 ms after real touch input', () => {
    const fsm = new TouchGestureFSM();
    const zones = makePads();
    const metrics = makeLandscapeMetrics();

    fsm.onPointerDown({ pointerId: 1, pointerType: 'touch', x: 422, y: 205, timeMs: 1000 }, zones, metrics, screenToWater);
    expect(fsm.shouldIgnoreSyntheticMouse(1200)).toBe(true);
    expect(fsm.shouldIgnoreSyntheticMouse(1499)).toBe(true);
    expect(fsm.shouldIgnoreSyntheticMouse(1500)).toBe(false);
  });

  it('10. flushes cleanly on pointercancel / >= 5-pointer storm and guards direct hammer taps', () => {
    const fsm = new TouchGestureFSM();
    const metrics = makeLandscapeMetrics();
    // Touch at (250, 120) is near NW hammer; distance from center in world > 5.45 m
    const farWater = (sx: number, sy: number) => ({ x: (sx - 422) / 30, z: (sy - 205) / 30 });
    const roleFar = fsm.onPointerDown({ pointerId: 1, pointerType: 'touch', x: 250, y: 120, timeMs: 0 }, [], metrics, farWater);
    expect(roleFar).toBe('RIM_HAMMER');

    // In Portrait mode, direct hammer taps are disabled so open water is never hijacked
    fsm.resetAll();
    fsm.setPortraitMode(true);
    const rolePortrait = fsm.onPointerDown({ pointerId: 2, pointerType: 'touch', x: 250, y: 120, timeMs: 10 }, [], metrics, farWater);
    expect(rolePortrait).toBe('STYLUS_GLIDE_CHARGE');

    // >= 5-pointer OS storm flushes cleanly to IDLE
    fsm.setPortraitMode(false);
    fsm.onPointerDown({ pointerId: 3, pointerType: 'touch', x: 350, y: 205, timeMs: 20 }, [], metrics, farWater);
    fsm.onPointerDown({ pointerId: 4, pointerType: 'touch', x: 380, y: 205, timeMs: 20 }, [], metrics, farWater);
    fsm.onPointerDown({ pointerId: 5, pointerType: 'touch', x: 410, y: 205, timeMs: 20 }, [], metrics, farWater);
    fsm.onPointerDown({ pointerId: 6, pointerType: 'touch', x: 440, y: 205, timeMs: 20 }, [], metrics, farWater);
    expect(fsm.getActivePointerCount()).toBe(0);

    // pointercancel clears active pointer
    fsm.onPointerDown({ pointerId: 7, pointerType: 'touch', x: 422, y: 205, timeMs: 50 }, [], metrics, farWater);
    expect(fsm.getActivePointerCount()).toBe(1);
    fsm.onPointerCancel(7);
    expect(fsm.getActivePointerCount()).toBe(0);
  });

  it('11. verifies Gate G2 camera framing math and northern bell ceiling y <= 4.65 m', () => {
    const desk = computeResponsiveCameraProfile(1280, 720);
    const land = computeResponsiveCameraProfile(844, 390);
    const port = computeResponsiveCameraProfile(390, 844);

    for (const p of [desk, land, port]) {
      expect(p.vFovDeg).toBeGreaterThanOrEqual(27);
      expect(p.vFovDeg).toBeLessThanOrEqual(53);
    }
    expect(land.vFovDeg).toBeCloseTo(38.0, 1);
    expect(land.distance).toBeCloseTo(21.6, 1);
    expect(port.vFovDeg).toBeCloseTo(52.0, 1);
    expect(port.distance).toBeCloseTo(33.5, 1);
    // Clears outer 6.45 m hammer yokes (2 * 6.45 = 12.9 m) with margin!
    expect(port.visibleWidthAtTarget).toBeGreaterThan(WORLD_CONSTANTS.HAMMER_HOUSING_MAX_RADIUS * 2 * 1.1);

    // All 6 bells strictly obey y <= 4.65 m ceiling
    const bells = createInitialBells();
    expect(bells).toHaveLength(6);
    for (const b of bells) {
      expect(b.y).toBeLessThanOrEqual(WORLD_CONSTANTS.BELL_MAX_TOP_Y);
    }
  });
});
