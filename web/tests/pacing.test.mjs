// How long each step of a run stays on screen. The search is shown in slow motion so every trial
// move can be followed; the slow glue cure is fast-forwarded.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { advanceSteps, runSeconds, SETTLE_SECONDS, stepDurations, stepSeconds } from "../src/pacing.ts";
import { buildRig } from "../src/scene/rigs.ts";

const dataDir = new URL("../public/data/", import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(name, dataDir), "utf8"));
const index = read("index.json");
const step = (phase, t_s) => ({ phase, t_s });

test("a search move you can see gets time to happen, then a pause; one you cannot see goes by quickly", () => {
  for (const phase of ["fine", "polish"]) {
    const from = step(phase, 3.0);
    const to = step(phase, 3.03);
    const plain = stepSeconds(to, from, 0.3);
    const tiny = stepSeconds(to, from, 0.01);
    // the glide is all but done after four settle times: what is left over is the pause
    assert.ok(plain >= 4 * SETTLE_SECONDS + 0.1, `a plainly visible ${phase} move is shown for ${plain} s`);
    assert.ok(tiny < 0.08, `an invisible ${phase} move is shown for ${tiny} s`);
    assert.ok(stepSeconds(to, from, 0.6) > plain, "a bigger move gets longer");
    assert.ok(stepSeconds(to, from, 50) <= 0.4, "but no step stalls the replay");
    // not told how far it moves, a search step is paced as one you can see
    assert.ok(stepSeconds(to, from) > 4 * SETTLE_SECONDS);
  }
});

test("the coarse sweep runs at the station's own speed, and a long hop takes longer", () => {
  const sweep = stepSeconds(step("coarse", 1.035), step("coarse", 1.0));
  const hop = stepSeconds(step("coarse", 1.17), step("coarse", 1.0));
  assert.ok(Math.abs(sweep - 0.035) < 1e-9);
  assert.ok(hop > 4 * sweep);
  assert.ok(stepSeconds(step("coarse", 9), step("coarse", 1)) <= 0.5, "but no step stalls the replay");
  // a search step's time does not depend on how slow the detector was
  assert.equal(stepSeconds(step("fine", 1.1), step("fine", 1.0), 0.2), stepSeconds(step("fine", 1.03), step("fine", 1.0), 0.2));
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
    stepSeconds(step("fine", 1), step("fine", 0), Number.NaN),
    stepSeconds(step("fine", 1), step("fine", 0), -3),
  ]) {
    assert.ok(Number.isFinite(seconds) && seconds > 0.01 && seconds <= 1, `got ${seconds}`);
  }
});

test("playback moves on only when the current step has had its time", () => {
  const durations = [0.2, 0.2, 0.2, 0.2];
  assert.deepEqual(advanceSteps(durations, 0, 0.1), { index: 0, carry: 0.1 });
  const one = advanceSteps(durations, 0, 0.3);
  assert.equal(one.index, 1);
  assert.ok(Math.abs(one.carry - 0.1) < 1e-12);
  // a long pause (or 16× speed) can cross several steps, and stops at the last one
  assert.equal(advanceSteps(durations, 0, 0.45).index, 2);
  assert.deepEqual(advanceSteps(durations, 1, 1000), { index: 3, carry: 0 });
  // quick steps are crossed sooner than slow ones
  assert.equal(advanceSteps([0.05, 0.05, 0.4, 0.4], 0, 0.3).index, 2);
});

test("every saved run replays in a watchable time at 1× speed", () => {
  for (const entry of index.traces) {
    const trace = read(`${entry.id}.json`);
    const travel = buildRig(trace.header.scenario.name, trace).travel(trace.events);
    const seconds = runSeconds(stepDurations(trace.events, travel));
    assert.ok(seconds > 12 && seconds < 110, `${entry.id} takes ${seconds.toFixed(1)} s`);
  }
});

test("during the search, moves you can see come at a calm rate", () => {
  for (const entry of index.traces) {
    const trace = read(`${entry.id}.json`);
    const travel = buildRig(trace.header.scenario.name, trace).travel(trace.events);
    const durations = stepDurations(trace.events, travel);
    let seen = 0;
    let seconds = 0;
    trace.events.forEach((event, k) => {
      if (event.phase !== "fine" && event.phase !== "polish") return;
      seconds += durations[k];
      if (travel[k] > 0.1) seen++;
    });
    assert.ok(seen / seconds < 4, `${entry.id}: ${(seen / seconds).toFixed(1)} visible moves a second`);
  }
});
