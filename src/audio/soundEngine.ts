/**
 * 100% procedural Web Audio binaural spatial sound engine & Android haptics for ANTINODE.
 * Zero external audio files, zero CDNs. Safe on iOS Safari (1-sample silent unlock,
 * 'interrupted' recovery, feature-detected navigator.audioSession.type = 'playback')
 * and Android Chrome (navigator.vibrate() haptics with silent no-op elsewhere).
 */

import type { AudioBridge } from '../contracts';
import type { HammerCorner, SimEvents, SimState, TriadDegree } from '../sim/types';
import { WORLD_CONSTANTS } from '../sim/types';
import { generatePantheonImpulseResponse } from './reverb';

interface AudioSessionLike {
  type?: string;
}

interface NavigatorWithAudioSession extends Navigator {
  audioSession?: AudioSessionLike;
}

interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: typeof AudioContext;
}

const HAMMER_BASE_FREQ: Record<HammerCorner, number> = {
  NW: 118.0,
  NE: 126.0,
  SW: 104.0,
  SE: 112.0,
};

const TRIAD_BELL_FREQ: Record<TriadDegree, number> = {
  I: 73.42, // D2
  IV: 98.0, // G2
  V: 110.0, // A2
};

const HAMMER_PARTIALS: ReadonlyArray<{ ratio: number; amp: number; decay: number }> = [
  { ratio: 1.0, amp: 0.42, decay: 0.62 },
  { ratio: 1.56, amp: 0.24, decay: 0.44 },
  { ratio: 2.13, amp: 0.16, decay: 0.31 },
  { ratio: 2.74, amp: 0.1, decay: 0.22 },
  { ratio: 3.31, amp: 0.06, decay: 0.15 },
];

const BELL_PARTIALS: ReadonlyArray<{ ratio: number; amp: number; decay: number; beatHz: number }> = [
  { ratio: 0.5, amp: 0.34, decay: 5.8, beatHz: 0.28 }, // Hum
  { ratio: 1.0, amp: 0.36, decay: 4.3, beatHz: 0.72 }, // Prime
  { ratio: 1.189, amp: 0.22, decay: 3.1, beatHz: 0.95 }, // Minor-3rd Tierce
  { ratio: 1.498, amp: 0.16, decay: 2.2, beatHz: 0.54 }, // Quint
  { ratio: 2.0, amp: 0.2, decay: 1.75, beatHz: 1.15 }, // Nominal
  { ratio: 2.996, amp: 0.08, decay: 0.92, beatHz: 1.6 }, // Superquint shimmer
];

const D_MAJOR_CHORD_HZ: ReadonlyArray<{ hz: number; delay: number; amp: number; decay: number }> = [
  { hz: 73.42, delay: 0.0, amp: 0.2, decay: 4.8 }, // D2
  { hz: 110.0, delay: 0.03, amp: 0.15, decay: 4.4 }, // A2
  { hz: 146.83, delay: 0.06, amp: 0.14, decay: 4.0 }, // D3
  { hz: 185.0, delay: 0.11, amp: 0.1, decay: 3.6 }, // F#3
  { hz: 220.0, delay: 0.16, amp: 0.1, decay: 3.4 }, // A3
  { hz: 293.66, delay: 0.22, amp: 0.075, decay: 3.0 }, // D4
  { hz: 369.99, delay: 0.28, amp: 0.055, decay: 2.6 }, // F#4
];

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as WindowWithWebkitAudio;
  return window.AudioContext ?? win.webkitAudioContext ?? null;
}

function setPlaybackAudioSession(): void {
  if (typeof navigator === 'undefined') return;
  try {
    const nav = navigator as NavigatorWithAudioSession;
    if ('audioSession' in nav && nav.audioSession !== undefined) {
      nav.audioSession.type = 'playback';
    }
  } catch {
    // Graceful no-op on browsers that disallow or reject audioSession mutation
  }
}

function triggerVibrate(pattern: number | number[]): void {
  if (typeof navigator === 'undefined') return;
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Silent no-op on iOS Safari / desktop / restricted contexts
  }
}

function createNoiseBuffer(ctx: AudioContext, durationSeconds: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSeconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 0x517cc1b7;
  for (let i = 0; i < length; i++) {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    data[i] = ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1;
  }
  return buffer;
}

interface ContinuousRig {
  tensionOsc1: OscillatorNode;
  tensionOsc2: OscillatorNode;
  tensionFilter: BiquadFilterNode;
  tensionGain: GainNode;

  stylusSource: AudioBufferSourceNode;
  stylusFilter: BiquadFilterNode;
  stylusGain: GainNode;

  vortexOsc: OscillatorNode;
  vortexFilter: BiquadFilterNode;
  vortexGain: GainNode;

  overdriveOsc: OscillatorNode;
  overdriveGain: GainNode;
}

/** Small random pitch ratio so repeated untuned hits never sound copy-pasted. */
function varyPitch(amount: number): number {
  return 1 + (Math.random() * 2 - 1) * amount;
}

export function createSoundEngine(): AudioBridge {
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let compressor: DynamicsCompressorNode | null = null;
  let dryBus: GainNode | null = null;
  let wetSend: GainNode | null = null;
  let wetGain: GainNode | null = null;
  let convolver: ConvolverNode | null = null;
  let wetHP: BiquadFilterNode | null = null;
  let wetLP: BiquadFilterNode | null = null;
  let noiseBuffer: AudioBuffer | null = null;
  let continuous: ContinuousRig | null = null;
  /** Continuous beds (hums, drag hiss) route through here so big hits can duck them. */
  let bedDry: GainNode | null = null;
  let bedWet: GainNode | null = null;

  let muted = false;
  let disposed = false;
  let unlocked = false;
  let suspendedForBg = false;

  let smoothedTension = 0;
  let lastHapticAtMs = 0;
  let chainClinkAccum = 0;

  const masterNominalGain = 0.82;

  const handleStateChange = (): void => {
    if (disposed || ctx === null) return;
    if (ctx.state === 'running') {
      suspendedForBg = false;
    }
  };

  function ensureContext(): AudioContext | null {
    if (disposed) return null;
    if (ctx !== null) return ctx;

    const AudioCtxCtor = getAudioContextCtor();
    if (AudioCtxCtor === null) return null;

    setPlaybackAudioSession();

    try {
      ctx = new AudioCtxCtor({ latencyHint: 'interactive' });
    } catch {
      return null;
    }

    ctx.addEventListener('statechange', handleStateChange);

    // Master bus: dry + Pantheon dome ConvolverNode -> DynamicsCompressor -> Destination
    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0.0001 : masterNominalGain;

    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -13;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.14;

    dryBus = ctx.createGain();
    dryBus.gain.value = 0.92;

    wetSend = ctx.createGain();
    wetSend.gain.value = 1.0;

    wetHP = ctx.createBiquadFilter();
    wetHP.type = 'highpass';
    wetHP.frequency.value = 115;

    wetLP = ctx.createBiquadFilter();
    wetLP.type = 'lowpass';
    wetLP.frequency.value = 5400;

    convolver = ctx.createConvolver();
    convolver.buffer = generatePantheonImpulseResponse(ctx, { durationSeconds: 2.4, diameterMeters: 12.0 });

    wetGain = ctx.createGain();
    wetGain.gain.value = 0.36;

    dryBus.connect(masterGain);
    wetSend.connect(wetHP);
    wetHP.connect(convolver);
    convolver.connect(wetLP);
    wetLP.connect(wetGain);
    wetGain.connect(masterGain);

    masterGain.connect(compressor);
    compressor.connect(ctx.destination);

    noiseBuffer = createNoiseBuffer(ctx, 2.5);
    bedDry = ctx.createGain();
    bedWet = ctx.createGain();
    bedDry.connect(dryBus);
    bedWet.connect(wetSend);
    continuous = buildContinuousRig(ctx, noiseBuffer, bedDry, bedWet);

    return ctx;
  }

  function buildContinuousRig(
    audioCtx: AudioContext,
    sharedNoise: AudioBuffer,
    dry: AudioNode,
    wet: AudioNode,
  ): ContinuousRig {
    // 1. Rising tension-singing resonance hum (f ∝ √T)
    const tensionOsc1 = audioCtx.createOscillator();
    tensionOsc1.type = 'triangle';
    tensionOsc1.frequency.value = 138;

    const tensionOsc2 = audioCtx.createOscillator();
    tensionOsc2.type = 'sine';
    tensionOsc2.frequency.value = 207.8; // Slightly beating fifth shimmer

    const tensionFilter = audioCtx.createBiquadFilter();
    tensionFilter.type = 'bandpass';
    tensionFilter.frequency.value = 420;
    tensionFilter.Q.value = 2.6;

    const tensionGain = audioCtx.createGain();
    tensionGain.gain.value = 0.0;

    tensionOsc1.connect(tensionFilter);
    tensionOsc2.connect(tensionFilter);
    tensionFilter.connect(tensionGain);
    tensionGain.connect(dry);
    tensionGain.connect(wet);
    tensionOsc1.start();
    tensionOsc2.start();

    // 2. Stylus water drag hiss
    const stylusSource = audioCtx.createBufferSource();
    stylusSource.buffer = sharedNoise;
    stylusSource.loop = true;

    const stylusFilter = audioCtx.createBiquadFilter();
    stylusFilter.type = 'bandpass';
    stylusFilter.frequency.value = 680;
    stylusFilter.Q.value = 1.4;

    const stylusGain = audioCtx.createGain();
    stylusGain.gain.value = 0.0;

    stylusSource.connect(stylusFilter);
    stylusFilter.connect(stylusGain);
    stylusGain.connect(dry);
    stylusSource.start();

    // 3. Swirling Rankine vortex low hum
    const vortexOsc = audioCtx.createOscillator();
    vortexOsc.type = 'sine';
    vortexOsc.frequency.value = 84;

    const vortexFilter = audioCtx.createBiquadFilter();
    vortexFilter.type = 'lowpass';
    vortexFilter.frequency.value = 260;

    const vortexGain = audioCtx.createGain();
    vortexGain.gain.value = 0.0;

    vortexOsc.connect(vortexFilter);
    vortexFilter.connect(vortexGain);
    vortexGain.connect(dry);
    vortexGain.connect(wet);
    vortexOsc.start();

    // 4. Oil-film overdrive resonant shimmer
    const overdriveOsc = audioCtx.createOscillator();
    overdriveOsc.type = 'sine';
    overdriveOsc.frequency.value = 293.66; // D4 glass sheen

    const overdriveGain = audioCtx.createGain();
    overdriveGain.gain.value = 0.0;

    overdriveOsc.connect(overdriveGain);
    overdriveGain.connect(wet);
    overdriveOsc.start();

    return {
      tensionOsc1,
      tensionOsc2,
      tensionFilter,
      tensionGain,
      stylusSource,
      stylusFilter,
      stylusGain,
      vortexOsc,
      vortexFilter,
      vortexGain,
      overdriveOsc,
      overdriveGain,
    };
  }

  /** Sidechain-style duck: dip the beds fast, then let them swell back. */
  function duckBeds(depth: number, holdS: number): void {
    if (ctx === null || bedDry === null || bedWet === null) return;
    const now = ctx.currentTime;
    for (const bus of [bedDry, bedWet]) {
      bus.gain.cancelScheduledValues(now);
      bus.gain.setTargetAtTime(1 - depth, now, 0.008);
      bus.gain.setTargetAtTime(1, now + holdS, 0.16);
    }
  }

  function playSilentUnlockSample(audioCtx: AudioContext): void {
    try {
      const silentBuffer = audioCtx.createBuffer(1, 1, audioCtx.sampleRate);
      const src = audioCtx.createBufferSource();
      src.buffer = silentBuffer;
      src.connect(audioCtx.destination);
      src.onended = () => {
        try {
          src.disconnect();
        } catch {
          // Ignore disconnect errors on ended node
        }
      };
      src.start(0);
    } catch {
      // Ignore if destination not ready yet
    }
  }

  function createSpatialBus(
    audioCtx: AudioContext,
    worldX: number,
    worldZ: number,
    wetAmount: number,
  ): { input: GainNode; cleanup: (afterSeconds: number) => void } {
    const input = audioCtx.createGain();
    const pan = clamp(worldX / WORLD_CONSTANTS.BASIN_RADIUS, -1, 1) * 0.86;
    const dist = Math.hypot(worldX, worldZ - 4.0);
    const distGain = clamp(1.12 - dist * 0.04, 0.55, 1.0);
    input.gain.value = distGain;

    // Slight rear-basin high-shelf softening for North (-Z) depth cues
    const rearFilter = audioCtx.createBiquadFilter();
    rearFilter.type = 'lowpass';
    const northNorm = clamp((-worldZ + 5.5) / 11.5, 0, 1);
    rearFilter.frequency.value = 9500 - northNorm * 3200;

    const panner =
      typeof audioCtx.createStereoPanner === 'function' ? audioCtx.createStereoPanner() : null;
    if (panner !== null) {
      panner.pan.value = pan;
    }

    const dryTap = audioCtx.createGain();
    dryTap.gain.value = 1.0;

    const wetTap = audioCtx.createGain();
    wetTap.gain.value = wetAmount;

    input.connect(rearFilter);
    if (panner !== null) {
      rearFilter.connect(panner);
      panner.connect(dryTap);
      panner.connect(wetTap);
    } else {
      rearFilter.connect(dryTap);
      rearFilter.connect(wetTap);
    }

    if (dryBus !== null) dryTap.connect(dryBus);
    if (wetSend !== null) wetTap.connect(wetSend);

    let cleaned = false;
    const cleanup = (afterSeconds: number): void => {
      if (cleaned) return;
      cleaned = true;
      const delayMs = Math.max(40, Math.ceil(afterSeconds * 1000) + 60);
      setTimeout(() => {
        try {
          input.disconnect();
          rearFilter.disconnect();
          panner?.disconnect();
          dryTap.disconnect();
          wetTap.disconnect();
        } catch {
          // Already torn down
        }
      }, delayMs);
    };

    return { input, cleanup };
  }

  function scheduleHaptic(pattern: number | number[], priority: 'low' | 'high'): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const minGap = priority === 'high' ? 16 : 38;
    if (nowMs - lastHapticAtMs < minGap && priority === 'low') return;
    lastHapticAtMs = nowMs;
    triggerVibrate(pattern);
  }

  function isReady(): boolean {
    return !disposed && ctx !== null && ctx.state === 'running' && !muted;
  }

  function playHammer(corner: HammerCorner, x: number, z: number): void {
    if (ctx === null || noiseBuffer === null || !isReady()) return;
    const now = ctx.currentTime;
    const vary = varyPitch(0.05);
    const baseFreq = HAMMER_BASE_FREQ[corner];
    const spatial = createSpatialBus(ctx, x, z, 0.48);

    // 1. Sub hydraulic rim thump
    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = 'sine';
    bodyOsc.frequency.setValueAtTime((baseFreq * 1.15) * vary, now);
    bodyOsc.frequency.exponentialRampToValueAtTime((44) * vary, now + 0.16);

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.linearRampToValueAtTime(0.46, now + 0.005);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(spatial.input);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.36);

    // 2. Inharmonic cast-bronze modal overtones
    for (let i = 0; i < HAMMER_PARTIALS.length; i++) {
      const p = HAMMER_PARTIALS[i];
      if (p === undefined) continue;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime((baseFreq * p.ratio) * vary, now);
      osc.frequency.exponentialRampToValueAtTime((baseFreq * p.ratio * 0.992) * vary, now + p.decay);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(p.amp * 0.24, now + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, now + p.decay);

      osc.connect(g);
      g.connect(spatial.input);
      osc.start(now);
      osc.stop(now + p.decay + 0.03);
    }

    // 3. Mechanical spring recoil click (~26 ms after hammer contact)
    const clickTime = now + 0.026;
    const clickOsc = ctx.createOscillator();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime((1680) * vary, clickTime);
    clickOsc.frequency.exponentialRampToValueAtTime((620) * vary, clickTime + 0.025);

    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(0.0001, clickTime);
    clickGain.gain.linearRampToValueAtTime(0.085, clickTime + 0.002);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, clickTime + 0.03);

    clickOsc.connect(clickGain);
    clickGain.connect(spatial.input);
    clickOsc.start(clickTime);
    clickOsc.stop(clickTime + 0.036);

    // 4. Rim water splash burst
    const splash = ctx.createBufferSource();
    splash.buffer = noiseBuffer;
    const splashFilter = ctx.createBiquadFilter();
    splashFilter.type = 'bandpass';
    splashFilter.frequency.setValueAtTime((980) * vary, now);
    splashFilter.frequency.exponentialRampToValueAtTime((410) * vary, now + 0.24);
    splashFilter.Q.value = 1.1;

    const splashGain = ctx.createGain();
    splashGain.gain.setValueAtTime(0.0001, now);
    splashGain.gain.linearRampToValueAtTime(0.24, now + 0.008);
    splashGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

    splash.connect(splashFilter);
    splashFilter.connect(splashGain);
    splashGain.connect(spatial.input);
    splash.start(now);
    splash.stop(now + 0.3);

    spatial.cleanup(0.75);
  }

  function playPlunge(x: number, z: number, strength: number, softAbort: boolean): void {
    if (ctx === null || noiseBuffer === null || !isReady()) return;
    const now = ctx.currentTime;
    const vary = varyPitch(0.05);
    const s = softAbort ? 0.26 : clamp(strength, 0.25, 1.2);
    const spatial = createSpatialBus(ctx, x, z, softAbort ? 0.18 : 0.34);

    // Cavitation drop bloop
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime((softAbort ? 185 : 132 + s * 22) * vary, now);
    osc.frequency.exponentialRampToValueAtTime((softAbort ? 110 : 42) * vary, now + (softAbort ? 0.09 : 0.18));

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(softAbort ? 0.11 : 0.32 * s, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (softAbort ? 0.13 : 0.26));

    osc.connect(gain);
    gain.connect(spatial.input);
    osc.start(now);
    osc.stop(now + 0.29);

    // Compact water entry splash
    const splash = ctx.createBufferSource();
    splash.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime((softAbort ? 1400 : 880) * vary, now);
    filter.frequency.exponentialRampToValueAtTime((360) * vary, now + 0.22);
    filter.Q.value = 1.5;

    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, now);
    sg.gain.linearRampToValueAtTime(softAbort ? 0.06 : 0.18 * s, now + 0.006);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    splash.connect(filter);
    filter.connect(sg);
    sg.connect(spatial.input);
    splash.start(now);
    splash.stop(now + 0.26);

    spatial.cleanup(0.45);
  }

  function playRogueSpike(x: number, z: number, strength: number, deadCenter: boolean): void {
    if (ctx === null || noiseBuffer === null || !isReady()) return;
    const now = ctx.currentTime;
    const vary = varyPitch(0.05);
    const s = clamp(strength, 0.5, 1.45);
    const spatial = createSpatialBus(ctx, x, z, 0.58);

    // 1. 42-60 Hz hydraulic sine pitch-drop punch
    const startHz = deadCenter ? 60 : 56;
    const endHz = deadCenter ? 42 : 44;
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime((startHz) * vary, now);
    subOsc.frequency.exponentialRampToValueAtTime((endHz) * vary, now + 0.22);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.linearRampToValueAtTime(Math.min(0.68, 0.44 * s), now + 0.005);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

    subOsc.connect(subGain);
    subGain.connect(spatial.input);
    subOsc.start(now);
    subOsc.stop(now + 0.45);

    // 2. Bandpass splash roar
    const roar = ctx.createBufferSource();
    roar.buffer = noiseBuffer;
    const roarFilter = ctx.createBiquadFilter();
    roarFilter.type = 'bandpass';
    roarFilter.frequency.setValueAtTime((420) * vary, now);
    roarFilter.frequency.exponentialRampToValueAtTime((1480) * vary, now + 0.075);
    roarFilter.frequency.exponentialRampToValueAtTime((520) * vary, now + 0.56);
    roarFilter.Q.value = 0.95;

    const roarGain = ctx.createGain();
    roarGain.gain.setValueAtTime(0.0001, now);
    roarGain.gain.linearRampToValueAtTime(Math.min(0.42, 0.28 * s), now + 0.014);
    roarGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.62);

    roar.connect(roarFilter);
    roarFilter.connect(roarGain);
    roarGain.connect(spatial.input);
    roar.start(now);
    roar.stop(now + 0.66);

    // 3. Glistening micro-droplet patter impulses
    const dropCount = deadCenter ? 9 : 6;
    for (let i = 0; i < dropCount; i++) {
      const tDrop = now + 0.09 + i * 0.036 + ((i * 37) % 13) * 0.002;
      const drop = ctx.createBufferSource();
      drop.buffer = noiseBuffer;
      const df = ctx.createBiquadFilter();
      df.type = 'highpass';
      df.frequency.value = 3200 + ((i * 613) % 3400);

      const dg = ctx.createGain();
      dg.gain.setValueAtTime(0.0001, tDrop);
      dg.gain.linearRampToValueAtTime(0.048 * s, tDrop + 0.003);
      dg.gain.exponentialRampToValueAtTime(0.0001, tDrop + 0.022);

      drop.connect(df);
      df.connect(dg);
      dg.connect(spatial.input);
      drop.start(tDrop, ((i * 0.17) % 1.4), 0.028);
    }

    spatial.cleanup(1.0);
  }

  function playBellStrike(
    degree: TriadDegree,
    freqHz: number,
    x: number,
    z: number,
    intensity: number,
    angVel: number,
    viaBola: boolean,
  ): void {
    if (ctx === null || noiseBuffer === null || !isReady()) return;
    const now = ctx.currentTime;
    const baseHz = freqHz > 20 ? freqHz : TRIAD_BELL_FREQ[degree];
    const amp = clamp(intensity, 0.35, 1.35);
    const spatial = createSpatialBus(ctx, x, z, 0.88);

    // Subtle pendulum-swing Doppler modulation
    const doppler = clamp(angVel * 0.0065, -0.028, 0.028);
    const dopplerDepth = baseHz * doppler;

    let maxDecay = 0.9;
    for (let i = 0; i < BELL_PARTIALS.length; i++) {
      const p = BELL_PARTIALS[i];
      if (p === undefined) continue;
      const decay = p.decay * (0.85 + 0.25 * Math.min(1, amp));
      if (decay > maxDecay) maxDecay = decay;

      const fCenter = baseHz * p.ratio;
      // Pair of slightly detuned oscillators for authentic cast-bronze beating shimmer
      for (let pair = 0; pair < 2; pair++) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        const detuneOffset = pair === 0 ? -p.beatHz * 0.5 : p.beatHz * 0.5;
        osc.frequency.setValueAtTime(fCenter + detuneOffset + dopplerDepth * p.ratio, now);
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(20, fCenter + detuneOffset),
          now + Math.min(1.8, decay * 0.5),
        );

        const g = ctx.createGain();
        const peak = p.amp * amp * 0.145 * (pair === 0 ? 1.0 : 0.68);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(peak, now + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, now + decay);

        osc.connect(g);
        g.connect(spatial.input);
        osc.start(now);
        osc.stop(now + decay + 0.05);
      }
    }

    // Metallic clapper *TINK* spark burst
    const clapperFreqs = viaBola ? [2420, 3890, 5210] : [2080, 3360, 4720];
    for (let i = 0; i < clapperFreqs.length; i++) {
      const cf = clapperFreqs[i];
      if (cf === undefined) continue;
      const tink = ctx.createOscillator();
      tink.type = 'triangle';
      tink.frequency.setValueAtTime(cf, now);

      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0.0001, now);
      tg.gain.linearRampToValueAtTime((viaBola ? 0.11 : 0.075) * amp, now + 0.0015);
      tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.11 - i * 0.018);

      tink.connect(tg);
      tg.connect(spatial.input);
      tink.start(now);
      tink.stop(now + 0.13);
    }

    // Crisp transient contact burst
    const spark = ctx.createBufferSource();
    spark.buffer = noiseBuffer;
    const sf = ctx.createBiquadFilter();
    sf.type = 'bandpass';
    sf.frequency.value = viaBola ? 4800 : 3900;
    sf.Q.value = 3.2;

    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, now);
    sg.gain.linearRampToValueAtTime(0.11 * amp, now + 0.002);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

    spark.connect(sf);
    sf.connect(sg);
    sg.connect(spatial.input);
    spark.start(now);
    spark.stop(now + 0.055);

    spatial.cleanup(maxDecay + 0.25);
  }

  function playTriadBloom(): void {
    if (ctx === null || !isReady()) return;
    const now = ctx.currentTime;
    const spatial = createSpatialBus(ctx, 0, -2.2, 0.96);

    // Deep cathedral resonance drop
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(73.42, now);
    sub.frequency.exponentialRampToValueAtTime(36.71, now + 0.65);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.linearRampToValueAtTime(0.42, now + 0.025);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);

    sub.connect(subGain);
    subGain.connect(spatial.input);
    sub.start(now);
    sub.stop(now + 1.9);

    // Rich arpeggiated D-major cathedral chord bloom
    for (let i = 0; i < D_MAJOR_CHORD_HZ.length; i++) {
      const note = D_MAJOR_CHORD_HZ[i];
      if (note === undefined) continue;
      const t0 = now + note.delay;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(note.hz, t0);

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(note.hz * 1.003, t0);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(note.hz * 5.2, t0);
      lp.frequency.exponentialRampToValueAtTime(note.hz * 1.6, t0 + note.decay);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(note.amp * 0.42, t0 + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + note.decay);

      osc1.connect(lp);
      osc2.connect(lp);
      lp.connect(g);
      g.connect(spatial.input);

      osc1.start(t0);
      osc2.start(t0);
      osc1.stop(t0 + note.decay + 0.08);
      osc2.stop(t0 + note.decay + 0.08);
    }

    spatial.cleanup(5.4);
  }

  function playVacuumCrater(x: number, z: number): void {
    if (ctx === null || noiseBuffer === null || !isReady()) return;
    const now = ctx.currentTime;
    const spatial = createSpatialBus(ctx, x, z, 0.56);

    // Hollow inward suction whoosh
    const suction = ctx.createBufferSource();
    suction.buffer = noiseBuffer;
    const sf = ctx.createBiquadFilter();
    sf.type = 'bandpass';
    sf.frequency.setValueAtTime(160, now);
    sf.frequency.exponentialRampToValueAtTime(1120, now + 0.14);
    sf.frequency.exponentialRampToValueAtTime(220, now + 0.36);
    sf.Q.value = 1.8;

    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, now);
    sg.gain.linearRampToValueAtTime(0.32, now + 0.12);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

    suction.connect(sf);
    sf.connect(sg);
    sg.connect(spatial.input);
    suction.start(now);
    suction.stop(now + 0.45);

    // Deep bass implosion slam
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(98, now + 0.06);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.38);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.0001, now + 0.055);
    subGain.gain.linearRampToValueAtTime(0.54, now + 0.085);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);

    sub.connect(subGain);
    subGain.connect(spatial.input);
    sub.start(now + 0.05);
    sub.stop(now + 0.58);

    spatial.cleanup(0.75);
  }

  function playOilSweep(enabled: boolean): void {
    if (ctx === null || noiseBuffer === null || !isReady()) return;
    const now = ctx.currentTime;
    const spatial = createSpatialBus(ctx, 0, 1.5, 0.52);

    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 7.5;
    if (enabled) {
      filter.frequency.setValueAtTime(310, now);
      filter.frequency.exponentialRampToValueAtTime(2480, now + 0.34);
    } else {
      filter.frequency.setValueAtTime(1950, now);
      filter.frequency.exponentialRampToValueAtTime(340, now + 0.28);
    }

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.26, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

    src.connect(filter);
    filter.connect(g);
    g.connect(spatial.input);
    src.start(now);
    src.stop(now + 0.45);

    // Subtle glassy harmonic glint
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(enabled ? 587.33 : 440, now);
    osc.frequency.exponentialRampToValueAtTime(enabled ? 880 : 293.66, now + 0.3);

    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, now);
    og.gain.linearRampToValueAtTime(0.075, now + 0.04);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

    osc.connect(og);
    og.connect(spatial.input);
    osc.start(now);
    osc.stop(now + 0.4);

    spatial.cleanup(0.6);
  }

  function playVortexLock(x: number, z: number): void {
    if (ctx === null || !isReady()) return;
    const now = ctx.currentTime;
    const spatial = createSpatialBus(ctx, x, z, 0.45);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(392, now);
    osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.12);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

    osc.connect(g);
    g.connect(spatial.input);
    osc.start(now);
    osc.stop(now + 0.24);
    spatial.cleanup(0.35);
  }

  function playVortexLaunch(x: number, z: number): void {
    if (ctx === null || noiseBuffer === null || !isReady()) return;
    const now = ctx.currentTime;
    const spatial = createSpatialBus(ctx, x, z, 0.36);

    const whoosh = ctx.createBufferSource();
    whoosh.buffer = noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(620, now);
    f.frequency.exponentialRampToValueAtTime(290, now + 0.24);
    f.Q.value = 1.9;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

    whoosh.connect(f);
    f.connect(g);
    g.connect(spatial.input);
    whoosh.start(now);
    whoosh.stop(now + 0.3);
    spatial.cleanup(0.4);
  }

  function playPingerSonar(x: number, z: number): void {
    if (ctx === null || !isReady()) return;
    const now = ctx.currentTime;
    const spatial = createSpatialBus(ctx, x, z, 0.58);

    const freqs = [880, 1324];
    for (let i = 0; i < freqs.length; i++) {
      const freq = freqs[i];
      if (freq === undefined) continue;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.985, now + 0.42);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(i === 0 ? 0.1 : 0.042, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);

      osc.connect(g);
      g.connect(spatial.input);
      osc.start(now);
      osc.stop(now + 0.48);
    }

    spatial.cleanup(0.6);
  }

  function playIronClink(x: number, z: number, speedNorm: number): void {
    if (ctx === null || !isReady()) return;
    const now = ctx.currentTime;
    const vary = varyPitch(0.05);
    const spatial = createSpatialBus(ctx, x, z, 0.28);
    const base = 1850 + speedNorm * 620 + ((Math.round(now * 1000) % 7) * 95);

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime((base) * vary, now);
    osc.frequency.exponentialRampToValueAtTime((base * 0.92) * vary, now + 0.055);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.032 + speedNorm * 0.03, now + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);

    osc.connect(g);
    g.connect(spatial.input);
    osc.start(now);
    osc.stop(now + 0.068);
    spatial.cleanup(0.14);
  }

  function playBrazierHit(): void {
    if (ctx === null || noiseBuffer === null || !isReady()) return;
    const now = ctx.currentTime;
    const spatial = createSpatialBus(ctx, 0, WORLD_CONSTANTS.BRAZIER_POS.z, 0.72);

    // Heavy iron CLANG
    const clangPartials = [292, 463, 718, 1084, 1528];
    for (let i = 0; i < clangPartials.length; i++) {
      const hz = clangPartials[i];
      if (hz === undefined) continue;
      const osc = ctx.createOscillator();
      osc.type = i < 2 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(hz, now);
      osc.frequency.exponentialRampToValueAtTime(hz * 0.97, now + 0.55);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(hz * 2.4, now);
      lp.frequency.exponentialRampToValueAtTime(hz * 1.1, now + 0.5);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.12 / (1 + i * 0.32), now + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.7 - i * 0.08);

      osc.connect(lp);
      lp.connect(g);
      g.connect(spatial.input);
      osc.start(now);
      osc.stop(now + 0.74);
    }

    // Boiling steam hiss
    const steam = ctx.createBufferSource();
    steam.buffer = noiseBuffer;
    const sf = ctx.createBiquadFilter();
    sf.type = 'bandpass';
    sf.frequency.setValueAtTime(1900, now);
    sf.frequency.exponentialRampToValueAtTime(3800, now + 0.85);
    sf.Q.value = 0.85;

    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, now);
    sg.gain.linearRampToValueAtTime(0.24, now + 0.045);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.98);

    steam.connect(sf);
    sf.connect(sg);
    sg.connect(spatial.input);
    steam.start(now);
    steam.stop(now + 1.02);

    spatial.cleanup(1.25);
  }

  function playChargeTick(milestone: 0.5 | 1.0): void {
    if (ctx === null || !isReady()) return;
    const now = ctx.currentTime;
    const spatial = createSpatialBus(ctx, 0, 2.0, 0.22);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const f = milestone === 1.0 ? 1174.66 : 880.0;
    osc.frequency.setValueAtTime(f, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(milestone === 1.0 ? 0.075 : 0.052, now + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

    osc.connect(g);
    g.connect(spatial.input);
    osc.start(now);
    osc.stop(now + 0.1);
    spatial.cleanup(0.18);
  }

  function playEnemyStagger(x: number, z: number, strength: number): void {
    if (ctx === null || !isReady()) return;
    const now = ctx.currentTime;
    const vary = varyPitch(0.05);
    const spatial = createSpatialBus(ctx, x, z, 0.35);

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime((162) * vary, now);
    osc.frequency.exponentialRampToValueAtTime((64) * vary, now + 0.14);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(clamp(0.16 * strength, 0.08, 0.26), now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    osc.connect(g);
    g.connect(spatial.input);
    osc.start(now);
    osc.stop(now + 0.2);
    spatial.cleanup(0.28);
  }

  function playBossShutterCrack(): void {
    if (ctx === null || !isReady()) return;
    const now = ctx.currentTime;
    const spatial = createSpatialBus(ctx, 0, -1.5, 0.72);
    const freqs = [185, 311, 514, 920];
    for (let i = 0; i < freqs.length; i++) {
      const f = freqs[i];
      if (f === undefined) continue;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, now + 0.38);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1800;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.11 / (i + 1), now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);

      osc.connect(lp);
      lp.connect(g);
      g.connect(spatial.input);
      osc.start(now);
      osc.stop(now + 0.48);
    }
    spatial.cleanup(0.65);
  }

  return {
    unlock(): void {
      if (disposed) return;
      setPlaybackAudioSession();
      const audioCtx = ensureContext();
      if (audioCtx === null) return;

      if (audioCtx.state === 'suspended' || (audioCtx.state as string) === 'interrupted') {
        audioCtx.resume().catch(() => {
          // Will retry on next user gesture
        });
      }

      if (!unlocked || suspendedForBg) {
        playSilentUnlockSample(audioCtx);
        unlocked = true;
        suspendedForBg = false;
      }

      if (masterGain !== null && !muted) {
        masterGain.gain.setTargetAtTime(masterNominalGain, audioCtx.currentTime, 0.025);
      }
    },

    setMuted(nextMuted: boolean): void {
      muted = nextMuted;
      if (ctx !== null && masterGain !== null) {
        masterGain.gain.setTargetAtTime(muted ? 0.0001 : masterNominalGain, ctx.currentTime, 0.025);
      }
    },

    isMuted(): boolean {
      return muted;
    },

    processEvents(events: SimEvents, state: SimState): void {
      if (disposed) return;

      // Haptics (Android navigator.vibrate — silent no-op on iOS / desktop)
      if (events.brazierHit) {
        scheduleHaptic([50, 30, 50], 'high');
      } else if (events.triadCompleted) {
        scheduleHaptic([40, 20, 60], 'high');
      } else if (events.bellHits.length > 0) {
        scheduleHaptic(25, 'high');
      } else if (events.spikes.length > 0) {
        scheduleHaptic([18, 22, 30], 'high');
      } else if (events.vacuumFired !== null) {
        scheduleHaptic(35, 'high');
      } else if (events.vortexLocked) {
        scheduleHaptic([10, 18, 12], 'low');
      } else if (events.hammersFired.length > 0) {
        scheduleHaptic(14, 'low');
      } else if (events.chargeThresholdTick !== null) {
        scheduleHaptic(8, 'low');
      }

      if (!isReady()) return;

      for (let i = 0; i < events.hammersFired.length; i++) {
        const h = events.hammersFired[i];
        if (h !== undefined) playHammer(h.corner, h.x, h.z);
      }

      for (let i = 0; i < events.plungeFired.length; i++) {
        const p = events.plungeFired[i];
        if (p !== undefined) playPlunge(p.x, p.z, p.strength, p.softAbort);
      }

      for (let i = 0; i < events.spikes.length; i++) {
        const sp = events.spikes[i];
        if (sp !== undefined) playRogueSpike(sp.x, sp.z, sp.strength, sp.deadCenter);
      }

      for (let i = 0; i < events.bellHits.length; i++) {
        const bh = events.bellHits[i];
        if (bh === undefined) continue;
        const bellObj = state.bells.find((b) => b.id === bh.bellId);
        const angVel = bellObj?.angVel ?? 0;
        playBellStrike(bh.degree, bh.freqHz, bh.x, bh.z, bh.intensity, angVel, bh.viaBola);
      }

      if (events.triadCompleted) duckBeds(0.8, 0.5);
      else if (events.spikes.length > 0 || events.brazierHit) duckBeds(0.65, 0.22);
      else if (events.bellHits.length > 0 || events.vacuumFired !== null) duckBeds(0.5, 0.18);

      if (events.triadCompleted) {
        playTriadBloom();
      }

      if (events.vacuumFired !== null) {
        playVacuumCrater(events.vacuumFired.x, events.vacuumFired.z);
      }

      if (events.overdriveChanged !== null) {
        playOilSweep(events.overdriveChanged);
      }

      if (events.vortexLocked) {
        const vx = state.vortex.active ? state.vortex.x : state.stylusX;
        const vz = state.vortex.active ? state.vortex.z : state.stylusZ;
        playVortexLock(vx, vz);
      }

      if (events.vortexLaunched) {
        playVortexLaunch(state.vortex.x, state.vortex.z);
      }

      for (let i = 0; i < events.pingerPulse.length; i++) {
        const pp = events.pingerPulse[i];
        if (pp !== undefined) playPingerSonar(pp.x, pp.z);
      }

      for (let i = 0; i < events.enemyStaggered.length; i++) {
        const st = events.enemyStaggered[i];
        if (st !== undefined) playEnemyStagger(st.x, st.z, st.strength);
      }

      for (let i = 0; i < events.enemyKilled.length; i++) {
        const ek = events.enemyKilled[i];
        if (ek !== undefined) {
          if (ek.type === 'chain_mine') {
            playIronClink(ek.x, ek.z, 1.0);
          }
          playEnemyStagger(ek.x, ek.z, 1.25);
        }
      }

      if (events.bossShutterCracked !== null) {
        playBossShutterCrack();
      }

      if (events.brazierHit) {
        playBrazierHit();
      }

      if (events.chargeThresholdTick !== null) {
        playChargeTick(events.chargeThresholdTick);
      }
    },

    updateContinuous(state: SimState, dt: number): void {
      if (disposed || ctx === null || continuous === null || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const activePlay = state.phase === 'playing' || state.phase === 'onboarding';

      // 1. Rising tension-singing resonance hum (f ∝ √T)
      const targetTension = activePlay ? clamp(state.events.peakTension, 0, 1) : 0;
      const riseRate = targetTension > smoothedTension ? 7.5 : 3.2;
      smoothedTension += (targetTension - smoothedTension) * Math.min(1, dt * riseRate);

      const sqrtT = Math.sqrt(0.65 + smoothedTension * 2.35);
      const tensionFreq = 128.0 * sqrtT;
      continuous.tensionOsc1.frequency.setTargetAtTime(tensionFreq, now, 0.04);
      continuous.tensionOsc2.frequency.setTargetAtTime(tensionFreq * 1.503, now, 0.04);
      continuous.tensionFilter.frequency.setTargetAtTime(280 + smoothedTension * 1120, now, 0.045);
      const tGain = muted ? 0 : Math.pow(smoothedTension, 1.35) * 0.095;
      continuous.tensionGain.gain.setTargetAtTime(tGain, now, 0.05);

      // 2. Stylus water drag hiss
      const stylusSpeed = Math.hypot(state.stylusVx, state.stylusVz);
      const submerged = activePlay && state.stylusLift < 0.35;
      const speedNorm = submerged ? clamp(stylusSpeed / 9.5, 0, 1) : 0;
      continuous.stylusFilter.frequency.setTargetAtTime(520 + speedNorm * 1350, now, 0.05);
      continuous.stylusGain.gain.setTargetAtTime(muted ? 0 : speedNorm * 0.048, now, 0.05);

      // 3. Swirling Rankine vortex low hum
      const vortexOn = activePlay && state.vortex.active;
      const circNorm = vortexOn ? clamp(Math.abs(state.vortex.circulation) / 6.0, 0.15, 1) : 0;
      continuous.vortexOsc.frequency.setTargetAtTime(68 + circNorm * 48, now, 0.06);
      continuous.vortexFilter.frequency.setTargetAtTime(190 + circNorm * 240, now, 0.06);
      continuous.vortexGain.gain.setTargetAtTime(muted || !vortexOn ? 0 : circNorm * 0.085, now, 0.06);

      // 4. Oil-film overdrive resonant shimmer
      const odOn = activePlay && state.overdriveActive;
      continuous.overdriveOsc.frequency.setTargetAtTime(odOn ? 293.66 : 220, now, 0.08);
      continuous.overdriveGain.gain.setTargetAtTime(muted || !odOn ? 0 : 0.022, now, 0.08);

      // 5. Chain-Mine spinning iron link clinks
      if (activePlay && !muted) {
        let fastestSpin = 0;
        let clinkX = 0;
        let clinkZ = 0;
        for (let i = 0; i < state.enemies.length; i++) {
          const e = state.enemies[i];
          if (e !== undefined && e.alive && e.type === 'chain_mine') {
            const spin = Math.abs(e.bolaSpin) + (e.capturedByVortex ? 2.5 : 0);
            if (spin > fastestSpin) {
              fastestSpin = spin;
              clinkX = e.x;
              clinkZ = e.z;
            }
          }
        }
        if (fastestSpin > 0.65) {
          chainClinkAccum += dt * clamp(fastestSpin * 1.4, 2.0, 12.0);
          if (chainClinkAccum >= 1.0) {
            chainClinkAccum -= 1.0;
            playIronClink(clinkX, clinkZ, clamp(fastestSpin / 8.0, 0, 1));
          }
        } else {
          chainClinkAccum = 0;
        }
      }
    },

    suspend(): void {
      if (disposed || ctx === null) return;
      suspendedForBg = true;
      if (masterGain !== null) {
        masterGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.014);
      }
      setTimeout(() => {
        if (!disposed && suspendedForBg && ctx !== null && ctx.state === 'running') {
          ctx.suspend().catch(() => {
            // Safe ignore
          });
        }
      }, 45);
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;

      if (continuous !== null) {
        const nodes: Array<{ stop?: () => void; disconnect: () => void }> = [
          continuous.tensionOsc1,
          continuous.tensionOsc2,
          continuous.tensionFilter,
          continuous.tensionGain,
          continuous.stylusSource,
          continuous.stylusFilter,
          continuous.stylusGain,
          continuous.vortexOsc,
          continuous.vortexFilter,
          continuous.vortexGain,
          continuous.overdriveOsc,
          continuous.overdriveGain,
        ];
        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          if (n === undefined) continue;
          try {
            n.stop?.();
          } catch {
            // Ignore already stopped
          }
          try {
            n.disconnect();
          } catch {
            // Ignore already disconnected
          }
        }
        continuous = null;
      }

      if (ctx !== null) {
        ctx.removeEventListener('statechange', handleStateChange);
        const busNodes = [dryBus, wetSend, wetHP, convolver, wetLP, wetGain, masterGain, compressor];
        for (let i = 0; i < busNodes.length; i++) {
          const n = busNodes[i];
          if (n === null || n === undefined) continue;
          try {
            n.disconnect();
          } catch {
            // Ignore disconnect errors
          }
        }
        ctx.close().catch(() => {
          // Ignore close errors
        });
        ctx = null;
      }

      masterGain = null;
      compressor = null;
      dryBus = null;
      wetSend = null;
      wetGain = null;
      convolver = null;
      wetHP = null;
      wetLP = null;
      noiseBuffer = null;
    },
  };
}
