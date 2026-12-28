/**
 * ANTINODE — 4-Mood Procedural HDR PMREMGenerator IBL System
 *
 * Strictly enforces docs/02-research/3d-photorealism-guide.md:
 * - Synthesizes linear FloatType equirectangular HDR maps (256x128) with zero external fetches.
 * - Explicit dark floor bounce (>= 0.06 linear radiance) keeps AgX shadows lifted (0.02–0.06 sRGB, Gate L5).
 * - Pantheon stone colonnade wall ring + coffered dome collar + brilliant oculus sun aperture (> 6–12 linear).
 * - Warm/cool rim accent strips for authentic metallic bronze/iron/glass specular contrast.
 * - Immediately disposes temporary equirectangular DataTexture, CubeRenderTarget & PMREMGenerator.
 */

import * as THREE from 'three';
import type { MoodEnvRig } from '../contracts';
import type { MoodId } from '../sim/types';
import { clamp01, lerp, smoothstep } from './noise';

type Vec3Tuple = readonly [number, number, number];

interface RimStripSpec {
  dir: THREE.Vector3;
  halfWidth: number;
  halfHeight: number;
  color: Vec3Tuple;
  softness: number;
}

interface MoodHdrSpec {
  keyColor: string;
  keyIntensity: number;
  keyDirection: THREE.Vector3; // normalized vector FROM origin TO sun/key
  fillColor: string;
  fillIntensity: number;
  fogColor: string;
  fogDensity: number;
  skyTopColor: string;
  skyHorizonColor: string;
  exposure: number;
  brazierLightIntensity: number;
  brazierLightColor: string;
  causticStrength: number;
  rainIntensity: number;
  shaftColor: string;
  shaftOpacity: number;
  // Linear HDR radiance authoring parameters
  floorBounce: Vec3Tuple; // guaranteed >= 0.06 linear luminance
  wallBase: Vec3Tuple;
  wallPillarBoost: Vec3Tuple;
  domeShadow: Vec3Tuple;
  oculusSky: Vec3Tuple;
  horizonGlow: Vec3Tuple;
  sunRadiance: Vec3Tuple; // peak linear HDR (> 6–12)
  sunCosInner: number;
  sunCosOuter: number;
  rimStrips: RimStripSpec[];
  brazierRingGlow: number; // 0..1 warm perimeter fire glow points (twilight/squall)
}

function makeDir(x: number, y: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(x, y, z).normalize();
}

function buildMoodSpec(mood: MoodId): MoodHdrSpec {
  switch (mood) {
    case 'morning':
      return {
        keyColor: '#ffdfb4',
        keyIntensity: 5.6,
        // 38° warm golden morning shaft raking diagonally from NW
        keyDirection: makeDir(-0.56, 0.62, -0.55),
        fillColor: '#8cb4ea',
        fillIntensity: 0.78,
        fogColor: '#c8bfa8',
        fogDensity: 0.010,
        skyTopColor: '#4f7ec0',
        skyHorizonColor: '#e8cfa8',
        exposure: 1.08,
        brazierLightIntensity: 1.8,
        brazierLightColor: '#ff9c42',
        causticStrength: 0.62,
        rainIntensity: 0.0,
        shaftColor: '#ffe2b0',
        shaftOpacity: 0.34,
        floorBounce: [0.09, 0.082, 0.074],
        wallBase: [0.16, 0.145, 0.125],
        wallPillarBoost: [0.22, 0.19, 0.145],
        domeShadow: [0.095, 0.105, 0.125],
        oculusSky: [0.72, 1.02, 1.65],
        horizonGlow: [0.68, 0.50, 0.32],
        sunRadiance: [12.5, 9.8, 6.2],
        sunCosInner: 0.992,
        sunCosOuter: 0.945,
        rimStrips: [
          {
            dir: makeDir(0.82, 0.36, 0.44),
            halfWidth: 0.65,
            halfHeight: 0.16,
            color: [1.9, 2.5, 3.8], // cool north-sky bounce rim
            softness: 0.45,
          },
          {
            dir: makeDir(-0.78, 0.18, 0.60),
            halfWidth: 0.55,
            halfHeight: 0.14,
            color: [3.4, 2.4, 1.3], // warm stone bounce kicker
            softness: 0.4,
          },
        ],
        brazierRingGlow: 0.18,
      };

    case 'noon':
      return {
        keyColor: '#fff6e8',
        keyIntensity: 6.2,
        // High-angle crisp midday sun (~68° elevation)
        keyDirection: makeDir(-0.18, 0.93, -0.32),
        fillColor: '#7ebfae',
        fillIntensity: 1.25,
        fogColor: '#b8d0cb',
        fogDensity: 0.010,
        skyTopColor: '#2e6db8',
        skyHorizonColor: '#cfe3de',
        exposure: 1.02,
        brazierLightIntensity: 0.6,
        brazierLightColor: '#ffab52',
        causticStrength: 0.95,
        rainIntensity: 0.0,
        shaftColor: '#f2fffb',
        shaftOpacity: 0.16,
        floorBounce: [0.085, 0.125, 0.118], // emerald shallow pool bounce
        wallBase: [0.19, 0.195, 0.185],
        wallPillarBoost: [0.24, 0.25, 0.23],
        domeShadow: [0.12, 0.15, 0.16],
        oculusSky: [0.95, 1.38, 1.95],
        horizonGlow: [0.58, 0.72, 0.68],
        sunRadiance: [14.0, 13.2, 11.8],
        sunCosInner: 0.993,
        sunCosOuter: 0.952,
        rimStrips: [
          {
            dir: makeDir(0.86, 0.28, -0.42),
            halfWidth: 0.72,
            halfHeight: 0.18,
            color: [1.6, 2.9, 2.6], // emerald alcove bounce
            softness: 0.45,
          },
          {
            dir: makeDir(-0.86, 0.28, 0.42),
            halfWidth: 0.72,
            halfHeight: 0.18,
            color: [2.8, 2.9, 2.6], // sunlit limestone wall bounce
            softness: 0.45,
          },
        ],
        brazierRingGlow: 0.0,
      };

    case 'squall':
      return {
        keyColor: '#c9d8e8',
        keyIntensity: 2.6,
        // Diffused overcast zenith break (~52° elevation)
        keyDirection: makeDir(0.32, 0.79, -0.52),
        fillColor: '#8a9bb0',
        fillIntensity: 1.1,
        fogColor: '#7d8996',
        fogDensity: 0.022,
        skyTopColor: '#4a5869',
        skyHorizonColor: '#96a4b3',
        exposure: 1.14,
        brazierLightIntensity: 2.6,
        brazierLightColor: '#ff9238',
        causticStrength: 0.28,
        rainIntensity: 1.0,
        shaftColor: '#b8cadb',
        shaftOpacity: 0.10,
        floorBounce: [0.072, 0.078, 0.088],
        wallBase: [0.125, 0.135, 0.15],
        wallPillarBoost: [0.14, 0.155, 0.175],
        domeShadow: [0.08, 0.09, 0.108],
        oculusSky: [0.68, 0.78, 0.92],
        horizonGlow: [0.36, 0.41, 0.48],
        sunRadiance: [6.8, 7.5, 8.6], // soft silver cloud aperture > 6 linear
        sunCosInner: 0.96,
        sunCosOuter: 0.84,
        rimStrips: [
          {
            dir: makeDir(-0.85, 0.34, -0.40),
            halfWidth: 0.85,
            halfHeight: 0.22,
            color: [1.8, 2.1, 2.6], // cool silver storm break
            softness: 0.5,
          },
          {
            dir: makeDir(0.0, 0.08, 0.98),
            halfWidth: 0.42,
            halfHeight: 0.14,
            color: [2.4, 1.35, 0.55], // subtle warm brazier counter-rim
            softness: 0.5,
          },
        ],
        brazierRingGlow: 0.42,
      };

    case 'twilight':
      return {
        keyColor: '#86aeeb',
        keyIntensity: 2.3,
        // Cool cobalt storm oculus (~60° elevation)
        keyDirection: makeDir(-0.26, 0.86, -0.44),
        fillColor: '#3c527a',
        fillIntensity: 0.68,
        fogColor: '#263147',
        fogDensity: 0.019,
        skyTopColor: '#142240',
        skyHorizonColor: '#3b4b69',
        exposure: 1.18,
        brazierLightIntensity: 6.5,
        brazierLightColor: '#ff8c36',
        causticStrength: 0.36,
        rainIntensity: 0.18,
        shaftColor: '#7ea8ea',
        shaftOpacity: 0.18,
        // Explicit lifted dark floor bounce (>= 0.06 linear) per Gate L5!
        floorBounce: [0.062, 0.068, 0.086],
        wallBase: [0.078, 0.088, 0.118],
        wallPillarBoost: [0.11, 0.115, 0.145],
        domeShadow: [0.060, 0.072, 0.105],
        oculusSky: [0.46, 0.72, 1.38],
        horizonGlow: [0.22, 0.24, 0.34],
        sunRadiance: [6.4, 8.6, 13.0], // brilliant cool cobalt zenith oculus aperture
        sunCosInner: 0.985,
        sunCosOuter: 0.90,
        rimStrips: [
          {
            dir: makeDir(0.0, 0.08, 0.98),
            halfWidth: 0.62,
            halfHeight: 0.14,
            color: [5.4, 2.55, 0.82], // warm southern Sanctuary Brazier rim bounce
            softness: 0.48,
          },
          {
            dir: makeDir(-0.88, 0.24, 0.40),
            halfWidth: 0.55,
            halfHeight: 0.12,
            color: [3.8, 1.9, 0.68], // flanking torch sconce warm rim
            softness: 0.45,
          },
          {
            dir: makeDir(0.88, 0.24, 0.40),
            halfWidth: 0.55,
            halfHeight: 0.12,
            color: [3.6, 1.85, 0.66], // flanking torch sconce warm rim
            softness: 0.45,
          },
        ],
        brazierRingGlow: 1.0,
      };
  }
}

/**
 * Generates a linear FloatType equirectangular HDR sky/architecture texture (256x128)
 * representing the monumental Pantheon Hydraulic Observatory for a given mood.
 */
function buildEquirectHDR(spec: MoodHdrSpec, width = 256, height = 128): THREE.DataTexture {
  const data = new Float32Array(width * height * 4);
  const dir = new THREE.Vector3();
  const upAxis = new THREE.Vector3(0, 1, 0);
  const altAxis = new THREE.Vector3(0, 0, 1);
  const right = new THREE.Vector3();
  const pUp = new THREE.Vector3();

  // Precompute tangent frames for rim accent strips once per bake
  const frames = spec.rimStrips.map((strip) => {
    const fwd = strip.dir;
    const r = new THREE.Vector3()
      .crossVectors(Math.abs(fwd.y) > 0.98 ? altAxis : upAxis, fwd)
      .normalize();
    const u = new THREE.Vector3().crossVectors(fwd, r).normalize();
    return { strip, right: r, up: u };
  });

  // Perimeter brazier torch directions around lower Pantheon wall ring
  const torchAngles = [
    Math.PI * 0.5, // south Sanctuary Brazier
    Math.PI * 0.25,
    Math.PI * 0.75,
    Math.PI * -0.25,
    Math.PI * -0.75,
  ];

  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    const phi = (1 - v) * Math.PI; // 0 = zenith (+Y), PI = nadir (-Y)
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);

    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const theta = u * Math.PI * 2;
      const dx = sinPhi * Math.cos(theta);
      const dy = cosPhi;
      const dz = sinPhi * Math.sin(theta);
      dir.set(dx, dy, dz);

      // 1. Base hemisphere: explicit dark floor bounce (>= 0.06 linear) -> dome wall -> oculus sky
      const floorToWall = smoothstep(-0.22, 0.02, dy);
      const wallToDome = smoothstep(0.28, 0.44, dy);
      const oculusMask = smoothstep(0.55, 0.66, dy);

      // Pantheon colonnade pilaster modulation around horizon band (16 fluted arches)
      const pillarPattern = 0.5 + 0.5 * Math.cos(theta * 16);
      const cofferPattern = 0.65 + 0.35 * (Math.cos(theta * 12) * Math.cos(dy * 24));
      const archGlow = Math.pow(pillarPattern, 2.2) * (1 - wallToDome) * floorToWall;

      let r = lerp(spec.floorBounce[0], spec.wallBase[0], floorToWall);
      let g = lerp(spec.floorBounce[1], spec.wallBase[1], floorToWall);
      let b = lerp(spec.floorBounce[2], spec.wallBase[2], floorToWall);

      r += spec.wallPillarBoost[0] * archGlow;
      g += spec.wallPillarBoost[1] * archGlow;
      b += spec.wallPillarBoost[2] * archGlow;

      // Coffered dome soffit darkening framing the bright open oculus sky
      r = lerp(r, spec.domeShadow[0] * cofferPattern, wallToDome * (1 - oculusMask));
      g = lerp(g, spec.domeShadow[1] * cofferPattern, wallToDome * (1 - oculusMask));
      b = lerp(b, spec.domeShadow[2] * cofferPattern, wallToDome * (1 - oculusMask));

      // Oculus bright sky aperture
      const zenithGrad = clamp01((dy - 0.55) / 0.45);
      r = lerp(r, spec.oculusSky[0] * lerp(0.85, 1.25, zenithGrad), oculusMask);
      g = lerp(g, spec.oculusSky[1] * lerp(0.85, 1.25, zenithGrad), oculusMask);
      b = lerp(b, spec.oculusSky[2] * lerp(0.85, 1.25, zenithGrad), oculusMask);

      // Warm/cool atmospheric horizon bounce band
      const hBand = Math.exp(-Math.pow((dy - 0.04) / 0.14, 2));
      r += spec.horizonGlow[0] * hBand * 0.42;
      g += spec.horizonGlow[1] * hBand * 0.42;
      b += spec.horizonGlow[2] * hBand * 0.42;

      // 2. Brilliant directional sun / oculus key aperture (> 6–12 linear HDR)
      const sunDot = dir.dot(spec.keyDirection);
      if (sunDot > spec.sunCosOuter) {
        const core = smoothstep(spec.sunCosOuter, spec.sunCosInner, sunDot);
        const halo = Math.pow(clamp01((sunDot - spec.sunCosOuter) / (1 - spec.sunCosOuter)), 2.5);
        r += spec.sunRadiance[0] * (core + halo * 0.25);
        g += spec.sunRadiance[1] * (core + halo * 0.25);
        b += spec.sunRadiance[2] * (core + halo * 0.25);
      }

      // 3. Warm/cool specular rim accent strips
      for (let i = 0; i < frames.length; i++) {
        const f = frames[i];
        if (!f) continue;
        const d = dir.dot(f.strip.dir);
        if (d <= 0) continue;
        right.copy(f.right);
        pUp.copy(f.up);
        const denom = Math.max(d, 1e-4);
        const lx = Math.abs(dir.dot(right) / denom);
        const ly = Math.abs(dir.dot(pUp) / denom);
        const edgeX = 1 - smoothstep(f.strip.halfWidth * (1 - f.strip.softness), f.strip.halfWidth, lx);
        const edgeY = 1 - smoothstep(f.strip.halfHeight * (1 - f.strip.softness), f.strip.halfHeight, ly);
        const mask = edgeX * edgeY;
        r += f.strip.color[0] * mask;
        g += f.strip.color[1] * mask;
        b += f.strip.color[2] * mask;
      }

      // 4. Perimeter brazier & torch sconce glow spots along lower colonnade
      if (spec.brazierRingGlow > 0 && dy > -0.18 && dy < 0.24) {
        const vertMask = Math.exp(-Math.pow((dy - 0.01) / 0.09, 2));
        for (let t = 0; t < torchAngles.length; t++) {
          const ta = torchAngles[t] ?? 0;
          const dTheta = Math.abs(Math.atan2(Math.sin(theta - ta), Math.cos(theta - ta)));
          if (dTheta < 0.28) {
            const spot = Math.exp(-Math.pow(dTheta / 0.11, 2)) * vertMask * spec.brazierRingGlow;
            const scale = t === 0 ? 4.2 : 2.3; // south Sanctuary Brazier brightest
            r += scale * spot;
            g += scale * 0.44 * spot;
            b += scale * 0.12 * spot;
          }
        }
      }

      // Enforce explicit lifted floor radiance safety net (>= 0.06 linear in shadows, Gate L5)
      const lum = r * 0.2126 + g * 0.7152 + b * 0.0722;
      if (lum < 0.06) {
        const lift = 0.06 / Math.max(lum, 1e-4);
        r *= lift;
        g *= lift;
        b *= lift;
      }

      const idx = (y * width + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 1;
    }
  }

  const hdrEquirect = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  hdrEquirect.mapping = THREE.EquirectangularReflectionMapping;
  hdrEquirect.colorSpace = THREE.LinearSRGBColorSpace;
  hdrEquirect.magFilter = THREE.LinearFilter;
  hdrEquirect.minFilter = THREE.LinearFilter;
  hdrEquirect.generateMipmaps = false;
  hdrEquirect.needsUpdate = true;
  return hdrEquirect;
}

/**
 * Checks whether the WebGL context supports linear filtering on FloatType textures
 * so equirectangular HDR baking produces zero console warnings (Gate C6).
 */
function supportsFloatLinear(renderer: THREE.WebGLRenderer): boolean {
  const gl = renderer.getContext();
  if (!gl) return false;
  return gl.getExtension('OES_texture_float_linear') !== null;
}

/**
 * Creates a complete lighting & GGX PMREM IBL rig for one of the 4 ANTINODE moods.
 * Immediately disposes the temporary equirectangular DataTexture and PMREMGenerator.
 */
export function createMoodEnvRig(
  renderer: THREE.WebGLRenderer,
  mood: MoodId,
): MoodEnvRig {
  const spec = buildMoodSpec(mood);
  const hdrEquirect = buildEquirectHDR(spec, 256, 128);
  if (!supportsFloatLinear(renderer)) {
    hdrEquirect.magFilter = THREE.NearestFilter;
    hdrEquirect.minFilter = THREE.NearestFilter;
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(hdrEquirect);

  // Immediately release temporary CPU/GPU equirectangular & PMREM generator buffers
  hdrEquirect.dispose();
  pmrem.dispose();

  let disposed = false;
  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    envRT.dispose();
  };

  return {
    mood,
    envMap: envRT.texture,
    keyColor: new THREE.Color(spec.keyColor),
    keyIntensity: spec.keyIntensity,
    keyDirection: spec.keyDirection.clone(),
    fillColor: new THREE.Color(spec.fillColor),
    fillIntensity: spec.fillIntensity,
    fogColor: new THREE.Color(spec.fogColor),
    fogDensity: spec.fogDensity,
    skyTopColor: new THREE.Color(spec.skyTopColor),
    skyHorizonColor: new THREE.Color(spec.skyHorizonColor),
    exposure: spec.exposure,
    brazierLightIntensity: spec.brazierLightIntensity,
    brazierLightColor: new THREE.Color(spec.brazierLightColor),
    causticStrength: spec.causticStrength,
    rainIntensity: spec.rainIntensity,
    shaftColor: new THREE.Color(spec.shaftColor),
    shaftOpacity: spec.shaftOpacity,
    dispose,
  };
}

/**
 * Captures the actual constructed Pantheon scene (with water hidden) into a 128-res
 * HalfFloat CubeCamera and converts it into a scene-matched GGX PMREM environment map.
 * Disposes all temporary CubeRenderTarget & PMREMGenerator resources before returning.
 * Caller owns the returned THREE.Texture and must call `.dispose()` on teardown.
 */
export function bakeScenePMREM(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  waterMesh: THREE.Object3D | null,
): THREE.Texture {
  const cubeRT = new THREE.WebGLCubeRenderTarget(128, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const cubeCamera = new THREE.CubeCamera(0.2, 80, cubeRT);
  cubeCamera.position.set(0, 1.25, 0);

  const prevWaterVisible = waterMesh ? waterMesh.visible : false;
  const prevToneMapping = renderer.toneMapping;
  const prevRenderTarget = renderer.getRenderTarget();

  try {
    if (waterMesh) waterMesh.visible = false;
    renderer.toneMapping = THREE.NoToneMapping;
    cubeCamera.update(renderer, scene);
  } finally {
    if (waterMesh) waterMesh.visible = prevWaterVisible;
    renderer.toneMapping = prevToneMapping;
    renderer.setRenderTarget(prevRenderTarget);
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileCubemapShader();
  const envRT = pmrem.fromCubemap(cubeRT.texture);

  // Release temporary cube capture & generator immediately (caller owns envRT.texture)
  cubeRT.dispose();
  pmrem.dispose();

  return envRT.texture;
}
