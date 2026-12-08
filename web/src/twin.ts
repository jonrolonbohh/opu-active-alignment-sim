// Which saved run shows an assembly bonded *without* cure-shift compensation.

import type { TraceEntry } from "./data.ts";

/**
 * The saved uncompensated run for an assembly, or null if there is none.
 *
 * Only one setup per assembly is recorded both with and without compensation, so the
 * Lab uses this to tell the reader where the "off" switch works and to jump there.
 */
export function uncompensatedTwin(traces: TraceEntry[], scenario: string): TraceEntry | null {
  return traces.find((entry) => entry.scenario === scenario && !entry.compensated) ?? null;
}
