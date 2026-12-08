// Timing for the story's replays, kept free of drawing so it can be tested on its own.

/**
 * Seconds since an animation started, never negative.
 *
 * A browser may stamp an animation frame with the moment the frame began, which can be
 * a few milliseconds *before* the `performance.now()` read when the animation was set up.
 * Without the clamp, that first frame reports negative time.
 */
export function elapsedSeconds(now: number, start: number): number {
  return Math.max(0, now - start) / 1000;
}

/**
 * True when a slider from 0 to `max` in steps of `step` sits at its last stop. The last stop can
 * fall short of `max` (a 36.34 s run with 0.1 s steps ends at 36.3), so `value >= max` would never
 * be true; the small margin absorbs rounding in the stepped value.
 */
export function atLastStop(value: number, max: number, step: number): boolean {
  return value > max - step + 1e-9;
}

/** Decides which step of a recorded run to show at a given moment. */
export class Playback {
  readonly count: number;
  readonly rate: number; // steps per second
  playing = true;
  private startedAt = 0;
  private clock = 0;
  private shown = 0;

  constructor(count: number, rate: number) {
    this.count = Math.max(1, count);
    this.rate = rate;
  }

  /** True once the last step is on screen. */
  get finished(): boolean {
    return this.shown >= this.count - 1;
  }

  /** Advance to time `seconds` and return the step to show (always a valid index). */
  tick(seconds: number): number {
    this.clock = seconds;
    if (!this.playing) return this.shown;
    const step = Math.floor((seconds - this.startedAt) * this.rate);
    this.shown = Math.min(this.count - 1, Math.max(0, step));
    if (this.finished) this.playing = false;
    return this.shown;
  }

  /** Pause, resume, or (once the run has finished) play it again from the start. */
  toggle(): void {
    if (this.playing) {
      this.playing = false;
    } else if (this.finished) {
      this.restart();
    } else {
      // resume in the middle of the current step, so rounding cannot step backwards
      this.startedAt = this.clock - (this.shown + 0.5) / this.rate;
      this.playing = true;
    }
  }

  restart(): void {
    this.startedAt = this.clock;
    this.shown = 0;
    this.playing = true;
  }
}
