// The table view's column widths: a row that nearly fits shows whole (Campaigns cut its last columns off at 1440px).
import assert from "node:assert/strict";
import { test } from "node:test";
import { fitWidths } from "../src/lib/db/fitWidths.ts";

const COLS = [
  { key: "name", width: 300 },
  { key: "status", width: 100 },
  { key: "owner", width: 100 },
];
const sum = (w: Record<string, number>) => Object.values(w).reduce((n, x) => n + x, 0);

test("columns keep their width when there's room, and before the table is measured", () => {
  for (const room of [500, 900, 0])
    assert.deepEqual(fitWidths(COLS, {}, room), { name: 300, status: 100, owner: 100 });
});

test("a row that nearly fits shrinks to fit", () => {
  const w = fitWidths(COLS, {}, 450);
  assert.ok(sum(w) <= 450);
  assert.deepEqual(w, { name: 270, status: 90, owner: 90 });
});

test("columns stop shrinking at 75%, and the table scrolls", () => {
  assert.deepEqual(fitWidths(COLS, {}, 200), { name: 225, status: 75, owner: 75 });
});

test("a width set by hand stays, and only the others give way", () => {
  assert.deepEqual(fitWidths(COLS, { name: 320 }, 500), { name: 320, status: 90, owner: 90 });
  assert.deepEqual(fitWidths(COLS, { name: 320, status: 120, owner: 90 }, 300), { name: 320, status: 120, owner: 90 });
});
