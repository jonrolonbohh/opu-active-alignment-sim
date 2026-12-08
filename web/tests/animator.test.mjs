// The story's Animator: finish() jumps every animation to its end, stop() freezes it.

import assert from "node:assert/strict";
import { test } from "node:test";

// Stubs so kit.ts can run outside a browser: frames are queued and drained by hand.
let frames = [];
let nextFrame = 0;
globalThis.window = globalThis;
globalThis.matchMedia = () => ({ matches: false });
globalThis.requestAnimationFrame = (callback) => {
  frames.push({ id: ++nextFrame, callback });
  return nextFrame;
};
globalThis.cancelAnimationFrame = (id) => {
  frames = frames.filter((frame) => frame.id !== id);
};
const drain = () => {
  const due = frames;
  frames = [];
  for (const frame of due) frame.callback(performance.now());
};
const settled = (promise) => {
  let done = false;
  promise.then(() => (done = true));
  return new Promise((resolve) => setImmediate(() => resolve(done)));
};

const { Animator } = await import("../src/story/kit.ts");

test("finish() completes a run in flight", async () => {
  const a = new Animator();
  const values = [];
  const running = a.run(1000, (t) => values.push(t));
  drain();
  a.finish();
  assert.equal(values.at(-1), 1);
  assert.equal(await settled(running), true);
  a.stop();
});

test("after finish(), run() and wait() complete at once", async () => {
  const a = new Animator();
  a.finish();
  const values = [];
  frames = [];
  await a.run(1000, (t) => values.push(t));
  await a.wait(5000);
  assert.deepEqual(values, [1]);
  assert.equal(frames.length, 0);
  a.stop();
});

test("finish() resolves waits in the order they were made", async () => {
  const a = new Animator();
  const order = [];
  a.wait(300).then(() => order.push(1));
  a.wait(100).then(() => order.push(2));
  a.wait(200).then(() => order.push(3));
  a.finish();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(order, [1, 2, 3]);
  a.stop();
});

test("stop() mid-run: no further draws", async () => {
  const a = new Animator();
  let calls = 0;
  const running = a.run(1000, () => calls++);
  drain();
  const before = calls;
  a.stop();
  drain();
  assert.equal(calls, before);
  assert.equal(await settled(running), false);
});

test("finish() after stop() does nothing: a run in flight is neither drawn nor resolved", async () => {
  const a = new Animator();
  const values = [];
  const running = a.run(1000, (t) => values.push(t));
  drain();
  const before = values.length;
  a.stop();
  a.finish();
  assert.equal(values.length, before);
  assert.equal(values.includes(1), false);
  assert.equal(await settled(running), false);
});

test("wait() after stop() never resolves, even after finish()", async () => {
  const a = new Animator();
  a.stop();
  const waiting = a.wait(0);
  a.finish();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(await settled(waiting), false);
});

test("run() after stop() never draws", async () => {
  const a = new Animator();
  a.stop();
  let calls = 0;
  const running = a.run(100, () => calls++);
  drain();
  assert.equal(calls, 0);
  assert.equal(await settled(running), false);
});
