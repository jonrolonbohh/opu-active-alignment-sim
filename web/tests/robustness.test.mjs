// What happens when things go wrong: a failed download, a crashed or stalled Python worker.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { LiveRunner } from "../src/live/client.ts";

const GOLDEN = readFileSync(
  new URL("../public/data/fiber-array__gradient-ascent__medium__A__comp.json", import.meta.url),
  "utf8",
);
const ARGS = { scenario: "fiber-array", optimizer: "hill-climb", noise: "low", seed: 1, placement_error: [0, 0, 0, 0, 0, 0], compensated: true };

/** A stand-in for the web worker that the test drives by hand. */
function fakeWorker() {
  const worker = { sent: [], terminated: false, onmessage: null, onerror: null };
  worker.postMessage = (message) => worker.sent.push(message);
  worker.terminate = () => (worker.terminated = true);
  worker.reply = (data) => worker.onmessage({ data });
  return worker;
}

async function readyRunner(options = {}) {
  const worker = fakeWorker();
  const runner = new LiveRunner({ createWorker: () => worker, ...options });
  const started = runner.start("wheel.whl", () => {});
  worker.reply({ type: "ready", python: "3.13" });
  await started;
  return { runner, worker };
}

test("a normal run resolves with a validated trace", async () => {
  const { runner, worker } = await readyRunner();
  const pending = runner.run(ARGS);
  worker.reply({ type: "result", id: worker.sent.at(-1).id, json: GOLDEN, seconds: 0.1 });
  assert.equal((await pending).trace.events.length > 10, true);
});

test("a worker crash after start-up fails the runs that were waiting, and later ones", async () => {
  const { runner, worker } = await readyRunner();
  const pending = runner.run(ARGS);
  worker.onerror({ message: "out of memory" });
  await assert.rejects(pending, /out of memory/);
  await assert.rejects(runner.run(ARGS), /stopped/);
  assert.equal(runner.dead, true);
});

test("closing the runner fails the runs that were waiting", async () => {
  const { runner } = await readyRunner();
  const pending = runner.run(ARGS);
  runner.dispose();
  await assert.rejects(pending, /stopped/);
});

test("a download that never finishes gives up with a clear message", async () => {
  const worker = fakeWorker();
  const runner = new LiveRunner({ createWorker: () => worker, loadTimeoutMs: 20 });
  await assert.rejects(runner.start("wheel.whl", () => {}), /timed out/);
  assert.equal(worker.terminated, true);
});

test("a failed download is retried on the next request instead of being remembered", async () => {
  globalThis.document = { baseURI: "http://localhost/" };
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    if (calls === 1) throw new Error("network down");
    return { ok: true, status: 200, json: async () => JSON.parse(GOLDEN) };
  };
  const { loadTrace } = await import("../src/data.ts");
  await assert.rejects(loadTrace("some-run"), /network down/);
  const trace = await loadTrace("some-run");
  assert.equal(trace.header.schema_version, 1);
  assert.equal(calls, 2);
});
