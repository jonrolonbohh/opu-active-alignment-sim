import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { THEME, PHASE_COLORS, FONTS, canvasFont, cssVarName, hexNumber, mix, rgb } from "../src/theme.ts";

test("the palette is the approved one", () => {
  assert.equal(THEME.bg, "#0B0E13");
  assert.equal(THEME.panel, "#10141B");
  assert.equal(THEME.accent, "#6CB8F0");
  assert.equal(THEME.orange, "#F0A868");
  assert.equal(PHASE_COLORS.coarse, THEME.orange);
  assert.equal(PHASE_COLORS.fine, THEME.blue);
  assert.equal(PHASE_COLORS.cure, THEME.violet);
});

test("helpers", () => {
  assert.equal(cssVarName("borderStrong"), "--border-strong");
  assert.equal(hexNumber("#0B0E13"), 0x0b0e13);
  assert.deepEqual(rgb("#F0A868"), [240, 168, 104]);
  assert.equal(mix("#000000", "#ffffff", 0.5), "#808080");
  assert.equal(mix("#000000", "#ffffff", 7), "#ffffff");
});

test("no colour is written by hand outside theme.ts", () => {
  const stray = /#[0-9a-fA-F]{6}\b|0x[0-9a-fA-F]{6}\b|rgba?\(\s*\d/;
  const hits = [];
  for (const name of readdirSync("src", { recursive: true })) {
    const file = String(name);
    if (!/\.(ts|css)$/.test(file) || file === "theme.ts") continue;
    readFileSync(`src/${file}`, "utf8").split("\n").forEach((line, n) => {
      if (stray.test(line)) hits.push(`${file}:${n + 1}`);
    });
  }
  assert.deepEqual(hits, []);
});

test("the page background painted before scripts run matches the theme", () => {
  assert.ok(readFileSync("index.html", "utf8").includes(`background:${THEME.bg}`));
});

test("canvas fonts come from FONTS", () => {
  assert.equal(canvasFont(11, "mono"), `400 11px ${FONTS.mono}`);
  assert.equal(canvasFont(11), `400 11px ${FONTS.body}`);
  assert.equal(canvasFont(14, "heading", 600), `600 14px ${FONTS.heading}`);
});

test("no system font stack is written outside theme.ts", () => {
  const hits = [];
  for (const name of readdirSync("src", { recursive: true })) {
    const file = String(name);
    if (!/\.(ts|css)$/.test(file) || file === "theme.ts") continue;
    if (/-apple-system|Segoe UI/.test(readFileSync(`src/${file}`, "utf8"))) hits.push(file);
  }
  assert.deepEqual(hits, []);
});
