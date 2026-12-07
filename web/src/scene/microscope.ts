// The "microscope" inset: the same misalignment drawn at true scale.
// The 3D view exaggerates motion so you can see it; this view does not.

import { cssVar } from "../dom.ts";

export interface MicroscopeSpec {
  /** Radius of the light spot [um]. */
  spotRadius: number;
  /** Radius of the round target mode [um], or half-width of the square pixel. */
  targetSize: number;
  targetShape: "ring" | "square";
  /** Half-width of the window [um]. */
  window: number;
  /** Two places to look at, each with its lever arm from the centre of the part [um]. */
  views: { label: string; leverX: number; leverY: number }[];
}

export class Microscope {
  private canvas = document.createElement("canvas");
  private spec: MicroscopeSpec | null = null;
  private pose: number[] = [0, 0, 0, 0, 0, 0];

  constructor(container: HTMLElement) {
    container.append(this.canvas);
    new ResizeObserver(() => this.draw()).observe(container);
  }

  setSpec(spec: MicroscopeSpec): void {
    this.spec = spec;
    this.draw();
  }

  setPose(pose: number[]): void {
    this.pose = pose;
    this.draw();
  }

  private draw(): void {
    const box = this.canvas.getBoundingClientRect();
    const spec = this.spec;
    if (!spec || box.width === 0) return;
    const ratio = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(box.width * ratio);
    this.canvas.height = Math.round(box.height * ratio);
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, box.width, box.height);
    const [x, y, , , , roll] = this.pose;
    const fg = cssVar("--muted") || "#bccbd6";
    const orange = cssVar("--orange") || "#e7ad78";
    const blue = cssVar("--blue") || "#79bfe1";
    const panel = box.width / spec.views.length;
    const size = Math.min(panel - 12, box.height - 44);
    const scale = size / (2 * spec.window);

    ctx.font = "11px -apple-system, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    spec.views.forEach((view, index) => {
      const cx = panel * (index + 0.5);
      const cy = 18 + size / 2;
      // roll (in mrad) swings points that sit away from the centre
      const dx = x - roll * 1e-3 * view.leverY;
      const dy = y + roll * 1e-3 * view.leverX;
      ctx.save();
      ctx.beginPath();
      ctx.rect(cx - size / 2, cy - size / 2, size, size);
      ctx.strokeStyle = "rgba(132,153,168,0.35)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.clip();
      ctx.strokeStyle = blue;
      ctx.lineWidth = 1.5;
      const target = spec.targetSize * scale;
      if (spec.targetShape === "ring") {
        ctx.beginPath();
        ctx.arc(cx, cy, target, 0, 2 * Math.PI);
        ctx.stroke();
      } else {
        for (let i = -1; i <= 1; i++) {
          for (let j = -1; j <= 1; j++) {
            const pitch = 2 * target / 0.9;
            ctx.globalAlpha = i === 0 && j === 0 ? 1 : 0.35;
            ctx.strokeRect(cx + i * pitch - target, cy + j * pitch - target, 2 * target, 2 * target);
          }
        }
        ctx.globalAlpha = 1;
      }
      const sx = cx + dx * scale;
      const sy = cy - dy * scale;
      const radius = spec.spotRadius * scale;
      const gradient = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius * 1.5);
      gradient.addColorStop(0, "rgba(231,173,120,0.95)");
      gradient.addColorStop(0.67, "rgba(231,173,120,0.35)");
      gradient.addColorStop(1, "rgba(231,173,120,0)");
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(sx, sy, radius * 1.5, 0, 2 * Math.PI);
      ctx.fill();
      ctx.restore();

      const miss = Math.hypot(dx, dy);
      if (Math.abs(dx) > spec.window || Math.abs(dy) > spec.window) {
        // the spot is outside the window: point toward it
        const angle = Math.atan2(-dy, dx);
        const ax = cx + Math.cos(angle) * (size / 2 - 10);
        const ay = cy + Math.sin(angle) * (size / 2 - 10);
        ctx.fillStyle = orange;
        ctx.beginPath();
        ctx.moveTo(ax + Math.cos(angle) * 7, ay + Math.sin(angle) * 7);
        ctx.lineTo(ax + Math.cos(angle + 2.4) * 6, ay + Math.sin(angle + 2.4) * 6);
        ctx.lineTo(ax + Math.cos(angle - 2.4) * 6, ay + Math.sin(angle - 2.4) * 6);
        ctx.fill();
      }
      ctx.fillStyle = fg;
      ctx.fillText(view.label, cx, 12);
      ctx.fillStyle = miss > spec.window ? orange : fg;
      ctx.fillText(`off by ${miss < 10 ? miss.toFixed(2) : miss.toFixed(0)} µm`, cx, cy + size / 2 + 14);
    });
  }
}
