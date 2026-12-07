// Chapter 4: glue moves things. Cure shift, aiming off on purpose, and the final check.

import { MatrixView } from "../charts/matrix.ts";
import { PHASE_COLORS } from "../charts/base.ts";
import { loadTrace, traceId } from "../data.ts";
import { h } from "../dom.ts";
import { lateralCoupling, SMF28 } from "../physics/coupling.ts";
import type { StepEvent, Trace } from "../trace.ts";
import { arrow, button, C, curve, drawing, label, lerp, line, pathData, plotFrame, readoutRow, s, set, slider } from "./kit.ts";
import type { PlotFrame } from "./kit.ts";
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
  show({ stage, controls }: BeatContext) {
    const svg = drawing(W, 320, "Cross-section of a part on a bead of glue that is thicker on one side");
    const scale = 22; // pixels per micron of part motion (hugely magnified)
    svg.append(s("rect", { x: 60, y: 250, width: 640, height: 50, fill: "#24384a", stroke: C.blue }));
    svg.append(label(380, 276, "base (fixed)", { "font-size": 13 }));
    const glue = s("path", { stroke: "none", opacity: 0.9 });
    const part = s("rect", { width: 300, height: 110, fill: "#1d3140", stroke: C.blue, "stroke-width": 1.5, rx: 3 });
    const partLabel = label(0, 0, "the part", { fill: C.fg });
    const target = line(380, 60, 380, 250, { stroke: C.green, "stroke-dasharray": "5 4" });
    const centre = line(0, 70, 0, 240, { stroke: C.orange, "stroke-width": 2 });
    svg.append(glue, part, partLabel, target, centre);
    svg.append(label(380, 46, "where it should be", { fill: C.green, "font-size": 12 }));
    const pullBig = s("g");
    const pullSmall = s("g");
    svg.append(pullBig, pullSmall);
    svg.append(label(120, 222, "more glue here", { "font-size": 12, fill: C.yellow }));
    svg.append(label(640, 222, "less here", { "font-size": 12, fill: C.yellow }));
    svg.append(label(380, 312, "(motion magnified several thousand times)", { "font-size": 11 }));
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
        fill: `rgb(${Math.round(lerp(233, 217, cure))},${Math.round(lerp(196, 226, cure))},${Math.round(lerp(106, 232, cure))})`,
      });
      pullBig.replaceChildren(arrow(x - 10, bottom - 24, x - 10 - 18 - 60 * cure, bottom - 24, C.red, 3));
      pullSmall.replaceChildren(arrow(x + 310, bottom - 10, x + 310 + 8 + 16 * cure, bottom - 10, C.red, 2));
      readouts.set([
        ["hardened", `${(100 * cure).toFixed(0)} %`],
        ["part pulled sideways", `${shift.toFixed(2)} µm`],
        ["light still getting through", percent(lateralCoupling(shift, SMF28.waist_um))],
      ]);
    };
    controls.append(
      slider({ label: "how far the glue has set", min: 0, max: 1, step: 0.01, value: 0, format: (v) => `${(100 * v).toFixed(0)} %`, onInput: update, testid: "slider-x" }).row,
      readouts.row,
    );
    update(0);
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

/** Position and light during the cure, for one unit bonded without (and optionally with) the offset. */
async function curePlot(context: BeatContext, withOffset: boolean): Promise<void> {
  const { stage, controls, animator, index } = context;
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
  for (const frame of frames) {
    for (const [phase, from, to] of stages) {
      svg.append(s("rect", { x: frame.sx(from), y: frame.sy(frame === frames[0] ? 2 : 1.02), width: frame.sx(to) - frame.sx(from), height: frame === frames[0] ? 120 : 130, fill: PHASE_COLORS[phase], opacity: 0.09 }));
    }
    svg.append(frame.group);
  }
  for (const [phase, from, to] of stages) {
    const text = phase === "tack" ? "tack" : phase === "cure" ? "full cure (gripper still holding)" : "let go";
    svg.append(label((frames[0].sx(from) + frames[0].sx(to)) / 2, 12, text, { "font-size": 11, fill: PHASE_COLORS[phase] }));
  }
  svg.append(line(frames[0].sx(0), frames[0].sy(0), frames[0].sx(end), frames[0].sy(0), { stroke: C.green, "stroke-dasharray": "5 4" }));
  svg.append(label(frames[0].sx(end) - 4, frames[0].sy(0) - 9, "perfect", { fill: C.green, "font-size": 11, "text-anchor": "end" }));
  svg.append(line(frames[1].sx(0), frames[1].sy(limit), frames[1].sx(end), frames[1].sy(limit), { stroke: C.fg, "stroke-dasharray": "5 4" }));
  svg.append(label(frames[1].sx(end) - 4, frames[1].sy(limit) + 10, "minimum to pass", { fill: C.fg, "font-size": 11, "text-anchor": "end" }));

  const traces = runs.map((_, r) => ({
    position: curve([], { stroke: colours[r], "stroke-width": 2.5 }),
    light: curve([], { stroke: colours[r], "stroke-width": 2.5 }),
    dots: [s("circle", { r: 5, fill: colours[r] }), s("circle", { r: 5, fill: colours[r] })],
  }));
  for (const t of traces) svg.append(t.position, t.light, ...t.dots);
  if (withOffset) {
    names.forEach((name, r) => {
      svg.append(line(90 + r * 150, 364, 116 + r * 150, 364, { stroke: colours[r], "stroke-width": 3 }));
      svg.append(label(122 + r * 150, 364, name, { "font-size": 12, "text-anchor": "start" }));
    });
  }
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
      const prefix = withOffset ? `${names[r]}: ` : "";
      items.push([`${prefix}position`, `${run.position[count - 1] >= 0 ? "+" : ""}${run.position[count - 1].toFixed(2)} µm`]);
      items.push([`${prefix}light`, percent(run.light[count - 1])]);
    });
    if (seconds >= end - 0.01) {
      items.push(["final check", withOffset ? `no offset ${plain.summary.verdict.pass ? "PASS" : "FAIL"} · with offset ${compensated.summary.verdict.pass ? "PASS" : "FAIL"}` : plain.summary.verdict.pass ? "PASS" : "FAIL"]);
    }
    readouts.set(items);
  };
  const time = slider({ label: "time", min: 0, max: end, step: 0.1, value: 0, format: (v) => `${v.toFixed(1)} s`, onInput: update, testid: "slider-x" });
  const play = () => void animator.run(9000, (t) => time.set(t * end));
  controls.append(time.row, h("div", { class: "slider-row" }, button("Replay", play)), readouts.row);
  update(0);
  play();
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
  show: (context) => curePlot(context, false),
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
  show: (context) => curePlot(context, true),
};

const learn: Beat = {
  title: "Learn the shift, but only trust a real pattern",
  text: [
    "How does the station know the shift will be 1.3 µm? It **measures** it. For every unit it records where the part was before gluing and where it ended up.",
    "Each dot is one unit's cure shift. They scatter, but around a clear average, because the glue pulls the same way every time. That average is the *repeatable* part, and it can be cancelled. The scatter is the *random* part, and no offset can cancel it. Only a better joint design shrinks that.",
    "The first units are built with no offset (outlined in yellow) while the station gathers evidence. It starts compensating only when it has at least five units **and** the average is at least three times bigger than its own uncertainty. Chasing a pattern that is really just noise would make things worse.",
    "Without compensation fewer than half of the units pass. With it, every unit built after the learning phase passes.",
  ],
  takeaway: "Cure shift has a repeatable part and a random part. Measure both. Cancel the first; design down the second.",
  show({ stage, controls, index }: BeatContext) {
    const holder = h("div");
    stage.append(holder);
    const readouts = readoutRow();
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
      const svg = drawing(W, 190, "Cure shift of each unit, with the average marked");
      const frame = plotFrame({
        x: 70, y: 14, width: 660, height: 130,
        xRange: [0, shifts.length + 1], yRange: [-top, top],
        xLabel: "unit number", yLabel: `shift in ${axisName} [${unit}]`,
        xTicks: [1, 10, 20, 30, 40].filter((t) => t <= shifts.length), yTicks: [-top, 0, top].map((v) => Number(v.toFixed(1))),
      });
      svg.append(frame.group);
      svg.append(s("rect", { x: frame.sx(0), y: frame.sy(mean + sd), width: 660, height: frame.sy(mean - sd) - frame.sy(mean + sd), fill: C.orange, opacity: 0.14 }));
      svg.append(line(frame.sx(0), frame.sy(mean), frame.sx(shifts.length + 1), frame.sy(mean), { stroke: C.orange, "stroke-width": 2 }));
      svg.append(label(frame.sx(0) + 8, 26, "orange line: the average (repeatable part) · band: the scatter (random part)", { fill: C.orange, "font-size": 11, "text-anchor": "start" }));
      shifts.forEach((value, k) => svg.append(s("circle", { cx: frame.sx(k + 1), cy: frame.sy(value), r: 4, fill: C.blue })));
      const strip = (title: string, run: typeof runs.with, compensating: boolean) => {
        const chips = h("div", { class: "unit-strip", role: "img", "aria-label": `${title}: ${run.units.filter((u) => u.pass).length} of ${run.units.length} pass` });
        for (const unitRecord of run.units) {
          const learning = compensating && unitRecord.offset.every((v) => v === 0);
          chips.append(h("i", { "data-pass": String(unitRecord.pass), "data-learning": String(learning), title: `unit ${unitRecord.serial}: ${unitRecord.pass ? "pass" : "fail"}` }));
        }
        return h("div", {}, h("div", { class: "hint" }, `${title}: ${run.units.filter((u) => u.pass).length} of ${run.units.length} units pass`), chips);
      };
      holder.replaceChildren(
        svg,
        h("div", { class: "story-split" }, strip("No compensation", runs.without, false), strip("With learned pre-offset", runs.with, true)),
        h("div", { class: "hint" }, "Each bar is one unit: green passed, red failed, yellow outline = built while the station was still learning."),
      );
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
  },
};

const CHECKS: [string, string, string, string, (v: number) => string][] = [
  ["throughput", "min_throughput", "Enough light overall", "≥", percent],
  ["worst_channel", "min_worst_channel", "No weak channel", "≥", percent],
  ["crosstalk", "max_crosstalk", "No leaks between channels", "≤", (v) => `${(100 * v).toFixed(2)} %`],
  ["max_error_lsb", "max_error_lsb", "Right answers (in steps)", "≤", (v) => v.toFixed(2)],
];

const verify: Beat = {
  title: "Did the chip still compute?",
  text: [
    "The light meter says the unit is bright. Chapter 1 showed that bright is not the same as *right*. So the last step asks the only question that matters: does it still compute?",
    "The station programs a known set of weights, sends in known inputs, and compares the answers with those of a perfect unit. Four checks, and all four must pass: **enough light overall**, **no weak channel**, **no leaks** of one answer's light into another, and **right answers**, each within half a step of the truth.",
    "Flip between the two units from the last step. They were aligned identically; only the pre-offset differs. Notice *which* checks the failed unit misses: the ones about light, not the one about answers. Its answers are still right, because the station rescales brightness before comparing. But it has lost too much light to be trusted on a noisy day, so it is rejected.",
  ],
  takeaway: "Verification closes the loop. The acceptance test is the computation itself, measured against a known reference.",
  async show({ stage, controls, index, animator }: BeatContext) {
    const scenario = "metasurface";
    const [plain, compensated] = await pair(scenario);
    if (!animator.active) return;
    const limits = index.scenarios[scenario].limits;
    const verdictBox = h("div", { class: "verdict", "data-testid": "verdict" });
    const table = h("table", { class: "metrics" });
    const matrixBox = h("div");
    stage.append(h("div", { class: "story-split" }, h("div", {}, verdictBox, table), h("div", {}, matrixBox, h("div", { class: "hint" }, "Right panel: error, stretched 10× so small leaks show."))));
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

const recipe: Beat = {
  title: "The whole recipe on one page",
  text: [
    "Put it all together and one unit takes under a minute. Most of that is waiting for glue, not searching.",
    "Everything is logged for every unit: where it started, where the peak was, the light before gluing, the cure shift, the light after, and the time taken. That log is what teaches the station its cure shift, catches a process that is starting to drift, and lets the recipe be handed to a factory.",
    "That is the job in one sentence: turn a delicate, physics-heavy laboratory procedure into a recipe a production line can run thousands of times, and prove each unit still computes.",
  ],
  takeaway: "Find light → climb → polish → aim off → cure → let go → verify. Then use the data to make the next unit better.",
  async show({ stage, controls, animator, go }: BeatContext) {
    const trace = await loadTrace(traceId("fiber-array", "gradient-ascent", "medium", "A", true));
    if (!animator.active) return;
    const svg = drawing(W, 300, "Timeline of one unit through the whole process");
    const total = trace.summary.t_total_s;
    const x = (seconds: number) => 20 + (seconds / total) * 720;
    let previous = 0;
    STEPS.forEach(([phase, title, text], k) => {
      const events = trace.events.filter((event) => event.phase === phase);
      const end = phase === "verify" ? total : events.length ? events[events.length - 1].t_s : previous;
      svg.append(s("rect", { x: x(previous), y: 20, width: Math.max(2, x(end) - x(previous) - 1), height: 34, fill: PHASE_COLORS[phase], opacity: 0.85, rx: 2 }));
      const row = 84 + k * 30;
      svg.append(s("rect", { x: 20, y: row - 8, width: 14, height: 14, rx: 2, fill: PHASE_COLORS[phase] }));
      svg.append(label(42, row, title, { fill: C.fg, "font-size": 13, "text-anchor": "start", "font-weight": 600 }));
      svg.append(label(200, row, text, { "font-size": 13, "text-anchor": "start" }));
      svg.append(label(740, row, `${(end - previous).toFixed(1)} s`, { "font-size": 12, "text-anchor": "end", fill: C.fg }));
      previous = end;
    });
    svg.append(label(20, 10, "0 s", { "font-size": 11, "text-anchor": "start" }));
    svg.append(label(740, 10, `${total.toFixed(0)} s`, { "font-size": 11, "text-anchor": "end" }));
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
  },
};

export const chapter4: Chapter = {
  title: "Glue moves things",
  subtitle: "cure shift, aiming off, the final check",
  beats: [shrink, ruined, aimOff, learn, verify, recipe],
};
