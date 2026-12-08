// How long each step of a run stays on screen. The search is shown in slow motion so every trial
// move can be followed; the slow glue cure is fast-forwarded.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { advanceSteps, runSeconds, SETTLE_SECONDS, stepSeconds } from "../src/pacing.ts";

const dataDir = new URL("../public/data/", import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(name, dataDir), "utf8"));
const index = read("index.json");
const step = (phase, t_s) => ({ phase, t_s });

test("a search step stays long enough for the stage to finish its move", () => {
  for (const phase of ["fine", "polish"]) {
    const seconds = stepSeconds(step(phase, 3.03), step(phase, 3.0));
    assert.ok(seconds >= 4 * SETTLE_SECONDS, `${phase} step shown for ${seconds} s`);
  }
});

test("the coarse sweep runs at the station's own speed, and a long hop takes longer", () => {
  const sweep = stepSeconds(step("coarse", 1.035), step("coarse", 1.0));
  const hop = stepSeconds(step("coarse", 1.17), step("coarse", 1.0));
  assert.ok(Math.abs(sweep - 0.035) < 1e-9);
  assert.ok(hop > 4 * sweep);
  assert.ok(stepSeconds(step("coarse", 9), step("coarse", 1)) <= 0.5, "but no step stalls the replay");
  // every search step gets the same time, however slow the detector was
  assert.equal(stepSeconds(step("fine", 1.1), step("fine", 1.0)), stepSeconds(step("fine", 1.03), step("fine", 1.0)));
});

test("the cure is fast-forwarded and the release is held long enough to see the jaws open", () => {
  const tick = stepSeconds(step("cure", 16.2), step("cure", 15.2));
  assert.ok(tick < 0.2, `a one-second cure tick is shown for ${tick} s`);
  assert.ok(stepSeconds(step("release", 45.5), step("cure", 44.5)) >= 0.5);
});

test("the first step and odd timestamps still get a sensible time", () => {
  for (const seconds of [
    stepSeconds(step("coarse", 0), null),
    stepSeconds(step("fine", 2), step("fine", 5)), // time going backwards
    stepSeconds(step("fine", Number.NaN), step("fine", 1)),
    stepSeconds(step("mystery", 1), step("fine", 0)),
  ]) {
    assert.ok(Number.isFinite(seconds) && seconds > 0.01 && seconds <= 1, `got ${seconds}`);
  }
});

test("playback moves on only when the current step has had its time", () => {
  const events = [step("fine", 0), step("fine", 0.03), step("fine", 0.06), step("fine", 0.09)];
  const each = stepSeconds(events[1], events[0]);
  assert.deepEqual(advanceSteps(events, 0, each * 0.5), { index: 0, carry: each * 0.5 });
  const one = advanceSteps(events, 0, each * 1.5);
  assert.equal(one.index, 1);
  assert.ok(Math.abs(one.carry - each * 0.5) < 1e-12);
  // a long pause (or 16× speed) can cross several steps, and stops at the last one
  assert.equal(advanceSteps(events, 0, each * 2.2).index, 2);
  assert.deepEqual(advanceSteps(events, 1, 1000), { index: 3, carry: 0 });
});

test("every saved run replays in a watchable time at 1× speed", () => {
  for (const entry of index.traces) {
    const seconds = runSeconds(read(`${entry.id}.json`).events);
    assert.ok(seconds > 10 && seconds < 90, `${entry.id} takes ${seconds.toFixed(1)} s`);
  }
});
