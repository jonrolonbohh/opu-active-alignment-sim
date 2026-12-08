import assert from "node:assert/strict";
import { test } from "node:test";
import { listboxKey } from "../src/ui/listbox.ts";

const closed = { open: false, active: 0 };
test("Enter, Space and ArrowDown open on the selected row", () => {
  for (const key of ["Enter", " ", "ArrowDown"]) {
    assert.deepEqual(listboxKey(closed, key, 3, 2), { state: { open: true, active: 2 } });
  }
});
test("arrows move and stop at the ends; Home and End jump", () => {
  const open = { open: true, active: 0 };
  assert.equal(listboxKey(open, "ArrowUp", 3, 0).state.active, 0);
  assert.equal(listboxKey(open, "ArrowDown", 3, 0).state.active, 1);
  assert.equal(listboxKey({ open: true, active: 2 }, "ArrowDown", 3, 0).state.active, 2);
  assert.equal(listboxKey(open, "End", 3, 0).state.active, 2);
  assert.equal(listboxKey({ open: true, active: 2 }, "Home", 3, 0).state.active, 0);
});
test("Enter picks the active row and closes; Escape and Tab close without picking", () => {
  assert.deepEqual(listboxKey({ open: true, active: 1 }, "Enter", 3, 0), { state: { open: false, active: 1 }, pick: 1 });
  assert.deepEqual(listboxKey({ open: true, active: 1 }, "Escape", 3, 0), { state: { open: false, active: 1 } });
  assert.deepEqual(listboxKey({ open: true, active: 1 }, "Tab", 3, 0), { state: { open: false, active: 1 } });
});
test("other keys change nothing", () => {
  assert.deepEqual(listboxKey(closed, "a", 3, 0), { state: closed });
});
