// What a higher plan adds, as the app shows it (src/lib/planPeeks.ts): every lock with a screen is shown once, on the
// plan that has it, and never on a plan that already does.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DRAWINGS } from "../src/components/app/drawings.ts";
import { lockedPeeks, PEEKS, peekWords } from "../src/lib/planPeeks.ts";
import { allows, FEATURES } from "../src/lib/plans.ts";

test("every locked feature but routing has one peek, with words and a drawing of its own", () => {
  const want = Object.keys(FEATURES).filter((f) => f !== "routing").sort();
  assert.deepEqual(PEEKS.map((p) => p.feature).sort(), want);
  assert.equal(new Set(PEEKS.map((p) => p.drawing)).size, PEEKS.length);
  for (const p of PEEKS) {
    assert.ok(p.drawing in DRAWINGS, p.drawing);
    assert.ok(p.title && p.line.endsWith("."), p.feature);
  }
});

test("a plan sees only what it doesn't have, nearest plan first", () => {
  assert.deepEqual(lockedPeeks("trial").map((g) => g.plan), ["growth", "pro", "scale"]);
  assert.deepEqual(lockedPeeks("growth").map((g) => g.plan), ["pro", "scale"]);
  assert.deepEqual(lockedPeeks("pro").map((g) => g.plan), ["scale"]);
  assert.deepEqual(lockedPeeks("scale"), []);
  // Old plan ids read as their new plan.
  assert.deepEqual(lockedPeeks("starter"), lockedPeeks("growth"));
  for (const plan of ["trial", "growth", "pro"]) for (const g of lockedPeeks(plan)) for (const p of g.peeks) assert.ok(!allows(plan, p.feature) && allows(g.plan, p.feature));
});

test("the sidebar's line names what the next plan adds", () => {
  assert.equal(peekWords(lockedPeeks("trial")[0]!.peeks), "Payments, signatures and no badge", "an open trial already has integrations");
  assert.equal(peekWords(lockedPeeks("trial", false)[0]!.peeks), "Integrations, payments, signatures and no badge", "a trial that ended doesn't");
  assert.equal(peekWords(lockedPeeks("growth")[0]!.peeks), "Tracking domain, Deliverability and Partial submissions");
  assert.equal(peekWords([]), "");
});
