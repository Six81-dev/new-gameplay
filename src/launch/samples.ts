/**
 * src/launch/samples.ts
 * Recorded sounds for Great Bell. They load after the first tap; until a sound is ready,
 * play() returns false and the caller falls back to its synthesised version.
 */

/** Files per sound. More than one means they take turns, so repeats never sound identical. */
export const SAMPLE_FILES = {
  bell: ['bell'],
  great: ['great'],
  burst: ['burst0', 'burst1', 'burst2'],
  plop: ['plop0', 'plop1', 'plop2'],
  wave: ['wave'],
  zap: ['zap0', 'zap1', 'zap2'],
  thunder: ['thunder0', 'thunder1'],
  hiss: ['hiss0', 'hiss1', 'hiss2'],
  fire: ['fire0', 'fire1'],
  pour: ['pour'],
  sizzle: ['sizzle'],
  pop: ['pop0', 'pop1', 'pop2'],
  shimmer: ['shimmer'],
  whoosh: ['whoosh0', 'whoosh1', 'whoosh2'],
  swell: ['swell'],
  hum: ['hum'],
  court: ['court'],
} as const satisfies Record<string, readonly string[]>;

export type SampleName = keyof typeof SAMPLE_FILES;

/** Loop windows in seconds. Each file carries spare audio past the end, so the seam avoids codec padding. */
export const LOOPS = {
  swell: { start: 0.2, length: 4.45 },
  hum: { start: 0.2, length: 2.1500227 },
  court: { start: 0.2, length: 12.7 },
} as const;

/** The pitch the bell recording was measured at, in Hz. */
export const BELL_PITCH = 521.7;

/** Beyond this many at once, the oldest fades to make room. Keeps phones smooth in a long chain. */
const MAX_VOICES = 26;

interface PlayOptions {
  level?: number;
  /** Playback speed: 2 is an octave up. */
  rate?: number;
  delay?: number;
  /** How much goes to the reverb. */
  wet?: number;
  /** Stop early, seconds after it starts. */
  length?: number;
}

export class Samples {
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly turn = new Map<SampleName, number>();
  private readonly voices: { src: AudioBufferSourceNode; gain: GainNode }[] = [];
  failed = 0;

  constructor(
    private readonly ctx: AudioContext,
    private readonly out: AudioNode,
    private readonly room: AudioNode,
  ) {}

  get loaded(): number {
    return this.buffers.size;
  }

  async load(): Promise<void> {
    await Promise.all(
      Object.values(SAMPLE_FILES)
        .flat()
        .map(async (file) => {
          try {
            const res = await fetch(`./sfx/${file}.mp3`);
            if (!res.ok) throw new Error(String(res.status));
            const data = await res.arrayBuffer();
            // The callback form: older iPhones have no promise version
            const buf = await new Promise<AudioBuffer>((ok, no) => {
              void this.ctx.decodeAudioData(data, ok, no)?.catch(no);
            });
            this.buffers.set(file, buf);
          } catch {
            this.failed++;
          }
        }),
    );
  }

  /** Returns false when the recording is not ready, so the caller can synthesise instead. */
  play(name: SampleName, { level = 1, rate = 1, delay = 0, wet = 0.15, length }: PlayOptions = {}): boolean {
    const files = SAMPLE_FILES[name];
    const n = this.turn.get(name) ?? Math.floor(Math.random() * files.length);
    const buffer = this.buffers.get(files[n % files.length]!);
    if (!buffer) return false;
    this.turn.set(name, n + 1);
    const { ctx } = this;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = level;
    src.connect(gain).connect(this.out);
    if (wet > 0) {
      const send = ctx.createGain();
      send.gain.value = wet;
      gain.connect(send).connect(this.room);
    }
    if (length !== undefined) {
      gain.gain.setValueAtTime(level, t + length * 0.5);
      gain.gain.linearRampToValueAtTime(0, t + length);
    }
    const voice = { src, gain };
    this.voices.push(voice);
    src.onended = () => {
      const i = this.voices.indexOf(voice);
      if (i >= 0) this.voices.splice(i, 1);
      gain.disconnect();
    };
    src.start(t);
    if (length !== undefined) src.stop(t + length + 0.02);
    if (this.voices.length > MAX_VOICES) {
      const old = this.voices.shift()!;
      old.gain.gain.cancelScheduledValues(ctx.currentTime);
      old.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
      old.src.stop(ctx.currentTime + 0.2);
    }
    return true;
  }

  /** Starts a loop, silent, into `dest`. Null if its recording is not there. */
  loop(name: keyof typeof LOOPS, dest: AudioNode, rate = 1): { src: AudioBufferSourceNode; gain: GainNode } | null {
    const buffer = this.buffers.get(SAMPLE_FILES[name][0]);
    if (!buffer) return null;
    const { start, length } = LOOPS[name];
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = start;
    src.loopEnd = start + length;
    src.playbackRate.value = rate;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    src.connect(gain).connect(dest);
    src.start(0, start);
    return { src, gain };
  }
}
