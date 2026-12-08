// The page's own controls: the look comes from style.css, the behaviour from here.
// Nothing here touches `document` or `window` until a control is built, so other modules
// (and `node --test`) can import this file freely.

import { h } from "../dom.ts";
import { listboxKey } from "./listbox.ts";
import type { ListState } from "./listbox.ts";

export interface Choice<T extends string> {
  value: T;
  text: string;
  hint?: string;
  disabled?: boolean;
  dot?: string;
}

interface ChoiceOptions<T extends string> {
  label: string;
  choices: Choice<T>[];
  value: T;
  onPick(value: T): void;
  testid?: string;
}

type Tone = "orange" | "blue" | "green" | "violet" | "yellow" | "red";

let nextId = 0;
const uid = (prefix: string): string => `${prefix}-${++nextId}`;

const SVG_NS = "http://www.w3.org/2000/svg";

function svg(paths: string[], attrs: Record<string, string>, fill = false): SVGSVGElement {
  const element = document.createElementNS(SVG_NS, "svg");
  element.setAttribute("viewBox", "0 0 24 24");
  element.setAttribute("aria-hidden", "true");
  element.setAttribute("focusable", "false");
  if (!fill) {
    for (const [key, value] of Object.entries({ fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" })) {
      element.setAttribute(key, value);
    }
  } else {
    element.setAttribute("fill", "currentColor");
  }
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
  for (const d of paths) {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    element.append(path);
  }
  return element;
}

const checkIcon = () => svg(["M20 6 9 17l-5-5"], { class: "check", width: "16", height: "16" });

/** A group of buttons in one well; the chosen one is lit. */
export function segmented<T extends string>(o: ChoiceOptions<T>): HTMLElement {
  const group = h("div", { class: "segmented", role: "group", "aria-label": o.label, "data-testid": o.testid });
  for (const choice of o.choices) {
    const button = h(
      "button",
      { type: "button", "aria-pressed": String(choice.value === o.value), "data-option": choice.text, title: choice.hint },
      choice.text,
    );
    button.disabled = choice.disabled === true;
    button.addEventListener("click", () => {
      for (const other of group.querySelectorAll("button")) other.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-pressed", "true");
      o.onPick(choice.value);
    });
    group.append(button);
  }
  return group;
}

/** Stacked rows, one per choice, each with its colour dot. */
export function optionList<T extends string>(o: ChoiceOptions<T>): HTMLElement {
  const group = h("div", { class: "option-list", role: "group", "aria-label": o.label, "data-testid": o.testid });
  for (const choice of o.choices) {
    const dot = h("i", { class: "dot", "aria-hidden": "true" });
    if (choice.dot) dot.style.background = choice.dot;
    const button = h(
      "button",
      { type: "button", class: "opt", "aria-pressed": String(choice.value === o.value), "data-option": choice.text, title: choice.hint },
      dot,
      h("span", { class: "opt-text" }, choice.text),
      checkIcon(),
    );
    button.disabled = choice.disabled === true;
    button.addEventListener("click", () => {
      for (const other of group.querySelectorAll("button")) other.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-pressed", "true");
      o.onPick(choice.value);
    });
    group.append(button);
  }
  return group;
}

/** A drop-down: a two-line button that opens a list of rows. Keys follow listbox.ts. */
export function picker<T extends string>(o: ChoiceOptions<T>): HTMLElement {
  let selected = Math.max(0, o.choices.findIndex((c) => c.value === o.value));
  let state: ListState = { open: false, active: selected };
  const listId = uid("picker-list");

  const nameLine = h("span", { class: "picker-text" });
  const hintLine = h("span", { class: "picker-hint" });
  const button = h(
    "button",
    { type: "button", class: "picker-btn", "aria-haspopup": "listbox", "aria-expanded": "false", "aria-controls": listId, "data-testid": o.testid },
    h("span", { class: "picker-lines" }, nameLine, hintLine),
    svg(["m7 15 5 5 5-5", "m7 9 5-5 5 5"], { class: "chevron", width: "16", height: "16" }),
  );
  const list = h("div", { class: "picker-list", role: "listbox", id: listId, tabindex: -1, "aria-label": o.label, hidden: true });
  const rows = o.choices.map((choice, k) => {
    const row = h(
      "div",
      { class: "picker-row", role: "option", id: `${listId}-${k}`, "aria-selected": "false", "aria-disabled": choice.disabled ? "true" : undefined },
      h("span", { class: "picker-lines" }, h("span", { class: "picker-text" }, choice.text), choice.hint ? h("span", { class: "picker-hint" }, choice.hint) : null),
      checkIcon(),
    );
    row.addEventListener("click", () => choose(k));
    row.addEventListener("mousemove", () => {
      if (state.active !== k) show({ open: true, active: k });
    });
    return row;
  });
  list.append(...rows);
  const wrapper = h("div", { class: "picker" }, button, list);

  const paintButton = () => {
    const choice = o.choices[selected];
    nameLine.textContent = choice.text;
    hintLine.textContent = choice.hint ?? "";
    hintLine.hidden = !choice.hint;
    button.dataset.value = choice.value;
    button.setAttribute("aria-label", `${o.label}: ${choice.text}${choice.hint ? `, ${choice.hint}` : ""}`);
    rows.forEach((row, k) => row.setAttribute("aria-selected", String(k === selected)));
  };

  const onOutside = (event: Event) => {
    if (!wrapper.contains(event.target as Node)) show({ open: false, active: state.active }, false);
  };

  /** Draw a state; `refocus` returns the keyboard to the button when closing. */
  function show(next: ListState, refocus = true): void {
    const wasOpen = state.open;
    state = next;
    list.hidden = !next.open;
    button.setAttribute("aria-expanded", String(next.open));
    rows.forEach((row, k) => row.toggleAttribute("data-active", next.open && k === next.active));
    if (next.open) {
      list.setAttribute("aria-activedescendant", `${listId}-${next.active}`);
      rows[next.active]?.scrollIntoView?.({ block: "nearest" });
      if (!wasOpen) {
        document.addEventListener("pointerdown", onOutside, true);
        list.focus();
      }
    } else if (wasOpen) {
      document.removeEventListener("pointerdown", onOutside, true);
      if (refocus) button.focus();
    }
  }

  function choose(k: number): void {
    if (o.choices[k].disabled) return;
    const changed = k !== selected;
    selected = k;
    paintButton();
    show({ open: false, active: k });
    if (changed) o.onPick(o.choices[k].value);
  }

  const onKey = (event: KeyboardEvent) => {
    const wasOpen = state.open;
    const result = listboxKey(state, event.key, o.choices.length, selected);
    const handled = result.state !== state;
    // Tab keeps its normal job (moving on); everything else the picker uses is its own.
    if (handled && event.key !== "Tab") event.preventDefault();
    if (wasOpen) event.stopPropagation();
    if (handled) show(result.state);
    if (result.pick !== undefined) choose(result.pick);
  };
  button.addEventListener("keydown", onKey);
  list.addEventListener("keydown", onKey);
  // Focus moves to the list on open, so a key press cannot also "click" the button; Space
  // is released on whichever element has focus by then, so swallow that release here.
  wrapper.addEventListener("keyup", (event) => {
    if (event.key === " ") event.preventDefault();
  });
  button.addEventListener("click", () => {
    show(state.open ? { open: false, active: state.active } : { open: true, active: selected });
  });
  list.addEventListener("focusout", (event) => {
    const to = event.relatedTarget as Node | null;
    if (state.open && to && !wrapper.contains(to)) show({ open: false, active: state.active }, false);
  });
  list.addEventListener("pointerdown", (event) => event.preventDefault()); // keep focus on the list

  paintButton();
  return wrapper;
}

/** An on/off switch that is a real checkbox underneath. */
export function toggleSwitch(o: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange(checked: boolean): void;
  testid?: string;
}): { row: HTMLLabelElement; input: HTMLInputElement } {
  const input = h("input", { type: "checkbox", role: "switch", "data-testid": o.testid });
  input.checked = o.checked;
  input.disabled = o.disabled === true;
  input.addEventListener("change", () => o.onChange(input.checked));
  const row = h("label", { class: "switch-row" }, h("span", { class: "switch-label" }, o.label), input, h("span", { class: "switch-track", "aria-hidden": "true" }, h("i")));
  return { row, input };
}

/** A slider with a filled track; the fill is the CSS variable `--fill` (0 to 100 %). */
export function rangeSlider(o: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  tone?: "accent" | "orange" | "blue";
  format(v: number): string;
  onInput(v: number): void;
  testid?: string;
}): { row: HTMLElement; input: HTMLInputElement; set(v: number): void; show(v: number): void; readonly value: number } {
  const id = uid("range");
  const input = h("input", {
    type: "range",
    class: "rng",
    id,
    min: o.min,
    max: o.max,
    step: o.step,
    value: o.value,
    "aria-label": o.label,
    "data-testid": o.testid,
  });
  const output = h("output", { for: id }, o.format(o.value));
  const paint = () => {
    const span = o.max - o.min;
    const share = span > 0 ? ((Number(input.value) - o.min) / span) * 100 : 0;
    input.style.setProperty("--fill", `${Math.min(100, Math.max(0, share))}%`);
    output.textContent = o.format(Number(input.value));
  };
  input.addEventListener("input", () => {
    paint();
    o.onInput(Number(input.value));
  });
  paint();
  const row = h("div", { class: "slider-row", "data-tone": o.tone ?? "accent" }, h("label", { for: id }, o.label), input, output);
  return {
    row,
    input,
    set(v: number) {
      input.value = String(v);
      paint();
      o.onInput(Number(input.value));
    },
    /** Move the thumb and its number only; onInput is not called. */
    show(v: number) {
      input.value = String(v);
      paint();
    },
    get value() {
      return Number(input.value);
    },
  };
}

export function btn(text: string, onClick: () => void, kind: "primary" | "secondary" | "ghost" = "secondary"): HTMLButtonElement {
  const element = h("button", { type: "button", class: `btn ${kind}` }, text);
  element.addEventListener("click", onClick);
  return element;
}

const ICONS = {
  play: { paths: ["M7 4.5v15a1 1 0 0 0 1.5.9l12.5-7.5a1 1 0 0 0 0-1.8L8.5 3.6A1 1 0 0 0 7 4.5z"], fill: true },
  pause: { paths: ["M6.5 4h2a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z", "M15.5 4h2a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z"], fill: true },
  restart: { paths: ["M3 12a9 9 0 1 0 3-6.7L3 8", "M3 3v5h5"], fill: false },
  replay: { paths: ["M3 12a9 9 0 1 0 3-6.7L3 8", "M3 3v5h5"], fill: false },
} as const;

type IconName = "play" | "pause" | "restart" | "replay";

/** Swap an icon button's picture and name (the Play button turns into Pause and back). */
export function setIcon(element: HTMLButtonElement, icon: IconName, label: string): void {
  element.setAttribute("aria-label", label);
  element.title = label;
  element.dataset.icon = icon;
  element.replaceChildren(svg([...ICONS[icon].paths], { width: "18", height: "18" }, ICONS[icon].fill));
}

export function iconBtn(icon: IconName, label: string, onClick: () => void): HTMLButtonElement {
  const element = h("button", { type: "button", class: "icon-btn" });
  setIcon(element, icon, label);
  element.addEventListener("click", onClick);
  return element;
}

/** A tick (green) or cross (red) for a check that passed or failed. */
export function statusIcon(ok: boolean): SVGSVGElement {
  const icon = ok ? svg(["M20 6 9 17l-5-5"], { width: "16", height: "16" }) : svg(["M18 6 6 18", "m6 6 12 12"], { width: "16", height: "16" });
  icon.setAttribute("role", "img");
  icon.setAttribute("aria-label", ok ? "ok" : "fail");
  icon.removeAttribute("aria-hidden");
  return icon;
}

/** A small tinted label: "orange" for input, "blue" for weights, and so on. */
export function chip(text: string, tone?: Tone): HTMLSpanElement {
  return h("span", { class: "tag", "data-tone": tone }, text);
}
