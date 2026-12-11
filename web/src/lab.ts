// Lab mode: pick a scenario and a search method, then replay the whole run.

import { captionFor, PHASE_NAMES } from "./captions.ts";
import { ChannelBars } from "./charts/bars.ts";
import { OPTIMIZER_COLORS, PHASE_COLORS } from "./charts/base.ts";
import { ConvergenceChart } from "./charts/convergence.ts";
import type { Series } from "./charts/convergence.ts";
import { Heatmap, tracePath } from "./charts/heatmap.ts";
import type { PathPoint } from "./charts/heatmap.ts";
import { MatrixView } from "./charts/matrix.ts";
import { loadLandscapes, loadTrace, traceId } from "./data.ts";
import type { DataIndex } from "./data.ts";
import { LivePanel } from "./live/panel.ts";
import { AXIS_LABELS, AXIS_UNITS, clear, formatNumber, h, setReadout } from "./dom.ts";
import { TracePlayer } from "./player.ts";
import { uncompensatedTwin } from "./twin.ts";
import { Scene3D } from "./scene/scene3d.ts";
import { LatestOnly } from "./latest.ts";
import { iconBtn, optionList, picker, segmented, setIcon, statusIcon, toggleSwitch } from "./ui/controls.ts";
import { Timeline } from "./ui/timeline.ts";
import type { Choice } from "./ui/controls.ts";
import type { Ticket } from "./latest.ts";
import type { Landscape, StepEvent, Trace } from "./trace.ts";

const OPTIMIZER_NAMES: Record<string, string> = {
  "hill-climb": "Hill climb",
  "gradient-ascent": "Gradient ascent",
  "dither-gradient": "Dither lock-in",
  "nelder-mead": "Nelder-Mead",
};

/** Choices whose value is the text on the button. */
const texts = (labels: string[]): Choice<string>[] => labels.map((text) => ({ value: text, text }));

interface LabState {
  scenario: string;
  optimizer: string;
  noise: string;
  start: string;
  comp: boolean;
  view: "auto" | "coarse" | "fine";
  xAxis: "measurements" | "time";
  compare: boolean;
}

export class Lab {
  readonly player = new TracePlayer();
  private state: LabState;
  private trace: Trace | null = null;
  private landscapes: Landscape[] = [];
  private paths = new Map<string, PathPoint[]>();
  private shownView = "";
  /** Loads can overlap (a slow fetch, a live run): only the newest may touch the screen. */
  private requests = new LatestOnly();
  private root: HTMLElement;
  private index: DataIndex;

  private heatmap!: Heatmap;
  private convergence!: ConvergenceChart;
  private bars!: ChannelBars;
  private matrices!: MatrixView;
  private scene!: Scene3D;
  private el!: Record<string, HTMLElement>;
  private timeline!: Timeline;
  /** True while the last step is on screen, so the checks only "arrive" when the run gets there. */
  private verdictShown = false;
  private setupDetails: HTMLDetailsElement | null = null;
  private setupWide: MediaQueryList | null = null;
  private stopWatchingWidth: (() => void) | null = null;
  private controls!: HTMLElement;
  private live!: LivePanel;
  private errorBox = h("div", { class: "lab-error", role: "alert", "data-testid": "lab-error", hidden: true });

  constructor(root: HTMLElement, index: DataIndex, params: URLSearchParams) {
    this.root = root;
    this.index = index;
    const pick = (key: string, allowed: string[], fallback: string) => {
      const value = params.get(key);
      return value && allowed.includes(value) ? value : fallback;
    };
    this.state = {
      scenario: pick("scenario", Object.keys(index.scenarios), "fiber-array"),
      optimizer: pick("optimizer", index.optimizers, "hill-climb"),
      noise: pick("noise", Object.keys(index.noise_levels), "medium"),
      start: pick("start", Object.keys(index.starts), "B"),
      comp: params.get("comp") !== "0",
      view: "auto",
      xAxis: "measurements",
      compare: params.get("compare") === "1",
    };
    this.build();
    this.player.onStep((k, event) => this.showStep(k, event));
    this.player.onState(() => this.syncTransport());
    const step = Number(params.get("step") ?? "0");
    const autoplay = params.get("autoplay") === "1";
    void this.load(Number.isFinite(step) ? step : 0, autoplay);
  }

  /** Summary of what is on screen, for automated checks. */
  snapshot(): Record<string, unknown> {
    return {
      ...this.state,
      traceId: this.trace?.header.id ?? null,
      step: this.player.index,
      steps: this.player.length,
      playing: this.player.playing,
      view: this.shownView,
      live: this.live.snapshot(),
    };
  }

  renderStats(): unknown {
    return this.scene.renderStats();
  }

  dispose(): void {
    this.player.pause();
    this.scene.dispose();
    this.live.dispose();
    this.stopWatchingWidth?.();
  }

  // ---- layout ---------------------------------------------------------------------

  private build(): void {
    clear(this.root);
    this.controls = h("div", { class: "controls" });
    const sceneBox = h("div", { class: "viewport", "data-testid": "viewport" });
    const mapBox = h("div");
    const convergenceBox = h("div");
    const barsBox = h("div");
    const matrixBox = h("div");
    this.el = {
      caption: h("div", { class: "caption", "data-testid": "caption" }),
      counter: h("span", { class: "counter", "data-testid": "step" }),
      play: iconBtn("play", "Play", () => this.player.toggle()),
      verdict: h("div", { class: "verdict", "data-testid": "verdict", "data-value": "pending" }, "…"),
      metrics: h("div", { class: "metrics-box" }),
      merit: h("span", { "data-testid": "merit" }),
      time: h("span", { class: "time", "data-testid": "time" }),
      pose: h("div", { class: "pose", "data-testid": "pose" }),
      mapTitle: h("h3", {}, "Merit landscape"),
      runStats: h("div", { class: "hint", "data-testid": "run-stats" }),
      mapLegend: h("div", { class: "legend" }),
    };
    this.timeline = new Timeline((step) => {
      this.player.pause();
      this.player.seek(step);
    });
    this.el.play.dataset.testid = "play";
    this.el.play.classList.add("play-btn");
    const restart = iconBtn("restart", "Restart", () => {
      this.player.seek(0);
      this.player.play();
    });
    const speed = segmented({
      label: "Playback speed",
      choices: texts(["0.5×", "1×", "4×", "16×"]),
      value: "1×",
      onPick: (label) => (this.player.speed = Number(label.replace("×", ""))),
    });

    const viewToggle = segmented({
      label: "Map view",
      choices: texts(["auto", "wide", "close"]),
      value: "auto",
      onPick: (label) => {
        this.state.view = label === "wide" ? "coarse" : label === "close" ? "fine" : "auto";
        this.showStep(this.player.index, this.player.current);
      },
    });
    const xToggle = segmented({
      label: "Horizontal axis",
      choices: texts(["measurements", "time"]),
      value: "measurements",
      onPick: (label) => {
        this.state.xAxis = label as LabState["xAxis"];
        void this.refreshSeries();
      },
    });
    const compare = toggleSwitch({
      label: "Overlay the other three search methods",
      checked: this.state.compare,
      testid: "compare",
      onChange: (checked) => {
        this.state.compare = checked;
        void this.refreshSeries();
      },
    });

    this.live = new LivePanel(this.index, {
      current: () => this.trace,
      settings: () => ({ ...this.state }),
      show: (trace) => void this.present(trace, 0, true),
      // A folded Setup must not hide what the live run just said.
      notify: () => {
        if (this.setupDetails && !this.setupWide?.matches) this.setupDetails.open = true;
      },
    });

    this.root.append(
      h(
        "div",
        { class: "lab" },
        this.buildSetup(),
        h(
          "div",
          { class: "lab-main" },
          this.errorBox,
          h(
            "div",
            { class: "lab-top" },
            h(
              "section",
              { class: "card station" },
              h("h3", {}, "Station view"),
              sceneBox,
              h("div", { class: "pose-row" }, h("span", { class: "pose-label" }, "True error"), this.el.pose),
            ),
            h(
              "section",
              { class: "card map" },
              h("div", { class: "card-head" }, this.el.mapTitle, viewToggle),
              mapBox,
              this.el.mapLegend,
            ),
          ),
          h(
            "section",
            { class: "card playback", "aria-label": "Playback" },
            h(
              "div",
              { class: "transport" },
              this.el.play,
              restart,
              this.timeline.element,
              speed,
              h("div", { class: "readouts-col" }, this.el.counter, this.el.time),
            ),
            this.el.caption,
          ),
          h(
            "div",
            { class: "lab-results" },
            h(
              "section",
              { class: "card" },
              h("div", { class: "card-head" }, h("h3", {}, "Merit over the run"), xToggle),
              convergenceBox,
              compare.row,
            ),
            h(
              "section",
              { class: "card" },
              h("h3", {}, "Power per channel"),
              h("div", { class: "tile" }, h("span", { class: "tile-label" }, "Merit"), this.el.merit),
              barsBox,
            ),
            h(
              "section",
              { class: "card" },
              h("h3", {}, "Weights: programmed vs experienced"),
              matrixBox,
              h("div", { class: "hint" }, "Right panel: error, stretched 10× so small leaks are visible."),
            ),
            h(
              "section",
              { class: "card" },
              h("div", { class: "card-head" }, h("h3", {}, "Verification"), this.el.verdict),
              this.el.metrics,
              this.el.runStats,
            ),
          ),
        ),
      ),
    );

    this.scene = new Scene3D(sceneBox);
    this.heatmap = new Heatmap(mapBox, 392);
    this.convergence = new ConvergenceChart(convergenceBox, 200);
    this.bars = new ChannelBars(barsBox, 170);
    this.matrices = new MatrixView(matrixBox, 170);
    this.buildControls();
  }

  /** The Setup card. On a narrow screen it sits above the rest and can be folded shut. */
  private buildSetup(): HTMLElement {
    const summary = h(
      "summary",
      {},
      h("div", {}, h("h2", {}, "Setup"), h("p", {}, "Pick a saved run, then replay it.")),
      h("span", { class: "fold", "aria-hidden": "true" }),
    );
    const details = h("details", { class: "setup-details", open: true }, summary, h("div", { class: "setup-body" }, this.controls, this.live.element));
    const wide = matchMedia("(min-width: 1000px)");
    const keepOpen = () => {
      if (wide.matches) {
        details.open = true;
        summary.tabIndex = -1; // nothing to toggle, so no keyboard stop
      } else summary.removeAttribute("tabindex");
    };
    // Side by side there is nothing to fold away, so the heading is not a button.
    summary.addEventListener("click", (event) => {
      if (wide.matches) event.preventDefault();
    });
    wide.addEventListener("change", keepOpen);
    this.stopWatchingWidth = () => wide.removeEventListener("change", keepOpen);
    keepOpen();
    this.setupDetails = details;
    this.setupWide = wide;
    return h("aside", { class: "card lab-setup", "aria-label": "Setup" }, details);
  }

  private buildControls(): void {
    // Rebuilding drops the focused control: put the keyboard back on the same one afterwards.
    const focusable = () => [...this.controls.querySelectorAll<HTMLElement>("button, input")];
    const focused = focusable().indexOf(document.activeElement as HTMLElement);
    clear(this.controls);
    const state = this.state;
    const field = (label: string, control: HTMLElement) =>
      h("div", { class: "field" }, h("span", { class: "label" }, label), control);

    const scenario = picker({
      label: "Assembly",
      testid: "scenario",
      value: state.scenario,
      choices: Object.entries(this.index.scenarios).map(([value, info]): Choice<string> => {
        const open = info.title.indexOf(" (");
        return open < 0
          ? { value, text: info.title }
          : { value, text: info.title.slice(0, open), hint: info.title.slice(open + 2).replace(/\)$/, "") };
      }),
      onPick: (value) => this.change({ scenario: value }),
    });

    const optimizer = optionList({
      label: "Search method",
      testid: "optimizer",
      value: state.optimizer,
      choices: this.index.optimizers.map((name): Choice<string> => ({
        value: name,
        text: OPTIMIZER_NAMES[name] ?? name,
        dot: OPTIMIZER_COLORS[name],
      })),
      onPick: (value) => this.change({ optimizer: value }),
    });
    const noise = segmented({
      label: "Detector noise",
      choices: texts(Object.keys(this.index.noise_levels)),
      value: state.noise,
      onPick: (value) => this.change({ noise: value }),
    });
    const start = segmented({
      label: "Starting placement",
      choices: Object.entries(this.index.starts).map(([value, text]): Choice<string> => ({ value, text })),
      value: state.start,
      onPick: (value) => this.change({ start: value }),
    });
    const hasUncompensated = this.hasTrace(false);
    // With no uncompensated run saved for this setup the switch cannot be turned off.
    const comp = toggleSwitch({
      label: "Cure-shift pre-offset",
      checked: state.comp || !hasUncompensated,
      disabled: !hasUncompensated,
      onChange: (checked) => this.change({ comp: checked }),
    });
    comp.row.title = "Bond the same unit with or without the pre-compensation offset";
    const compBox = h("div", { class: "comp-box" }, comp.row);
    this.controls.append(
      field("Assembly", scenario),
      field("Search method", optimizer),
      field("Detector noise", noise),
      field("Starting placement", start),
      compBox,
    );
    // "off" is greyed out for most settings: say why, in view, and offer the way there
    const twin = hasUncompensated ? null : uncompensatedTwin(this.index.traces, state.scenario);
    if (twin) {
      const setup = [
        OPTIMIZER_NAMES[twin.optimizer] ?? twin.optimizer,
        `${twin.noise} noise`,
        this.index.starts[twin.start] ?? twin.start,
      ].join(" · ");
      const show = h("button", { type: "button", class: "link-btn", "data-testid": "show-uncompensated" }, "Show that run");
      show.addEventListener("click", () =>
        this.change({ optimizer: twin.optimizer, noise: twin.noise, start: twin.start, comp: false }),
      );
      compBox.append(
        h(
          "div",
          { class: "control-note", "data-testid": "comp-hint" },
          `Why is “off” greyed out? The run without compensation is saved for one setup only: ${setup}. `,
          show,
        ),
      );
    }
    // (When the focused control is gone, e.g. "Show that run", the last one is the switch it was about.)
    if (focused >= 0) (focusable()[focused] ?? focusable().at(-1))?.focus();
  }

  private hasTrace(compensated: boolean): boolean {
    const s = this.state;
    const id = traceId(s.scenario, s.optimizer, s.noise, s.start, compensated);
    return this.index.traces.some((entry) => entry.id === id);
  }

  private change(patch: Partial<LabState>): void {
    Object.assign(this.state, patch);
    if (!this.hasTrace(this.state.comp)) this.state.comp = true;
    this.buildControls();
    const url = new URL(location.href);
    for (const key of ["scenario", "optimizer", "noise", "start"] as const) url.searchParams.set(key, this.state[key]);
    url.searchParams.set("comp", this.state.comp ? "1" : "0");
    url.searchParams.delete("step");
    history.replaceState(null, "", url);
    void this.load(0, true);
  }

  // ---- data -----------------------------------------------------------------------

  private async load(step: number, autoplay: boolean): Promise<void> {
    const s = this.state;
    const ticket = this.requests.begin();
    this.player.pause();
    try {
      const trace = await loadTrace(traceId(s.scenario, s.optimizer, s.noise, s.start, s.comp));
      if (!ticket.isCurrent()) return;
      this.showError(null);
      if (await this.present(trace, step, autoplay, ticket)) this.live.presetShown();
    } catch (error) {
      if (ticket.isCurrent()) this.showError(error);
      throw error; // still reaches window.__opu.errors for tests
    }
  }

  /** Tell the user when a saved run could not be loaded, instead of silently showing the old one. */
  private showError(error: unknown): void {
    this.errorBox.hidden = error === null;
    this.errorBox.textContent =
      error === null
        ? ""
        : `That run could not be loaded (${error instanceof Error ? error.message : String(error)}). ` +
          "Check the connection and pick it again.";
  }

  /**
   * Show a trace: a preset that was just loaded, or one that "Run live" just computed.
   * Everything is drawn from the trace's own header, never from the controls, so a trace can
   * not be shown against another assembly's landscape. Returns false if a newer request won.
   */
  private async present(
    trace: Trace,
    step: number,
    autoplay: boolean,
    ticket: Ticket = this.requests.begin(),
  ): Promise<boolean> {
    const scenario = trace.header.scenario.name;
    this.player.pause();
    const landscapes = await loadLandscapes(scenario);
    if (!ticket.isCurrent()) return false;
    this.trace = trace;
    this.landscapes = landscapes;
    this.paths.clear();
    for (const land of landscapes) this.paths.set(land.view, tracePath(trace, land));
    this.shownView = "";
    this.timeline.setPhases(trace.events.map((e) => e.phase));
    this.scene.setScenario(scenario, trace);
    const limits = this.index.scenarios[scenario].limits;
    this.convergence.limit = scenario === "fiber-array" ? limits.min_throughput : null;
    // The player and this.trace change together, before the next await.
    this.player.load(trace, step, this.scene.travel(trace));
    this.syncTransport();
    await this.refreshSeries();
    if (!ticket.isCurrent()) return false;
    if (autoplay && !matchMedia("(prefers-reduced-motion: reduce)").matches) this.player.play();
    return true;
  }

  private seriesOf(trace: Trace): Series {
    const useTime = this.state.xAxis === "time";
    return {
      name: trace.header.optimizer.name,
      x: trace.events.map((event) => (useTime ? event.t_s : event.i)),
      y: trace.events.map((event) => event.merit),
      phase: trace.events.map((event) => event.phase),
    };
  }

  private async refreshSeries(): Promise<void> {
    const shown = this.trace;
    if (!shown) return;
    const s = this.state;
    let others: Series[] = [];
    // The overlay compares saved runs of the same unit, so it is skipped for a live run.
    if (s.compare && shown.header.id !== "live") {
      const names = this.index.optimizers.filter((name) => name !== s.optimizer);
      const traces = await Promise.all(
        names.map((name) => loadTrace(traceId(s.scenario, name, s.noise, s.start, true))),
      );
      others = traces.map((trace) => this.seriesOf(trace));
    }
    if (shown !== this.trace) return; // a newer trace arrived while the overlay was loading
    this.convergence.xLabel = s.xAxis === "time" ? "station time [s]" : "measurements";
    this.convergence.setSeries(this.seriesOf(shown), others);
    this.convergence.setCursor(this.player.index);
  }

  // ---- per step -------------------------------------------------------------------

  private showStep(k: number, event: StepEvent | null): void {
    const trace = this.trace;
    if (!trace || !event) return;
    const want = this.state.view === "auto" ? (event.phase === "coarse" ? "coarse" : "fine") : this.state.view;
    const land = this.landscapes.find((l) => l.view === want) ?? this.landscapes[0];
    if (land && land.view !== this.shownView) {
      this.shownView = land.view;
      this.heatmap.setLandscape(land);
      this.heatmap.setPath(this.paths.get(land.view) ?? []);
      const merit = land.merit === "total-power" ? "total power" : "matrix fidelity";
      this.el.mapTitle.textContent = `Merit landscape: ${merit} (${land.view === "coarse" ? "wide" : "close"} view)`;
      clear(this.el.mapLegend);
      for (const phase of ["coarse", "fine", "polish", "cure"]) {
        this.el.mapLegend.append(
          h("span", {}, h("i", { style: `background:${PHASE_COLORS[phase]}` }), PHASE_NAMES[phase]),
        );
      }
      this.el.mapLegend.append(h("span", {}, "+ perfect alignment · brighter = more signal"));
    }
    this.heatmap.setCursor(k);
    this.convergence.setCursor(k);
    this.bars.setValues(event.channels);
    this.scene.setStep(event);
    this.timeline.setPosition(k);
    setReadout(this.el.counter, k, `step ${k + 1} / ${trace.events.length}`);
    setReadout(this.el.merit, event.merit, formatNumber(event.merit, 3));
    setReadout(this.el.time, event.t_s, `${event.t_s.toFixed(1)} s`);
    const q = event.truth?.q_true ?? event.q;
    clear(this.el.pose);
    q.forEach((v, a) => {
      this.el.pose.append(
        h("span", { class: "pose-chip" }, `${AXIS_LABELS[a]} `, h("b", {}, v.toFixed(a < 3 ? 2 : 3)), ` ${AXIS_UNITS[a]}`),
      );
    });

    clear(this.el.caption);
    this.el.caption.append(
      h("span", { class: "chip", "data-phase": event.phase, "data-testid": "phase", "data-value": event.phase }, PHASE_NAMES[event.phase]),
      captionFor(event, trace.header.optimizer.name, trace.header.compensated),
    );
    this.showVerdict(trace, k === trace.events.length - 1, this.player.playing);
  }

  /** `arriving`: playback just reached the last step, so the checks appear one after another. */
  private showVerdict(trace: Trace, finished: boolean, arriving: boolean): void {
    const summary = trace.summary;
    const verdict = summary.verdict;
    const limits = this.index.scenarios[trace.header.scenario.name].limits;
    const n = summary.W_ref.length;
    const scale = Math.max(...summary.W_eff.flat()) / Math.max(...summary.W_ref.flat());
    const error = summary.W_ref.map((row, r) => row.map((w, c) => summary.W_eff[r][c] / scale - w));
    this.matrices.setPanels([
      { title: `programmed (${n}×${n})`, values: summary.W_ref, max: 1 },
      { title: "experienced", values: finished ? summary.W_eff.map((row) => row.map((v) => v / scale)) : null, max: 1 },
      { title: "error ×10", values: finished ? error : null, max: 0.1, error: true },
    ]);
    clear(this.el.metrics);
    const arrive = finished && arriving && !this.verdictShown;
    this.verdictShown = finished;
    if (!finished) {
      setReadout(this.el.verdict, "pending", "…");
      this.el.metrics.append(h("div", { class: "hint" }, "The unit is judged after bonding, at the last step."));
      this.el.runStats.textContent = "";
      return;
    }
    setReadout(this.el.verdict, verdict.pass ? "PASS" : "FAIL");
    const rows: [string, number, string, number, string][] = [
      ["throughput", verdict.throughput, "≥", limits.min_throughput, "throughput"],
      ["weakest channel", verdict.worst_channel, "≥", limits.min_worst_channel, "worst_channel"],
      ["worst leak (crosstalk)", verdict.crosstalk, "≤", limits.max_crosstalk, "crosstalk"],
      ["answer error [LSB]", verdict.max_error_lsb, "≤", limits.max_error_lsb, "known_answer"],
    ];
    const table = h("table", { class: "metrics" });
    if (arrive) table.dataset.arrive = "";
    rows.forEach(([name, value, sign, limit, key], i) => {
      const ok = verdict.checks[key];
      table.append(
        h(
          "tr",
          { style: `--i:${i}`, "data-ok": String(ok) },
          h("td", {}, name),
          h("td", { class: "num", "data-testid": `metric-${key}`, "data-value": value }, formatNumber(value, 3)),
          h("td", { class: "num limit" }, `${sign} ${limit}`),
          h("td", { class: ok ? "ok" : "bad" }, statusIcon(ok)),
        ),
      );
    });
    this.el.metrics.append(table);
    const offset = summary.prebond_offset;
    const shift = summary.dq_cure;
    this.el.runStats.dataset.value = String(summary.n_meas);
    this.el.runStats.textContent =
      `${summary.n_meas} measurements · ${summary.t_total_s.toFixed(1)} s cycle · ` +
      `pre-offset y ${offset[1].toFixed(2)} µm · cure shift y ${shift[1].toFixed(2)} µm`;
  }

  private syncTransport(): void {
    if (this.player.playing) setIcon(this.el.play as HTMLButtonElement, "pause", "Pause");
    else setIcon(this.el.play as HTMLButtonElement, "play", "Play");
  }
}

export { OPTIMIZER_COLORS, OPTIMIZER_NAMES };
