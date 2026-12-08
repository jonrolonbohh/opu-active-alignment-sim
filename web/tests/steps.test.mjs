// The build-up's timing, kept free of drawing so it can be tested on its own.

import assert from "node:assert/strict";
import { test } from "node:test";
import { finishesBuildUp, HOLD_MS, LEAD_MS, stepStarts, TRIGGER_EVENTS } from "../src/story/steps.ts";

test("the approved timing of chapter 1 beat 1", () => {
  assert.deepEqual(stepStarts([2100, 2200, 2200]), [900, 3000, 5200, 7400]);
});
test("defaults", () => {
  assert.equal(LEAD_MS, 900);
  assert.equal(HOLD_MS, 2200);
});
test("no steps: only the outro, after the lead", () => {
  assert.deepEqual(stepStarts([]), [900]);
});
test("a custom lead shifts everything", () => {
  assert.deepEqual(stepStarts([1000], 0), [0, 1000]);
});

// Which reader actions end a build-up early: using a control does; scrolling and tabbing do not.
test("a click, a slider's input or change, and a mouse or pen press finish the build-up", () => {
  for (const type of ["click", "input", "change"]) assert.equal(finishesBuildUp({ type }), true, type);
  assert.equal(finishesBuildUp({ type: "pointerdown", pointerType: "mouse" }), true);
  assert.equal(finishesBuildUp({ type: "pointerdown", pointerType: "pen" }), true);
});
test("a touch press does not: on a phone it may be the start of a scroll (the tap's click still does)", () => {
  assert.equal(finishesBuildUp({ type: "pointerdown", pointerType: "touch" }), false);
  assert.ok(TRIGGER_EVENTS.includes("click"));
});
test("Tab and bare modifier keys do not; keys that use a control do", () => {
  for (const key of ["Tab", "Shift", "Control", "Alt", "Meta"]) assert.equal(finishesBuildUp({ type: "keydown", key }), false, key);
  for (const key of [" ", "Enter", "ArrowRight", "ArrowLeft", "Home", "End", "a"]) assert.equal(finishesBuildUp({ type: "keydown", key }), true, key);
});
