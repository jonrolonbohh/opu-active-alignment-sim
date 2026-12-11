// Plays a trace forward in time and tells listeners which step is current.

import { advanceSteps, stepDurations } from "./pacing.ts";
import type { StepEvent, Trace } from "./trace.ts";

export type StepListener = (index: number, event: StepEvent) => void;

export class TracePlayer {
  trace: Trace | null = null;
  index = 0;
  playing = false;
  /** 1 shows each step for the time pacing.ts gives it; 4 goes four times as fast. */
  speed = 1;
  /** Seconds each step is shown at speed 1. */
  private durations: number[] = [];
  private listeners: StepListener[] = [];
  private stateListeners: (() => void)[] = [];
  private lastTick = 0;
  /** Screen time the current step has already had [s]. */
  private carry = 0;
  private frame = 0;

  /** `travel[k]`: how far step k moves things in the station view, so visible moves get time to be seen. */
  load(trace: Trace, index = 0, travel: ArrayLike<number> = []): void {
    this.trace = trace;
    this.durations = stepDurations(trace.events, travel);
    this.playing = false;
    this.seek(index);
  }

  get length(): number {
    return this.trace ? this.trace.events.length : 0;
  }

  get current(): StepEvent | null {
    return this.trace ? this.trace.events[this.index] : null;
  }

  onStep(listener: StepListener): void {
    this.listeners.push(listener);
  }

  onState(listener: () => void): void {
    this.stateListeners.push(listener);
  }

  seek(index: number): void {
    if (!this.trace) return;
    this.index = Math.max(0, Math.min(this.length - 1, Math.round(index)));
    const event = this.trace.events[this.index];
    for (const listener of this.listeners) listener(this.index, event);
  }

  play(): void {
    if (!this.trace || this.playing) return;
    if (this.index >= this.length - 1) this.seek(0);
    this.playing = true;
    this.lastTick = performance.now();
    this.carry = 0;
    this.frame = requestAnimationFrame(this.tick);
    this.notifyState();
  }

  pause(): void {
    if (!this.playing) return;
    this.playing = false;
    cancelAnimationFrame(this.frame);
    this.notifyState();
  }

  toggle(): void {
    if (this.playing) this.pause();
    else this.play();
  }

  private tick = (now: number): void => {
    if (!this.playing || !this.trace) return;
    const elapsed = ((now - this.lastTick) / 1000) * this.speed;
    this.lastTick = now;
    const next = advanceSteps(this.durations, this.index, this.carry + elapsed);
    this.carry = next.carry;
    if (next.index !== this.index) {
      this.seek(next.index);
      if (this.index >= this.length - 1) {
        this.pause();
        return;
      }
    }
    this.frame = requestAnimationFrame(this.tick);
  };

  private notifyState(): void {
    for (const listener of this.stateListeners) listener();
  }
}
