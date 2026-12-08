// Merit against measurement count (or station time), coloured by stage.

import { canvasFont } from "../theme.ts";
import { CanvasChart, OPTIMIZER_COLORS, PHASE_COLORS, theme, tickLabel, ticks } from "./base.ts";

export interface Series {
  name: string;
  x: number[];
  y: number[];
  phase: string[];
}

export class ConvergenceChart extends CanvasChart {
  private main: Series | null = null;
  private others: Series[] = [];
  private cursor = 0;
  xLabel = "measurements";
  limit: number | null = null;

  setSeries(main: Series, others: Series[] = []): void {
    this.main = main;
    this.others = others;
    this.redraw();
  }

  setCursor(index: number): void {
    this.cursor = index;
    this.redraw();
  }

  protected draw(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    const main = this.main;
    if (!main || main.x.length === 0) return;
    const colors = theme();
    const pad = { left: 40, right: 10, top: 8, bottom: 32 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const all = [main, ...this.others];
    const xMax = Math.max(...all.map((s) => s.x[s.x.length - 1]));
    const yMin = Math.min(0, ...all.map((s) => Math.min(...s.y)));
    const yMax = 1.08;
    const sx = (x: number) => pad.left + (x / xMax) * plotW;
    const sy = (y: number) => pad.top + (1 - (y - yMin) / (yMax - yMin)) * plotH;

    // stage bands behind the main series
    let bandStart = 0;
    for (let k = 1; k <= main.x.length; k++) {
      if (k === main.x.length || main.phase[k] !== main.phase[bandStart]) {
        ctx.fillStyle = PHASE_COLORS[main.phase[bandStart]] ?? colors.fg;
        ctx.globalAlpha = 0.1;
        const left = sx(main.x[bandStart]);
        ctx.fillRect(left, pad.top, sx(main.x[Math.min(k, main.x.length - 1)]) - left, plotH);
        bandStart = k;
      }
    }
    ctx.globalAlpha = 1;

    ctx.strokeStyle = colors.border;
    ctx.fillStyle = colors.muted;
    ctx.font = canvasFont(11, "mono");
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (const t of ticks(yMin, 1, 4)) {
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.moveTo(pad.left, sy(t));
      ctx.lineTo(pad.left + plotW, sy(t));
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillText(tickLabel(t), pad.left - 5, sy(t));
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (const t of ticks(0, xMax, 6)) ctx.fillText(tickLabel(t), sx(t), pad.top + plotH + 4);
    ctx.font = canvasFont(11);
    ctx.fillText(this.xLabel, pad.left + plotW / 2, height - 13);

    if (this.limit !== null) {
      ctx.strokeStyle = colors.faint;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(pad.left, sy(this.limit));
      ctx.lineTo(pad.left + plotW, sy(this.limit));
      ctx.stroke();
      ctx.setLineDash([]);
    }

    for (const series of this.others) {
      ctx.strokeStyle = OPTIMIZER_COLORS[series.name] ?? colors.faint;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1;
      ctx.beginPath();
      series.x.forEach((x, k) => (k ? ctx.lineTo(sx(x), sy(series.y[k])) : ctx.moveTo(sx(x), sy(series.y[k]))));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    const last = Math.min(this.cursor, main.x.length - 1);
    ctx.lineWidth = 1.6;
    for (let k = 1; k <= last; k++) {
      ctx.strokeStyle = PHASE_COLORS[main.phase[k]] ?? colors.fg;
      ctx.beginPath();
      ctx.moveTo(sx(main.x[k - 1]), sy(main.y[k - 1]));
      ctx.lineTo(sx(main.x[k]), sy(main.y[k]));
      ctx.stroke();
    }
    if (this.others.length > 0) {
      // legend: which thin line is which search method
      ctx.font = canvasFont(11);
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      [main, ...this.others].forEach((series, row) => {
        const y = pad.top + plotH - 12 - 14 * (this.others.length - row);
        ctx.fillStyle = row === 0 ? colors.fg : (OPTIMIZER_COLORS[series.name] ?? colors.faint);
        ctx.fillText(row === 0 ? `${series.name} (this run)` : series.name, pad.left + plotW - 8, y);
      });
    }
    ctx.fillStyle = colors.fg;
    ctx.beginPath();
    ctx.arc(sx(main.x[last]), sy(main.y[last]), 3.5, 0, 2 * Math.PI);
    ctx.fill();
    ctx.strokeStyle = colors.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(pad.left + 0.5, pad.top + 0.5, plotW, plotH);
  }
}
