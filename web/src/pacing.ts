// How long each step of a run is shown at 1× speed.
//
// The real station makes 10 to 25 search moves a second, each a few microns or less. The station
// view magnifies those moves so they can be seen, and magnified motion at full speed is a blur of
// shaking. So, like any film shot through a microscope, the search is shown in slow motion, and
// the long, slow glue cure is fast-forwarded.

import type { StepEvent } from "./trace.ts";

/** Time constant of the stage's glide in the station view; a move is 90 % done after four of them. */
export const SETTLE_SECONDS = 0.035;

/** One search move: long enough for the stage to get there and pause, as if measuring. */
const SEARCH_STEP = 4 * SETTLE_SECONDS;

const FIXED: Record<string, number> = {
  fine: SEARCH_STEP,
  polish: SEARCH_STEP,
  // one cure tick is a second of station time
  tack: 0.1,
  cure: 0.1,
  // long enough to watch the jaws open and the tool lift away
  release: 0.8,
  verify: 0.5,
};

type Timed = Pick<StepEvent, "phase" | "t_s">;

/** Seconds `event` stays on screen at 1× speed. */
export function stepSeconds(event: Timed, previous: Timed | null | undefined): number {
  if (event.phase !== "coarse") return FIXED[event.phase] ?? SEARCH_STEP;
  // The coarse scan is a steady sweep, easy to follow at the station's own speed: each step
  // gets the time the station took to reach it, so a long hop takes visibly longer.
  const took = previous ? event.t_s - previous.t_s : 0;
  return Math.min(0.5, Math.max(1 / 30, Number.isFinite(took) ? took : 0));
}

/**
 * Playback has `carry` seconds of screen time to spend, standing on step `index`: move on through
 * every step that has had its time. Returns where it ends up and the time left over.
 */
export function advanceSteps(events: Timed[], index: number, carry: number): { index: number; carry: number } {
  const last = events.length - 1;
  while (index < last) {
    const needed = stepSeconds(events[index], events[index - 1]);
    if (carry < needed) return { index, carry };
    carry -= needed;
    index++;
  }
  return { index, carry: 0 };
}

/** Seconds a whole run takes to replay at 1× speed. */
export function runSeconds(events: Timed[]): number {
  let total = 0;
  for (let k = 0; k < events.length - 1; k++) total += stepSeconds(events[k], events[k - 1]);
  return total;
}
