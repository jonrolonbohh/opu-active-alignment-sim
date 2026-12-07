// Loads the files written by `opu-align export`: index, preset traces and landscapes.

import { assertTrace } from "./trace.ts";
import type { Landscape, Trace } from "./trace.ts";

export interface TraceEntry {
  id: string;
  scenario: string;
  optimizer: string;
  noise: string;
  start: string;
  compensated: boolean;
  n_meas: number;
  t_total_s: number;
  m_prebond: number;
  m_postbond: number;
  pass: boolean;
}

export interface ProductionUnit {
  serial: number;
  pass: boolean;
  m_prebond: number;
  m_postbond: number;
  dq_cure: number[];
  offset: number[];
  t_cycle_s: number;
}

export interface ProductionRun {
  yield: number;
  yield_after_learning: number;
  mean_cycle_s: number;
  learned_shift: number[];
  units: ProductionUnit[];
}

export interface ScenarioInfo {
  title: string;
  n_channels: number;
  capture_range: number[];
  axis_scales: number[];
  tolerances: { axis: string; unit: string; width_1db: number }[];
  limits: Record<string, number>;
  adhesive: string;
  learned_shift: number[];
  production: { without: ProductionRun; with: ProductionRun };
  qualification: {
    repeats: number;
    command_spread: number[];
    residual_error: number[];
    merit_mean: number;
    merit_spread: number;
    align_time_mean_s: number;
  };
}

export interface KernelSweep {
  x_um: number[];
  w_ref: number[][];
  w_eff: number[][][];
  input: number[];
  ideal: number[];
  output: number[][];
  lsb: number;
}

export interface DataIndex {
  optimizers: string[];
  noise_levels: Record<string, number>;
  starts: Record<string, string>;
  scenarios: Record<string, ScenarioInfo>;
  traces: TraceEntry[];
  coupling_golden: { dx: number; dy: number; tilt_mrad: number; gap: number; eta: number }[];
  kernel_sweep: KernelSweep;
  /** File name of the Python wheel in ./py/, used by "Run live". */
  wheel: string;
}

const BASE = new URL("./data/", document.baseURI).href;
const cache = new Map<string, Promise<unknown>>();

function fetchJson<T>(file: string): Promise<T> {
  let pending = cache.get(file);
  if (!pending) {
    pending = fetch(BASE + file).then((response) => {
      if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
      return response.json();
    });
    cache.set(file, pending);
    // Remember successes only: after a failed download the next request tries again.
    pending.catch(() => cache.delete(file));
  }
  return pending as Promise<T>;
}

export const loadIndex = (): Promise<DataIndex> => fetchJson<DataIndex>("index.json");

export async function loadTrace(id: string): Promise<Trace> {
  const trace = await fetchJson<unknown>(`${id}.json`);
  assertTrace(trace);
  return trace;
}

export const loadLandscapes = (scenario: string): Promise<Landscape[]> =>
  fetchJson<Landscape[]>(`landscape-${scenario}.json`);

export function traceId(
  scenario: string,
  optimizer: string,
  noise: string,
  start: string,
  compensated: boolean,
): string {
  return `${scenario}__${optimizer}__${noise}__${start}__${compensated ? "comp" : "nocomp"}`;
}
