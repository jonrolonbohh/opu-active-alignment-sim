import { defineConfig } from "vite";

// Relative base so the same build works at "/" locally and under
// "/opu-active-alignment-sim/" on GitHub Pages.
export default defineConfig({
  base: "./",
  build: { target: "es2022", chunkSizeWarningLimit: 1500 },
});
