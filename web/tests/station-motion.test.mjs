// What the station view draws, checked on every saved run (the rigs are built without a screen).
// The view magnifies motion so it can be seen, but the search must still look like a machine
// homing in: small trial moves that die away, not a part and a hexapod being thrown about.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import * as THREE from "three";

import { buildRig } from "../src/scene/rigs.ts";

const dataDir = new URL("../public/data/", import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(name, dataDir), "utf8"));
const index = read("index.json");
const SEARCH = ["fine", "polish"];

/** Where the hexapod's platform and a corner of the part are drawn at every step of a run. */
function drawnPath(trace) {
  const rig = buildRig(trace.header.scenario.name, trace);
  const platform = rig.hexapod.platform.children[0];
  const box = new THREE.Box3().setFromObject(rig.part);
  const corner = rig.part.worldToLocal(box.max.clone());
  return trace.events.map((event) => {
    rig.setStep(event, true);
    rig.group.updateMatrixWorld(true);
    return {
      phase: event.phase,
      platform: platform.getWorldPosition(new THREE.Vector3()),
      corner: rig.part.localToWorld(corner.clone()),
    };
  });
}

/** How far each search step moves the thing, sorted. */
function searchMoves(path, key) {
  const moves = [];
  for (let k = 1; k < path.length; k++) {
    if (SEARCH.includes(path[k].phase)) moves.push(path[k][key].distanceTo(path[k - 1][key]));
  }
  return moves.sort((a, b) => a - b);
}
const share = (sorted, fraction) => sorted[Math.floor(fraction * (sorted.length - 1))];

const paths = index.traces.map((entry) => {
  const trace = read(`${entry.id}.json`);
  const perfect = { ...trace.events[0], truth: { q_true: [0, 0, 0, 0, 0, 0] } };
  return { id: entry.id, path: drawnPath(trace), aligned: drawnPath({ ...trace, events: [perfect] })[0] };
});

test("no search step throws the hexapod platform about", () => {
  // the platform stands about 5 units tall; a trial move should shift it by a small part of that
  for (const { id, path } of paths) {
    const moves = searchMoves(path, "platform");
    assert.ok(share(moves, 0.9) < 0.75, `${id}: 1 search step in 10 moves the platform ${share(moves, 0.9).toFixed(2)} units or more`);
    assert.ok(moves.at(-1) < 1.4, `${id}: one search step moves the platform ${moves.at(-1).toFixed(2)} units`);
  }
});

test("most search steps are small moves of the part", () => {
  for (const { id, path } of paths) {
    const moves = searchMoves(path, "corner");
    assert.ok(share(moves, 0.5) < 0.3, `${id}: the typical search step moves the part ${share(moves, 0.5).toFixed(2)} units`);
    assert.ok(moves.at(-1) < 1.4, `${id}: one search step moves the part ${moves.at(-1).toFixed(2)} units`);
  }
});

test("the travel the rig reports for pacing is what is drawn, whatever pose it was left in", () => {
  const trace = read(`${index.traces[0].id}.json`);
  const fresh = buildRig(trace.header.scenario.name, trace).travel(trace.events);
  const posed = buildRig(trace.header.scenario.name, trace);
  posed.setStep(trace.events[0], true);
  const afterPose = posed.travel(trace.events);
  fresh.forEach((value, k) => assert.ok(Math.abs(value - afterPose[k]) < 1e-9, `step ${k}`));
  // while the gripper holds the part, it is at least the platform's move and the part's move
  const path = drawnPath(trace);
  assert.equal(fresh[0], 0);
  for (let k = 1; k < path.length; k++) {
    if (!SEARCH.includes(path[k].phase)) continue;
    for (const key of ["platform", "corner"]) {
      const moved = path[k][key].distanceTo(path[k - 1][key]);
      assert.ok(fresh[k] >= moved - 1e-9, `step ${k}: travel ${fresh[k]} but the ${key} moves ${moved}`);
    }
  }
});

test("a misplaced part still looks misplaced at the start, and aligned at the end", () => {
  for (const { id, path, aligned } of paths) {
    const startOff = path[0].corner.distanceTo(aligned.corner);
    const endOff = path.at(-1).corner.distanceTo(aligned.corner);
    assert.ok(startOff > 0.4, `${id}: the part starts only ${startOff.toFixed(2)} units from aligned`);
    assert.ok(endOff < 0.25, `${id}: the part ends ${endOff.toFixed(2)} units from aligned`);
  }
});
