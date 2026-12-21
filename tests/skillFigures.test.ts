// Skill figures (docs/tia-skills-plan.md Part 5.4): every Claritia skill has its own drawing, each one loads, names
// itself for screen readers, rises with intensity, and its tour stays inside the 400 × 320 frame.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FIGURES,
  hasFigure,
  loadFigure,
} from "../src/components/app/skills/figures/index.ts";
import { parameter } from "../src/lib/hairline/mount.ts";
import { SYSTEM_SKILLS } from "../src/lib/agent/skills/system.ts";

test("every Claritia skill has a figure, and every figure a skill", () => {
  const slugs = SYSTEM_SKILLS.map((s) => s.slug).sort();
  assert.deepEqual(Object.keys(FIGURES).sort(), slugs);
  assert.equal(hasFigure("no-such-skill"), false);
});

test("an unknown skill loads no figure", async () => {
  assert.equal(await loadFigure("no-such-skill"), null);
});

test("each figure has a label, a rising range and a tour inside the frame", async () => {
  for (const slug of Object.keys(FIGURES)) {
    const f = await loadFigure(slug);
    assert.ok(f, slug);
    assert.ok(f.label.length > 20 && f.label.endsWith("."), `${slug}: label`);
    const [lo, mid, hi] = f.range;
    assert.ok(lo < mid && mid < hi, `${slug}: range ${f.range.join(", ")}`);
    assert.equal(typeof f.mount, "function", slug);
    const stops = f.tour.filter((p): p is [number, number] => p !== null);
    assert.ok(stops.length >= 2, `${slug}: tour`);
    for (const [x, y] of stops)
      assert.ok(
        x >= 0 && x <= 400 && y >= 0 && y <= 320,
        `${slug}: tour ${x},${y}`,
      );
  }
});

test("intensity maps onto a figure's range in two straight lines", () => {
  const r = [5, 11, 18] as const;
  assert.equal(parameter(r, 0), 5);
  assert.equal(parameter(r, 0.25), 8);
  assert.equal(parameter(r, 0.5), 11);
  assert.equal(parameter(r, 1), 18);
  assert.equal(parameter(r, 7), 18);
  assert.equal(parameter(r, "x"), 11);
});
