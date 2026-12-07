// Regression tests for two things the final review found.
import assert from "node:assert/strict";
import { test } from "node:test";

import { LatestOnly } from "../src/latest.ts";
import { METASURFACE_MICROSCOPE, spotOffset } from "../src/scene/microscope-math.ts";

test("the metasurface inset uses the model's real lever arms (640 um and 4480 um)", () => {
  const [centre, corner] = METASURFACE_MICROSCOPE.views;
  assert.deepEqual([centre.leverX, centre.leverY], [640, 640]);
  assert.deepEqual([corner.leverX, corner.leverY], [4480, 4480]);
});

test("1 mrad of roll moves the corner spot 4.48 um, as in the Python model", () => {
  const corner = METASURFACE_MICROSCOPE.views[1];
  const [dx, dy] = spotOffset(METASURFACE_MICROSCOPE, corner, [0, 0, 0, 0, 0, 1]);
  // Python: land_x = -x + roll * lever, land_y = -y - roll * lever
  assert.ok(Math.abs(dx - 4.48) < 1e-9);
  assert.ok(Math.abs(dy + 4.48) < 1e-9);
});

test("moving the die one way moves the spot the other way across the pixel", () => {
  const centre = METASURFACE_MICROSCOPE.views[0];
  assert.deepEqual(spotOffset(METASURFACE_MICROSCOPE, centre, [1.5, -2, 0, 0, 0, 0]), [-1.5, 2]);
});

test("only the newest request may update the screen", () => {
  const gate = new LatestOnly();
  const first = gate.begin();
  assert.equal(first.isCurrent(), true);
  const second = gate.begin();
  assert.equal(first.isCurrent(), false);
  assert.equal(second.isCurrent(), true);
});
