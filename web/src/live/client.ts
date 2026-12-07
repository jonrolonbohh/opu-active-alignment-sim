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

/** The few things this file needs from a web worker; tests pass in a stand-in. */
export interface WorkerLike {
  postMessage(message: WorkerRequest): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<WorkerReply>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
}

export interface LiveRunnerOptions {
  createWorker?: () => WorkerLike;
  /** Give up loading Python after this long (a stalled download would otherwise wait for ever). */
  loadTimeoutMs?: number;
}

const realWorker = (): WorkerLike =>
  new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }) as unknown as WorkerLike;

export class LiveRunner {
  private worker: WorkerLike | null = null;
  private nextId = 1;
  private waiting = new Map<number, { resolve: (result: LiveResult) => void; reject: (error: Error) => void }>();
  private createWorker: () => WorkerLike;
  private loadTimeoutMs: number;
  python = "";
  /** True once the worker has crashed or been closed: no further runs are possible. */
  dead = false;

  constructor(options: LiveRunnerOptions = {}) {
    this.createWorker = options.createWorker ?? realWorker;
    this.loadTimeoutMs = options.loadTimeoutMs ?? 120_000;
  }

  /** Load Python and the package. Resolves when ready; `onProgress` reports each stage. */
  start(wheelUrl: string, onProgress: (message: string) => void): Promise<void> {
    return new Promise((resolve, reject) => {
      const worker = this.createWorker();
      this.worker = worker;
      const timer = setTimeout(() => {
        this.stop("the download timed out");
        reject(new Error("loading Python timed out"));
      }, this.loadTimeoutMs);
      const fail = (message: string) => {
        clearTimeout(timer);
        this.stop(message);
        reject(new Error(message)); // no effect if start-up already finished
      };
      worker.onerror = (event) => fail(event.message || "the Python worker crashed");
      worker.onmessage = (event: MessageEvent<WorkerReply>) => {
        const reply = event.data;
        if (reply.type === "progress") onProgress(reply.message);
        else if (reply.type === "ready") {
          clearTimeout(timer);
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
        } else if (reply.id === null) fail(reply.message);
        else {
          this.waiting.get(reply.id)?.reject(new Error(reply.message));
          this.waiting.delete(reply.id);
        }
      };
      this.post({ type: "init", wheelUrl });
    });
  }

  run(args: LiveArgs): Promise<LiveResult> {
    if (this.dead || !this.worker) return Promise.reject(new Error("the Python worker has stopped"));
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.waiting.set(id, { resolve, reject });
      this.post({ type: "run", id, args: { ...args } });
    });
  }

  dispose(): void {
    this.stop("the Python worker has stopped");
  }

  /** Shut the worker down and settle every run still waiting, so nothing hangs. */
  private stop(reason: string): void {
    this.dead = true;
    this.worker?.terminate();
    this.worker = null;
    for (const entry of this.waiting.values()) entry.reject(new Error(reason));
    this.waiting.clear();
  }

  private post(request: WorkerRequest): void {
    this.worker?.postMessage(request);
  }
}
