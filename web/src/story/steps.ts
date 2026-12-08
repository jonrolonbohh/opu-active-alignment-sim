// Timing for a beat's build-up, kept free of drawing so it can be tested on its own.

/** Quiet time before the first step, so the reader sees the empty stage first. */
export const LEAD_MS = 900;
/** Default time a step stays on screen before the next one starts. */
export const HOLD_MS = 2200;

/**
 * When each step starts (ms after the build-up begins), given how long each one is held,
 * plus one final entry: when the outro (formula, takeaway) starts.
 */
export function stepStarts(holds: readonly number[], lead: number = LEAD_MS): number[] {
  const starts = [lead];
  for (const hold of holds) starts.push(starts[starts.length - 1] + hold);
  return starts;
}
