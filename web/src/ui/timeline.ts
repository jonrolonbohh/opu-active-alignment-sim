// The Lab's step bar: a real range input drawn over a strip painted in the colour of each
// phase, with the part of the run not yet played dimmed. The pure helpers come first so
// `node --test` can import this file; nothing touches `document` until a Timeline is built.

import { PHASE_NAMES } from "../captions.ts";
import { h } from "../dom.ts";
import { PHASE_COLORS, THEME } from "../theme.ts";

export interface Segment {
  phase: string;
  from: number;
  /** One past the last step of the run of this phase. */
  to: number;
}

/** Runs of equal phase, in order. A phase that returns later is a new segment. */
export function phaseSegments(phases: readonly string[]): Segment[] {
  const segments: Segment[] = [];
  phases.forEach((phase, step) => {
    const last = segments[segments.length - 1];
    if (last && last.phase === phase) last.to = step + 1;
    else segments.push({ phase, from: step, to: step + 1 });
  });
  return segments;
}

/** The stops of a hard-edged `linear-gradient`: each segment is one flat band of colour. */
export function gradientStops(segments: Segment[], total: number, colors: Record<string, string>): string {
  const percent = (step: number) => `${((step / Math.max(1, total)) * 100).toFixed(2)}%`;
  return segments
    .map((segment) => {
      const color = colors[segment.phase] ?? THEME.faint;
      return `${color} ${percent(segment.from)}, ${color} ${percent(segment.to)}`;
    })
    .join(", ");
}

export class Timeline {
  readonly element: HTMLElement;
  /** The real slider: keyboard, drag and screen readers all go through it. */
  readonly input: HTMLInputElement;
  private bar: HTMLElement;
  private dim: HTMLElement;
  private labels: HTMLElement;
  private last = 0;

  constructor(onSeek: (step: number) => void) {
    this.input = h("input", { type: "range", class: "timeline-input", min: 0, max: 0, value: 0, step: 1, "aria-label": "Step" });
    this.input.addEventListener("input", () => onSeek(Number(this.input.value)));
    this.dim = h("i", { class: "timeline-dim" });
    this.bar = h("div", { class: "timeline-bar", "aria-hidden": "true" }, this.dim);
    this.labels = h("div", { class: "timeline-labels", "aria-hidden": "true" });
    new ResizeObserver(() => this.fitLabels()).observe(this.labels);
    this.element = h(
      "div",
      { class: "timeline" },
      h("div", { class: "timeline-track" }, this.bar, this.input),
      this.labels,
    );
  }

  /** Paint the bands and name them; call when a run is loaded. */
  setPhases(phases: readonly string[]): void {
    const segments = phaseSegments(phases);
    this.input.max = String(Math.max(0, phases.length - 1));
    this.last = Math.max(1, phases.length - 1);
    this.bar.style.background = segments.length
      ? `linear-gradient(to right, ${gradientStops(segments, phases.length, PHASE_COLORS)})`
      : THEME.border;
    this.labels.replaceChildren(
      ...segments.map((segment) =>
        h("span", { style: `flex:${segment.to - segment.from} 1 0` }, PHASE_NAMES[segment.phase] ?? segment.phase),
      ),
    );
    this.setPosition(Number(this.input.value));
    this.fitLabels();
  }

  /** A name shows only if it fits its band whole; short phases stay as colour only. */
  private fitLabels(): void {
    const spans = [...this.labels.children] as HTMLElement[];
    for (const span of spans) span.style.visibility = "visible";
    for (const span of spans) {
      if (span.scrollWidth > span.clientWidth) span.style.visibility = "hidden";
    }
  }

  /** Move the handle and dim everything after it. */
  setPosition(step: number): void {
    this.input.value = String(step);
    this.dim.style.left = `${Math.min(100, Math.max(0, (step / this.last) * 100)).toFixed(2)}%`;
  }
}
