/**
 * Authoritative 128×128 Damped Wave Equation Solver — src/sim/waveField.ts
 * 100% DOM-free, Three-free, zero external imports.
 *
 * PDE: ∂²h/∂t² = c²∇²h − γ∂h/∂t
 * Span: 12.0 m across 128×128 cells (Δx = 0.09375 m)
 * Adaptive CFL: N_sub = max(2, 2 * ceil(c * dt / (2 * 0.48 * dx)))
 *   - Normal (c=4.20 m/s, dt=1/60): N_sub=2, r=0.3733 <= 0.50
 *   - Overdrive (c=7.56 m/s, dt=1/60): N_sub=4, r=0.3360 <= 0.50
 * Packing: zero-dependency inline IEEE-754 float32 -> float16 bit-packer into
 *          pre-allocated Uint16Array(128*128*4) = 128.0 KiB RGBA16F buffer.
 */

import { WORLD_CONSTANTS, type WaveFieldView } from './types';

// Reusable single-element views for zero-allocation float32 -> float16 conversion
const F32_VIEW = new Float32Array(1);
const U32_VIEW = new Uint32Array(F32_VIEW.buffer);

/**
 * Zero-dependency inline IEEE-754 binary32 -> binary16 bit-packer.
 * Handles ±0, subnormals, normals, overflow to ±Inf, and NaN cleanly.
 */
export function float32ToFloat16(value: number): number {
  F32_VIEW[0] = value;
  const x = U32_VIEW[0] ?? 0;

  const sign = (x >>> 16) & 0x8000;
  const exp = (x >>> 23) & 0xff;
  const mant = x & 0x7fffff;

  // NaN / Inf
  if (exp === 0xff) {
    if (mant !== 0) {
      return sign | 0x7e00; // quiet NaN
    }
    return sign | 0x7c00; // ±Infinity
  }

  // Zero / too small for float16 subnormal
  const newExp = exp - 127 + 15;
  if (newExp >= 31) {
    // Overflow -> ±Infinity (clamp to max finite half to keep shaders NaN/Inf-free)
    return sign | 0x7bff;
  }

  if (newExp <= 0) {
    if (newExp < -10) {
      return sign; // underflow to signed zero
    }
    // Subnormal float16
    const shifted = (mant | 0x800000) >>> (1 - newExp);
    // Round to nearest
    const rounded = (shifted + 0x1000) >>> 13;
    return sign | rounded;
  }

  // Normal float16 with round-to-nearest-even-like rounding
  const rounded = (x & 0x1fff) > 0x1000 ? 1 : 0;
  const half = sign | (newExp << 10) | (mant >>> 13);
  return (half + rounded) & 0xffff;
}

/** Decode IEEE-754 float16 bits back to a JS number (used in unit tests & verification). */
export function float16ToFloat32(half: number): number {
  const sign = (half & 0x8000) !== 0 ? -1 : 1;
  const exp = (half >>> 10) & 0x1f;
  const mant = half & 0x3ff;

  if (exp === 0) {
    if (mant === 0) return sign * 0;
    return sign * Math.pow(2, -14) * (mant / 1024);
  }
  if (exp === 31) {
    return mant === 0 ? sign * Infinity : NaN;
  }
  return sign * Math.pow(2, exp - 15) * (1 + mant / 1024);
}

/** Smooth C¹ cosine-bell weight: 1 at r=0, 0 at r>=radius, zero slope at both ends. */
export function cosineBellWeight(r: number, radius: number): number {
  if (r >= radius || radius <= 0) return 0;
  if (r <= 0) return 1;
  return 0.5 * (1.0 + Math.cos((Math.PI * r) / radius));
}

/** Vacuum phase-inversion factor: f(r) = 1 - 2 * 0.5 * (1 + cos(πr/R)) for r <= R, 1 outside. */
export function vacuumKernelFactor(r: number, radius: number = WORLD_CONSTANTS.VACUUM_RADIUS): number {
  if (r >= radius || radius <= 0) return 1.0;
  const w = 0.5 * (1.0 + Math.cos((Math.PI * r) / radius));
  return 1.0 - 2.0 * w;
}

/** Output soft-clamp compression: 1.25 * tanh(h / 1.25). */
export function softClampHeight(h: number): number {
  const limit = WORLD_CONSTANTS.SOFT_CLAMP_H;
  return limit * Math.tanh(h / limit);
}

/** Compute adaptive CFL substep count and Courant number r for given speed and step. */
export function computeAdaptiveCfl(
  waveSpeed: number,
  dt: number,
  dx: number = WORLD_CONSTANTS.DX,
): { substeps: number; subDt: number; cflR: number } {
  const ratio = (waveSpeed * dt) / (2.0 * 0.48 * dx);
  const substeps = Math.max(2, 2 * Math.ceil(ratio));
  const subDt = dt / substeps;
  const cflR = (waveSpeed * subDt) / dx;
  return { substeps, subDt, cflR };
}

/** Soft cubic velocity drag coefficient above |h| > 1.8 m (prevents runaway Overdrive resonance). */
const CUBIC_DRAG_K = 22.0;
/** Semi-axes for elliptical focusing basin mode (foci at ±sqrt(a²-b²) ≈ ±3.24 m). */
const ELLIPSE_SEMI_X = 5.75;
const ELLIPSE_SEMI_Z = 4.75;
/** Normalization factor for packed curvature channel. */
const KAPPA_PACK_SCALE = 8.0;

export class WaveField implements WaveFieldView {
  readonly size: number;
  readonly worldSpan: number;
  readonly dx: number;
  readonly invDx: number;
  readonly halfSpan: number;
  /** IEEE-754 float16 bit-packed RGBA16F texture data: [h_clamped, dh/dx, dh/dz, kappa_norm] */
  readonly packedRGBA16F: Uint16Array;

  maxAbsHeight = 0;
  currentC: number = WORLD_CONSTANTS.WAVE_SPEED_NORMAL;
  lastSubsteps = 2;
  lastCflR = 0;

  private hPrev: Float32Array;
  private hCurr: Float32Array;
  private hNext: Float32Array;
  private mask: Uint8Array;
  private elliptical = false;

  constructor(size: number = WORLD_CONSTANTS.GRID_SIZE, worldSpan: number = WORLD_CONSTANTS.WORLD_SPAN) {
    this.size = size;
    this.worldSpan = worldSpan;
    this.dx = worldSpan / size;
    this.invDx = size / worldSpan;
    this.halfSpan = worldSpan * 0.5;

    const total = size * size;
    this.hPrev = new Float32Array(total);
    this.hCurr = new Float32Array(total);
    this.hNext = new Float32Array(total);
    this.mask = new Uint8Array(total);
    this.packedRGBA16F = new Uint16Array(total * 4);

    this.setElliptical(false);
    this.packRGBA16F();
  }

  /** Cell center world coordinate along one axis. */
  indexToWorld(idx: number): number {
    return (idx + 0.5) * this.dx - this.halfSpan;
  }

  /** Continuous grid index along one axis. */
  worldToIndexFloat(w: number): number {
    return (w + this.halfSpan) * this.invDx - 0.5;
  }

  isElliptical(): boolean {
    return this.elliptical;
  }

  /** Rebuild circular or elliptical basin boundary mask. */
  setElliptical(elliptical: boolean): void {
    this.elliptical = elliptical;
    const n = this.size;
    const rCircSq = WORLD_CONSTANTS.BASIN_RADIUS * WORLD_CONSTANTS.BASIN_RADIUS;
    const invAxSq = 1.0 / (ELLIPSE_SEMI_X * ELLIPSE_SEMI_X);
    const invBzSq = 1.0 / (ELLIPSE_SEMI_Z * ELLIPSE_SEMI_Z);

    for (let j = 0; j < n; j++) {
      const z = this.indexToWorld(j);
      const z2 = z * z;
      const row = j * n;
      for (let i = 0; i < n; i++) {
        const x = this.indexToWorld(i);
        const inside = elliptical
          ? x * x * invAxSq + z2 * invBzSq <= 1.0
          : x * x + z2 <= rCircSq;
        const idx = row + i;
        this.mask[idx] = inside ? 1 : 0;
        if (!inside) {
          this.hPrev[idx] = 0;
          this.hCurr[idx] = 0;
          this.hNext[idx] = 0;
        }
      }
    }
  }

  /** Test whether a world point sits inside the active basin mask. */
  isInsideBasin(x: number, z: number): boolean {
    if (this.elliptical) {
      const nx = x / ELLIPSE_SEMI_X;
      const nz = z / ELLIPSE_SEMI_Z;
      return nx * nx + nz * nz <= 1.0;
    }
    return x * x + z * z <= WORLD_CONSTANTS.BASIN_RADIUS * WORLD_CONSTANTS.BASIN_RADIUS;
  }

  /** Reset wave heights to flat calm water. */
  clear(): void {
    this.hPrev.fill(0);
    this.hCurr.fill(0);
    this.hNext.fill(0);
    this.maxAbsHeight = 0;
    this.packRGBA16F();
  }

  /** Advance the damped wave PDE by dt using adaptive CFL substepping. */
  step(dt: number, overdrive: boolean): void {
    const waveSpeed = overdrive
      ? WORLD_CONSTANTS.WAVE_SPEED_OVERDRIVE
      : WORLD_CONSTANTS.WAVE_SPEED_NORMAL;
    const baseDamping = overdrive
      ? WORLD_CONSTANTS.DAMPING_OVERDRIVE
      : WORLD_CONSTANTS.DAMPING_NORMAL;

    this.currentC = waveSpeed;
    const { substeps, subDt, cflR } = computeAdaptiveCfl(waveSpeed, dt, this.dx);
    this.lastSubsteps = substeps;
    this.lastCflR = cflR;

    const r2 = cflR * cflR;
    const n = this.size;
    const dragThresh = WORLD_CONSTANTS.CUBIC_DRAG_THRESHOLD;
    const halfSubDt = subDt * 0.5;
    const mask = this.mask;

    for (let s = 0; s < substeps; s++) {
      const curr = this.hCurr;
      const prev = this.hPrev;
      const next = this.hNext;

      for (let j = 1; j < n - 1; j++) {
        const row = j * n;
        for (let i = 1; i < n - 1; i++) {
          const idx = row + i;
          if (mask[idx] === 0) {
            next[idx] = 0;
            continue;
          }

          const hc = curr[idx]!;
          const hp = prev[idx]!;

          // Rigid reflective Neumann wall boundary at mask edges (in-phase ricochet!)
          const hL = mask[idx - 1] !== 0 ? curr[idx - 1]! : hc;
          const hR = mask[idx + 1] !== 0 ? curr[idx + 1]! : hc;
          const hU = mask[idx - n] !== 0 ? curr[idx - n]! : hc;
          const hD = mask[idx + n] !== 0 ? curr[idx + n]! : hc;

          const lap = hL + hR + hU + hD - 4.0 * hc;

          // Smooth velocity-based cubic drag above |h| > 1.8 m (zero hard-clamp hysteresis)
          const absH = hc < 0 ? -hc : hc;
          let hn: number;
          if (absH > dragThresh) {
            const excess = absH - dragThresh;
            const effDamp = baseDamping + CUBIC_DRAG_K * excess * excess;
            let dtDamp = effDamp * halfSubDt;
            if (dtDamp > 0.85) dtDamp = 0.85;
            const dampPrev = 1.0 - dtDamp;
            hn = (2.0 * hc - hp * dampPrev + r2 * lap) / (1.0 + dtDamp);
            const pull = excess * excess * 0.045;
            hn /= 1.0 + (pull > 0.25 ? 0.25 : pull);
          } else {
            const dtDamp = baseDamping * halfSubDt;
            hn = (2.0 * hc - hp * (1.0 - dtDamp) + r2 * lap) / (1.0 + dtDamp);
          }
          next[idx] = Number.isFinite(hn) ? hn : 0;
        }
      }

      // Rotate ring buffers without allocation
      this.hPrev = curr;
      this.hCurr = next;
      this.hNext = prev;
    }

    this.conserveVolume();
    this.packRGBA16F();
  }

  /**
   * Water is incompressible: impulses must move it around, never add or drain it.
   * Neumann walls leave the k = 0 (mean height) mode undamped, so without this the
   * basin slowly overfills from hammer hits and drains below its floor after a vacuum.
   */
  private conserveVolume(): void {
    const { hCurr, hPrev, mask } = this;
    let sumCurr = 0;
    let sumPrev = 0;
    let wet = 0;
    for (let k = 0; k < mask.length; k++) {
      if (mask[k] === 0) continue;
      sumCurr += hCurr[k]!;
      sumPrev += hPrev[k]!;
      wet++;
    }
    if (wet === 0) return;
    const meanCurr = sumCurr / wet;
    const meanPrev = sumPrev / wet;
    for (let k = 0; k < mask.length; k++) {
      if (mask[k] === 0) continue;
      hCurr[k] = hCurr[k]! - meanCurr;
      hPrev[k] = hPrev[k]! - meanPrev;
    }
  }

  /**
   * Inject a smooth radial wave impulse (cosine-bell profile) centered at (cx, cz).
   * Positive amplitude raises a crest; negative depresses a trough.
   */
  injectRadialImpulse(cx: number, cz: number, amplitude: number, radius: number): void {
    if (radius <= 0 || amplitude === 0) return;
    const n = this.size;
    const minI = Math.max(1, Math.floor(this.worldToIndexFloat(cx - radius)));
    const maxI = Math.min(n - 2, Math.ceil(this.worldToIndexFloat(cx + radius)));
    const minJ = Math.max(1, Math.floor(this.worldToIndexFloat(cz - radius)));
    const maxJ = Math.min(n - 2, Math.ceil(this.worldToIndexFloat(cz + radius)));
    const radSq = radius * radius;
    const curr = this.hCurr;
    const prev = this.hPrev;
    const mask = this.mask;

    for (let j = minJ; j <= maxJ; j++) {
      const z = this.indexToWorld(j);
      const dz = z - cz;
      const dz2 = dz * dz;
      const row = j * n;
      for (let i = minI; i <= maxI; i++) {
        const idx = row + i;
        if (mask[idx] === 0) continue;
        const x = this.indexToWorld(i);
        const dx = x - cx;
        const d2 = dx * dx + dz2;
        if (d2 >= radSq) continue;
        const w = cosineBellWeight(Math.sqrt(d2), radius);
        const delta = amplitude * w;
        curr[idx] = (curr[idx] ?? 0) + delta;
        // Inject 65% into hPrev for smooth low-ringing traveling crest
        prev[idx] = (prev[idx] ?? 0) + delta * 0.65;
      }
    }
  }

  /** Inject a clean annular wave ring (used by bronze rim hammers & Cathedral Ring). */
  injectRingImpulse(cx: number, cz: number, ringRadius: number, width: number, amplitude: number): void {
    if (width <= 0 || amplitude === 0) return;
    const outer = ringRadius + width;
    const inner = Math.max(0, ringRadius - width);
    const n = this.size;
    const minI = Math.max(1, Math.floor(this.worldToIndexFloat(cx - outer)));
    const maxI = Math.min(n - 2, Math.ceil(this.worldToIndexFloat(cx + outer)));
    const minJ = Math.max(1, Math.floor(this.worldToIndexFloat(cz - outer)));
    const maxJ = Math.min(n - 2, Math.ceil(this.worldToIndexFloat(cz + outer)));
    const curr = this.hCurr;
    const prev = this.hPrev;
    const mask = this.mask;

    for (let j = minJ; j <= maxJ; j++) {
      const z = this.indexToWorld(j);
      const dz = z - cz;
      const dz2 = dz * dz;
      const row = j * n;
      for (let i = minI; i <= maxI; i++) {
        const idx = row + i;
        if (mask[idx] === 0) continue;
        const x = this.indexToWorld(i);
        const dx = x - cx;
        const d = Math.sqrt(dx * dx + dz2);
        if (d < inner || d > outer) continue;
        const distFromRing = Math.abs(d - ringRadius);
        const w = cosineBellWeight(distFromRing, width);
        const delta = amplitude * w;
        curr[idx] = (curr[idx] ?? 0) + delta;
        prev[idx] = (prev[idx] ?? 0) + delta * 0.4;
      }
    }
  }

  /**
   * Localized C¹-smooth SPACE vacuum phase-inversion kernel.
   * Smoothly inverts BOTH hCurr and hPrev inside radius (default 2.6 m) via:
   *   f(r) = 1 - 2 * 0.5 * (1 + cos(πr / R))
   * Preserves distant standing waves and alcove ricochets untouched.
   */
  applyVacuumKernel(
    cx: number,
    cz: number,
    radius: number = WORLD_CONSTANTS.VACUUM_RADIUS,
    craterImpulse: number = 0,
  ): void {
    if (radius <= 0) return;
    const n = this.size;
    const minI = Math.max(1, Math.floor(this.worldToIndexFloat(cx - radius)));
    const maxI = Math.min(n - 2, Math.ceil(this.worldToIndexFloat(cx + radius)));
    const minJ = Math.max(1, Math.floor(this.worldToIndexFloat(cz - radius)));
    const maxJ = Math.min(n - 2, Math.ceil(this.worldToIndexFloat(cz + radius)));
    const radSq = radius * radius;
    const curr = this.hCurr;
    const prev = this.hPrev;
    const mask = this.mask;

    for (let j = minJ; j <= maxJ; j++) {
      const z = this.indexToWorld(j);
      const dz = z - cz;
      const dz2 = dz * dz;
      const row = j * n;
      for (let i = minI; i <= maxI; i++) {
        const idx = row + i;
        if (mask[idx] === 0) continue;
        const x = this.indexToWorld(i);
        const dx = x - cx;
        const d2 = dx * dx + dz2;
        if (d2 >= radSq) continue;
        const r = Math.sqrt(d2);
        const f = vacuumKernelFactor(r, radius);
        let hc = (curr[idx] ?? 0) * f;
        let hp = (prev[idx] ?? 0) * f;
        if (craterImpulse !== 0) {
          const w = cosineBellWeight(r, radius * 0.65);
          hc += craterImpulse * w;
          hp += craterImpulse * w * 0.5;
        }
        curr[idx] = hc;
        prev[idx] = hp;
      }
    }
  }

  /** Set raw cell value (useful for deterministic PDE unit tests). */
  setCell(i: number, j: number, currVal: number, prevVal: number = currVal): void {
    if (i < 0 || i >= this.size || j < 0 || j >= this.size) return;
    const idx = j * this.size + i;
    if (this.mask[idx] === 0) return;
    this.hCurr[idx] = currVal;
    this.hPrev[idx] = prevVal;
  }

  /** Read raw uncompressed hCurr at cell (i, j). */
  getRawHeight(i: number, j: number): number {
    if (i < 0 || i >= this.size || j < 0 || j >= this.size) return 0;
    return this.hCurr[j * this.size + i] ?? 0;
  }

  /** Read raw uncompressed hPrev at cell (i, j). */
  getRawPrevHeight(i: number, j: number): number {
    if (i < 0 || i >= this.size || j < 0 || j >= this.size) return 0;
    return this.hPrev[j * this.size + i] ?? 0;
  }

  /** Read mask value at cell (i, j). */
  getMask(i: number, j: number): number {
    if (i < 0 || i >= this.size || j < 0 || j >= this.size) return 0;
    return this.mask[j * this.size + i] ?? 0;
  }

  /** Bilinearly sample uncompressed wave height h(x, z) in world meters. */
  sampleHeight(x: number, z: number): number {
    const n = this.size;
    const fx = this.worldToIndexFloat(x);
    const fz = this.worldToIndexFloat(z);
    if (fx < 0 || fz < 0 || fx >= n - 1 || fz >= n - 1) {
      const ci = Math.max(0, Math.min(n - 1, Math.round(fx)));
      const cj = Math.max(0, Math.min(n - 1, Math.round(fz)));
      return this.hCurr[cj * n + ci] ?? 0;
    }

    const i0 = Math.floor(fx);
    const j0 = Math.floor(fz);
    const tx = fx - i0;
    const tz = fz - j0;
    const row0 = j0 * n;
    const row1 = row0 + n;

    const h00 = this.hCurr[row0 + i0] ?? 0;
    const h10 = this.hCurr[row0 + i0 + 1] ?? 0;
    const h01 = this.hCurr[row1 + i0] ?? 0;
    const h11 = this.hCurr[row1 + i0 + 1] ?? 0;

    const top = h00 + (h10 - h00) * tx;
    const bot = h01 + (h11 - h01) * tx;
    return top + (bot - top) * tz;
  }

  /** Sample spatial height gradient (∂h/∂x, ∂h/∂z) via central finite difference. */
  sampleGradient(x: number, z: number): { dhdx: number; dhdz: number } {
    const eps = this.dx;
    const inv2Eps = 0.5 / eps;
    const dhdx = (this.sampleHeight(x + eps, z) - this.sampleHeight(x - eps, z)) * inv2Eps;
    const dhdz = (this.sampleHeight(x, z + eps) - this.sampleHeight(x, z - eps)) * inv2Eps;
    return { dhdx, dhdz };
  }

  /** Sample discrete 2D Laplacian ∇²h(x, z) (negative values indicate convex wave crests). */
  sampleLaplacian(x: number, z: number): number {
    const eps = this.dx;
    const invEps2 = 1.0 / (eps * eps);
    const hc = this.sampleHeight(x, z);
    const hL = this.sampleHeight(x - eps, z);
    const hR = this.sampleHeight(x + eps, z);
    const hU = this.sampleHeight(x, z - eps);
    const hD = this.sampleHeight(x, z + eps);
    return (hL + hR + hU + hD - 4.0 * hc) * invEps2;
  }

  /**
   * Pack [h_clamped, dh/dx, dh/dz, kappa_norm] into pre-allocated RGBA16F Uint16Array.
   * Zero allocations; tracks maxAbsHeight across the entire basin.
   */
  packRGBA16F(): void {
    const n = this.size;
    const curr = this.hCurr;
    const mask = this.mask;
    const out = this.packedRGBA16F;
    const inv2Dx = 0.5 * this.invDx;
    const invDx2 = this.invDx * this.invDx;
    const limit = WORLD_CONSTANTS.SOFT_CLAMP_H;
    const zeroHalf = 0;

    let maxAbs = 0;

    for (let j = 1; j < n - 1; j++) {
      const row = j * n;
      for (let i = 1; i < n - 1; i++) {
        const idx = row + i;
        const p = idx * 4;
        if (mask[idx] === 0) {
          out[p] = zeroHalf;
          out[p + 1] = zeroHalf;
          out[p + 2] = zeroHalf;
          out[p + 3] = zeroHalf;
          continue;
        }

        const hc = curr[idx]!;
        const absH = hc < 0 ? -hc : hc;
        if (absH > maxAbs) maxAbs = absH;

        const hL = mask[idx - 1] !== 0 ? curr[idx - 1]! : hc;
        const hR = mask[idx + 1] !== 0 ? curr[idx + 1]! : hc;
        const hU = mask[idx - n] !== 0 ? curr[idx - n]! : hc;
        const hD = mask[idx + n] !== 0 ? curr[idx + n]! : hc;

        const hClamped = limit * Math.tanh(hc / limit);
        const dhdx = (hR - hL) * inv2Dx;
        const dhdz = (hD - hU) * inv2Dx;
        const lap = (hL + hR + hU + hD - 4.0 * hc) * invDx2;
        // Positive kappa_norm emphasizes sharp wave crests (-∇²h > 0)
        const kappaRaw = -lap / (KAPPA_PACK_SCALE * 10.0);
        const kappaNorm = kappaRaw < -1.0 ? -1.0 : kappaRaw > 1.0 ? 1.0 : kappaRaw;

        out[p] = float32ToFloat16(hClamped);
        out[p + 1] = float32ToFloat16(dhdx);
        out[p + 2] = float32ToFloat16(dhdz);
        out[p + 3] = float32ToFloat16(kappaNorm);
      }
    }

    this.maxAbsHeight = maxAbs;
  }

  /**
   * Inject a smooth gentle harmonic pattern (used only inside Precision Studies 1/2/3).
   */
  injectStudyHarmonic(preset: 1 | 2 | 3, time: number): void {
    const n = this.size;
    const curr = this.hCurr;
    const mask = this.mask;
    const amp = preset === 1 ? 0.012 : preset === 2 ? 0.015 : 0.018;

    for (let j = 1; j < n - 1; j++) {
      const z = this.indexToWorld(j);
      const row = j * n;
      for (let i = 1; i < n - 1; i++) {
        const idx = row + i;
        if (mask[idx] === 0) continue;
        const x = this.indexToWorld(i);
        let s = 0;
        if (preset === 1) {
          // Swell: gentle traveling plane wave
          s = Math.sin(x * 0.9 - time * 2.4);
        } else if (preset === 2) {
          // Harmonic: symmetric radial standing ring
          const r = Math.sqrt(x * x + z * z);
          s = Math.cos(r * 1.65) * Math.sin(time * 3.1);
        } else {
          // Chladni: classic orthogonal nodal lattice
          s =
            Math.cos(x * 1.35) * Math.cos(z * 0.85) -
            Math.cos(x * 0.85) * Math.cos(z * 1.35);
          s *= Math.sin(time * 3.4);
        }
        curr[idx] = (curr[idx] ?? 0) + amp * s;
      }
    }
  }
}

/** Standalone helper wrappers satisfying pure function exports. */
export function sampleHeight(field: WaveField, x: number, z: number): number {
  return field.sampleHeight(x, z);
}

export function sampleGradient(field: WaveField, x: number, z: number): { dhdx: number; dhdz: number } {
  return field.sampleGradient(x, z);
}

export function sampleLaplacian(field: WaveField, x: number, z: number): number {
  return field.sampleLaplacian(x, z);
}
