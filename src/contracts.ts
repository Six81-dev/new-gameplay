/**
 * FROZEN M0 SHARED ENGINE CONTRACTS — src/contracts.ts
 * Typed interfaces connecting materials, geometry, rendering, audio, controls, and UI
 * with strict one-way dependencies (no circular imports).
 */

import type * as THREE from 'three';
import type {
  BellState,
  EnemyState,
  GameMode,
  HammerCorner,
  InputDeviceKind,
  KeyCluster,
  LeaderboardEntry,
  MoodId,
  OcclusionPreset,
  SimEvents,
  SimState,
  Vec2,
} from './sim/types';

export type QualityTier = 'desktop' | 'laptop' | 'mobile';

export type GraphicsQuality = 'balanced' | 'high' | 'ultra';

export type CameraShotId =
  | 'gameplay'
  | 'hero_34'
  | 'grazing_fresnel'
  | 'contact_closeup'
  | 'shadow_fill'
  | 'specular_clip'
  | 'ao_debug';

export interface TouchZoneHitbox {
  id: 'NW' | 'NE' | 'SW' | 'SE' | 'BRIDGE_ALL' | 'CATHEDRAL_SEAL' | 'VAC' | 'OIL' | 'STUDY_1' | 'STUDY_2' | 'STUDY_3';
  left: number;
  top: number;
  right: number;
  bottom: number;
  cx: number;
  cy: number;
  radius: number;
}

export interface PbrMaterialLibrary {
  tier: 'high' | 'mobile';
  slate: THREE.MeshPhysicalMaterial;
  ivoryInlay: THREE.MeshPhysicalMaterial;
  travertineDry: THREE.MeshPhysicalMaterial;
  travertineWet: THREE.MeshPhysicalMaterial;
  bronzeCast: THREE.MeshPhysicalMaterial;
  bronzeBrushed: THREE.MeshPhysicalMaterial;
  bellBronze: THREE.MeshPhysicalMaterial;
  bellStrikeRim: THREE.MeshPhysicalMaterial;
  ironBuoy: THREE.MeshPhysicalMaterial;
  vermilionBand: THREE.MeshPhysicalMaterial;
  obsidianCore: THREE.MeshPhysicalMaterial;
  oilReservoir: THREE.MeshPhysicalMaterial;
  brazierMetal: THREE.MeshPhysicalMaterial;
  emberGlow: THREE.MeshStandardMaterial;
  glassAmpoule: THREE.MeshPhysicalMaterial;
  bakeMs: number;
  setTier: (renderer: THREE.WebGLRenderer, nextTier: 'high' | 'mobile', sceneToSync?: THREE.Object3D) => boolean;
  dispose: () => void;
}

export interface MoodEnvRig {
  mood: MoodId;
  envMap: THREE.Texture;
  keyColor: THREE.Color;
  keyIntensity: number;
  keyDirection: THREE.Vector3; // normalized vector FROM origin TO sun/key
  fillColor: THREE.Color;
  fillIntensity: number;
  fogColor: THREE.Color;
  fogDensity: number;
  skyTopColor: THREE.Color;
  skyHorizonColor: THREE.Color;
  exposure: number;
  brazierLightIntensity: number;
  brazierLightColor: THREE.Color;
  causticStrength: number;
  rainIntensity: number;
  shaftColor: THREE.Color;
  shaftOpacity: number;
  dispose: () => void;
}

export interface ObservatoryRig {
  group: THREE.Group;
  waterFloorMesh: THREE.Mesh;
  circularAlcoveGroup: THREE.Group;
  ellipticalAlcoveGroup: THREE.Group;
  brazierLights: THREE.PointLight[];
  brazierFlames: THREE.Mesh[];
  setElliptical: (elliptical: boolean) => void;
  update: (time: number, mood: MoodId) => void;
  dispose: () => void;
}

export interface MechanismsRig {
  group: THREE.Group;
  hammerMeshes: Record<HammerCorner, THREE.Group>;
  hammerPivots: Record<HammerCorner, THREE.Group>;
  bellAnchors: THREE.Group[];
  bellPivots: THREE.Group[];
  stylusGroup: THREE.Group;
  stylusOilRing: THREE.Mesh;
  brazierGroup: THREE.Group;
  brazierSealMeshes: THREE.Mesh[];
  /** Screen-projection anchor points for direct rim-hammer taps (world coords) */
  hammerWorldPoints: Record<HammerCorner, THREE.Vector3>;
  updateFromSim: (state: SimState, time: number, dt: number) => void;
  getBellStrikeWorldPos: (index: number, out: THREE.Vector3) => THREE.Vector3;
  dispose: () => void;
}

export interface EnemyMeshPool {
  group: THREE.Group;
  updateFromSim: (enemies: EnemyState[], ampoules: SimState['ampoules'], time: number) => void;
  dispose: () => void;
}

/** Pure geometry pool — zero shader imports! Materials injected by renderEngine.ts */
export interface SpikePoolRig {
  group: THREE.Group;
  injectMaterials: (mats: {
    crownPlumeMaterial: THREE.ShaderMaterial;
    dropletMaterial: THREE.ShaderMaterial;
    sparkMaterial: THREE.ShaderMaterial;
    dustMaterial: THREE.ShaderMaterial;
  }) => void;
  spawnSpike: (x: number, z: number, strength: number, deadCenter: boolean) => void;
  spawnSparkBurst: (
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirY: number,
    dirZ: number,
    intensity: number,
  ) => void;
  update: (dt: number, time: number, state: SimState) => void;
  clear: () => void;
  dispose: () => void;
}

export interface FrameStats {
  fps: number;
  frameMs: number;
  simMs: number;
  dpr: number;
  tier: QualityTier;
  graphicsQuality: GraphicsQuality;
  planarReflectionActive: boolean;
  n8aoEnabled: boolean;
  drawCalls: number;
  triangles: number;
  textures: number;
  geometries: number;
}

export interface MemoryBaseline {
  geometries: number;
  textures: number;
  programs: number;
}

export type CameraMotion = 'full' | 'subtle' | 'off';

export interface CameraOverride {
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export interface DemoCallout {
  id: string;
  text: string;
  subtext?: string;
  worldPos: [number, number, number];
  emphasize?: boolean;
}

export interface DemoFrameView {
  active: boolean;
  paused: boolean;
  chapterIndex: number;
  chapterCount: number;
  chapterProgress: number;
  title: string;
  subtitle: string;
  description: string;
  cameraLabel: string;
  slowMoActive: boolean;
  activeInputBadge: string | null;
  controlHintDesktop: string;
  controlHintTouch: string;
  callouts: DemoCallout[];
  chapters: Array<{ title: string }>;
}

export interface RenderDebugController {
  setMood: (id: MoodId) => void;
  setCameraShot: (shotId: CameraShotId) => void;
  setCameraOverride: (override: CameraOverride | null) => void;
  projectWorldToScreen: (x: number, y: number, z: number) => { x: number; y: number; visible: boolean };
  clearVfx: () => void;
  stepVfx: (dt: number, time: number, state: SimState) => void;
  setAoDebug: (enabled: boolean) => void;
  setPlanarReflectionEnabled: (enabled: boolean) => void;
  setGraphicsQuality: (quality: GraphicsQuality) => void;
  getGraphicsQuality: () => GraphicsQuality;
  setGrayscaleAudit: (enabled: boolean) => void;
  triggerFreezeFrame: (ms: number) => void;
  getFrameStats: () => FrameStats;
  getMemoryBaseline: () => MemoryBaseline;
}

export interface AudioBridge {
  unlock: () => void;
  setMuted: (muted: boolean) => void;
  isMuted: () => boolean;
  processEvents: (events: SimEvents, state: SimState) => void;
  updateContinuous: (state: SimState, dt: number) => void;
  suspend: () => void;
  dispose: () => void;
}

export interface HudCallbacks {
  onStartMode: (mode: GameMode) => void;
  onStartDemo: () => void;
  onRestart: () => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onCycleKeyCluster: () => void;
  onSelectOcclusionPreset: (preset: OcclusionPreset) => void;
  onToggleVortexMode: () => void;
  getCameraMotion: () => CameraMotion;
  onSelectCameraMotion: (motion: CameraMotion) => void;
  getActionShots: () => boolean;
  onSelectActionShots: (on: boolean) => void;
  getGraphicsQuality?: () => GraphicsQuality;
  onSelectGraphicsQuality?: (quality: GraphicsQuality) => void;
  onOpenLeaderboard: () => void;
}

export interface ProjectedBasinMetrics {
  centerX: number;
  centerY: number;
  northY: number;
  southY: number;
  diameterPx: number;
  heightPx: number;
  hammerScreenPos: Record<HammerCorner, { x: number; y: number; visible: boolean }>;
  bellScreenPos: Array<{ x: number; y: number; degree: BellState['degree'] }>;
}

export interface HudView {
  root: HTMLElement;
  update: (
    state: SimState,
    device: InputDeviceKind,
    keyCluster: KeyCluster,
    muted: boolean,
    occlusionPreset: OcclusionPreset,
    vortexModifierMode: boolean,
    projected: ProjectedBasinMetrics,
    leaderboard: LeaderboardEntry[],
    forceTouchPreview?: boolean,
  ) => void;
  getTouchZones: () => TouchZoneHitbox[];
  showPhaseOverlay: (visible: boolean) => void;
  setDemoHidden: (hidden: boolean) => void;
  setPointerFeedback: (x: number, y: number, active: boolean, chargeNorm: number, vortexLocked: boolean) => void;
  dispose: () => void;
}

export type ScreenToWaterFn = (clientX: number, clientY: number) => Vec2 | null;
