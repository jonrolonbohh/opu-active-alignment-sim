// The browser's coupling formula must agree with the Python package.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  couplingEfficiency,
  gapCoupling,
  lateralCoupling,
  SMF28,
  tiltCoupling,
} from "../src/physics/coupling.ts";

const index = JSON.parse(readFileSync(new URL("../public/data/index.json", import.meta.url), "utf8"));

test("matches the reference values exported by the Python package", () => {
  assert.ok(index.coupling_golden.length >= 8);
  for (const c of index.coupling_golden) {
    const eta = couplingEfficiency(SMF28, {
      dx_um: c.dx,
      dy_um: c.dy,
      slope_x: c.tilt_mrad * 1e-3,
      gap_um: c.gap,
    });
    assert.ok(Math.abs(eta - c.eta) < 1e-9, `${JSON.stringify(c)} gave ${eta}`);
  }
});

test("reduces to the three textbook formulas for a single error", () => {
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} vs ${b}`);
  close(couplingEfficiency(SMF28, { dx_um: 2 }), lateralCoupling(2, SMF28.waist_um));
  close(couplingEfficiency(SMF28, { slope_x: 0.03 }), tiltCoupling(0.03, SMF28));
  close(couplingEfficiency(SMF28, { gap_um: 60 }), gapCoupling(60, SMF28));
  close(couplingEfficiency(SMF28), 1);
});
