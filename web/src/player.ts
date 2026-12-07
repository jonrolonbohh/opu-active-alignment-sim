// Plays a trace forward in time and tells listeners which step is current.

import type { StepEvent, Trace } from "./trace.ts";

export type StepListener = (index: number, event: StepEvent) => void;

export class TracePlayer {
  trace: Trace | null = null;
  index = 0;
  playing = false;
  /** Steps per second at speed 1. */
  rate = 30;
  speed = 1;
  private listeners: StepListener[] = [];
  private stateListeners: (() => void)[] = [];
  private lastTick = 0;
  private carry = 0;
  private frame = 0;

  load(trace: Trace, index = 0): void {
    this.trace = trace;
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
    if (!this.playing) return;
    this.carry += ((now - this.lastTick) / 1000) * this.rate * this.speed;
    this.lastTick = now;
    const advance = Math.floor(this.carry);
    if (advance > 0) {
      this.carry -= advance;
      this.seek(this.index + advance);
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
