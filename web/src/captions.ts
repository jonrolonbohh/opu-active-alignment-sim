// Plain-language captions: what the station is doing right now, without jargon.

import type { StepEvent } from "./trace.ts";

const LOCAL: Record<string, (event: StepEvent) => string> = {
  "hill-climb": (event) => {
    if (event.kind === "accept") return "That nudge helped, so keep it.";
    if (event.kind === "reject") return "That nudge made it worse, so undo it and try another direction.";
    if (event.note.startsWith("no gain")) return "No direction helps any more: halve the step size and try again.";
    return "Nudge one axis at a time and watch the signal.";
  },
  "gradient-ascent": (event) => {
    if (event.kind === "accept") return "Slope measured: take one confident step uphill.";
    if (event.kind === "reject") return "Overshot the top: go back and try half the step.";
    return "Feeling the slope: a small test step each way on every axis.";
  },
  "dither-gradient": (event) => {
    if (event.kind === "accept") return "Circle done: move toward the side where the signal was louder.";
    if (event.kind === "reject") return "That move overshot: stay put and take gentler steps from now on.";
    return "Tracing a tiny circle and listening for where the signal gets louder.";
  },
  "nelder-mead": (event) => {
    const note = event.note;
    if (note.startsWith("build")) return "Planting the first test points: a small triangle of guesses.";
    if (note === "expand") return "Flipping the worst point worked: stretch further the same way.";
    if (note.startsWith("expand overshot")) return "Stretching further went too far: keep the flipped point instead.";
    if (note === "reflect") return "Flip the worst point through the others, like tumbling a triangle uphill.";
    if (note.startsWith("reflect failed")) return "The flip did not help.";
    if (note === "contract") return "Pull the worst point inward instead.";
    if (note.startsWith("shrink")) return "Nothing works: shrink the whole shape toward the best point.";
    return "Tumbling the shape uphill.";
  },
};

export function captionFor(event: StepEvent, optimizer: string, compensated: boolean): string {
  const note = event.note;
  switch (event.phase) {
    case "coarse":
      if (event.kind === "snapshot") {
        if (note.includes("no light")) return "Channel check skipped: there is no light to check yet.";
        return note.includes("registered")
          ? "Channel check passed: every beam is landing on its own channel."
          : "Channel check: the light is real, but it is landing one channel over. Jump one whole channel spacing.";
      }
      if (event.kind === "done") return "The spiral covered its whole range and found no light. Back to the start.";
      if (event.kind === "accept") return "First light! The detectors finally see something. Is it the right channel?";
      return "Spiral scan: stepping outward in a square spiral, looking for any light at all.";
    case "fine":
    case "polish": {
      if (event.kind === "done") return "This stage has converged: steps no longer improve the signal.";
      if (note === "start") {
        return event.phase === "polish"
          ? "Final polish: all the important axes together, in case they trade off against each other."
          : "Light found. Now climb to the peak.";
      }
      return (LOCAL[optimizer] ?? (() => note))(event);
    }
    case "tack":
      if (event.kind === "snapshot") {
        return compensated
          ? "Aligned. The part is deliberately parked a little off, where the glue is expected to pull it home. UV on."
          : "Aligned. No pre-offset on this unit: the part sits at the peak as the UV turns on.";
      }
      return "Tack cure: a short UV flash to hold the part. The glue starts to shrink.";
    case "cure": {
      const conversion = Number(event.aux?.conversion ?? 0);
      return `Curing: the glue shrinks as it hardens and drags the part with it. ${(conversion * 100).toFixed(0)} % cured.`;
    }
    case "release":
      return "The gripper lets go. Stress stored in the glue relaxes and the last of the shift appears.";
    case "verify":
      return note.includes("PASS")
        ? "Verification: known inputs in, answers compared with the reference. PASS."
        : `Verification: known inputs in, answers compared with the reference. FAIL (${note.split(": ")[1] ?? "limits"}).`;
    default:
      return note;
  }
}

export const PHASE_NAMES: Record<string, string> = {
  coarse: "coarse search",
  fine: "fine alignment",
  polish: "polish",
  tack: "tack cure",
  cure: "full cure",
  release: "release",
  verify: "verify",
};
