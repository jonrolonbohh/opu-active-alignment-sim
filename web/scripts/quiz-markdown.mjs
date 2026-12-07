// Writes docs/quiz.md: a printable copy of the self-quiz, generated from src/quiz-data.ts.
// Run:  npm run quiz:md
import { writeFileSync } from "node:fs";

import { PROMPTS, QUESTIONS, TOPICS } from "../src/quiz-data.ts";

const letters = ["A", "B", "C", "D"];
/** Rotate the options so the right answer is not always first (deterministic). */
const rotation = (number) => (number * 7 + 3) % 4;

const lines = [
  "# Self-quiz: active alignment of an optical processor",
  "",
  "A printable copy of the quiz in the web app (Quiz tab). Answers and explanations are folded",
  "under each question. Generated from `web/src/quiz-data.ts` by `npm run quiz:md`; do not edit by hand.",
  "",
];
let number = 0;
for (const [topic, title] of Object.entries(TOPICS)) {
  lines.push(`## ${title}`, "");
  for (const q of QUESTIONS.filter((item) => item.topic === topic)) {
    number += 1;
    const shift = rotation(number);
    const order = q.options.map((_, k) => (k + shift) % 4);
    lines.push(`**${number}. ${q.question}**`, "");
    order.forEach((optionIndex, k) => lines.push(`- ${letters[k]}. ${q.options[optionIndex]}`));
    const right = letters[order.indexOf(q.answer)];
    lines.push(
      "",
      "<details><summary>Answer</summary>",
      "",
      `**${right}.** ${q.explanation} *(Story: chapter ${q.review.chapter}, step ${q.review.beat}.)*`,
      "",
      "</details>",
      "",
    );
  }
}
lines.push("## Say it out loud", "", "Answer each in plain words in under a minute, then check the points.", "");
for (const p of PROMPTS) {
  lines.push(`**${p.prompt}**`, "", "<details><summary>A good answer covers</summary>", "");
  for (const point of p.points) lines.push(`- ${point}`);
  lines.push("", "</details>", "");
}
const target = new URL("../../docs/quiz.md", import.meta.url);
writeFileSync(target, lines.join("\n"));
console.log(`wrote ${QUESTIONS.length} questions and ${PROMPTS.length} prompts to docs/quiz.md`);
