// Chapter 3: finding the peak when you can only measure where you stand.

import { captionFor } from "../captions.ts";
import { Heatmap, tracePath } from "../charts/heatmap.ts";
import type { PathPoint } from "../charts/heatmap.ts";
import { OPTIMIZER_COLORS } from "../charts/base.ts";
import { loadLandscapes, loadTrace, traceId } from "../data.ts";
import { h } from "../dom.ts";
import type { Phase } from "../trace.ts";
import { arrayPowers } from "./chapter2.ts";
import { button, C, drawing, label, line, readoutRow, s, set, slider } from "./kit.ts";
import type { Beat, BeatContext, Chapter } from "./story.ts";

const SCENARIO = "fiber-array";
const NOISE = "medium";
const START = "B";
const NAMES: Record<string, string> = {
  "hill-climb": "Hill climb",
  "gradient-ascent": "Gradient ascent",
  "dither-gradient": "Dither lock-in",
  "nelder-mead": "Nelder–Mead",
};

const fog: Beat = {
  title: "You cannot see the hill",
  text: [
    "This is the problem an alignment station faces. Somewhere in the dark square is the one position where the most light gets through. The station cannot see the square. All it can do is move the part somewhere and read **one number** from a light meter.",
    "Try it. Click anywhere to take a reading: a brighter dot means more light. Can you find the peak in 15 clicks?",
    "Every reading costs real time. The stage has to move and settle, and the meter has to average. On a production line readings are money, so a good search finds the peak in as few as it can.",
    "The number being maximised has a name: the **merit function**. Here it is simply the total light through all eight channels.",
  ],
  takeaway: "Alignment is climbing a hill in the dark: you only ever know the height where you are standing.",
  async show({ stage, controls }: BeatContext) {
    const landscapes = await loadLandscapes(SCENARIO);
    const land = landscapes.find((l) => l.view === "fine") ?? landscapes[0];
    const box = h("div");
    stage.append(box);
    const map = new Heatmap(box, 360);
    map.fog = true;
    map.setLandscape(land);
    const readouts = readoutRow();
    let path: PathPoint[] = [];
    const refresh = () => {
      map.setPath(path);
      map.setCursor(path.length - 1);
      const best = path.reduce((top, p) => Math.max(top, p.merit), 0);
      readouts.set([
        ["readings taken", String(path.length)],
        ["best so far", `${(100 * best).toFixed(0)} % of the light`],
        ["", best > 0.95 ? "You found the peak." : path.length >= 15 ? "Harder than it looks. Lift the fog." : ""],
      ]);
    };
    map.canvas.style.cursor = "crosshair";
    map.canvas.addEventListener("click", (event) => {
      const probe = map.probeAt(event.clientX, event.clientY);
      if (!probe) return;
      path = [...path, { x: probe.x, y: probe.y, phase: "fine", kind: "probe", merit: probe.merit }];
      refresh();
    });
    const lift = button("Lift the fog", () => {
      map.fog = !map.fog;
      lift.textContent = map.fog ? "Lift the fog" : "Bring the fog back";
      map.redraw();
    });
    controls.append(
      h("div", { class: "slider-row" }, lift, button("Start again", () => ((path = []), refresh()))),
      readouts.row,
    );
    refresh();
  },
};

interface ReplayOptions {
  optimizer: string;
  phases: Phase[];
  view: "coarse" | "fine";
  fogged: boolean;
}

/** Replay part of a recorded run on the merit map, with a plain-language caption. */
async function replay({ stage, controls, animator, go }: BeatContext, options: ReplayOptions): Promise<void> {
  const id = traceId(SCENARIO, options.optimizer, NOISE, START, true);
  const [trace, landscapes] = await Promise.all([loadTrace(id), loadLandscapes(SCENARIO)]);
  if (!animator.active) return; // the reader has already moved on
  const land = landscapes.find((l) => l.view === options.view) ?? landscapes[0];
  const events = trace.events.filter((event) => options.phases.includes(event.phase));
  const path = tracePath(trace, land).filter((_, k) => options.phases.includes(trace.events[k].phase));

  const box = h("div");
  stage.append(box);
  const map = new Heatmap(box, 360);
  map.fog = options.fogged;
  map.setLandscape(land);
  map.setPath(path);

  const caption = h("div", { class: "caption", "data-testid": "caption" });
  const readouts = readoutRow();
  const first = events[0].i;
  let shown = -1;
  const showStep = (k: number) => {
    if (k === shown) return;
    shown = k;
    const event = events[k];
    map.setCursor(k);
    caption.replaceChildren(
      h("span", { class: "chip", "data-phase": event.phase }, event.phase === "coarse" ? "coarse search" : event.phase),
      captionFor(event, options.optimizer, true),
    );
    readouts.set([
      ["readings used", String(event.i - first + 1)],
      ["light now", `${(100 * Math.max(0, event.merit)).toFixed(0)} %`],
    ]);
    readouts.row.dataset.step = String(k);
    readouts.row.dataset.steps = String(events.length);
  };

  // play the whole segment in about 14 seconds, whatever its length
  const rate = Math.max(6, events.length / 14);
  let startedAt = 0;
  let playing = true;
  let clock = 0;
  const toggle = button("Pause", () => {
    playing = !playing;
    if (playing) startedAt = clock - (shown + 1) / rate;
    toggle.textContent = playing ? "Pause" : "Play";
  });
  const mapToggle = button(options.fogged ? "Show the hidden map" : "Hide the map (what the station sees)", () => {
    map.fog = !map.fog;
    mapToggle.textContent = map.fog ? "Show the hidden map" : "Hide the map (what the station sees)";
    map.redraw();
  });
  controls.append(
    h(
      "div",
      { class: "slider-row" },
      toggle,
      button("Replay", () => {
        startedAt = clock;
        playing = true;
        toggle.textContent = "Pause";
      }),
      mapToggle,
      button("Open this run in the Lab", () =>
        go("lab", { scenario: SCENARIO, optimizer: options.optimizer, noise: NOISE, start: START, autoplay: "1" }),
      ),
    ),
    caption,
    readouts.row,
  );
  showStep(0);
  animator.loop((seconds) => {
    clock = seconds;
    if (!playing) return;
    const k = Math.min(events.length - 1, Math.floor((seconds - startedAt) * rate));
    showStep(k);
    if (k === events.length - 1) {
      playing = false;
      toggle.textContent = "Play";
    }
  });
  // with reduced motion there is no animation: show the finished search instead
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) showStep(events.length - 1);
}

const spiral: Beat = {
  title: "First, find any light at all",
  text: [
    "When the part is first set down it may be 100 µm from where it should be, while the spot of light is only about 10 µm across. Almost everywhere the meter reads zero. On flat ground there is no slope to follow, so clever methods have nothing to work with.",
    "So the first move is simple and thorough: step outward in a **spiral** from the starting position, taking a reading at each step, until the meter shows anything at all. That moment is called **first light**.",
    "Then one sanity check before climbing. Remember the false summit from chapter 2? The station looks at the pattern across the eight channels. If the light is landing one channel over, it jumps one whole channel spacing (127 µm) and carries on from there. Watch for the jump at the end of this replay.",
  ],
  takeaway: "The coarse search only has to find the foothills. Its step must be smaller than the patch of light, or it can step right over it.",
  show: (context) => replay(context, { optimizer: "hill-climb", phases: ["coarse"], view: "coarse", fogged: true }),
};

const hillClimb: Beat = {
  title: "Hill climb: try a step, keep it if it helped",
  text: [
    "The simplest idea that works. Nudge one axis a little and take a reading. Better? Keep the nudge and try again. Worse? Undo it, try the other direction, then move on to the next axis.",
    "When no nudge helps any more you are near the top *for that step size*. So halve the step and repeat, until the steps are smaller than you care about.",
    "It never needs to know the shape of the hill, which makes it very hard to break. The price is that it moves one axis at a time, in a staircase, and spends readings on nudges that turn out to be worse.",
  ],
  takeaway: "Hill climb: simple and dependable, but it takes the stairs.",
  show: (context) => replay(context, { optimizer: "hill-climb", phases: ["fine", "polish"], view: "fine", fogged: false }),
};

const gradient: Beat = {
  title: "Gradient ascent: feel the slope, then stride",
  text: [
    "Instead of guessing a direction, **measure** which way is uphill. Take a small test step each way on every axis and compare the readings. That gives the slope of the hill, which mathematicians call the **gradient**.",
    "Then take one confident stride straight up the steepest direction, moving all axes at once. Near the top the slope flattens, so the strides shorten by themselves.",
    "You may know this as *gradient descent*. It is the same method walking downhill, used when the number is an error you want small. Here the number is light and we want it large, so we ascend.",
    "It usually reaches the peak in the fewest readings. Its weakness is noise: when the meter flickers, two nearly equal readings can point the slope the wrong way.",
  ],
  formula: "\\text{next position} = \\text{position} + \\text{step}\\times\\nabla(\\text{light})",
  takeaway: "Gradient ascent: the fastest route up a smooth hill when the meter is quiet.",
  show: (context) => replay(context, { optimizer: "gradient-ascent", phases: ["fine", "polish"], view: "fine", fogged: false }),
};

const dither: Beat = {
  title: "Dither lock-in: wiggle and listen",
  text: [
    "Here is a trick borrowed from radio. Move the part round a **tiny circle**, again and again, while watching the light.",
    "If one side of the circle is nearer the peak, the light is brighter on that side and dimmer on the other, so the reading wobbles in time with the circle. The size of the wobble says how steep the hill is. Its timing says which way is up.",
    "Because the answer comes from a whole circle of readings, random flicker mostly cancels out. Many commercial alignment machines work this way.",
    "The cost: each circle is many readings, so it uses more of them. The benefit: it still knows which way is up when the signal is noisy.",
  ],
  takeaway: "Dither: more readings per move, but the most trustworthy sense of direction in noise.",
  show: (context) => replay(context, { optimizer: "dither-gradient", phases: ["fine", "polish"], view: "fine", fogged: false }),
};

const nelderMead: Beat = {
  title: "Nelder–Mead: a tumbling triangle",
  text: [
    "A different idea: do not measure slopes at all. Keep a small shape made of test points (a triangle, when moving in two directions) and take a reading at each corner.",
    "Find the **worst** corner and flip it through the opposite side, so the triangle tumbles uphill. If the flip was a big success, stretch further that way. If it failed, pull in toward the best corner.",
    "The shape resizes itself: big tumbles far from the peak, tiny ones close to it. It never needs a slope. On a noisy hill it can be tricked into shrinking too early.",
  ],
  takeaway: "Nelder–Mead: a self-adjusting search that needs no slopes. A sound general-purpose choice.",
  show: (context) => replay(context, { optimizer: "nelder-mead", phases: ["fine", "polish"], view: "fine", fogged: false }),
};

const merit: Beat = {
  title: "What exactly should the search maximise?",
  text: [
    "Every method so far climbs whatever number you hand it. Choose that number badly and the search will faithfully climb to the wrong place.",
    "**Total power** is the obvious choice: add up the light in all channels. But slide the block one channel sideways. Total power says 87.5 %, which looks like success, while one channel is completely dark.",
    "**Weakest channel** scores a position by its worst channel. It cannot be fooled that way, and it punishes roll, which starves the end channels first.",
    "For the metasurface the score is built from the whole measured matrix: reward light that lands on the *right* pixel, subtract the worst leak onto a *wrong* pixel, and subtract unevenness between channels. This simulator calls it **matrix fidelity**.",
  ],
  formula: "M = \\underbrace{\\text{mean}(H_{ii})}_{\\text{right place}} - \\underbrace{\\max_{i\\ne j}|H_{ij}|}_{\\text{worst leak}} - \\tfrac12\\underbrace{\\text{spread}(H_{ii})}_{\\text{unevenness}}",
  takeaway: "The merit function is where you tell the machine what *good* means. Total light is not always it.",
  show({ stage, controls }: BeatContext) {
    const svg = drawing(760, 300, "Channel powers with two different scores: total power and weakest channel");
    const bars: SVGRectElement[] = [];
    const top = 40;
    const height = 200;
    for (let k = 0; k < 8; k++) {
      const x = 40 + k * 44;
      svg.append(s("rect", { x, y: top, width: 30, height, fill: "none", stroke: C.border, rx: 2 }));
      const bar = s("rect", { x, width: 30, y: top + height, height: 0, fill: C.blue, rx: 2 });
      bars.push(bar);
      svg.append(bar, label(x + 15, top + height + 15, String(k + 1), { "font-size": 11 }));
    }
    svg.append(label(40 + 4 * 44 - 7, 20, "light in each of the 8 channels", { "font-size": 12 }));
    const score = (x: number, title: string, color: string) => {
      svg.append(s("rect", { x, y: top, width: 70, height, fill: "none", stroke: C.border, rx: 3 }));
      const fill = s("rect", { x, width: 70, y: top + height, height: 0, fill: color, rx: 3, opacity: 0.9 });
      const value = label(x + 35, top - 14, "", { fill: C.fg, "font-size": 16, "font-weight": 600 });
      svg.append(fill, value, label(x + 35, top + height + 16, title, { "font-size": 12 }));
      return (fraction: number) => {
        const filled = height * Math.min(1, Math.max(0, fraction));
        set(fill, { y: top + height - filled, height: filled });
        value.textContent = `${(100 * fraction).toFixed(1)} %`;
      };
    };
    svg.append(line(440, top - 10, 440, top + height + 24, { stroke: C.border }));
    const total = score(490, "total power", C.orange);
    const worst = score(620, "weakest channel", C.green);
    stage.append(svg);
    const readouts = readoutRow();
    let shift = 127;
    let roll = 0;
    const update = () => {
      const powers = arrayPowers(shift, roll);
      powers.forEach((power, k) => {
        const filled = height * Math.min(1, power);
        set(bars[k], { y: top + height - filled, height: filled });
      });
      const mean = powers.reduce((a, b) => a + b, 0) / 8;
      total(mean);
      worst(Math.min(...powers));
      const fooled = mean > 0.8 && Math.min(...powers) < 0.5;
      readouts.set([["", fooled ? "Total power looks fine. The weakest channel says otherwise." : "Both scores agree here."]]);
    };
    const shiftSlider = slider({ label: "sideways shift", min: 0, max: 140, step: 0.5, value: shift, format: (v) => `${v.toFixed(1)} µm`, onInput: (v) => ((shift = v), update()), testid: "slider-x" });
    const rollSlider = slider({ label: "roll", min: 0, max: 8, step: 0.1, value: roll, format: (v) => `${v.toFixed(1)} mrad`, onInput: (v) => ((roll = v), update()) });
    controls.append(
      shiftSlider.row,
      rollSlider.row,
      h(
        "div",
        { class: "slider-row" },
        button("One channel over (127 µm)", () => (rollSlider.set(0), shiftSlider.set(127))),
        button("Rolled by 6 mrad", () => (shiftSlider.set(0), rollSlider.set(6))),
        button("Aligned", () => (shiftSlider.set(0), rollSlider.set(0))),
      ),
      readouts.row,
    );
    update();
  },
};

const compare: Beat = {
  title: "So which search is best?",
  text: [
    "It depends on how noisy the meter is and how much a reading costs. Here the same unit is aligned by all four methods at three noise levels. Bar height is the number of readings for the whole job, including the spiral, the cure and the final checks, which are the same for everyone.",
    "Gradient ascent needs the fewest readings in every case. Dither and hill climb need the most: one pays for its circles, the other for its rejected nudges. Nelder–Mead sits in between.",
    "Fewest readings is not the whole story: what matters is that the unit passes its final check, and all of these do. That is not guaranteed. In the Lab, the metasurface with hill climb, high noise and typical placement fails. And one run per method is an anecdote, not a statistic; the script *examples/03_search.py* in the repository prints the same comparison from the Python package.",
    "In practice these are combined into a recipe: spiral to find light, check the channel pattern, climb on the fussy axes first (chapter 2's table says which), then polish all axes together.",
  ],
  takeaway: "Coarse then fine, fussy axes first, and a search matched to your noise. Then stop measuring and start gluing.",
  show({ stage, controls, index, go }: BeatContext) {
    const holder = h("div");
    stage.append(holder);
    const noises = Object.keys(index.noise_levels);
    const draw = (scenario: string) => {
      const svg = drawing(760, 330, "Readings needed by each search method at three noise levels");
      const entries = index.traces.filter((t) => t.scenario === scenario && t.start === START && t.compensated);
      const peak = Math.max(...entries.map((t) => t.n_meas)) * 1.12;
      const base = 270;
      const height = 220;
      const groupW = 220;
      for (const tick of [0, 100, 200, 300, 400, 500].filter((t) => t < peak)) {
        const y = base - (tick / peak) * height;
        svg.append(line(50, y, 750, y, { stroke: C.border, "stroke-width": 0.6 }));
        svg.append(label(44, y, String(tick), { "font-size": 11, "text-anchor": "end" }));
      }
      svg.append(label(16, base - height / 2, "readings", { "font-size": 12, transform: `rotate(-90 16 ${base - height / 2})` }));
      noises.forEach((noise, g) => {
        const x0 = 70 + g * groupW;
        svg.append(label(x0 + 88, base + 20, `${noise} noise`, { "font-size": 13, fill: C.fg }));
        index.optimizers.forEach((optimizer, k) => {
          const entry = entries.find((t) => t.noise === noise && t.optimizer === optimizer);
          if (!entry) return;
          const barH = (entry.n_meas / peak) * height;
          const x = x0 + k * 46;
          svg.append(s("rect", { x, y: base - barH, width: 38, height: barH, rx: 3, fill: OPTIMIZER_COLORS[optimizer] ?? C.blue, opacity: 0.9 }));
          svg.append(label(x + 19, base - barH - 10, String(entry.n_meas), { "font-size": 11, fill: C.fg }));
          if (!entry.pass) svg.append(label(x + 19, base - barH - 26, "✗ failed", { "font-size": 11, fill: C.red }));
        });
      });
      index.optimizers.forEach((optimizer, k) => {
        const x = 90 + k * 165;
        svg.append(s("rect", { x, y: 306, width: 12, height: 12, rx: 2, fill: OPTIMIZER_COLORS[optimizer] ?? C.blue }));
        svg.append(label(x + 18, 313, NAMES[optimizer] ?? optimizer, { "font-size": 12, "text-anchor": "start" }));
      });
      holder.replaceChildren(svg);
    };
    const picks = Object.entries(index.scenarios).map(([name, info]) => {
      const pick = button(info.title.split(" (")[0], () => {
        draw(name);
        picks.forEach((other) => other.classList.toggle("primary", other === pick));
      });
      return pick;
    });
    picks[0].classList.add("primary");
    controls.append(
      h("div", { class: "slider-row" }, ...picks, button("Compare them yourself in the Lab", () => go("lab", { scenario: SCENARIO, optimizer: "gradient-ascent", start: START, compare: "1", autoplay: "1" }))),
    );
    draw(Object.keys(index.scenarios)[0]);
  },
};

export const chapter3: Chapter = {
  title: "Finding the peak in the dark",
  subtitle: "spiral, hill climb, gradient, dither",
  beats: [fog, spiral, hillClimb, gradient, dither, nelderMead, merit, compare],
};
