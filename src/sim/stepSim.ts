/**
 * Authoritative Headless Simulation Stepper — src/sim/stepSim.ts
 * 100% DOM-free, Three-free, zero external imports.
 */

import { stepBossFight } from './boss';
import { createInitialBells, stepBellsAndTriad, strikeBell, syncTriadMarkers } from './bells';
import { createEnemy, stepAmpoules, stepEnemies } from './entities';
import { getDailySeed, hashState } from './prng';
import {
  detectAndStepRogueSpikes,
  updateConvergenceHints,
  type WaveFrontRecord,
} from './rogueSpike';
import { tickStyleDecay } from './scoring';
import {
  HAMMER_POSITIONS,
  WORLD_CONSTANTS,
  type GameMode,
  type HammerCorner,
  type HammerState,
  type InputFrame,
  type OnboardingState,
  type SimEvents,
  type SimState,
} from './types';
import {
  applyVortexForcesToEnemies,
  createInitialVortexState,
  updateVortexFromInput,
} from './vortex';
import { WaveField } from './waveField';
import { configureWave, processPendingSpawns, TRIAL_WAVES } from './waves';

const ALL_CORNERS: readonly HammerCorner[] = ['NW', 'NE', 'SW', 'SE'] as const;
const HAMMER_WAVE_AMP = 0.88;
const HAMMER_RING_RADIUS = 0.58;
const HAMMER_RING_WIDTH = 0.42;
const STYLUS_TAU_S = 0.035;

interface SimAuxState {
  waveField: WaveField;
  waveFronts: WaveFrontRecord[];
  spikeCooldowns: Array<{ x: number; z: number; timer: number }>;
  overdriveLatched: boolean;
  /** Seconds each early hammer press stays remembered while that hammer re-cocks. */
  hammerBuffer: Record<HammerCorner, number>;
  vacuumBuffer: { timer: number; x: number; z: number };
  /** Scripted bell strikes, applied inside the next tick so their events survive clearEvents(). */
  queuedStrikes: Array<{ bellId: number; intensity: number; viaBola: boolean }>;
}

/** Presses up to this early are honoured the moment the cooldown ends. */
export const INPUT_BUFFER_S = 0.13;

function createInputBuffers(): Pick<SimAuxState, 'hammerBuffer' | 'vacuumBuffer' | 'queuedStrikes'> {
  return {
    hammerBuffer: { NW: 0, NE: 0, SW: 0, SE: 0 },
    vacuumBuffer: { timer: 0, x: 0, z: 0 },
    queuedStrikes: [],
  };
}

const AUX_MAP = new WeakMap<SimState, SimAuxState>();

function getOrCreateAux(state: SimState): SimAuxState {
  let aux = AUX_MAP.get(state);
  if (!aux) {
    const waveField =
      state.waveField instanceof WaveField ? state.waveField : new WaveField();
    aux = {
      waveField,
      waveFronts: [],
      spikeCooldowns: [],
      overdriveLatched: state.overdriveActive,
      ...createInputBuffers(),
    };
    AUX_MAP.set(state, aux);
  }
  return aux;
}

/** Retrieve the authoritative WaveField instance for a SimState (for tests/debugging). */
export function getWaveField(state: SimState): WaveField {
  return getOrCreateAux(state).waveField;
}

/** Queue a scripted bell strike (demo theater); it fires on the next unfrozen tick. */
export function queueBellStrike(state: SimState, bellId: number, intensity: number, viaBola: boolean): void {
  getOrCreateAux(state).queuedStrikes.push({ bellId, intensity, viaBola });
}

/** Reset the wave heightfield and transient spike-detection records to flat calm water. */
export function clearWaveField(state: SimState): void {
  const aux = getOrCreateAux(state);
  aux.waveField.clear();
  aux.waveFronts.length = 0;
  aux.spikeCooldowns.length = 0;
  Object.assign(aux, createInputBuffers());
}

function createEmptyEvents(): SimEvents {
  return {
    hammersFired: [],
    plungeFired: [],
    spikes: [],
    bellHits: [],
    triadCompleted: false,
    vacuumFired: null,
    overdriveChanged: null,
    vortexLocked: false,
    vortexLaunched: false,
    brazierHit: false,
    enemyKilled: [],
    enemyStaggered: [],
    pingerPulse: [],
    bossShutterCracked: null,
    sparkBursts: [],
    peakTension: 0,
    chargeThresholdTick: null,
    hitStopTriggeredMs: 0,
    cameraTraumaAdd: 0,
  };
}

function clearEvents(events: SimEvents): void {
  events.hammersFired.length = 0;
  events.plungeFired.length = 0;
  events.spikes.length = 0;
  events.bellHits.length = 0;
  events.triadCompleted = false;
  events.vacuumFired = null;
  events.overdriveChanged = null;
  events.vortexLocked = false;
  events.vortexLaunched = false;
  events.brazierHit = false;
  events.enemyKilled.length = 0;
  events.enemyStaggered.length = 0;
  events.pingerPulse.length = 0;
  events.bossShutterCracked = null;
  events.sparkBursts.length = 0;
  events.peakTension = 0;
  events.chargeThresholdTick = null;
  events.hitStopTriggeredMs = 0;
  events.cameraTraumaAdd = 0;
}

function createInitialHammers(): Record<HammerCorner, HammerState> {
  const make = (corner: HammerCorner): HammerState => {
    const pos = HAMMER_POSITIONS[corner];
    return {
      corner,
      x: pos.x,
      z: pos.z,
      cooldown: 0,
      strikeAnim: 0,
      energy: 0,
      camAngle: 0,
    };
  };
  return {
    NW: make('NW'),
    NE: make('NE'),
    SW: make('SW'),
    SE: make('SE'),
  };
}

function createInitialOnboarding(active: boolean): OnboardingState {
  return {
    active,
    step: active ? 0 : 4,
    stepTimer: 0,
    hammerHit: false,
    spikeTriggered: false,
    bellRung: false,
    chordHit: false,
    vacuumHit: false,
    complete: !active,
  };
}

/** Create a clean, deterministic initial SimState. */
export function createInitialSimState(mode: GameMode = 'trials', seed?: number): SimState {
  const resolvedSeed = (seed ?? getDailySeed()) >>> 0;
  const waveField = new WaveField();

  const state: SimState = {
    phase: 'title',
    mode,
    mood: 'morning',
    seed: resolvedSeed,
    prngState: resolvedSeed,
    tick: 0,
    elapsedTime: 0,
    wave: 1,
    waveTimer: 0,
    waveSpawnedCount: 0,
    waveTargetCount: 0,
    ellipticalBasin: false,
    harmonicPreset: 1,

    score: 0,
    bestTriadChain: 0,
    currentTriadChain: 0,
    stylePoints: 0,
    styleMultiplier: 1,
    styleGrade: 'C',
    styleDecayTimer: 0,

    seals: WORLD_CONSTANTS.MAX_SEALS,
    brazierInvulnTimer: 0,
    brazierHitFlash: 0,

    overdriveCharge: 0.45,
    overdriveActive: false,
    overdriveTimer: 0,

    vacuumCooldown: 0,
    hitStopTimer: 0,
    triadProgress: 0,
    triadWindowTimer: 0,
    triadShockwaveTimer: 0,
    triadShockwaveRadius: 0,

    stylusX: 0,
    stylusZ: 0,
    stylusVx: 0,
    stylusVz: 0,
    stylusLift: 0,
    plungeChargeNorm: 0,
    prevChargeNorm: 0,
    stylusFootprintRadius: 0.32,

    hammers: createInitialHammers(),
    bells: createInitialBells(),
    enemies: [],
    ampoules: [],
    vortex: createInitialVortexState(),
    activeSpikes: [],
    convergenceNodes: [],

    onboarding: createInitialOnboarding(false),
    events: createEmptyEvents(),
    waveField,

    nextEntityId: 1,
    pendingSpawns: [],
    stateHash: 0,
  };

  AUX_MAP.set(state, {
    waveField,
    waveFronts: [],
    spikeCooldowns: [],
    overdriveLatched: false,
    ...createInputBuffers(),
  });

  state.stateHash = hashState(state);
  return state;
}

/** Reset simulation state and start a given game mode (trials / endless / studies). */
export function startMode(state: SimState, mode: GameMode, seed?: number): void {
  const aux = getOrCreateAux(state);
  const resolvedSeed = (seed ?? (mode === 'endless' ? getDailySeed() : state.seed)) >>> 0;

  state.mode = mode;
  state.seed = resolvedSeed;
  state.prngState = resolvedSeed;
  state.tick = 0;
  state.elapsedTime = 0;
  state.wave = 1;
  state.waveTimer = 0;
  state.waveSpawnedCount = 0;
  state.waveTargetCount = 0;
  state.score = 0;
  state.bestTriadChain = 0;
  state.currentTriadChain = 0;
  state.stylePoints = 0;
  state.styleMultiplier = 1;
  state.styleGrade = 'C';
  state.styleDecayTimer = 0;

  state.seals = WORLD_CONSTANTS.MAX_SEALS;
  state.brazierInvulnTimer = 0;
  state.brazierHitFlash = 0;

  state.overdriveCharge = 0.45;
  state.overdriveActive = false;
  state.overdriveTimer = 0;
  aux.overdriveLatched = false;

  state.vacuumCooldown = 0;
  state.hitStopTimer = 0;
  state.triadProgress = 0;
  state.triadWindowTimer = 0;
  state.triadShockwaveTimer = 0;
  state.triadShockwaveRadius = 0;

  state.stylusX = 0;
  state.stylusZ = 0;
  state.stylusVx = 0;
  state.stylusVz = 0;
  state.stylusLift = 0;
  state.plungeChargeNorm = 0;
  state.prevChargeNorm = 0;
  state.stylusFootprintRadius = 0.32;

  state.hammers = createInitialHammers();
  state.bells = createInitialBells();
  state.enemies.length = 0;
  state.ampoules.length = 0;
  state.activeSpikes.length = 0;
  state.convergenceNodes.length = 0;
  state.pendingSpawns.length = 0;
  state.vortex = createInitialVortexState();

  aux.waveFronts.length = 0;
  aux.spikeCooldowns.length = 0;
  Object.assign(aux, createInputBuffers());
  aux.waveField.clear();

  clearEvents(state.events);
  state.onboarding = createInitialOnboarding(false);

  configureWave(state, 1);
  aux.waveField.setElliptical(state.ellipticalBasin);
  syncTriadMarkers(state);

  state.phase = 'playing';
  state.stateHash = hashState(state);
}

/** Jump directly into a specific wave number (for tests, debug shots, or stage select). */
export function startWaveDirect(state: SimState, waveNum: number): void {
  const aux = getOrCreateAux(state);
  state.enemies.length = 0;
  state.activeSpikes.length = 0;
  state.convergenceNodes.length = 0;
  state.pendingSpawns.length = 0;
  state.ampoules.length = 0;
  aux.waveFronts.length = 0;
  aux.spikeCooldowns.length = 0;
  Object.assign(aux, createInputBuffers());
  aux.waveField.clear();

  state.seals = WORLD_CONSTANTS.MAX_SEALS;
  state.brazierInvulnTimer = 0;
  state.brazierHitFlash = 0;
  state.hitStopTimer = 0;
  state.triadProgress = 0;
  state.triadWindowTimer = 0;
  state.onboarding.active = false;
  state.onboarding.complete = true;
  state.onboarding.step = 4;

  configureWave(state, waveNum);
  aux.waveField.setElliptical(state.ellipticalBasin);
  syncTriadMarkers(state);

  state.phase = 'playing';
  state.stateHash = hashState(state);
}

function fireHammer(
  state: SimState,
  aux: SimAuxState,
  corner: HammerCorner,
  ampScale: number = 1.0,
): boolean {
  const hammer = state.hammers[corner];
  if (!hammer || hammer.cooldown > 0) return false;

  hammer.cooldown = WORLD_CONSTANTS.HAMMER_COOLDOWN;
  hammer.strikeAnim = 1.0;
  hammer.energy = 1.0;
  hammer.camAngle += Math.PI * 0.5;

  const amp = HAMMER_WAVE_AMP * ampScale;
  aux.waveField.injectRingImpulse(hammer.x, hammer.z, HAMMER_RING_RADIUS, HAMMER_RING_WIDTH, amp);
  aux.waveFronts.push({
    x: hammer.x,
    z: hammer.z,
    radius: HAMMER_RING_RADIUS,
    speed: aux.waveField.currentC,
    age: 0,
    maxAge: 2.8,
    amplitude: amp,
  });

  state.events.hammersFired.push({ corner, x: hammer.x, z: hammer.z });
  state.events.cameraTraumaAdd += 0.08;
  return true;
}

function clampStylusPos(x: number, z: number): { x: number; z: number } {
  const maxR = WORLD_CONSTANTS.STYLUS_MAX_RADIUS;
  const r = Math.hypot(x, z);
  if (r <= maxR || r < 1e-6) return { x, z };
  return { x: (x / r) * maxR, z: (z / r) * maxR };
}

function stepOnboardingProgress(state: SimState, dt: number): void {
  const ob = state.onboarding;
  if (!ob.active || ob.complete) return;
  ob.stepTimer += dt;

  if (ob.step === 0 && ob.hammerHit) {
    ob.step = 1;
    ob.stepTimer = 0;
    // Place stationary training iron buoy along NW hammer wave line
    if (state.enemies.length === 0) {
      state.enemies.push(createEnemy(state.nextEntityId++, 'rammer', -1.2, -1.2));
    }
  } else if (ob.step === 1 && ob.spikeTriggered && ob.bellRung) {
    ob.step = 2;
    ob.stepTimer = 0;
    state.enemies.push(createEnemy(state.nextEntityId++, 'rammer', -0.9, 1.4));
    state.enemies.push(createEnemy(state.nextEntityId++, 'rammer', 0.9, 1.4));
  } else if (ob.step === 2 && ob.chordHit && ob.vacuumHit) {
    ob.step = 3;
    ob.stepTimer = 0;
  } else if (ob.step === 3 && ob.stepTimer >= 1.2) {
    ob.step = 4;
    ob.active = false;
    ob.complete = true;
    state.phase = 'playing';
    configureWave(state, 1);
  }
}

/**
 * Advance the authoritative simulation by one deterministic fixed timestep (default 1/60 s).
 */
export function stepSim(
  state: SimState,
  input: InputFrame,
  dt: number = WORLD_CONSTANTS.FIXED_DT,
): void {
  const aux = getOrCreateAux(state);
  clearEvents(state.events);

  if (state.phase === 'paused' || state.phase === 'gameover' || state.phase === 'victory') {
    state.stateHash = hashState(state);
    return;
  }

  // Handle 28–42 ms hit-stop countdown cleanly while keeping simulation frozen & deterministic
  if (state.hitStopTimer > 0) {
    state.hitStopTimer = Math.max(0, state.hitStopTimer - dt);
    state.tick += 1;
    state.stateHash = hashState(state);
    return;
  }

  state.tick += 1;
  state.elapsedTime += dt;

  for (const q of aux.queuedStrikes) {
    const bell = state.bells.find((b) => b.id === q.bellId);
    if (bell) strikeBell(state, bell, q.intensity, q.viaBola);
  }
  aux.queuedStrikes.length = 0;

  // Keep elliptical basin mask synchronized
  if (aux.waveField.isElliptical() !== state.ellipticalBasin) {
    aux.waveField.setElliptical(state.ellipticalBasin);
  }

  // 1. Overdrive toggle/hold logic (>= 33% charge required to activate, 4.0 s max burst)
  const prevOverdrive = state.overdriveActive;
  if (input.overdriveToggle) {
    if (aux.overdriveLatched) {
      aux.overdriveLatched = false;
    } else if (state.overdriveCharge >= WORLD_CONSTANTS.OVERDRIVE_MIN_CHARGE) {
      aux.overdriveLatched = true;
    }
  }
  const wantHold = input.overdriveHold && (state.overdriveActive || state.overdriveCharge >= WORLD_CONSTANTS.OVERDRIVE_MIN_CHARGE);
  state.overdriveActive = (aux.overdriveLatched || wantHold) && state.overdriveCharge > 0;

  if (state.overdriveActive) {
    const drain = dt / WORLD_CONSTANTS.OVERDRIVE_MAX_DURATION_S;
    state.overdriveCharge = Math.max(0, state.overdriveCharge - drain);
    state.overdriveTimer += dt;
    if (state.overdriveCharge <= 0) {
      state.overdriveActive = false;
      aux.overdriveLatched = false;
    }
  } else {
    state.overdriveTimer = 0;
  }
  if (state.overdriveActive !== prevOverdrive) {
    state.events.overdriveChanged = state.overdriveActive;
  }

  // 2. Study-only harmonic mode presets (disabled in Arcade/Endless!)
  if (state.mode === 'studies' && input.studyHarmonicPreset !== null) {
    state.harmonicPreset = input.studyHarmonicPreset;
  }
  if (state.mode === 'studies') {
    aux.waveField.injectStudyHarmonic(state.harmonicPreset, state.elapsedTime);
  }

  // 3. Hammer cooldowns & strikes
  for (let i = 0; i < ALL_CORNERS.length; i++) {
    const corner = ALL_CORNERS[i]!;
    const h = state.hammers[corner];
    h.cooldown = Math.max(0, h.cooldown - dt);
    h.strikeAnim = Math.max(0, h.strikeAnim - dt * 3.8);
    h.energy = Math.max(0, h.energy - dt * 1.4);
  }

  if (input.cathedralRingTrigger) {
    const allReady = ALL_CORNERS.every((c) => state.hammers[c].cooldown <= 0);
    if (allReady) {
      for (let i = 0; i < ALL_CORNERS.length; i++) {
        fireHammer(state, aux, ALL_CORNERS[i]!, 1.15);
      }
      // Implosive convergence ring at center
      aux.waveField.injectRingImpulse(0, 0, 3.2, 0.55, 0.65);
      if (state.onboarding.active && state.onboarding.step === 2) {
        state.onboarding.chordHit = true;
      }
    }
  } else {
    let firedCount = 0;
    for (let i = 0; i < ALL_CORNERS.length; i++) {
      const corner = ALL_CORNERS[i]!;
      const pressed = input.hammersTriggered.includes(corner);
      const buffered = aux.hammerBuffer[corner] > 0;
      aux.hammerBuffer[corner] = Math.max(0, aux.hammerBuffer[corner] - dt);
      if (!pressed && !buffered) continue;
      if (fireHammer(state, aux, corner, 1.0)) {
        firedCount += 1;
        aux.hammerBuffer[corner] = 0;
      } else if (pressed) {
        aux.hammerBuffer[corner] = INPUT_BUFFER_S;
      }
    }
    if (firedCount > 0 && state.onboarding.active && state.onboarding.step === 0) {
      state.onboarding.hammerHit = true;
    }
    if (firedCount >= 2 && state.onboarding.active && state.onboarding.step === 2) {
      state.onboarding.chordHit = true;
    }
  }

  // 4. Critically-damped stylus tracking (τ = 0.035 s) + subtle Kelvin wake
  const target = clampStylusPos(input.stylusX, input.stylusZ);
  const alpha = 1.0 - Math.exp(-dt / STYLUS_TAU_S);
  const prevX = state.stylusX;
  const prevZ = state.stylusZ;
  if (input.stylusActive || input.plungeHolding || input.plungeRelease) {
    state.stylusX += (target.x - state.stylusX) * alpha;
    state.stylusZ += (target.z - state.stylusZ) * alpha;
  }
  state.stylusVx = (state.stylusX - prevX) / Math.max(1e-4, dt);
  state.stylusVz = (state.stylusZ - prevZ) / Math.max(1e-4, dt);
  const stylusSpeed = Math.hypot(state.stylusVx, state.stylusVz);

  if (stylusSpeed > 0.35 && !input.plungeHolding && state.stylusLift < 0.25) {
    // Low-amplitude cosmetic Kelvin wake (<= 12% hammer amplitude)
    const wakeAmp = Math.min(0.095, stylusSpeed * 0.012);
    aux.waveField.injectRadialImpulse(state.stylusX, state.stylusZ, wakeAmp, 0.26);
  }

  // 5. Plunge-Weight Charge & Release (LMB / Open-Water Touch)
  state.prevChargeNorm = state.plungeChargeNorm;
  if (input.plungeHolding) {
    state.stylusLift = Math.min(1.0, state.stylusLift + dt * 9.0);
    state.plungeChargeNorm = Math.max(0, Math.min(1, input.plungeChargeNorm));
    state.stylusFootprintRadius = 0.32 + (0.68 - 0.32) * state.plungeChargeNorm;

    if (state.prevChargeNorm < 0.5 && state.plungeChargeNorm >= 0.5) {
      state.events.chargeThresholdTick = 0.5;
    } else if (state.prevChargeNorm < 1.0 && state.plungeChargeNorm >= 1.0) {
      state.events.chargeThresholdTick = 1.0;
    }
  } else {
    state.stylusLift = Math.max(0, state.stylusLift - dt * 11.0);
    if (!input.plungeRelease) {
      state.plungeChargeNorm = 0;
      state.stylusFootprintRadius = 0.32;
    }
  }

  if (input.plungeRelease) {
    const soft = input.plungeSoftAbort;
    const norm = soft ? 0 : Math.max(0, Math.min(1, input.plungeChargeNorm));
    const amp = soft ? 0.36 : 0.42 + (1.05 - 0.42) * norm;
    const radius = soft ? 0.30 : 0.32 + (0.68 - 0.32) * norm;

    aux.waveField.injectRadialImpulse(state.stylusX, state.stylusZ, amp, radius);
    aux.waveFronts.push({
      x: state.stylusX,
      z: state.stylusZ,
      radius: radius * 0.65,
      speed: aux.waveField.currentC,
      age: 0,
      maxAge: 2.2,
      amplitude: amp,
    });
    state.events.plungeFired.push({
      x: state.stylusX,
      z: state.stylusZ,
      strength: norm,
      softAbort: soft,
    });
    state.events.cameraTraumaAdd += soft ? 0.03 : 0.06 + norm * 0.1;
    state.stylusLift = 0;
    state.plungeChargeNorm = 0;
  }

  // 6. Localized 2.6 m SPACE Vacuum Phase-Inversion Kernel
  state.vacuumCooldown = Math.max(0, state.vacuumCooldown - dt);
  aux.vacuumBuffer.timer = Math.max(0, aux.vacuumBuffer.timer - dt);
  if (input.vacuumTrigger) {
    const aim = input.vacuumTarget ?? { x: state.stylusX, z: state.stylusZ };
    aux.vacuumBuffer = { timer: INPUT_BUFFER_S, x: aim.x, z: aim.z };
  }
  if (aux.vacuumBuffer.timer > 0 && state.vacuumCooldown <= 0) {
    const vt = aux.vacuumBuffer;
    aux.vacuumBuffer.timer = 0;
    const clampedVt = clampStylusPos(vt.x, vt.z);
    state.vacuumCooldown = WORLD_CONSTANTS.VACUUM_COOLDOWN;

    // Pure C¹ phase inversion on BOTH hCurr and hPrev + modest implosion crater
    aux.waveField.applyVacuumKernel(clampedVt.x, clampedVt.z, WORLD_CONSTANTS.VACUUM_RADIUS, -0.35);
    state.events.vacuumFired = { x: clampedVt.x, z: clampedVt.z };
    state.events.cameraTraumaAdd += 0.28;

    // Pull nearby enemies violently inward toward the vacuum implosion center
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (!e || !e.alive || e.type === 'boss') continue;
      const dx = clampedVt.x - e.x;
      const dz = clampedVt.z - e.z;
      const d = Math.hypot(dx, dz);
      if (d < WORLD_CONSTANTS.VACUUM_RADIUS + 0.6 && d > 0.05) {
        const pull = (1.0 - d / (WORLD_CONSTANTS.VACUUM_RADIUS + 0.6)) * 9.5;
        e.vx += (dx / d) * pull;
        e.vz += (dz / d) * pull;
        e.staggerTimer = Math.max(e.staggerTimer, 0.55);
      }
    }

    if (state.onboarding.active && state.onboarding.step === 2) {
      state.onboarding.vacuumHit = true;
    }
  }

  // 7. Analytical Rankine Vortex Entity
  updateVortexFromInput(state.vortex, input, aux.waveField, dt, state.events);

  // 8. Step Authoritative 128×128 Wave PDE (adaptive CFL + RGBA16F packing)
  aux.waveField.step(dt, state.overdriveActive);

  // 9. Update pre-peak convergence hints & detect Rogue Spikes
  updateConvergenceHints(state, aux.waveFronts, dt);
  detectAndStepRogueSpikes(state, aux.waveField, aux.waveFronts, dt, aux.spikeCooldowns);

  // 10. Apply Vortex forces & step enemies, ampoules, bells, and Triad
  applyVortexForcesToEnemies(state.vortex, state.enemies, dt);
  stepEnemies(state, aux.waveField, dt);
  if (state.mode === 'studies') {
    stepAmpoules(state, aux.waveField, dt);
  }
  stepBellsAndTriad(state, dt);

  // 11. Wave spawning & progression
  if (state.phase === 'playing') {
    stepBossFight(state, dt);
    processPendingSpawns(state, dt);
    if (state.pendingSpawns.length === 0 && state.enemies.length === 0) {
      if (state.mode === 'trials' && state.wave >= TRIAL_WAVES.length) {
        state.phase = 'victory';
      } else {
        configureWave(state, state.wave + 1);
        aux.waveField.setElliptical(state.ellipticalBasin);
      }
    }
  } else if (state.phase === 'onboarding') {
    stepOnboardingProgress(state, dt);
  }

  // 12. Style decay & rolling 32-bit simulation checksum
  tickStyleDecay(state, dt);
  state.stateHash = hashState(state);
}
