// The progress ring's arithmetic: how much of the circle is filled.
import assert from "node:assert/strict";
import { test } from "node:test";

import { ringDash } from "../src/ui/ring.ts";

test("the ring's full length is the circumference", () => {
  assert.equal(ringDash(0, 29, 10).dasharray, "62.83");
});

test("the unfilled part shrinks as answers come in", () => {
  assert.equal(ringDash(0, 29, 10).dashoffset, "62.83");
  assert.equal(ringDash(29, 29, 10).dashoffset, "0.00");
  assert.equal(ringDash(1, 4, 10).dashoffset, "47.12");
});

test("no questions gives an empty ring; too many answers is clamped", () => {
  assert.equal(ringDash(3, 0, 10).dashoffset, "62.83");
  assert.equal(ringDash(9, 4, 10).dashoffset, "0.00");
});
