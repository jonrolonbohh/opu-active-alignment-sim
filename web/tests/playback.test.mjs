// The story replays must survive a frame that arrives "before" the animation started,
// and the Play button must do something once a replay has reached its end.

import assert from "node:assert/strict";
import { test } from "node:test";

import { Playback, atLastStop, elapsedSeconds } from "../src/story/playback.ts";

test("a frame stamped before the start counts as time zero, not negative time", () => {
  // browsers can hand the first animation frame a timestamp slightly older than
  // the performance.now() taken when the animation was set up
  assert.equal(elapsedSeconds(1000.0, 1004.2), 0);
  assert.equal(elapsedSeconds(3000, 1000), 2);
});

test("an early (negative) first tick shows step 0 instead of step -1", () => {
  const playback = new Playback(169, 12);
  assert.equal(playback.tick(-0.004), 0);
  assert.equal(playback.playing, true);
});

test("steps advance with time and stop on the last one", () => {
  const playback = new Playback(10, 2); // 2 steps a second
  assert.equal(playback.tick(0), 0);
  assert.equal(playback.tick(1.2), 2);
  assert.equal(playback.tick(60), 9);
  assert.equal(playback.playing, false);
  assert.equal(playback.finished, true);
  assert.equal(playback.tick(61), 9); // stays put once finished
});

test("Play after the end starts the replay again from the first step", () => {
  const playback = new Playback(10, 2);
  playback.tick(60);
  assert.equal(playback.finished, true);
  playback.toggle();
  assert.equal(playback.playing, true);
  assert.equal(playback.tick(60.1), 0);
  assert.equal(playback.tick(61.1), 2);
});

test("pause holds the step, resume carries on from it", () => {
  const playback = new Playback(100, 10);
  assert.equal(playback.tick(2.05), 20);
  playback.toggle(); // pause
  assert.equal(playback.playing, false);
  assert.equal(playback.tick(30), 20);
  playback.toggle(); // resume
  assert.equal(playback.tick(30.01), 20);
  assert.equal(playback.tick(31.01), 30);
});

test("restart goes back to the first step from anywhere", () => {
  const playback = new Playback(100, 10);
  playback.tick(5);
  playback.restart();
  assert.equal(playback.playing, true);
  assert.equal(playback.tick(5.02), 0);
});

test("a run with a single step is finished straight away and never crashes", () => {
  const playback = new Playback(1, 6);
  assert.equal(playback.tick(-1), 0);
  assert.equal(playback.finished, true);
  playback.toggle();
  assert.equal(playback.tick(3), 0);
});

// Chapter 4's "final check" shows at the time slider's last stop, which falls short of the run's end.
test("the last stop of a slider whose maximum is not a whole number of steps", () => {
  const end = 36.34; // chapter 4's run: the slider (0.1 s steps) stops at 36.3
  const input = (v) => Number((Math.round(v / 0.1) * 0.1).toFixed(10)); // a stepped value, as a range input gives it
  assert.equal(atLastStop(input(36.3), end, 0.1), true);
  assert.equal(atLastStop(36.3, end, 0.1), true);
  assert.equal(atLastStop(end, end, 0.1), true);
  assert.equal(atLastStop(36.2, end, 0.1), false);
  assert.equal(atLastStop(0, end, 0.1), false);
});
test("a maximum that is a whole number of steps: only the maximum itself", () => {
  assert.equal(atLastStop(10, 10, 0.1), true);
  assert.equal(atLastStop(9.9, 10, 0.1), false);
  assert.equal(atLastStop(0.1 * 99, 10, 0.1), false); // 9.900000000000002
});
