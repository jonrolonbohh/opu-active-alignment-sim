// The story's "build-up": a beat's picture appears in steps, in time with its words.
// A beat declares its steps; this runs the timing, lights the paragraph that explains each
// step, shows the formula and takeaway last, and offers Replay. Using a control, or
// reduced motion, jumps straight to the finished picture.

import { Animator, reducedMotion } from "./kit.ts";
import { MOVING, settle } from "./moves.ts";
import { finishesBuildUp, HOLD_MS, stepStarts, TRIGGER_EVENTS } from "./steps.ts";

export interface Step {
  /** Hidden until this step starts. */
  reveal?: Element[];
  /**
   * The motion of this step. Set your own starting state first (so Replay works) and read live
   * values (so a replay after the sliders moved animates to the current numbers).
   *
   * One stage per play: start every move of the step at once and do not `await` between
   * stages. After `finish()`, code after an `await` only runs a few microtasks later, so the
   * picture would not be complete the moment `finish()` returns. A second stage is a second
   * step on the same paragraph: give it `paragraph` to keep that paragraph lit and use `hold`
   * on both steps to keep the timing (chapter 1 beat 1, steps 3 and 4, is the example).
   */
  play?(a: Animator): void | Promise<void>;
  /** 0-based paragraph to light (default: the step's own position; null lights none). */
  paragraph?: number | null;
  /** Time until the next step (default HOLD_MS). */
  hold?: number;
}

export interface BuildUpParts {
  textBox: HTMLElement;
  paragraphs: HTMLElement[];
  outro: HTMLElement[];
  replayButton: HTMLButtonElement;
  triggers: HTMLElement[];
}

const HIDDEN = "bu-hidden";
const SHOWING = "bu-showing";
const INSTANT = "bu-instant";
/** How long a revealed element keeps its fade-in transition (a little over the 500 ms fade). */
const SHOW_MS = 600;
const TERM_GAP_MS = 120;
const TAKEAWAY_GAP_MS = 500;

export class BuildUp {
  private parts: BuildUpParts;
  private steps: Step[] = [];
  private animator = new Animator();
  private entered: boolean[] = [];
  private outroEntered = false;
  private hidden = new Set<Element>();
  private instantFrame = 0;
  private instantTimer = 0;
  private listening = false;
  private current: "idle" | "playing" | "done" = "idle";
  private onTrigger = (event: Event): void => {
    if (finishesBuildUp(event as Event & { pointerType?: string; key?: string })) this.finish();
  };

  constructor(parts: BuildUpParts) {
    this.parts = parts;
    parts.replayButton.hidden = true;
  }

  get state(): "idle" | "playing" | "done" {
    return this.current;
  }

  /** Declare the next step (call from the beat's show()). */
  step(step: Step): void {
    this.steps.push(step);
  }

  start(): void {
    // A fresh animator first: every callback of an earlier run checks it is still the current
    // one, so nothing left over from that run (even a wait that finish() just resolved) can touch
    // this one, and the finish() below never works with a stopped animator.
    this.animator.stop();
    this.animator = new Animator();
    const a = this.animator;
    this.entered = this.steps.map(() => false);
    this.outroEntered = false;
    if (this.steps.length === 0 || reducedMotion()) {
      this.parts.replayButton.hidden = true;
      this.finish();
      return;
    }
    this.current = "playing";

    // Everything a step reveals, and the outro, starts hidden, without a fade; anything a move
    // was half-way through when the last run stopped starts clean.
    this.instant(() => {
      for (const trigger of this.parts.triggers) trigger.querySelectorAll(`[${MOVING}]`).forEach(settle);
      for (const step of this.steps) for (const element of step.reveal ?? []) this.hide(element, true);
      for (const element of this.outroParts()) this.hide(element, true);
      for (const paragraph of this.parts.paragraphs) delete paragraph.dataset.lit;
      this.parts.textBox.dataset.building = "true";
    });
    this.parts.replayButton.hidden = false;
    this.listen(true);

    const starts = stepStarts(this.steps.map((step) => step.hold ?? HOLD_MS));
    this.steps.forEach((_, k) => {
      void a.wait(starts[k]).then(() => {
        if (this.live(a)) this.enter(k, a);
      });
    });
    void a.wait(starts[this.steps.length]).then(() => {
      if (this.live(a)) void this.enterOutro(a);
    });
  }

  /** Jump to the finished picture at once. Safe to call more than once. */
  finish(): void {
    // After dispose() the animator is stopped and would draw nothing: use a fresh one.
    if (!this.animator.active) this.animator = new Animator();
    const a = this.animator;
    a.finish();
    this.listen(false);
    const wasHidden = this.hidden.size > 0;
    const apply = () => {
      // Steps that have not started yet start now (if the build-up was started at all); with
      // the animator finished, their moves draw their last frame straight away.
      this.entered.forEach((_, k) => this.enter(k, a, false));
      this.outroEntered = true;
      for (const element of [...this.hidden]) this.show(element);
      for (const element of this.allParts()) element.classList.remove(SHOWING);
      for (const paragraph of this.parts.paragraphs) delete paragraph.dataset.lit;
      delete this.parts.textBox.dataset.building;
    };
    // Turn transitions off only if something actually changes, so beats without steps are untouched.
    if (wasHidden) this.instant(apply);
    else apply();
    this.current = "done";
  }

  replay(): void {
    this.dispose();
    this.start();
  }

  dispose(): void {
    this.animator.stop();
    this.listen(false);
    this.endInstant();
  }

  private enter(k: number, a: Animator, light = true): void {
    if (this.entered[k]) return;
    this.entered[k] = true;
    const step = this.steps[k];
    if (light) {
      const lit = step.paragraph === undefined ? k : step.paragraph;
      this.parts.paragraphs.forEach((paragraph, n) => {
        if (n === lit) paragraph.dataset.lit = "true";
        else delete paragraph.dataset.lit;
      });
    }
    for (const element of step.reveal ?? []) this.show(element, a);
    let result: void | Promise<void>;
    try {
      result = step.play?.(a);
    } catch (error) {
      result = Promise.reject(error); // left unhandled on purpose, so the page's error log sees it
    }
    void result;
  }

  /** True while `a` is the current run's animator; callbacks of an older run do nothing. */
  private live(a: Animator): boolean {
    return a === this.animator && a.active;
  }

  private async enterOutro(a: Animator): Promise<void> {
    if (this.outroEntered) return;
    this.outroEntered = true;
    for (const paragraph of this.parts.paragraphs) delete paragraph.dataset.lit;
    delete this.parts.textBox.dataset.building;
    let first = true;
    for (const element of this.parts.outro) {
      if (!first) await a.wait(TAKEAWAY_GAP_MS);
      if (!this.live(a)) return;
      first = false;
      const terms = formulaTerms(element);
      if (terms.length === 0) {
        this.show(element, a);
        continue;
      }
      for (let n = 0; n < terms.length; n++) {
        if (n > 0) await a.wait(TERM_GAP_MS);
        if (!this.live(a)) return;
        this.show(terms[n], a);
      }
    }
    this.listen(false);
    this.current = "done";
  }

  /** The outro, split into the pieces that appear one after another. */
  private outroParts(): Element[] {
    return this.parts.outro.flatMap((element) => {
      const terms = formulaTerms(element);
      return terms.length ? terms : [element];
    });
  }

  private allParts(): Element[] {
    return [...this.steps.flatMap((step) => step.reveal ?? []), ...this.outroParts()];
  }

  private hide(element: Element, reset = false): void {
    if (reset) settle(element);
    element.classList.remove(SHOWING);
    element.classList.add(HIDDEN);
    this.hidden.add(element);
  }

  /** Un-hide; with an animator, fade in and drop the fade's transition once it is done. */
  private show(element: Element, a?: Animator): void {
    this.hidden.delete(element);
    if (!element.classList.contains(HIDDEN)) return;
    element.classList.remove(HIDDEN);
    if (!a) return;
    element.classList.add(SHOWING);
    void a.wait(SHOW_MS).then(() => {
      if (this.live(a)) element.classList.remove(SHOWING);
    });
  }

  /** Make DOM changes with every transition off, so they take effect at once. */
  private instant(change: () => void): void {
    this.endInstant();
    const boxes = this.instantBoxes();
    for (const box of boxes) box.classList.add(INSTANT);
    change();
    // Reading layout applies the new styles now, while transitions are off, so nothing
    // depends on an animation frame arriving (hidden tabs get none).
    void this.parts.textBox.offsetWidth;
    this.instantFrame = requestAnimationFrame(() => this.endInstant());
    this.instantTimer = window.setTimeout(() => this.endInstant(), 100);
  }

  private endInstant(): void {
    cancelAnimationFrame(this.instantFrame);
    clearTimeout(this.instantTimer);
    for (const box of this.instantBoxes()) if (box.classList.contains(INSTANT)) box.classList.remove(INSTANT);
  }

  private instantBoxes(): HTMLElement[] {
    return [this.parts.textBox, ...this.parts.triggers];
  }

  /**
   * While playing, the first use of a control ends the build-up before the control reacts: the
   * listeners sit on the picture and its controls in the capture phase, so they run before the
   * control's own handler. Using means a mouse press, a click or tap, a slider's `input` /
   * `change`, or a key other than Tab and the bare modifiers. A touch `pointerdown` alone does
   * not count, since it may be the start of a scroll (see `finishesBuildUp` in steps.ts).
   */
  private listen(on: boolean): void {
    if (on === this.listening) return;
    this.listening = on;
    for (const trigger of this.parts.triggers) {
      for (const type of TRIGGER_EVENTS) {
        if (on) trigger.addEventListener(type, this.onTrigger, { capture: true });
        else trigger.removeEventListener(type, this.onTrigger, { capture: true });
      }
    }
  }
}

/**
 * A typeset formula's top-level pieces, so its terms can appear one after another.
 * KaTeX names the wrapper `.base` in older versions and `.katex-base` in newer ones;
 * empty spacers and struts are skipped, so every pause shows something.
 */
function formulaTerms(element: Element): Element[] {
  return [...element.querySelectorAll(".katex-html .base > *, .katex-html .katex-base > *")].filter(
    (term) => (term.textContent ?? "").trim() !== "",
  );
}
