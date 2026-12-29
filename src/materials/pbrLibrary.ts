/**
 * ANTINODE — Procedural PBR Material Library (Zero External Assets)
 *
 * Strictly enforces docs/02-research/3d-photorealism-guide.md:
 * - Gate C1: Albedo/Emissive = SRGBColorSpace; Normal/ORM/Anisotropy = NoColorSpace.
 * - Gate C2: Scalar roughness = 1.0 and metalness = 1.0 whenever ORM maps are bound.
 * - Gate M1: Zero flat uniform hero surfaces; shared heightfield aligns all PBR channels.
 * - Gate M2: Underwater dark slate linear albedo 0.035–0.055 (#32363c–#3f444b sRGB), F0 ≈ 0.004.
 * - Gate M3: OpenGL +Y up Sobel normals + slope-variance roughness fold (anti-shimmer).
 * - Fast CPU bake budget: < 400 ms total startup (measured via performance.now()).
 */

import * as THREE from 'three';
import type { PbrMaterialLibrary } from '../contracts';
import {
  clamp,
  clamp01,
  createNormalDataTexture,
  createRadialAnisotropyMap,
  createSRGBDataTexture,
  directionalStreak,
  foldSlopeVarianceIntoRoughness,
  getMaxAnisotropy,
  heightToCavityAO,
  heightToNormalSobel,
  lerp,
  linearToSrgbU8,
  packORMTexture,
  smoothstep,
  srgbU8ToLinear,
  tileableFBM,
  tileableNoise,
  tileableWorleyInto,
  upsampleFieldBilinear,
  type WorleySample,
} from './noise';

interface BakedMaps {
  map: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  ormMap: THREE.DataTexture;
  emissiveMap?: THREE.DataTexture;
}

const WORLEY_TMP: WorleySample = { f1: 0, f2: 0, edge: 0, cellId: 0 };

function writeRgb(out: Uint8Array, idx: number, r: number, g: number, b: number): void {
  const o = idx * 4;
  const ri = (r + 0.5) | 0;
  const gi = (g + 0.5) | 0;
  const bi = (b + 0.5) | 0;
  out[o] = ri < 0 ? 0 : ri > 255 ? 255 : ri;
  out[o + 1] = gi < 0 ? 0 : gi > 255 ? 255 : gi;
  out[o + 2] = bi < 0 ? 0 : bi > 255 ? 255 : bi;
  out[o + 3] = 255;
}

function writeLinearRgbAsSrgb(out: Uint8Array, idx: number, lr: number, lg: number, lb: number): void {
  const o = idx * 4;
  out[o] = linearToSrgbU8(lr);
  out[o + 1] = linearToSrgbU8(lg);
  out[o + 2] = linearToSrgbU8(lb);
  out[o + 3] = 255;
}

/** Fast low-res FBM field upsampled seamlessly to target `size`. */
function buildFbmField(
  size: number,
  sampleSize: number,
  periodX: number,
  periodY: number,
  octaves: number,
  seed: number,
): Float32Array {
  const res = Math.min(size, Math.max(32, sampleSize));
  const low = new Float32Array(res * res);
  const inv = 1 / res;
  for (let y = 0; y < res; y++) {
    const v = (y + 0.5) * inv;
    const row = y * res;
    for (let x = 0; x < res; x++) {
      low[row + x] = tileableFBM((x + 0.5) * inv, v, periodX, periodY, octaves, seed);
    }
  }
  if (res === size) return low;
  const full = new Float32Array(size * size);
  upsampleFieldBilinear(low, res, full, size);
  return full;
}

/** Fast low-res directional streak field upsampled seamlessly to target `size`. */
function buildStreakField(
  size: number,
  sampleSize: number,
  periodX: number,
  periodY: number,
  octaves: number,
  seed: number,
): Float32Array {
  const res = Math.min(size, Math.max(32, sampleSize));
  const low = new Float32Array(res * res);
  const inv = 1 / res;
  for (let y = 0; y < res; y++) {
    const v = (y + 0.5) * inv;
    const row = y * res;
    for (let x = 0; x < res; x++) {
      low[row + x] = directionalStreak((x + 0.5) * inv, v, periodX, periodY, octaves, seed);
    }
  }
  if (res === size) return low;
  const full = new Float32Array(size * size);
  upsampleFieldBilinear(low, res, full, size);
  return full;
}

/** Fast low-res Worley cellular edge + f1 fields upsampled seamlessly to target `size`. */
function buildWorleyFields(
  size: number,
  sampleSize: number,
  cellsX: number,
  cellsY: number,
  seed: number,
): { f1: Float32Array; edge: Float32Array; cellId: Float32Array } {
  const res = Math.min(size, Math.max(32, sampleSize));
  const lowF1 = new Float32Array(res * res);
  const lowEdge = new Float32Array(res * res);
  const lowId = new Float32Array(res * res);
  const inv = 1 / res;
  for (let y = 0; y < res; y++) {
    const v = (y + 0.5) * inv;
    const row = y * res;
    for (let x = 0; x < res; x++) {
      tileableWorleyInto((x + 0.5) * inv, v, cellsX, cellsY, seed, WORLEY_TMP);
      const idx = row + x;
      lowF1[idx] = clamp01(WORLEY_TMP.f1);
      lowEdge[idx] = clamp01(WORLEY_TMP.edge);
      lowId[idx] = WORLEY_TMP.cellId;
    }
  }
  if (res === size) {
    return { f1: lowF1, edge: lowEdge, cellId: lowId };
  }
  const f1 = new Float32Array(size * size);
  const edge = new Float32Array(size * size);
  const cellId = new Float32Array(size * size);
  upsampleFieldBilinear(lowF1, res, f1, size);
  upsampleFieldBilinear(lowEdge, res, edge, size);
  upsampleFieldBilinear(lowId, res, cellId, size);
  return { f1, edge, cellId };
}

/** Fast deterministic per-texel white micro-hash in [0, 1) (zero trig, zero GC). */
function microHash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Registers all textures from a BakedMaps bundle into a disposal Set. */
function trackMaps(set: Set<THREE.Texture>, maps: BakedMaps): BakedMaps {
  set.add(maps.map);
  set.add(maps.normalMap);
  set.add(maps.ormMap);
  if (maps.emissiveMap) set.add(maps.emissiveMap);
  return maps;
}

/**
 * 1. Submerged Basin Slate — Gate M2 strictly calibrated!
 * Linear albedo centered at 0.035–0.055 (#32363c–#3f444b sRGB), F0 ≈ 0.004 underwater.
 * Subtle staggered ashlar mortar seams + layered mineral cleavage + matte roughness 0.78–0.92.
 */
function bakeSlate(size: number, anisotropy: number): BakedMaps {
  const count = size * size;
  const macro = buildFbmField(size, Math.min(size, 64), 4, 4, 3, 101);
  const strata = buildStreakField(size, Math.min(size, 64), 3, 12, 3, 131);
  const worley = buildWorleyFields(size, Math.min(size, 64), 8, 8, 173);

  const height = new Float32Array(count);
  const rough = new Float32Array(count);
  const metal = new Float32Array(count);
  const albedo = new Uint8Array(count * 4);
  const inv = 1 / size;

  const tilesX = 4;
  const tilesY = 4;

  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) * inv;
    const ty = v * tilesY;
    const rowIdx = Math.floor(ty);
    const fy = ty - rowIdx;
    const row = y * size;
    const stagger = (rowIdx & 1) * 0.5;

    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const u = (x + 0.5) * inv;
      const tx = (u * tilesX + stagger) % tilesX;
      const colIdx = Math.floor(tx);
      const fx = tx - colIdx;

      // Subtle beveled slab mortar seam (never stark grid lines)
      const edgeDistX = Math.min(fx, 1 - fx);
      const edgeDistY = Math.min(fy, 1 - fy);
      const edgeDist = Math.min(edgeDistX, edgeDistY);
      const seamMask = 1 - smoothstep(0.008, 0.028, edgeDist);
      const slabJitter = microHash(colIdx, rowIdx, 199) * 2 - 1;

      const m = macro[idx] ?? 0.5;
      const s = strata[idx] ?? 0.5;
      const wEdge = worley.edge[idx] ?? 0.5;
      const fine = microHash(x, y, 211) - 0.5;
      const fissure = 1 - smoothstep(0.02, 0.09, wEdge);

      const h = clamp01(
        0.58 +
          slabJitter * 0.06 +
          (m - 0.5) * 0.22 +
          (s - 0.5) * 0.14 -
          seamMask * 0.36 -
          fissure * 0.08 +
          fine * 0.025,
      );
      height[idx] = h;

      // Linear reflectance strictly in [0.035, 0.055] across stone faces (Gate M2)
      // Mortar seams dip gently to ~0.026 linear (never #000000!)
      const luma = lerp(0.035, 0.054, clamp01(0.45 + slabJitter * 0.16 + (m - 0.5) * 0.52 + (s - 0.5) * 0.32));
      const warmVein = smoothstep(0.62, 0.85, s) * 0.003;
      const seamDim = 1 - seamMask * 0.34 - fissure * 0.12;
      const lr = (luma * 0.94 + warmVein) * seamDim;
      const lg = (luma * 0.99 + warmVein * 0.5) * seamDim;
      const lb = (luma * 1.11 - warmVein * 0.3) * seamDim;
      writeLinearRgbAsSrgb(albedo, idx, lr, lg, lb);

      // Matte submerged stone roughness: 0.78–0.92
      rough[idx] = clamp(0.80 + (1 - m) * 0.08 + seamMask * 0.06 + fissure * 0.04 + fine * 0.03, 0.78, 0.92);
      metal[idx] = 0;
    }
  }

  const ao = heightToCavityAO(height, size, Math.max(2, Math.round(size / 128)), 2.2, 0.42);
  foldSlopeVarianceIntoRoughness(rough, height, size, 0.35);
  const normal = heightToNormalSobel(height, size, size * 0.011);

  return {
    map: createSRGBDataTexture(albedo, size, anisotropy),
    normalMap: createNormalDataTexture(normal, size, anisotropy),
    ormMap: packORMTexture(ao, rough, metal, size, anisotropy),
  };
}

/**
 * 2. Ivory / Limestone Compass Inlays (#bfb7a8 / #8e8575 sRGB, r: 0.55–0.80).
 */
function bakeIvoryInlay(size: number, anisotropy: number): BakedMaps {
  const count = size * size;
  const macro = buildFbmField(size, Math.min(size, 64), 4, 4, 3, 307);
  const streak = buildStreakField(size, Math.min(size, 64), 2, 16, 3, 317);
  const worley = buildWorleyFields(size, Math.min(size, 64), 7, 7, 331);

  const height = new Float32Array(count);
  const rough = new Float32Array(count);
  const metal = new Float32Array(count);
  const albedo = new Uint8Array(count * 4);

  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const m = macro[idx] ?? 0.5;
      const s = streak[idx] ?? 0.5;
      const wEdge = worley.edge[idx] ?? 0.5;
      const hairline = 1 - smoothstep(0.015, 0.055, wEdge);
      const fine = microHash(x, y, 353) - 0.5;

      const h = clamp01(0.65 + (m - 0.5) * 0.16 + (s - 0.5) * 0.10 - hairline * 0.24 + fine * 0.02);
      height[idx] = h;

      // Blend worn stone (#8e8575) to clean ivory (#bfb7a8)
      const wear = clamp01(0.2 + m * 0.55 + s * 0.25 - hairline * 0.55);
      const r = lerp(142, 191, wear) + fine * 4;
      const g = lerp(133, 183, wear) + fine * 4;
      const b = lerp(117, 168, wear) + fine * 3;
      writeRgb(albedo, idx, r, g, b);

      rough[idx] = clamp(lerp(0.76, 0.56, wear) + hairline * 0.08 + fine * 0.03, 0.55, 0.80);
      metal[idx] = 0;
    }
  }

  const ao = heightToCavityAO(height, size, 2, 2.0, 0.45);
  foldSlopeVarianceIntoRoughness(rough, height, size, 0.25);
  const normal = heightToNormalSobel(height, size, size * 0.008);

  return {
    map: createSRGBDataTexture(albedo, size, anisotropy),
    normalMap: createNormalDataTexture(normal, size, anisotropy),
    ormMap: packORMTexture(ao, rough, metal, size, anisotropy),
  };
}

/**
 * 3 & 4. Shared Roman Travertine Generator (Dry & Wet Tide-Line pair).
 * Uses identical sedimentary strata + Worley pitting so the waterline transition reads seamlessly.
 */
function bakeTravertinePair(
  size: number,
  anisotropy: number,
): { dry: BakedMaps; wet: BakedMaps } {
  const count = size * size;
  const sampleRes = Math.min(size, 64);
  const macro = buildFbmField(size, sampleRes, 4, 4, 3, 401);
  const strata = buildStreakField(size, sampleRes, 2, 24, 3, 419);
  const pits = buildWorleyFields(size, sampleRes, 12, 12, 433);
  const spall = buildWorleyFields(size, sampleRes, 5, 5, 461);

  const height = new Float32Array(count);
  const dryRough = new Float32Array(count);
  const wetRough = new Float32Array(count);
  const metal = new Float32Array(count);
  const dryAlbedo = new Uint8Array(count * 4);
  const wetAlbedo = new Uint8Array(count * 4);
  const inv = 1 / size;

  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) * inv;
    const bandY = (v * 3) % 1;
    const courseIdx = Math.floor(v * 3);
    const stagger = (courseIdx & 1) * 0.5;
    const row = y * size;

    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const u = (x + 0.5) * inv;
      const blockX = (u * 2 + stagger) % 1;
      const colIdx = Math.floor(u * 2 + stagger);

      const seamDist = Math.min(Math.min(blockX, 1 - blockX), Math.min(bandY, 1 - bandY));
      const seam = 1 - smoothstep(0.006, 0.022, seamDist);
      const blockTone = (microHash(colIdx, courseIdx, 479) - 0.5) * 0.08;

      const m = macro[idx] ?? 0.5;
      const s = strata[idx] ?? 0.5;
      const pitF1 = pits.f1[idx] ?? 0.5;
      const pitId = pits.cellId[idx] ?? 0.5;
      const spallEdge = spall.edge[idx] ?? 0.5;
      const fine = microHash(x, y, 491) - 0.5;

      // Authentic porous Roman travertine pits elongated softly along sedimentary bands
      const pitMask = pitId > 0.58 ? 1 - smoothstep(0.05, 0.24, pitF1) : 0;
      const crack = 1 - smoothstep(0.012, 0.05, spallEdge);

      const h = clamp01(
        0.66 +
          blockTone * 0.5 +
          (s - 0.5) * 0.20 +
          (m - 0.5) * 0.16 -
          pitMask * 0.34 -
          seam * 0.38 -
          crack * 0.14 +
          fine * 0.025,
      );
      height[idx] = h;

      // Warm limestone dry base (#c4b59b–#877863 sRGB), darkened inside pores/seams
      const tone = clamp01(0.50 + blockTone + (s - 0.5) * 0.28 + (m - 0.5) * 0.24);
      const grime = clamp01(pitMask * 0.42 + seam * 0.50 + crack * 0.28);
      const drU8 = clamp((lerp(156, 200, tone) * (1 - grime * 0.38) + fine * 5) | 0, 0, 255);
      const dgU8 = clamp((lerp(142, 184, tone) * (1 - grime * 0.40) + fine * 5) | 0, 0, 255);
      const dbU8 = clamp((lerp(118, 156, tone) * (1 - grime * 0.42) + fine * 4) | 0, 0, 255);
      const o = idx * 4;
      dryAlbedo[o] = drU8;
      dryAlbedo[o + 1] = dgU8;
      dryAlbedo[o + 2] = dbU8;
      dryAlbedo[o + 3] = 255;

      // Wet porosity darkening (guide §4.5: fast LUT + quadratic approximation of a^(1+p))
      const lr = srgbU8ToLinear(drU8);
      const lg = srgbU8ToLinear(dgU8);
      const lb = srgbU8ToLinear(dbU8);
      const porosity = clamp01(0.58 + pitMask * 0.28 + grime * 0.18);
      const alg = smoothstep(0.52, 0.85, m) * 0.16;
      const wr = Math.max(0.024, lr * lerp(1.0, lr, porosity) * (1 - alg * 0.4));
      const wg = Math.max(0.028, lg * lerp(1.0, lg, porosity * 0.92));
      const wb = Math.max(0.024, lb * lerp(1.0, lb, porosity) * (1 - alg * 0.2));
      writeLinearRgbAsSrgb(wetAlbedo, idx, wr, wg, wb);

      dryRough[idx] = clamp(0.74 + (1 - s) * 0.10 + pitMask * 0.08 + seam * 0.06 + fine * 0.03, 0.72, 0.92);
      // Wet roughness: mirror-slick film across ridges (0.08), slightly rougher inside deep pits (0.28)
      wetRough[idx] = clamp(0.09 + pitMask * 0.14 + (1 - m) * 0.05 + fine * 0.02, 0.08, 0.28);
      metal[idx] = 0;
    }
  }

  const ao = heightToCavityAO(height, size, Math.max(2, Math.round(size / 128)), 2.5, 0.32);
  foldSlopeVarianceIntoRoughness(dryRough, height, size, 0.35);
  const normalBytes = heightToNormalSobel(height, size, size * 0.017);
  const normalMap = createNormalDataTexture(normalBytes, size, anisotropy);

  return {
    dry: {
      map: createSRGBDataTexture(dryAlbedo, size, anisotropy),
      normalMap,
      ormMap: packORMTexture(ao, dryRough, metal, size, anisotropy),
    },
    wet: {
      map: createSRGBDataTexture(wetAlbedo, size, anisotropy),
      normalMap, // Shared pixel-aligned normal map saves VRAM & ensures exact tide-line match
      ormMap: packORMTexture(ao, wetRough, metal, size, anisotropy),
    },
  };
}

/**
 * 5. Cast Horological Bronze (#785b35 base with oxidized verdigris crevice patina driven by 1 - AO).
 */
function bakeBronzeCast(size: number, anisotropy: number): BakedMaps {
  const count = size * size;
  const sampleRes = Math.min(size, 64);
  const macro = buildFbmField(size, sampleRes, 4, 4, 3, 503);
  const castPits = buildWorleyFields(size, sampleRes, 14, 14, 521);

  const height = new Float32Array(count);
  const rough = new Float32Array(count);
  const metal = new Float32Array(count);
  const albedo = new Uint8Array(count * 4);

  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const m = macro[idx] ?? 0.5;
      const pit = 1 - smoothstep(0.08, 0.34, castPits.f1[idx] ?? 0.5);
      const cell = castPits.cellId[idx] ?? 0.5;
      const sandGrain = microHash(x, y, 541) - 0.5;

      // Fine sand-cast subtle relief & shallow micro-pitting (zero deep sponge craters)
      const h = clamp01(0.62 + (m - 0.5) * 0.16 - pit * (cell > 0.55 ? 0.12 : 0.03) + sandGrain * 0.035);
      height[idx] = h;
    }
  }

  const ao = heightToCavityAO(height, size, Math.max(2, Math.round(size / 128)), 2.2, 0.42);

  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const m = macro[idx] ?? 0.5;
      const aoVal = ao[idx] ?? 1;
      const fine = microHash(x, y, 563) - 0.5;

      // Verdigris crevice grime mask driven directly by (1 - AO) * macro noise
      const patina = smoothstep(0.24, 0.68, (1 - aoVal) * (0.72 + m * 0.80) + smoothstep(0.72, 0.90, m) * 0.25);
      const highlight = smoothstep(0.40, 0.82, m);

      // Aged horological bronze (#785b35 -> rubbed #a67f4a) vs verdigris (#496c5d)
      const br = lerp(118, 174, highlight);
      const bg = lerp(89, 134, highlight);
      const bb = lerp(52, 79, highlight);

      const vr = lerp(58, 78, m);
      const vg = lerp(92, 118, m);
      const vb = lerp(80, 102, m);

      writeRgb(
        albedo,
        idx,
        lerp(br, vr, patina) + fine * 4,
        lerp(bg, vg, patina) + fine * 4,
        lerp(bb, vb, patina) + fine * 3,
      );

      // Bare bronze stays bright metallic & semi-gloss; oxidized verdigris turns matte dielectric
      rough[idx] = clamp(lerp(0.26 + (1 - highlight) * 0.16, 0.82, patina) + fine * 0.03, 0.22, 0.90);
      metal[idx] = clamp(lerp(0.96, 0.22, patina), 0.16, 1.0);
    }
  }

  foldSlopeVarianceIntoRoughness(rough, height, size, 0.26);
  const normal = heightToNormalSobel(height, size, size * 0.0068);

  return {
    map: createSRGBDataTexture(albedo, size, anisotropy),
    normalMap: createNormalDataTexture(normal, size, anisotropy),
    ormMap: packORMTexture(ao, rough, metal, size, anisotropy),
  };
}

/**
 * 6. Brushed Horological Bronze — Concentric radial lathe turning for hubs & cams.
 * Paired with `createRadialAnisotropyMap` and `anisotropy: 0.85`.
 */
function bakeBronzeBrushed(size: number, anisotropy: number): BakedMaps {
  const count = size * size;
  const macro = buildFbmField(size, Math.min(size, 64), 4, 4, 3, 601);
  const rings = new Float32Array(count);
  const height = new Float32Array(count);
  const rough = new Float32Array(count);
  const metal = new Float32Array(count);
  const albedo = new Uint8Array(count * 4);
  const inv = 1 / size;

  // Radial lathe frequencies precomputed per radius bin for ultra-fast generation
  const ringBins = 256;
  const binVal = new Float32Array(ringBins);
  for (let i = 0; i < ringBins; i++) {
    const t = i / ringBins;
    binVal[i] =
      0.5 +
      (tileableNoise(t, 0.25, 42, 4, 613) - 0.5) * 0.45 +
      (tileableNoise(t, 0.75, 96, 4, 631) - 0.5) * 0.32 +
      (microHash(i, 7, 641) - 0.5) * 0.18;
  }

  for (let y = 0; y < size; y++) {
    const dy = (y + 0.5) * inv - 0.5;
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) * inv - 0.5;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const binF = dist * 2 * (ringBins - 1);
      const b0 = clamp(Math.floor(binF), 0, ringBins - 1);
      const b1 = Math.min(b0 + 1, ringBins - 1);
      const ring = lerp(binVal[b0] ?? 0.5, binVal[b1] ?? 0.5, binF - b0);
      const idx = row + x;
      rings[idx] = ring;

      const m = macro[idx] ?? 0.5;
      const fine = microHash(x, y, 653) - 0.5;
      height[idx] = clamp01(0.55 + (ring - 0.5) * 0.36 + (m - 0.5) * 0.12 + fine * 0.03);

      // Warm machined golden bronze (#b88f53–#8a6a3c)
      const sheen = clamp01(0.25 + ring * 0.5 + m * 0.25);
      writeRgb(
        albedo,
        idx,
        lerp(144, 198, sheen) + fine * 4,
        lerp(110, 156, sheen) + fine * 3,
        lerp(64, 95, sheen) + fine * 3,
      );

      rough[idx] = clamp(0.21 + (1 - ring) * 0.14 + (1 - m) * 0.05 + fine * 0.02, 0.20, 0.38);
      metal[idx] = clamp(0.96 + ring * 0.04, 0.94, 1.0);
    }
  }

  const ao = heightToCavityAO(height, size, 2, 1.6, 0.60);
  foldSlopeVarianceIntoRoughness(rough, height, size, 0.22);
  const normal = heightToNormalSobel(height, size, size * 0.0085);

  return {
    map: createSRGBDataTexture(albedo, size, anisotropy),
    normalMap: createNormalDataTexture(normal, size, anisotropy),
    ormMap: packORMTexture(ao, rough, metal, size, anisotropy),
  };
}

/**
 * 7. Cathedral Bell Bronze — Heavy dark aged #5a4a34 with soot-darkened patina cavities.
 */
function bakeBellBronze(size: number, anisotropy: number): BakedMaps {
  const count = size * size;
  const sampleRes = Math.min(size, 64);
  const macro = buildFbmField(size, sampleRes, 4, 4, 3, 701);
  const lathe = buildStreakField(size, sampleRes, 2, 32, 3, 719);
  const pits = buildWorleyFields(size, sampleRes, 12, 12, 733);

  const height = new Float32Array(count);
  const rough = new Float32Array(count);
  const metal = new Float32Array(count);
  const albedo = new Uint8Array(count * 4);

  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const m = macro[idx] ?? 0.5;
      const l = lathe[idx] ?? 0.5;
      const pit = 1 - smoothstep(0.05, 0.28, pits.f1[idx] ?? 0.5);
      const fine = microHash(x, y, 751) - 0.5;
      height[idx] = clamp01(0.60 + (m - 0.5) * 0.20 + (l - 0.5) * 0.14 - pit * 0.22 + fine * 0.03);
    }
  }

  const ao = heightToCavityAO(height, size, Math.max(2, Math.round(size / 128)), 2.5, 0.34);

  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const m = macro[idx] ?? 0.5;
      const aoVal = ao[idx] ?? 1;
      const fine = microHash(x, y, 769) - 0.5;
      const soot = smoothstep(0.22, 0.68, (1 - aoVal) * 0.8 + (1 - m) * 0.52);

      // Aged cathedral bronze #5a4a34 -> soot-darkened recesses #3d3428 (never black)
      const r = lerp(114, 62, soot) + (m - 0.5) * 14 + fine * 4;
      const g = lerp(94, 52, soot) + (m - 0.5) * 12 + fine * 4;
      const b = lerp(66, 40, soot) + (m - 0.5) * 8 + fine * 3;
      writeRgb(albedo, idx, r, g, b);

      rough[idx] = clamp(lerp(0.38, 0.68, soot) + fine * 0.03, 0.36, 0.72);
      metal[idx] = clamp(lerp(0.95, 0.62, soot), 0.55, 0.98);
    }
  }

  foldSlopeVarianceIntoRoughness(rough, height, size, 0.28);
  const normal = heightToNormalSobel(height, size, size * 0.011);

  return {
    map: createSRGBDataTexture(albedo, size, anisotropy),
    normalMap: createNormalDataTexture(normal, size, anisotropy),
    ormMap: packORMTexture(ao, rough, metal, size, anisotropy),
  };
}

/**
 * 8. Bell Strike Rim — Gleaming bare polished bell-metal bronze (r: 0.14–0.22).
 */
function bakeBellStrikeRim(size: number, anisotropy: number): BakedMaps {
  const count = size * size;
  const streak = buildStreakField(size, Math.min(size, 64), 2, 24, 3, 809);
  const scuffs = buildWorleyFields(size, Math.min(size, 64), 9, 9, 823);

  const height = new Float32Array(count);
  const rough = new Float32Array(count);
  const metal = new Float32Array(count);
  const albedo = new Uint8Array(count * 4);

  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const s = streak[idx] ?? 0.5;
      const dent = 1 - smoothstep(0.05, 0.26, scuffs.f1[idx] ?? 0.5);
      const fine = microHash(x, y, 839) - 0.5;

      height[idx] = clamp01(0.65 + (s - 0.5) * 0.12 - dent * 0.16 + fine * 0.02);

      // Luminous bare polished bronze (linear F0 >= 0.50!)
      const shine = clamp01(0.35 + s * 0.45 + (1 - dent) * 0.2);
      writeRgb(
        albedo,
        idx,
        lerp(196, 224, shine) + fine * 3,
        lerp(158, 186, shine) + fine * 3,
        lerp(96, 120, shine) + fine * 2,
      );

      rough[idx] = clamp(0.14 + (1 - s) * 0.05 + dent * 0.03 + fine * 0.015, 0.14, 0.22);
      metal[idx] = 0.99;
    }
  }

  const ao = heightToCavityAO(height, size, 2, 1.2, 0.72);
  const normal = heightToNormalSobel(height, size, size * 0.006);

  return {
    map: createSRGBDataTexture(albedo, size, anisotropy),
    normalMap: createNormalDataTexture(normal, size, anisotropy),
    ormMap: packORMTexture(ao, rough, metal, size, anisotropy),
  };
}

/**
 * 9. Enemy Iron Buoy — Dark cast iron with oxidized rust shoulders & bold rim glints.
 */
function bakeIronBuoy(size: number, anisotropy: number): BakedMaps {
  const count = size * size;
  const sampleRes = Math.min(size, 64);
  const macro = buildFbmField(size, sampleRes, 4, 4, 4, 907);
  const pits = buildWorleyFields(size, sampleRes, 10, 10, 919);

  const height = new Float32Array(count);
  const rough = new Float32Array(count);
  const metal = new Float32Array(count);
  const albedo = new Uint8Array(count * 4);

  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const m = macro[idx] ?? 0.5;
      const pit = 1 - smoothstep(0.06, 0.30, pits.f1[idx] ?? 0.5);
      const fine = microHash(x, y, 941) - 0.5;
      height[idx] = clamp01(0.60 + (m - 0.5) * 0.26 - pit * 0.28 + fine * 0.05);
    }
  }

  const ao = heightToCavityAO(height, size, 2, 2.4, 0.34);

  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const m = macro[idx] ?? 0.5;
      const aoVal = ao[idx] ?? 1;
      const fine = microHash(x, y, 953) - 0.5;

      const rust = smoothstep(0.42, 0.72, (1 - aoVal) * 0.85 + m * 0.55);
      // Bare forged iron (#636871) vs oxidized iron rust (#7e4229)
      const ir = lerp(92, 114, m);
      const ig = lerp(96, 118, m);
      const ib = lerp(104, 126, m);

      const rr = lerp(102, 134, m);
      const rg = lerp(52, 68, m);
      const rb = lerp(34, 42, m);

      writeRgb(
        albedo,
        idx,
        lerp(ir, rr, rust) + fine * 6,
        lerp(ig, rg, rust) + fine * 5,
        lerp(ib, rb, rust) + fine * 4,
      );

      rough[idx] = clamp(lerp(0.32, 0.86, rust) + fine * 0.04, 0.28, 0.92);
      metal[idx] = clamp(lerp(0.95, 0.08, rust), 0.04, 0.98);
    }
  }

  foldSlopeVarianceIntoRoughness(rough, height, size, 0.30);
  const normal = heightToNormalSobel(height, size, size * 0.014);

  return {
    map: createSRGBDataTexture(albedo, size, anisotropy),
    normalMap: createNormalDataTexture(normal, size, anisotropy),
    ormMap: packORMTexture(ao, rough, metal, size, anisotropy),
  };
}

/**
 * 10. Vermilion Enamel Band — Matte/satin #b83a24 figure-ground stripe (zero neon!).
 */
function bakeVermilionBand(size: number, anisotropy: number): BakedMaps {
  const count = size * size;
  const macro = buildFbmField(size, Math.min(size, 64), 4, 4, 3, 1009);
  const chips = buildWorleyFields(size, Math.min(size, 64), 10, 10, 1021);

  const height = new Float32Array(count);
  const rough = new Float32Array(count);
  const metal = new Float32Array(count);
  const albedo = new Uint8Array(count * 4);

  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const m = macro[idx] ?? 0.5;
      const chipMask = smoothstep(0.68, 0.78, (1 - (chips.edge[idx] ?? 1)) * (0.45 + m * 0.75));
      const fine = microHash(x, y, 1039) - 0.5;

      height[idx] = clamp01(0.64 + (m - 0.5) * 0.08 - chipMask * 0.24 + fine * 0.02);

      // Authentic mineral vermilion #b83a24 -> dark primer iron #4e5158 on rare tiny chips
      const pr = lerp(164, 184, m);
      const pg = lerp(48, 58, m);
      const pb = lerp(30, 36, m);
      writeRgb(
        albedo,
        idx,
        lerp(pr, 78, chipMask) + fine * 4,
        lerp(pg, 81, chipMask) + fine * 3,
        lerp(pb, 88, chipMask) + fine * 3,
      );

      rough[idx] = clamp(lerp(0.42 + (1 - m) * 0.14, 0.34, chipMask) + fine * 0.03, 0.32, 0.60);
      metal[idx] = clamp(lerp(0.0, 0.85, chipMask), 0, 0.9);
    }
  }

  const ao = heightToCavityAO(height, size, 2, 1.8, 0.55);
  const normal = heightToNormalSobel(height, size, size * 0.008);

  return {
    map: createSRGBDataTexture(albedo, size, anisotropy),
    normalMap: createNormalDataTexture(normal, size, anisotropy),
    ormMap: packORMTexture(ao, rough, metal, size, anisotropy),
  };
}

/**
 * 11. Obsidian Core — Deep mineral volcanic glass sheen (never #000000!).
 */
function bakeObsidianCore(size: number, anisotropy: number): BakedMaps {
  const count = size * size;
  const macro = buildFbmField(size, Math.min(size, 64), 4, 4, 3, 1103);
  const shells = buildWorleyFields(size, Math.min(size, 64), 6, 6, 1117);

  const height = new Float32Array(count);
  const rough = new Float32Array(count);
  const metal = new Float32Array(count);
  const albedo = new Uint8Array(count * 4);

  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const m = macro[idx] ?? 0.5;
      const conchoidal = Math.sin((shells.f1[idx] ?? 0.5) * 18) * 0.5 + 0.5;
      const fine = microHash(x, y, 1129) - 0.5;

      height[idx] = clamp01(0.58 + (m - 0.5) * 0.14 + (conchoidal - 0.5) * 0.12 + fine * 0.02);

      // Deep slate-obsidian #262934–#383e4d (linear ~0.020–0.045, Gate M2 safe!)
      writeRgb(
        albedo,
        idx,
        lerp(38, 54, m) + conchoidal * 5,
        lerp(41, 58, m) + conchoidal * 5,
        lerp(51, 72, m) + conchoidal * 7,
      );

      rough[idx] = clamp(0.12 + (1 - m) * 0.12 + conchoidal * 0.04 + fine * 0.015, 0.10, 0.30);
      metal[idx] = 0;
    }
  }

  const ao = heightToCavityAO(height, size, 2, 1.4, 0.62);
  const normal = heightToNormalSobel(height, size, size * 0.009);

  return {
    map: createSRGBDataTexture(albedo, size, anisotropy),
    normalMap: createNormalDataTexture(normal, size, anisotropy),
    ormMap: packORMTexture(ao, rough, metal, size, anisotropy),
  };
}

/**
 * 12. Oil Reservoir — Gilded amber bronze paired with thin-film iridescence & clearcoat.
 */
function bakeOilReservoir(size: number, anisotropy: number): BakedMaps {
  const count = size * size;
  const macro = buildFbmField(size, Math.min(size, 64), 4, 4, 3, 1201);
  const ripple = buildStreakField(size, Math.min(size, 64), 3, 10, 2, 1217);

  const height = new Float32Array(count);
  const rough = new Float32Array(count);
  const metal = new Float32Array(count);
  const albedo = new Uint8Array(count * 4);

  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const m = macro[idx] ?? 0.5;
      const r = ripple[idx] ?? 0.5;
      const fine = microHash(x, y, 1229) - 0.5;
      height[idx] = clamp01(0.55 + (m - 0.5) * 0.10 + (r - 0.5) * 0.08 + fine * 0.015);

      // Rich gilded honey-amber bronze
      const tone = clamp01(0.2 + m * 0.5 + r * 0.3);
      writeRgb(albedo, idx, lerp(168, 214, tone), lerp(120, 162, tone), lerp(48, 76, tone));
      rough[idx] = clamp(0.11 + (1 - r) * 0.10 + fine * 0.015, 0.10, 0.24);
      metal[idx] = 0.96;
    }
  }

  const ao = heightToCavityAO(height, size, 2, 1.0, 0.76);
  const normal = heightToNormalSobel(height, size, size * 0.005);

  return {
    map: createSRGBDataTexture(albedo, size, anisotropy),
    normalMap: createNormalDataTexture(normal, size, anisotropy),
    ormMap: packORMTexture(ao, rough, metal, size, anisotropy),
  };
}

/**
 * 13. Brazier Metal — Blackened hammered forged iron with warm soot & subtle bronze tint.
 */
function bakeBrazierMetal(size: number, anisotropy: number): BakedMaps {
  const count = size * size;
  const macro = buildFbmField(size, Math.min(size, 64), 4, 4, 3, 1301);
  const hammer = buildWorleyFields(size, Math.min(size, 64), 11, 11, 1319);

  const height = new Float32Array(count);
  const rough = new Float32Array(count);
  const metal = new Float32Array(count);
  const albedo = new Uint8Array(count * 4);

  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const m = macro[idx] ?? 0.5;
      const dimple = hammer.f1[idx] ?? 0.5;
      const fine = microHash(x, y, 1327) - 0.5;
      height[idx] = clamp01(0.62 - (1 - dimple) * 0.28 + (m - 0.5) * 0.16 + fine * 0.04);
    }
  }

  const ao = heightToCavityAO(height, size, 2, 2.2, 0.36);

  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const m = macro[idx] ?? 0.5;
      const aoVal = ao[idx] ?? 1;
      const fine = microHash(x, y, 1361) - 0.5;
      const soot = smoothstep(0.28, 0.72, (1 - aoVal) * 0.75 + (1 - m) * 0.45);
      const warmTint = smoothstep(0.55, 0.85, m) * 18;

      writeRgb(
        albedo,
        idx,
        lerp(82, 54, soot) + warmTint + fine * 4,
        lerp(78, 52, soot) + warmTint * 0.65 + fine * 4,
        lerp(80, 56, soot) + fine * 4,
      );

      rough[idx] = clamp(lerp(0.42, 0.74, soot) + fine * 0.04, 0.40, 0.78);
      metal[idx] = clamp(lerp(0.94, 0.68, soot), 0.62, 0.96);
    }
  }

  foldSlopeVarianceIntoRoughness(rough, height, size, 0.28);
  const normal = heightToNormalSobel(height, size, size * 0.015);

  return {
    map: createSRGBDataTexture(albedo, size, anisotropy),
    normalMap: createNormalDataTexture(normal, size, anisotropy),
    ormMap: packORMTexture(ao, rough, metal, size, anisotropy),
  };
}

/**
 * 14. Ember Glow — Dark cooled ash charcoal chunks crossed by glowing amber fissures.
 * Paired with `emissiveIntensity: 1.9` so hot seams cross the > 1.30 Bloom threshold!
 */
function bakeEmberGlow(size: number, anisotropy: number): BakedMaps {
  const count = size * size;
  const macro = buildFbmField(size, Math.min(size, 64), 4, 4, 3, 1409);
  const chunks = buildWorleyFields(size, Math.min(size, 64), 7, 7, 1423);

  const height = new Float32Array(count);
  const rough = new Float32Array(count);
  const metal = new Float32Array(count);
  const albedo = new Uint8Array(count * 4);
  const emissive = new Uint8Array(count * 4);

  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const m = macro[idx] ?? 0.5;
      const edge = chunks.edge[idx] ?? 0.5;
      const crack = 1 - smoothstep(0.02, 0.19, edge);
      const heat = clamp01(crack * (0.65 + m * 0.65) + smoothstep(0.72, 0.96, m) * 0.35);
      const fine = microHash(x, y, 1439) - 0.5;

      height[idx] = clamp01(0.72 - crack * 0.44 + (m - 0.5) * 0.16 + fine * 0.05);

      // Cooled charcoal crust (#3c3734) never #000000
      writeRgb(
        albedo,
        idx,
        lerp(60, 128, heat) + fine * 5,
        lerp(54, 62, heat) + fine * 4,
        lerp(50, 32, heat) + fine * 3,
      );

      // Hot glowing amber-orange ember seams
      const eR = heat > 0.05 ? lerp(64, 255, Math.pow(heat, 0.55)) : 0;
      const eG = heat > 0.12 ? lerp(18, 178, Math.pow(heat, 1.15)) : 0;
      const eB = heat > 0.55 ? lerp(0, 74, (heat - 0.55) / 0.45) : 0;
      writeRgb(emissive, idx, eR, eG, eB);

      rough[idx] = clamp(0.84 + (1 - heat) * 0.08 + fine * 0.03, 0.80, 0.95);
      metal[idx] = 0;
    }
  }

  const ao = heightToCavityAO(height, size, 2, 1.8, 0.40);
  const normal = heightToNormalSobel(height, size, size * 0.016);

  return {
    map: createSRGBDataTexture(albedo, size, anisotropy),
    normalMap: createNormalDataTexture(normal, size, anisotropy),
    ormMap: packORMTexture(ao, rough, metal, size, anisotropy),
    emissiveMap: createSRGBDataTexture(emissive, size, anisotropy),
  };
}

/**
 * 15. Glass Ampoule — Crisp clearcoated amber Fresnel glass (zero nested transmission!).
 */
function bakeGlassAmpoule(size: number, anisotropy: number): BakedMaps {
  const count = size * size;
  const macro = buildFbmField(size, Math.min(size, 64), 3, 3, 2, 1511);

  const height = new Float32Array(count);
  const rough = new Float32Array(count);
  const metal = new Float32Array(count);
  const albedo = new Uint8Array(count * 4);

  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const m = macro[idx] ?? 0.5;
      const fine = microHash(x, y, 1523) - 0.5;
      height[idx] = clamp01(0.5 + (m - 0.5) * 0.06 + fine * 0.008);

      // Translucent warm amber optical tint
      writeRgb(albedo, idx, lerp(196, 224, m), lerp(142, 174, m), lerp(68, 96, m));
      rough[idx] = clamp(0.04 + (1 - m) * 0.06 + fine * 0.01, 0.04, 0.12);
      metal[idx] = 0;
    }
  }

  const ao = new Float32Array(count);
  ao.fill(1);
  const normal = heightToNormalSobel(height, size, size * 0.003);

  return {
    map: createSRGBDataTexture(albedo, size, anisotropy),
    normalMap: createNormalDataTexture(normal, size, anisotropy),
    ormMap: packORMTexture(ao, rough, metal, size, anisotropy),
  };
}

type MaterialKey =
  | 'slate'
  | 'ivoryInlay'
  | 'travertineDry'
  | 'travertineWet'
  | 'bronzeCast'
  | 'bronzeBrushed'
  | 'bellBronze'
  | 'bellStrikeRim'
  | 'ironBuoy'
  | 'vermilionBand'
  | 'obsidianCore'
  | 'oilReservoir'
  | 'brazierMetal'
  | 'emberGlow'
  | 'glassAmpoule';

const MATERIAL_KEYS: readonly MaterialKey[] = [
  'slate',
  'ivoryInlay',
  'travertineDry',
  'travertineWet',
  'bronzeCast',
  'bronzeBrushed',
  'bellBronze',
  'bellStrikeRim',
  'ironBuoy',
  'vermilionBand',
  'obsidianCore',
  'oilReservoir',
  'brazierMetal',
  'emberGlow',
  'glassAmpoule',
];

const TEX_SLOTS = [
  'map',
  'normalMap',
  'aoMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'anisotropyMap',
] as const;

type TexSlot = (typeof TEX_SLOTS)[number];

interface BakedTierResources {
  mats: Record<MaterialKey, THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>;
  textures: Set<THREE.Texture>;
  bakeMs: number;
}

function bakeTierResources(
  renderer: THREE.WebGLRenderer,
  tier: 'high' | 'mobile',
): BakedTierResources {
  const t0 = performance.now();
  const anisotropy = getMaxAnisotropy(renderer);
  const heroSize = tier === 'high' ? 512 : 256;
  const accentSize = tier === 'high' ? 256 : 128;

  const textures = new Set<THREE.Texture>();

  const slateMaps = trackMaps(textures, bakeSlate(heroSize, anisotropy));
  const ivoryMaps = trackMaps(textures, bakeIvoryInlay(accentSize, anisotropy));
  const travPair = bakeTravertinePair(heroSize, anisotropy);
  trackMaps(textures, travPair.dry);
  trackMaps(textures, travPair.wet);
  const bronzeCastMaps = trackMaps(textures, bakeBronzeCast(accentSize, anisotropy));
  const bronzeBrushedMaps = trackMaps(textures, bakeBronzeBrushed(accentSize, anisotropy));
  const bellBronzeMaps = trackMaps(textures, bakeBellBronze(accentSize, anisotropy));
  const bellStrikeMaps = trackMaps(textures, bakeBellStrikeRim(accentSize, anisotropy));
  const ironBuoyMaps = trackMaps(textures, bakeIronBuoy(accentSize, anisotropy));
  const vermilionMaps = trackMaps(textures, bakeVermilionBand(accentSize, anisotropy));
  const obsidianMaps = trackMaps(textures, bakeObsidianCore(accentSize, anisotropy));
  const oilMaps = trackMaps(textures, bakeOilReservoir(accentSize, anisotropy));
  const brazierMaps = trackMaps(textures, bakeBrazierMetal(accentSize, anisotropy));
  const emberMaps = trackMaps(textures, bakeEmberGlow(accentSize, anisotropy));
  const glassMaps = trackMaps(textures, bakeGlassAmpoule(accentSize, anisotropy));

  const radialAnisoMap = createRadialAnisotropyMap(accentSize);
  textures.add(radialAnisoMap);

  // NOTE (Gate C2): Scalar roughness=1.0 and metalness=1.0 on EVERY material binding ORM maps!
  const slate = new THREE.MeshPhysicalMaterial({
    name: 'antinode_slate',
    map: slateMaps.map,
    normalMap: slateMaps.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    aoMap: slateMaps.ormMap,
    aoMapIntensity: 0.72,
    roughnessMap: slateMaps.ormMap,
    metalnessMap: slateMaps.ormMap,
    roughness: 1.0,
    metalness: 1.0,
    specularIntensity: 0.1, // F0 ≈ 0.004 underwater dielectric Fresnel (Gate M2)
    ior: 1.333,
    envMapIntensity: 0.55,
  });

  const ivoryInlay = new THREE.MeshPhysicalMaterial({
    name: 'antinode_ivory_inlay',
    map: ivoryMaps.map,
    normalMap: ivoryMaps.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    aoMap: ivoryMaps.ormMap,
    aoMapIntensity: 0.65,
    roughnessMap: ivoryMaps.ormMap,
    metalnessMap: ivoryMaps.ormMap,
    roughness: 1.0,
    metalness: 1.0,
    specularIntensity: 0.42,
    envMapIntensity: 0.7,
  });

  const travertineDry = new THREE.MeshPhysicalMaterial({
    name: 'antinode_travertine_dry',
    map: travPair.dry.map,
    normalMap: travPair.dry.normalMap,
    normalScale: new THREE.Vector2(1.05, 1.05),
    aoMap: travPair.dry.ormMap,
    aoMapIntensity: 0.85,
    roughnessMap: travPair.dry.ormMap,
    metalnessMap: travPair.dry.ormMap,
    roughness: 1.0,
    metalness: 1.0,
    specularIntensity: 0.36,
    envMapIntensity: 0.85,
  });

  const travertineWet = new THREE.MeshPhysicalMaterial({
    name: 'antinode_travertine_wet',
    map: travPair.wet.map,
    normalMap: travPair.wet.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    aoMap: travPair.wet.ormMap,
    aoMapIntensity: 0.85,
    roughnessMap: travPair.wet.ormMap,
    metalnessMap: travPair.wet.ormMap,
    roughness: 1.0,
    metalness: 1.0,
    clearcoat: 0.65,
    clearcoatRoughness: 0.08,
    specularIntensity: 0.78,
    ior: 1.333,
    envMapIntensity: 1.1,
  });

  const bronzeCast = new THREE.MeshPhysicalMaterial({
    name: 'antinode_bronze_cast',
    map: bronzeCastMaps.map,
    normalMap: bronzeCastMaps.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    aoMap: bronzeCastMaps.ormMap,
    aoMapIntensity: 0.85,
    roughnessMap: bronzeCastMaps.ormMap,
    metalnessMap: bronzeCastMaps.ormMap,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: 1.2,
  });

  const bronzeBrushed = new THREE.MeshPhysicalMaterial({
    name: 'antinode_bronze_brushed',
    map: bronzeBrushedMaps.map,
    normalMap: bronzeBrushedMaps.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    aoMap: bronzeBrushedMaps.ormMap,
    aoMapIntensity: 0.6,
    roughnessMap: bronzeBrushedMaps.ormMap,
    metalnessMap: bronzeBrushedMaps.ormMap,
    roughness: 1.0,
    metalness: 1.0,
    anisotropy: 0.85,
    anisotropyMap: radialAnisoMap,
    envMapIntensity: 1.35,
  });

  const bellBronze = new THREE.MeshPhysicalMaterial({
    name: 'antinode_bell_bronze',
    map: bellBronzeMaps.map,
    normalMap: bellBronzeMaps.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    aoMap: bellBronzeMaps.ormMap,
    aoMapIntensity: 0.9,
    roughnessMap: bellBronzeMaps.ormMap,
    metalnessMap: bellBronzeMaps.ormMap,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: 1.15,
  });

  const bellStrikeRim = new THREE.MeshPhysicalMaterial({
    name: 'antinode_bell_strike_rim',
    map: bellStrikeMaps.map,
    normalMap: bellStrikeMaps.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    aoMap: bellStrikeMaps.ormMap,
    aoMapIntensity: 0.45,
    roughnessMap: bellStrikeMaps.ormMap,
    metalnessMap: bellStrikeMaps.ormMap,
    roughness: 1.0,
    metalness: 1.0,
    emissive: new THREE.Color(0xffaa44),
    emissiveIntensity: 0.0, // Driven dynamically for next-chord triad telegraph
    envMapIntensity: 1.45,
  });

  const ironBuoy = new THREE.MeshPhysicalMaterial({
    name: 'antinode_iron_buoy',
    map: ironBuoyMaps.map,
    normalMap: ironBuoyMaps.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    aoMap: ironBuoyMaps.ormMap,
    aoMapIntensity: 0.85,
    roughnessMap: ironBuoyMaps.ormMap,
    metalnessMap: ironBuoyMaps.ormMap,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: 1.25,
  });

  const vermilionBand = new THREE.MeshPhysicalMaterial({
    name: 'antinode_vermilion_band',
    map: vermilionMaps.map,
    normalMap: vermilionMaps.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    aoMap: vermilionMaps.ormMap,
    aoMapIntensity: 0.7,
    roughnessMap: vermilionMaps.ormMap,
    metalnessMap: vermilionMaps.ormMap,
    roughness: 1.0,
    metalness: 1.0,
    clearcoat: 0.25,
    clearcoatRoughness: 0.28,
    envMapIntensity: 0.85,
  });

  const obsidianCore = new THREE.MeshPhysicalMaterial({
    name: 'antinode_obsidian_core',
    map: obsidianMaps.map,
    normalMap: obsidianMaps.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    aoMap: obsidianMaps.ormMap,
    aoMapIntensity: 0.7,
    roughnessMap: obsidianMaps.ormMap,
    metalnessMap: obsidianMaps.ormMap,
    roughness: 1.0,
    metalness: 1.0,
    clearcoat: 0.9,
    clearcoatRoughness: 0.06,
    ior: 1.54,
    specularIntensity: 0.9,
    envMapIntensity: 1.35,
  });

  const oilReservoir = new THREE.MeshPhysicalMaterial({
    name: 'antinode_oil_reservoir',
    map: oilMaps.map,
    normalMap: oilMaps.normalMap,
    normalScale: new THREE.Vector2(0.4, 0.4),
    aoMap: oilMaps.ormMap,
    aoMapIntensity: 0.5,
    roughnessMap: oilMaps.ormMap,
    metalnessMap: oilMaps.ormMap,
    roughness: 1.0,
    metalness: 1.0,
    iridescence: 0.55,
    iridescenceIOR: 1.38,
    iridescenceThicknessRange: [160, 480],
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.4,
  });

  const brazierMetal = new THREE.MeshPhysicalMaterial({
    name: 'antinode_brazier_metal',
    map: brazierMaps.map,
    normalMap: brazierMaps.normalMap,
    normalScale: new THREE.Vector2(1.05, 1.05),
    aoMap: brazierMaps.ormMap,
    aoMapIntensity: 0.85,
    roughnessMap: brazierMaps.ormMap,
    metalnessMap: brazierMaps.ormMap,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: 1.1,
  });

  const emberGlow = new THREE.MeshStandardMaterial({
    name: 'antinode_ember_glow',
    map: emberMaps.map,
    normalMap: emberMaps.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    aoMap: emberMaps.ormMap,
    aoMapIntensity: 0.65,
    roughnessMap: emberMaps.ormMap,
    metalnessMap: emberMaps.ormMap,
    emissiveMap: emberMaps.emissiveMap,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 1.9, // Exceeds Bloom threshold (> 1.30) on glowing fissures
    roughness: 1.0,
    metalness: 1.0,
  });

  const glassAmpoule = new THREE.MeshPhysicalMaterial({
    name: 'antinode_glass_ampoule',
    map: glassMaps.map,
    normalMap: glassMaps.normalMap,
    normalScale: new THREE.Vector2(0.25, 0.25),
    aoMap: glassMaps.ormMap,
    aoMapIntensity: 0.3,
    roughnessMap: glassMaps.ormMap,
    metalnessMap: glassMaps.ormMap,
    roughness: 1.0,
    metalness: 1.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    ior: 1.52,
    specularIntensity: 1.0,
    transmission: 0.0, // Zero nested transmission render pass traps!
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    envMapIntensity: 1.5,
  });

  const bakeMs = performance.now() - t0;

  return {
    mats: {
      slate,
      ivoryInlay,
      travertineDry,
      travertineWet,
      bronzeCast,
      bronzeBrushed,
      bellBronze,
      bellStrikeRim,
      ironBuoy,
      vermilionBand,
      obsidianCore,
      oilReservoir,
      brazierMetal,
      emberGlow,
      glassAmpoule,
    },
    textures,
    bakeMs,
  };
}

function getTexSlot(mat: THREE.Material, slot: TexSlot): THREE.Texture | null {
  const val = (mat as unknown as Record<string, unknown>)[slot];
  return val instanceof THREE.Texture ? val : null;
}

function setTexSlot(mat: THREE.Material, slot: TexSlot, tex: THREE.Texture | null): void {
  (mat as unknown as Record<string, unknown>)[slot] = tex;
}

/**
 * Bakes the complete procedural PBR material library for ANTINODE.
 * Strictly zero external fetches; measures synchronous startup bake duration in `bakeMs`.
 */
export function bakePbrLibrary(
  renderer: THREE.WebGLRenderer,
  tier: 'high' | 'mobile',
): PbrMaterialLibrary {
  const initial = bakeTierResources(renderer, tier);
  let currentTier: 'high' | 'mobile' = tier;
  let textures = initial.textures;
  const activeMats = initial.mats;
  let disposed = false;

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    for (const tex of textures) {
      tex.dispose();
    }
    textures.clear();
    for (const key of MATERIAL_KEYS) {
      activeMats[key].dispose();
    }
  };

  const lib: PbrMaterialLibrary = {
    tier: currentTier,
    slate: activeMats.slate as THREE.MeshPhysicalMaterial,
    ivoryInlay: activeMats.ivoryInlay as THREE.MeshPhysicalMaterial,
    travertineDry: activeMats.travertineDry as THREE.MeshPhysicalMaterial,
    travertineWet: activeMats.travertineWet as THREE.MeshPhysicalMaterial,
    bronzeCast: activeMats.bronzeCast as THREE.MeshPhysicalMaterial,
    bronzeBrushed: activeMats.bronzeBrushed as THREE.MeshPhysicalMaterial,
    bellBronze: activeMats.bellBronze as THREE.MeshPhysicalMaterial,
    bellStrikeRim: activeMats.bellStrikeRim as THREE.MeshPhysicalMaterial,
    ironBuoy: activeMats.ironBuoy as THREE.MeshPhysicalMaterial,
    vermilionBand: activeMats.vermilionBand as THREE.MeshPhysicalMaterial,
    obsidianCore: activeMats.obsidianCore as THREE.MeshPhysicalMaterial,
    oilReservoir: activeMats.oilReservoir as THREE.MeshPhysicalMaterial,
    brazierMetal: activeMats.brazierMetal as THREE.MeshPhysicalMaterial,
    emberGlow: activeMats.emberGlow as THREE.MeshStandardMaterial,
    glassAmpoule: activeMats.glassAmpoule as THREE.MeshPhysicalMaterial,
    bakeMs: initial.bakeMs,

    setTier(
      nextRenderer: THREE.WebGLRenderer,
      nextTier: 'high' | 'mobile',
      sceneToSync?: THREE.Object3D,
    ): boolean {
      if (disposed || nextTier === currentTier) return false;
      const next = bakeTierResources(nextRenderer, nextTier);
      const texSwap = new Map<THREE.Texture, THREE.Texture>();

      for (const key of MATERIAL_KEYS) {
        const dst = activeMats[key];
        const src = next.mats[key];
        let changed = false;
        for (const slot of TEX_SLOTS) {
          const oldTex = getTexSlot(dst, slot);
          const newTex = getTexSlot(src, slot);
          if (oldTex && newTex && oldTex !== newTex) {
            texSwap.set(oldTex, newTex);
          }
          if (oldTex !== newTex) {
            setTexSlot(dst, slot, newTex);
            changed = true;
          }
        }
        if (changed) {
          dst.needsUpdate = true;
        }
      }

      if (sceneToSync && texSwap.size > 0) {
        const remapMat = (mat: THREE.Material): void => {
          let changed = false;
          for (const slot of TEX_SLOTS) {
            const cur = getTexSlot(mat, slot);
            if (!cur) continue;
            const replacement = texSwap.get(cur);
            if (replacement) {
              setTexSlot(mat, slot, replacement);
              changed = true;
            }
          }
          if (changed) {
            mat.needsUpdate = true;
          }
        };
        sceneToSync.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          if (Array.isArray(mesh.material)) {
            for (const m of mesh.material) remapMat(m);
          } else if (mesh.material) {
            remapMat(mesh.material);
          }
        });
      }

      for (const oldTex of textures) {
        oldTex.dispose();
      }
      textures.clear();
      textures = next.textures;

      for (const key of MATERIAL_KEYS) {
        next.mats[key].dispose();
      }

      currentTier = nextTier;
      lib.tier = nextTier;
      lib.bakeMs = next.bakeMs;
      return true;
    },

    dispose,
  };

  return lib;
}
