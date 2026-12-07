import { defineConfig } from "vite";

// Relative base so the same build works at "/" locally and under
// "/opu-active-alignment-sim/" on GitHub Pages.
export default defineConfig({
  base: "./",
  build: { target: "es2022", chunkSizeWarningLimit: 1500 },
  // "Run live" loads Pyodide with a dynamic import inside a module worker.
  worker: { format: "es" },
});
