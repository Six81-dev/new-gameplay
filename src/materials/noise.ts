/**
 * ANTINODE — Procedural Periodic Noise, Sobel Normal, ORM & Anisotropy Bakers
 * 100% deterministic, zero external assets, zero-GC hot loops.
 *
 * Conventions (docs/02-research/3d-photorealism-guide.md):
 * - All noise functions are strictly periodic across integer (periodX, periodY).
 * - DataTexture default flipY = false: row index y increases in +V (OpenGL +Y up).
 * - All numeric PBR maps (normal, ORM, anisotropy) use THREE.NoColorSpace.
 * - Albedo / emissive maps use THREE.SRGBColorSpace.
 */

import * as THREE from 'three';

const TWO_PI = Math.PI * 2;
const GRAD_COUNT = 16;
const GRAD_MASK = GRAD_COUNT - 1;

// Precomputed 16-direction unit gradient LUT (eliminates trig inside inner loops)
const GRAD_X = new Float32Array(GRAD_COUNT);
const GRAD_Y = new Float32Array(GRAD_COUNT);
for (let i = 0; i < GRAD_COUNT; i++) {
  const angle = (i / GRAD_COUNT) * TWO_PI + 0.19634954; // slight offset avoids axis-aligned bias
  GRAD_X[i] = Math.cos(angle);
  GRAD_Y[i] = Math.sin(angle);
}

export function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v <= lo ? lo : v >= hi ? hi : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 === edge0) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

// Precomputed 4096-entry linear -> sRGB byte LUT and 256-entry sRGB byte -> linear LUT
// Eliminates millions of Math.pow() calls during startup procedural texture baking.
const SRGB_LUT_SIZE = 4096;
const LINEAR_TO_SRGB_U8 = new Uint8Array(SRGB_LUT_SIZE);
for (let i = 0; i < SRGB_LUT_SIZE; i++) {
  const v = i / (SRGB_LUT_SIZE - 1);
  const s = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  LINEAR_TO_SRGB_U8[i] = s <= 0 ? 0 : s >= 1 ? 255 : (s * 255 + 0.5) | 0;
}

const SRGB_U8_TO_LINEAR = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const v = i / 255;
  SRGB_U8_TO_LINEAR[i] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function linearToSrgbU8(c: number): number {
  const idx = c <= 0 ? 0 : c >= 1 ? SRGB_LUT_SIZE - 1 : (c * (SRGB_LUT_SIZE - 1) + 0.5) | 0;
  return LINEAR_TO_SRGB_U8[idx] ?? 0;
}

export function srgbU8ToLinear(b: number): number {
  const idx = b <= 0 ? 0 : b >= 255 ? 255 : b | 0;
  return SRGB_U8_TO_LINEAR[idx] ?? 0;
}

export function srgbToLinear(c: number): number {
  const v = clamp01(c);
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function linearToSrgb(c: number): number {
  const v = clamp01(c);
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

function wrapInt(i: number, period: number): number {
  const m = i % period;
  return m < 0 ? m + period : m;
}

/** Fast deterministic periodic integer hash returning 32-bit unsigned int. */
function hash2u(ix: number, iy: number, periodX: number, periodY: number, seed: number): number {
  const px = wrapInt(ix, periodX);
  const py = wrapInt(iy, periodY);
  let h = Math.imul(px, 374761393) ^ Math.imul(py, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function gradDot(ix: number, iy: number, dx: number, dy: number, periodX: number, periodY: number, seed: number): number {
  const idx = hash2u(ix, iy, periodX, periodY, seed) & GRAD_MASK;
  const gx = GRAD_X[idx] ?? 1;
  const gy = GRAD_Y[idx] ?? 0;
  return gx * dx + gy * dy;
}

/**
 * Seamless periodic 2D gradient noise in [0, 1].
 * Coordinates (x, y) are normalized UV coordinates; wraps cleanly every 1.0 unit.
 */
export function tileableNoise(
  x: number,
  y: number,
  periodX: number,
  periodY = periodX,
  seed = 1337,
): number {
  const px = Math.max(1, Math.round(periodX));
  const py = Math.max(1, Math.round(periodY));
  const sx = x * px;
  const sy = y * py;
  const x0 = Math.floor(sx);
  const y0 = Math.floor(sy);
  const fx = sx - x0;
  const fy = sy - y0;
  const ux = fade(fx);
  const uy = fade(fy);

  const n00 = gradDot(x0, y0, fx, fy, px, py, seed);
  const n10 = gradDot(x0 + 1, y0, fx - 1, fy, px, py, seed);
  const n01 = gradDot(x0, y0 + 1, fx, fy - 1, px, py, seed);
  const n11 = gradDot(x0 + 1, y0 + 1, fx - 1, fy - 1, px, py, seed);

  const nx0 = n00 + (n10 - n00) * ux;
  const nx1 = n01 + (n11 - n01) * ux;
  return clamp01((nx0 + (nx1 - nx0) * uy) * 0.55 + 0.5);
}

/**
 * Seamless periodic fractional Brownian motion in [0, 1].
 * Uses integer-doubling frequencies so every octave tiles seamlessly across [0, 1).
 */
export function tileableFBM(
  x: number,
  y: number,
  periodX: number,
  periodY = periodX,
  octaves = 4,
  seed = 1337,
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let px = Math.max(1, Math.round(periodX));
  let py = Math.max(1, Math.round(periodY));
  const count = Math.max(1, Math.min(8, Math.round(octaves)));

  for (let i = 0; i < count; i++) {
    sum += tileableNoise(x + i * 0.1731, y + i * 0.3197, px, py, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    px *= 2;
    py *= 2;
  }
  return sum / norm;
}

export interface WorleySample {
  f1: number;
  f2: number;
  edge: number;
  cellId: number;
}

// Reusable scratch struct for zero-GC inner-loop Worley evaluation
const WORLEY_SCRATCH: WorleySample = { f1: 0, f2: 0, edge: 0, cellId: 0 };

/**
 * Zero-GC periodic Worley/Voronoi evaluator writing into caller-provided `out`.
 * Returns `f1`, `f2`, `edge = f2 - f1` (stone cracks/spalling), and `cellId` in [0, 1).
 */
export function tileableWorleyInto(
  x: number,
  y: number,
  cellsX: number,
  cellsY: number,
  seed: number,
  out: WorleySample,
): WorleySample {
  const cxCount = Math.max(1, Math.round(cellsX));
  const cyCount = Math.max(1, Math.round(cellsY));
  const gx = x * cxCount;
  const gy = y * cyCount;
  const ix0 = Math.floor(gx);
  const iy0 = Math.floor(gy);

  let d1Sq = 1e9;
  let d2Sq = 1e9;
  let bestHash = 0;

  for (let oy = -1; oy <= 1; oy++) {
    const iy = iy0 + oy;
    for (let ox = -1; ox <= 1; ox++) {
      const ix = ix0 + ox;
      const h1 = hash2u(ix, iy, cxCount, cyCount, seed);
      const h2 = hash2u(ix, iy, cxCount, cyCount, seed + 17);
      const jx = (h1 & 0xffff) / 65536;
      const jy = (h2 & 0xffff) / 65536;
      const dx = ix + jx - gx;
      const dy = iy + jy - gy;
      const dSq = dx * dx + dy * dy;
      if (dSq < d1Sq) {
        d2Sq = d1Sq;
        d1Sq = dSq;
        bestHash = h1 ^ (h2 >>> 5);
      } else if (dSq < d2Sq) {
        d2Sq = dSq;
      }
    }
  }

  const f1 = Math.sqrt(d1Sq);
  const f2 = Math.sqrt(d2Sq);
  out.f1 = f1;
  out.f2 = f2;
  out.edge = f2 - f1;
  out.cellId = (bestHash >>> 0) / 4294967296;
  return out;
}

/**
 * Seamless periodic Worley/Voronoi cellular noise.
 * Returns { f1, f2, edge: f2 - f1, cellId }.
 */
export function tileableWorley(
  x: number,
  y: number,
  cellsX: number,
  cellsY = cellsX,
  seed = 4242,
): WorleySample {
  tileableWorleyInto(x, y, cellsX, cellsY, seed, WORLEY_SCRATCH);
  return {
    f1: WORLEY_SCRATCH.f1,
    f2: WORLEY_SCRATCH.f2,
    edge: WORLEY_SCRATCH.edge,
    cellId: WORLEY_SCRATCH.cellId,
  };
}

/**
 * Double domain-warped seamless FBM (Quilez pattern) for organic stone, patina, oil & marble flow.
 */
export function tileableDomainWarp(
  x: number,
  y: number,
  periodX = 4,
  periodY = periodX,
  strength = 0.08,
  octaves = 3,
  seed = 99,
): number {
  const warpOct = Math.max(1, Math.min(3, octaves));
  const qx = tileableFBM(x, y, periodX, periodY, warpOct, seed) - 0.5;
  const qy = tileableFBM(x + 0.52, y + 0.13, periodX, periodY, warpOct, seed + 13) - 0.5;
  const rx = tileableFBM(x + qx * strength, y + qy * strength, periodX, periodY, warpOct, seed + 29) - 0.5;
  const ry = tileableFBM(x + qy * strength + 0.31, y + qx * strength + 0.77, periodX, periodY, warpOct, seed + 47) - 0.5;
  return tileableFBM(
    x + rx * strength * 1.35,
    y + ry * strength * 1.35,
    periodX * 2,
    periodY * 2,
    octaves,
    seed + 71,
  );
}

/**
 * Anisotropic directional streak noise for brushed bronze, lathe turning & travertine strata.
 * Uses independent integer periods along U and V for clean seamless wrap on both axes.
 */
export function directionalStreak(
  x: number,
  y: number,
  periodX = 2,
  periodY = 96,
  octaves = 3,
  seed = 777,
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let px = Math.max(1, Math.round(periodX));
  let py = Math.max(1, Math.round(periodY));
  const count = Math.max(1, Math.min(6, Math.round(octaves)));

  for (let i = 0; i < count; i++) {
    sum += tileableNoise(x + i * 0.113, y + i * 0.271, px, py, seed + i * 53) * amp;
    norm += amp;
    amp *= 0.5;
    px *= 2;
    py *= 2;
  }
  return sum / norm;
}

/**
 * Periodic bilinear upsampler for fast macro-frequency field generation.
 * Copies a lower-res seamless tile field (srcSize x srcSize) into dst (dstSize x dstSize).
 */
export function upsampleFieldBilinear(
  src: Float32Array,
  srcSize: number,
  dst: Float32Array,
  dstSize: number,
): void {
  const ratio = srcSize / dstSize;
  const mask = srcSize - 1;
  const isPow2 = (srcSize & mask) === 0;

  for (let y = 0; y < dstSize; y++) {
    const sy = (y + 0.5) * ratio - 0.5;
    const y0 = Math.floor(sy);
    const fy = sy - y0;
    const wy0 = isPow2 ? y0 & mask : wrapInt(y0, srcSize);
    const wy1 = isPow2 ? (y0 + 1) & mask : wrapInt(y0 + 1, srcSize);
    const row0 = wy0 * srcSize;
    const row1 = wy1 * srcSize;
    const dstRow = y * dstSize;

    for (let x = 0; x < dstSize; x++) {
      const sx = (x + 0.5) * ratio - 0.5;
      const x0 = Math.floor(sx);
      const fx = sx - x0;
      const wx0 = isPow2 ? x0 & mask : wrapInt(x0, srcSize);
      const wx1 = isPow2 ? (x0 + 1) & mask : wrapInt(x0 + 1, srcSize);

      const v00 = src[row0 + wx0] ?? 0;
      const v10 = src[row0 + wx1] ?? 0;
      const v01 = src[row1 + wx0] ?? 0;
      const v11 = src[row1 + wx1] ?? 0;

      const vx0 = v00 + (v10 - v00) * fx;
      const vx1 = v01 + (v11 - v01) * fx;
      dst[dstRow + x] = vx0 + (vx1 - vx0) * fy;
    }
  }
}

/**
 * Separable sliding-window cavity Ambient Occlusion derived from a periodic heightfield.
 * O(size^2) regardless of radius; crevices lower than local mean darken naturally.
 */
export function heightToCavityAO(
  height: Float32Array,
  size: number,
  radius: number,
  strength: number,
  minAO = 0.28,
): Float32Array {
  const count = size * size;
  const r = Math.max(1, Math.min(12, Math.round(radius)));
  const span = 2 * r + 1;
  const invSpan = 1 / span;
  const temp = new Float32Array(count);
  const out = new Float32Array(count);
  const mask = size - 1;
  const isPow2 = (size & mask) === 0;

  // Horizontal wrap blur
  for (let y = 0; y < size; y++) {
    const row = y * size;
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      const wx = isPow2 ? k & mask : wrapInt(k, size);
      sum += height[row + wx] ?? 0;
    }
    temp[row] = sum * invSpan;
    for (let x = 1; x < size; x++) {
      const addX = isPow2 ? (x + r) & mask : wrapInt(x + r, size);
      const subX = isPow2 ? (x - r - 1) & mask : wrapInt(x - r - 1, size);
      sum += (height[row + addX] ?? 0) - (height[row + subX] ?? 0);
      temp[row + x] = sum * invSpan;
    }
  }

  // Vertical wrap blur + cavity occlusion mapping
  for (let x = 0; x < size; x++) {
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      const wy = isPow2 ? k & mask : wrapInt(k, size);
      sum += temp[wy * size + x] ?? 0;
    }
    let avg = sum * invSpan;
    let diff = avg - (height[x] ?? 0);
    out[x] = clamp(1 - (diff > 0 ? diff * strength : 0), minAO, 1);

    for (let y = 1; y < size; y++) {
      const addY = isPow2 ? (y + r) & mask : wrapInt(y + r, size);
      const subY = isPow2 ? (y - r - 1) & mask : wrapInt(y - r - 1, size);
      sum += (temp[addY * size + x] ?? 0) - (temp[subY * size + x] ?? 0);
      avg = sum * invSpan;
      const idx = y * size + x;
      diff = avg - (height[idx] ?? 0);
      out[idx] = clamp(1 - (diff > 0 ? diff * strength : 0), minAO, 1);
    }
  }

  return out;
}

/**
 * Exact wrap-around 3x3 Sobel height-to-tangent-space normal map (OpenGL +Y up).
 *
 * IMPORTANT: Three.js DataTexture defaults to `flipY = false`, meaning array row `y`
 * increases in the +V (+Y tangent UP) direction. Therefore:
 *   nx = -dX * slopeScale
 *   ny = -dY * slopeScale
 *   nz =  1.0
 * This guarantees recessed crevices face inward toward top/side key lights (Gate M3).
 */
export function heightToNormalSobel(
  height: Float32Array,
  size: number,
  strength: number,
): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const scale = strength / 8;
  const mask = size - 1;
  const isPow2 = (size & mask) === 0;

  for (let y = 0; y < size; y++) {
    const ym = isPow2 ? (y - 1) & mask : wrapInt(y - 1, size);
    const yp = isPow2 ? (y + 1) & mask : wrapInt(y + 1, size);
    const rowM = ym * size;
    const rowC = y * size;
    const rowP = yp * size;

    for (let x = 0; x < size; x++) {
      const xm = isPow2 ? (x - 1) & mask : wrapInt(x - 1, size);
      const xp = isPow2 ? (x + 1) & mask : wrapInt(x + 1, size);

      const h00 = height[rowM + xm] ?? 0;
      const h10 = height[rowM + x] ?? 0;
      const h20 = height[rowM + xp] ?? 0;
      const h01 = height[rowC + xm] ?? 0;
      const h21 = height[rowC + xp] ?? 0;
      const h02 = height[rowP + xm] ?? 0;
      const h12 = height[rowP + x] ?? 0;
      const h22 = height[rowP + xp] ?? 0;

      const dX = (h20 + 2 * h21 + h22) - (h00 + 2 * h01 + h02);
      const dY = (h02 + 2 * h12 + h22) - (h00 + 2 * h10 + h20);

      let nx = -dX * scale;
      let ny = -dY * scale;
      let nz = 1;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (rowC + x) * 4;
      const r = ((nx * 0.5 + 0.5) * 255 + 0.5) | 0;
      const g = ((ny * 0.5 + 0.5) * 255 + 0.5) | 0;
      const b = ((nz * 0.5 + 0.5) * 255 + 0.5) | 0;
      out[idx] = r < 0 ? 0 : r > 255 ? 255 : r;
      out[idx + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      out[idx + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
      out[idx + 3] = 255;
    }
  }
  return out;
}

/**
 * Gentle Toksvig-inspired variance folding so high-frequency normal relief raises
 * local roughness slightly, eliminating distant mipmap shimmering on bevels & stone.
 */
export function foldSlopeVarianceIntoRoughness(
  rough: Float32Array,
  height: Float32Array,
  size: number,
  slopeGain: number,
): void {
  const mask = size - 1;
  const isPow2 = (size & mask) === 0;
  for (let y = 0; y < size; y++) {
    const yp = isPow2 ? (y + 1) & mask : wrapInt(y + 1, size);
    const row = y * size;
    const rowP = yp * size;
    for (let x = 0; x < size; x++) {
      const xp = isPow2 ? (x + 1) & mask : wrapInt(x + 1, size);
      const hc = height[row + x] ?? 0;
      const dx = (height[row + xp] ?? 0) - hc;
      const dy = (height[rowP + x] ?? 0) - hc;
      const variance = (dx * dx + dy * dy) * slopeGain;
      const r = rough[row + x] ?? 0.5;
      rough[row + x] = clamp01(Math.sqrt(r * r + Math.min(variance, 0.14)));
    }
  }
}

export function getMaxAnisotropy(renderer: THREE.WebGLRenderer): number {
  const cap = renderer.capabilities?.getMaxAnisotropy?.() ?? 4;
  return Math.max(1, Math.min(8, cap));
}

function configureTiledTexture(
  tex: THREE.DataTexture,
  colorSpace: THREE.ColorSpace,
  anisotropy: number,
): THREE.DataTexture {
  tex.colorSpace = colorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Packs linear AO (R), Roughness (G), and Metalness (B) into a single ORM DataTexture.
 * Strictly configured as NoColorSpace, RepeatWrapping, mipmapped with anisotropy.
 */
export function packORMTexture(
  ao: Float32Array,
  rough: Float32Array,
  metal: Float32Array,
  size: number,
  anisotropy = 8,
): THREE.DataTexture {
  const count = size * size;
  const rgba = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
    const a = ao[i] ?? 1;
    const r = rough[i] ?? 1;
    const m = metal[i] ?? 0;
    const ai = (a * 255 + 0.5) | 0;
    const ri = (r * 255 + 0.5) | 0;
    const mi = (m * 255 + 0.5) | 0;
    const o = i * 4;
    rgba[o] = ai < 0 ? 0 : ai > 255 ? 255 : ai;
    rgba[o + 1] = ri < 0 ? 0 : ri > 255 ? 255 : ri;
    rgba[o + 2] = mi < 0 ? 0 : mi > 255 ? 255 : mi;
    rgba[o + 3] = 255;
  }
  const tex = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
  return configureTiledTexture(tex, THREE.NoColorSpace, anisotropy);
}

/** Wraps an RGBA Uint8Array as a tiled sRGB DataTexture (albedo / emissive). */
export function createSRGBDataTexture(
  rgba: Uint8Array,
  size: number,
  anisotropy = 8,
): THREE.DataTexture {
  const tex = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
  return configureTiledTexture(tex, THREE.SRGBColorSpace, anisotropy);
}

/** Wraps an RGBA Uint8Array as a tiled linear NoColorSpace normal map. */
export function createNormalDataTexture(
  rgba: Uint8Array,
  size: number,
  anisotropy = 8,
): THREE.DataTexture {
  const tex = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
  return configureTiledTexture(tex, THREE.NoColorSpace, anisotropy);
}

/**
 * Generates a radial concentric tangent-direction anisotropyMap for lathe-turned
 * horological bronze hubs and cams.
 *
 * Three.js MeshPhysicalMaterial anisotropyMap encoding:
 * - R: tangent X in [-1, 1] -> [0, 255]
 * - G: tangent Y in [-1, 1] -> [0, 255]
 * - B: directional strength [0, 1] -> [0, 255] (attenuated cleanly at center pole)
 */
export function createRadialAnisotropyMap(size: number): THREE.DataTexture {
  const rgba = new Uint8Array(size * size * 4);
  const invSize = 1 / size;

  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) * invSize;
    const dy = v - 0.5;
    const row = y * size;

    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) * invSize;
      const dx = u - 0.5;
      const dist = Math.sqrt(dx * dx + dy * dy);

      let tx = 1;
      let ty = 0;
      let strength = 0.12;
      if (dist > 1e-4) {
        // Concentric tangent vector perpendicular to radial axis
        tx = -dy / dist;
        ty = dx / dist;
        // Soft pole ramp prevents harsh pinching right on the lathe spindle axis
        strength = lerp(0.18, 1.0, smoothstep(0.015, 0.11, dist));
      }

      const o = (row + x) * 4;
      rgba[o] = clamp(Math.round((tx * 0.5 + 0.5) * 255), 0, 255);
      rgba[o + 1] = clamp(Math.round((ty * 0.5 + 0.5) * 255), 0, 255);
      rgba[o + 2] = clamp(Math.round(strength * 255), 0, 255);
      rgba[o + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
