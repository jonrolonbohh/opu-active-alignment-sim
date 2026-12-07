// The trace format shared with the Python package (see src/opu_align/io/trace.py).
// One trace = one unit aligned, bonded and verified: {header, events, summary}.

export const PHASES = ["coarse", "fine", "polish", "tack", "cure", "release", "verify"] as const;
export const KINDS = ["probe", "accept", "reject", "cure_tick", "snapshot", "done"] as const;
export type Phase = (typeof PHASES)[number];
export type Kind = (typeof KINDS)[number];

export interface StepEvent {
  i: number; // measurement count
  t_s: number; // cumulative station time
  phase: Phase;
  kind: Kind;
  q: number[]; // commanded pose: x, y, z [um], rx, ry, rz [mrad]
  merit: number;
  channels: number[];
  best_i: number;
  note: string;
  aux?: Record<string, unknown>;
  truth?: { q_true: number[] };
}

export interface Verdict {
  pass: boolean;
  throughput: number;
  worst_channel: number;
  crosstalk: number;
  max_error_lsb: number;
  code_mismatches: number;
  n_test_outputs: number;
  checks: Record<string, boolean>;
}

export interface TraceHeader {
  schema_version: number;
  id?: string;
  start?: string;
  scenario: { name: string; title: string };
  axes: { name: string; unit: string; scale: number }[];
  optimizer: { name: string };
  merit: { name: string };
  noise: string;
  seed: number;
  n_channels: number;
  compensated: boolean;
  truth: { placement_error: number[] };
  landscape_ref: string;
}

export interface TraceSummary {
  q_final: number[];
  prebond_offset: number[];
  dq_cure: number[];
  q_true_final: number[];
  m_prebond: number;
  m_postbond: number;
  n_meas: number;
  t_total_s: number;
  t_phase_s: Record<string, number>;
  W_ref: number[][];
  W_eff: number[][];
  lsb: number;
  verdict: Verdict;
}

export interface Trace {
  header: TraceHeader;
  events: StepEvent[];
  summary: TraceSummary;
}

export interface Landscape {
  view: "coarse" | "fine";
  axes: [string, string];
  merit: string;
  x: number[];
  y: number[];
  z: number[][]; // z[row = y index][column = x index]
}

/** Throws with a precise message if `value` is not a well-formed trace. */
export function assertTrace(value: unknown): asserts value is Trace {
  const fail = (message: string): never => {
    throw new Error(`invalid trace: ${message}`);
  };
  const trace = value as Trace;
  if (!trace || typeof trace !== "object") fail("not an object");
  if (trace.header?.schema_version !== 1) fail("schema_version must be 1");
  if (trace.header.axes?.length !== 6) fail("header.axes must list 6 axes");
  if (!Array.isArray(trace.events) || trace.events.length === 0) fail("events missing");
  const n = trace.header.n_channels;
  let previous = 0;
  trace.events.forEach((event, index) => {
    const where = `events[${index}]`;
    if (!PHASES.includes(event.phase)) fail(`${where}.phase "${event.phase}"`);
    if (!KINDS.includes(event.kind)) fail(`${where}.kind "${event.kind}"`);
    if (event.q?.length !== 6) fail(`${where}.q must have 6 values`);
    if (event.channels?.length !== n) fail(`${where}.channels must have ${n} values`);
    if (typeof event.merit !== "number" || Number.isNaN(event.merit)) fail(`${where}.merit`);
    if (event.i < previous) fail(`${where}.i goes backwards`);
    if (event.truth && event.truth.q_true.length !== 6) fail(`${where}.truth.q_true`);
    previous = event.i;
  });
  const summary = trace.summary;
  if (typeof summary?.verdict?.pass !== "boolean") fail("summary.verdict.pass missing");
  if (summary.W_eff?.length !== n || summary.W_ref?.length !== n) fail("summary weights shape");
  if (summary.n_meas < previous) fail("summary.n_meas smaller than last event index");
}
