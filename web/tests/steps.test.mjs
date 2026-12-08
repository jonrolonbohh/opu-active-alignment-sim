// The build-up's timing, kept free of drawing so it can be tested on its own.

import assert from "node:assert/strict";
import { test } from "node:test";
import { HOLD_MS, LEAD_MS, stepStarts } from "../src/story/steps.ts";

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
