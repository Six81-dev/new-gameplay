/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import { WORLD_CONSTANTS } from '../sim/types';
import {
  computeAdaptiveCfl,
  float16ToFloat32,
  float32ToFloat16,
  sampleGradient,
  sampleHeight,
  sampleLaplacian,
  softClampHeight,
  vacuumKernelFactor,
  WaveField,
} from '../sim/waveField';

describe('WaveField PDE & CFL stability', () => {
  it('computes exact adaptive CFL substeps for normal and overdrive wave speeds', () => {
    const dt = WORLD_CONSTANTS.FIXED_DT;
    const normal = computeAdaptiveCfl(WORLD_CONSTANTS.WAVE_SPEED_NORMAL, dt, WORLD_CONSTANTS.DX);
    expect(normal.substeps).toBe(2);
    expect(normal.cflR).toBeCloseTo(0.373333, 4);
    expect(normal.cflR).toBeLessThanOrEqual(0.5);

    const overdrive = computeAdaptiveCfl(
      WORLD_CONSTANTS.WAVE_SPEED_OVERDRIVE,
      dt,
      WORLD_CONSTANTS.DX,
    );
    expect(overdrive.substeps).toBe(4);
    expect(overdrive.cflR).toBeCloseTo(0.336, 4);
    expect(overdrive.cflR).toBeLessThanOrEqual(0.5);
  });

  it('allocates exact 128.0 KiB RGBA16F Uint16Array and packs IEEE-754 float16 accurately', () => {
    const field = new WaveField();
    expect(field.packedRGBA16F.byteLength).toBe(128 * 128 * 4 * 2);
    expect(field.packedRGBA16F.byteLength).toBe(131072); // 128.0 KiB

    const samples = [0, -0.5, 0.25, 1.0, -1.24, 0.00390625, 3.5];
    for (const s of samples) {
      const packed = float32ToFloat16(s);
      const unpacked = float16ToFloat32(packed);
      expect(unpacked).toBeCloseTo(s, s === 0 ? 5 : 2);
    }
    expect(softClampHeight(100)).toBeCloseTo(WORLD_CONSTANTS.SOFT_CLAMP_H, 4);
    expect(softClampHeight(-100)).toBeCloseTo(-WORLD_CONSTANTS.SOFT_CLAMP_H, 4);
  });

  it('remains strictly finite and bounded across 10,000 overdrive frames under resonant hammering', () => {
    const field = new WaveField();
    const dt = WORLD_CONSTANTS.FIXED_DT;

    for (let tick = 0; tick < 10000; tick++) {
      if (tick % 35 === 0) {
        field.injectRingImpulse(-4.14, -4.14, 0.58, 0.42, 0.95);
        field.injectRingImpulse(4.14, -4.14, 0.58, 0.42, 0.95);
        field.injectRingImpulse(-4.14, 4.14, 0.58, 0.42, 0.95);
        field.injectRingImpulse(4.14, 4.14, 0.58, 0.42, 0.95);
      }
      if (tick % 120 === 0) {
        field.injectRadialImpulse(0, 0, 1.1, 0.65);
      }
      field.step(dt, true);
    }

    expect(Number.isFinite(field.maxAbsHeight)).toBe(true);
    expect(field.maxAbsHeight).toBeLessThan(6.0);
    expect(field.lastSubsteps).toBe(4);
    expect(field.lastCflR).toBeLessThanOrEqual(0.5);

    // Every packed RGBA16F texel height channel must stay within soft-clamp [-1.25, +1.25]
    for (let p = 0; p < field.packedRGBA16F.length; p += 4) {
      const h = float16ToFloat32(field.packedRGBA16F[p] ?? 0);
      expect(Number.isFinite(h)).toBe(true);
      expect(Math.abs(h)).toBeLessThanOrEqual(WORLD_CONSTANTS.SOFT_CLAMP_H + 0.01);
    }
  }, 30000);

  it('applies C1-smooth 2.6 m SPACE vacuum kernel inverting BOTH hCurr and hPrev while sparing distant waves', () => {
    expect(vacuumKernelFactor(0, 2.6)).toBeCloseTo(-1.0, 6);
    expect(vacuumKernelFactor(1.3, 2.6)).toBeCloseTo(0.0, 6);
    expect(vacuumKernelFactor(2.6, 2.6)).toBeCloseTo(1.0, 6);
    expect(vacuumKernelFactor(3.1, 2.6)).toBe(1.0);

    // Verify C¹ continuity near boundary (slope approaches 0 as r -> 2.6)
    const slopeNearEdge =
      (vacuumKernelFactor(2.6, 2.6) - vacuumKernelFactor(2.59, 2.6)) / 0.01;
    expect(Math.abs(slopeNearEdge)).toBeLessThan(0.05);

    const field = new WaveField();
    // Seed uniform height in both hCurr and hPrev
    const centerI = 64;
    const centerJ = 64;
    const distantI = 64;
    const distantJ = 24; // ~3.75 m north (> 2.6 m)
    field.setCell(centerI, centerJ, 0.8, 0.5);
    field.setCell(distantI, distantJ, 0.9, 0.6);

    const cx = field.indexToWorld(centerI);
    const cz = field.indexToWorld(centerJ);
    field.applyVacuumKernel(cx, cz, WORLD_CONSTANTS.VACUUM_RADIUS, 0);

    expect(field.getRawHeight(centerI, centerJ)).toBeCloseTo(-0.8, 3);
    expect(field.getRawPrevHeight(centerI, centerJ)).toBeCloseTo(-0.5, 3);
    // Distant standing wave preserved untouched
    expect(field.getRawHeight(distantI, distantJ)).toBeCloseTo(0.9, 5);
    expect(field.getRawPrevHeight(distantI, distantJ)).toBeCloseTo(0.6, 5);
  });

  it('samples height, gradient, and negative crest Laplacian accurately and reflects at mask boundary', () => {
    const field = new WaveField();
    field.injectRadialImpulse(0, 0, 1.0, 1.2);
    expect(sampleHeight(field, 0, 0)).toBeGreaterThan(0.8);
    expect(sampleLaplacian(field, 0, 0)).toBeLessThan(-1.0);
    const gEast = sampleGradient(field, 0.4, 0);
    expect(gEast.dhdx).toBeLessThan(0); // slope descends away from center

    // Elliptical mask changes interior shape
    field.setElliptical(true);
    expect(field.isInsideBasin(5.0, 0)).toBe(true);
    expect(field.isInsideBasin(0, 5.2)).toBe(false);
  });

  it('enforces zero-three / zero-DOM imports across src/sim/* and src/controls/touchGestures.ts', () => {
    const rawModules = import.meta.glob<string>(
      ['../sim/*.ts', '../controls/touchGestures.ts'],
      { query: '?raw', import: 'default', eager: true },
    );
    const entries = Object.entries(rawModules);
    expect(entries.length).toBeGreaterThanOrEqual(9);

    const forbidden = [
      /from\s+['"]three['"]/,
      /import\s+['"]three['"]/,
      /\bwindow\b/,
      /\bdocument\b/,
      /\bHTMLElement\b/,
      /\bHTMLCanvasElement\b/,
      /\bPointerEvent\b/,
      /\bKeyboardEvent\b/,
    ];

    for (const [file, src] of entries) {
      // Strip comments so JSDoc references like "Three-free" or "DOM-free" don't false-positive
      const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      for (const rx of forbidden) {
        expect(rx.test(code), `Forbidden pattern ${rx} found in ${file}`).toBe(false);
      }
    }
  });
});
