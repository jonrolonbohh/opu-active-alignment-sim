// Every exported trace must satisfy the schema the dashboard relies on.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { assertTrace } from "../src/trace.ts";

const dataDir = new URL("../public/data/", import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(name, dataDir), "utf8"));
const index = read("index.json");

test("every trace listed in the index exists and is well formed", () => {
  assert.ok(index.traces.length >= 40);
  for (const entry of index.traces) {
    const trace = read(`${entry.id}.json`);
    assertTrace(trace);
    assert.equal(trace.header.id, entry.id);
    assert.equal(trace.summary.verdict.pass, entry.pass);
    assert.equal(trace.summary.n_meas, entry.n_meas);
    assert.equal(trace.events.at(-1).phase, "verify");
  }
});

test("no stray trace files", () => {
  const listed = new Set(index.traces.map((entry) => `${entry.id}.json`));
  const files = readdirSync(dataDir).filter((name) => name.includes("__"));
  assert.deepEqual(files.filter((name) => !listed.has(name)), []);
});

test("every preset has all four search methods, so the comparison overlay always works", () => {
  const ids = new Set(index.traces.map((entry) => entry.id));
  for (const scenario of Object.keys(index.scenarios)) {
    for (const noise of Object.keys(index.noise_levels)) {
      for (const start of Object.keys(index.starts)) {
        for (const optimizer of index.optimizers) {
          assert.ok(ids.has(`${scenario}__${optimizer}__${noise}__${start}__comp`));
        }
      }
    }
  }
});

test("landscapes exist for each scenario, wide and close", () => {
  for (const scenario of Object.keys(index.scenarios)) {
    const views = read(`landscape-${scenario}.json`);
    assert.deepEqual(views.map((v) => v.view).sort(), ["coarse", "fine"]);
    for (const view of views) {
      assert.equal(view.z.length, view.y.length);
      assert.equal(view.z[0].length, view.x.length);
    }
  }
});

test("a malformed trace is rejected with a useful message", () => {
  const trace = read(`${index.traces[0].id}.json`);
  trace.events[3].phase = "nonsense";
  assert.throws(() => assertTrace(trace), /events\[3\]\.phase/);
});
