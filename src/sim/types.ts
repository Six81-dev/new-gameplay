/**
 * FROZEN M0 SHARED SIMULATION TYPES — src/sim/types.ts
 * 100% DOM-free, Three-free, zero external imports.
 * Every parallel Phase 2 module compiles against these exact interfaces.
 */

export type MoodId = 'morning' | 'noon' | 'squall' | 'twilight';
export type GameMode = 'trials' | 'endless' | 'studies';
export type EnemyType = 'rammer' | 'pinger' | 'chain_mine' | 'boss';
export type HammerCorner = 'NW' | 'NE' | 'SW' | 'SE';
export type KeyCluster = 'QWAS' | 'IOKL' | 'UIJK';
export type InputDeviceKind = 'desktop' | 'touch' | 'pen';
export type TriadDegree = 'I' | 'IV' | 'V';
export type StyleGrade = 'C' | 'B' | 'A' | 'S' | 'SS' | 'Ω';
export type GamePhase = 'title' | 'onboarding' | 'playing' | 'paused' | 'victory' | 'gameover';
export type OcclusionPreset = 0 | 0.08 | 0.11 | 0.15;

export interface Vec2 {
  x: number;
  z: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Authoritative world constants (meters, seconds, right-handed Y-up, North = -Z) */
export const WORLD_CONSTANTS = {
  GRID_SIZE: 128,
  WORLD_SPAN: 12.0,
  DX: 12.0 / 128, // 0.09375 m
  BASIN_RADIUS: 5.75,
  STYLUS_MAX_RADIUS: 5.55,
  HAMMER_RADIUS: 5.85,
  HAMMER_HOUSING_MAX_RADIUS: 6.45,
  BELL_MAX_TOP_Y: 4.65,
  BRAZIER_POS: { x: 0, z: 5.35 } as const,
  BRAZIER_PUSHBACK_DIST: 3.8,
  FIXED_DT: 1 / 60,
  MAX_FRAME_DT: 0.05,
  WAVE_SPEED_NORMAL: 4.2,
  WAVE_SPEED_OVERDRIVE: 7.56, // 1.8x
  DAMPING_NORMAL: 0.58,
  DAMPING_OVERDRIVE: 0.29,
  SOFT_CLAMP_H: 1.25,
  CUBIC_DRAG_THRESHOLD: 1.8,
  HAMMER_COOLDOWN: 0.62,
  VACUUM_RADIUS: 2.6,
  VACUUM_COOLDOWN: 3.2,
  PLUNGE_HOLD_MIN: 0.08,
  PLUNGE_HOLD_MAX: 0.5,
  SPIKE_RADIUS: 0.45,
  SPIKE_PHASE_WINDOW_S: 0.13,
  SPIKE_MAGNETISM_M: 0.18,
  BELL_AIM_CONE_DEG: 10,
  TRIAD_WINDOW_S: 6.5,
  OVERDRIVE_MIN_CHARGE: 0.33,
  OVERDRIVE_MAX_DURATION_S: 4.0,
  MAX_SEALS: 3,
} as const;

export const HAMMER_POSITIONS: Record<HammerCorner, Vec2> = {
  NW: { x: -4.14, z: -4.14 },
  NE: { x: 4.14, z: -4.14 },
  SW: { x: -4.14, z: 4.14 },
  SE: { x: 4.14, z: 4.14 },
};

/** Unified input snapshot consumed by deterministic stepSim() */
export interface InputFrame {
  device: InputDeviceKind;
  stylusX: number;
  stylusZ: number;
  stylusActive: boolean;
  /** True while holding LMB / open-water touch down */
  plungeHolding: boolean;
  plungeHoldTime: number;
  /** True on the single tick where plunge releases */
  plungeRelease: boolean;
  /** Normalized [0..1] over [0.08..0.50] s */
  plungeChargeNorm: number;
  /** True if aborted failed swirl (>= 90 deg, < 160 deg) clamps lift to soft 0.08 s ripple */
  plungeSoftAbort: boolean;
  /** Hammers triggered on this tick */
  hammersTriggered: HammerCorner[];
  /** Optional 4-hammer Cathedral Ring shortcut */
  cathedralRingTrigger: boolean;
  /** Rankine vortex state */
  vortexActive: boolean;
  vortexSwirlRate: number;
  vortexCenter: Vec2 | null;
  vortexAimDir: Vec2 | null;
  vortexRelease: boolean;
  vortexReleaseStationary: boolean;
  /** Localized 2.6 m vacuum crater trigger */
  vacuumTrigger: boolean;
  /** Null = use (stylusX, stylusZ); non-null = mobile two-finger pinch midpoint */
  vacuumTarget: Vec2 | null;
  /** Oil-film tension overdrive */
  overdriveToggle: boolean;
  overdriveHold: boolean;
  /** Available only in optional Precision Studies */
  studyHarmonicPreset: 1 | 2 | 3 | null;
}

export function createEmptyInputFrame(device: InputDeviceKind = 'desktop'): InputFrame {
  return {
    device,
    stylusX: 0,
    stylusZ: 0,
    stylusActive: false,
    plungeHolding: false,
    plungeHoldTime: 0,
    plungeRelease: false,
    plungeChargeNorm: 0,
    plungeSoftAbort: false,
    hammersTriggered: [],
    cathedralRingTrigger: false,
    vortexActive: false,
    vortexSwirlRate: 0,
    vortexCenter: null,
    vortexAimDir: null,
    vortexRelease: false,
    vortexReleaseStationary: false,
    vacuumTrigger: false,
    vacuumTarget: null,
    overdriveToggle: false,
    overdriveHold: false,
    studyHarmonicPreset: null,
  };
}

export interface WaveFieldView {
  readonly size: number;
  readonly worldSpan: number;
  readonly dx: number;
  /** IEEE-754 float16 bit-packed RGBA16F texture data: [h_clamped, dh/dx, dh/dz, kappa_norm] */
  readonly packedRGBA16F: Uint16Array;
  readonly maxAbsHeight: number;
  readonly currentC: number;
  readonly lastSubsteps: number;
  readonly lastCflR: number;
}

export interface HammerState {
  corner: HammerCorner;
  x: number;
  z: number;
  cooldown: number;
  strikeAnim: number; // 1 on strike -> 0 resting
  energy: number;
  camAngle: number;
}

export interface BellState {
  id: number;
  degree: TriadDegree;
  freqHz: number;
  /** World mount pivot (always y_bell_top <= 4.65 m) */
  x: number;
  y: number;
  z: number;
  azimuthRad: number;
  angle: number;
  angVel: number;
  ropeLength: number;
  radius: number;
  hitFlash: number;
  nextInTriad: boolean;
  sympatheticPhase: number;
}

export interface EnemyState {
  id: number;
  type: EnemyType;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotY: number;
  tiltX: number;
  tiltZ: number;
  radius: number;
  mass: number;
  hp: number;
  maxHp: number;
  airborne: boolean;
  staggerTimer: number;
  capturedByVortex: boolean;
  /** Counter-Pinger pulse state */
  pingTimer: number;
  pingTelegraph: number;
  /** Chain-Mine Cluster bola state */
  mineAngles: [number, number, number];
  bolaSpin: number;
  /** Tidal Boss state */
  bossShutterAngle: number;
  bossShuttersBroken: [boolean, boolean, boolean];
  bossSurgeTimer: number;
  bossRecoverTimer?: number;
  /** Time left in which a spike counts as raised by the player's plunge. */
  bossPlungeTimer?: number;
  bossEscortTimer?: number;
  bossEscortCount?: number;
  hitFlash: number;
  alive: boolean;
}

export interface VortexState {
  active: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  circulation: number; // Gamma
  coreRadius: number;
  age: number;
  maxLife: number;
  stationary: boolean;
  aimDir: Vec2 | null;
  charging: boolean;
  /** Flashes 1 -> 0 when swirl locks (>= 160 deg on mobile / RMB lock on desktop) */
  lockGlint: number;
}

export interface RogueSpikeEvent {
  id: number;
  x: number;
  z: number;
  strength: number; // 0.55 .. 1.38
  age: number;
  duration: number;
  deadCenter: boolean;
}

export interface ClapperSparkEvent {
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  intensity: number;
  bellDegree: TriadDegree;
}

export interface AmpouleState {
  id: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  intact: boolean;
  docked: boolean;
}

export interface OnboardingState {
  active: boolean;
  step: 0 | 1 | 2 | 3 | 4; // 0=hammer, 1=spike->bell, 2=chord+vacuum, 3=title-drop, 4=done
  stepTimer: number;
  hammerHit: boolean;
  spikeTriggered: boolean;
  bellRung: boolean;
  chordHit: boolean;
  vacuumHit: boolean;
  complete: boolean;
}

export interface SimEvents {
  hammersFired: Array<{ corner: HammerCorner; x: number; z: number }>;
  plungeFired: Array<{ x: number; z: number; strength: number; softAbort: boolean }>;
  spikes: RogueSpikeEvent[];
  bellHits: Array<{
    bellId: number;
    degree: TriadDegree;
    freqHz: number;
    x: number;
    y: number;
    z: number;
    intensity: number;
    viaBola: boolean;
  }>;
  triadCompleted: boolean;
  vacuumFired: { x: number; z: number } | null;
  overdriveChanged: boolean | null;
  vortexLocked: boolean;
  vortexLaunched: boolean;
  brazierHit: boolean;
  enemyKilled: Array<{ id: number; type: EnemyType; x: number; y: number; z: number; score: number }>;
  enemyStaggered: Array<{ id: number; x: number; z: number; strength: number }>;
  pingerPulse: Array<{ x: number; z: number }>;
  bossShutterCracked: number | null;
  sparkBursts: ClapperSparkEvent[];
  /** Highest peak convergence tension [0..1] for rising f proportional to sqrt(T) hum */
  peakTension: number;
  /** Audio/haptic notification for plunge charge threshold ticks */
  chargeThresholdTick: 0.5 | 1.0 | null;
  hitStopTriggeredMs: number;
  cameraTraumaAdd: number;
}

export interface LeaderboardEntry {
  score: number;
  grade: StyleGrade;
  wave: number;
  seed: number;
  device: 'desktop' | 'touch';
  date: string;
  hash: string;
}

export interface StudyDefinition {
  id: number;
  title: string;
  mood: MoodId;
  elliptical: boolean;
  defaultPreset: 1 | 2 | 3;
  hasAmpoule: boolean;
}

export interface SimState {
  phase: GamePhase;
  mode: GameMode;
  mood: MoodId;
  seed: number;
  prngState: number;
  tick: number;
  elapsedTime: number;
  wave: number;
  waveTimer: number;
  waveSpawnedCount: number;
  waveTargetCount: number;
  ellipticalBasin: boolean;
  harmonicPreset: 1 | 2 | 3;

  score: number;
  bestTriadChain: number;
  currentTriadChain: number;
  stylePoints: number;
  styleMultiplier: number;
  styleGrade: StyleGrade;
  styleDecayTimer: number;

  seals: number;
  brazierInvulnTimer: number;
  brazierHitFlash: number;

  overdriveCharge: number; // 0..1
  overdriveActive: boolean;
  overdriveTimer: number;

  vacuumCooldown: number;
  hitStopTimer: number;
  triadProgress: number; // 0=need I, 1=need IV, 2=need V
  triadWindowTimer: number;
  triadShockwaveTimer: number;
  triadShockwaveRadius: number;

  stylusX: number;
  stylusZ: number;
  stylusVx: number;
  stylusVz: number;
  stylusLift: number; // 0 submerged -> 1 raised
  plungeChargeNorm: number;
  prevChargeNorm: number;
  stylusFootprintRadius: number;

  hammers: Record<HammerCorner, HammerState>;
  bells: BellState[];
  enemies: EnemyState[];
  ampoules: AmpouleState[];
  vortex: VortexState;
  activeSpikes: RogueSpikeEvent[];
  convergenceNodes: Array<{ x: number; z: number; intensity: number }>;

  onboarding: OnboardingState;
  events: SimEvents;
  waveField: WaveFieldView;

  nextEntityId: number;
  pendingSpawns: Array<{ type: EnemyType; delay: number; angle: number }>;
  /** Rolling 32-bit simulation checksum for Daily Seed replay verification */
  stateHash: number;
}
