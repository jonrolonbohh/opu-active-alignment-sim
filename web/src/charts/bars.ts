// Power on each channel right now. A perfect joint reads 1.0 on every bar.

import { canvasFont, THEME } from "../theme.ts";
import { CanvasChart, theme } from "./base.ts";

export class ChannelBars extends CanvasChart {
  private values: number[] = [];
  color: string = THEME.blue;

  setValues(values: number[]): void {
    this.values = values;
    this.redraw();
  }

  protected draw(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    const colors = theme();
    const pad = { left: 30, right: 8, top: 8, bottom: 30 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const yMax = 1.1;
    const sy = (y: number) => pad.top + (1 - Math.max(0, y) / yMax) * plotH;
    ctx.font = canvasFont(11, "mono");
    ctx.fillStyle = colors.muted;
    ctx.strokeStyle = colors.border;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (const t of [0, 0.5, 1]) {
      ctx.globalAlpha = t === 1 ? 0.9 : 0.4;
      ctx.setLineDash(t === 1 ? [4, 4] : []);
      ctx.beginPath();
      ctx.moveTo(pad.left, sy(t));
      ctx.lineTo(pad.left + plotW, sy(t));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.fillText(t.toString(), pad.left - 5, sy(t));
    }
    const n = this.values.length;
    if (n === 0) return;
    const slot = plotW / n;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    this.values.forEach((value, k) => {
      const top = sy(Math.min(value, yMax));
      ctx.fillStyle = value < 0.5 ? THEME.orange : this.color;
      ctx.fillRect(pad.left + k * slot + slot * 0.18, top, slot * 0.64, pad.top + plotH - top);
      ctx.fillStyle = colors.muted;
      ctx.fillText(String(k + 1), pad.left + (k + 0.5) * slot, pad.top + plotH + 4);
    });
    ctx.font = canvasFont(11);
    ctx.fillText("channel", pad.left + plotW / 2, height - 13);
  }
}
