// The "Run live" strip in the Lab: load Python on request, prove it reproduces a saved run,
// and only then offer free inputs (your own starting error and noise seed).

import type { DataIndex } from "../data.ts";
import { formatNumber, h, setReadout } from "../dom.ts";
import { btn } from "../ui/controls.ts";
import type { Trace } from "../trace.ts";
import { LiveRunner, traceDifference } from "./client.ts";
import type { LiveArgs } from "./client.ts";

/** A live run must match the saved run of the same unit to this many units, or live mode stays off. */
export const PARITY_TOLERANCE = 1e-9;

export interface LiveHost {
  /** The trace on screen (a saved preset or an earlier live run). */
  current(): Trace | null;
  settings(): { scenario: string; optimizer: string; noise: string; comp: boolean };
  show(trace: Trace): void;
  /** The status changed (loading, ready, running, unavailable). */
  notify?(): void;
}

type Status = "idle" | "loading" | "ready" | "running" | "unavailable";

export class LivePanel {
  readonly element: HTMLElement;
  private runner: LiveRunner | null = null;
  private status: Status = "idle";
  private difference: number | null = null;
  private lastSeconds: number | null = null;
  private message: HTMLElement;
  private body: HTMLElement;
  private index: DataIndex;
  private host: LiveHost;
  private inputs: { x: HTMLInputElement; y: HTMLInputElement; seed: HTMLInputElement } | null = null;

  constructor(index: DataIndex, host: LiveHost) {
    this.index = index;
    this.host = host;
    this.message = h("span", { class: "live-message", "data-testid": "live-status", "aria-live": "polite" });
    this.body = h("div", { class: "live-body" });
    // The explanation comes first, then the buttons it talks about.
    this.element = h("div", { class: "live-panel" }, this.message, this.body);
    this.renderIdle();
  }

  snapshot(): { status: Status; difference: number | null; seconds: number | null; python: string } {
    return {
      status: this.status,
      difference: this.difference,
      seconds: this.lastSeconds,
      python: this.runner?.python ?? "",
    };
  }

  /** The Lab switched back to a saved run: say so, and offer its start as the next live input. */
  presetShown(): void {
    if (this.status !== "ready") return;
    this.say("ready", "Showing a saved run. Change the numbers and press Run to compute a new one.");
    this.fillFrom(this.host.current());
  }

  dispose(): void {
    this.runner?.dispose();
    this.runner = null;
  }

  // ---- states ---------------------------------------------------------------------

  private say(status: Status, text: string): void {
    const changed = status !== this.status;
    this.status = status;
    if (changed) this.host.notify?.();
    setReadout(this.message, status, text);
    this.element.dataset.status = status;
  }

  private renderIdle(): void {
    const start = btn("Run live in your browser", () => void this.start(start));
    start.dataset.testid = "live-start";
    this.body.replaceChildren(start);
    this.say(
      "idle",
      "Everything above replays saved runs. This loads Python into the page (about 10 MB, once) so you can try your own starting error.",
    );
  }

  private async start(button: HTMLButtonElement): Promise<void> {
    const golden = this.host.current();
    if (!golden || this.status !== "idle") return;
    button.disabled = true;
    this.say("loading", "Starting…");
    const runner = new LiveRunner();
    this.runner = runner;
    try {
      const wheel = new URL(`./py/${this.index.wheel}`, document.baseURI).href;
      await runner.start(wheel, (text) => this.say("loading", text));
      this.say("loading", "Checking that the live result matches the saved one…");
      const header = golden.header;
      const check = await runner.run({
        scenario: header.scenario.name,
        optimizer: header.optimizer.name,
        noise: header.noise,
        seed: header.seed,
        placement_error: header.truth.placement_error,
        compensated: header.compensated,
      });
      this.difference = traceDifference(check.trace, golden);
      if (!(this.difference <= PARITY_TOLERANCE)) {
        throw new Error(`the live run differs from the saved run by ${this.difference}`);
      }
      this.renderReady();
    } catch (error) {
      runner.dispose();
      this.runner = null;
      this.body.replaceChildren();
      const reason = error instanceof Error ? error.message : String(error);
      this.say("unavailable", `Live mode is not available here (${reason}). The saved runs above still work.`);
    }
  }

  private renderReady(): void {
    const number = (label: string, testid: string, step: string) => {
      const input = h("input", { type: "number", class: "number-box", step, "data-testid": testid, "aria-label": label });
      return { input, field: h("label", { class: "field" }, h("span", { class: "label" }, label), input) };
    };
    const x = number("start error x [µm]", "live-x", "0.5");
    const y = number("start error y [µm]", "live-y", "0.5");
    const seed = number("noise seed", "live-seed", "1");
    this.inputs = { x: x.input, y: y.input, seed: seed.input };
    const run: HTMLButtonElement = btn("Run", () => void this.run([run, random]), "primary");
    run.dataset.testid = "live-run";
    const random: HTMLButtonElement = btn(
      "Random start",
      () => {
        this.randomise();
        void this.run([run, random]);
      },
    );
    random.dataset.testid = "live-random";
    this.body.replaceChildren(x.field, y.field, seed.field, run, random);
    this.fillFrom(this.host.current());
    this.say(
      "ready",
      `Python ${this.runner?.python ?? ""} is running in this page and reproduced the saved run exactly. ` +
        "Change the numbers and press Run.",
    );
  }

  private fillFrom(trace: Trace | null): void {
    if (!trace || !this.inputs) return;
    const placement = trace.header.truth.placement_error;
    this.inputs.x.value = String(placement[0]);
    this.inputs.y.value = String(placement[1]);
    this.inputs.seed.value = String(trace.header.seed);
  }

  /** How far off the part may start and still be found: the station's capture range. */
  private captureRange(): number[] {
    return this.index.scenarios[this.host.settings().scenario].capture_range;
  }

  private randomise(): void {
    if (!this.inputs) return;
    const range = this.captureRange();
    const draw = (limit: number) => ((Math.random() * 2 - 1) * 0.6 * limit).toFixed(1);
    this.inputs.x.value = draw(range[0]);
    this.inputs.y.value = draw(range[1]);
    this.inputs.seed.value = String(1 + Math.floor(Math.random() * 999));
  }

  private async run(buttons: HTMLButtonElement[]): Promise<void> {
    const current = this.host.current();
    if (!this.runner || !this.inputs || !current || this.status === "running") return;
    const settings = this.host.settings();
    if (current.header.scenario.name !== settings.scenario) {
      this.say("ready", "The run above is still loading. Press Run again in a moment.");
      return;
    }
    const range = this.captureRange();
    const within = (input: HTMLInputElement, limit: number) => {
      const value = Number(input.value);
      const safe = Number.isFinite(value) ? Math.min(limit, Math.max(-limit, value)) : 0;
      input.value = String(safe);
      return safe;
    };
    // x and y come from the inputs; the other four axes keep the start of the run on screen.
    const placement = [...current.header.truth.placement_error];
    placement[0] = within(this.inputs.x, range[0]);
    placement[1] = within(this.inputs.y, range[1]);
    const seed = Math.max(0, Math.round(Number(this.inputs.seed.value) || 0));
    this.inputs.seed.value = String(seed);
    const args: LiveArgs = {
      scenario: settings.scenario,
      optimizer: settings.optimizer,
      noise: settings.noise,
      seed,
      placement_error: placement,
      compensated: settings.comp,
    };
    for (const button of buttons) button.disabled = true;
    this.say("running", "Running the alignment in Python…");
    try {
      const result = await this.runner.run(args);
      this.lastSeconds = result.seconds;
      const now = this.host.settings();
      const unchanged = (["scenario", "optimizer", "noise", "comp"] as const).every((key) => now[key] === settings[key]);
      if (!unchanged) {
        this.say("ready", "The settings changed while that run was computing, so it was not shown. Press Run again.");
        return;
      }
      const verdict = result.trace.summary.verdict.pass ? "PASS" : "FAIL";
      this.host.show(result.trace);
      this.say(
        "ready",
        `Live run: start (${formatNumber(placement[0], 1)}, ${formatNumber(placement[1], 1)}) µm, seed ${seed} → ` +
          `${verdict} after ${result.trace.summary.n_meas} readings, computed in ${formatNumber(result.seconds, 1)} s.`,
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      if (this.runner.dead) {
        // the worker is gone: take the inputs away rather than leave buttons that cannot work
        this.inputs = null;
        this.body.replaceChildren();
        this.say("unavailable", `Live mode stopped (${reason}). Reload the page to try again; the saved runs still work.`);
        return;
      }
      this.say("ready", `That run failed: ${reason}`);
    } finally {
      for (const button of buttons) button.disabled = false;
    }
  }
}
