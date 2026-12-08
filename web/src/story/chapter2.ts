// Chapter 2: why offset, tilt and gap each cost light, and how that ranks the six axes.

import { h } from "../dom.ts";
import { mix, SCENE } from "../theme.ts";
import { divergence, gapCoupling, lateralCoupling, lossDb, rayleighRange, SMF28, tiltCoupling } from "../physics/coupling.ts";
import type { Beam } from "../physics/coupling.ts";
import { button, C, curve, drawing, label, line, pathData, plotFrame, readoutRow, s, sample, set, slider } from "./kit.ts";
import type { Beat, BeatContext, Chapter } from "./story.ts";

const W = 760;
const H = 340;
const ONE_DB = 10 ** -0.1; // 79.4 % of the light survives a 1 dB loss
const percent = (fraction: number): string => `${(100 * fraction).toFixed(1)} %`;
const dB = (fraction: number): string => (fraction < 1e-6 ? "> 60 dB" : `${lossDb(fraction).toFixed(2)} dB`);
/** Error that costs exactly 1 dB, given the error that costs a factor of e. */
const oneDbWidth = (eWidth: number): number => eWidth * Math.sqrt(Math.log(1 / ONE_DB));

let gradientCount = 0;
/** A soft-edged spot of light: brightest in the middle, fading outward. */
function softSpot(svg: SVGSVGElement, radius: number, color = C.orange): SVGCircleElement {
  const id = `spot-${gradientCount++}`;
  const gradient = s(
    "radialGradient",
    { id },
    s("stop", { offset: "0%", "stop-color": color, "stop-opacity": 0.95 }),
    s("stop", { offset: "45%", "stop-color": color, "stop-opacity": 0.55 }),
    s("stop", { offset: "100%", "stop-color": color, "stop-opacity": 0 }),
  );
  svg.append(s("defs", {}, gradient));
  // the gradient reaches zero at 1.6 w, where the true profile is below 1 %
  return s("circle", { r: radius * 1.6, fill: `url(#${id})` });
}

const softEdged: Beat = {
  title: "Light in a fibre is a soft-edged spot",
  text: [
    "An optical fibre is a strand of glass 125 µm wide, not much thicker than a hair. The light travels in a core at its centre that is only about 9 µm wide.",
    "The light there is not a hard-edged dot. It is brightest in the middle and fades smoothly outward, like a torch beam on a wall. That bell shape is called a **Gaussian**.",
    "One number describes its size: $w$, the distance from the centre at which the brightness has dropped to about 14 %. For standard fibre carrying infrared light (wavelength 1.55 µm), $w$ = 5.2 µm.",
    "A waveguide on a chip carries its light in a similar soft spot. Getting light from fibre to chip means laying one soft spot on top of the other.",
  ],
  formula: "I(r) = I_0\\,e^{-2r^2/w^2}",
  takeaway: "Coupling light between two parts means overlapping two fuzzy spots, each roughly a seventh of a hair wide.",
  show({ stage }: BeatContext) {
    const svg = drawing(W, H, "A fibre end face and a human hair to scale, with the brightness profile of the light");
    const scale = 1.5; // pixels per micron
    svg.append(s("circle", { cx: 130, cy: 160, r: 62.5 * scale, fill: mix(C.panel, C.blue, 0.2), stroke: C.blue }));
    const spot = softSpot(svg, 5.2 * scale);
    set(spot, { cx: 130, cy: 160 });
    svg.append(spot);
    svg.append(label(130, 276, "fibre end: 125 µm of glass", { "font-size": 12 }));
    svg.append(label(130, 294, "light spot ≈ 10 µm", { "font-size": 12, fill: C.orange }));
    svg.append(s("circle", { cx: 300, cy: 160, r: 35 * scale, fill: mix(C.panel, C.orange, 0.2), stroke: C.faint }));
    svg.append(label(300, 160, "hair", { "font-size": 13 }));
    svg.append(label(300, 232, "≈ 70 µm", { "font-size": 12 }));

    const frame = plotFrame({
      x: 440, y: 40, width: 290, height: 220,
      xRange: [-15, 15], yRange: [0, 1.05],
      xLabel: "distance from centre [µm]", yLabel: "brightness",
      xTicks: [-15, -10, -5, 0, 5, 10, 15], yTicks: [0, 0.5, 1], yFormat: (v) => `${100 * v}%`,
    });
    svg.append(frame.group);
    const profile = (r: number) => Math.exp((-2 * r * r) / 5.2 ** 2);
    const points = sample(profile, -15, 15, frame);
    svg.append(s("path", { d: `${pathData(points)}L${frame.sx(15)},${frame.sy(0)}L${frame.sx(-15)},${frame.sy(0)}Z`, fill: C.orange, opacity: 0.2 }));
    svg.append(curve(points, { stroke: C.orange }));
    const y14 = frame.sy(Math.exp(-2));
    svg.append(line(frame.sx(0), y14, frame.sx(5.2), y14, { stroke: C.fg }));
    svg.append(line(frame.sx(5.2), y14 - 6, frame.sx(5.2), y14 + 6, { stroke: C.fg }));
    svg.append(line(frame.sx(0), y14 - 6, frame.sx(0), y14 + 6, { stroke: C.fg }));
    svg.append(label(frame.sx(2.6), y14 - 14, "w = 5.2 µm", { fill: C.fg, "font-size": 12 }));
    stage.append(svg);
  },
};

const offset: Beat = {
  title: "Slide sideways and the overlap collapses",
  text: [
    "Move the fibre sideways by a distance $d$. The two soft spots overlap less, so less light makes it across.",
    "The fall is steep. At 2.5 µm, about a thirtieth of a hair, a fifth of the light has already gone. At 5.2 µm (one spot-radius) only 37 % survives.",
    "Engineers measure loss in **decibels (dB)**. A rule of thumb: 1 dB means about 20 % lost, 3 dB means half lost, 10 dB means 90 % lost. The error that costs 1 dB is the usual yardstick for how fussy an axis is.",
  ],
  formula: "\\eta = e^{-d^2/w^2}",
  takeaway: "For a fibre joint, sideways position is the fussy one: just ±2.5 µm costs 1 dB.",
  show({ stage, controls }: BeatContext) {
    const svg = drawing(W, H, "Two overlapping spots and a curve of coupled light against sideways offset");
    const w = SMF28.waist_um;
    const scale = 8.5;
    svg.append(s("circle", { cx: 150, cy: 165, r: w * scale, fill: "none", stroke: C.blue, "stroke-width": 2 }));
    svg.append(label(150, 165 + w * scale + 18, "chip's spot (fixed)", { fill: C.blue, "font-size": 12 }));
    const spot = softSpot(svg, w * scale);
    set(spot, { cy: 165 });
    svg.append(spot);
    const tag = label(150, 60, "fibre's spot", { fill: C.orange, "font-size": 12 });
    svg.append(tag);
    const frame = plotFrame({
      x: 440, y: 40, width: 290, height: 220,
      xRange: [0, 12], yRange: [0, 1.05],
      xLabel: "sideways offset d [µm]", yLabel: "light coupled",
      xTicks: [0, 3, 6, 9, 12], yTicks: [0, 0.5, 1], yFormat: (v) => `${100 * v}%`,
    });
    svg.append(frame.group);
    svg.append(line(frame.sx(0), frame.sy(ONE_DB), frame.sx(12), frame.sy(ONE_DB), { stroke: C.green, "stroke-dasharray": "5 4" }));
    svg.append(label(frame.sx(12) - 4, frame.sy(ONE_DB) - 10, "1 dB loss", { fill: C.green, "font-size": 11, "text-anchor": "end" }));
    svg.append(curve(sample((d) => lateralCoupling(d, w), 0, 12, frame)));
    const marker = s("circle", { r: 6, fill: C.orange, stroke: C.bg, "stroke-width": 2 });
    svg.append(marker);
    stage.append(svg);
    const readouts = readoutRow();
    const update = (d: number) => {
      const eta = lateralCoupling(d, w);
      set(spot, { cx: 150 + d * scale });
      set(tag, { x: 150 + d * scale });
      set(marker, { cx: frame.sx(d), cy: frame.sy(eta) });
      readouts.set([["offset", `${d.toFixed(1)} µm`], ["light coupled", percent(eta)], ["loss", dB(eta)]]);
    };
    controls.append(
      slider({ label: "sideways offset d", min: 0, max: 12, step: 0.1, value: 2.5, format: (v) => `${v.toFixed(1)} µm`, onInput: update, testid: "slider-x" }).row,
      readouts.row,
    );
    update(2.5);
  },
};

const tilt: Beat = {
  title: "Tilt: the wave crests stop lining up",
  text: [
    "Light is a wave. Picture its **wavefronts** as the crests of ripples marching forward. For light to flow into the next part, the crests arriving must line up with the crests that part expects.",
    "Tilt the beam and the crests arrive slanted. In the middle of the spot they still match. Toward the edges they slip out of step, and once the slip reaches half a wavelength, crest meets trough and the light cancels instead of crossing.",
    "Now drag the **spot size**. A wider spot has edges further from the middle, so the same tilt causes more slip. Wide beams are fussy about angle. But the last step showed narrow spots are fussy about position. You cannot have both.",
  ],
  formula: "\\eta = e^{-(\\pi w\\theta/\\lambda)^2}",
  takeaway: "Small spot: fussy about position, relaxed about angle. Big spot: the reverse. This one trade-off decides which axes each joint has to chase.",
  show({ stage, controls }: BeatContext) {
    const svg = drawing(W, H, "Slanted wavefronts against straight ones, and a curve of coupled light against tilt");
    const scale = 10; // pixels per micron, same for both directions: the picture is to scale
    const lambda = SMF28.wavelength_um;
    const cx = 170;
    const cy = 165;
    const fixed = s("g");
    const arriving = s("g");
    const span = s("rect", { fill: "none", stroke: C.border, "stroke-dasharray": "3 3" });
    svg.append(span, fixed, arriving);
    svg.append(label(cx, 318, "to scale: crests are one wavelength (1.55 µm) apart", { "font-size": 11 }));
    const frame = plotFrame({
      x: 440, y: 40, width: 290, height: 220,
      xRange: [0, 80], yRange: [0, 1.05],
      xLabel: "tilt θ [mrad]   (17 mrad ≈ 1°)", yLabel: "light coupled",
      xTicks: [0, 20, 40, 60, 80], yTicks: [0, 0.5, 1], yFormat: (v) => `${100 * v}%`,
    });
    svg.append(frame.group);
    svg.append(line(frame.sx(0), frame.sy(ONE_DB), frame.sx(80), frame.sy(ONE_DB), { stroke: C.green, "stroke-dasharray": "5 4" }));
    const response = curve([]);
    const marker = s("circle", { r: 6, fill: C.orange, stroke: C.bg, "stroke-width": 2 });
    svg.append(response, marker);
    stage.append(svg);
    const readouts = readoutRow();
    let theta = 45;
    let w = SMF28.waist_um;
    const update = () => {
      const beam: Beam = { ...SMF28, waist_um: w };
      const eta = tiltCoupling(theta * 1e-3, beam);
      const half = w * scale;
      set(span, { x: cx - 62, y: cy - half, width: 124, height: 2 * half });
      fixed.replaceChildren();
      arriving.replaceChildren();
      for (let k = -2; k <= 2; k++) {
        const x = cx + k * lambda * scale;
        fixed.append(line(x, cy - half, x, cy + half, { stroke: C.blue, "stroke-width": 2 }));
        // a crest tilted by theta: its top and bottom ends shift by w * theta
        const slip = half * Math.tan(theta * 1e-3);
        arriving.append(line(x + slip, cy - half, x - slip, cy + half, { stroke: C.orange, "stroke-width": 2, opacity: 0.9 }));
      }
      set(response, { d: pathData(sample((t) => tiltCoupling(t * 1e-3, beam), 0, 80, frame)) });
      set(marker, { cx: frame.sx(theta), cy: frame.sy(eta) });
      const slipWaves = (w * theta * 1e-3) / lambda;
      readouts.set([
        ["light coupled", percent(eta)],
        ["slip at the spot's edge", `${slipWaves.toFixed(2)} wavelengths`],
        ["1 dB tolerance: tilt", `±${(oneDbWidth(divergence(beam)) * 1e3).toFixed(0)} mrad`],
        ["sideways", `±${oneDbWidth(w).toFixed(1)} µm`],
      ]);
    };
    svg.append(label(cx - 40, 30, "expected crests", { fill: C.blue, "font-size": 12 }));
    svg.append(label(cx + 62, 30, "arriving crests", { fill: C.orange, "font-size": 12 }));
    controls.append(
      slider({ label: "tilt θ", min: 0, max: 80, step: 1, value: theta, format: (v) => `${v.toFixed(0)} mrad`, onInput: (v) => ((theta = v), update()), testid: "slider-x" }).row,
      slider({ label: "spot size w", min: 2, max: 12, step: 0.2, value: w, format: (v) => `${v.toFixed(1)} µm`, onInput: (v) => ((w = v), update()) }).row,
      readouts.row,
    );
    update();
  },
};

const gap: Beat = {
  title: "Gap: the beam spreads out",
  text: [
    "Leave a gap between the fibre and the chip. The light is no longer guided, so it **spreads out**, the way a torch beam widens with distance.",
    "By the time it reaches the chip the spot is larger than the chip's own spot, so some of it misses. Its wavefronts have also become curved instead of flat, which costs a little more.",
    "But look at the scale. You need about 56 µm of gap, nearly a hair's width, to lose 1 dB. Compared with 2.5 µm sideways, the gap is more than twenty times more forgiving.",
    "The distance over which a beam stays narrow is called its **Rayleigh range**, $z_R$: 55 µm here. Small spots spread quickly; wide beams stay tight for much longer.",
  ],
  formula: "\\eta = \\frac{1}{1 + (z/2z_R)^2},\\qquad z_R = \\frac{\\pi w^2}{\\lambda}",
  takeaway: "Gap is the forgiving axis. Set it once, safely clear of touching, and spend your effort elsewhere.",
  show({ stage, controls }: BeatContext) {
    const svg = drawing(W, H, "A beam spreading across a gap, and a curve of coupled light against gap");
    const zR = rayleighRange(SMF28);
    const w0 = SMF28.waist_um;
    const sxScale = 0.95; // pixels per micron along the beam
    const syScale = 3.2; // pixels per micron across it (drawn taller so the spread is visible)
    const x0 = 70;
    const cy = 160;
    svg.append(s("rect", { x: 10, y: cy - 22, width: 60, height: 44, fill: mix(C.panel, C.blue, 0.2), stroke: C.blue }));
    svg.append(label(40, cy - 34, "fibre", { "font-size": 12 }));
    const envelope = s("path", { fill: C.orange, opacity: 0.35 });
    const chip = s("rect", { y: cy - 60, width: 16, height: 120, fill: SCENE.chip, stroke: C.blue });
    const mouth = s("rect", { y: cy - w0 * syScale, width: 16, height: 2 * w0 * syScale, fill: C.blue, opacity: 0.8 });
    const chipLabel = label(0, cy - 72, "chip", { "font-size": 12 });
    svg.append(envelope, chip, mouth, chipLabel);
    svg.append(label(200, 318, "(beam width drawn 3× taller than its length scale)", { "font-size": 11 }));
    const frame = plotFrame({
      x: 440, y: 40, width: 290, height: 220,
      xRange: [0, 300], yRange: [0, 1.05],
      xLabel: "gap z [µm]", yLabel: "light coupled",
      xTicks: [0, 100, 200, 300], yTicks: [0, 0.5, 1], yFormat: (v) => `${100 * v}%`,
    });
    svg.append(frame.group);
    svg.append(line(frame.sx(0), frame.sy(ONE_DB), frame.sx(300), frame.sy(ONE_DB), { stroke: C.green, "stroke-dasharray": "5 4" }));
    svg.append(label(frame.sx(300) - 4, frame.sy(ONE_DB) - 10, "1 dB loss", { fill: C.green, "font-size": 11, "text-anchor": "end" }));
    svg.append(curve(sample((z) => gapCoupling(z, SMF28), 0, 300, frame)));
    const marker = s("circle", { r: 6, fill: C.orange, stroke: C.bg, "stroke-width": 2 });
    svg.append(marker);
    stage.append(svg);
    const readouts = readoutRow();
    const update = (z: number) => {
      const radius = (distance: number) => w0 * Math.sqrt(1 + (distance / zR) ** 2);
      const top: [number, number][] = [];
      const bottom: [number, number][] = [];
      for (let k = 0; k <= 40; k++) {
        const distance = (z * k) / 40;
        top.push([x0 + distance * sxScale, cy - radius(distance) * syScale]);
        bottom.unshift([x0 + distance * sxScale, cy + radius(distance) * syScale]);
      }
      set(envelope, { d: `${pathData([...top, ...bottom])}Z` });
      const face = x0 + z * sxScale;
      set(chip, { x: face });
      set(mouth, { x: face });
      set(chipLabel, { x: face + 8 });
      const eta = gapCoupling(z, SMF28);
      set(marker, { cx: frame.sx(z), cy: frame.sy(eta) });
      readouts.set([
        ["gap", `${z.toFixed(0)} µm`],
        ["spot radius at the chip", `${radius(z).toFixed(1)} µm (chip wants ${w0})`],
        ["light coupled", percent(eta)],
        ["loss", dB(eta)],
      ]);
    };
    controls.append(
      slider({ label: "gap z", min: 0, max: 300, step: 2, value: 56, format: (v) => `${v.toFixed(0)} µm`, onInput: update, testid: "slider-x" }).row,
      readouts.row,
    );
    update(56);
  },
};

const AXIS_PLAIN = [
  "slide left–right (x)",
  "slide up–down (y)",
  "gap (z)",
  "nod (pitch)",
  "head-shake (yaw)",
  "roll",
];

const ranked: Beat = {
  title: "Six ways to be wrong, ranked",
  text: [
    "A rigid part can be out of place in six independent ways (engineers say **six degrees of freedom**): it can slide left–right, up–down or forward–back, and it can tilt like a nod, a head-shake or a roll.",
    "For each one, ask two questions. How much error costs 1 dB (the **tolerance**)? And how far off might the part be when it is first set down (the **starting uncertainty**)?",
    "Divide the second by the first. Above 1, the part starts outside tolerance on that axis and *must* be aligned. Between roughly 0.1 and 1 it starts inside tolerance but still wastes a visible slice of light, so it gets a quick touch-up. Below about 0.1, leave it alone: moving it costs more time than it wins.",
    "Flip between the two joints. For the fibre joint, sideways position needs a real search, gap and roll get a touch-up, and the two tilts are left alone. The metasurface joint is modelled as a mirror that must send its light 20 mm to a target about 10 µm wide, so **tilt** is the fussy axis and is aligned first. (That mirror picture is a deliberately harsh assumption; the project's PROVENANCE file says why.)",
  ],
  takeaway: "The tolerance table writes the recipe: which axes to search, and in what order.",
  show({ stage, controls, index }: BeatContext) {
    const holder = h("div");
    stage.append(holder);
    const draw = (scenario: string) => {
      const info = index.scenarios[scenario];
      const svg = drawing(W, H, "For each axis: tolerance, starting uncertainty and their ratio");
      const columns = [150, 290, 420];
      svg.append(label(columns[0], 22, "1 dB tolerance", { "font-size": 12, "text-anchor": "end" }));
      svg.append(label(columns[1], 22, "starts within", { "font-size": 12, "text-anchor": "end" }));
      svg.append(label(590, 22, "how many tolerances off it starts (log scale)", { "font-size": 12 }));
      const barX = 440;
      const barW = 300;
      const position = (ratio: number) => barX + ((Math.log10(Math.min(100, Math.max(0.01, ratio))) + 2) / 4) * barW;
      for (const tick of [0.01, 0.1, 1, 10, 100]) {
        svg.append(line(position(tick), 36, position(tick), 310, { stroke: tick === 1 ? C.fg : C.border, "stroke-width": tick === 1 ? 1.5 : 0.7 }));
        svg.append(label(position(tick), 324, String(tick), { "font-size": 11 }));
      }
      info.tolerances.forEach((tolerance, axis) => {
        const y = 62 + axis * 44;
        const unit = tolerance.unit === "um" ? "µm" : "mrad";
        const start = info.capture_range[axis];
        const ratio = start / tolerance.width_1db;
        // the same three bands the recipe uses: align, touch up, or skip (see search/pipeline.py)
        const needsSearch = ratio > 1;
        const verdict = ratio > 1 ? "must align" : ratio > 0.1 ? "touch up" : "leave it";
        const colour = ratio > 1 ? C.orange : ratio > 0.1 ? C.blue : C.green;
        svg.append(label(8, y - 9, AXIS_PLAIN[axis], { fill: C.fg, "font-size": 13, "text-anchor": "start" }));
        svg.append(label(columns[0], y + 9, `±${tolerance.width_1db < 1 ? tolerance.width_1db.toFixed(2) : tolerance.width_1db.toFixed(1)} ${unit}`, { "font-size": 12, "text-anchor": "end" }));
        svg.append(label(columns[1], y + 9, `±${start} ${unit}`, { "font-size": 12, "text-anchor": "end" }));
        svg.append(label(columns[2], y + 9, verdict, { fill: colour, "font-size": 12, "text-anchor": "end" }));
        const from = Math.min(position(1), position(ratio));
        svg.append(s("rect", { x: from, y: y - 10, width: Math.max(2, Math.abs(position(ratio) - position(1))), height: 20, rx: 3, fill: colour, opacity: 0.85 }));
        svg.append(label(position(ratio) + (needsSearch ? 6 : -6), y, `${ratio >= 10 ? ratio.toFixed(0) : ratio.toFixed(2)}×`, { fill: C.fg, "font-size": 12, "text-anchor": needsSearch ? "start" : "end" }));
      });
      holder.replaceChildren(svg);
    };
    const row = h("div", { class: "slider-row" });
    const picks = Object.entries(index.scenarios).map(([name, info]) => {
      const pick = button(info.title.split(" (")[0], () => {
        draw(name);
        picks.forEach((other) => other.classList.toggle("primary", other === pick));
      });
      return pick;
    });
    picks[0].classList.add("primary");
    row.append(...picks);
    controls.append(row);
    draw(Object.keys(index.scenarios)[0]);
  },
};

const PITCH = 127;
const CHANNELS = Array.from({ length: 8 }, (_, i) => (i - 3.5) * PITCH);

/** Power arriving in each waveguide when every fibre carries one unit of light. */
export function arrayPowers(shift_um: number, roll_mrad: number): number[] {
  return CHANNELS.map((guide) =>
    CHANNELS.reduce((sum, fibre) => {
      const dx = fibre + shift_um - guide;
      const dy = roll_mrad * 1e-3 * fibre;
      return sum + lateralCoupling(Math.hypot(dx, dy), SMF28.waist_um);
    }, 0),
  );
}

const manyChannels: Beat = {
  title: "Many channels: the seesaw and the false summit",
  text: [
    "Real joints carry many channels at once. Here eight fibres, held 127 µm apart in a glass block, feed eight waveguides. The block moves as one rigid piece.",
    "**Roll** it slightly. The middle fibres hardly move, but the outer ones swing up and down like the ends of a seesaw. A roll of 2 mrad (about a tenth of a degree) moves the end fibres by 0.9 µm. So one channel cannot tell you the part is aligned: you have to watch them all, or at least both ends.",
    "Now slide the block sideways by exactly one channel spacing. Seven fibres line up perfectly with the *wrong* seven waveguides, and the total power reads 87.5 % of maximum. It looks like a summit. A search that only watches the total would happily stop there.",
  ],
  takeaway: "Watch every channel, not just the total. The pattern across channels reveals roll, and tells a true peak from a false one.",
  show({ stage, controls }: BeatContext) {
    const svg = drawing(W, H, "Eight fibres over eight waveguides, with the power in each waveguide below");
    const px = 78; // pixels per channel spacing
    const x0 = W / 2 - 3.5 * px;
    const rowY = 86;
    const fibres: SVGCircleElement[] = [];
    const bars: SVGRectElement[] = [];
    const barTop = 150;
    const barH = 130;
    CHANNELS.forEach((_, k) => {
      const x = x0 + k * px;
      svg.append(s("circle", { cx: x, cy: rowY, r: 9, fill: "none", stroke: C.blue, "stroke-width": 2 }));
      svg.append(s("rect", { x: x - 16, y: barTop, width: 32, height: barH, fill: "none", stroke: C.border, rx: 2 }));
      const bar = s("rect", { x: x - 16, width: 32, y: barTop + barH, height: 0, fill: C.blue, rx: 2 });
      bars.push(bar);
      svg.append(bar, label(x, barTop + barH + 15, `guide ${k + 1}`, { "font-size": 11 }));
    });
    const block = s("g");
    CHANNELS.forEach(() => {
      const dot = s("circle", { r: 6, fill: C.orange, opacity: 0.9 });
      fibres.push(dot);
      block.append(dot);
    });
    const spine = line(0, 0, 0, 0, { stroke: C.orange, opacity: 0.35, "stroke-width": 2 });
    svg.append(spine, block);
    svg.append(label(W / 2, 22, "orange dots: fibres (one rigid block)      blue rings: waveguides on the chip", { "font-size": 12 }));
    svg.append(label(W / 2, 318, "up-and-down motion is drawn larger than life so the seesaw is visible", { "font-size": 11 }));
    stage.append(svg);
    const readouts = readoutRow();
    let shift = 0;
    let roll = 0;
    const update = () => {
      const points = CHANNELS.map((fibre, k) => {
        const x = x0 + k * px + (shift / PITCH) * px;
        const y = rowY - roll * 1e-3 * fibre * 9; // 9 px per micron vertically
        set(fibres[k], { cx: x, cy: y });
        return [x, y] as const;
      });
      set(spine, { x1: points[0][0], y1: points[0][1], x2: points[7][0], y2: points[7][1] });
      const powers = arrayPowers(shift, roll);
      powers.forEach((power, k) => {
        const filled = barH * Math.min(1, power);
        set(bars[k], { y: barTop + barH - filled, height: filled });
      });
      const total = powers.reduce((a, b) => a + b, 0) / 8;
      readouts.set([
        ["total power", percent(total)],
        ["weakest channel", percent(Math.min(...powers))],
        ["end fibres moved", `${Math.abs(roll * 1e-3 * CHANNELS[7]).toFixed(2)} µm`],
      ]);
    };
    const shiftSlider = slider({ label: "sideways shift", min: 0, max: 140, step: 0.5, value: 0, format: (v) => `${v.toFixed(1)} µm`, onInput: (v) => ((shift = v), update()), testid: "slider-x" });
    const rollSlider = slider({ label: "roll", min: 0, max: 8, step: 0.1, value: 0, format: (v) => `${v.toFixed(1)} mrad`, onInput: (v) => ((roll = v), update()) });
    controls.append(
      rollSlider.row,
      shiftSlider.row,
      h(
        "div",
        { class: "slider-row" },
        button("Jump exactly one channel (127 µm)", () => (rollSlider.set(0), shiftSlider.set(127))),
        button("Roll by 2 mrad", () => (shiftSlider.set(0), rollSlider.set(2))),
        button("Reset", () => (shiftSlider.set(0), rollSlider.set(0))),
      ),
      readouts.row,
    );
    update();
  },
};

export const chapter2: Chapter = {
  title: "Why a tiny miss costs light",
  subtitle: "offset, tilt, gap and six axes",
  beats: [softEdged, offset, tilt, gap, ranked, manyChannels],
};
