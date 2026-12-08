// Chapter 4: glue moves things. Cure shift, aiming off on purpose, and the final check.

import { MatrixView } from "../charts/matrix.ts";
import { PHASE_COLORS } from "../charts/base.ts";
import { loadTrace, traceId } from "../data.ts";
import { h } from "../dom.ts";
import { FONTS, mix, SCENE } from "../theme.ts";
import { lateralCoupling, SMF28 } from "../physics/coupling.ts";
import type { StepEvent, Trace } from "../trace.ts";
import { Animator, arrow, button, C, curve, drawing, ease, label, lerp, line, monoNumbers, pathData, plotFrame, readoutRow, reducedMotion, s, set, slider } from "./kit.ts";
import type { PlotFrame } from "./kit.ts";
import { drawOn, fadeIn, fillTo, numberTag, tagWidth, travel } from "./moves.ts";
import type { Step } from "./buildup.ts";
import { atLastStop } from "./playback.ts";
import { HOLD_MS } from "./steps.ts";
import type { Beat, BeatContext, Chapter } from "./story.ts";

const W = 760;
const BOND_PHASES = ["tack", "cure", "release"];
/** The same unit bonded twice: without and with the pre-compensation offset. */
const pair = (scenario: string): Promise<[Trace, Trace]> =>
  Promise.all([
    loadTrace(traceId(scenario, "gradient-ascent", "medium", "A", false)),
    loadTrace(traceId(scenario, "gradient-ascent", "medium", "A", true)),
  ]);
const percent = (fraction: number): string => `${(100 * fraction).toFixed(1)} %`;
const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** At time t (0…1): out from `from` (the reader's value) to `to`, a pause there, and back to `from`. */
const outAndBack = (t: number, from: number, to: number): number =>
  t >= 1 ? from : lerp(from, to, ease(clamp((t - 0.05) / 0.3, 0, 1)) * (1 - ease(clamp((t - 0.7) / 0.3, 0, 1))));

/** Move a `numberTag` so it is centred on (x, y) and shows `text`, resizing its pill to fit. */
function placeTag(tag: SVGGElement, x: number, y: number, text: string): void {
  const width = tagWidth(text);
  set(tag.querySelector("rect")!, { x: x - width / 2, y: y - 12, width });
  const value = tag.querySelector("text")!;
  set(value, { x, y });
  value.textContent = text;
}

/** Where the shift tag rests: right of the "where it should be" line, above the part. */
const SHIFT_AT: [number, number] = [470, 88];

const shrink: Beat = {
  title: "Glue shrinks as it sets",
  text: [
    "The part is in the perfect spot. It now has to stay there for years, so it is glued: a bead of liquid adhesive that hardens when ultraviolet (UV) light shines on it.",
    "Hardening means the glue's molecules link up and pack closer together. Closer packing means the glue **shrinks**. This simulation assumes about 1 % in every direction, which is deliberately pessimistic: low-shrink optical adhesives are nearer 0.4 %.",
    "One percent sounds like nothing. But the bead is about 500 µm long, so it wants to shorten by 5 µm, and it drags the part along. If the glue were perfectly even the pulls from each side would cancel. It never is. Here one side pulls 24 % harder, and the part ends up 1.3 µm away: half of the entire 1 dB tolerance from chapter 2.",
    "This movement has a name: **cure shift**.",
  ],
  formula: "\\text{shift}\\approx\\underbrace{1.1\\,\\%}_{\\text{shrinkage}}\\times\\underbrace{500\\,\\mu\\text{m}}_{\\text{bead length}}\\times\\underbrace{0.24}_{\\text{lopsidedness}}\\approx 1.3\\,\\mu\\text{m}",
  takeaway: "Perfect alignment before gluing is not the goal. Perfect alignment **after** gluing is.",
  // step 1 — paragraph 1 — the part on its perfect spot (its centre on the green "where it should be" line),
  //                        then the bead of liquid glue fades in under it
  // step 2 — paragraph 2 — the glue shrinks: its two red pulls slide out from the part, one each side
  // step 3 — paragraph 3 — "more glue here" / "less here" and the magnification note appear; the slider sets
  //                        the glue to 100 % and back to the reader's value: the part is dragged toward the bigger
  //                        bead; while it rests there the shift (1.32 µm, red) rises out of the gap between the
  //                        part's centre and the green line, lands beside the line and keeps reading the shift live
  // step 4 — paragraph 4 — (picture complete) the name, cure shift, is in the words
  // outro — formula terms one by one, then the takeaway
  show({ stage, controls, build }: BeatContext) {
    const svg = drawing(W, 320, "Cross-section of a part on a bead of glue that is thicker on one side");
    const scale = 22; // pixels per micron of part motion (hugely magnified)
    svg.append(s("rect", { x: 60, y: 250, width: 640, height: 50, fill: SCENE.chip, stroke: C.blue }));
    svg.append(label(380, 276, "base (fixed)", { "font-size": 13 }));
    const glue = s("path", { stroke: "none", opacity: 0.9 });
    const part = s("rect", { width: 300, height: 110, fill: mix(C.panel, C.blue, 0.2), stroke: C.blue, "stroke-width": 1.5, rx: 3 });
    const partLabel = label(0, 0, "the part", { fill: C.fg });
    const target = line(380, 60, 380, 250, { stroke: C.green, "stroke-dasharray": "5 4" });
    const centre = line(0, 70, 0, 240, { stroke: C.orange, "stroke-width": 2 });
    svg.append(glue, part, partLabel, target, centre);
    const targetLabel = label(380, 46, "where it should be", { fill: C.green, "font-size": 12 });
    svg.append(targetLabel);
    const pullBig = s("g");
    const pullSmall = s("g");
    svg.append(pullBig, pullSmall);
    const moreGlue = label(120, 222, "more glue here", { "font-size": 12, fill: C.yellow });
    const lessGlue = label(640, 222, "less here", { "font-size": 12, fill: C.yellow });
    const magnified = label(380, 312, "(motion magnified several thousand times)", { "font-size": 11 });
    svg.append(moreGlue, lessGlue, magnified);
    // the cure shift, made in the gap between the part's centre and the green line
    const shiftTag = numberTag(SHIFT_AT[0], SHIFT_AT[1], "shift 0.00 µm", C.red);
    svg.append(shiftTag);
    monoNumbers(svg);
    stage.append(svg);
    const readouts = readoutRow();
    const update = (cure: number) => {
      const shrinkage = 0.011 * cure;
      const shift = shrinkage * 500 * 0.24; // microns, toward the bigger fillet
      const sink = shrinkage * 25;
      const x = 380 - 150 - shift * scale;
      const y = 120 + sink * scale * 2;
      set(part, { x, y });
      set(partLabel, { x: x + 150, y: y + 55 });
      set(centre, { x1: x + 150, x2: x + 150 });
      const bottom = y + 110;
      // glue: a layer under the part, a big fillet on the left and a small one on the right
      set(glue, {
        d: `M${x - 86},250 Q${x - 20},${250 - 8} ${x},${bottom - 46} L${x},${bottom} L${x + 300},${bottom} L${x + 300},${bottom - 18} Q${x + 312},250 ${x + 336},250 Z`,
        fill: mix(SCENE.glueWet, SCENE.glueCured, cure),
      });
      pullBig.replaceChildren(arrow(x - 10, bottom - 24, x - 10 - 18 - 60 * cure, bottom - 24, C.red, 3));
      pullSmall.replaceChildren(arrow(x + 310, bottom - 10, x + 310 + 8 + 16 * cure, bottom - 10, C.red, 2));
      placeTag(shiftTag, SHIFT_AT[0], SHIFT_AT[1], `shift ${shift.toFixed(2)} µm`);
      readouts.set([
        ["hardened", `${(100 * cure).toFixed(0)} %`],
        ["part pulled sideways", `${shift.toFixed(2)} µm`],
        ["light still getting through", percent(lateralCoupling(shift, SMF28.waist_um))],
      ]);
    };
    let cure = 0; // the reader's value; the demonstration below never changes it
    const setting = slider({ label: "how far the glue has set", min: 0, max: 1, step: 0.01, value: 0, format: (v) => `${(100 * v).toFixed(0)} %`, onInput: (v) => ((cure = v), update(v)), testid: "slider-x" });
    controls.append(setting.row, readouts.row);
    update(0);

    /** Move the slider's thumb and draw the picture for `v`, without touching the reader's value. */
    const demo = (v: number) => {
      setting.show(v);
      update(v);
    };
    build.step({
      hold: 2200,
      reveal: [part, partLabel, centre, target, targetLabel, glue],
      play: (a) => {
        demo(cure); // start state: the reader's value (a replay may have stopped the demonstration part-way)
        void fadeIn(a, glue, 500, { dy: 6, delay: 800 });
      },
    });
    build.step({
      hold: 2000,
      reveal: [pullBig, pullSmall],
      play: (a) => {
        void fadeIn(a, pullBig, 500, { dx: 10 });
        void fadeIn(a, pullSmall, 500, { dx: -6 });
      },
    });
    // The slide reaches 100 % at 1.2 s and rests there until 2.4 s: the shift rises out of the gap during
    // that rest, reading 1.32 µm, and keeps reading the shift as the glue goes back to the reader's value.
    build.step({
      hold: 3600,
      reveal: [moreGlue, lessGlue, magnified, shiftTag],
      play: (a) => {
        demo(cure); // start state: the reader's value
        void a.run(3400, (t) => demo(outAndBack(t, cure, 1)));
        const full = 380 - 0.011 * 500 * 0.24 * scale; // the part's centre at 100 %
        void travel(a, shiftTag, [(full + 380) / 2, 95], SHIFT_AT, 700, 1250);
        // unseen until it rises; as long as the travel and started after it, so it ends last (its last frame
        // clears the inline translate, which must not happen while the tag is still flying)
        void fadeIn(a, shiftTag, 700, { delay: 1250 });
      },
    });
    build.step({ hold: 2000 });
  },
};

interface CureSeries {
  time: number[];
  position: number[];
  light: number[];
  phase: string[];
}

function cureSeries(trace: Trace, axis: number): CureSeries {
  const events: StepEvent[] = trace.events.filter((event) => BOND_PHASES.includes(event.phase));
  const start = events[0].t_s;
  return {
    time: events.map((event) => event.t_s - start),
    position: events.map((event) => (event.truth?.q_true ?? event.q)[axis]),
    light: events.map((event) => event.merit),
    phase: events.map((event) => event.phase),
  };
}

/** How long the run takes to play the whole cure. */
const RUN_MS = 9000;
/** The time slider's step, in seconds. */
const TIME_STEP = 0.1;

/** What the cure plot hands its build-up: the parts to reveal, and where things sit at time 0. */
interface CureScene {
  frames: PlotFrame[];
  /** Per stage (tack, cure, release): its shading in both plots and its name. */
  shading: Record<string, SVGElement[]>;
  perfect: SVGElement[];
  limit: SVGElement[];
  /** Per run: its position and light curves, and their dots ([position, light]). */
  traces: { position: SVGPathElement; light: SVGPathElement; dots: SVGCircleElement[] }[];
  legend: SVGElement[][];
  runs: CureSeries[];
  /** The light reading's tag (beat 2 only), its resting place, and the light dot it rises out of. */
  lightTag: SVGGElement | null;
  lightTagAt: () => [number, number];
  lightDotAt: () => [number, number];
}

/**
 * Position and light during the cure, for one unit bonded without (and optionally with) the offset.
 *
 * The build-up introduces the scene at time 0 (`steps` declares it); the run that plays the time
 * slider through the cure is the finished state. The hand-over (as chapter 3's `replay()`, for a run
 * that plays once instead of looping): one loop on the beat's animator for its whole life drives the
 * slider, but only while `owner`, the build-up animator that started the run, is live and the run is
 * playing. The last step starts the run, once per build-up, when its hold ends (the moment the outro
 * begins), or at once when the build-up is interrupted or motion is reduced (finish() resolves that
 * wait). The frame's Replay stops that build-up's animator, so the loop holds on its very next frame,
 * and the new build-up's first step puts the slider back at 0 with the run stopped; a stopped
 * animator's wait never resolves, so an old build-up can never start the run again, and there is only
 * ever one loop. The beat's own Replay restarts the run only. The reader's use of the time slider
 * stops the run, so they can hold any moment; the beat's own Replay starts it again. Leaving the beat
 * stops the loop.
 */
async function curePlot(
  context: BeatContext,
  withOffset: boolean,
  declare: (scene: CureScene, step: (step: Step) => void) => void,
): Promise<void> {
  const { stage, controls, animator, index, build } = context;
  const scenario = "fiber-array";
  const [plain, compensated] = await pair(scenario);
  if (!animator.active) return;
  const axis = 1; // the glue pulls this joint mainly along y
  const runs = withOffset ? [cureSeries(plain, axis), cureSeries(compensated, axis)] : [cureSeries(plain, axis)];
  const colours = [C.red, C.green];
  const names = ["no offset", "with pre-offset"];
  const end = Math.max(...runs[0].time) + 2;
  const limit = index.scenarios[scenario].limits.min_throughput;

  const svg = drawing(W, 376, "Part position and light through the joint while the glue cures");
  const frames: PlotFrame[] = [
    plotFrame({ x: 70, y: 22, width: 660, height: 120, xRange: [0, end], yRange: [-2, 2], xLabel: "", yLabel: "position [µm]", xTicks: [], yTicks: [-2, -1, 0, 1, 2] }),
    plotFrame({ x: 70, y: 180, width: 660, height: 130, xRange: [0, end], yRange: [0.88, 1.02], xLabel: "seconds since the UV light came on", yLabel: "light", xTicks: [0, 5, 10, 15, 20, 25, 30, 35], yTicks: [0.9, 0.95, 1], yFormat: (v) => `${Math.round(100 * v)}%` }),
  ];
  // shade the process stages
  const stages: [string, number, number][] = [];
  runs[0].phase.forEach((phase, k) => {
    const last = stages[stages.length - 1];
    if (last && last[0] === phase) last[2] = runs[0].time[k];
    else stages.push([phase, k ? runs[0].time[k - 1] : 0, runs[0].time[k]]);
  });
  stages[stages.length - 1][2] = end;
  const shading: Record<string, SVGElement[]> = {};
  for (const frame of frames) {
    for (const [phase, from, to] of stages) {
      const shade = s("rect", { x: frame.sx(from), y: frame.sy(frame === frames[0] ? 2 : 1.02), width: frame.sx(to) - frame.sx(from), height: frame === frames[0] ? 120 : 130, fill: PHASE_COLORS[phase], opacity: 0.09 });
      (shading[phase] ??= []).push(shade);
      svg.append(shade);
    }
    svg.append(frame.group);
  }
  for (const [phase, from, to] of stages) {
    const text = phase === "tack" ? "tack" : phase === "cure" ? "full cure (gripper still holding)" : "let go";
    const name = label((frames[0].sx(from) + frames[0].sx(to)) / 2, 12, text, { "font-size": 11, fill: PHASE_COLORS[phase] });
    shading[phase].push(name);
    svg.append(name);
  }
  const perfect = [
    line(frames[0].sx(0), frames[0].sy(0), frames[0].sx(end), frames[0].sy(0), { stroke: C.green, "stroke-dasharray": "5 4" }),
    label(frames[0].sx(end) - 4, frames[0].sy(0) - 9, "perfect", { fill: C.green, "font-size": 11, "text-anchor": "end" }),
  ];
  const limitParts = [
    line(frames[1].sx(0), frames[1].sy(limit), frames[1].sx(end), frames[1].sy(limit), { stroke: C.fg, "stroke-dasharray": "5 4" }),
    label(frames[1].sx(end) - 4, frames[1].sy(limit) + 10, "minimum to pass", { fill: C.fg, "font-size": 11, "text-anchor": "end" }),
  ];
  svg.append(...perfect, ...limitParts);

  const traces = runs.map((_, r) => ({
    position: curve([], { stroke: colours[r], "stroke-width": 2.5 }),
    light: curve([], { stroke: colours[r], "stroke-width": 2.5 }),
    dots: [s("circle", { r: 5, fill: colours[r] }), s("circle", { r: 5, fill: colours[r] })],
  }));
  for (const t of traces) svg.append(t.position, t.light, ...t.dots);
  const legend: SVGElement[][] = [];
  if (withOffset) {
    names.forEach((name, r) => {
      const parts = [line(90 + r * 150, 364, 116 + r * 150, 364, { stroke: colours[r], "stroke-width": 3 }), label(122 + r * 150, 364, name, { "font-size": 12, "text-anchor": "start" })];
      legend.push(parts);
      svg.append(...parts);
    });
  }
  // The light still getting through, read off the run's light dot and riding with it (beat 2 quotes
  // where it ends: about 91 %).
  const lightTag = withOffset ? null : numberTag(0, 0, percent(1), colours[0]);
  if (lightTag) svg.append(lightTag);
  let lightDotAt: [number, number] = [0, 0];
  let lightTagAt: [number, number] = [0, 0];
  monoNumbers(svg);
  stage.append(svg);

  const readouts = readoutRow();
  const update = (seconds: number) => {
    const items: [string, string][] = [];
    runs.forEach((run, r) => {
      // hold the last value once the gripper has let go
      const upTo = run.time.filter((t) => t <= seconds).length;
      const count = Math.max(1, upTo);
      const tail = Math.min(seconds, end);
      const points = (values: number[], frame: PlotFrame): [number, number][] => {
        const out = values.slice(0, count).map((v, k) => [frame.sx(run.time[k]), frame.sy(v)] as [number, number]);
        out.push([frame.sx(Math.max(tail, run.time[count - 1])), frame.sy(values[count - 1])]);
        return out;
      };
      const positions = points(run.position, frames[0]);
      const lights = points(run.light, frames[1]);
      set(traces[r].position, { d: pathData(positions) });
      set(traces[r].light, { d: pathData(lights) });
      set(traces[r].dots[0], { cx: positions[positions.length - 1][0], cy: positions[positions.length - 1][1] });
      set(traces[r].dots[1], { cx: lights[lights.length - 1][0], cy: lights[lights.length - 1][1] });
      if (lightTag && r === 0) {
        const text = percent(run.light[count - 1]);
        const half = tagWidth(text) / 2;
        lightDotAt = lights[lights.length - 1];
        // above the dot, or below it once the light has fallen under the "minimum to pass" line (whose
        // label sits just under the line)
        const below = lightDotAt[1] > frames[1].sy(limit);
        lightTagAt = [clamp(lightDotAt[0], frames[1].sx(0) + half, frames[1].sx(end) - half), lightDotAt[1] + (below ? 20 : -20)];
        placeTag(lightTag, lightTagAt[0], lightTagAt[1], text);
      }
      const prefix = withOffset ? `${names[r]}: ` : "";
      items.push([`${prefix}position`, `${run.position[count - 1] >= 0 ? "+" : ""}${run.position[count - 1].toFixed(2)} µm`]);
      items.push([`${prefix}light`, percent(run.light[count - 1])]);
    });
    // at the slider's last stop (36.3 s for a 36.34 s run with 0.1 s steps): `end` itself is never reached
    if (atLastStop(seconds, end, TIME_STEP)) {
      items.push(["final check", withOffset ? `no offset ${plain.summary.verdict.pass ? "PASS" : "FAIL"} · with offset ${compensated.summary.verdict.pass ? "PASS" : "FAIL"}` : plain.summary.verdict.pass ? "PASS" : "FAIL"]);
    }
    readouts.set(items);
  };
  // The reader's use of the slider stops the run, and their value wins (see `taken` below).
  const time = slider({
    label: "time", min: 0, max: end, step: TIME_STEP, value: 0, format: (v) => `${v.toFixed(1)} s`, testid: "slider-x",
    onInput: (v) => {
      running = false;
      taken = true;
      const value = pending ?? v;
      pending = null;
      seek(value);
    },
  });
  /** The run's own writes: move the thumb and redraw, without counting as the reader's input. */
  const seek = (v: number) => {
    time.show(v);
    update(time.value);
  };

  // --- the run, and its hand-over from the build-up (see above) ---
  let owner: Animator | null = null;
  /** The animator of the build-up whose last step has started (it starts the run). */
  let finale: Animator | null = null;
  let now = 0; // the loop's clock, in seconds
  let startedAt = 0;
  let running = false;
  /**
   * The reader holds the slider. Their first touch of it during the build-up both finishes the
   * build-up (which hands the run over) and is their input, and the run must not snap the slider
   * back to 0 under their finger. The browser has already moved the thumb when `input` fires, but
   * finishing the build-up may write the slider (the first step's start state, the run's start)
   * before the slider's own handler reads it. So `pending` keeps the reader's value, read before
   * the build-up's own listener on `controls` (registered here, earlier than the build-up's, so
   * it runs first), and `taken` (reset by the first step) tells `begin` not to start the run,
   * whether the run's start comes before or after the slider's handler. A mouse press or an arrow
   * key finishes the build-up before the value changes, so the run starts and the `input` that
   * follows stops it.
   */
  let pending: number | null = null;
  let taken = false;
  const timeInput = time.row.querySelector("input");
  controls.addEventListener("input", (event) => {
    if (timeInput && event.target === timeInput) pending = Number(timeInput.value);
  }, { capture: true });
  animator.loop((seconds) => {
    now = seconds;
    if (!running || owner === null || !owner.active) return; // held: a build-up is introducing the scene
    const t = Math.min(1, ((seconds - startedAt) * 1000) / RUN_MS);
    seek(t * end);
    if (t >= 1) running = false;
  });
  /** Play the run from its beginning; with reduced motion there is no animation: show its end. */
  const play = () => {
    running = false;
    if (reducedMotion()) {
      seek(end);
      return;
    }
    startedAt = now;
    running = true;
    seek(0);
  };
  /** Start the run, once per build-up (`a` is that build-up's animator), unless the reader holds the slider. */
  const begin = (a: Animator) => {
    if (owner === a || !a.active) return;
    owner = a;
    if (pending !== null || taken) {
      taken = true;
      seek(pending ?? time.value);
      return;
    }
    play();
  };
  /**
   * The run's own Replay acts on the run: a press during the build-up has already finished it (the
   * controls interrupt it), so make sure the run has been handed over first, whatever order the
   * interruption's wait and the click arrive in.
   */
  const handOver = () => {
    if (build.state === "done" && finale) begin(finale);
  };
  controls.append(
    time.row,
    h("div", { class: "slider-row" }, button("Replay", () => (handOver(), play()))),
    readouts.row,
  );
  update(0);

  // --- the build-up: the scene at time 0 ---
  const declared: Step[] = [];
  declare(
    {
      frames, shading, perfect, limit: limitParts, traces, legend, runs, lightTag,
      lightTagAt: () => lightTagAt,
      lightDotAt: () => lightDotAt,
    },
    (step) => declared.push(step),
  );
  const last = declared.length - 1;
  declared.forEach((step, k) => {
    const hold = step.hold ?? HOLD_MS;
    build.step({
      ...step,
      hold,
      play: (a) => {
        if (k === 0) {
          // start state: the run stopped and held, the slider at 0 and back in the run's hands
          owner = null;
          running = false;
          taken = false;
          seek(0);
        }
        const result = step.play?.(a);
        if (k === last) {
          finale = a;
          void a.wait(hold).then(() => begin(a));
        }
        return result;
      },
    });
  });
}

const ruined: Beat = {
  title: "Watch a good alignment get ruined",
  text: [
    "This is a real run from the simulator. The search has finished and the part is sitting on the peak, with essentially all the light getting through. UV on.",
    "First a short **tack** flash to grab the part, then the **full cure**. Watch the position creep as the glue shrinks, and the light fall with it. The gripper is still holding the part and resists some of the pull.",
    "Then the gripper **lets go**. The stress stored in the glue relaxes, and the rest of the shift appears all at once. The finished unit is left with about 91 % of the light and fails its final check.",
    "Nothing went wrong with the search. The glue did this.",
  ],
  takeaway: "You can align perfectly and still ship a bad part. The job is not over until the glue has stopped moving.",
  // step 1 — paragraph 1 — the part on the peak at time 0: the green "perfect" line, the red position dot
  //                        on it and the red light dot at the top; the light it lets through (99.8 %) rises
  //                        out of the light dot as a tag that rides with it from then on
  // step 2 — paragraph 2 — the tack flash, then the full cure: their shading and names, one after the other
  // step 3 — paragraph 3 — the "let go" stage, then the "minimum to pass" line the unit will end under
  // step 4 — paragraph 4 — (picture complete) the words say the glue did it
  // outro — the takeaway; the run starts as it begins and plays the cure: the curves trace, the light tag
  //         rides the light down to 90.8 %
  show: (context) =>
    curePlot(context, false, (scene, step) => {
      const [red] = scene.traces;
      step({
        hold: 2400,
        reveal: [...scene.perfect, red.position, red.light, ...red.dots, scene.lightTag!],
        play: (a) => {
          void travel(a, scene.lightTag!, scene.lightDotAt(), scene.lightTagAt(), 600, 600);
          void fadeIn(a, scene.lightTag!, 600, { delay: 600 }); // unseen until it rises; ends with the travel, after it
        },
      });
      step({
        hold: 2200,
        reveal: [...scene.shading.tack, ...scene.shading.cure],
        play: (a) => scene.shading.cure.forEach((part) => void fadeIn(a, part, 500, { delay: 700 })),
      });
      step({
        hold: 2400,
        reveal: [...scene.shading.release, ...scene.limit],
        play: (a) => scene.limit.forEach((part) => void fadeIn(a, part, 500, { delay: 800 })),
      });
      step({ hold: 2000 });
    }),
};

const aimOff: Beat = {
  title: "The fix: aim off on purpose",
  text: [
    "If the glue always drags the part about 1.3 µm one way, start 1.3 µm the *other* way. A golfer putting across a slope does the same thing: aim uphill of the hole and let the slope bring the ball in.",
    "So once the search has found the peak, the station deliberately steps **off** it by the expected cure shift, and only then turns on the UV. The light reading dips before gluing, which feels wrong. Then it rises as the glue pulls the part home.",
    "Red and green are the *same unit*: same starting position, same search, same glue. The only difference is the pre-offset. One fails, one passes.",
  ],
  formula: "\\underbrace{q_{\\text{park}}}_{\\text{where to glue}} = \\underbrace{q_{\\text{peak}}}_{\\text{best position}} - \\underbrace{\\mathbb{E}[\\Delta q_{\\text{cure}}]}_{\\text{expected shift}}",
  takeaway: "Pre-compensation: park the part where the glue will finish the job for you.",
  // step 1 — paragraph 1 — the position plot at time 0: the green "perfect" line with the red unit on it,
  //                        then the green unit rises from the line to where it is parked, the other way (+1.41 µm)
  // step 2 — paragraph 2 — the light plot: the red unit's light at the top, the green unit's light drops from
  //                        there to its dip (91.9 %); then the stages' shading and names: the UV comes on
  // step 3 — paragraph 3 — the legend names red and green, and the "minimum to pass" line appears
  // outro — formula terms one by one, then the takeaway; the run starts as the outro begins: red ends under
  //         the line, green rises home and ends above it
  show: (context) =>
    curePlot(context, true, (scene, step) => {
      const [red, green] = scene.traces;
      const [position, light] = scene.frames;
      const stages = BOND_PHASES.flatMap((phase) => scene.shading[phase] ?? []);
      step({
        hold: 2600,
        reveal: [...scene.perfect, red.position, red.dots[0], green.position, green.dots[0]],
        play: (a) => {
          // the green dot starts on the perfect line and rises to its parking place
          const rise = position.sy(0) - position.sy(scene.runs[1].position[0]);
          void fadeIn(a, green.dots[0], 700, { dy: rise, delay: 700 });
        },
      });
      step({
        hold: 2600,
        reveal: [red.light, red.dots[1], green.light, green.dots[1], ...stages],
        play: (a) => {
          // the green light starts level with the red and dips
          const dip = light.sy(scene.runs[0].light[0]) - light.sy(scene.runs[1].light[0]);
          void fadeIn(a, green.dots[1], 700, { dy: dip, delay: 500 });
          stages.forEach((part) => void fadeIn(a, part, 500, { delay: 1400 }));
        },
      });
      step({
        hold: 2400,
        reveal: [...scene.legend.flat(), ...scene.limit],
        play: (a) => scene.limit.forEach((part) => void fadeIn(a, part, 500, { delay: 700 })),
      });
    }),
};

/** A strip of unit bars under a title "name: P of N units pass" (the count is its own piece). */
function unitStrip(name: string) {
  const passed = h("span", { class: "mono" });
  const total = h("span", { class: "mono" });
  const count = h("span", {}, ": ", passed, " of ", total, " units pass");
  const title = h("div", { class: "hint" }, name, count);
  const chips = h("div", { class: "unit-strip", role: "img" });
  return { box: h("div", {}, title, chips), title, count, passed, total, chips };
}

const learn: Beat = {
  title: "Learn the shift, but only trust a real pattern",
  text: [
    "How does the station know the shift will be 1.3 µm? It **measures** it. For every unit it records where the part was before gluing and where it ended up.",
    "Each dot is one unit's cure shift. They scatter, but around a clear average, because the glue pulls the same way every time. That average is the *repeatable* part, and it can be cancelled. The scatter is the *random* part, and no offset can cancel it. Only a better joint design shrinks that.",
    "The first units are built with no offset (outlined in yellow) while the station gathers evidence. It starts compensating only when it has at least five units **and** the average is at least three times bigger than its own uncertainty. Chasing a pattern that is really just noise would make things worse.",
    "Without compensation fewer than half of the units pass. With it, every unit built after the learning phase passes.",
  ],
  takeaway: "Cure shift has a repeatable part and a random part. Measure both. Cancel the first; design down the second.",
  // step 1 — paragraph 1 — the station records each unit: the dots appear one after another, left to right
  // step 2 — paragraph 2 — the average draws across (orange), the scatter band fades in round it, and its
  //                        caption appears; the average's value (−1.29 µm) rises out of the line as an orange
  //                        tag and rests in the empty half of the plot
  // step 3 — paragraph 3 — the "with learned pre-offset" strip: first the yellow-outlined units built while
  //                        learning, then, once it compensates, the rest; the bars' key appears below
  // step 4 — paragraph 4 — the "no compensation" strip fills in, its count of passes counting up with its bars,
  //                        and the other strip's count appears
  // outro — the takeaway
  // Built with the first joint; the buttons redraw it in place, so a replay builds up the joint on screen.
  show({ stage, controls, index, build }: BeatContext) {
    const svg = drawing(W, 190, "Cure shift of each unit, with the average marked");
    const frameBox = s("g");
    const band = s("rect", { fill: C.orange, opacity: 0.14 });
    const average = line(0, 0, 0, 0, { stroke: C.orange, "stroke-width": 2 });
    const header = label(78, 26, "orange line: the average (repeatable part) · band: the scatter (random part)", { fill: C.orange, "font-size": 11, "text-anchor": "start" });
    const dots = s("g");
    const averageTag = numberTag(0, 0, "", C.orange);
    svg.append(frameBox, band, average, header, dots, averageTag);
    const without = unitStrip("No compensation");
    const withOffset = unitStrip("With learned pre-offset");
    const key = h("div", { class: "hint" }, "Each bar is one unit: green passed, red failed, yellow outline = built while the station was still learning.");
    stage.append(h("div", {}, svg, h("div", { class: "story-split" }, without.box, withOffset.box), key));
    const readouts = readoutRow();
    /** Where the average's tag rises from (on the line) and where it rests; set by draw. */
    let tagFrom: [number, number] = [0, 0];
    let tagAt: [number, number] = [0, 0];
    const draw = (scenario: string) => {
      const info = index.scenarios[scenario];
      const runs = info.production;
      const learned = info.learned_shift;
      const axis = learned.reduce((best, value, k) => (Math.abs(value) > Math.abs(learned[best]) ? k : best), 0);
      const axisName = ["x", "y", "z", "pitch", "yaw", "roll"][axis];
      const unit = axis < 3 ? "µm" : "mrad";
      const shifts = runs.without.units.map((u) => u.dq_cure[axis]);
      const mean = shifts.reduce((a, b) => a + b, 0) / shifts.length;
      const sd = Math.sqrt(shifts.reduce((a, b) => a + (b - mean) ** 2, 0) / (shifts.length - 1));
      const top = Math.max(0.2, ...shifts.map((v) => Math.abs(v))) * 1.25;
      const frame = plotFrame({
        x: 70, y: 14, width: 660, height: 130,
        xRange: [0, shifts.length + 1], yRange: [-top, top],
        xLabel: "unit number", yLabel: `shift in ${axisName} [${unit}]`,
        xTicks: [1, 10, 20, 30, 40].filter((t) => t <= shifts.length), yTicks: [-top, 0, top].map((v) => Number(v.toFixed(1))),
      });
      frameBox.replaceChildren(frame.group);
      set(band, { x: frame.sx(0), y: frame.sy(mean + sd), width: 660, height: frame.sy(mean - sd) - frame.sy(mean + sd) });
      set(average, { x1: frame.sx(0), y1: frame.sy(mean), x2: frame.sx(shifts.length + 1), y2: frame.sy(mean) });
      dots.replaceChildren(...shifts.map((value, k) => s("circle", { cx: frame.sx(k + 1), cy: frame.sy(value), r: 4, fill: C.blue })));
      // the average rests at the right, in the half of the plot the dots leave empty
      const text = `${mean.toFixed(2)} ${unit}`;
      const x = frame.sx(shifts.length + 1) - tagWidth(text) / 2 - 8;
      tagAt = [x, mean < 0 ? frame.sy(top) + 18 : frame.sy(-top) - 18];
      tagFrom = [x, frame.sy(mean)];
      placeTag(averageTag, tagAt[0], tagAt[1], text);
      monoNumbers(svg);
      const fill = (strip: ReturnType<typeof unitStrip>, title: string, run: typeof runs.with, compensating: boolean) => {
        const pass = run.units.filter((u) => u.pass).length;
        strip.chips.setAttribute("aria-label", `${title}: ${pass} of ${run.units.length} pass`);
        strip.chips.replaceChildren(
          ...run.units.map((unitRecord) => {
            const learning = compensating && unitRecord.offset.every((v) => v === 0);
            return h("i", { "data-pass": String(unitRecord.pass), "data-learning": String(learning), title: `unit ${unitRecord.serial}: ${unitRecord.pass ? "pass" : "fail"}` });
          }),
        );
        strip.passed.textContent = String(pass);
        strip.total.textContent = String(run.units.length);
      };
      fill(without, "No compensation", runs.without, false);
      fill(withOffset, "With learned pre-offset", runs.with, true);
      readouts.set([
        ["average shift", `${mean.toFixed(2)} ${unit}`],
        ["scatter (1σ)", `±${sd.toFixed(2)} ${unit}`],
        ["yield without", percent(runs.without.yield)],
        ["yield after learning", percent(runs.with.yield_after_learning)],
      ]);
    };
    const picks = Object.entries(index.scenarios).map(([name, info]) => {
      const pick = button(info.title.split(" (")[0], () => {
        draw(name);
        picks.forEach((other) => other.classList.toggle("primary", other === pick));
      });
      return pick;
    });
    picks[0].classList.add("primary");
    controls.append(h("div", { class: "slider-row" }, ...picks), readouts.row);
    draw(Object.keys(index.scenarios)[0]);

    const bars = (strip: ReturnType<typeof unitStrip>) => [...strip.chips.children] as HTMLElement[];
    build.step({
      hold: 2200,
      reveal: [dots],
      play: (a) => {
        const all = [...dots.children] as SVGElement[];
        const gap = Math.min(40, 1300 / all.length);
        all.forEach((dot, k) => void fadeIn(a, dot, 300, { delay: k * gap }));
      },
    });
    build.step({
      hold: 2800,
      reveal: [average, band, header, averageTag],
      play: (a) => {
        void drawOn(a, average, 800);
        void fadeIn(a, band, 500, { delay: 600 });
        void travel(a, averageTag, tagFrom, tagAt, 700, 1300);
        void fadeIn(a, averageTag, 700, { delay: 1300 }); // unseen until it rises; ends with the travel, after it
      },
    });
    build.step({
      hold: 2800,
      reveal: [withOffset.title, withOffset.chips, key],
      play: (a) => {
        const all = bars(withOffset);
        const learning = all.filter((bar) => bar.dataset.learning === "true");
        const rest = all.filter((bar) => bar.dataset.learning !== "true");
        learning.forEach((bar, k) => void fadeIn(a, bar, 300, { delay: k * 80 }));
        const after = learning.length * 80 + 700;
        const gap = Math.min(40, 900 / Math.max(1, rest.length));
        rest.forEach((bar, k) => void fadeIn(a, bar, 300, { delay: after + k * gap }));
      },
    });
    build.step({
      hold: 2400,
      reveal: [without.box, withOffset.count],
      play: (a) => {
        const all = bars(without);
        const gap = Math.min(40, 1000 / Math.max(1, all.length));
        all.forEach((bar, k) => void fadeIn(a, bar, 300, { delay: k * gap }));
        // the count of passes counts the green bars as they appear
        const passes = (shown: number) => all.slice(0, Math.round(shown)).filter((bar) => bar.dataset.pass === "true").length;
        void fillTo(a, (shown) => (without.passed.textContent = String(passes(shown))), 0, all.length, all.length * gap + 300);
        void fadeIn(a, withOffset.count, 400, { delay: all.length * gap + 400 });
      },
    });
  },
};

const CHECKS: [string, string, string, string, (v: number) => string][] = [
  ["throughput", "min_throughput", "Enough light overall", "≥", percent],
  ["worst_channel", "min_worst_channel", "No weak channel", "≥", percent],
  ["crosstalk", "max_crosstalk", "No leaks between channels", "≤", (v) => `${(100 * v).toFixed(2)} %`],
  ["max_error_lsb", "max_error_lsb", "Right answers (in steps)", "≤", (v) => v.toFixed(2)],
];

/** Time between one check row and the next in the build-up. */
const ROW_MS = 650;

const verify: Beat = {
  title: "Did the chip still compute?",
  text: [
    "The light meter says the unit is bright. Chapter 1 showed that bright is not the same as *right*. So the last step asks the only question that matters: does it still compute?",
    "The station programs a known set of weights, sends in known inputs, and compares the answers with those of a perfect unit.",
    "Four checks, and all four must pass: **enough light overall**, **no weak channel**, **no leaks** of one answer's light into another, and **right answers**, each within half a step of the truth.",
    "Flip between the two units from the last step. They were aligned identically; only the pre-offset differs. Notice *which* checks the failed unit misses: the ones about light, not the one about answers. Its answers are still right, because the station rescales brightness before comparing. But it has lost too much light to be trusted on a noisy day, so it is rejected.",
  ],
  takeaway: "Verification closes the loop. The acceptance test is the computation itself, measured against a known reference.",
  // (Paragraph 2 of the original text is split in two, words unchanged: the test, then the four checks.)
  // step 1 — paragraph 1 — (nothing yet) the question is in the words
  // step 2 — paragraph 2 — the test: the weights programmed, the weights the light experienced, and the error
  //                        between them (with its note)
  // step 3 — paragraph 3 — the four checks, one row after another: each measured value travels out of the
  //                        matrix it is measured from (light and leaks from "experienced", right answers from
  //                        "error ×10") into its row, then the row's ok or FAIL; last, the verdict rises out of
  //                        the first failed check (or the last check, if all pass) into its place
  // step 4 — paragraph 4 — (picture complete) the unit buttons are described; they work once the build-up ends
  // outro — the takeaway
  // Built with the unit glued with no offset; the buttons redraw the table in place, so a replay builds up
  // the unit on screen.
  async show({ stage, controls, index, animator, build }: BeatContext) {
    const scenario = "metasurface";
    const [plain, compensated] = await pair(scenario);
    if (!animator.active) return;
    const limits = index.scenarios[scenario].limits;
    const verdictBox = h("div", { class: "verdict", "data-testid": "verdict" });
    const table = h("table", { class: "metrics" });
    const matrixBox = h("div");
    const matrixColumn = h("div", {}, matrixBox, h("div", { class: "hint" }, "Right panel: error, stretched ", h("span", { class: "mono" }, "10×"), " so small leaks show."));
    stage.append(h("div", { class: "story-split" }, h("div", {}, verdictBox, table), matrixColumn));
    const matrices = new MatrixView(matrixBox, 200);
    const show = (trace: Trace) => {
      const verdict = trace.summary.verdict;
      verdictBox.dataset.value = verdict.pass ? "PASS" : "FAIL";
      verdictBox.textContent = verdict.pass ? "PASS" : "FAIL";
      table.replaceChildren();
      for (const [key, limitKey, name, sign, format] of CHECKS) {
        const value = verdict[key as "throughput"];
        const ok = verdict.checks[key === "max_error_lsb" ? "known_answer" : key];
        table.append(
          h("tr", {}, h("td", {}, name), h("td", { class: "num" }, format(value)), h("td", { class: "num" }, `${sign} ${format(limits[limitKey])}`), h("td", { class: ok ? "ok" : "bad" }, ok ? "ok" : "FAIL")),
        );
      }
      const { W_ref: reference, W_eff: experienced } = trace.summary;
      const gain = Math.max(...experienced.flat()) / Math.max(...reference.flat());
      matrices.setPanels([
        { title: "programmed", values: reference, max: 1 },
        { title: "experienced", values: experienced.map((row) => row.map((v) => v / gain)), max: 1 },
        { title: "error ×10", values: reference.map((row, r) => row.map((w, c) => experienced[r][c] / gain - w)), max: 0.1, error: true },
      ]);
    };
    const options: [string, Trace][] = [["Unit glued with no offset", plain], ["Same unit, with pre-offset", compensated]];
    const picks = options.map(([text, trace]) => {
      const pick = button(text, () => {
        show(trace);
        picks.forEach((other) => other.classList.toggle("primary", other === pick));
      });
      return pick;
    });
    picks[0].classList.add("primary");
    controls.append(h("div", { class: "slider-row" }, ...picks));
    show(plain);

    /** The centre of matrix panel p (0 programmed, 1 experienced, 2 error), on the page (as MatrixView lays them out). */
    const panelCentre = (p: number): [number, number] => {
      const box = matrices.canvas.getBoundingClientRect();
      const gap = 12;
      const size = Math.min((box.width - 2 * gap) / 3, box.height - 22);
      const offset = (box.width - (3 * size + 2 * gap)) / 2;
      return [box.left + offset + p * (size + gap) + size / 2, box.top + 20 + size / 2];
    };
    /** From `source` (a page point) to `element`'s own place, in CSS pixels, for `travel`. */
    const awayFrom = (element: Element, source: [number, number], corner = false): [number, number] => {
      const box = element.getBoundingClientRect();
      const x = corner ? box.left : box.left + box.width / 2;
      const y = corner ? box.top : box.top + box.height / 2;
      return [source[0] - x, source[1] - y];
    };
    build.step({ hold: 1400 });
    build.step({ hold: 2400, reveal: [matrixColumn] });
    build.step({
      hold: 3800,
      reveal: [table, verdictBox],
      play: (a) => {
        const rows = [...table.rows];
        rows.forEach((row, k) => {
          const at = k * ROW_MS;
          void fadeIn(a, row, 300, { delay: at });
          // light and leaks are read from the experienced weights; right answers from the error
          void travel(a, row.cells[1], awayFrom(row.cells[1], panelCentre(k === 3 ? 2 : 1)), [0, 0], 700, at + 200);
          void fadeIn(a, row.cells[3], 300, { delay: at + 900 });
        });
        const failed = rows.find((row) => row.cells[3].classList.contains("bad")) ?? rows[rows.length - 1];
        const mark = failed.cells[3].getBoundingClientRect();
        const delay = (rows.length - 1) * ROW_MS + 1300;
        const from = awayFrom(verdictBox, [mark.left, mark.top], true);
        // the verdict's box is as wide as its column: never slide it out past the picture's right edge
        // (on a narrow screen that would scroll the page sideways)
        from[0] = Math.min(from[0], stage.getBoundingClientRect().right - verdictBox.getBoundingClientRect().right);
        void travel(a, verdictBox, from, [0, 0], 700, delay);
        void fadeIn(a, verdictBox, 700, { delay }); // ends with the travel, after it
      },
    });
    build.step({ hold: 2000 });
  },
};

const STEPS: [string, string, string][] = [
  ["coarse", "1 · Find light", "Spiral outward until the meter sees anything. Check it is the right channel."],
  ["fine", "2 · Climb", "Search the fussy axes for the peak."],
  ["polish", "3 · Polish", "All axes together, in case they trade off."],
  ["tack", "4 · Aim off and tack", "Step off the peak by the learned cure shift. Short UV flash."],
  ["cure", "5 · Cure", "Full UV dose. Watch the light the whole time."],
  ["release", "6 · Let go", "Gripper opens. The rest of the shift appears."],
  ["verify", "7 · Verify", "Known inputs in, compare the answers. PASS or FAIL. Log everything."],
];

/** How long the timeline takes to grow from 0 s to the unit's total time. */
const GROW_MS = 3600;

const recipe: Beat = {
  title: "The whole recipe on one page",
  text: [
    "Put it all together and one unit takes under a minute. Most of that is waiting for glue, not searching.",
    "Everything is logged for every unit: where it started, where the peak was, the light before gluing, the cure shift, the light after, and the time taken. That log is what teaches the station its cure shift, catches a process that is starting to drift, and lets the recipe be handed to a factory.",
    "That is the job in one sentence: turn a delicate, physics-heavy laboratory procedure into a recipe a production line can run thousands of times, and prove each unit still computes.",
  ],
  takeaway: "Find light → climb → polish → aim off → cure → let go → verify. Then use the data to make the next unit better.",
  // step 1 — paragraph 1 — the unit's timeline grows left to right at a steady pace, as the recipe runs: each
  //                        stage's bar grows for as long as the stage takes, and its line in the list appears
  //                        as it starts; the clock at the growing end counts up to the total (47 s), where it
  //                        stays: the searches flash past, the glue takes most of the time
  // step 2 — paragraph 2 — the log: the readouts (time searching, gluing, checking, readings taken) appear
  // step 3 — paragraph 3 — (picture complete) the job in one sentence is in the words
  // outro — the takeaway
  async show({ stage, controls, animator, go, build }: BeatContext) {
    const trace = await loadTrace(traceId("fiber-array", "gradient-ascent", "medium", "A", true));
    if (!animator.active) return;
    const svg = drawing(W, 300, "Timeline of one unit through the whole process");
    const total = trace.summary.t_total_s;
    const x = (seconds: number) => 20 + (seconds / total) * 720;
    let previous = 0;
    const segments: { bar: SVGRectElement; from: number; to: number }[] = [];
    const rows: SVGGElement[] = [];
    STEPS.forEach(([phase, title, text], k) => {
      const events = trace.events.filter((event) => event.phase === phase);
      const end = phase === "verify" ? total : events.length ? events[events.length - 1].t_s : previous;
      const bar = s("rect", { x: x(previous), y: 20, width: Math.max(2, x(end) - x(previous) - 1), height: 34, fill: PHASE_COLORS[phase], opacity: 0.85, rx: 2 });
      segments.push({ bar, from: previous, to: end });
      const row = 84 + k * 30;
      const entry = s(
        "g",
        {},
        s("rect", { x: 20, y: row - 8, width: 14, height: 14, rx: 2, fill: PHASE_COLORS[phase] }),
        label(42, row, title, { fill: C.fg, "font-size": 13, "text-anchor": "start", "font-weight": 600 }),
        label(200, row, text, { "font-size": 13, "text-anchor": "start" }),
        label(740, row, `${(end - previous).toFixed(1)} s`, { "font-size": 12, "text-anchor": "end", fill: C.fg }),
      );
      rows.push(entry);
      svg.append(bar, entry);
      previous = end;
    });
    const start = label(20, 10, "0 s", { "font-size": 11, "text-anchor": "start" });
    // the total, made by the timeline growing: it rides the growing end and stays at the right
    const clock = label(740, 10, `${total.toFixed(0)} s`, { "font-size": 11, "text-anchor": "end", "font-family": FONTS.mono });
    svg.append(start, clock);
    monoNumbers(svg);
    stage.append(svg);
    const phases = trace.summary.t_phase_s;
    const readouts = readoutRow();
    readouts.set([
      ["searching", `${phases.align.toFixed(1)} s`],
      ["gluing", `${phases.bond.toFixed(1)} s`],
      ["checking", `${phases.verify.toFixed(1)} s`],
      ["readings taken", String(trace.summary.n_meas)],
    ]);
    controls.append(
      readouts.row,
      h("div", { class: "slider-row" }, button("Watch this exact unit in the Lab", () => go("lab", { scenario: "fiber-array", optimizer: "gradient-ascent", noise: "medium", start: "A", autoplay: "1" }))),
    );

    /** The timeline grown to `seconds`: every bar up to that moment, and the clock at the growing end. */
    const grow = (seconds: number) => {
      const done = seconds >= total;
      for (const { bar, from, to } of segments) {
        const full = Math.max(2, x(to) - x(from) - 1);
        set(bar, { width: done ? full : clamp(x(seconds) - x(from), 0, full) });
      }
      set(clock, { x: done ? 740 : Math.max(70, x(seconds)) });
      clock.textContent = `${(done ? total : seconds).toFixed(0)} s`;
    };
    build.step({
      hold: 4400,
      reveal: [start, clock, ...segments.map((segment) => segment.bar), ...rows],
      play: (a) => {
        grow(0); // start state: no time has passed
        void a.run(GROW_MS, (t) => grow(t * total)); // steady, like a clock
        rows.forEach((row, k) => void fadeIn(a, row, 350, { dx: -8, delay: (segments[k].from / total) * GROW_MS }));
      },
    });
    build.step({ hold: 2400, reveal: [readouts.row] });
    build.step({ hold: 2000 });
  },
};

export const chapter4: Chapter = {
  title: "Glue moves things",
  subtitle: "cure shift, aiming off, the final check",
  beats: [shrink, ruined, aimOff, learn, verify, recipe],
};
