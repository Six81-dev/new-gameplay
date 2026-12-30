/**
 * src/rendering/renderEngine.ts
 * Complete WebGL2 photorealistic rendering engine for ANTINODE.
 * Connects procedural PBR library, 4-mood HDR PMREM rigs, Pantheon geometry,
 * horological mechanisms, enemy buoys, pooled crown-plume/spark VFX,
 * custom water shader, HDR planar reflection (Desktop) / scene-baked PMREM (Laptop/Mobile),
 * and strict non-feedback N8AO -> opaqueCopyRT -> Water/VFX -> Bloom(1.30) -> AgX+CDL -> SMAA/Grain stack.
 */

import type { Pass } from 'postprocessing';
import * as THREE from 'three';
import type {
  CameraMotion,
  CameraOverride,
  CameraShotId,
  EnemyMeshPool,
  FrameStats,
  GraphicsQuality,
  MechanismsRig,
  MemoryBaseline,
  MoodEnvRig,
  ObservatoryRig,
  PbrMaterialLibrary,
  ProjectedBasinMetrics,
  QualityTier,
  RenderDebugController,
  ScreenToWaterFn,
  SpikePoolRig,
} from '../contracts';
import {
  HAMMER_POSITIONS,
  WORLD_CONSTANTS,
  type HammerCorner,
  type MoodId,
  type SimState,
} from '../sim/types';
import { bakePbrLibrary } from '../materials/pbrLibrary';
import { bakeScenePMREM, createMoodEnvRig } from '../materials/envIbl';
import { createObservatory } from '../geometry/observatory';
import { createMechanisms } from '../geometry/mechanisms';
import { createEnemyMeshPool } from '../geometry/enemies';
import { createSpikePool } from '../geometry/spikePool';
import {
  createWaterMaterial,
  syncCubeUvUniforms,
  type WaterUniforms,
} from './shaders/water.glsl';
import {
  createCrownPlumeMaterial,
  createDropletMaterial,
  createSparkMaterial,
} from './shaders/crownPlume.glsl';
import {
  createDustMoteMaterial,
  createOculusShaftMaterial,
} from './shaders/optics.glsl';
import {
  createPlungeReticleMaterial,
  createTriadShockwaveMaterial,
  createVortexRibbonMaterial,
} from './shaders/diegetic.glsl';
import {
  createPlanarReflection,
  probeHalfFloatRenderTarget,
  type PlanarReflectionPass,
} from './planarReflection';
import { ActionShots, loadActionShots, saveActionShots } from './actionShots';
import { CameraRig, loadCameraMotion, saveCameraMotion } from './cameraRig';
import { createSkyDome } from './shaders/sky.glsl';
import { QualityGovernor } from './qualityGovernor';
import { createPostStack, type PostStack } from './postStack';

export interface RenderEngine extends RenderDebugController {
  readonly tier: QualityTier;
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  readonly getScreenToWater: ScreenToWaterFn;
  init: (initialState: SimState) => Promise<void>;
  /** Water-level close-ups; the main loop uses its time scale and cancels it on input. */
  readonly actionShots: ActionShots;
  setActionShots: (on: boolean) => void;
  getCameraMotion: () => CameraMotion;
  setCameraMotion: (motion: CameraMotion) => void;
  /** Drop camera momentum after a restart or demo exit. */
  resetCameraRig: () => void;
  resize: (cssWidth: number, cssHeight: number) => void;
  /** `prevWave` + `waveMix` blend the last two wave ticks for displays faster (or uneven) vs. 60 Hz. */
  renderFrame: (
    state: SimState,
    dt: number,
    time: number,
    simMs?: number,
    prevWave?: Uint16Array | null,
    waveMix?: number,
  ) => void;
  processSimEvents: (state: SimState) => void;
  getProjectedMetrics: (state: SimState) => ProjectedBasinMetrics;
  dispose: () => void;
}

/** Lets a small scene (see src/launch) reuse this engine with its own staging, light and camera. */
export interface EngineStaging {
  tweakMood?: (rig: MoodEnvRig) => void;
  dress?: (parts: { opaqueScene: THREE.Scene; waterVfxScene: THREE.Scene }) => void;
  /** Sets position, orientation and fov. */
  pose?: (camera: THREE.PerspectiveCamera, aspect: number) => void;
  sky?: { clouds: number };
  /** Per-brazier strength 0..1, read every frame. */
  fires?: () => readonly number[];
  /** A pass drawn over the finished water, before bloom and tone mapping. */
  overWater?: (camera: THREE.PerspectiveCamera) => Pass;
  /** Up to six small coloured lights the water picks up, read every frame. */
  glows?: () => ReadonlyArray<{ x: number; y: number; z: number; color: THREE.Color; power: number }>;
}

interface MoodWaterPalette {
  absorbSigma: [number, number, number];
  scatterTint: number;
  oculusRadius: number;
  oculusCenter: [number, number];
  shaftTilt: number;
  envIntensity: number;
  groundBounce: number;
}

const MOOD_WATER_PALETTES: Record<MoodId, MoodWaterPalette> = {
  morning: {
    absorbSigma: [1.05, 0.40, 0.27],
    scatterTint: 0x0d3a48,
    oculusRadius: 3.6,
    oculusCenter: [0.25, -0.35],
    shaftTilt: 0.32,
    envIntensity: 1.05,
    groundBounce: 0x22262e,
  },
  noon: {
    absorbSigma: [0.92, 0.34, 0.28],
    scatterTint: 0x0a383a,
    oculusRadius: 4.1,
    oculusCenter: [0.0, -0.15],
    shaftTilt: 0.14,
    envIntensity: 1.15,
    groundBounce: 0x1c2c2e,
  },
  squall: {
    absorbSigma: [0.68, 0.56, 0.44],
    scatterTint: 0x13202a,
    oculusRadius: 5.0,
    oculusCenter: [0.0, 0.0],
    shaftTilt: 0.08,
    envIntensity: 0.92,
    groundBounce: 0x181f28,
  },
  twilight: {
    absorbSigma: [0.85, 0.58, 0.32],
    scatterTint: 0x091628,
    oculusRadius: 3.3,
    oculusCenter: [0.0, -0.45],
    shaftTilt: 0.24,
    envIntensity: 0.88,
    groundBounce: 0x1c1714,
  },
};

function detectQualityTier(): QualityTier {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'desktop';
  }
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const minDim = Math.min(window.innerWidth || 1280, window.innerHeight || 720);
  const mobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  if (mobileUa || (coarse && minDim <= 900) || minDim <= 520) {
    return 'mobile';
  }
  const cores = navigator.hardwareConcurrency || 8;
  const dpr = window.devicePixelRatio || 1;
  if (cores <= 4 && dpr >= 2) {
    return 'laptop';
  }
  return 'desktop';
}

function createPlaceholderTexture(): THREE.DataTexture {
  const data = new Uint8Array([0, 0, 0, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createRainStreaks(count: number): {
  mesh: THREE.LineSegments;
  update: (dt: number, active: boolean) => void;
  dispose: () => void;
} {
  const positions = new Float32Array(count * 6);
  const speeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const x = (Math.random() - 0.5) * 14.5;
    const z = (Math.random() - 0.5) * 14.5;
    const y = Math.random() * 10.5;
    speeds[i] = 10.5 + Math.random() * 4.5;
    const len = 0.34 + Math.random() * 0.22;
    positions[i * 6] = x;
    positions[i * 6 + 1] = y;
    positions[i * 6 + 2] = z;
    positions[i * 6 + 3] = x + 0.04;
    positions[i * 6 + 4] = y - len;
    positions[i * 6 + 5] = z + 0.02;
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.LineBasicMaterial({
    color: 0xaec4d8,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  const mesh = new THREE.LineSegments(geom, mat);
  mesh.name = 'SquallRainStreaks';
  mesh.frustumCulled = false;
  mesh.visible = false;

  return {
    mesh,
    update(dt: number, active: boolean): void {
      mesh.visible = active;
      if (!active) return;
      const attr = geom.attributes.position as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < count; i++) {
        const drop = (speeds[i] ?? 12) * dt;
        const base = i * 6;
        let y0 = (arr[base + 1] ?? 0) - drop;
        let y1 = (arr[base + 4] ?? 0) - drop;
        if (y0 < 0.0) {
          const resetH = 9.5 + Math.random() * 2.5;
          const len = y0 - y1;
          y0 = resetH;
          y1 = resetH - len;
        }
        arr[base + 1] = y0;
        arr[base + 4] = y1;
      }
      attr.needsUpdate = true;
    },
    dispose(): void {
      geom.dispose();
      mat.dispose();
    },
  };
}

export function getDefaultGraphicsQuality(tier: QualityTier): GraphicsQuality {
  if (tier === 'mobile') return 'balanced';
  if (tier === 'laptop') return 'high';
  return 'ultra';
}

const QUALITY_STORAGE_KEY = 'antinode_graphics_quality_v1';

function loadGraphicsQuality(tier: QualityTier): GraphicsQuality {
  try {
    const raw = window.localStorage.getItem(QUALITY_STORAGE_KEY);
    if (raw === 'balanced' || raw === 'high' || raw === 'ultra') return raw;
  } catch {
    // Ignore storage access errors
  }
  return getDefaultGraphicsQuality(tier);
}

function saveGraphicsQuality(quality: GraphicsQuality): void {
  try {
    window.localStorage.setItem(QUALITY_STORAGE_KEY, quality);
  } catch {
    // Ignore storage access errors
  }
}

interface QualityPresetSpec {
  dprCap: number;
  shadowSize: number;
  pbrTier: 'high' | 'mobile';
  planarEnabled: boolean;
  aoFullRes: boolean;
  governorEnabled: boolean;
  waterSegs: number;
}

function resolveQualitySpec(quality: GraphicsQuality, tier: QualityTier): QualityPresetSpec {
  const isMobile = tier === 'mobile';
  if (quality === 'balanced') {
    return {
      dprCap: 1.5,
      shadowSize: 1024,
      pbrTier: 'mobile',
      planarEnabled: false,
      aoFullRes: false,
      governorEnabled: true,
      waterSegs: isMobile ? 127 : 191,
    };
  }
  if (quality === 'high') {
    return {
      dprCap: 2.0,
      shadowSize: 2048,
      pbrTier: 'high',
      planarEnabled: false,
      aoFullRes: false,
      governorEnabled: true,
      waterSegs: isMobile ? 127 : 255,
    };
  }
  return {
    dprCap: 2.5,
    shadowSize: isMobile ? 2048 : 4096,
    pbrTier: 'high',
    planarEnabled: true,
    aoFullRes: !isMobile,
    governorEnabled: false,
    waterSegs: isMobile ? 191 : 255,
  };
}

export function createRenderEngine(canvas: HTMLCanvasElement, staging: EngineStaging = {}): RenderEngine {
  const tier = detectQualityTier();
  const isMobile = tier === 'mobile';
  let graphicsQuality: GraphicsQuality = loadGraphicsQuality(tier);
  let activeSpec = resolveQualitySpec(graphicsQuality, tier);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false, // SMAA runs inside EffectComposer (multisampling: 0)
    powerPreference: 'high-performance',
    alpha: false,
    stencil: false,
    preserveDrawingBuffer: false,
  });

  // Gate C3: Renderer never tone maps when EffectComposer runs AgX + sRGB
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = isMobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;

  const canUseHalfFloat = probeHalfFloatRenderTarget(renderer);
  let maxDpr = Math.min(window.devicePixelRatio || 1, activeSpec.dprCap);
  let currentDpr = maxDpr;
  let currentWaterSegs = activeSpec.waterSegs;
  renderer.setPixelRatio(currentDpr);

  let cssW = Math.max(2, window.innerWidth || 1280);
  let cssH = Math.max(2, window.innerHeight || 720);
  renderer.setSize(cssW, cssH, false);

  // Perspective camera: strictly locked 0 deg azimuth facing North (-Z), near=0.1, far=120
  const camera = new THREE.PerspectiveCamera(35.11, cssW / cssH, 0.1, 120.0);

  /** Same pose without shake: aiming and HUD anchors use this so impacts never knock the cursor off. */
  const steadyCamera = camera.clone();
  const cameraRig = new CameraRig();
  cameraRig.setMotion(loadCameraMotion());
  const actionShots = new ActionShots();
  let actionShotsWanted = loadActionShots();
  const syncActionShots = (): void => actionShots.setEnabled(actionShotsWanted && cameraRig.getMotion() !== 'off');
  syncActionShots();

  // Layer A (opaque geometry + slate + bells + hammers + buoys) & Layer B (water + VFX)
  const opaqueScene = new THREE.Scene();
  const waterVfxScene = new THREE.Scene();
  const fog = new THREE.FogExp2(0x1b2029, 0.018);
  opaqueScene.fog = fog;
  opaqueScene.background = new THREE.Color(0x141820);

  const sky = createSkyDome();
  opaqueScene.add(sky.mesh);

  // Key directional light (single dynamic shadow map over 23 m frustum)
  const shadowSize = activeSpec.shadowSize;
  const keyLight = new THREE.DirectionalLight(0xfff0d4, 3.4);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(shadowSize, shadowSize);
  keyLight.shadow.camera.near = 2.0;
  keyLight.shadow.camera.far = 42.0;
  const halfFrustum = 11.5; // 23 m total span -> 0.0112 / 0.0225 m/texel (passes Gate L6 <= 0.025!)
  keyLight.shadow.camera.left = -halfFrustum;
  keyLight.shadow.camera.right = halfFrustum;
  keyLight.shadow.camera.top = halfFrustum;
  keyLight.shadow.camera.bottom = -halfFrustum;
  keyLight.shadow.bias = -0.00022;
  keyLight.shadow.normalBias = 0.024;
  keyLight.shadow.radius = 2.5;
  keyLight.position.set(6, 15, -9);
  opaqueScene.add(keyLight);

  // Physical sky/ground bounce fill (zero raw flat AmbientLight — Gate L3!)
  const hemiLight = new THREE.HemisphereLight(0x6e8cb0, 0x1e2228, 0.65);
  opaqueScene.add(hemiLight);

  // Authoritative 128x128 RGBA16F wave field DataTexture (zero-GC pre-allocated Uint16Array)
  const waveTexData = new Uint16Array(WORLD_CONSTANTS.GRID_SIZE * WORLD_CONSTANTS.GRID_SIZE * 4);
  const waveTex = new THREE.DataTexture(
    waveTexData,
    WORLD_CONSTANTS.GRID_SIZE,
    WORLD_CONSTANTS.GRID_SIZE,
    THREE.RGBAFormat,
    THREE.HalfFloatType,
  );
  waveTex.colorSpace = THREE.NoColorSpace;
  waveTex.minFilter = THREE.LinearFilter;
  waveTex.magFilter = THREE.LinearFilter;
  waveTex.wrapS = THREE.ClampToEdgeWrapping;
  waveTex.wrapT = THREE.ClampToEdgeWrapping;
  waveTex.generateMipmaps = false;
  waveTex.needsUpdate = true;

  const wavePrevData = new Uint16Array(waveTexData.length);
  const wavePrevTex = waveTex.clone();
  wavePrevTex.image = { data: wavePrevData, width: WORLD_CONSTANTS.GRID_SIZE, height: WORLD_CONSTANTS.GRID_SIZE };
  wavePrevTex.needsUpdate = true;

  // Placeholder textures for initial water material construction
  const placeholderBlack = createPlaceholderTexture();

  // Persistent handles initialized in init()
  let pbrLib: PbrMaterialLibrary | null = null;
  let moodRig: MoodEnvRig | null = null;
  let bakedSceneEnv: THREE.Texture | null = null;
  let observatory: ObservatoryRig | null = null;
  let mechanisms: MechanismsRig | null = null;
  let enemies: EnemyMeshPool | null = null;
  let spikePool: SpikePoolRig | null = null;
  let planar: PlanarReflectionPass | null = null;
  let postStack: PostStack | null = null;
  let waterMesh: THREE.Mesh | null = null;
  let waterMat: THREE.ShaderMaterial | null = null;
  let crownPlumeMat: THREE.ShaderMaterial | null = null;
  let dropletMat: THREE.ShaderMaterial | null = null;
  let sparkMat: THREE.ShaderMaterial | null = null;
  let dustMat: THREE.ShaderMaterial | null = null;
  let shaftMesh: THREE.Mesh | null = null;
  let shaftMat: THREE.ShaderMaterial | null = null;
  let plungeReticle: THREE.Mesh | null = null;
  let plungeReticleMat: THREE.ShaderMaterial | null = null;
  let vortexRibbon: THREE.Mesh | null = null;
  let vortexRibbonMat: THREE.ShaderMaterial | null = null;
  let triadShockwave: THREE.Mesh | null = null;
  let triadShockwaveMat: THREE.ShaderMaterial | null = null;
  const rain = createRainStreaks(isMobile ? 160 : 280);
  waterVfxScene.add(rain.mesh);

  // Runtime state
  let currentMood: MoodId = 'morning';
  let activeShot: CameraShotId = 'gameplay';
  let cameraOverride: CameraOverride | null = null;
  let planarUserEnabled = activeSpec.planarEnabled;
  let planarActive = activeSpec.planarEnabled;
  let bicubicEnabled = true;
  let overdriveSmooth = 0;
  let chargeFlare = 0;
  let vortexLockSmooth = 0;
  let trauma = 0;
  let freezeRemainingMs = 0;
  let memoryBaseline: MemoryBaseline = { geometries: 0, textures: 0, programs: 0 };
  let disposed = false;

  // Frame telemetry
  let lastFrameMs = 16.0;
  let lastSimMs = 0.0;
  let lastFps = 60.0;
  // Desktop ladder: 0 full, 1 half-res AO/reflections + 2K shadows, 2 dpr 1.25, 3 dpr 1, 4 no AO, 5 bilinear water.
  let governor = new QualityGovernor(5, activeSpec.aoFullRes ? 0 : 1);
  let pendingQualityStep: number | null = null;
  let lastFrameStamp = 0;
  let viewDistance = 21;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  /** Haze is authored for the 21 m desktop camera; longer framings thin it to keep contrast. */
  let fogBase = fog.density;

  // Reusable scratch objects (zero per-frame heap allocation)
  const tmpTarget = new THREE.Vector3();
  const tmpCamPos = new THREE.Vector3();
  const tmpProj = new THREE.Vector3();
  const tmpBellPos = new THREE.Vector3();
  const tmpRaycaster = new THREE.Raycaster();
  const tmpNdc = new THREE.Vector2();
  const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const tmpHit = new THREE.Vector3();
  const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  // Responsive camera fitter (strictly locked 0 deg azimuth facing North -Z unless demo override active)
  function applyCameraPose(time: number, shakeActive: boolean): void {
    const aspect = cssW / Math.max(cssH, 1);

    if (staging.pose) {
      camera.aspect = aspect;
      staging.pose(camera, aspect);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      steadyCamera.copy(camera);
      if (shakeActive && trauma > 0.002) {
        const amt = trauma * trauma;
        camera.rotation.x += Math.sin(time * 31.7) * amt * 0.012;
        camera.rotation.z += Math.sin(time * 39.1) * amt * 0.012;
      }
      return;
    }

    if (cameraOverride !== null) {
      tmpTarget.set(cameraOverride.target[0], cameraOverride.target[1], cameraOverride.target[2]);
      tmpCamPos.set(cameraOverride.pos[0], cameraOverride.pos[1], cameraOverride.pos[2]);
      let overrideFov = Math.max(27, Math.min(53, cameraOverride.fov));

      // On Portrait phones, pull alternate camera back slightly so macro/low shots stay framed cleanly
      if (aspect < 1.0) {
        const pullScale = 1.38;
        tmpCamPos.sub(tmpTarget).multiplyScalar(pullScale).add(tmpTarget);
        overrideFov = Math.min(52, overrideFov + 7.5);
      }

      const breatheX = shakeActive ? Math.sin(time * 0.25) * 0.008 : 0;
      const breatheY = shakeActive ? Math.cos(time * 0.31) * 0.006 : 0;
      camera.fov = overrideFov;
      camera.aspect = aspect;
      camera.position.set(tmpCamPos.x + breatheX, tmpCamPos.y + breatheY, tmpCamPos.z);
      camera.lookAt(tmpTarget);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      steadyCamera.copy(camera);
      return;
    }

    if (activeShot !== 'gameplay') {
      switch (activeShot) {
        case 'hero_34':
          camera.fov = 35.11;
          tmpCamPos.set(0, 14.85, 14.50);
          tmpTarget.set(0, 0.4, -0.35);
          break;
        case 'grazing_fresnel':
          camera.fov = 32.0;
          tmpCamPos.set(-3.2, 1.55, 7.2);
          tmpTarget.set(0.4, 0.15, -2.5);
          break;
        case 'contact_closeup':
          camera.fov = 34.0;
          tmpCamPos.set(-2.35, 1.05, 5.85);
          tmpTarget.set(-4.14, 0.25, 4.14);
          break;
        case 'shadow_fill':
          camera.fov = 36.0;
          tmpCamPos.set(6.8, 3.8, 5.6);
          tmpTarget.set(-3.8, 1.2, -3.5);
          break;
        case 'specular_clip':
          camera.fov = 34.0;
          tmpCamPos.set(0.0, 2.8, 9.2);
          tmpTarget.set(0.0, 1.4, -3.6);
          break;
        case 'ao_debug':
          camera.fov = 35.11;
          tmpCamPos.set(0, 14.85, 14.50);
          tmpTarget.set(0, 0.4, -0.35);
          break;
      }
      camera.aspect = aspect;
      camera.position.copy(tmpCamPos);
      camera.lookAt(tmpTarget);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      steadyCamera.copy(camera);
      return;
    }

    let vFov: number;
    let pitchDeg: number;
    let dist: number;
    let targetZ: number;
    const targetY = 0.6;

    if (aspect < 1.1) {
      // Phone Portrait
      vFov = 62.0;
      pitchDeg = 36.0;
      dist = 24.8;
      targetZ = 0.6;
    } else if (isMobile || aspect < 1.35) {
      // Phone Landscape / Tablet
      vFov = 43.0;
      pitchDeg = 34.0;
      dist = 14.6;
      targetZ = 0.0;
    } else {
      // Desktop (16:9+ 32 mm equiv.)
      vFov = 43.0;
      pitchDeg = 34.0;
      dist = 14.2;
      targetZ = 0.0;
    }

    if (viewDistance !== dist) {
      viewDistance = dist;
      applyFog(dist);
    }

    camera.aspect = aspect;
    cameraRig.apply(camera, tmpTarget, {
      pitchDeg,
      dist,
      fov: vFov,
      targetY,
      targetZ,
      room: aspect < 1.1 ? 0.3 : 1,
      yawMax: aspect < 1.1 ? 12 : 17,
    });
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    steadyCamera.copy(camera);

    // Close-ups only move what is drawn; aiming keeps using the play view above
    actionShots.apply(camera);

    // Subtle damped rotational trauma impulse on bell hits & Triad detonations
    if (shakeActive && trauma > 0.002 && cameraRig.getMotion() !== 'off') {
      const amt = trauma * trauma * (1 - 0.6 * actionShots.getWeight());
      tmpEuler.set(
        Math.sin(time * 31.7) * amt * 0.018,
        Math.cos(time * 27.3) * amt * 0.014,
        Math.sin(time * 39.1) * amt * 0.012,
        'YXZ',
      );
      camera.rotation.x += tmpEuler.x;
      camera.rotation.y += tmpEuler.y;
      camera.rotation.z += tmpEuler.z;
    }

    camera.updateProjectionMatrix();
  }

  function syncCrownSlotMoodUniforms(): void {
    if (!spikePool || !moodRig) return;
    const pal = MOOD_WATER_PALETTES[currentMood];
    spikePool.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mat = (obj as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
        if (mat?.uniforms && 'uKeyDir' in mat.uniforms && 'uGroundBounce' in mat.uniforms) {
          mat.uniforms.uKeyDir!.value.copy(moodRig!.keyDirection);
          mat.uniforms.uKeyColor!.value.copy(moodRig!.keyColor);
          mat.uniforms.uKeyIntensity!.value = moodRig!.keyIntensity;
          mat.uniforms.uSkyColor!.value.copy(moodRig!.fillColor);
          mat.uniforms.uGroundBounce!.value.setHex(pal.groundBounce);
          mat.uniforms.uFogColor!.value.copy(moodRig!.fogColor);
          mat.uniforms.uSkyTint!.value.copy(moodRig!.skyHorizonColor).lerp(moodRig!.skyTopColor, 0.45);
        }
      }
    });
  }

  function rebuildEnvForMood(mood: MoodId): void {
    currentMood = mood;
    const prevRig = moodRig;
    const prevBaked = bakedSceneEnv;

    const nextRig = createMoodEnvRig(renderer, mood);
    staging.tweakMood?.(nextRig);
    moodRig = nextRig;
    opaqueScene.environment = nextRig.envMap;
    opaqueScene.environmentIntensity = MOOD_WATER_PALETTES[mood].envIntensity;

    // Update lighting, fog, background
    keyLight.color.copy(nextRig.keyColor);
    keyLight.intensity = nextRig.keyIntensity;
    keyLight.position.copy(nextRig.keyDirection).multiplyScalar(18.0);

    hemiLight.color.copy(nextRig.fillColor);
    hemiLight.groundColor.setHex(MOOD_WATER_PALETTES[mood].groundBounce);
    hemiLight.intensity = nextRig.fillIntensity;

    fog.color.copy(nextRig.fogColor);
    fogBase = nextRig.fogDensity;
    renderer.toneMappingExposure = nextRig.exposure;
    const skyU = sky.material.uniforms;
    skyU.uTop!.value.copy(nextRig.skyTopColor);
    skyU.uHorizon!.value.copy(nextRig.skyHorizonColor);
    skyU.uSunDir!.value.copy(nextRig.keyDirection);
    skyU.uSunColor!.value.copy(nextRig.keyColor);
    skyU.uCloud!.value = mood === 'squall' ? 1.2 : mood === 'twilight' ? 0.7 : 0.4;
    if (staging.sky) skyU.uCloud!.value = staging.sky.clouds;
    opaqueScene.background = nextRig.fogColor.clone().multiplyScalar(0.72);

    // Update brazier practical lights (decay = 2!)
    if (observatory) {
      for (const pl of observatory.brazierLights) {
        pl.color.copy(nextRig.brazierLightColor);
        pl.intensity = nextRig.brazierLightIntensity;
        pl.decay = 2;
      }
    }

    // Update volumetric oculus shaft cone
    const pal = MOOD_WATER_PALETTES[mood];
    if (shaftMat && shaftMesh) {
      shaftMat.uniforms.uColor!.value.copy(nextRig.shaftColor);
      shaftMat.uniforms.uOpacity!.value = nextRig.shaftOpacity;
      shaftMesh.position.set(pal.oculusCenter[0], 4.2, pal.oculusCenter[1]);
      shaftMesh.rotation.set(nextRig.keyDirection.z * pal.shaftTilt, 0, -nextRig.keyDirection.x * pal.shaftTilt);
      shaftMesh.visible = nextRig.shaftOpacity > 0.005;
    }

    // Update water uniforms
    if (waterMat) {
      const wu = waterMat.uniforms as WaterUniforms;
      wu.uKeyDir.value.copy(nextRig.keyDirection);
      wu.uKeyColor.value.copy(nextRig.keyColor);
      wu.uKeyIntensity.value = nextRig.keyIntensity;
      wu.uSkyTopColor.value.copy(nextRig.skyTopColor);
      wu.uSkyHorizonColor.value.copy(nextRig.skyHorizonColor);
      wu.uFogColor.value.copy(nextRig.fogColor);
      wu.uAbsorbSigma.value.set(pal.absorbSigma[0], pal.absorbSigma[1], pal.absorbSigma[2]);
      wu.uScatterTint.value.setHex(pal.scatterTint);
      wu.uCausticStrength.value = nextRig.causticStrength;
      wu.uRainIntensity.value = nextRig.rainIntensity;
      wu.uBrazierColor.value.copy(nextRig.brazierLightColor);
      wu.uBrazierIntensity.value = nextRig.brazierLightIntensity;
      wu.uEnvIntensity.value = pal.envIntensity;
      wu.uOculusRadius.value = pal.oculusRadius;
      wu.uOculusCenter.value.set(pal.oculusCenter[0], pal.oculusCenter[1]);
      syncCubeUvUniforms(waterMat, nextRig.envMap);
    }

    // Update droplet & dust uniforms
    if (dropletMat) {
      dropletMat.uniforms.uKeyDir!.value.copy(nextRig.keyDirection);
      dropletMat.uniforms.uKeyColor!.value.copy(nextRig.keyColor);
      dropletMat.uniforms.uKeyIntensity!.value = nextRig.keyIntensity;
    }
    if (dustMat) {
      dustMat.uniforms.uKeyDir!.value.copy(nextRig.keyDirection);
      dustMat.uniforms.uColor!.value.copy(nextRig.shaftColor);
      dustMat.uniforms.uOpacity!.value = mood === 'squall' ? 0.08 : mood === 'twilight' ? 0.22 : 0.30;
    }
    syncCrownSlotMoodUniforms();
    applyFog(viewDistance);

    // Bake scene-matched PMREM for Laptop/Mobile water reflection (water hidden!)
    bakedSceneEnv = null;
    if (!planarActive && observatory && canUseHalfFloat) {
      try {
        const scenePmrem = bakeScenePMREM(renderer, opaqueScene, waterMesh);
        bakedSceneEnv = scenePmrem;
        if (waterMat) {
          syncCubeUvUniforms(waterMat, scenePmrem);
        }
      } catch {
        bakedSceneEnv = null;
      }
    }

    prevBaked?.dispose();
    prevRig?.dispose();
    renderer.shadowMap.needsUpdate = true;
  }

  function setShadowSize(size: number): void {
    if (keyLight.shadow.mapSize.x === size) return;
    keyLight.shadow.mapSize.set(size, size);
    keyLight.shadow.map?.dispose();
    keyLight.shadow.map = null;
    renderer.shadowMap.needsUpdate = true;
  }

  function applyQualityStep(step: number): void {
    if (!postStack) return;
    const full = step === 0 && activeSpec.aoFullRes;
    currentDpr = step <= 1 ? maxDpr : Math.min(maxDpr, step === 2 ? 1.25 : 1.0);
    bicubicEnabled = step < 5;
    postStack.setN8aoEnabled(step < 4);
    postStack.setAoFullRes(full);
    planar?.setFullRes(full);
    setShadowSize(full ? activeSpec.shadowSize : Math.min(activeSpec.shadowSize, 2048));
    renderer.setPixelRatio(currentDpr);
    renderer.setSize(cssW, cssH, false);
    syncResolution();
  }

  function syncResolution(): void {
    postStack?.setSize(cssW, cssH);
    const drawSize = renderer.getDrawingBufferSize(new THREE.Vector2());
    if (waterMat) {
      const wu = waterMat.uniforms as WaterUniforms;
      wu.uResolution.value.set(drawSize.x, drawSize.y);
      wu.uUseBicubic.value = bicubicEnabled ? 1 : 0;
    }
    forEachCrownMaterial((m) => m.uniforms.uResolution!.value.set(drawSize.x, drawSize.y));
  }

  function forEachCrownMaterial(fn: (mat: THREE.ShaderMaterial) => void): void {
    spikePool?.group.traverse((obj) => {
      const mat = (obj as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if (mat?.uniforms && 'uGroundBounce' in mat.uniforms) fn(mat);
    });
  }

  function applyFog(viewDistance: number): void {
    fog.density = fogBase * Math.min(1, 21 / Math.max(viewDistance, 1));
    if (waterMat) (waterMat.uniforms as WaterUniforms).uFogDensity.value = fog.density;
    forEachCrownMaterial((m) => { m.uniforms.uFogDensity!.value = fog.density; });
  }

  const getScreenToWater: ScreenToWaterFn = (clientX, clientY) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    tmpNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    tmpRaycaster.setFromCamera(tmpNdc, steadyCamera);
    const hit = tmpRaycaster.ray.intersectPlane(waterPlane, tmpHit);
    if (!hit) return null;
    return { x: hit.x, z: hit.z };
  };

  return {
    tier,
    renderer,
    camera,
    getScreenToWater,

    async init(initialState: SimState): Promise<void> {
      // 1. Bake single shared procedural PBR cache across all 4 moods
      pbrLib = bakePbrLibrary(renderer, activeSpec.pbrTier);

      // 2. Construct Pantheon architecture, horological mechanisms & enemy rigs
      observatory = createObservatory(pbrLib);
      opaqueScene.add(observatory.group);

      mechanisms = createMechanisms(pbrLib, initialState);
      opaqueScene.add(mechanisms.group);

      enemies = createEnemyMeshPool(pbrLib);
      opaqueScene.add(enemies.group);

      // 3. Pure geometry VFX pool + injected GLSL materials
      spikePool = createSpikePool(tier);
      crownPlumeMat = createCrownPlumeMaterial();
      dropletMat = createDropletMaterial();
      sparkMat = createSparkMaterial();
      dustMat = createDustMoteMaterial();
      spikePool.injectMaterials({
        crownPlumeMaterial: crownPlumeMat,
        dropletMaterial: dropletMat,
        sparkMaterial: sparkMat,
        dustMaterial: dustMat,
      });
      waterVfxScene.add(spikePool.group);

      // 4. Planar reflection pass (enabled on Ultra preset)
      if (activeSpec.planarEnabled) {
        planar = createPlanarReflection(renderer, cssW, cssH, canUseHalfFloat);
        planar.setFullRes(activeSpec.aoFullRes);
      }
      planarActive = planarUserEnabled && planar !== null;

      // 5. Water mesh: matching active preset
      const waterGeom = new THREE.PlaneGeometry(
        WORLD_CONSTANTS.WORLD_SPAN,
        WORLD_CONSTANTS.WORLD_SPAN,
        currentWaterSegs,
        currentWaterSegs,
      );
      waterGeom.rotateX(-Math.PI / 2);

      waterMat = createWaterMaterial(
        waveTex,
        wavePrevTex,
        placeholderBlack,
        placeholderBlack,
        planar ? planar.texture : placeholderBlack,
        placeholderBlack,
      );
      waterMesh = new THREE.Mesh(waterGeom, waterMat);
      waterMesh.name = 'BasinWaterSurface';
      waterMesh.frustumCulled = false;
      waterVfxScene.add(waterMesh);

      // 6. Volumetric oculus sun-shaft cone
      const shaftGeom = new THREE.CylinderGeometry(2.55, 4.45, 9.8, 32, 1, true);
      shaftMat = createOculusShaftMaterial();
      shaftMesh = new THREE.Mesh(shaftGeom, shaftMat);
      shaftMesh.name = 'OculusSunShaft';
      shaftMesh.position.set(0.25, 4.2, -0.35);
      waterVfxScene.add(shaftMesh);

      // 7. Optical-only diegetic world cues
      const reticleGeom = new THREE.PlaneGeometry(1.75, 1.75);
      reticleGeom.rotateX(-Math.PI / 2);
      plungeReticleMat = createPlungeReticleMaterial();
      plungeReticle = new THREE.Mesh(reticleGeom, plungeReticleMat);
      plungeReticle.name = 'DiegeticPlungePenumbra';
      plungeReticle.position.y = 0.04;
      waterVfxScene.add(plungeReticle);

      const ribbonGeom = new THREE.PlaneGeometry(0.95, 1.0, 1, 16);
      ribbonGeom.translate(0, 0.5, 0);
      ribbonGeom.rotateX(-Math.PI / 2);
      vortexRibbonMat = createVortexRibbonMaterial();
      vortexRibbon = new THREE.Mesh(ribbonGeom, vortexRibbonMat);
      vortexRibbon.name = 'DiegeticVortexRibbon';
      vortexRibbon.position.y = 0.05;
      vortexRibbon.visible = false;
      waterVfxScene.add(vortexRibbon);

      const shockGeom = new THREE.PlaneGeometry(13.2, 13.2);
      shockGeom.rotateX(-Math.PI / 2);
      triadShockwaveMat = createTriadShockwaveMaterial();
      triadShockwave = new THREE.Mesh(shockGeom, triadShockwaveMat);
      triadShockwave.name = 'DiegeticTriadShockwave';
      triadShockwave.position.y = 0.14;
      triadShockwave.visible = false;
      waterVfxScene.add(triadShockwave);

      staging.dress?.({ opaqueScene, waterVfxScene });

      // 8. Build post-processing stack (strict two-layer non-feedback order!)
      postStack = createPostStack({
        renderer,
        opaqueScene,
        waterVfxScene,
        camera,
        tier,
        canUseHalfFloat,
        ...(staging.overWater && canUseHalfFloat ? { overWater: staging.overWater(camera) } : {}),
        onBindOpaque: (colorTex, depthTex) => {
          if (!waterMat) return;
          const wu = waterMat.uniforms as WaterUniforms;
          wu.uOpaqueColor.value = colorTex;
          forEachCrownMaterial((m) => { m.uniforms.uOpaqueColor!.value = colorTex; });
          // Shadow map was just rendered by the opaque pass
          const shadowTex = keyLight.shadow.map?.texture ?? null;
          wu.uShadowMap.value = shadowTex;
          wu.uHasShadow.value = shadowTex ? 1 : 0;
          wu.uShadowMatrix.value.copy(keyLight.shadow.matrix);
          wu.uShadowTexel.value = 1 / keyLight.shadow.mapSize.x;
          if (depthTex) {
            wu.uOpaqueDepth.value = depthTex;
          }
        },
      });
      postStack.setQualityPreset(graphicsQuality);

      applyQualityStep(governor.step);
      (waterMat.uniforms as WaterUniforms).uHasPlanar.value = planarActive && planar ? 1 : 0;

      // 9. Apply initial mood, camera framing, and sync geometry
      applyCameraPose(0, false);
      rebuildEnvForMood(initialState.mood);
      observatory.setElliptical(initialState.ellipticalBasin);
      mechanisms.updateFromSim(initialState, 0, 0.016);
      enemies.updateFromSim(initialState.enemies, initialState.ampoules, 0);

      // 10. Pre-compile all WebGL2 shaders behind the loading curtain (Gate C7)
      try {
        if (typeof renderer.compileAsync === 'function') {
          await Promise.all([
            renderer.compileAsync(opaqueScene, camera),
            renderer.compileAsync(waterVfxScene, camera),
          ]);
        } else {
          renderer.compile(opaqueScene, camera);
          renderer.compile(waterVfxScene, camera);
        }
      } catch {
        // Safe fallback on restricted drivers / headless software renderers
      }

      // Snapshot clean memory baseline for disposal audits (Gate C7)
      memoryBaseline = {
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        programs: renderer.info.programs?.length ?? 0,
      };
    },

    actionShots,
    setActionShots(on): void {
      actionShotsWanted = on;
      saveActionShots(on);
      syncActionShots();
    },
    getCameraMotion: () => cameraRig.getMotion(),
    setCameraMotion(motion): void {
      cameraRig.setMotion(motion);
      saveCameraMotion(motion);
      syncActionShots();
    },
    resetCameraRig: () => {
      cameraRig.reset();
      actionShots.reset();
    },

    resize(nextCssW: number, nextCssH: number): void {
      if (disposed) return;
      cssW = Math.max(2, Math.floor(nextCssW));
      cssH = Math.max(2, Math.floor(nextCssH));
      renderer.setPixelRatio(currentDpr);
      renderer.setSize(cssW, cssH, false);
      syncResolution();
      planar?.setSize(cssW, cssH);
      applyCameraPose(0, false);
    },

    processSimEvents(state: SimState): void {
      if (!spikePool) return;
      const ev = state.events;
      if (cameraOverride === null) {
        cameraRig.onEvents(ev);
        actionShots.onTick(state);
      }

      for (const sp of ev.spikes) {
        spikePool.spawnSpike(sp.x, sp.z, sp.strength, sp.deadCenter);
      }
      for (const burst of ev.sparkBursts) {
        spikePool.spawnSparkBurst(
          burst.x,
          burst.y,
          burst.z,
          burst.dirX,
          burst.dirY,
          burst.dirZ,
          burst.intensity,
        );
      }
      if (ev.chargeThresholdTick !== null) {
        chargeFlare = Math.max(chargeFlare, ev.chargeThresholdTick >= 1.0 ? 1.0 : 0.72);
      }
      if (ev.vortexLocked) {
        vortexLockSmooth = 1.0;
      }
      if (ev.cameraTraumaAdd > 0) {
        const shakeScale = reducedMotion?.matches ? 0 : 1;
        trauma = Math.min(1.0, trauma + ev.cameraTraumaAdd * shakeScale);
      }
    },

    renderFrame(state, dt, time, simMs = 0, prevWave = null, waveMix = 1): void {
      if (disposed || !postStack || !waterMat || !observatory || !mechanisms || !enemies || !spikePool) {
        return;
      }

      const frameStart = performance.now();
      lastSimMs = simMs;
      if (pendingQualityStep !== null) {
        applyQualityStep(pendingQualityStep);
        pendingQualityStep = null;
      }

      if (freezeRemainingMs > 0) {
        freezeRemainingMs = Math.max(0, freezeRemainingMs - dt * 1000);
        postStack.render(0);
        return;
      }

      // Sync mood & elliptical alcove layout dynamically when waves advance
      if (state.mood !== currentMood) {
        rebuildEnvForMood(state.mood);
      }
      observatory.setElliptical(state.ellipticalBasin);

      // Decay camera trauma & visual pop cues smoothly
      trauma = Math.max(0, trauma - dt * 2.15);
      chargeFlare = Math.max(0, chargeFlare - dt * 3.2);
      vortexLockSmooth = Math.max(0, vortexLockSmooth - dt * 2.8);
      overdriveSmooth = THREE.MathUtils.lerp(
        overdriveSmooth,
        state.overdriveActive ? 1.0 : 0.0,
        Math.min(1, dt * 6.5),
      );

      if (cameraOverride === null) cameraRig.update(state, dt);
      applyCameraPose(time, state.phase !== 'title');

      // Zero-GC upload of authoritative 128x128 RGBA16F wave field
      waveTexData.set(state.waveField.packedRGBA16F);
      waveTex.needsUpdate = true;
      if (prevWave) {
        wavePrevData.set(prevWave);
        wavePrevTex.needsUpdate = true;
      }
      (waterMat.uniforms as WaterUniforms).uWaveMix.value = prevWave ? waveMix : 1;
      if (staging.glows) {
        const gu = waterMat.uniforms as WaterUniforms;
        const glows = staging.glows().slice(0, 6);
        gu.uGlowCount.value = glows.length;
        glows.forEach((g, i) => {
          gu.uGlowPos.value[i]!.set(g.x, g.y, g.z, g.power);
          gu.uGlowColor.value[i]!.copy(g.color);
        });
      }
      sky.material.uniforms.uTime!.value = time;

      // Update world geometry & VFX pools
      observatory.update(time, currentMood);
      if (staging.fires) {
        staging.fires().forEach((f, i) => {
          const flame = observatory!.brazierFlames[i];
          const light = observatory!.brazierLights[i];
          if (!flame || !light) return;
          flame.visible = f > 0.02;
          flame.scale.multiplyScalar(f);
          light.intensity *= f;
        });
      }
      mechanisms.updateFromSim(state, time, dt);
      // The aiming stylus means nothing in a close-up and tends to block the subject
      mechanisms.stylusGroup.visible = actionShots.getWeight() < 0.35;
      enemies.updateFromSim(state.enemies, state.ampoules, time);
      spikePool.update(dt, time, state);
      rain.update(dt, currentMood === 'squall');

      // Update volumetric shaft & dust drift
      if (shaftMat) shaftMat.uniforms.uTime!.value = time;
      if (dustMat) dustMat.uniforms.uTime!.value = time;

      // Update crown-plume overdrive state
      if (crownPlumeMat) {
        crownPlumeMat.uniforms.uOverdrive!.value = overdriveSmooth;
      }

      // Update optical diegetic LMB plunge penumbra
      if (plungeReticle && plungeReticleMat) {
        const showReticle = state.stylusLift > 0.05 || chargeFlare > 0.02;
        plungeReticle.visible = showReticle;
        plungeReticle.position.set(state.stylusX, 0.04, state.stylusZ);
        const s = THREE.MathUtils.lerp(0.65, 1.35, state.plungeChargeNorm);
        plungeReticle.scale.set(s, 1, s);
        plungeReticleMat.uniforms.uCharge!.value = state.plungeChargeNorm;
        plungeReticleMat.uniforms.uActive!.value = Math.max(state.stylusLift, chargeFlare);
        plungeReticleMat.uniforms.uTime!.value = time;
        plungeReticleMat.uniforms.uFlare!.value = chargeFlare;
      }

      // Update curved optical RMB Rankine vortex foam ribbon
      if (vortexRibbon && vortexRibbonMat) {
        const aim = state.vortex.aimDir;
        if (state.vortex.active && aim && Math.hypot(aim.x, aim.z) > 0.05) {
          vortexRibbon.visible = true;
          vortexRibbon.position.set(state.vortex.x, 0.06, state.vortex.z);
          const angle = Math.atan2(aim.x, aim.z);
          vortexRibbon.rotation.set(0, angle, 0);
          vortexRibbon.scale.set(1.0, 4.6, 1.0);
          vortexRibbonMat.uniforms.uTime!.value = time;
          vortexRibbonMat.uniforms.uStrength!.value = Math.min(1, Math.abs(state.vortex.circulation) / 2.2);
          vortexRibbonMat.uniforms.uLocked!.value = Math.max(vortexLockSmooth, state.vortex.lockGlint);
        } else {
          vortexRibbon.visible = false;
        }
      }

      // Update Triad I -> IV -> V sweeping golden dome-ring shockwave
      if (triadShockwave && triadShockwaveMat) {
        if (state.triadShockwaveTimer > 0.001) {
          triadShockwave.visible = true;
          const progress = THREE.MathUtils.clamp(state.triadShockwaveRadius / 6.8, 0, 1);
          triadShockwaveMat.uniforms.uProgress!.value = progress;
          triadShockwaveMat.uniforms.uOpacity!.value = (1 - progress) * Math.min(1, state.triadShockwaveTimer * 2.2);
        } else {
          triadShockwave.visible = false;
        }
      }

      // Update water shader uniforms
      const wu = waterMat.uniforms as WaterUniforms;
      wu.uTime.value = time;
      wu.uElliptical.value = state.ellipticalBasin ? 1.0 : 0.0;
      wu.uOverdrive.value = overdriveSmooth;
      wu.uHasPlanar.value = planarActive && planar ? 1.0 : 0.0;
      wu.uUseBicubic.value = bicubicEnabled ? 1.0 : 0.0;
      wu.uVortexInfo.value.set(
        state.vortex.x,
        state.vortex.z,
        state.vortex.active ? state.vortex.circulation : 0.0,
        state.vortex.coreRadius,
      );
      wu.uVortexLockGlint.value = Math.max(vortexLockSmooth, state.vortex.lockGlint);

      const nodes = wu.uConvergenceNodes.value;
      for (let i = 0; i < 4; i++) {
        const cn = state.convergenceNodes[i];
        const target = nodes[i];
        if (target) {
          if (cn) {
            target.set(cn.x, cn.z, cn.intensity, 0);
          } else {
            target.set(0, 0, 0, 0);
          }
        }
      }

      // Pass 0: HDR Planar Reflection (Desktop tier, when enabled)
      if (planarActive && planar) {
        planar.render(renderer, opaqueScene, camera, [
          plungeReticle!,
          vortexRibbon!,
          triadShockwave!,
        ]);
      }

      // Pass A -> opaqueCopyRT -> Pass B (Water+VFX) -> Pass C (Bloom 1.30 -> AgX+CDL -> SMAA/Grain)
      postStack.render(dt);

      lastFrameMs = performance.now() - frameStart;
      lastFps = dt > 1e-4 ? THREE.MathUtils.lerp(lastFps, Math.min(144, 1 / dt), 0.1) : lastFps;

      const interval = lastFrameStamp > 0 ? frameStart - lastFrameStamp : 0;
      lastFrameStamp = frameStart;
      if (activeSpec.governorEnabled) {
        const nextStep = governor.sample(interval);
        // Resizing wipes the canvas, so never do it after drawing: that showed as a black frame
        if (nextStep !== null) pendingQualityStep = Math.max(activeSpec.aoFullRes ? 0 : 1, nextStep);
      }
    },

    getProjectedMetrics(state: SimState): ProjectedBasinMetrics {
      const rect = canvas.getBoundingClientRect();
      const w = rect.width || cssW;
      const h = rect.height || cssH;
      const projectPt = (x: number, y: number, z: number): { x: number; y: number; visible: boolean } => {
        tmpProj.set(x, y, z).project(steadyCamera);
        return {
          x: rect.left + (tmpProj.x * 0.5 + 0.5) * w,
          y: rect.top + (-tmpProj.y * 0.5 + 0.5) * h,
          visible: tmpProj.z >= -1 && tmpProj.z <= 1,
        };
      };

      const center = projectPt(0, 0, 0);
      const north = projectPt(0, 0, -WORLD_CONSTANTS.BASIN_RADIUS);
      const south = projectPt(0, 0, WORLD_CONSTANTS.BASIN_RADIUS);
      const west = projectPt(-WORLD_CONSTANTS.BASIN_RADIUS, 0, 0);
      const east = projectPt(WORLD_CONSTANTS.BASIN_RADIUS, 0, 0);

      const corners: HammerCorner[] = ['NW', 'NE', 'SW', 'SE'];
      const hammerScreenPos = {} as Record<HammerCorner, { x: number; y: number; visible: boolean }>;
      for (const c of corners) {
        const hp = mechanisms?.hammerWorldPoints[c] ?? null;
        if (hp) {
          hammerScreenPos[c] = projectPt(hp.x, hp.y, hp.z);
        } else {
          const fallback = HAMMER_POSITIONS[c];
          hammerScreenPos[c] = projectPt(fallback.x, 0.45, fallback.z);
        }
      }

      const bellScreenPos = state.bells.map((b, idx) => {
        if (mechanisms) {
          mechanisms.getBellStrikeWorldPos(idx, tmpBellPos);
          const p = projectPt(tmpBellPos.x, tmpBellPos.y, tmpBellPos.z);
          return { x: p.x, y: p.y, degree: b.degree };
        }
        const p = projectPt(b.x, b.y - b.ropeLength, b.z);
        return { x: p.x, y: p.y, degree: b.degree };
      });

      return {
        centerX: center.x,
        centerY: center.y,
        northY: north.y,
        southY: south.y,
        diameterPx: Math.abs(east.x - west.x),
        heightPx: Math.abs(south.y - north.y),
        hammerScreenPos,
        bellScreenPos,
      };
    },

    setMood(id: MoodId): void {
      rebuildEnvForMood(id);
    },

    setCameraShot(shotId: CameraShotId): void {
      activeShot = shotId;
      cameraOverride = null;
      postStack?.setAoDebug(shotId === 'ao_debug');
      applyCameraPose(0, false);
    },

    setCameraOverride(override: CameraOverride | null): void {
      cameraOverride = override;
      if (override !== null) {
        applyCameraPose(0, false);
      } else {
        applyCameraPose(0, false);
      }
    },

    projectWorldToScreen(x: number, y: number, z: number): { x: number; y: number; visible: boolean } {
      tmpProj.set(x, y, z).project(camera);
      const visible = tmpProj.z >= -1 && tmpProj.z <= 1;
      return {
        x: (tmpProj.x * 0.5 + 0.5) * cssW,
        y: (-tmpProj.y * 0.5 + 0.5) * cssH,
        visible,
      };
    },

    clearVfx(): void {
      spikePool?.clear();
    },

    stepVfx(dt: number, time: number, state: SimState): void {
      spikePool?.update(dt, time, state);
    },

    setAoDebug(enabled: boolean): void {
      postStack?.setAoDebug(enabled);
    },

    setPlanarReflectionEnabled(enabled: boolean): void {
      planarUserEnabled = enabled;
      if (enabled) {
        if (!planar) {
          planar = createPlanarReflection(renderer, cssW, cssH, canUseHalfFloat);
        } else {
          planar.setSize(cssW, cssH);
        }
        planar.setFullRes(activeSpec.aoFullRes);
      }
      planarActive = planarUserEnabled && planar !== null;
      if (waterMat) {
        const wu = waterMat.uniforms as WaterUniforms;
        wu.uHasPlanar.value = planarActive ? 1.0 : 0.0;
        if (planarActive && planar) {
          wu.uPlanarTex.value = planar.texture;
        } else if (!planarActive) {
          if (!bakedSceneEnv && observatory && canUseHalfFloat) {
            try {
              bakedSceneEnv = bakeScenePMREM(renderer, opaqueScene, waterMesh);
            } catch {
              bakedSceneEnv = null;
            }
          }
          const fallbackEnv = bakedSceneEnv ?? moodRig?.envMap ?? null;
          if (fallbackEnv) {
            syncCubeUvUniforms(waterMat, fallbackEnv);
          }
        }
      }
    },

    setGraphicsQuality(next: GraphicsQuality): void {
      graphicsQuality = next;
      saveGraphicsQuality(next);
      const spec = resolveQualitySpec(next, tier);
      activeSpec = spec;
      maxDpr = Math.min(window.devicePixelRatio || 1, spec.dprCap);
      pendingQualityStep = null;
      lastFrameStamp = 0;
      governor = new QualityGovernor(5, spec.aoFullRes ? 0 : 1);

      postStack?.setQualityPreset(next);
      if (postStack) {
        applyQualityStep(governor.step);
      } else {
        currentDpr = maxDpr;
        renderer.setPixelRatio(currentDpr);
        renderer.setSize(cssW, cssH, false);
        setShadowSize(spec.shadowSize);
        planar?.setSize(cssW, cssH);
      }

      const pbrSwapped = pbrLib?.setTier(renderer, spec.pbrTier, opaqueScene) ?? false;
      if (pbrSwapped) {
        if (!spec.planarEnabled && observatory && canUseHalfFloat) {
          const prevBaked = bakedSceneEnv;
          try {
            bakedSceneEnv = bakeScenePMREM(renderer, opaqueScene, waterMesh);
            if (waterMat && bakedSceneEnv) {
              syncCubeUvUniforms(waterMat, bakedSceneEnv);
            }
          } catch {
            bakedSceneEnv = null;
          }
          prevBaked?.dispose();
        }
        renderer.shadowMap.needsUpdate = true;
      }

      if (waterMesh && spec.waterSegs !== currentWaterSegs) {
        currentWaterSegs = spec.waterSegs;
        const nextGeom = new THREE.PlaneGeometry(
          WORLD_CONSTANTS.WORLD_SPAN,
          WORLD_CONSTANTS.WORLD_SPAN,
          currentWaterSegs,
          currentWaterSegs,
        );
        nextGeom.rotateX(-Math.PI / 2);
        waterMesh.geometry.dispose();
        waterMesh.geometry = nextGeom;
      }

      planarUserEnabled = spec.planarEnabled;
      if (spec.planarEnabled) {
        if (!planar) {
          planar = createPlanarReflection(renderer, cssW, cssH, canUseHalfFloat);
        } else {
          planar.setSize(cssW, cssH);
        }
        planar.setFullRes(spec.aoFullRes);
      }
      planarActive = planarUserEnabled && planar !== null;
      if (waterMat) {
        const wu = waterMat.uniforms as WaterUniforms;
        wu.uHasPlanar.value = planarActive ? 1.0 : 0.0;
        if (planarActive && planar) {
          wu.uPlanarTex.value = planar.texture;
        } else {
          if (!bakedSceneEnv && observatory && canUseHalfFloat) {
            try {
              bakedSceneEnv = bakeScenePMREM(renderer, opaqueScene, waterMesh);
            } catch {
              bakedSceneEnv = null;
            }
          }
          const fallbackEnv = bakedSceneEnv ?? moodRig?.envMap ?? null;
          if (fallbackEnv) {
            syncCubeUvUniforms(waterMat, fallbackEnv);
          }
        }
      }
    },

    getGraphicsQuality(): GraphicsQuality {
      return graphicsQuality;
    },

    setGrayscaleAudit(enabled: boolean): void {
      postStack?.setGrayscaleAudit(enabled);
    },

    triggerFreezeFrame(ms: number): void {
      freezeRemainingMs = Math.max(freezeRemainingMs, ms);
    },

    getFrameStats(): FrameStats {
      return {
        fps: Math.round(lastFps * 10) / 10,
        frameMs: Math.round(lastFrameMs * 100) / 100,
        simMs: Math.round(lastSimMs * 100) / 100,
        dpr: currentDpr,
        tier,
        graphicsQuality,
        planarReflectionActive: planarActive,
        n8aoEnabled: postStack?.n8aoEnabled ?? false,
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        textures: renderer.info.memory.textures,
        geometries: renderer.info.memory.geometries,
      };
    },

    getMemoryBaseline(): MemoryBaseline {
      return { ...memoryBaseline };
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;

      rain.dispose();
      postStack?.dispose();
      planar?.dispose();
      observatory?.dispose();
      mechanisms?.dispose();
      enemies?.dispose();
      spikePool?.dispose();
      bakedSceneEnv?.dispose();
      moodRig?.dispose();
      pbrLib?.dispose();

      waterMesh?.geometry.dispose();
      waterMat?.dispose();
      shaftMesh?.geometry.dispose();
      shaftMat?.dispose();
      plungeReticle?.geometry.dispose();
      plungeReticleMat?.dispose();
      vortexRibbon?.geometry.dispose();
      vortexRibbonMat?.dispose();
      triadShockwave?.geometry.dispose();
      triadShockwaveMat?.dispose();

      crownPlumeMat?.dispose();
      dropletMat?.dispose();
      sparkMat?.dispose();
      dustMat?.dispose();
      waveTex.dispose();
      wavePrevTex.dispose();
      sky.mesh.geometry.dispose();
      sky.material.dispose();
      placeholderBlack.dispose();

      renderer.dispose();
    },
  };
}
