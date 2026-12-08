// Chapter 1: how a grid of pixels turns light into a matrix multiplication,
// and why a misplaced grid means wrong arithmetic.

import { h } from "../dom.ts";
import { FONTS, mix, THEME } from "../theme.ts";
import { arrow, button, C, drawing, ease, label, lerp, line, readoutRow, s, set, slider } from "./kit.ts";
import { countUp, drawOn, fadeIn, fillTo, flowDots, numberTag, travel } from "./moves.ts";
import type { Beat, BeatContext, Chapter } from "./story.ts";

const W = 760;
const H = 340;

/** A light beam drawn as a thick line whose opacity is its brightness. */
function beam(x1: number, y1: number, x2: number, y2: number, width = 14): SVGLineElement {
  return line(x1, y1, x2, y2, { stroke: C.orange, "stroke-width": width, "stroke-linecap": "round", opacity: 1 });
}

function lamp(x: number, y: number, text: string): SVGGElement {
  return s(
    "g",
    {},
    s("circle", { cx: x, cy: y, r: 20, fill: C.orange, opacity: 0.25 }),
    s("circle", { cx: x, cy: y, r: 11, fill: C.orange }),
    label(x, y - 34, text, { "font-size": 13 }),
  );
}

/** Mix the dark panel colour toward blue by t (0..1): how reflective a pixel is. */
function pixelColour(t: number): string {
  return mix(THEME.panel, THEME.blue, t);
}

function gauge(x: number, y: number, height: number, title: string) {
  const fill = s("rect", { x, width: 26, y: y + height, height: 0, fill: C.orange, rx: 2 });
  const value = label(x + 13, y - 12, "", { fill: C.fg, "font-size": 15, "font-weight": 600 });
  const group = s(
    "g",
    {},
    s("rect", { x, y, width: 26, height, fill: "none", stroke: C.border, rx: 2 }),
    fill,
    value,
    label(x + 13, y + height + 16, title, { "font-size": 12 }),
  );
  const level = (fraction: number) => {
    const filled = height * Math.min(1, Math.max(0, fraction));
    set(fill, { y: y + height - filled, height: filled });
  };
  return {
    group,
    fill,
    value,
    level,
    set(fraction: number, text: string) {
      level(fraction);
      value.textContent = text;
    },
  };
}

const dimmer: Beat = {
  title: "Multiplying is just dimming a light",
  text: [
    "Start with one beam of light. How bright it is can be written as a number. Call it $x$.",
    "The beam bounces off one tiny adjustable mirror, a **pixel**. The pixel can be set to reflect more of the light or less. The fraction it reflects is a second number, $w$ (for *weight*).",
    "What leaves the pixel has brightness $w \\times x$. Nobody calculated that. The light just got dimmer, and the dimming **is** the multiplication. Sunglasses do the same thing to sunlight.",
  ],
  formula: "y = w \\times x",
  takeaway: "One pixel = one multiplication, done by the light itself.",
  // step 1 — paragraph 1 — the beam draws in from the lamp; its brightness x slides out of the lamp
  // step 2 — paragraph 2 — the pixel lights up to its weight w; light starts flowing down the beam
  // step 3 — paragraph 3 — the reflected beam draws and w × x travels from the pixel to the detector
  // step 4 — paragraph 3 — the detector fills to w × x and its number counts up
  // outro — formula terms one by one, then the takeaway
  show({ stage, controls, build }: BeatContext) {
    const svg = drawing(W, H, "A beam of light reflecting off one pixel onto a detector");
    const incoming = beam(110, 80, 380, 262);
    const outgoing = beam(380, 262, 650, 80);
    const pixelShape = { x: 320, y: 264, width: 120, height: 26, rx: 4, stroke: C.blue, "stroke-width": 1.5 };
    // the pixel before it is set: a faint outline under the real one, hidden by it once it is shown
    const unsetPixel = s("rect", { ...pixelShape, fill: C.panel, opacity: 0.3 });
    const pixel = s("rect", pixelShape);
    const meter = gauge(672, 60, 150, "detector");
    set(meter.value, { "font-family": FONTS.mono });
    const mono = { "font-size": 15, "font-family": FONTS.mono };
    const xText = label(190, 190, "", { fill: C.orange, ...mono });
    const wText = label(380, 310, "", { fill: C.blue, ...mono });
    const dots = flowDots(incoming, mix(THEME.orange, THEME.fg, 0.6));
    const lampAt: [number, number] = [110, 80];
    const xAt: [number, number] = [190, 190];
    const pixelAt: [number, number] = [380, 236];
    const tagAt: [number, number] = [585, 196];
    const product = numberTag(tagAt[0], tagAt[1], "0.50 × 0.80", C.muted);
    const productText = product.querySelector("text")!;
    svg.append(incoming, outgoing, dots.group, lamp(110, 80, "light in"), unsetPixel, pixel, xText, wText, product, meter.group);
    stage.append(svg);
    const readouts = readoutRow();
    let x = 0.8;
    let w = 0.5;
    const update = () => {
      set(incoming, { opacity: 0.08 + 0.92 * x });
      set(outgoing, { opacity: 0.08 + 0.92 * x * w });
      set(dots.group, { opacity: 0.3 + 0.7 * x });
      set(pixel, { fill: pixelColour(w) });
      xText.textContent = `x = ${x.toFixed(2)}`;
      wText.textContent = `pixel reflects w = ${w.toFixed(2)}`;
      productText.replaceChildren(
        s("tspan", { fill: C.blue }, w.toFixed(2)),
        " × ",
        s("tspan", { fill: C.orange }, x.toFixed(2)),
      );
      meter.set(x * w, (x * w).toFixed(2));
      readouts.set([["y = w × x =", `${w.toFixed(2)} × ${x.toFixed(2)} = ${(w * x).toFixed(2)}`]]);
    };
    controls.append(
      slider({ label: "input brightness x", tone: "orange", min: 0, max: 1, step: 0.01, value: x, format: (v) => v.toFixed(2), onInput: (v) => ((x = v), update()), testid: "slider-x" }).row,
      slider({ label: "pixel weight w", tone: "blue", min: 0, max: 1, step: 0.01, value: w, format: (v) => v.toFixed(2), onInput: (v) => ((w = v), update()) }).row,
      readouts.row,
    );
    update();

    build.step({
      hold: 2100,
      reveal: [incoming, xText],
      play: (a) => {
        void drawOn(a, incoming);
        void travel(a, xText, lampAt, xAt);
      },
    });
    build.step({
      reveal: [pixel, wText, dots.group],
      play: (a) => {
        void fillTo(a, (v) => set(pixel, { fill: pixelColour(v) }), 0, w);
        void fadeIn(a, wText, 500, { dy: 8 });
        dots.start(a);
      },
    });
    // Step 3 is two engine steps on the same paragraph, so every play is a single stage and
    // the picture is complete the moment the build-up is finished (5.2 s + 0.9 s + 1.3 s = 7.4 s).
    build.step({
      hold: 900,
      reveal: [outgoing, product],
      play: (a) => {
        void drawOn(a, outgoing);
        void travel(a, product, pixelAt, tagAt);
      },
    });
    build.step({
      paragraph: 2,
      hold: 1300,
      reveal: [meter.fill, meter.value],
      play: (a) => {
        void fillTo(a, meter.level, 0, w * x);
        void countUp(a, meter.value, 0, w * x, (v) => v.toFixed(2));
      },
    });
  },
};

const adding: Beat = {
  title: "Adding is just catching two beams in one bucket",
  text: [
    "Now take two beams and two pixels. Each pixel dims its own beam, exactly as before.",
    "Then steer both reflections onto **one** light detector. A detector cannot tell beams apart. It reports the total light that lands on it, like one bucket under two taps.",
    "So the detector reads a **weighted sum**: each input times its own weight, added together.",
  ],
  formula: "y = w_1 x_1 + w_2 x_2",
  takeaway: "Multiply by dimming. Add by collecting. That is the whole trick.",
  show({ stage, controls }: BeatContext) {
    const svg = drawing(W, H, "Two beams reflecting off two pixels onto one detector");
    const weights = [0.5, 0.25];
    const lamps: [number, number][] = [[90, 70], [90, 170]];
    const pixels: [number, number][] = [[300, 270], [450, 270]];
    const incoming = lamps.map(([lx, ly], k) => beam(lx, ly, pixels[k][0], pixels[k][1] - 6, 12));
    const outgoing = pixels.map(([px, py]) => beam(px, py - 6, 668, 150, 12));
    const meter = gauge(672, 60, 150, "one detector");
    svg.append(...incoming, ...outgoing);
    lamps.forEach(([lx, ly], k) => svg.append(lamp(lx, ly, `input ${k + 1}`)));
    pixels.forEach(([px, py], k) => {
      svg.append(s("rect", { x: px - 50, y: py, width: 100, height: 24, rx: 4, fill: pixelColour(weights[k] * 1.6), stroke: C.blue }));
      svg.append(label(px, py + 44, `weight ${weights[k]}`, { fill: C.blue }));
    });
    svg.append(meter.group);
    stage.append(svg);
    const readouts = readoutRow();
    const x = [0.8, 0.6];
    const update = () => {
      x.forEach((value, k) => {
        set(incoming[k], { opacity: 0.08 + 0.92 * value });
        set(outgoing[k], { opacity: 0.08 + 0.92 * value * weights[k] * 1.6 });
      });
      const y = weights[0] * x[0] + weights[1] * x[1];
      meter.set(y / 0.75, y.toFixed(2));
      readouts.set([["y =", `0.5 × ${x[0].toFixed(2)} + 0.25 × ${x[1].toFixed(2)} = ${y.toFixed(2)}`]]);
    };
    controls.append(
      slider({ label: "input 1", min: 0, max: 1, step: 0.01, value: x[0], format: (v) => v.toFixed(2), onInput: (v) => ((x[0] = v), update()), testid: "slider-x" }).row,
      slider({ label: "input 2", min: 0, max: 1, step: 0.01, value: x[1], format: (v) => v.toFixed(2), onInput: (v) => ((x[1] = v), update()) }).row,
      readouts.row,
    );
    update();
  },
};

const GRID = { x: 290, y: 100, cell: 92 };
const WEIGHTS = [
  [1, 2],
  [3, 4],
];
const INPUTS = [5, 6];

const grid: Beat = {
  title: "A grid of pixels does a whole table of sums at once",
  text: [
    "Arrange pixels in a grid. Each **column** is lit by one input. Each **row** is collected onto one detector.",
    "Here the inputs are 5 and 6 and the four pixels hold 1, 2, 3 and 4. The top row gives $1\\times5 + 2\\times6 = 17$. The bottom row gives $3\\times5 + 4\\times6 = 39$. Both answers arrive at the same instant.",
    "The grid of weights is called a **matrix** $W$. The list of inputs is a **vector** $x$. The whole operation is a **matrix multiplication**, and it is the one sum that AI models repeat billions of times. An optical processor does it by shining light at a grid.",
  ],
  formula: "\\begin{bmatrix}1 & 2\\\\ 3 & 4\\end{bmatrix}\\begin{bmatrix}5\\\\ 6\\end{bmatrix}=\\begin{bmatrix}17\\\\ 39\\end{bmatrix}",
  takeaway: "The pixel grid **is** the matrix. Reprogram the pixels and you change the maths.",
  show({ stage, controls, animator }: BeatContext) {
    const svg = drawing(W, H, "Two inputs light a two by two grid of pixels; each row is summed");
    const { x: gx, y: gy, cell } = GRID;
    const drops: SVGLineElement[] = [];
    const products: SVGTextElement[] = [];
    const collectors: SVGLineElement[] = [];
    const sums: SVGTextElement[] = [];
    INPUTS.forEach((value, c) => {
      const cx = gx + cell * (c + 0.5);
      svg.append(s("circle", { cx, cy: 42, r: 18, fill: C.orange }));
      svg.append(label(cx, 42, String(value), { fill: C.bg, "font-weight": 700, "font-size": 16 }));
      svg.append(label(cx, 14, `input ${c + 1}`, { "font-size": 12 }));
      const drop = line(cx, 62, cx, 62, { stroke: C.orange, "stroke-width": 8, opacity: 0.55, "stroke-linecap": "round" });
      drops.push(drop);
      svg.append(drop);
    });
    WEIGHTS.forEach((row, r) => {
      row.forEach((weight, c) => {
        const x = gx + cell * c;
        const y = gy + cell * r;
        svg.append(s("rect", { x: x + 5, y: y + 5, width: cell - 10, height: cell - 10, rx: 6, fill: pixelColour(weight / 5), stroke: C.blue, opacity: 0.92 }));
        svg.append(label(x + cell / 2, y + 30, `× ${weight}`, { fill: C.fg, "font-size": 18, "font-weight": 600 }));
        const product = label(x + cell / 2, y + 62, `= ${weight * INPUTS[c]}`, { fill: C.orange, "font-size": 16, opacity: 0 });
        products.push(product);
        svg.append(product);
      });
      const y = gy + cell * (r + 0.5);
      const collector = line(gx + 2 * cell + 6, y, gx + 2 * cell + 6, y, { stroke: C.green, "stroke-width": 6, opacity: 0.7, "stroke-linecap": "round" });
      collectors.push(collector);
      const total = row[0] * INPUTS[0] + row[1] * INPUTS[1];
      const sum = label(gx + 2 * cell + 150, y, `${row[0] * INPUTS[0]} + ${row[1] * INPUTS[1]} = ${total}`, { fill: C.green, "font-size": 18, "font-weight": 600, opacity: 0 });
      sums.push(sum);
      svg.append(collector, sum);
      svg.append(label(gx - 60, y, `row ${r + 1}`, { "font-size": 12 }));
    });
    stage.append(svg);

    const play = async () => {
      for (const p of [...products, ...sums]) set(p, { opacity: 0 });
      for (const c of collectors) set(c, { x2: c.getAttribute("x1") ?? 0 });
      await animator.run(900, (t) => drops.forEach((d) => set(d, { y2: lerp(62, GRID.y + 2 * GRID.cell - 8, ease(t)) })));
      await animator.run(600, (t) => products.forEach((p) => set(p, { opacity: t })));
      await animator.run(800, (t) => collectors.forEach((c) => set(c, { x2: lerp(gx + 2 * cell + 6, gx + 2 * cell + 70, ease(t)) })));
      await animator.run(500, (t) => sums.forEach((sum) => set(sum, { opacity: t })));
    };
    controls.append(h("div", { class: "slider-row" }, button("Replay", () => void play())));
    void play();
  },
};

/** The toy model of the course: a fraction d of each row's light lands on the other row. */
export function toyOutputs(d: number): [number, number] {
  const gain = 1 + 0.5 * d;
  const ideal = [17, 39];
  return [gain * ((1 - d) * ideal[0] + d * ideal[1]), gain * (d * ideal[0] + (1 - d) * ideal[1])];
}

const nudge: Beat = {
  title: "Now let the light land in the wrong place",
  text: [
    "Everything so far assumed each beam lands exactly on its own pixel. Suppose the grid is nudged, so a fraction $d$ of the light meant for one row lands on the other row instead.",
    "That stray light gets multiplied by the **wrong number** and is then added in as if nothing had happened.",
    "Slide $d$ up. The chip still glows. The detectors still give confident readings. They are simply the answers to a **different question**: at $d = 0.10$ you get 20.16 and 38.64 instead of 17 and 39.",
  ],
  formula: "W_{\\text{eff}} = g\\,C\\,W,\\qquad C=\\begin{bmatrix}1-d & d\\\\ d & 1-d\\end{bmatrix},\\quad g = 1+0.5\\,d",
  takeaway: "For a camera, misalignment means a dimmer picture. For an optical processor it means **wrong arithmetic**. Alignment is a correctness problem.",
  show({ stage, controls }: BeatContext) {
    const svg = drawing(W, H, "Light meant for one row partly landing on the other row");
    const rows = [95, 235];
    const own: SVGLineElement[] = [];
    const stray: SVGLineElement[] = [];
    const bars: SVGRectElement[] = [];
    const values: SVGTextElement[] = [];
    rows.forEach((y, r) => {
      svg.append(s("rect", { x: 30, y: y - 30, width: 150, height: 60, rx: 8, fill: C.panel, stroke: C.orange }));
      svg.append(label(105, y - 8, `light meant for`, { "font-size": 12 }));
      svg.append(label(105, y + 11, `row ${r + 1}`, { fill: C.orange, "font-weight": 600 }));
      svg.append(s("rect", { x: 330, y: y - 30, width: 150, height: 60, rx: 8, fill: pixelColour(r ? 0.75 : 0.35), stroke: C.blue }));
      svg.append(label(405, y - 8, `row ${r + 1} pixels`, { fill: C.fg, "font-size": 12 }));
      svg.append(label(405, y + 12, r ? "[ 3   4 ]" : "[ 1   2 ]", { fill: C.fg, "font-weight": 600, "font-size": 16 }));
      const straight = line(180, y, 330, y, { stroke: C.orange, "stroke-linecap": "butt" });
      const crossing = line(180, y, 330, rows[1 - r], { stroke: C.red, "stroke-linecap": "butt" });
      own.push(straight);
      stray.push(crossing);
      svg.append(crossing, straight);
      // answer bars: outline = correct answer, fill = what the detector reads
      const scale = 3.2;
      const correct = [17, 39][r];
      svg.append(line(520 + correct * scale, y - 26, 520 + correct * scale, y + 26, { stroke: C.green, "stroke-width": 2, "stroke-dasharray": "4 3" }));
      svg.append(label(520 + correct * scale, y - 36, `should be ${correct}`, { fill: C.green, "font-size": 12 }));
      const bar = s("rect", { x: 520, y: y - 14, width: 0, height: 28, fill: C.orange, rx: 3 });
      const value = label(520, y + 30, "", { fill: C.fg, "font-size": 14, "text-anchor": "start" });
      bars.push(bar);
      values.push(value);
      svg.append(bar, value);
    });
    stage.append(svg);
    const readouts = readoutRow();
    const update = (d: number) => {
      const out = toyOutputs(d);
      own.forEach((l) => set(l, { "stroke-width": 2 + 22 * (1 - d) }));
      stray.forEach((l) => set(l, { "stroke-width": Math.max(0.01, 22 * d), opacity: d > 0 ? 0.9 : 0 }));
      out.forEach((value, r) => {
        set(bars[r], { width: value * 3.2 });
        values[r].textContent = `detector reads ${value.toFixed(2)}`;
      });
      readouts.set([
        ["stray fraction d =", d.toFixed(2)],
        ["answers:", `${out[0].toFixed(2)}, ${out[1].toFixed(2)}`],
        ["error:", `${(out[0] - 17 >= 0 ? "+" : "") + (out[0] - 17).toFixed(2)}, ${(out[1] - 39 >= 0 ? "+" : "") + (out[1] - 39).toFixed(2)}`],
      ]);
    };
    controls.append(
      slider({ label: "stray fraction d", min: 0, max: 0.3, step: 0.01, value: 0.1, format: (v) => v.toFixed(2), onInput: update, testid: "slider-x" }).row,
      readouts.row,
    );
    update(0.1);
  },
};

const kernel: Beat = {
  title: "The same thing on a real-sized grid",
  text: [
    "Here is an 8 × 8 grid: 64 weights, 8 inputs, 8 answers. Each spot of light is a soft-edged blob about 7 µm across, landing on a pixel 10 µm wide. (A human hair is about 70 µm.)",
    "Slide the grid sideways. Light spills onto neighbouring pixels, the weights the light actually *experiences* get blurred, and the answers drift away from the right ones.",
    "The detectors can tell 16 brightness levels apart. Call one level a **step**. An answer counts as correct if it is within **half a step** of the truth. Here the raw answers are judged, with no recalibration. Watch how little shift that allows. (The final test in chapter 4 is a little kinder: it first corrects the overall brightness, as a real system would, then applies the same half-step rule.)",
    "At exactly 10 µm, one whole pixel over, every spot is neatly centred on a pixel again. Bright, tidy, and completely wrong. Remember this trap. It returns in chapter 3.",
  ],
  takeaway: "Sub-micron alignment is not perfectionism. Here the whole error budget is spent after about 2 µm of shift.",
  show({ stage, controls, index }: BeatContext) {
    const sweep = index.kernel_sweep;
    const n = sweep.w_ref.length;
    const svg = drawing(W, H, "Programmed weights, experienced weights and the eight answers");
    const cell = 22;
    const matrix = (x0: number, title: string) => {
      const cells: SVGRectElement[] = [];
      svg.append(label(x0 + (n * cell) / 2, 96, title, { "font-size": 12 }));
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          const rect = s("rect", { x: x0 + c * cell, y: 110 + r * cell, width: cell - 1.5, height: cell - 1.5, rx: 2 });
          cells.push(rect);
          svg.append(rect);
        }
      }
      return (values: number[][]) => values.flat().forEach((v, k) => set(cells[k], { fill: pixelColour(v) }));
    };
    matrix(26, "weights programmed")(sweep.w_ref);
    const showExperienced = matrix(232, "weights the light experiences");

    // what the slider physically does: a spot sliding across three pixels
    const px = 46;
    const stripX = 26 + (n * cell - 3 * px) / 2;
    for (let k = 0; k < 3; k++) {
      svg.append(s("rect", { x: stripX + k * px + 2, y: 14, width: px - 4, height: px - 4, rx: 3, fill: C.panel, stroke: C.blue }));
    }
    const spot = s("circle", { cy: 14 + (px - 4) / 2, r: 3.5 * (px / 10), fill: C.orange, opacity: 0.75 });
    svg.append(spot, label(stripX + 3 * px + 70, 36, "one spot on its pixel", { "font-size": 12 }));

    // answers: outline = correct, fill = measured
    const barX = 470;
    const barW = 26;
    const top = 110;
    const height = n * cell;
    const peak = Math.max(...sweep.ideal) * 1.12;
    const sy = (value: number) => top + height - (value / peak) * height;
    svg.append(label(barX + (n * (barW + 8)) / 2, 96, "the 8 answers (outline = correct)", { "font-size": 12 }));
    const fills: SVGRectElement[] = [];
    sweep.ideal.forEach((value, k) => {
      const x = barX + k * (barW + 8);
      const fill = s("rect", { x, width: barW, y: sy(0), height: 0, rx: 2 });
      fills.push(fill);
      svg.append(fill);
      // band of half a step either side of the right answer
      svg.append(s("rect", { x: x - 2, width: barW + 4, y: sy(value + sweep.lsb / 2), height: sy(value - sweep.lsb / 2) - sy(value + sweep.lsb / 2), fill: "none", stroke: C.green, "stroke-width": 1.2 }));
      svg.append(label(x + barW / 2, top + height + 14, String(k + 1), { "font-size": 11 }));
    });
    svg.append(label(barX + (n * (barW + 8)) / 2, top + height + 34, "green boxes: within half a step of correct", { "font-size": 11, fill: C.green }));
    stage.append(svg);

    const readouts = readoutRow();
    const update = (k: number) => {
      const shift = sweep.x_um[k];
      showExperienced(sweep.w_eff[k]);
      set(spot, { cx: stripX + 1.5 * px + (shift / 10) * px });
      let worst = 0;
      sweep.output[k].forEach((value, i) => {
        const error = Math.abs(value - sweep.ideal[i]) / sweep.lsb;
        worst = Math.max(worst, error);
        set(fills[i], { y: sy(value), height: sy(0) - sy(value), fill: error <= 0.5 ? C.orange : C.red });
      });
      readouts.set([
        ["shift", `${shift.toFixed(1)} µm`],
        ["worst answer is off by", `${worst.toFixed(2)} steps`],
        ["verdict", worst <= 0.5 ? "correct (within half a step)" : "WRONG ANSWERS"],
      ]);
    };
    controls.append(
      slider({ label: "sideways shift", min: 0, max: sweep.x_um.length - 1, step: 1, value: 0, format: (v) => `${sweep.x_um[v].toFixed(1)} µm`, onInput: update, testid: "slider-x" }).row,
      readouts.row,
    );
    update(0);
  },
};

const BLOCKS = [
  ["Digital", "memory"],
  ["Transmit", "chip"],
  ["Fan-out", "optics"],
  ["Metasurface", "(pixel grid)"],
  ["Fan-in", "optics"],
  ["Receive", "chip"],
  ["Digital", "output"],
];

const lightPath: Beat = {
  title: "Where alignment happens in the machine",
  text: [
    "Zoom out. Numbers leave digital memory and become light on a **transmit chip**. The light is **fanned out** across the pixel grid (the **metasurface**), bounces off it, is **fanned in** onto detectors on a **receive chip**, and becomes numbers again.",
    "Every place where light jumps from one part to the next is a joint that must be lined up, and then glued so it stays lined up. Doing that while watching the light itself, instead of trusting a ruler, is called **active alignment**.",
    "The rest of this story follows two such joints: optical fibres into a chip, and light spots onto the metasurface pixels. One caution: the real product's internal dimensions are not public, so every number here is a labelled assumption (see PROVENANCE.md in the repository).",
  ],
  takeaway: "Active alignment in one line: move the part, watch the light, stop at the best spot, glue it, then check it still computes.",
  show({ stage, controls, go }: BeatContext) {
    const svg = drawing(W, 250, "The light path through the processor, with the aligned joints marked");
    const boxW = 92;
    const gap = 16;
    const y = 70;
    BLOCKS.forEach(([a, b], k) => {
      const x = 4 + k * (boxW + gap);
      const optical = k > 0 && k < 6;
      svg.append(s("rect", { x, y, width: boxW, height: 62, rx: 8, fill: C.panel, stroke: optical ? C.blue : C.border }));
      svg.append(label(x + boxW / 2, y + 22, a, { fill: C.fg, "font-size": 13, "font-weight": 600 }));
      svg.append(label(x + boxW / 2, y + 42, b, { "font-size": 12 }));
      if (k < BLOCKS.length - 1) svg.append(arrow(x + boxW + 1, y + 31, x + boxW + gap - 1, y + 31, optical && k < 5 ? C.orange : C.faint));
    });
    // joints that are actively aligned
    const joints: [number, string][] = [
      [1, "fibres → chip"],
      [3, "spots → pixels"],
      [5, "light → detectors"],
    ];
    for (const [k, text] of joints) {
      const x = 4 + k * (boxW + gap) - gap / 2;
      svg.append(s("polygon", { points: `${x},${y + 19} ${x + 12},${y + 31} ${x},${y + 43} ${x - 12},${y + 31}`, fill: C.orange }));
      svg.append(line(x, y + 44, x, y + 96, { stroke: C.orange, "stroke-dasharray": "3 3" }));
      svg.append(label(x, y + 110, "aligned joint", { fill: C.orange, "font-size": 12 }));
      svg.append(label(x, y + 128, text, { "font-size": 12 }));
    }
    svg.append(label(4, 30, "numbers in", { "font-size": 12, "text-anchor": "start" }));
    svg.append(label(756, 30, "numbers out", { "font-size": 12, "text-anchor": "end" }));
    svg.append(label(380, 30, "light does the multiplying here", { fill: C.blue, "font-size": 12 }));
    stage.append(svg);
    controls.append(
      h(
        "div",
        { class: "slider-row" },
        button("See the fibre joint in the Lab", () => go("lab", { scenario: "fiber-array", optimizer: "hill-climb", start: "B", autoplay: "1" })),
        button("See the metasurface joint in the Lab", () => go("lab", { scenario: "metasurface", optimizer: "gradient-ascent", start: "A", autoplay: "1" })),
      ),
    );
  },
};

export const chapter1: Chapter = {
  title: "How light does the maths",
  subtitle: "pixels, weights and wrong answers",
  beats: [dimmer, adding, grid, nudge, kernel, lightPath],
};
