// A canvas that keeps itself sharp on high-DPI screens and redraws when resized.

import { cssVar } from "../dom.ts";

export const PHASE_COLORS: Record<string, string> = {
  coarse: "#e7ad78",
  fine: "#79bfe1",
  polish: "#a1c999",
  tack: "#c9a8e8",
  cure: "#c9a8e8",
  release: "#f0d98a",
  verify: "#edf3f7",
};

export const OPTIMIZER_COLORS: Record<string, string> = {
  "hill-climb": "#e7ad78",
  "gradient-ascent": "#79bfe1",
  "dither-gradient": "#a1c999",
  "nelder-mead": "#c9a8e8",
};

export abstract class CanvasChart {
  readonly canvas: HTMLCanvasElement;
  protected width = 0;
  protected height = 0;

  constructor(container: HTMLElement, heightPx: number) {
    container.classList.add("chart");
    container.style.height = `${heightPx}px`;
    this.canvas = document.createElement("canvas");
    container.append(this.canvas);
    // The observer reports the initial size once construction has finished, which is when
    // subclass fields exist; drawing from inside this constructor would be too early.
    new ResizeObserver(() => this.resize()).observe(container);
  }

  protected abstract draw(ctx: CanvasRenderingContext2D, width: number, height: number): void;

  redraw(): void {
    const ctx = this.canvas.getContext("2d");
    if (!ctx || this.width === 0) return;
    const ratio = window.devicePixelRatio || 1;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    this.draw(ctx, this.width, this.height);
  }

  private resize(): void {
    const box = this.canvas.parentElement?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    const ratio = window.devicePixelRatio || 1;
    this.width = box.width;
    this.height = box.height;
    this.canvas.width = Math.round(box.width * ratio);
    this.canvas.height = Math.round(box.height * ratio);
    this.redraw();
  }
}

export const theme = () => ({
  fg: cssVar("--fg") || "#edf3f7",
  muted: cssVar("--muted") || "#bccbd6",
  faint: cssVar("--faint") || "#8499a8",
  border: cssVar("--border") || "#33495a",
  panel: cssVar("--panel") || "#162430",
});

/** "Nice" tick positions covering [low, high]. */
export function ticks(low: number, high: number, target = 5): number[] {
  const span = high - low;
  if (span <= 0) return [low];
  const raw = span / target;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * magnitude).find((s) => span / s <= target + 1) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(low / step) * step; v <= high + step * 1e-9; v += step) {
    out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  }
  return out;
}

export const tickLabel = (value: number): string =>
  Math.abs(value) >= 100 || Number.isInteger(value) ? value.toFixed(0) : value.toPrecision(2);

// Dark-to-bright ramp for merit maps (one hue, light = more signal).
const RAMP: [number, number, number][] = [
  [14, 24, 33],
  [24, 62, 88],
  [43, 111, 151],
  [121, 191, 225],
  [240, 250, 255],
];

export function rampColor(t: number): [number, number, number] {
  const clamped = Math.min(1, Math.max(0, t)) * (RAMP.length - 1);
  const index = Math.min(RAMP.length - 2, Math.floor(clamped));
  const f = clamped - index;
  const a = RAMP[index];
  const b = RAMP[index + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}
