// The self-quiz: multiple-choice questions with explanations, plus prompts to answer out loud.

import { clear, h } from "./dom.ts";
import { btn, statusIcon } from "./ui/controls.ts";
import { progressRing } from "./ui/ring.ts";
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

const SVG_NS = "http://www.w3.org/2000/svg";

/** A small outline icon (drawn with the text colour). */
function icon(paths: string[], size: number): SVGSVGElement {
  const element = document.createElementNS(SVG_NS, "svg");
  for (const [key, value] of Object.entries({
    viewBox: "0 0 24 24", width: String(size), height: String(size), fill: "none", stroke: "currentColor",
    "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", focusable: "false",
  })) element.setAttribute(key, value);
  for (const d of paths) {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    element.append(path);
  }
  return element;
}

const TOPIC_ROWS: [TopicId | "all", string, number][] = [
  ["all", "All topics", QUESTIONS.length],
  ...(Object.entries(TOPIC_SHORT) as [TopicId, string][]).map(
    ([id, name]): [TopicId, string, number] => [id, name, QUESTIONS.filter((q) => q.topic === id).length],
  ),
];

export class Quiz {
  private root: HTMLElement;
  private topic: TopicId | "all" = "all";
  private seed = 1;
  /** question -> whether it was answered correctly */
  private answers = new Map<Question, boolean>();
  /** question -> index (in the data) of the option picked, so a rebuilt card shows its answer */
  private picks = new Map<Question, number>();
  private scoreBox = h("div", { class: "score quiz-progress", "data-testid": "score", "aria-live": "polite" });
  private scoreLines = h("div", { class: "score-lines" });
  private scoreNotes = h("div", { class: "score-notes" });
  private ring = progressRing(92);
  private ringNumber = h("span", { class: "ring-number", "aria-hidden": "true" });
  private topicRows = new Map<TopicId | "all", HTMLButtonElement>();
  private list = h("div", { class: "quiz-list" });
  private prompts = h("div", { class: "quiz-prompts" });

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

  /** Build the page once. A topic change or an answer then only redraws the list and the numbers, so the page does not fade in again. */
  private build(): void {
    clear(this.root);
    this.scoreBox.append(h("div", { class: "ring-wrap" }, this.ring.element, this.ringNumber), this.scoreLines, this.scoreNotes);
    const topics = h("div", { class: "quiz-topics", role: "group", "aria-label": "Topics" });
    for (const [id, name, count] of TOPIC_ROWS) {
      const row = h(
        "button",
        { type: "button", class: "topic-row", "aria-pressed": String(id === this.topic), "data-option": name },
        h("span", { class: "topic-name" }, name),
        h("span", { class: "topic-count" }, String(count)),
      );
      row.addEventListener("click", () => {
        this.topic = id;
        this.render();
      });
      this.topicRows.set(id, row);
      topics.append(row);
    }
    const restart = btn("Start again in a new order", () => {
      this.answers.clear();
      this.picks.clear();
      this.seed += 1;
      this.render();
      window.scrollTo({ top: 0 });
    });
    this.root.append(
      h(
        "div",
        { class: "quiz" },
        h(
          "div",
          { class: "quiz-head" },
          h("h1", {}, "Check yourself"),
          h(
            "p",
            { class: "lede" },
            `${QUESTIONS.length} questions on the four chapters. Pick an answer to see why it is right or wrong; each one links back to the step of the story that explains it. Then try the “say it out loud” prompts at the bottom: if you can explain it plainly, you know it.`,
          ),
        ),
        h(
          "div",
          { class: "quiz-layout" },
          h(
            "aside",
            { class: "quiz-side", "aria-label": "Progress and topics" },
            this.scoreBox,
            h("div", { class: "quiz-topics-field" }, h("span", { class: "quiz-side-label" }, "Topics"), topics),
            restart,
          ),
          h("div", { class: "quiz-main" }, this.list, this.prompts),
        ),
      ),
    );
    this.render();
  }

  private render(): void {
    for (const [id, row] of this.topicRows) row.setAttribute("aria-pressed", String(id === this.topic));
    this.list.replaceChildren(...shuffled(this.visible(), this.seed).map((question, number) => this.card(question, number)));
    this.renderPrompts();
    this.updateScore();
  }

  private card(question: Question, number: number): HTMLElement {
    const explain = h("div", { class: "explain-wrap" });
    const options = h("div", { class: "options" });
    // shuffle the options too, so the right answer is not always in the same place
    const order = shuffled(question.options.map((_, k) => k), this.seed * 97 + number * 13 + 5);
    const buttons = order.map((optionIndex, place) =>
      h(
        "button",
        { type: "button", class: "option", "data-correct": String(optionIndex === question.answer) },
        h("span", { class: "badge", "aria-hidden": "true" }, "ABCD"[place]),
        h("span", { class: "option-text" }, question.options[optionIndex]),
      ),
    );
    /** Lock the card on the picked option and open the explanation. */
    const settle = (picked: number, byUser: boolean) => {
      const right = picked === question.answer;
      buttons.forEach((other, place) => {
        other.disabled = true;
        if (other.dataset.correct === "true") this.mark(other, "right");
        else if (order[place] === picked) this.mark(other, "wrong");
      });
      const link = h(
        "a",
        { href: `?mode=story&chapter=${question.review.chapter}&beat=${question.review.beat}` },
        `Review: chapter ${question.review.chapter}, step ${question.review.beat}`,
      );
      const body = h(
        "div",
        { class: "explain", "data-state": right ? "right" : "wrong", tabindex: -1 },
        h("div", { class: "verdict-label" }, right ? "Right" : "Not quite"),
        h("p", {}, question.explanation),
        link,
      );
      explain.replaceChildren(h("div", { class: "explain-clip" }, body));
      void explain.offsetHeight; // settle the closed state first, so opening it animates
      explain.dataset.open = "true";
      if (byUser) body.focus({ preventScroll: true }); // every option is disabled now: keep keyboard focus alive
    };
    buttons.forEach((option, place) => {
      option.addEventListener("click", () => {
        this.answers.set(question, order[place] === question.answer);
        this.picks.set(question, order[place]);
        settle(order[place], true);
        this.updateScore();
      });
    });
    const earlier = this.picks.get(question);
    if (earlier !== undefined) settle(earlier, false);
    options.append(...buttons);
    return h(
      "section",
      { class: "card question", "data-testid": "question" },
      h("div", { class: "topic" }, h("span", {}, TOPICS[question.topic]), h("span", {}, `${number + 1} / ${this.visible().length}`)),
      h("h2", {}, question.question),
      options,
      explain,
    );
  }

  /** Light an option up as the right answer (green, tick) or the wrong pick (red, cross). */
  private mark(option: HTMLButtonElement, state: "right" | "wrong"): void {
    option.dataset.state = state;
    const mark = statusIcon(state === "right");
    mark.setAttribute("aria-label", state);
    mark.setAttribute("class", "mark");
    option.append(mark);
  }

  private updateScore(): void {
    const visible = this.visible();
    const answered = visible.filter((q) => this.answers.has(q)).length;
    const correct = visible.filter((q) => this.answers.get(q)).length;
    this.ring.set(answered, visible.length, `${answered} of ${visible.length} answered, ${correct} right`);
    this.ringNumber.textContent = String(correct);
    const num = (n: number) => h("span", { class: "num" }, String(n));
    const parts: (Node | string)[] = [
      h("strong", { class: "score-right" }, num(correct), " right"),
      h("div", { class: "score-line" }, "of ", num(answered), " answered"),
      h("div", { class: "score-line faint" }, num(visible.length - answered), " to go"),
    ];
    const notes: Node[] = [];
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
      notes.push(
        h(
          "div",
          { class: "score-note" },
          ...(share === 1
            ? ["Every one right. Now try explaining them out loud, below."]
            : ["Done: ", h("span", { class: "num" }, `${Math.round(100 * share)} %`), weakest ? `. Most misses in “${TOPIC_SHORT[weakest.id]}”.` : "."]),
        ),
      );
    } else if (this.topic === "all") {
      const best = readBest();
      if (best !== null) {
        notes.push(h("div", { class: "score-note" }, "best so far: ", h("span", { class: "num" }, `${best} of ${QUESTIONS.length}`)));
      }
    }
    this.scoreLines.replaceChildren(...parts);
    this.scoreNotes.replaceChildren(...notes);
    this.scoreBox.dataset.value = `${correct}/${answered}/${visible.length}`;
  }

  private renderPrompts(): void {
    const cards: HTMLElement[] = [];
    for (const prompt of PROMPTS.filter((p) => this.topic === "all" || p.topic === this.topic)) {
      const points = h("ul", { class: "prompt-points", hidden: true });
      for (const point of prompt.points) points.append(h("li", {}, h("i", { "aria-hidden": "true" }), point));
      const reveal = h("button", { type: "button", class: "btn" }, "Show what a good answer covers");
      reveal.addEventListener("click", () => {
        points.hidden = !points.hidden;
        reveal.textContent = points.hidden ? "Show what a good answer covers" : "Hide";
      });
      cards.push(
        h(
          "section",
          { class: "card question prompt" },
          h(
            "div",
            { class: "prompt-label" },
            icon(["M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z", "M19 10v2a7 7 0 0 1-14 0v-2", "M12 19v3"], 18),
            h("span", {}, "Say it out loud"),
            h("span", { class: "prompt-topic" }, TOPICS[prompt.topic]),
          ),
          h("h2", {}, prompt.prompt),
          reveal,
          points,
        ),
      );
    }
    this.prompts.replaceChildren(
      ...(cards.length
        ? [h("p", { class: "prompts-intro" }, "Answer each one aloud, in plain words, in under a minute. Then reveal the points a good answer covers."), ...cards]
        : []),
    );
  }
}
