// "Run live": the page side of the Python-in-the-browser worker.

import { assertTrace } from "../trace.ts";
import type { Trace } from "../trace.ts";
import type { WorkerReply, WorkerRequest } from "./worker.ts";

export interface LiveArgs {
  scenario: string;
  optimizer: string;
  noise: string;
  seed: number;
  placement_error: number[];
  compensated: boolean;
}

export interface LiveResult {
  trace: Trace;
  seconds: number;
}

/** Largest difference between two traces' numbers (Infinity if their shapes differ). */
export function traceDifference(a: Trace, b: Trace): number {
  if (a.events.length !== b.events.length) return Infinity;
  let worst = 0;
  const compare = (x: number[], y: number[]) => {
    if (x.length !== y.length) worst = Infinity;
    x.forEach((value, k) => (worst = Math.max(worst, Math.abs(value - y[k]))));
  };
  a.events.forEach((event, k) => {
    const other = b.events[k];
    if (event.phase !== other.phase || event.kind !== other.kind) worst = Infinity;
    compare([event.i, event.t_s, event.merit, ...event.q, ...event.channels], [other.i, other.t_s, other.merit, ...other.q, ...other.channels]);
  });
  compare(a.summary.W_eff.flat(), b.summary.W_eff.flat());
  compare([a.summary.m_postbond, a.summary.n_meas], [b.summary.m_postbond, b.summary.n_meas]);
  return worst;
}

export class LiveRunner {
  private worker: Worker | null = null;
  private nextId = 1;
  private waiting = new Map<number, { resolve: (result: LiveResult) => void; reject: (error: Error) => void }>();
  python = "";

  /** Load Python and the package. Resolves when ready; `onProgress` reports each stage. */
  start(wheelUrl: string, onProgress: (message: string) => void): Promise<void> {
    return new Promise((resolve, reject) => {
      const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
      this.worker = worker;
      worker.onerror = (event) => reject(new Error(event.message || "the worker could not start"));
      worker.onmessage = (event: MessageEvent<WorkerReply>) => {
        const reply = event.data;
        if (reply.type === "progress") onProgress(reply.message);
        else if (reply.type === "ready") {
          this.python = reply.python;
          resolve();
        } else if (reply.type === "result") {
          const entry = this.waiting.get(reply.id);
          this.waiting.delete(reply.id);
          try {
            const trace: unknown = JSON.parse(reply.json);
            assertTrace(trace);
            entry?.resolve({ trace, seconds: reply.seconds });
          } catch (error) {
            entry?.reject(error instanceof Error ? error : new Error(String(error)));
          }
        } else if (reply.id === null) reject(new Error(reply.message));
        else {
          this.waiting.get(reply.id)?.reject(new Error(reply.message));
          this.waiting.delete(reply.id);
        }
      };
      this.post({ type: "init", wheelUrl });
    });
  }

  run(args: LiveArgs): Promise<LiveResult> {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.waiting.set(id, { resolve, reject });
      this.post({ type: "run", id, args: { ...args } });
    });
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
  }

  private post(request: WorkerRequest): void {
    this.worker?.postMessage(request);
  }
}
