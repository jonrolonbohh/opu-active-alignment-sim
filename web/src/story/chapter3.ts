// Chapter 3: finding the peak when you can only measure where you stand.

import { captionFor } from "../captions.ts";
import { Heatmap, tracePath } from "../charts/heatmap.ts";
import type { PathPoint } from "../charts/heatmap.ts";
import { OPTIMIZER_COLORS } from "../charts/base.ts";
import { loadLandscapes, loadTrace, traceId } from "../data.ts";
import { h } from "../dom.ts";
import type { Phase } from "../trace.ts";
import { arrayPowers } from "./chapter2.ts";
import { FONTS } from "../theme.ts";
import { Animator, button, C, drawing, ease, label, lerp, line, monoNumbers, readoutRow, reducedMotion, s, set, slider } from "./kit.ts";
import { fadeIn, fillTo, travel } from "./moves.ts";
import { Playback } from "./playback.ts";
import { HOLD_MS } from "./steps.ts";
import type { Beat, BeatContext, Chapter } from "./story.ts";

const SCENARIO = "fiber-array";
const NOISE = "medium";
const START = "B";
/** At time t (0…1): a short pause at `from`, then an ease over to `to` (the reader's value), where it stays. */
const slideTo = (t: number, from: number, to: number): number =>
  t >= 1 ? to : lerp(from, to, ease(Math.min(1, Math.max(0, (t - 0.15) / 0.85))));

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
  // step 1 — paragraph 1 — the dark square fades in: the station's view, with the peak somewhere inside it
  // step 2 — paragraph 2 — the readings row appears (readings taken 0, best so far 0 %): where each click's
  //                        reading is counted; the map takes clicks from here on (or at once: a click interrupts)
  // step 3 — paragraph 3 — (picture complete) the cost of a reading is in the words
  // step 4 — paragraph 4 — (picture complete) the merit function is in the words
  // outro — the takeaway
  // The build-up never lifts the fog itself (that would give the game away); the map keeps whatever
  // look the reader left it in, so after "Lift the fog" a Replay builds up the lifted map.
  async show({ stage, controls, build }: BeatContext) {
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

    build.step({ reveal: [box] });
    build.step({ reveal: [readouts.row] });
    build.step({});
    build.step({ hold: 2000 });
  },
};

/** One step of a replay's build-up. */
interface ReplayStep {
  hold?: number;
  /**
   * How the map looks from this step on: "hill" shows the hill the station cannot see, "station" only
   * what the station has measured (the fog), "reader" the look the reader left it in (the finished
   * look). A change fades over. Default: as the step before; the first step's default is "reader".
   */
  map?: "hill" | "station" | "reader";
  /** The caption and the readings (the run's first reading) appear in this step. */
  readings?: boolean;
}

interface ReplayOptions {
  optimizer: string;
  phases: Phase[];
  view: "coarse" | "fine";
  fogged: boolean;
  /** The build-up: the map fades in with the start point at the first step; the run starts as the outro begins. */
  steps: ReplayStep[];
}

const FADE_MS = 700;

/**
 * Replay part of a recorded run on the merit map, with a plain-language caption.
 *
 * The build-up introduces the scene (the map, the start point and its first reading); the run is
 * the finished state. The hand-over: the run is driven by the beat's animator but draws only while
 * `owner`, the build-up animator that started it, is live. Each build-up's last step starts it, once,
 * when its hold ends (the moment the outro begins), or at once when the build-up is interrupted or
 * motion is reduced (finish() resolves that wait). The frame's Replay stops that build-up's animator,
 * which halts the run on the next frame (the scene is hidden by the engine at the same moment), and
 * the new build-up's first step puts the run back at its beginning; a stopped animator's wait never
 * resolves, so an old build-up can never start the run again, and there is only ever one loop.
 */
async function replay({ stage, controls, animator, build, go }: BeatContext, options: ReplayOptions): Promise<void> {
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
  let fogged = options.fogged; // the reader's choice; the build-up always ends on it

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
  const playback = new Playback(events.length, Math.max(6, events.length / 14));
  const toggle = button("Pause", () => {
    handOver();
    playback.toggle();
    sync();
  });
  // once the run has finished, "Play" runs it again from the start
  const sync = () => (toggle.textContent = playback.playing ? "Pause" : "Play");
  const mapToggle = button(options.fogged ? "Show the hidden map" : "Hide the map (what the station sees)", () => {
    handOver();
    map.fog = !map.fog;
    fogged = map.fog;
    mapToggle.textContent = map.fog ? "Show the hidden map" : "Hide the map (what the station sees)";
    map.redraw();
  });
  controls.append(
    h(
      "div",
      { class: "slider-row" },
      toggle,
      button("Replay", () => {
        handOver();
        playback.restart();
        sync();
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

  // --- the run, and its hand-over from the build-up (see above) ---
  let owner: Animator | null = null;
  /** The animator of the build-up whose last step has started (it starts the run). */
  let finale: Animator | null = null;
  let now = 0; // the run's clock, in the loop's seconds
  animator.loop((seconds) => {
    now = seconds;
    if (owner === null || !owner.active) return; // held: a build-up is introducing the scene
    showStep(playback.tick(seconds));
    sync();
  });
  /** Start the run from its beginning, once per build-up (`a` is that build-up's animator). */
  const begin = (a: Animator) => {
    if (owner === a || !a.active) return;
    owner = a;
    map.fog = fogged;
    map.setPath(path);
    shown = -1;
    // with reduced motion there is no animation: show the finished search instead
    if (reducedMotion()) {
      showStep(events.length - 1);
      return;
    }
    playback.playing = false;
    playback.tick(now); // the clock to now, so the run starts at its first reading
    playback.restart();
    showStep(0);
    sync();
  };
  /**
   * The run's own buttons act on the run: a press during the build-up has already finished it (the
   * controls interrupt it), so make sure the run has started before acting, whatever order the
   * interruption's wait and the click arrive in.
   */
  const handOver = () => {
    if (build.state === "done" && finale) begin(finale);
  };

  // --- the build-up: the map and its look ---
  let fading: HTMLCanvasElement | null = null;
  /** Whether the map is fogged after step k (the reader's choice is read live). */
  const lookAt = (k: number): boolean => {
    const look = options.steps.slice(0, k + 1).reverse().find((step) => step.map)?.map ?? "reader";
    return look === "reader" ? fogged : look === "station";
  };
  /** Show the map fogged or not at once, dropping any fade a stopped step left behind. */
  const setLook = (fog: boolean) => {
    fading?.remove();
    fading = null;
    if (map.fog === fog) return;
    map.fog = fog;
    map.redraw();
  };
  /** Change the map's look, fading over from a picture of how it looked. */
  const fadeLook = (a: Animator, fog: boolean) => {
    if (map.fog === fog) return;
    const before = document.createElement("canvas");
    before.width = map.canvas.width;
    before.height = map.canvas.height;
    before.getContext("2d")?.drawImage(map.canvas, 0, 0);
    Object.assign(before.style, { position: "absolute", inset: "0", pointerEvents: "none" });
    box.append(before);
    fading = before;
    map.fog = fog;
    map.redraw();
    void fillTo(a, (opacity) => {
      if (opacity > 0) {
        before.style.opacity = String(opacity);
        return;
      }
      before.remove();
      if (fading === before) fading = null;
    }, 1, 0, FADE_MS);
  };
  const last = options.steps.length - 1;
  options.steps.forEach((step, k) => {
    const hold = step.hold ?? HOLD_MS;
    build.step({
      hold,
      reveal: [...(k === 0 ? [box] : []), ...(step.readings ? [caption, readouts.row] : [])],
      play: (a) => {
        if (k === 0) {
          // start state: the run held at its beginning, the map at the start point
          owner = null;
          map.setPath(path);
          shown = -1;
          showStep(0);
          playback.restart();
          sync();
          setLook(lookAt(0));
        } else {
          setLook(lookAt(k - 1)); // start state: as the step before left it
          fadeLook(a, lookAt(k));
        }
        if (k === last) {
          finale = a;
          void a.wait(hold).then(() => begin(a));
        }
      },
    });
  });
}

const spiral: Beat = {
  title: "First, find any light at all",
  text: [
    "When the part is first set down it may be 100 µm from where it should be, while the spot of light is only about 10 µm across. Almost everywhere the meter reads zero. On flat ground there is no slope to follow, so clever methods have nothing to work with.",
    "So the first move is simple and thorough: step outward in a **spiral** from the starting position, taking a reading at each step, until the meter shows anything at all. That moment is called **first light**.",
    "Then one sanity check before climbing. Remember the false summit from chapter 2? The station looks at the pattern across the eight channels. If the light is landing one channel over, it jumps one whole channel spacing (127 µm) and carries on from there. Watch for the jump at the end of this replay.",
  ],
  takeaway: "The coarse search only has to find the foothills. Its step must be smaller than the patch of light, or it can step right over it.",
  // step 1 — paragraph 1 — the hidden map fades in: a small patch of light around the cross (where the part
  //                        should be), flat dark ground everywhere else, and the start point far out on it
  // step 2 — paragraph 2 — the fog falls (what the station sees): only its first reading, at the start point;
  //                        the caption (spiral scan) and the readings (light now 0 %) appear
  // step 3 — paragraph 3 — (picture complete) the channel check is in the words; the replay shows the jump
  // outro — the takeaway; the run starts as it begins and traces the spiral reading by reading
  show: (context) =>
    replay(context, {
      optimizer: "hill-climb",
      phases: ["coarse"],
      view: "coarse",
      fogged: true,
      steps: [{ map: "hill", hold: 2600 }, { map: "reader", readings: true, hold: 2400 }, { hold: 2400 }],
    }),
};

const hillClimb: Beat = {
  title: "Hill climb: try a step, keep it if it helped",
  text: [
    "The simplest idea that works. Nudge one axis a little and take a reading. Better? Keep the nudge and try again. Worse? Undo it, try the other direction, then move on to the next axis.",
    "When no nudge helps any more you are near the top *for that step size*. So halve the step and repeat, until the steps are smaller than you care about.",
    "It never needs to know the shape of the hill, which makes it very hard to break. The price is that it moves one axis at a time, in a staircase, and spends readings on nudges that turn out to be worse.",
  ],
  takeaway: "Hill climb: simple and dependable, but it takes the stairs.",
  // step 1 — paragraph 1 — what the station has: the dark square with one reading, at the start point;
  //                        the caption and the readings (light now …) appear
  // step 2 — paragraph 2 — the fog lifts: the hill, with the cross at the top it gets near
  // step 3 — paragraph 3 — (picture complete) never needing the hill's shape, and the staircase, show in the run
  // outro — the takeaway; the run starts as it begins and traces the staircase
  show: (context) =>
    replay(context, {
      optimizer: "hill-climb",
      phases: ["fine", "polish"],
      view: "fine",
      fogged: false,
      steps: [{ map: "station", readings: true }, { map: "reader" }, {}],
    }),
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
  // step 1 — paragraph 1 — what the station has: the dark square with one reading, at the start point;
  //                        the caption and the readings (light now …) appear
  // step 2 — paragraph 2 — the fog lifts: the hill, so "straight up the steepest direction" and the
  //                        flattening top can be seen
  // step 3 — paragraph 3 — (picture complete) gradient descent is in the words
  // step 4 — paragraph 4 — (picture complete) speed and noise are in the words
  // outro — formula terms one by one, then the takeaway; the run starts as the outro begins
  show: (context) =>
    replay(context, {
      optimizer: "gradient-ascent",
      phases: ["fine", "polish"],
      view: "fine",
      fogged: false,
      steps: [{ map: "station", readings: true }, { map: "reader" }, {}, { hold: 2000 }],
    }),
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
  // step 1 — paragraph 1 — what the station has: the dark square with one reading, at the start point;
  //                        the caption and the readings (light now …) appear
  // step 2 — paragraph 2 — the fog lifts: the hill and its peak, which one side of the circle is nearer to
  // step 3 — paragraph 3 — (picture complete) why flicker cancels is in the words
  // step 4 — paragraph 4 — (picture complete) the cost and the benefit are in the words
  // outro — the takeaway; the run starts as it begins and traces the circles
  show: (context) =>
    replay(context, {
      optimizer: "dither-gradient",
      phases: ["fine", "polish"],
      view: "fine",
      fogged: false,
      steps: [{ map: "station", readings: true }, { map: "reader" }, {}, { hold: 2000 }],
    }),
};

const nelderMead: Beat = {
  title: "Nelder–Mead: a tumbling triangle",
  text: [
    "A different idea: do not measure slopes at all. Keep a small shape made of test points (a triangle, when moving in two directions) and take a reading at each corner.",
    "Find the **worst** corner and flip it through the opposite side, so the triangle tumbles uphill. If the flip was a big success, stretch further that way. If it failed, pull in toward the best corner.",
    "The shape resizes itself: big tumbles far from the peak, tiny ones close to it. It never needs a slope. On a noisy hill it can be tricked into shrinking too early.",
  ],
  takeaway: "Nelder–Mead: a self-adjusting search that needs no slopes. A sound general-purpose choice.",
  // step 1 — paragraph 1 — what the station has: the dark square with one reading, at the start point;
  //                        the caption and the readings (light now …) appear
  // step 2 — paragraph 2 — the fog lifts: the hill the triangle will tumble up, with the cross at its peak
  // step 3 — paragraph 3 — (picture complete) the resizing shows in the run
  // outro — the takeaway; the run starts as it begins and tumbles the triangle uphill
  show: (context) =>
    replay(context, {
      optimizer: "nelder-mead",
      phases: ["fine", "polish"],
      view: "fine",
      fogged: false,
      steps: [{ map: "station", readings: true }, { map: "reader" }, {}],
    }),
};

const merit: Beat = {
  title: "What exactly should the search maximise?",
  text: [
    "Every method so far climbs whatever number you hand it. Choose that number badly and the search will faithfully climb to the wrong place.",
    "**Total power** is the obvious choice: add up the light in all channels.",
    "But slide the block one channel sideways. Total power says 87.5 %, which looks like success, while one channel is completely dark.",
    "**Weakest channel** scores a position by its worst channel. It cannot be fooled that way, and it punishes roll, which starves the end channels first.",
    "For the metasurface the score is built from the whole measured matrix: reward light that lands on the *right* pixel, subtract the worst leak onto a *wrong* pixel, and subtract unevenness between channels. This simulator calls it **matrix fidelity**.",
  ],
  formula: "M = \\underbrace{\\text{mean}(H_{ii})}_{\\text{right place}} - \\underbrace{\\max_{i\\ne j}|H_{ij}|}_{\\text{worst leak}} - \\tfrac12\\underbrace{\\text{spread}(H_{ii})}_{\\text{unevenness}}",
  takeaway: "The merit function is where you tell the machine what *good* means. Total light is not always it.",
  // (Paragraph 2 of the original text is split in two, words unchanged: total power, then the sideways slide.)
  // step 1 — paragraph 1 — (nothing yet: only the empty frames) the words say a search climbs whatever number it is handed
  // step 2 — paragraph 2 — total power: the light in each of the 8 channels fills in, with the block aligned;
  //                        then their average rises out of the bars as the total's value (100.0 %, orange
  //                        while it travels), lands above the orange gauge, and the gauge fills
  // step 3 — paragraph 3 — the shift slider slides the block one channel sideways (to the reader's 127 µm):
  //                        one channel goes dark while the total settles at 87.5 %
  // step 4 — paragraph 4 — weakest channel: the value of the darkest channel (0.0 %) rises out of it and
  //                        lands above the green gauge (green while it travels), which fills to it; the
  //                        verdict below appears
  // step 5 — paragraph 5 — (picture complete) matrix fidelity is in the words and the formula
  // outro — formula terms one by one, then the takeaway
  show({ stage, controls, build }: BeatContext) {
    const svg = drawing(760, 300, "Channel powers with two different scores: total power and weakest channel");
    const bars: SVGRectElement[] = [];
    const top = 40;
    const height = 200;
    const barX = (k: number) => 40 + k * 44;
    for (let k = 0; k < 8; k++) {
      const x = barX(k);
      svg.append(s("rect", { x, y: top, width: 30, height, fill: "none", stroke: C.border, rx: 2 }));
      const bar = s("rect", { x, width: 30, y: top + height, height: 0, fill: C.blue, rx: 2 });
      bars.push(bar);
      svg.append(bar, label(x + 15, top + height + 15, String(k + 1), { "font-size": 11 }));
    }
    const header = label(40 + 4 * 44 - 7, 20, "light in each of the 8 channels", { "font-size": 12 });
    svg.append(header);
    /** A score's gauge: a frame, a fill, its value above it (in mono) and its name below. */
    const score = (x: number, title: string, color: string) => {
      svg.append(s("rect", { x, y: top, width: 70, height, fill: "none", stroke: C.border, rx: 3 }));
      const fill = s("rect", { x, width: 70, y: top + height, height: 0, fill: color, rx: 3, opacity: 0.9 });
      const value = label(x + 35, top - 14, "", { fill: C.fg, "font-size": 16, "font-weight": 600, "font-family": FONTS.mono });
      const name = label(x + 35, top + height + 16, title, { "font-size": 12 });
      svg.append(fill, value, name);
      return {
        color,
        parts: [fill, value, name],
        value,
        at: [x + 35, top - 14] as [number, number],
        /** Show the score `fraction`, with the gauge filled to `share` of it (for the build-up). */
        show(fraction: number, share = 1) {
          const filled = share * height * Math.min(1, Math.max(0, fraction));
          set(fill, { y: top + height - filled, height: filled });
          value.textContent = `${(100 * fraction).toFixed(1)} %`;
        },
      };
    };
    svg.append(line(440, top - 10, 440, top + height + 24, { stroke: C.border }));
    const total = score(490, "total power", C.orange);
    const worst = score(620, "weakest channel", C.green);
    monoNumbers(svg);
    stage.append(svg);
    const readouts = readoutRow();
    // the reader's values; the demonstrations below never change them
    let shift = 127;
    let roll = 0;
    /** The picture for a shift and a roll; `fills` say how far the bars and the two gauges have filled (0…1). */
    const draw = (shiftAt: number, rollAt: number, fills: [number, number, number] = [1, 1, 1]) => {
      const powers = arrayPowers(shiftAt, rollAt);
      powers.forEach((power, k) => {
        const filled = fills[0] * height * Math.min(1, power);
        set(bars[k], { y: top + height - filled, height: filled });
      });
      const mean = powers.reduce((a, b) => a + b, 0) / 8;
      total.show(mean, fills[1]);
      worst.show(Math.min(...powers), fills[2]);
      const fooled = mean > 0.8 && Math.min(...powers) < 0.5;
      readouts.set([["", fooled ? "Total power looks fine. The weakest channel says otherwise." : "Both scores agree here."]]);
    };
    const update = () => draw(shift, roll);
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

    /** Move the shift slider's thumb and draw the picture for that shift, without touching the reader's value. */
    const demo = (shiftAt: number, fills?: [number, number, number]) => {
      shiftSlider.show(shiftAt);
      draw(shiftAt, roll, fills);
    };
    /**
     * Carry a gauge's value from `from` to its place, in the gauge's colour while it moves and back in
     * its own colour when it lands (also when finished early). It stays unseen until it sets off.
     */
    const carry = (a: Animator, gauge: typeof total, from: [number, number], delay: number) => {
      void travel(a, gauge.value, from, gauge.at, 900, delay);
      // as long as the travel and after it: fadeIn clears `translate` when it ends, so a shorter fade
      // would drop the tag to its resting place for one frame mid-flight
      void fadeIn(a, gauge.value, 900, { delay });
      void fillTo(a, (t) => set(gauge.value, { fill: t >= 1 ? C.fg : gauge.color }), 0, 1, 900, delay);
    };
    const middle = (barX(3) + barX(4) + 30) / 2;
    build.step({ hold: 1600 });
    build.step({
      hold: 3000,
      reveal: [header, ...bars, ...total.parts],
      play: (a) => {
        demo(0, [0, 0, 0]); // start state: the block aligned, no light in the bars or the gauge yet
        // one timed run draws both fills (bars 0–0.8 s, gauge 1.7–2.3 s): two separate moves would both
        // redraw the bars every frame, and a delayed one would hold them full from the start
        const ms = 2300;
        const share = (t: number, from: number, to: number) => (t >= 1 ? 1 : ease(Math.min(1, Math.max(0, (t * ms - from) / (to - from)))));
        void a.run(ms, (t) => demo(0, [share(t, 0, 800), share(t, 1700, 2300), 0]));
        carry(a, total, [middle, top + 20], 900);
      },
    });
    build.step({
      hold: 2600,
      play: (a) => {
        demo(0, [1, 1, 0]); // start state: aligned, total power shown
        void a.run(2400, (t) => demo(slideTo(t, 0, shift), [1, 1, 0]));
      },
    });
    build.step({
      hold: 2200,
      reveal: [...worst.parts, readouts.row],
      play: (a) => {
        demo(shift, [1, 1, 0]); // start state: the reader's shift, the weakest-channel gauge empty
        const powers = arrayPowers(shift, roll);
        const darkest = powers.indexOf(Math.min(...powers));
        const from: [number, number] = [barX(darkest) + 15, top + height - height * Math.min(1, powers[darkest]) - 12];
        carry(a, worst, from, 0);
        void fillTo(a, (share) => demo(shift, [1, 1, share]), 0, 1, 600, 800);
      },
    });
    build.step({ hold: 1600 });
  },
};

const compare: Beat = {
  title: "So which search is best?",
  text: [
    "It depends on how noisy the meter is and how much a reading costs. Here the same unit is aligned by all four methods at three noise levels. Bar height is the number of readings for the whole job, including the spiral, the cure and the final checks, which are the same for everyone.",
    "Gradient ascent needs the fewest readings in every case. Dither and hill climb need the most: one pays for its circles, the other for its rejected nudges. Nelder–Mead sits in between.",
    "Fewest readings is not the whole story: what matters is that the unit passes its final check, and all of these do. That is not guaranteed: with enough noise any of these methods can stall short of the peak. And one run per method is an anecdote, not a statistic; the script *examples/03_search.py* in the repository prints the same comparison from the Python package.",
    "In practice these are combined into a recipe: spiral to find light, check the channel pattern, climb on the fussy axes first (chapter 2's table says which), then polish all axes together.",
  ],
  takeaway: "Coarse then fine, fussy axes first, and a search matched to your noise. Then stop measuring and start gluing.",
  // step 1 — paragraph 1 — the three noise levels and the four methods (the legend) appear; then a bar for
  //                        each method at each noise level grows from the floor: its height is the readings used
  // step 2 — paragraph 2 — the number of readings appears over every bar, so fewest and most can be read off
  // step 3 — paragraph 3 — whether each unit passed: any "✗ failed" marks appear (none for this joint)
  // step 4 — paragraph 4 — (picture complete) the recipe is in the words; the joint buttons work once it ends
  // outro — the takeaway
  // Built with the first joint; the buttons redraw the groups in place, so a replay builds up the joint on screen.
  show({ stage, controls, build, index, go }: BeatContext) {
    const svg = drawing(760, 330, "Readings needed by each search method at three noise levels");
    const noises = Object.keys(index.noise_levels);
    const base = 270;
    const height = 220;
    const groupW = 220;
    // one group per kind of thing, so the build-up can reveal each kind while a button redraws them
    const grid = s("g");
    const groups = s("g");
    const bars = s("g");
    const counts = s("g");
    const fails = s("g");
    const legend = s("g");
    svg.append(grid, groups, bars, counts, fails, legend);
    stage.append(h("div", {}, svg));
    index.optimizers.forEach((optimizer, k) => {
      const x = 90 + k * 165;
      legend.append(s("rect", { x, y: 306, width: 12, height: 12, rx: 2, fill: OPTIMIZER_COLORS[optimizer] ?? C.blue }));
      legend.append(label(x + 18, 313, NAMES[optimizer] ?? optimizer, { "font-size": 12, "text-anchor": "start" }));
    });
    /** Each bar grown a share t of its height (for the build-up). */
    let grow = (_t: number) => {};
    const draw = (scenario: string) => {
      for (const group of [grid, groups, bars, counts, fails]) group.replaceChildren();
      const entries = index.traces.filter((t) => t.scenario === scenario && t.start === START && t.compensated);
      const peak = Math.max(...entries.map((t) => t.n_meas)) * 1.12;
      for (const tick of [0, 100, 200, 300, 400, 500].filter((t) => t < peak)) {
        const y = base - (tick / peak) * height;
        grid.append(line(50, y, 750, y, { stroke: C.border, "stroke-width": 0.6 }));
        grid.append(label(44, y, String(tick), { "font-size": 11, "text-anchor": "end" }));
      }
      grid.append(label(16, base - height / 2, "readings", { "font-size": 12, transform: `rotate(-90 16 ${base - height / 2})` }));
      const growers: ((t: number) => void)[] = [];
      noises.forEach((noise, g) => {
        const x0 = 70 + g * groupW;
        groups.append(label(x0 + 88, base + 20, `${noise} noise`, { "font-size": 13, fill: C.fg }));
        index.optimizers.forEach((optimizer, k) => {
          const entry = entries.find((t) => t.noise === noise && t.optimizer === optimizer);
          if (!entry) return;
          const barH = (entry.n_meas / peak) * height;
          const x = x0 + k * 46;
          const bar = s("rect", { x, y: base - barH, width: 38, height: barH, rx: 3, fill: OPTIMIZER_COLORS[optimizer] ?? C.blue, opacity: 0.9 });
          bars.append(bar);
          growers.push((t) => set(bar, { y: base - t * barH, height: t * barH }));
          counts.append(label(x + 19, base - barH - 10, String(entry.n_meas), { "font-size": 11, fill: C.fg }));
          if (!entry.pass) fails.append(label(x + 19, base - barH - 26, "✗ failed", { "font-size": 11, fill: C.red }));
        });
      });
      grow = (t) => growers.forEach((one) => one(t));
      monoNumbers(svg);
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

    build.step({
      hold: 2600,
      reveal: [groups, legend, bars],
      play: (a) => {
        grow(0); // start state: no bars yet
        void fillTo(a, (t) => grow(t), 0, 1, 1000, 700);
      },
    });
    build.step({ reveal: [counts] });
    build.step({ reveal: [fails] });
    build.step({ hold: 2000 });
  },
};

export const chapter3: Chapter = {
  title: "Finding the peak in the dark",
  subtitle: "spiral, hill climb, gradient, dither",
  beats: [fog, spiral, hillClimb, gradient, dither, nelderMead, merit, compare],
};
