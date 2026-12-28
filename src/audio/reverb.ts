/**
 * Procedural Pantheon stone-dome stereo impulse-response buffer generator.
 * Models a ~12 m circular travertine chamber (~12-16 m vaulted dome height)
 * with discrete early reflections and frequency-dependent diffuse tail (~2.4 s RT60).
 * 100% deterministic, zero external audio assets.
 */

export interface PantheonImpulseOptions {
  /** Total impulse duration in seconds (default: 2.4 s). */
  durationSeconds?: number;
  /** Deterministic PRNG seed for reproducible stone chamber reflections. */
  seed?: number;
  /** Approximate circular basin diameter in meters (default: 12.0 m). */
  diameterMeters?: number;
}

interface EarlyTap {
  timeS: number;
  gainL: number;
  gainR: number;
  polarity: number;
}

const SPEED_OF_SOUND_MPS = 343.0;

/** Mulberry32 deterministic PRNG returning values in [0, 1). */
function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Generate early reflection taps derived from a 12 m cylindrical stone chamber. */
function buildEarlyReflections(diameterMeters: number, rng: () => number): EarlyTap[] {
  const crossDelay = diameterMeters / SPEED_OF_SOUND_MPS; // ~0.035 s across 12 m basin
  const baseDistances = [
    0.42, 0.56, 0.72, 0.89, 1.0, 1.14, 1.32, 1.48,
    1.69, 1.88, 2.09, 2.34, 2.61, 2.92, 3.24, 3.58,
  ];
  const taps: EarlyTap[] = [];

  for (let i = 0; i < baseDistances.length; i++) {
    const distScale = baseDistances[i];
    if (distScale === undefined) continue;
    const jitter = (rng() - 0.5) * 0.004;
    const timeS = Math.max(0.011, distScale * crossDelay + jitter);
    const attenuation = Math.pow(0.84, i) * (0.72 + rng() * 0.28);
    // Alternate left/right azimuths to mimic curved Pantheon gallery walls
    const angle = (i * 2.39996 + rng() * 0.35) % (Math.PI * 2);
    const pan = Math.sin(angle) * 0.78;
    const gainL = attenuation * Math.cos((pan + 1) * Math.PI * 0.25);
    const gainR = attenuation * Math.sin((pan + 1) * Math.PI * 0.25);
    const polarity = i % 2 === 0 ? 1 : -1;
    taps.push({ timeS, gainL, gainR, polarity });
  }

  // Primary vertical dome vault reflection (~14 m oculus arch return)
  taps.push({
    timeS: crossDelay * 2.28,
    gainL: 0.38,
    gainR: 0.37,
    polarity: -1,
  });
  // Secondary dome gallery bounce
  taps.push({
    timeS: crossDelay * 3.85,
    gainL: 0.22,
    gainR: 0.23,
    polarity: 1,
  });

  return taps;
}

/**
 * Generates a stereo AudioBuffer impulse response for Web Audio `ConvolverNode`.
 * High frequencies decay more rapidly than low/mid stone resonances to evoke
 * porous travertine walls and an open-sky Pantheon oculus.
 */
export function generatePantheonImpulseResponse(
  ctx: BaseAudioContext,
  options: PantheonImpulseOptions = {},
): AudioBuffer {
  const durationSeconds = options.durationSeconds ?? 2.4;
  const diameterMeters = options.diameterMeters ?? 12.0;
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSeconds));
  const buffer = ctx.createBuffer(2, length, sampleRate);
  const rng = createMulberry32(options.seed ?? 0x414e5449);

  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  // 1. Place discrete travertine early reflections with slight air-damping spread
  const earlyTaps = buildEarlyReflections(diameterMeters, rng);
  for (let i = 0; i < earlyTaps.length; i++) {
    const tap = earlyTaps[i];
    if (tap === undefined) continue;
    const idx = Math.floor(tap.timeS * sampleRate);
    if (idx < 0 || idx >= length) continue;

    // 3-sample smoothed impulse avoids harsh digital comb spikes
    const lSample = tap.gainL * tap.polarity * 0.58;
    const rSample = tap.gainR * tap.polarity * 0.58;
    left[idx] = (left[idx] ?? 0) + lSample;
    right[idx] = (right[idx] ?? 0) + rSample;
    if (idx + 1 < length) {
      left[idx + 1] = (left[idx + 1] ?? 0) + lSample * 0.52;
      right[idx + 1] = (right[idx + 1] ?? 0) + rSample * 0.52;
    }
    if (idx + 2 < length) {
      left[idx + 2] = (left[idx + 2] ?? 0) + lSample * 0.21;
      right[idx + 2] = (right[idx + 2] ?? 0) + rSample * 0.21;
    }
  }

  // 2. Build three-band decaying diffuse stone-dome tail
  // RT60 decay rates: ln(1000) / RT60 ≈ 6.9078 / RT60
  const ln1000 = 6.907755;
  const decayLow = ln1000 / Math.max(0.6, durationSeconds * 1.0);
  const decayMid = ln1000 / Math.max(0.4, durationSeconds * 0.65);
  const decayAir = ln1000 / Math.max(0.25, durationSeconds * 0.31);

  const coeffLow = 1 - Math.exp((-2 * Math.PI * 620) / sampleRate);
  const coeffMid = 1 - Math.exp((-2 * Math.PI * 2400) / sampleRate);
  const coeffAir = 1 - Math.exp((-2 * Math.PI * 5200) / sampleRate);

  let lpLowL = 0;
  let lpMidL = 0;
  let lpAirL = 0;
  let lpLowR = 0;
  let lpMidR = 0;
  let lpAirR = 0;

  // Diffuse onset begins softly behind the earliest reflections (~12 ms)
  const onsetSamples = Math.floor(0.012 * sampleRate);
  const fadeOutSamples = Math.floor(0.09 * sampleRate);

  // Subtle circular chamber modal colors (fundamental resonances of 12 m dome)
  const omega1 = (2 * Math.PI * 57.2) / sampleRate;
  const omega2 = (2 * Math.PI * 86.4) / sampleRate;

  let energySq = 0;
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const rawL = rng() * 2 - 1;
    const rawR = rng() * 2 - 1;

    lpLowL += coeffLow * (rawL - lpLowL);
    lpMidL += coeffMid * (rawL - lpMidL);
    lpAirL += coeffAir * (rawL - lpAirL);

    lpLowR += coeffLow * (rawR - lpLowR);
    lpMidR += coeffMid * (rawR - lpMidR);
    lpAirR += coeffAir * (rawR - lpAirR);

    // Gentle mid-low stone coloration
    const modal = 1 + 0.08 * Math.sin(omega1 * i) + 0.05 * Math.cos(omega2 * i);

    const envLow = Math.exp(-decayLow * t);
    const envMid = Math.exp(-decayMid * t);
    const envAir = Math.exp(-decayAir * t);

    let onsetEnv = 1;
    if (i < onsetSamples) {
      const p = i / Math.max(1, onsetSamples);
      onsetEnv = p * p;
    }

    let tailFade = 1;
    if (i > length - fadeOutSamples) {
      const remain = (length - i) / Math.max(1, fadeOutSamples);
      tailFade = Math.max(0, remain * remain);
    }

    const diffuseL = (lpLowL * envLow * 0.44 * modal + (lpMidL - lpLowL) * envMid * 0.38 + (lpAirL - lpMidL) * envAir * 0.24) * onsetEnv * tailFade;
    const diffuseR = (lpLowR * envLow * 0.44 * modal + (lpMidR - lpLowR) * envMid * 0.38 + (lpAirR - lpMidR) * envAir * 0.24) * onsetEnv * tailFade;

    // Slight cross-feed keeps the circular dome stereo image cohesive rather than hard-split
    const sL = (left[i] ?? 0) + diffuseL * 0.86 + diffuseR * 0.14;
    const sR = (right[i] ?? 0) + diffuseR * 0.86 + diffuseL * 0.14;

    left[i] = sL;
    right[i] = sR;
    energySq += sL * sL + sR * sR;
  }

  // 3. RMS-normalize for predictable wet gain across sample rates
  const rms = Math.sqrt(energySq / Math.max(1, length * 2));
  const norm = rms > 1e-6 ? 0.068 / rms : 1.0;
  for (let i = 0; i < length; i++) {
    left[i] = (left[i] ?? 0) * norm;
    right[i] = (right[i] ?? 0) * norm;
  }

  return buffer;
}
