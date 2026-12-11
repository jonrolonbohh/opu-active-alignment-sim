// How long each step of a run is shown at 1× speed.
//
// The real station makes 10 to 25 search moves a second, each a few microns or less. The station
// view magnifies those moves so they can be seen, and magnified motion at full speed is a blur of
// shaking. So, like any film shot through a microscope, the search is shown in slow motion: a move
// you can see gets time to happen and a pause after it (the stage moves, then measures), while a
// move too small to see goes by quickly. The long, slow glue cure is fast-forwarded.

import type { StepEvent } from "./trace.ts";

/** Time constant of the stage's glide in the station view; a move is 90 % done after four of them. */
export const SETTLE_SECONDS = 0.035;

/** A search move too small to see in the station view goes by this fast. */
const SEARCH_QUICK = 0.05;
/** A big search move gets this long: the glide, then a pause as if measuring. */
const SEARCH_SLOW = 0.38;
/** Travel in the station view [scene units] at which a move is plainly visible. */
const SEARCH_SEEN = 0.2;

const FIXED: Record<string, number> = {
  // one cure tick is a second of station time
  tack: 0.1,
  cure: 0.1,
  // long enough to watch the jaws open and the tool lift away
  release: 0.8,
  verify: 0.5,
};

type Timed = Pick<StepEvent, "phase" | "t_s">;

/**
 * Seconds `event` stays on screen at 1× speed. `travel` is how far the step moves things in the
 * station view [scene units]; left out, the step is paced as a move you can see.
 */
export function stepSeconds(event: Timed, previous: Timed | null | undefined, travel = SEARCH_SEEN): number {
  if (event.phase === "coarse") {
    // The coarse scan is a steady sweep, easy to follow at the station's own speed: each step
    // gets the time the station took to reach it, so a long hop takes visibly longer.
    const took = previous ? event.t_s - previous.t_s : 0;
    return Math.min(0.5, Math.max(1 / 30, Number.isFinite(took) ? took : 0));
  }
  const fixed = FIXED[event.phase];
  if (fixed !== undefined) return fixed;
  const seen = 1 - Math.exp(-Math.max(0, Number.isFinite(travel) ? travel : SEARCH_SEEN) / SEARCH_SEEN);
  return SEARCH_QUICK + (SEARCH_SLOW - SEARCH_QUICK) * seen;
}

/** Seconds each step of a run is shown. `travel[k]`: how far step k moves things in the station view. */
export function stepDurations(events: Timed[], travel: ArrayLike<number> = []): number[] {
  return events.map((event, k) => stepSeconds(event, events[k - 1], travel[k]));
}

/**
 * Playback has `carry` seconds of screen time to spend, standing on step `index`: move on through
 * every step that has had its time. Returns where it ends up and the time left over.
 */
export function advanceSteps(durations: ArrayLike<number>, index: number, carry: number): { index: number; carry: number } {
  const last = durations.length - 1;
  while (index < last) {
    if (carry < durations[index]) return { index, carry };
    carry -= durations[index];
    index++;
  }
  return { index, carry: 0 };
}

/** Seconds a whole run takes to replay at 1× speed. */
export function runSeconds(durations: ArrayLike<number>): number {
  let total = 0;
  for (let k = 0; k < durations.length - 1; k++) total += durations[k];
  return total;
}
