// Timing for a beat's build-up, and which reader actions end it, kept free of drawing so both
// can be tested on their own.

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

/** The events that may end a build-up early: they are caught on the picture and its controls. */
export const TRIGGER_EVENTS = ["input", "change", "pointerdown", "click", "keydown"] as const;

/** Keys that only move focus or wait for another key; pressing one is not using a control. */
const PASSIVE_KEYS: readonly string[] = ["Tab", "Shift", "Control", "Alt", "Meta"];

/**
 * Whether a trigger event means the reader is using a control, so the build-up should finish.
 *
 * A touch `pointerdown` does not count: on a phone it is also how a scroll starts, and the
 * picture fills most of the screen, so it would end the build-up whenever the reader scrolls to
 * the lit paragraph. A real tap still arrives as `click` and a slider drag as `input`, and both
 * are caught before the control reacts. Tab and the bare modifier keys do not count either: a
 * keyboard reader may tab past the controls without using them.
 */
export function finishesBuildUp(event: { type: string; pointerType?: string; key?: string }): boolean {
  if (event.type === "pointerdown" && event.pointerType === "touch") return false;
  if (event.type === "keydown" && PASSIVE_KEYS.includes(event.key ?? "")) return false;
  return true;
}
