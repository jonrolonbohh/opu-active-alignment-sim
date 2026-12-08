// The Lab greys out the cure-shift "off" button for most settings, because the run
// without compensation is only saved for one setup per assembly. The Lab must be able
// to say which setup that is, straight from the data index, so the hint never goes stale.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { uncompensatedTwin } from "../src/twin.ts";

const index = JSON.parse(readFileSync(new URL("../public/data/index.json", import.meta.url), "utf8"));

test("each assembly has one saved run without compensation, and the Lab can find it", () => {
  for (const scenario of Object.keys(index.scenarios)) {
    const twin = uncompensatedTwin(index.traces, scenario);
    assert.ok(twin, `${scenario} has no uncompensated run`);
    assert.equal(twin.scenario, scenario);
    assert.equal(twin.compensated, false);
    // every setting the hint will name is one the Lab has a button for
    assert.ok(index.optimizers.includes(twin.optimizer));
    assert.ok(twin.noise in index.noise_levels);
    assert.ok(twin.start in index.starts);
  }
});

test("the saved run without compensation has a compensated partner to compare against", () => {
  for (const scenario of Object.keys(index.scenarios)) {
    const twin = uncompensatedTwin(index.traces, scenario);
    const partner = index.traces.find(
      (t) =>
        t.compensated &&
        t.scenario === scenario &&
        t.optimizer === twin.optimizer &&
        t.noise === twin.noise &&
        t.start === twin.start,
    );
    assert.ok(partner, `${twin.id} has no compensated partner`);
  }
});

test("an assembly with no uncompensated run gives null, so no hint is shown", () => {
  assert.equal(uncompensatedTwin(index.traces, "no-such-assembly"), null);
  const onlyCompensated = index.traces.filter((t) => t.compensated);
  assert.equal(uncompensatedTwin(onlyCompensated, "fiber-array"), null);
});
