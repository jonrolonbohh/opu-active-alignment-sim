// Small heat maps of weight matrices: what was programmed versus what the light experienced.

import { HEAT_RAMP, mix, THEME } from "../theme.ts";
import { CanvasChart, rampColor, theme } from "./base.ts";

export interface MatrixPanel {
  title: string;
  values: number[][] | null;
  /** Colour scale maximum; defaults to the largest value. */
  max?: number;
  /** Use a red scale (for error maps). */
  error?: boolean;
}

export class MatrixView extends CanvasChart {
  private panels: MatrixPanel[] = [];

  setPanels(panels: MatrixPanel[]): void {
    this.panels = panels;
    this.redraw();
  }

  protected draw(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    const colors = theme();
    const count = this.panels.length;
    if (count === 0) return;
    const gap = 12;
    const size = Math.min((width - gap * (count - 1)) / count, height - 22);
    const offset = (width - (size * count + gap * (count - 1))) / 2;
    ctx.font = "11px -apple-system, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    this.panels.forEach((panel, p) => {
      const left = offset + p * (size + gap);
      ctx.fillStyle = colors.muted;
      ctx.fillText(panel.title, left + size / 2, 2);
      const top = 20;
      if (!panel.values) {
        ctx.strokeStyle = colors.border;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(left + 0.5, top + 0.5, size - 1, size - 1);
        ctx.setLineDash([]);
        ctx.fillStyle = colors.faint;
        ctx.textBaseline = "middle";
        ctx.fillText("measured at", left + size / 2, top + size / 2 - 8);
        ctx.fillText("verification", left + size / 2, top + size / 2 + 8);
        ctx.textBaseline = "top";
        return;
      }
      const n = panel.values.length;
      const cell = size / n;
      const max = panel.max ?? Math.max(...panel.values.flat(), 1e-9);
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          const t = Math.min(1, Math.abs(panel.values[r][c]) / max);
          if (panel.error) {
            ctx.fillStyle = mix(HEAT_RAMP[0], THEME.red, t);
          } else {
            const [red, green, blue] = rampColor(t);
            ctx.fillStyle = `rgb(${red},${green},${blue})`;
          }
          ctx.fillRect(left + c * cell, top + r * cell, cell - 1, cell - 1);
        }
      }
    });
  }
}
