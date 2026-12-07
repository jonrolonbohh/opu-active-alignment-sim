// The self-quiz: multiple-choice questions with explanations, plus prompts to answer out loud.

import { clear, h } from "./dom.ts";
import { PROMPTS, QUESTIONS, TOPIC_SHORT, TOPICS } from "./quiz-data.ts";
import type { Question, TopicId } from "./quiz-data.ts";

type Mode = "story" | "lab" | "quiz";
const STORAGE_KEY = "opu-quiz-best";

/** Deterministic shuffle, so a "new order" is reproducible from its seed. */
function shuffled<T>(items: T[], seed: number): T[] {
  const out = [...items];
  let state = seed >>> 0 || 1;
  for (let k = out.length - 1; k > 0; k--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (k + 1);
    [out[k], out[j]] = [out[j], out[k]];
  }
  return out;
}

function readBest(): number | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === null ? null : Number(stored);
  } catch {
    return null; // storage can be unavailable (private mode); the quiz works without it
  }
}

function writeBest(value: number): void {
  try {
    localStorage.setItem(STORAGE_KEY, String(value));
  } catch {
    // not being able to save a best score is harmless
  }
}

export class Quiz {
  private root: HTMLElement;
  private topic: TopicId | "all" = "all";
  private seed = 1;
  /** question -> whether it was answered correctly */
  private answers = new Map<Question, boolean>();
  private scoreBox = h("div", { class: "score", "data-testid": "score", "aria-live": "polite" });
  private list = h("div");

  constructor(root: HTMLElement, _go: (mode: Mode) => void) {
    this.root = root;
    this.build();
  }

  snapshot(): Record<string, unknown> {
    return {
      questions: this.visible().length,
      answered: this.visible().filter((q) => this.answers.has(q)).length,
      correct: this.visible().filter((q) => this.answers.get(q)).length,
      topic: this.topic,
    };
  }

  dispose(): void {}

  private visible(): Question[] {
    return QUESTIONS.filter((q) => this.topic === "all" || q.topic === this.topic);
  }

  private build(): void {
    clear(this.root);
    const filter = h("div", { class: "segmented", role: "group", "aria-label": "Topic" });
    const choices: [TopicId | "all", string][] = [["all", "All topics"], ...(Object.entries(TOPIC_SHORT) as [TopicId, string][])];
    for (const [id, name] of choices) {
      const pick = h("button", { "aria-pressed": String(id === this.topic) }, name);
      pick.addEventListener("click", () => {
        this.topic = id;
        this.build();
      });
      filter.append(pick);
    }
    const restart = h("button", { class: "btn" }, "Start again in a new order");
    restart.addEventListener("click", () => {
      this.answers.clear();
      this.seed += 1;
      this.build();
      window.scrollTo({ top: 0 });
    });
    this.list = h("div");
    this.root.append(
      h(
        "div",
        { class: "quiz" },
        h("h1", {}, "Check yourself"),
        h(
          "p",
          { class: "lede" },
          `${QUESTIONS.length} questions on the four chapters. Pick an answer to see why it is right or wrong; each one links back to the step of the story that explains it. Then try the “say it out loud” prompts at the bottom: if you can explain it plainly, you know it.`,
        ),
        h("div", { class: "controls" }, filter, restart),
        this.scoreBox,
        this.list,
        this.prompts(),
      ),
    );
    shuffled(this.visible(), this.seed).forEach((question, number) => this.list.append(this.card(question, number)));
    this.updateScore();
  }

  private card(question: Question, number: number): HTMLElement {
    const explain = h("div");
    const options = h("div", { class: "options" });
    // shuffle the options too, so the right answer is not always in the same place
    const order = shuffled(question.options.map((_, k) => k), this.seed * 97 + number * 13 + 5);
    const buttons = order.map((optionIndex) => {
      const option = h("button", { class: "option", "data-correct": String(optionIndex === question.answer) }, question.options[optionIndex]);
      option.addEventListener("click", () => {
        const right = optionIndex === question.answer;
        this.answers.set(question, right);
        for (const other of buttons) {
          other.disabled = true;
          if (other.dataset.correct === "true") other.dataset.state = "right";
        }
        if (!right) option.dataset.state = "wrong";
        const link = h(
          "a",
          { href: `?mode=story&chapter=${question.review.chapter}&beat=${question.review.beat}` },
          `Review: chapter ${question.review.chapter}, step ${question.review.beat}`,
        );
        explain.replaceChildren(
          h("div", { class: "explain" }, h("strong", {}, right ? "Right. " : "Not quite. "), question.explanation, " ", link),
        );
        this.updateScore();
      });
      return option;
    });
    options.append(...buttons);
    return h(
      "div",
      { class: "card question", "data-testid": "question" },
      h("div", { class: "topic" }, `${number + 1} · ${TOPICS[question.topic]}`),
      h("h2", {}, question.question),
      options,
      explain,
    );
  }

  private updateScore(): void {
    const visible = this.visible();
    const answered = visible.filter((q) => this.answers.has(q)).length;
    const correct = visible.filter((q) => this.answers.get(q)).length;
    const fill = h("i");
    fill.style.width = `${(100 * answered) / Math.max(1, visible.length)}%`;
    const parts: (Node | string)[] = [
      h("strong", {}, `${correct} right`),
      ` of ${answered} answered · ${visible.length - answered} to go`,
      h("div", { class: "bar" }, fill),
    ];
    if (answered === visible.length && visible.length > 0) {
      const share = correct / visible.length;
      if (this.topic === "all") {
        const best = readBest();
        if (best === null || correct > best) writeBest(correct);
      }
      const weakest = (Object.keys(TOPICS) as TopicId[])
        .map((id) => {
          const mine = visible.filter((q) => q.topic === id);
          return { id, missed: mine.filter((q) => !this.answers.get(q)).length };
        })
        .filter((entry) => entry.missed > 0)
        .sort((a, b) => b.missed - a.missed)[0];
      parts.push(
        h(
          "span",
          {},
          share === 1
            ? "Every one right. Now try explaining them out loud, below."
            : weakest
              ? `Done: ${Math.round(100 * share)} %. Most misses in “${TOPICS[weakest.id]}”.`
              : `Done: ${Math.round(100 * share)} %.`,
        ),
      );
    } else if (this.topic === "all") {
      const best = readBest();
      if (best !== null) parts.push(h("span", { class: "hint" }, `best so far: ${best} of ${QUESTIONS.length}`));
    }
    this.scoreBox.replaceChildren(...parts);
    this.scoreBox.dataset.value = `${correct}/${answered}/${visible.length}`;
  }

  private prompts(): HTMLElement {
    const section = h(
      "div",
      {},
      h("h1", { style: "margin-top: 28px" }, "Say it out loud"),
      h(
        "p",
        { class: "lede" },
        "Answer each one aloud, in plain words, in under a minute. Then reveal the points a good answer covers.",
      ),
    );
    for (const prompt of PROMPTS.filter((p) => this.topic === "all" || p.topic === this.topic)) {
      const points = h("ul", { hidden: true });
      for (const point of prompt.points) points.append(h("li", {}, point));
      const reveal = h("button", { class: "btn" }, "Show what a good answer covers");
      reveal.addEventListener("click", () => {
        points.hidden = !points.hidden;
        reveal.textContent = points.hidden ? "Show what a good answer covers" : "Hide";
      });
      section.append(
        h("div", { class: "card question" }, h("div", { class: "topic" }, TOPICS[prompt.topic]), h("h2", {}, prompt.prompt), reveal, points),
      );
    }
    return section;
  }
}
