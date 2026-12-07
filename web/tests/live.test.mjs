// The parity check behind "Run live": a live run must equal the saved run of the same unit.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { traceDifference } from "../src/live/client.ts";

const load = () =>
  JSON.parse(
    readFileSync(new URL("../public/data/fiber-array__gradient-ascent__medium__A__comp.json", import.meta.url), "utf8"),
  );

test("a trace differs from itself by zero", () => {
  assert.equal(traceDifference(load(), load()), 0);
});

test("a changed reading shows up as that much difference", () => {
  const changed = load();
  changed.events[10].merit += 0.25;
  assert.ok(Math.abs(traceDifference(changed, load()) - 0.25) < 1e-12);
});

test("a changed effective matrix shows up", () => {
  const changed = load();
  changed.summary.W_eff[0][0] += 1e-3;
  assert.ok(traceDifference(changed, load()) > 9e-4);
});

test("traces of different shape never count as equal", () => {
  const shorter = load();
  shorter.events.pop();
  assert.equal(traceDifference(shorter, load()), Infinity);
  const relabelled = load();
  relabelled.events[3].phase = "verify";
  assert.equal(traceDifference(relabelled, load()), Infinity);
});
