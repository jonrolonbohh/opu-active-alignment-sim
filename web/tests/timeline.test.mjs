import assert from "node:assert/strict";
import { test } from "node:test";
import { gradientStops, phaseSegments } from "../src/ui/timeline.ts";

test("runs of the same phase become one segment", () => {
  assert.deepEqual(phaseSegments(["coarse", "coarse", "fine", "cure", "cure", "cure"]), [
    { phase: "coarse", from: 0, to: 2 },
    { phase: "fine", from: 2, to: 3 },
    { phase: "cure", from: 3, to: 6 },
  ]);
  assert.deepEqual(phaseSegments([]), []);
});
test("a phase that comes back later is a new segment", () => {
  assert.equal(phaseSegments(["fine", "polish", "fine"]).length, 3);
});
test("segments paint as hard-edged colour bands", () => {
  const stops = gradientStops(phaseSegments(["coarse", "fine", "fine", "fine"]), 4, { coarse: "#111111", fine: "#222222" });
  assert.equal(stops, "#111111 0.00%, #111111 25.00%, #222222 25.00%, #222222 100.00%");
});
test("an unknown phase does not break the bar", () => {
  assert.ok(gradientStops(phaseSegments(["mystery"]), 1, {}).includes("0.00%"));
});
