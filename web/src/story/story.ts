// Story mode: four short chapters, each a sequence of "beats" (one idea, one picture).

import type { DataIndex } from "../data.ts";
import { clear, h } from "../dom.ts";
import { chapter1 } from "./chapter1.ts";
import { chapter2 } from "./chapter2.ts";
import { chapter3 } from "./chapter3.ts";
import { chapter4 } from "./chapter4.ts";
import { iconBtn } from "../ui/controls.ts";
import { BuildUp } from "./buildup.ts";
import { Animator, button, reducedMotion, rich, tex } from "./kit.ts";

export type Mode = "story" | "lab" | "quiz";

export interface BeatContext {
  index: DataIndex;
  /** Where the picture goes. */
  stage: HTMLElement;
  /** Where sliders and buttons go, just under the picture. */
  controls: HTMLElement;
  /** Animations started here stop automatically when the reader moves on. */
  animator: Animator;
  /** The picture's build-up: declare its steps with `build.step(…)`. */
  build: BuildUp;
  /** Register something to undo when the reader moves on. */
  onLeave(cleanup: () => void): void;
  go(mode: Mode, query?: Record<string, string>): void;
}

export interface Beat {
  title: string;
  /** Paragraphs; **bold** and $maths$ are allowed. */
  text: string[];
  formula?: string;
  takeaway?: string;
  show(context: BeatContext): void | Promise<void>;
}

export interface Chapter {
  title: string;
  subtitle: string;
  beats: Beat[];
}

export const CHAPTERS: Chapter[] = [chapter1, chapter2, chapter3, chapter4];

export class Story {
  private chapter = 0;
  private beat = 0;
  private animator = new Animator();
  private build: BuildUp | null = null;
  private cleanups: (() => void)[] = [];
  private nav = h("nav", { class: "story-chapters", "aria-label": "Chapters" });
  private story = h("div", { class: "story" });
  private index: DataIndex;
  private goTo: (mode: Mode) => void;
  private onKey = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement | null;
    if (target && ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName)) return;
    if (event.key === "ArrowRight") this.step(1);
    if (event.key === "ArrowLeft") this.step(-1);
  };

  constructor(root: HTMLElement, index: DataIndex, params: URLSearchParams, go: (mode: Mode) => void) {
    this.index = index;
    this.goTo = go;
    const chapter = Number(params.get("chapter") ?? "1") - 1;
    const beat = Number(params.get("beat") ?? "1") - 1;
    this.chapter = Number.isInteger(chapter) && CHAPTERS[chapter] ? chapter : 0;
    this.beat = Number.isInteger(beat) && CHAPTERS[this.chapter].beats[beat] ? beat : 0;
    root.append(this.story);
    document.addEventListener("keydown", this.onKey);
    this.render();
  }

  snapshot(): Record<string, unknown> {
    const beats = CHAPTERS[this.chapter].beats.length;
    return {
      chapter: this.chapter + 1,
      beat: this.beat + 1,
      beats,
      chapters: CHAPTERS.length,
      atEnd: this.chapter === CHAPTERS.length - 1 && this.beat === beats - 1,
    };
  }

  dispose(): void {
    document.removeEventListener("keydown", this.onKey);
    this.leaveBeat();
  }

  private leaveBeat(): void {
    this.animator.stop();
    this.build?.dispose();
    this.build = null;
    for (const cleanup of this.cleanups) cleanup();
    this.cleanups = [];
  }

  private step(delta: number): void {
    const beats = CHAPTERS[this.chapter].beats.length;
    let chapter = this.chapter;
    let beat = this.beat + delta;
    if (beat >= beats) {
      if (chapter === CHAPTERS.length - 1) return;
      chapter += 1;
      beat = 0;
    } else if (beat < 0) {
      if (chapter === 0) return;
      chapter -= 1;
      beat = CHAPTERS[chapter].beats.length - 1;
    }
    this.show(chapter, beat);
  }

  private show(chapter: number, beat: number): void {
    this.chapter = chapter;
    this.beat = beat;
    const url = new URL(location.href);
    url.search = "";
    url.searchParams.set("mode", "story");
    url.searchParams.set("chapter", String(chapter + 1));
    url.searchParams.set("beat", String(beat + 1));
    history.replaceState(null, "", url);
    // Rendering replaces the chapter cards and the Back / Next row: keep the keyboard on the
    // same button (by test id, else by its words), or on Next when that one is now disabled or
    // hidden (the new beat's frame Replay is still hidden here: its build-up has not started yet,
    // and with reduced motion it stays hidden).
    const was = document.activeElement;
    const kept = was instanceof HTMLButtonElement && this.story.contains(was) ? { id: was.dataset.testid, text: was.textContent } : null;
    this.render();
    window.scrollTo({ top: 0 });
    if (kept) {
      const buttons = [...this.story.querySelectorAll<HTMLButtonElement>("button")];
      const same = buttons.find((b) => (kept.id ? b.dataset.testid === kept.id : b.textContent === kept.text));
      const target = same && !same.disabled && !same.hidden ? same : buttons.find((b) => b.dataset.testid === "next");
      target?.focus({ preventScroll: true });
    }
  }

  private render(): void {
    this.leaveBeat();
    this.animator = new Animator();
    const chapter = CHAPTERS[this.chapter];
    const beat = chapter.beats[this.beat];

    clear(this.nav);
    CHAPTERS.forEach((item, number) => {
      const current = number === this.chapter;
      const cardDots = h("span", { class: "chapter-dots", "aria-hidden": "true" });
      item.beats.forEach((_, dot) => cardDots.append(h("i", { "data-on": String(current && dot === this.beat) })));
      const entry = h(
        "button",
        { type: "button", class: "chapter-card", "aria-current": String(current), "data-testid": `chapter-${number + 1}` },
        h("span", { class: "chapter-num" }, String(number + 1).padStart(2, "0")),
        h(
          "span",
          { class: "chapter-label" },
          h("span", { class: "chapter-title" }, item.title),
          h("span", { class: "chapter-sub" }, item.subtitle),
          cardDots,
        ),
      );
      entry.addEventListener("click", () => this.show(number, 0));
      this.nav.append(entry);
    });

    const stage = h("div", { class: "stage", "data-testid": "stage" });
    const controls = h("div", { class: "beat-controls" });
    const textBox = h("div", { class: "beat-text" }, h("h2", { "data-testid": "beat-title" }, beat.title));
    const paragraphs = beat.text.map((paragraph) => h("p", {}, ...rich(paragraph)));
    textBox.append(...paragraphs);
    const formula = beat.formula ? h("div", { class: "formula" }, tex(beat.formula, true)) : null;
    const takeaway = beat.takeaway ? h("p", { class: "takeaway" }, ...rich(beat.takeaway)) : null;
    if (formula) textBox.append(formula);
    if (takeaway) textBox.append(takeaway);

    const dots = h("div", { class: "dots", "aria-hidden": "true" });
    chapter.beats.forEach((_, number) => dots.append(h("i", { "data-on": String(number === this.beat) })));
    const first = this.chapter === 0 && this.beat === 0;
    const lastBeat = this.beat === chapter.beats.length - 1;
    const lastChapter = this.chapter === CHAPTERS.length - 1;
    const back = button("← Back", () => this.step(-1));
    back.disabled = first;
    const navRow = h("div", { class: "beat-nav" }, back, dots);
    if (lastBeat && lastChapter) {
      navRow.append(
        button("Take the quiz →", () => this.goTo("quiz"), true),
        button("Open the Lab", () => this.goTo("lab")),
      );
    } else {
      const next = button(lastBeat ? `Next chapter: ${CHAPTERS[this.chapter + 1].title} →` : "Next →", () => this.step(1), true);
      next.dataset.testid = "next";
      navRow.append(next);
    }
    navRow.append(
      h("span", { class: "hint" }, `Chapter ${this.chapter + 1} of ${CHAPTERS.length} · step ${this.beat + 1} of ${chapter.beats.length} · ← → keys work too`),
    );

    const replay = iconBtn("replay", "Replay", () => build.replay());
    replay.classList.add("replay");
    replay.dataset.testid = "replay";
    replay.hidden = true;
    const build = new BuildUp({
      textBox,
      paragraphs,
      outro: [formula, takeaway].filter((element) => element !== null),
      replayButton: replay,
      triggers: [controls, stage],
    });
    this.build = build;
    const split = h(
      "div",
      { class: "story-split" },
      h("section", { class: "story-figure", "aria-label": "Picture" }, h("div", { class: "stage-frame" }, stage, replay), controls),
      textBox,
    );

    // The chapter cards stay put; only the picture, the words and the bottom row are replaced.
    this.story.replaceChildren(this.nav, split, navRow);
    const context: BeatContext = {
      index: this.index,
      stage,
      controls,
      animator: this.animator,
      build,
      onLeave: (cleanup) => this.cleanups.push(cleanup),
      go: (mode, query) => {
        if (query) {
          const url = new URL(location.href);
          url.search = "";
          url.searchParams.set("mode", mode);
          for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
          location.assign(url);
        } else {
          this.goTo(mode);
        }
      },
    };
    // A beat that loads data first would otherwise show its finished picture for a moment and
    // then hide it when the build-up starts: keep the picture out of sight until then. (A
    // synchronous beat settles before the next paint, so nothing changes for it.)
    const settled = () => stage.classList.remove("bu-pending");
    if (!reducedMotion()) stage.classList.add("bu-pending");
    // Only while this beat is still the one on screen: the reader may have moved on already.
    const current = () => this.build === build;
    let shown: void | Promise<void>;
    try {
      shown = beat.show(context);
    } catch (error) {
      shown = Promise.reject(error);
    }
    void Promise.resolve(shown).then(
      () => {
        // If start() throws, still show the picture and the words (finished), then report it.
        try {
          if (current()) build.start();
        } catch (error) {
          if (current()) build.finish();
          throw error;
        } finally {
          settled();
        }
      },
      (error: unknown) => {
        if (current()) build.finish(); // never leave the words dimmed
        settled();
        stage.append(h("div", { class: "error-box" }, `This picture failed to load: ${String(error)}`));
        throw error;
      },
    );
  }
}
