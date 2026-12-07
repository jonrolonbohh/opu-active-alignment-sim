// Tiny DOM helpers: enough to build the UI without a framework.

type Attrs = Record<string, string | number | boolean | undefined>;
type Child = Node | string | null | undefined | false;

/** Create an element: h("div", {class: "card"}, child, "text"). */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    element.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    element.append(child);
  }
  return element;
}

export function clear(element: Element): void {
  while (element.firstChild) element.firstChild.remove();
}

/** A readout whose value tests can read: <span data-testid=... data-value=...>. */
export function setReadout(element: HTMLElement, value: number | string, text?: string): void {
  element.dataset.value = String(value);
  element.textContent = text ?? String(value);
}

export function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

export const formatNumber = (value: number, digits = 3): string =>
  Number.isFinite(value) ? value.toFixed(digits) : "–";

export const AXIS_LABELS = ["x", "y", "z", "pitch", "yaw", "roll"];
export const AXIS_UNITS = ["µm", "µm", "µm", "mrad", "mrad", "mrad"];
