// Small toolkit for the story pages: SVG drawing, sliders, typeset maths and animation.

import katex from "katex";

import { h } from "../dom.ts";
import { elapsedSeconds } from "./playback.ts";

const NS = "http://www.w3.org/2000/svg";
type SvgAttrs = Record<string, string | number | undefined>;

export const C = {
  fg: "#edf3f7",
  muted: "#bccbd6",
  faint: "#8499a8",
  border: "#33495a",
  panel: "#162430",
  bg: "#0c141b",
  blue: "#79bfe1",
  orange: "#e7ad78",
  green: "#a1c999",
  violet: "#c9a8e8",
  red: "#f08a8a",
  yellow: "#f0d98a",
};

/** Create an SVG element. */
export function s<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: SvgAttrs = {},
  ...children: (SVGElement | string)[]
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(NS, tag);
  set(element, attrs);
  element.append(...children);
  return element;
}

export function set(element: SVGElement, attrs: SvgAttrs): void {
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== undefined) element.setAttribute(key, String(value));
  }
}

/** A drawing surface that scales with its container. */
export function drawing(width: number, height: number, label: string): SVGSVGElement {
  return s("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": label });
}

export function label(x: number, y: number, content: string, attrs: SvgAttrs = {}): SVGTextElement {
  return s(
    "text",
    { x, y, fill: C.muted, "font-size": 14, "text-anchor": "middle", "dominant-baseline": "middle", ...attrs },
    content,
  );
}

export function line(x1: number, y1: number, x2: number, y2: number, attrs: SvgAttrs = {}): SVGLineElement {
  return s("line", { x1, y1, x2, y2, stroke: C.faint, "stroke-width": 1.5, ...attrs });
}

/** A straight arrow with a triangular head. */
export function arrow(x1: number, y1: number, x2: number, y2: number, color = C.faint, width = 2): SVGGElement {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const head = 9;
  const bx = x2 - head * Math.cos(angle);
  const by = y2 - head * Math.sin(angle);
  const wing = (sign: number) =>
    `${bx + sign * 4.5 * Math.sin(angle)},${by - sign * 4.5 * Math.cos(angle)}`;
  return s(
    "g",
    {},
    line(x1, y1, bx, by, { stroke: color, "stroke-width": width }),
    s("polygon", { points: `${x2},${y2} ${wing(1)} ${wing(-1)}`, fill: color }),
  );
}

/** An SVG path through sampled points of a function. */
export function curve(points: [number, number][], attrs: SvgAttrs = {}): SVGPathElement {
  const d = points.map(([x, y], k) => `${k ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`).join("");
  return s("path", { d, fill: "none", stroke: C.blue, "stroke-width": 2, ...attrs });
}

export function pathData(points: [number, number][]): string {
  return points.map(([x, y], k) => `${k ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`).join("");
}

/** Typeset a formula. */
export function tex(source: string, display = false): HTMLElement {
  const holder = h("span");
  katex.render(source, holder, { displayMode: display, throwOnError: false });
  return holder;
}

/** Turn "plain **bold**, *italic* and $x^2$ maths" into DOM nodes. */
export function rich(text: string): (Node | string)[] {
  const out: (Node | string)[] = [];
  for (const piece of text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|\$[^$]+\$)/)) {
    if (piece.startsWith("**")) out.push(h("strong", {}, piece.slice(2, -2)));
    else if (piece.startsWith("*") && piece.length > 2) out.push(h("em", {}, piece.slice(1, -1)));
    else if (piece.startsWith("$") && piece.length > 1) out.push(tex(piece.slice(1, -1)));
    else if (piece) out.push(piece);
  }
  return out;
}

export interface SliderOptions {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  format: (value: number) => string;
  onInput: (value: number) => void;
  testid?: string;
}

export interface Slider {
  row: HTMLElement;
  set(value: number): void;
  readonly value: number;
}

/** A labelled slider that reports its value as it moves. */
export function slider(options: SliderOptions): Slider {
  const input = h("input", {
    type: "range",
    min: options.min,
    max: options.max,
    step: options.step,
    value: options.value,
    "aria-label": options.label,
    "data-testid": options.testid,
  });
  const output = h("output", {}, options.format(options.value));
  const update = (notify: boolean) => {
    const value = Number(input.value);
    output.textContent = options.format(value);
    if (notify) options.onInput(value);
  };
  input.addEventListener("input", () => update(true));
  return {
    row: h("div", { class: "slider-row" }, h("label", {}, options.label), input, output),
    set(value: number) {
      input.value = String(value);
      update(true);
    },
    get value() {
      return Number(input.value);
    },
  };
}

export function button(text: string, onClick: () => void, primary = false): HTMLButtonElement {
  const element = h("button", { class: primary ? "btn primary" : "btn" }, text);
  element.addEventListener("click", onClick);
  return element;
}

export const ease = (t: number): number => t * t * (3 - 2 * t);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const reducedMotion = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Runs timed animations and can cancel them all when the page changes. */
export class Animator {
  private frame = 0;
  private timers: number[] = [];
  private stopped = false;

  /** Call `draw(t)` with t going 0 → 1 over `ms`; resolves when finished. */
  run(ms: number, draw: (t: number) => void): Promise<void> {
    return new Promise((resolve) => {
      if (reducedMotion() || ms <= 0) {
        draw(1);
        resolve();
        return;
      }
      const start = performance.now();
      const tick = (now: number) => {
        if (this.stopped) return;
        const t = Math.min(1, Math.max(0, now - start) / ms);
        draw(t);
        if (t < 1) this.frame = requestAnimationFrame(tick);
        else resolve();
      };
      this.frame = requestAnimationFrame(tick);
    });
  }

  wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      if (reducedMotion()) resolve();
      else this.timers.push(window.setTimeout(resolve, ms));
    });
  }

  /** Call `draw(seconds)` every frame until stopped. */
  loop(draw: (seconds: number) => void): void {
    if (reducedMotion()) {
      draw(0);
      return;
    }
    const start = performance.now();
    const tick = (now: number) => {
      if (this.stopped) return;
      draw(elapsedSeconds(now, start));
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  get active(): boolean {
    return !this.stopped;
  }

  stop(): void {
    this.stopped = true;
    cancelAnimationFrame(this.frame);
    for (const timer of this.timers) clearTimeout(timer);
  }
}

/** Simple x/y plot frame inside an SVG: returns scale functions and draws axes. */
export interface PlotFrame {
  group: SVGGElement;
  sx: (x: number) => number;
  sy: (y: number) => number;
}

export function plotFrame(options: {
  x: number;
  y: number;
  width: number;
  height: number;
  xRange: [number, number];
  yRange: [number, number];
  xLabel: string;
  yLabel?: string;
  xTicks: number[];
  yTicks: number[];
  yFormat?: (value: number) => string;
}): PlotFrame {
  const { x, y, width, height, xRange, yRange } = options;
  const sx = (value: number) => x + ((value - xRange[0]) / (xRange[1] - xRange[0])) * width;
  const sy = (value: number) => y + height - ((value - yRange[0]) / (yRange[1] - yRange[0])) * height;
  const group = s("g");
  group.append(s("rect", { x, y, width, height, fill: "none", stroke: C.border }));
  for (const tick of options.xTicks) {
    group.append(label(sx(tick), y + height + 14, String(tick), { "font-size": 11 }));
  }
  for (const tick of options.yTicks) {
    group.append(line(x, sy(tick), x + width, sy(tick), { stroke: C.border, "stroke-width": 0.6 }));
    group.append(
      label(x - 6, sy(tick), (options.yFormat ?? String)(tick), { "font-size": 11, "text-anchor": "end" }),
    );
  }
  group.append(label(x + width / 2, y + height + 32, options.xLabel, { "font-size": 12 }));
  if (options.yLabel) {
    group.append(
      label(x - 40, y + height / 2, options.yLabel, {
        "font-size": 12,
        transform: `rotate(-90 ${x - 40} ${y + height / 2})`,
      }),
    );
  }
  return { group, sx, sy };
}

/** Sample a function into plot coordinates. */
export function sample(
  f: (x: number) => number,
  from: number,
  to: number,
  frame: PlotFrame,
  steps = 120,
): [number, number][] {
  const points: [number, number][] = [];
  for (let k = 0; k <= steps; k++) {
    const x = from + ((to - from) * k) / steps;
    points.push([frame.sx(x), frame.sy(f(x))]);
  }
  return points;
}

/** A row of "name value" readouts under a figure. */
export function readoutRow(): { row: HTMLElement; set(items: [string, string][]): void } {
  const row = h("div", { class: "readouts", "data-testid": "readouts" });
  return {
    row,
    set(items) {
      row.replaceChildren(...items.map(([name, value]) => h("span", {}, `${name} `, h("b", {}, value))));
    },
  };
}
