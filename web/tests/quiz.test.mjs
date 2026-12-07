// The quiz data must be well formed, and its worked numbers must be true.
import assert from "node:assert/strict";
import { test } from "node:test";

import { lateralCoupling, SMF28 } from "../src/physics/coupling.ts";
import { PROMPTS, QUESTIONS, TOPICS } from "../src/quiz-data.ts";

test("every question has four distinct options, one valid answer and an explanation", () => {
  assert.ok(QUESTIONS.length >= 24);
  for (const q of QUESTIONS) {
    assert.ok(q.topic in TOPICS, q.question);
    assert.equal(q.options.length, 4, q.question);
    assert.equal(new Set(q.options).size, 4, q.question);
    assert.ok(q.answer >= 0 && q.answer < 4, q.question);
    assert.ok(q.explanation.length > 40, q.question);
    assert.ok(q.review.chapter >= 1 && q.review.chapter <= 4 && q.review.beat >= 1, q.question);
  }
  assert.equal(new Set(QUESTIONS.map((q) => q.question)).size, QUESTIONS.length);
});

test("every topic has at least five questions and two spoken prompts", () => {
  for (const topic of Object.keys(TOPICS)) {
    assert.ok(QUESTIONS.filter((q) => q.topic === topic).length >= 5, topic);
    assert.ok(PROMPTS.filter((p) => p.topic === topic).length >= 2, topic);
  }
});

test("the numbers quoted in the answers are right", () => {
  // matrix example
  assert.deepEqual([1 * 5 + 2 * 6, 3 * 5 + 4 * 6], [17, 39]);
  // toy misregistration at d = 0.10
  const d = 0.1;
  const g = 1 + 0.5 * d;
  assert.equal((g * ((1 - d) * 17 + d * 39)).toFixed(2), "20.16");
  assert.equal((g * (d * 17 + (1 - d) * 39)).toFixed(2), "38.64");
  // one spot-radius of offset leaves exp(-1)
  assert.ok(Math.abs(lateralCoupling(SMF28.waist_um, SMF28.waist_um) - Math.exp(-1)) < 1e-12);
  // 1 dB is about 79 % transmitted, reached near 2.5 um
  assert.ok(Math.abs(lateralCoupling(2.5, SMF28.waist_um) - 10 ** -0.1) < 0.005);
  // roll lever arm: 2 mrad on the end fibre of an 8 x 127 um array
  assert.equal((2e-3 * 3.5 * 127).toFixed(1), "0.9");
});
