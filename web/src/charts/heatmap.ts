// The view from above: the true merit over two axes, with the search path drawn on top.

import { canvasFont, THEME, withAlpha } from "../theme.ts";
import type { Landscape, Trace } from "../trace.ts";
import { CanvasChart, PHASE_COLORS, rampColor, theme, tickLabel, ticks } from "./base.ts";

export interface PathPoint {
  x: number;
  y: number;
  phase: string;
  kind: string;
  merit: number;
  simplex?: [number, number][];
}

const UNIT: Record<string, string> = { um: "µm", mrad: "mrad" };
const NAME: Record<string, string> = { x: "x", y: "y", z: "z", rx: "pitch", ry: "yaw", rz: "roll" };

const AXES = ["x_um", "y_um", "z_um", "rx_mrad", "ry_mrad", "rz_mrad"];

/** The true path of the part across a landscape's two axes, one point per trace event. */
export function tracePath(trace: Trace, land: Landscape): PathPoint[] {
  const ia = AXES.indexOf(land.axes[0]);
  const ib = AXES.indexOf(land.axes[1]);
  const placement = trace.header.truth.placement_error;
  return trace.events.map((event) => {
    const q = event.truth?.q_true ?? event.q;
    const simplex = event.aux?.simplex as number[][] | undefined;
    return {
      x: q[ia],
      y: q[ib],
      phase: event.phase,
      kind: event.kind,
      merit: event.merit,
      // simplex corners are stage commands: add the placement error to get true pose
      simplex: simplex?.map((p) => [p[ia] + placement[ia], p[ib] + placement[ib]] as [number, number]),
    };
  });
}

export function axisTitle(axis: string): string {
  const [name, unit] = axis.split("_");
  return `${NAME[name] ?? name} error [${UNIT[unit] ?? unit}]`;
}

const PAD = { left: 46, right: 10, top: 8, bottom: 34 };

export class Heatmap extends CanvasChart {
  private landscape: Landscape | null = null;
  private image: HTMLCanvasElement | null = null;
  private path: PathPoint[] = [];
  private cursor = 0;
  /** Story mode: hide the map and show only what the search has measured. */
  fog = false;

  setLandscape(landscape: Landscape): void {
    this.landscape = landscape;
    const cols = landscape.x.length;
    const rows = landscape.y.length;
    const image = document.createElement("canvas");
    image.width = cols;
    image.height = rows;
    const ctx = image.getContext("2d");
    if (ctx) {
      const pixels = ctx.createImageData(cols, rows);
      let low = Infinity;
      let high = -Infinity;
      for (const row of landscape.z) for (const v of row) (low = Math.min(low, v)), (high = Math.max(high, v));
      low = Math.min(low, 0);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const [red, green, blue] = rampColor((landscape.z[rows - 1 - r][c] - low) / (high - low));
          const k = 4 * (r * cols + c);
          pixels.data[k] = red;
          pixels.data[k + 1] = green;
          pixels.data[k + 2] = blue;
          pixels.data[k + 3] = 255;
        }
      }
      ctx.putImageData(pixels, 0, 0);
    }
    this.image = image;
    this.redraw();
  }

  setPath(path: PathPoint[]): void {
    this.path = path;
    this.redraw();
  }

  setCursor(index: number): void {
    this.cursor = index;
    this.redraw();
  }

  /** Map a mouse position to landscape coordinates and the merit there (null if outside). */
  probeAt(clientX: number, clientY: number): { x: number; y: number; merit: number } | null {
    const land = this.landscape;
    if (!land) return null;
    const box = this.canvas.getBoundingClientRect();
    const plotW = box.width - PAD.left - PAD.right;
    const plotH = box.height - PAD.top - PAD.bottom;
    const fx = (clientX - box.left - PAD.left) / plotW;
    const fy = 1 - (clientY - box.top - PAD.top) / plotH;
    if (fx < 0 || fx > 1 || fy < 0 || fy > 1) return null;
    const column = Math.round(fx * (land.x.length - 1));
    const row = Math.round(fy * (land.y.length - 1));
    return { x: land.x[column], y: land.y[row], merit: land.z[row][column] };
  }

  protected draw(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    const land = this.landscape;
    if (!land || !this.image) return;
    const colors = theme();
    const pad = PAD;
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const [x0, x1] = [land.x[0], land.x[land.x.length - 1]];
    const [y0, y1] = [land.y[0], land.y[land.y.length - 1]];
    const sx = (x: number) => pad.left + ((x - x0) / (x1 - x0)) * plotW;
    const sy = (y: number) => pad.top + (1 - (y - y0) / (y1 - y0)) * plotH;

    ctx.save();
    ctx.beginPath();
    ctx.rect(pad.left, pad.top, plotW, plotH);
    ctx.clip();
    if (this.fog) {
      ctx.fillStyle = colors.bg;
      ctx.fillRect(pad.left, pad.top, plotW, plotH);
    } else {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.image, pad.left, pad.top, plotW, plotH);
    }

    // where perfect alignment is
    if (!this.fog) {
      ctx.strokeStyle = withAlpha(colors.fg, 0.75);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx(0) - 7, sy(0));
      ctx.lineTo(sx(0) + 7, sy(0));
      ctx.moveTo(sx(0), sy(0) - 7);
      ctx.lineTo(sx(0), sy(0) + 7);
      ctx.stroke();
    }

    const shown = this.path.slice(0, this.cursor + 1);
    if (this.fog) {
      for (const p of shown) {
        const [r, g, b] = rampColor(p.merit);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.beginPath();
        ctx.arc(sx(p.x), sy(p.y), 5, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
    // path: one polyline per phase so colours change with the stage
    ctx.lineWidth = 1.4;
    ctx.lineJoin = "round";
    for (let k = 1; k < shown.length; k++) {
      ctx.strokeStyle = PHASE_COLORS[shown[k].phase] ?? colors.fg;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(sx(shown[k - 1].x), sy(shown[k - 1].y));
      ctx.lineTo(sx(shown[k].x), sy(shown[k].y));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    const head = shown[shown.length - 1];
    if (head) {
      if (head.simplex && head.simplex.length > 1) {
        ctx.strokeStyle = THEME.violet;
        ctx.fillStyle = withAlpha(THEME.violet, 0.18);
        ctx.beginPath();
        head.simplex.forEach(([px, py], k) => (k ? ctx.lineTo(sx(px), sy(py)) : ctx.moveTo(sx(px), sy(py))));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = colors.fg;
      ctx.strokeStyle = colors.bg;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(sx(head.x), sy(head.y), 5, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    // axes
    ctx.strokeStyle = colors.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(pad.left + 0.5, pad.top + 0.5, plotW, plotH);
    ctx.fillStyle = colors.muted;
    ctx.font = canvasFont(11, "mono");
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (const t of ticks(x0, x1, 6)) ctx.fillText(tickLabel(t), sx(t), pad.top + plotH + 4);
    ctx.font = canvasFont(11);
    ctx.fillText(axisTitle(land.axes[0]), pad.left + plotW / 2, height - 14);
    ctx.font = canvasFont(11, "mono");
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (const t of ticks(y0, y1, 5)) ctx.fillText(tickLabel(t), pad.left - 5, sy(t));
    ctx.save();
    ctx.translate(11, pad.top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = "center";
    ctx.font = canvasFont(11);
    ctx.fillText(axisTitle(land.axes[1]), 0, 0);
    ctx.restore();
  }
}
