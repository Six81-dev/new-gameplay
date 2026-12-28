/**
 * 7-Chapter Real-Time Animated Multi-Camera Explainer & Demonstration Director
 * src/demo/explainerDirector.ts
 *
 * Pure DOM-free, Three-free TypeScript driving REAL `InputFrame`s and entities into `stepSim()`
 * while smoothly choreographing alternate camera angles, slow-motion impact emphasis,
 * and 3D world-anchored callout coordinates.
 */

import type { CameraOverride, DemoCallout, DemoFrameView } from '../contracts';
import { syncTriadMarkers } from '../sim/bells';
import { createEnemy } from '../sim/entities';
import { clearWaveField, queueBellStrike } from '../sim/stepSim';
import {
  WORLD_CONSTANTS,
  createEmptyInputFrame,
  type InputDeviceKind,
  type InputFrame,
  type MoodId,
  type SimState,
} from '../sim/types';

interface ChapterSpec {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  mood: MoodId;
  durationS: number;
  controlHintDesktop: string;
  controlHintTouch: string;
}

const CHAPTERS: readonly ChapterSpec[] = [
  {
    id: 'overview',
    title: 'The Observatory & Goal',
    subtitle: 'No guns. No dash. Only waves.',
    description:
      'Defend the 3-seal Sanctuary Brazier from invading iron machines by colliding water waves to hurl them skyward into the swinging bronze bells.',
    mood: 'morning',
    durationS: 7.4,
    controlHintDesktop: 'Mouse glides brass stylus · Protect 3 south seals',
    controlHintTouch: 'Touch water to glide stylus · Protect 3 south seals',
  },
  {
    id: 'hammers',
    title: 'Bronze Rim Hammers',
    subtitle: 'Drop hammers to launch wave rings.',
    description:
      'Each corner hammer sends a deep concentric wave across the basin. Trigger pairs together to forge synchronized wall-like wave fronts.',
    mood: 'morning',
    durationS: 7.2,
    controlHintDesktop: '[Q] [W] [A] [S] single · Pairs for chords',
    controlHintTouch: '[NW] [NE] [SW] [SE] pads · Slide for chords',
  },
  {
    id: 'rogue_spike',
    title: 'Rogue Spikes',
    subtitle: 'Constructive interference launches foes.',
    description:
      'Lift the brass stylus and slam it down as hammer waves meet. The colliding crests erupt into a towering Rogue Spike that blasts enemies skyward.',
    mood: 'morning',
    durationS: 7.8,
    controlHintDesktop: 'Hold [LMB] to charge → Release as crests cross',
    controlHintTouch: 'Hold water to charge → Lift as crests cross',
  },
  {
    id: 'bells_triad',
    title: 'Cathedral Bells & Triad',
    subtitle: 'Ring I → IV → V within 6.5 seconds.',
    description:
      'Six swinging northern bells ring in D2 [I], G2 [IV], and A2 [V]. Completing the triad unleashes a gilded dome-wide Mega-Detonation.',
    mood: 'morning',
    durationS: 8.0,
    controlHintDesktop: 'Aim upward launches at glowing amber rim bells',
    controlHintTouch: 'Aim spikes toward pulsing amber rim bells',
  },
  {
    id: 'vortex_bola',
    title: 'Rankine Vortex & Bola',
    subtitle: 'Swirl mines together. Aim. Fling.',
    description:
      'Stir a whirlpool to capture tethered Chain-Mine Clusters into a spinning iron bola, stretch the optical foam ribbon, and hurl it into a bell.',
    mood: 'noon',
    durationS: 7.8,
    controlHintDesktop: 'Hold [RMB] swirl → Point straight → Release',
    controlHintTouch: 'Swirl 160° on water → Pull straight → Lift',
  },
  {
    id: 'vacuum',
    title: 'Localized Vacuum Crater',
    subtitle: 'Cancel counter-waves & pull inward.',
    description:
      'Counter-Pingers cancel single waves with anti-phase rings. Trigger a localized 2.6 m Vacuum Crater to invert water locally and yank threats inward.',
    mood: 'squall',
    durationS: 7.4,
    controlHintDesktop: '[SPACE] localized 2.6 m implosion at stylus',
    controlHintTouch: 'Two-finger inward pinch OR [VAC] bronze seal',
  },
  {
    id: 'overdrive',
    title: 'Oil-Film Overdrive',
    subtitle: '1.8× wave speed & gleaming iridescence.',
    description:
      'Spend earned Resonance Charge (≥ 33%) to coat the pool in bronze-petrol oil. Waves race 1.8× faster with halved damping for blistering combos.',
    mood: 'twilight',
    durationS: 7.8,
    controlHintDesktop: '[SHIFT] tap to toggle or hold Overdrive',
    controlHintTouch: 'Tap or hold glowing [OIL] seal (≥ 33%)',
  },
];

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

function smooth01(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerp3(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function lerpCam(a: CameraOverride, b: CameraOverride, t: number): CameraOverride {
  const s = smooth01(t);
  return {
    pos: lerp3(a.pos, b.pos, s),
    target: lerp3(a.target, b.target, s),
    fov: lerp(a.fov, b.fov, s),
  };
}

function clearEntitiesForDemo(state: SimState): void {
  clearWaveField(state);
  state.enemies.length = 0;
  state.ampoules.length = 0;
  state.pendingSpawns.length = 0;
  state.activeSpikes.length = 0;
  state.convergenceNodes.length = 0;
  state.vortex.active = false;
  state.vortex.charging = false;
  state.vortex.circulation = 0;
  state.vortex.lockGlint = 0;
  state.vortex.aimDir = null;
  state.triadProgress = 0;
  state.triadWindowTimer = 0;
  state.triadShockwaveTimer = 0;
  state.triadShockwaveRadius = 0;
  state.vacuumCooldown = 0;
  state.hitStopTimer = 0;
  state.seals = WORLD_CONSTANTS.MAX_SEALS;
  state.brazierInvulnTimer = 0;
  state.brazierHitFlash = 0;
  state.ellipticalBasin = false;
  state.harmonicPreset = 1;
  state.overdriveActive = false;
  state.overdriveTimer = 0;
  state.overdriveCharge = 0.25;
  state.stylusX = 0;
  state.stylusZ = 0;
  state.stylusLift = 0;
  state.plungeChargeNorm = 0;
  state.stylusFootprintRadius = 0.35;
  for (const key of ['NW', 'NE', 'SW', 'SE'] as const) {
    state.hammers[key].cooldown = 0;
    state.hammers[key].strikeAnim = 0;
  }
  for (const bell of state.bells) {
    bell.angle = 0;
    bell.angVel = 0;
    bell.hitFlash = 0;
  }
  syncTriadMarkers(state);
}

export interface DemoUpdateResult {
  simDt: number;
  input: InputFrame;
  camera: CameraOverride;
  view: DemoFrameView;
  moodChanged: MoodId | null;
}

export class ExplainerDirector {
  private active = false;
  private paused = false;
  private chapterIndex = 0;
  private chapterTime = 0;
  private firedFlags = new Set<string>();
  private lastMood: MoodId | null = null;
  private demoEnemyId = 9000;

  isActive(): boolean {
    return this.active;
  }

  isPaused(): boolean {
    return this.paused;
  }

  getChapterIndex(): number {
    return this.chapterIndex;
  }

  getChapterCount(): number {
    return CHAPTERS.length;
  }

  start(state: SimState, chapterIndex = 0): void {
    this.active = true;
    this.paused = false;
    this.lastMood = state.mood;
    this.goToChapter(state, chapterIndex);
  }

  stop(state: SimState): void {
    this.active = false;
    this.paused = false;
    this.firedFlags.clear();
    this.lastMood = null;
    state.overdriveActive = false;
    state.vortex.active = false;
    state.vortex.charging = false;
    state.phase = 'title';
  }

  togglePause(): void {
    if (!this.active) return;
    this.paused = !this.paused;
  }

  nextChapter(state: SimState): void {
    if (!this.active) return;
    this.goToChapter(state, (this.chapterIndex + 1) % CHAPTERS.length);
  }

  prevChapter(state: SimState): void {
    if (!this.active) return;
    this.goToChapter(state, (this.chapterIndex - 1 + CHAPTERS.length) % CHAPTERS.length);
  }

  goToChapter(state: SimState, index: number): void {
    const wrapped = ((index % CHAPTERS.length) + CHAPTERS.length) % CHAPTERS.length;
    this.chapterIndex = wrapped;
    this.chapterTime = 0;
    this.firedFlags.clear();
    const spec = CHAPTERS[this.chapterIndex]!;

    state.phase = 'playing';
    state.onboarding.active = false;
    state.onboarding.complete = true;
    state.mood = spec.mood;
    clearEntitiesForDemo(state);
    this.seedChapterStage(state, wrapped);
  }

  private once(key: string): boolean {
    if (this.firedFlags.has(key)) return false;
    this.firedFlags.add(key);
    return true;
  }

  private spawnDemoEnemy(state: SimState, type: 'rammer' | 'pinger' | 'chain_mine', x: number, z: number) {
    const enemy = createEnemy(this.demoEnemyId++, type, x, z);
    state.enemies.push(enemy);
    return enemy;
  }

  private seedChapterStage(state: SimState, idx: number): void {
    switch (idx) {
      case 0: {
        // Overview: calm approach of one Armored Rammer from north sluice
        this.spawnDemoEnemy(state, 'rammer', -0.4, -3.5);
        break;
      }
      case 1: {
        // Bronze Rim Hammers: clear open pool so wave rings read effortlessly
        break;
      }
      case 2: {
        // Rogue Spike: Rammer poised near center for dramatic slow-mo launch
        this.spawnDemoEnemy(state, 'rammer', 0.0, -1.65);
        break;
      }
      case 3: {
        // Cathedral Bells & Triad: crisp bell arc unobstructed
        state.overdriveCharge = 0.52;
        break;
      }
      case 4: {
        // Rankine Vortex & Chain-Mine Bola
        this.spawnDemoEnemy(state, 'chain_mine', -0.35, -0.45);
        break;
      }
      case 5: {
        // Vacuum Crater: Counter-Pinger + 2 flanking Rammers
        const pinger = this.spawnDemoEnemy(state, 'pinger', 0.0, -0.8);
        pinger.pingTimer = 0.9;
        this.spawnDemoEnemy(state, 'rammer', -1.85, -1.55);
        this.spawnDemoEnemy(state, 'rammer', 1.85, -1.45);
        break;
      }
      case 6: {
        // Chiaroscuro Twilight Overdrive Finale
        state.overdriveCharge = 1.0;
        this.spawnDemoEnemy(state, 'rammer', -2.0, -3.2);
        this.spawnDemoEnemy(state, 'rammer', 2.0, -3.1);
        this.spawnDemoEnemy(state, 'chain_mine', 0.0, -2.0);
        break;
      }
    }
  }

  update(state: SimState, realDt: number, device: InputDeviceKind): DemoUpdateResult {
    const spec = CHAPTERS[this.chapterIndex]!;
    const dt = this.paused ? 0 : Math.min(0.05, Math.max(0, realDt));
    this.chapterTime += dt;

    if (!this.paused && this.chapterTime >= spec.durationS) {
      this.goToChapter(state, (this.chapterIndex + 1) % CHAPTERS.length);
      return this.update(state, 0, device);
    }

    const t = this.chapterTime;
    const progress = clamp01(t / spec.durationS);
    const input = createEmptyInputFrame(device);
    input.stylusActive = true;

    let timeScale = 1.0;
    let cameraLabel = 'ESTABLISHING SWEEP';
    let activeInputBadge: string | null = null;
    let camera: CameraOverride = {
      pos: [0, 14.8, 14.5],
      target: [0, 0.4, -0.35],
      fov: 35.11,
    };
    let callouts: DemoCallout[] = [];

    const isTouch = device !== 'desktop';

    switch (this.chapterIndex) {
      // ---------------------------------------------------------------------
      // 01: THE OBSERVATORY & GOAL — High Sweep -> Low Brazier Push-In
      // ---------------------------------------------------------------------
      case 0: {
        const leg = clamp01(t / 4.2);
        camera = lerpCam(
          { pos: [4.8, 14.6, 15.8], target: [0, 0.35, 0.55], fov: 37 },
          { pos: [-2.4, 6.2, 12.6], target: [0, 0.75, 0.75], fov: 39 },
          leg,
        );
        cameraLabel = t < 4.2 ? 'HIGH ESTABLISHING SWEEP' : 'SANCTUARY PUSH-IN';

        // Stylus gentle figure-eight shimmer across the water
        input.stylusX = Math.sin(t * 1.1) * 1.5;
        input.stylusZ = Math.sin(t * 2.2) * 0.65;

        if (this.once('ch0_wave') && t > 1.0) {
          input.hammersTriggered = ['NW'];
        }
        // Keep demo rammer gracefully drifting without hurting seals
        const r = state.enemies[0];
        if (r && r.z > 2.0) r.vz *= 0.2;

        callouts = [
          {
            id: 'brazier',
            text: 'Sanctuary Brazier',
            subtext: 'Defend all 3 seals',
            worldPos: [0, 0.9, 5.35],
            emphasize: t >= 3.2,
          },
          {
            id: 'bells',
            text: 'Cathedral Bells',
            subtext: 'Launch enemies up here',
            worldPos: [-2.1, 3.6, -5.5],
          },
        ];
        if (r && r.alive) {
          callouts.push({
            id: 'rammer',
            text: 'Armored Rammer',
            subtext: '200 kg iron threat',
            worldPos: [r.x, r.y + 0.55, r.z],
            emphasize: t < 3.2,
          });
        }
        break;
      }

      // ---------------------------------------------------------------------
      // 02: BRONZE RIM HAMMERS — Low Macro Close-Up -> Wide Chord Wave Track
      // ---------------------------------------------------------------------
      case 1: {
        if (t < 3.1) {
          camera = lerpCam(
            { pos: [-1.55, 2.45, -1.25], target: [-4.14, 0.55, -4.14], fov: 35 },
            { pos: [-1.35, 2.65, -0.75], target: [-3.95, 0.42, -3.95], fov: 36 },
            t / 3.1,
          );
          cameraLabel = 'MACRO · BRONZE RIM HAMMER';
        } else {
          camera = lerpCam(
            { pos: [-1.35, 2.65, -0.75], target: [-3.95, 0.42, -3.95], fov: 36 },
            { pos: [0.0, 9.6, 11.4], target: [0, 0.2, -1.2], fov: 38 },
            (t - 3.1) / 1.4,
          );
          cameraLabel = 'WIDE · PAIRED WAVE CHORD';
        }

        if (t >= 0.9 && this.once('ch1_nw')) {
          input.hammersTriggered = ['NW'];
        }
        if (t >= 4.0 && this.once('ch1_chord')) {
          input.hammersTriggered = ['NW', 'NE'];
        }

        if (t >= 0.8 && t <= 1.8) {
          activeInputBadge = isTouch ? 'TAP [NW]' : 'PRESS [Q]';
        } else if (t >= 3.8 && t <= 5.2) {
          activeInputBadge = isTouch ? 'SLIDE [NW + NE]' : 'CHORD [Q + W]';
        }

        input.stylusX = 0;
        input.stylusZ = 1.6;

        callouts = [
          {
            id: 'hammer_nw',
            text: t < 3.1 ? 'Spring-Loaded Hammer' : 'Paired Chord Front',
            subtext: t < 3.1 ? 'Cams & coils drive wave ring' : 'Twin crests meet in center',
            worldPos: t < 3.1 ? [-4.14, 0.72, -4.14] : [0, 0.25, -2.1],
            emphasize: true,
          },
        ];
        if (t >= 3.6) {
          callouts.push({
            id: 'hammer_ne',
            text: isTouch ? 'NE Pad' : '[W] NE Hammer',
            subtext: '0.62 s cooldown',
            worldPos: [4.14, 0.75, -4.14],
          });
        }
        break;
      }

      // ---------------------------------------------------------------------
      // 03: ROGUE SPIKES — Grazing Water-Level Cinema Shot + 0.30x Slow-Mo!
      // ---------------------------------------------------------------------
      case 2: {
        camera = lerpCam(
          { pos: [-4.5, 2.35, 5.4], target: [0.0, 0.75, -1.2], fov: 36 },
          { pos: [2.8, 3.05, 6.2], target: [0.0, 1.35, -1.9], fov: 37 },
          progress,
        );
        cameraLabel = t >= 2.2 && t <= 4.3 ? 'GRAZING WATER LEVEL · 0.3× SLOW-MO' : 'GRAZING WATER LEVEL';

        const r = state.enemies[0];
        const targetX = r && r.alive ? r.x : 0;
        const targetZ = r && r.alive ? r.z : -1.65;
        input.stylusX = targetX;
        input.stylusZ = targetZ + 0.15;

        if (t >= 0.45 && this.once('ch2_hammers')) {
          input.hammersTriggered = ['NW', 'NE'];
        }
        if (t >= 1.1 && t < 2.22) {
          input.plungeHolding = true;
          input.plungeHoldTime = Math.min(0.5, (t - 1.1) * 0.46);
          input.plungeChargeNorm = clamp01((t - 1.1) / 1.12);
          activeInputBadge = isTouch ? 'HOLD WATER · CHARGING' : 'HOLD [LMB] · CHARGING';
        }
        if (t >= 2.22 && this.once('ch2_release')) {
          input.plungeRelease = true;
          input.plungeHoldTime = 0.48;
          input.plungeChargeNorm = 1.0;
          // Ensure an unmistakable towering Rogue Spike erupts right beneath the Rammer
          state.activeSpikes.push({
            id: state.nextEntityId++,
            x: targetX,
            z: targetZ,
            strength: 1.35,
            age: 0,
            duration: 1.1,
            deadCenter: true,
          });
          if (r && r.alive) {
            r.vy = 6.8;
            r.vz = -3.8;
            r.airborne = true;
            r.staggerTimer = 1.1;
            r.hitFlash = 1.0;
          }
          state.events.spikes.push({
            id: state.nextEntityId - 1,
            x: targetX,
            z: targetZ,
            strength: 1.35,
            age: 0,
            duration: 1.1,
            deadCenter: true,
          });
          state.events.cameraTraumaAdd += 0.35;
        }
        if (t >= 2.22 && t <= 4.3) {
          timeScale = 0.30;
          activeInputBadge = isTouch ? 'LIFT! ROGUE SPIKE' : 'RELEASE [LMB]! ROGUE SPIKE';
        }

        callouts = [
          {
            id: 'stylus',
            text: t < 2.22 ? 'Brass Plunge Stylus' : 'Erupting Rogue Spike',
            subtext: t < 2.22 ? 'Lift charges bigger wave' : 'Constructive peak throws 200 kg!',
            worldPos: [targetX, t < 2.22 ? 0.95 : 1.75, targetZ],
            emphasize: true,
          },
        ];
        if (r && r.alive && r.y > 0.35) {
          callouts.push({
            id: 'air_rammer',
            text: 'Launched Skyward!',
            subtext: '±10° aim assist to bells',
            worldPos: [r.x, r.y + 0.55, r.z],
          });
        }
        break;
      }

      // ---------------------------------------------------------------------
      // 04: SWINGING BELLS & I -> IV -> V TRIAD — Low Upward -> Wide Dome
      // ---------------------------------------------------------------------
      case 3: {
        if (t < 4.9) {
          camera = lerpCam(
            { pos: [2.8, 1.9, 2.2], target: [-0.2, 3.35, -5.5], fov: 40 },
            { pos: [-2.4, 2.2, 2.6], target: [0.3, 3.45, -5.5], fov: 40 },
            t / 4.9,
          );
          cameraLabel = 'LOW ANGLE · CATHEDRAL BELL ARC';
        } else {
          camera = lerpCam(
            { pos: [-2.4, 2.2, 2.6], target: [0.3, 3.45, -5.5], fov: 40 },
            { pos: [0, 12.2, 13.4], target: [0, 0.5, -0.5], fov: 37 },
            (t - 4.9) / 1.4,
          );
          cameraLabel = 'WIDE · TRIAD MEGA-DETONATION';
        }

        // Bells: id 3 = I (north-right), id 1 = IV (NW), id 2 = V (north-left)
        const bI = state.bells[3];
        const bIV = state.bells[1];
        const bV = state.bells[2];

        if (t >= 0.85 && bI && this.once('ch3_bell_i')) {
          queueBellStrike(state, bI.id, 1.15, false);
        }
        if (t >= 2.65 && bIV && this.once('ch3_bell_iv')) {
          queueBellStrike(state, bIV.id, 1.25, false);
        }
        if (t >= 4.45 && bV && this.once('ch3_bell_v')) {
          queueBellStrike(state, bV.id, 1.5, true);
        }

        if (t >= 4.45 && t <= 5.65) {
          timeScale = 0.42;
          activeInputBadge = 'TRIAD COMPLETE · I → IV → V';
        } else if (t < 2.65 && t >= 0.85) {
          activeInputBadge = 'I STRUCK · NEXT: IV';
        } else if (t < 4.45 && t >= 2.65) {
          activeInputBadge = 'IV STRUCK · NEXT: V';
        }

        callouts = [];
        if (bI) {
          callouts.push({
            id: 'bell_i',
            text: 'Bell I (D2)',
            subtext: bI.nextInTriad ? 'Next glowing rim' : 'First tone',
            worldPos: [bI.x, bI.y - 0.9, bI.z],
            emphasize: bI.nextInTriad || (t >= 0.85 && t < 2.2),
          });
        }
        if (bV && t >= 2.2) {
          callouts.push({
            id: 'bell_v',
            text: 'Bell V (A2)',
            subtext: 'Completes gilded shockwave',
            worldPos: [bV.x, bV.y - 0.9, bV.z],
            emphasize: bV.nextInTriad || t >= 4.45,
          });
        }
        if (t >= 4.6) {
          callouts.push({
            id: 'shockwave',
            text: 'Triad Mega-Detonation',
            subtext: '+30% Oil Charge · Clears basin',
            worldPos: [0, 0.4, 0],
            emphasize: true,
          });
        }
        break;
      }

      // ---------------------------------------------------------------------
      // 05: RANKINE VORTEX & CHAIN-MINE BOLA — Tight 45° Whirlpool Tracking
      // ---------------------------------------------------------------------
      case 4: {
        camera = lerpCam(
          { pos: [4.2, 6.2, 5.8], target: [-0.2, 0.25, -0.6], fov: 36 },
          { pos: [-2.8, 6.8, 6.6], target: [0.6, 0.65, -2.2], fov: 37 },
          progress,
        );
        cameraLabel = '45° WHIRLPOOL TRACKING SHOT';

        const mine = state.enemies[0];
        if (t >= 0.3 && t < 3.6) {
          const ang = t * 5.8;
          const rSwirl = 0.55;
          input.stylusX = -0.35 + Math.cos(ang) * rSwirl;
          input.stylusZ = -0.45 + Math.sin(ang) * rSwirl;
          input.vortexActive = true;
          input.vortexCenter = { x: -0.35, z: -0.45 };
          input.vortexSwirlRate = 5.2;
          if (t >= 2.0) {
            input.vortexAimDir = { x: 0.32, z: -0.94 };
            activeInputBadge = isTouch ? 'AIM STRAIGHT · OPTICAL RIBBON' : 'POINT AT BELL · [RMB]';
          } else {
            activeInputBadge = isTouch ? 'SWIRL 160° TO CAPTURE' : 'SWIRL [RMB] TO SPIN BOLA';
          }
        } else if (t >= 3.6 && this.once('ch4_fling')) {
          input.vortexRelease = true;
          input.vortexCenter = { x: -0.35, z: -0.45 };
          input.vortexAimDir = { x: 0.32, z: -0.94 };
          if (mine && mine.alive) {
            mine.vx = 3.2;
            mine.vz = -9.0;
            mine.vy = 5.4;
            mine.airborne = true;
            mine.bolaSpin = 12.0;
          }
          activeInputBadge = isTouch ? 'LIFT TO FLING!' : 'RELEASE [RMB] TO FLING!';
        }

        callouts = [];
        if (mine && mine.alive) {
          callouts.push({
            id: 'bola',
            text: t < 3.6 ? 'Chain-Mine Bola' : 'Launched Into Bell!',
            subtext: t < 3.6 ? '3 mines captured by whirlpool' : 'Triggers massive clapper strike',
            worldPos: [mine.x, mine.y + 0.65, mine.z],
            emphasize: true,
          });
        }
        if (t >= 1.8 && t < 3.8) {
          callouts.push({
            id: 'ribbon',
            text: 'Optical Current Ribbon',
            subtext: 'Exact launch vector preview',
            worldPos: [0.35, 0.15, -2.5],
          });
        }
        break;
      }

      // ---------------------------------------------------------------------
      // 06: LOCALIZED VACUUM CRATER — Low Side-Angle Implosion Shot
      // ---------------------------------------------------------------------
      case 5: {
        camera = lerpCam(
          { pos: [6.4, 3.35, 3.6], target: [0.0, 0.35, -0.9], fov: 37 },
          { pos: [4.2, 4.45, 6.4], target: [0.0, 0.55, -0.6], fov: 37 },
          progress,
        );
        cameraLabel = 'SIDE ANGLE · 2.6 m IMPLOSION';

        input.stylusX = 0.0;
        input.stylusZ = -0.8;

        if (t >= 2.35 && this.once('ch5_vacuum')) {
          input.vacuumTrigger = true;
          input.vacuumTarget = { x: 0.0, z: -0.8 };
          state.events.cameraTraumaAdd += 0.28;
        }
        if (t >= 2.2 && t <= 3.7) {
          timeScale = 0.45;
          activeInputBadge = isTouch ? 'TWO-FINGER PINCH / [VAC]' : 'PRESS [SPACE] · VACUUM';
        }

        callouts = [
          {
            id: 'pinger',
            text: t < 2.35 ? 'Counter-Pinger' : 'Pulled Violent Inward',
            subtext: t < 2.35 ? 'Cancels single hammer rings' : 'Local 2.6 m kernel keeps outer waves',
            worldPos: [0.0, 0.72, -0.8],
            emphasize: true,
          },
        ];
        if (t < 2.35) {
          callouts.push({
            id: 'outer_safe',
            text: 'Outer Basin Untouched',
            subtext: 'C¹-smooth cosine boundary',
            worldPos: [-2.8, 0.2, -1.6],
          });
        }
        break;
      }

      // ---------------------------------------------------------------------
      // 07: OIL-FILM TENSION OVERDRIVE — Chiaroscuro Twilight Finale Sweep
      // ---------------------------------------------------------------------
      case 6: {
        camera = lerpCam(
          { pos: [-5.4, 6.6, 10.2], target: [0, 0.45, -0.6], fov: 38 },
          { pos: [0.0, 14.85, 14.5], target: [0, 0.4, -0.35], fov: 35.11 },
          progress,
        );
        cameraLabel = 'TWILIGHT FINALE · 1.8× WAVE SPEED';

        if (t >= 0.75 && this.once('ch6_oil')) {
          input.overdriveToggle = true;
          activeInputBadge = isTouch ? 'TAP [OIL] SEAL' : 'PRESS [SHIFT] · OVERDRIVE';
        }
        if (t >= 1.4 && this.once('ch6_c1')) {
          input.hammersTriggered = ['NW', 'SE'];
        }
        if (t >= 2.55 && this.once('ch6_c2')) {
          input.hammersTriggered = ['NE', 'SW'];
        }
        if (t >= 3.85 && this.once('ch6_ring')) {
          input.cathedralRingTrigger = true;
          activeInputBadge = isTouch ? 'CATHEDRAL RING · ALL 4' : 'CHORD [Q+W+A+S]';
        }

        input.stylusX = Math.sin(t * 2.1) * 1.9;
        input.stylusZ = -0.8 + Math.cos(t * 2.1) * 1.2;

        callouts = [
          {
            id: 'oil',
            text: 'Oil-Film Overdrive',
            subtext: '1.8× speed · Halved damping',
            worldPos: [0, 0.25, 0.6],
            emphasize: true,
          },
          {
            id: 'braziers',
            text: 'Twilight Reflections',
            subtext: 'Clamped < 1.15 so spikes pop',
            worldPos: [-4.2, 0.25, 1.15],
          },
        ];
        break;
      }
    }

    let moodChanged: MoodId | null = null;
    if (spec.mood !== this.lastMood) {
      this.lastMood = spec.mood;
      moodChanged = spec.mood;
    }

    return {
      simDt: dt * timeScale,
      input,
      camera,
      moodChanged,
      view: {
        active: this.active,
        paused: this.paused,
        chapterIndex: this.chapterIndex,
        chapterCount: CHAPTERS.length,
        chapterProgress: progress,
        title: spec.title,
        subtitle: spec.subtitle,
        description: spec.description,
        cameraLabel,
        slowMoActive: timeScale < 0.9,
        activeInputBadge,
        controlHintDesktop: spec.controlHintDesktop,
        controlHintTouch: spec.controlHintTouch,
        callouts,
        chapters: CHAPTERS.map((c) => ({ title: c.title })),
      },
    };
  }
}
