// Reusable motions for the story's build-ups, so every chapter animates the same way.
// Each one is driven by the Animator it is given, so finish(), stop() and reduced motion
// apply; each sets its starting state at once and leaves no inline style behind when done.

import { FONTS } from "../theme.ts";
import { Animator, C, ease, lerp, reducedMotion, s, set } from "./kit.ts";

type Styled = SVGElement | HTMLElement;

/** Marks an element a move is part-way through; the build-up resets these on Replay. */
export const MOVING = "data-moving";
/** Every inline style a move sets while it runs (each move removes its own when it ends). */
const MOVE_STYLES = ["opacity", "translate", "transition", "transition-property", "stroke-dasharray", "stroke-dashoffset"];

/** Put an element back as it was before any move touched it. */
export function settle(el: Element): void {
  const style = (el as Styled).style;
  if (style) for (const name of MOVE_STYLES) style.removeProperty(name);
  el.removeAttribute(MOVING);
}

const moving = (el: Element, on: boolean): void => {
  if (on) el.setAttribute(MOVING, "");
  else el.removeAttribute(MOVING);
};

/**
 * Draw a line or curve along its length, as if a pen were tracing it.
 *
 * Supported: solid strokes, with any line cap (the dash is pushed one stroke width past the
 * start, so a round or square cap shows no dot before the pen moves), and shapes with a
 * `pathLength` attribute. Limit: a dashed stroke (`stroke-dasharray` set by the beat) is drawn
 * solid while it moves and gets its dashes back when the move ends. With `delay`, the shape stays
 * undrawn that long first (see `delayed`).
 */
export function drawOn(a: Animator, shape: SVGGeometryElement, ms = 900, delay = 0): Promise<void> {
  // dash lengths are measured in pathLength units when the shape declares one
  const declared = Number(shape.getAttribute("pathLength"));
  const length = declared > 0 ? declared : shape.getTotalLength();
  const scale = declared > 0 ? declared / Math.max(1e-9, shape.getTotalLength()) : 1;
  const cap = (parseFloat(getComputedStyle(shape).strokeWidth) || 0) * scale;
  const paint = (t: number) => {
    moving(shape, t < 1);
    if (t >= 1) {
      shape.style.removeProperty("stroke-dasharray");
      shape.style.removeProperty("stroke-dashoffset");
    } else {
      // one dash as long as the shape, then a gap long enough that the next dash (and its cap)
      // never reaches the shape
      shape.style.strokeDasharray = `${length} ${length + 2 * cap + 1}`;
      shape.style.strokeDashoffset = String((length + cap) * (1 - ease(t)));
    }
  };
  return delayed(a, ms, delay, paint);
}

/**
 * Run `paint` over `ms` after holding its first frame for `delay` ms, as one timed run, so
 * finish() still completes it at once (a separate wait would leave it for a later microtask).
 * Lets one step start its moves one after another without awaiting between them.
 */
function delayed(a: Animator, ms: number, delay: number, paint: (t: number) => void): Promise<void> {
  paint(0);
  if (delay <= 0) return a.run(ms, paint);
  const total = delay + ms;
  return a.run(total, (t) => paint(t >= 1 ? 1 : Math.max(0, (t * total - delay) / ms)));
}

/**
 * Fade an element in, optionally sliding it from an offset (dx, dy) to its place; with `delay`,
 * it stays invisible that long first. It fades up to the element's resting opacity (its SVG
 * `opacity` attribute, else 1), never past it.
 */
export function fadeIn(
  a: Animator,
  el: Styled,
  ms = 500,
  options: { dx?: number; dy?: number; delay?: number } = {},
): Promise<void> {
  const dx = options.dx ?? 0;
  const dy = options.dy ?? 0;
  // An inline style beats the `opacity` attribute, so fading to 1 would paint a pale shading
  // (opacity="0.09") solid and then snap it back when the inline style is removed at the end.
  const attr = el.getAttribute("opacity");
  const rest = attr === null || attr.trim() === "" || !Number.isFinite(Number(attr)) ? 1 : Number(attr);
  const paint = (t: number) => {
    if (t >= 1) {
      for (const name of ["opacity", "translate", "transition"]) el.style.removeProperty(name);
      moving(el, false);
      return;
    }
    moving(el, true);
    const p = ease(t);
    el.style.transition = "none"; // this move draws every frame itself
    el.style.opacity = String(p * rest);
    if (dx || dy) el.style.translate = `${dx * (1 - p)}px ${dy * (1 - p)}px`;
  };
  return delayed(a, ms, options.delay ?? 0, paint);
}

/**
 * Slide a tag from `from` to `to` (both in the picture's coordinates). The tag is drawn at
 * `to`, its resting place; it is shown starting at `from` and moving there. With `delay`, it
 * waits at `from` that long first (pair it with a `fadeIn` of the same delay to keep it unseen).
 * An HTML element works too: give `from` and `to` in CSS pixels (e.g. from getBoundingClientRect).
 */
export function travel(
  a: Animator,
  tag: Styled,
  from: [number, number],
  to: [number, number],
  ms = 900,
  delay = 0,
): Promise<void> {
  const paint = (t: number) => {
    if (t >= 1) {
      tag.style.removeProperty("translate");
      tag.style.removeProperty("transition-property");
      moving(tag, false);
      return;
    }
    moving(tag, true);
    const p = ease(t);
    // keep a reveal's fade, but the movement is drawn here frame by frame
    tag.style.transitionProperty = "opacity";
    tag.style.translate = `${(from[0] - to[0]) * (1 - p)}px ${(from[1] - to[1]) * (1 - p)}px`;
  };
  return delayed(a, ms, delay, paint);
}

/**
 * Ease a value from `from` to `to`, handing each value to `set` (a gauge level, a colour mix);
 * with `delay`, it stays at `from` that long first.
 */
export function fillTo(
  a: Animator,
  setValue: (value: number) => void,
  from: number,
  to: number,
  ms = 700,
  delay = 0,
): Promise<void> {
  return delayed(a, ms, delay, (t) => setValue(t >= 1 ? to : lerp(from, to, ease(t))));
}

/** Count a number shown in `el` up (or down) from `from` to `to`. */
export function countUp(
  a: Animator,
  el: Element,
  from: number,
  to: number,
  format: (value: number) => string,
  ms = 700,
): Promise<void> {
  return fillTo(a, (value) => (el.textContent = format(value)), from, to, ms);
}

const TAG_FONT = 13;

/** The width of the pill `numberTag` draws for `text`, so a picture can lay things out around tags. */
export function tagWidth(text: string): number {
  return text.length * TAG_FONT * 0.62 + 20;
}

/** A number in a rounded pill, centred on (x, y): the thing that travels in `travel`. */
export function numberTag(x: number, y: number, text: string, color: string): SVGGElement {
  const size = TAG_FONT;
  const width = tagWidth(text);
  const height = 24;
  return s(
    "g",
    { class: "number-tag" },
    s("rect", {
      x: x - width / 2,
      y: y - height / 2,
      width,
      height,
      rx: height / 2,
      fill: C.panel,
      stroke: color,
      "stroke-opacity": 0.6,
    }),
    s(
      "text",
      { x, y, fill: color, "font-size": size, "font-family": FONTS.mono, "text-anchor": "middle", "dominant-baseline": "central" },
      text,
    ),
  );
}

/** Dots travelling along a path, to show light flowing. Under reduced motion they stay hidden. */
export function flowDots(
  along: SVGGeometryElement,
  color: string,
  count = 3,
): { group: SVGGElement; start(a: Animator): void } {
  const dots = Array.from({ length: count }, () => s("circle", { r: 4, fill: color, opacity: 0 }));
  const group = s("g", { class: "flow-dots", "aria-hidden": "true" }, ...dots);
  const SPEED = 180; // picture units per second
  return {
    group,
    start(a: Animator) {
      if (reducedMotion()) return;
      const length = along.getTotalLength();
      const period = Math.max(0.5, length / SPEED);
      a.loop((seconds) => {
        dots.forEach((dot, k) => {
          const phase = (seconds / period + k / count) % 1;
          const point = along.getPointAtLength(phase * length);
          // fade in and out at the ends so dots do not pop
          const edge = Math.min(1, phase / 0.1, (1 - phase) / 0.1);
          set(dot, { cx: point.x, cy: point.y, opacity: edge });
        });
      });
    },
  };
}
