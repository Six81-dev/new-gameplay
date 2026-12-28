/**
 * src/rendering/qualityGovernor.ts
 * Adaptive quality driven by real frame-to-frame intervals.
 *
 * Timing the render call on the CPU only measures command submission, so a GPU-bound phone
 * would never downshift. The interval between frames sees both CPU and GPU cost.
 */

const WINDOW = 60;
const SLOW_MS = 19.5; // cannot hold 60 fps
const OK_MS = 17.6;
const IGNORE_MS = 250; // tab switches, breakpoints
const COOLDOWN_WINDOWS = 1;

export class QualityGovernor {
  private sum = 0;
  private count = 0;
  private cooldown = COOLDOWN_WINDOWS;
  private okWindows = 0;
  /** Windows of stable 60 fps required before trying a higher step; grows after a failed try. */
  private raiseAfter = 10;
  private trialWindows = 0;
  private slideStart: { step: number; avg: number } | null = null;
  private locked = false;

  constructor(
    public readonly maxStep: number,
    public step = 0,
  ) {}

  /** Feed one frame interval; returns the new step when quality should change, else null. */
  sample(intervalMs: number): number | null {
    if (this.locked || !(intervalMs > 0) || intervalMs > IGNORE_MS) return null;
    this.sum += intervalMs;
    if (++this.count < WINDOW) return null;
    const avg = this.sum / this.count;
    this.sum = 0;
    this.count = 0;

    if (this.cooldown > 0) {
      this.cooldown--;
      return null;
    }

    if (avg > SLOW_MS) {
      this.okWindows = 0;
      if (this.trialWindows > 0) {
        // The last raise did not hold: go back and wait much longer before retrying
        this.trialWindows = 0;
        this.raiseAfter *= 4;
      }
      if (this.step < this.maxStep) {
        this.slideStart ??= { step: this.step, avg };
        return this.change(this.step + 1);
      }
      if (this.slideStart && avg > this.slideStart.avg * 0.95) {
        // Even the lowest step made no difference: the display itself is capped
        // (e.g. 30 fps low-power mode), so give the quality back.
        this.locked = true;
        return this.change(this.slideStart.step);
      }
      return null;
    }

    this.slideStart = null;
    if (this.trialWindows > 0) this.trialWindows--;
    if (avg < OK_MS && this.step > 0 && ++this.okWindows >= this.raiseAfter) {
      this.okWindows = 0;
      this.trialWindows = 4;
      return this.change(this.step - 1);
    }
    return null;
  }

  private change(next: number): number {
    this.step = next;
    this.cooldown = COOLDOWN_WINDOWS;
    return next;
  }
}
