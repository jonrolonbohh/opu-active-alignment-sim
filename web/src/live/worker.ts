// Web worker: loads Pyodide (Python compiled to WebAssembly), installs this project's own
// wheel and runs the simulator on request. Nothing here knows about the page.

const PYODIDE_BASE = "https://cdn.jsdelivr.net/pyodide/v0.28.3/full/";

interface Pyodide {
  version: string;
  loadPackage(names: string | string[]): Promise<void>;
  runPythonAsync(code: string): Promise<unknown>;
  globals: { set(name: string, value: unknown): void };
}

export type WorkerRequest =
  | { type: "init"; wheelUrl: string }
  | { type: "run"; id: number; args: Record<string, unknown> };

export type WorkerReply =
  | { type: "progress"; message: string }
  | { type: "ready"; python: string }
  | { type: "result"; id: number; json: string; seconds: number }
  | { type: "error"; id: number | null; message: string };

const scope = self as unknown as {
  postMessage(reply: WorkerReply): void;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
};
let pyodide: Pyodide | null = null;

async function init(wheelUrl: string): Promise<void> {
  scope.postMessage({ type: "progress", message: "Downloading Python…" });
  const module = (await import(/* @vite-ignore */ `${PYODIDE_BASE}pyodide.mjs`)) as {
    loadPyodide(options: { indexURL: string }): Promise<Pyodide>;
  };
  const runtime = await module.loadPyodide({ indexURL: PYODIDE_BASE });
  scope.postMessage({ type: "progress", message: "Loading numpy…" });
  await runtime.loadPackage("numpy");
  scope.postMessage({ type: "progress", message: "Installing the simulator package…" });
  await runtime.loadPackage(wheelUrl);
  const python = String(await runtime.runPythonAsync("import sys, opu_align.live\nsys.version.split()[0]"));
  pyodide = runtime;
  scope.postMessage({ type: "ready", python });
}

async function run(id: number, args: Record<string, unknown>): Promise<void> {
  if (!pyodide) throw new Error("Python is not loaded yet");
  const started = performance.now();
  pyodide.globals.set("live_args", JSON.stringify(args));
  const json = String(
    await pyodide.runPythonAsync(
      "import json\nfrom opu_align.live import run_json\nrun_json(**json.loads(live_args))",
    ),
  );
  scope.postMessage({ type: "result", id, json, seconds: (performance.now() - started) / 1000 });
}

scope.onmessage = (event) => {
  const request = event.data;
  const id = request.type === "run" ? request.id : null;
  const work = request.type === "init" ? init(request.wheelUrl) : run(request.id, request.args);
  work.catch((error: unknown) => scope.postMessage({ type: "error", id, message: String(error) }));
};
