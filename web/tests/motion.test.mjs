// The station view must move like a real stage: it glides to each new pose, never jumps there,
// never swings past it, and stops exactly on it.

import assert from "node:assert/strict";
import { test } from "node:test";

import { Glide } from "../src/scene/motion.ts";
import { exaggerate, unexaggerate } from "../src/scene/parts.ts";

const FRAME = 1 / 60;

test("a new target does not move the part in zero time", () => {
  const glide = new Glide(2, 0.04);
  glide.aim([10, -3]);
  assert.deepEqual([...glide.values], [0, 0]);
  glide.advance(FRAME);
  // one frame later it has set off, but covered only a small part of the way
  assert.ok(glide.values[0] > 0 && glide.values[0] < 2, `moved ${glide.values[0]} of 10 in one frame`);
});

test("it reaches the target without swinging past it, and each frame's move is small", () => {
  const glide = new Glide(1, 0.04);
  glide.aim([1]);
  let previous = 0;
  let largestStep = 0;
  let frames = 0;
  while (glide.advance(FRAME)) {
    const now = glide.values[0];
    assert.ok(now >= previous, "never moves backwards");
    assert.ok(now <= 1, "never overshoots");
    largestStep = Math.max(largestStep, now - previous);
    previous = now;
    frames++;
    assert.ok(frames < 120, "settles within two seconds");
  }
  assert.equal(glide.values[0], 1, "rests exactly on the target");
  assert.ok(largestStep < 0.2, `largest move in one frame was ${largestStep} of the way`);
});

test("most of the move is done within four settle times", () => {
  const glide = new Glide(1, 0.04);
  glide.aim([1]);
  for (let t = 0; t < 0.16 - 1e-9; t += FRAME / 4) glide.advance(FRAME / 4);
  assert.ok(glide.values[0] > 0.88, `only ${glide.values[0]} of the way after 0.16 s`);
});

test("changing the target mid-move turns the part round smoothly", () => {
  const glide = new Glide(1, 0.04);
  glide.aim([1]);
  for (let i = 0; i < 3; i++) glide.advance(FRAME);
  const before = glide.values[0];
  glide.aim([-1]);
  assert.equal(glide.values[0], before, "the new target itself moves nothing");
  glide.advance(FRAME);
  assert.ok(Math.abs(glide.values[0] - before) < 0.2, "no jump on the frame after the turn");
});

test("snap puts the part there at once and leaves it at rest", () => {
  const glide = new Glide(3, 0.04);
  glide.aim([5, 5, 5]);
  glide.advance(FRAME);
  glide.snap([1, 2, 3]);
  assert.deepEqual([...glide.values], [1, 2, 3]);
  assert.equal(glide.advance(FRAME), false);
  assert.deepEqual([...glide.values], [1, 2, 3]);
});

test("a very long frame (a tab that was in the background) lands on the target, no blow-up", () => {
  const glide = new Glide(1, 0.04);
  glide.aim([7]);
  glide.advance(5);
  assert.equal(glide.advance(FRAME), false);
  assert.equal(glide.values[0], 7);
});

test("the true pose can be read back from the exaggerated one", () => {
  for (const value of [-120, -3.5, -0.02, 0, 0.004, 0.6, 15, 99]) {
    const shown = exaggerate(value, 0.5, 100, 2.4);
    assert.ok(Math.abs(unexaggerate(shown, 0.5, 100, 2.4) - value) < 1e-9 * Math.max(1, Math.abs(value)));
  }
});
