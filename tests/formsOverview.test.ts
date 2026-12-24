// One form's funnel (docs/forms-guided.md, src/lib/forms/overviewWords.ts): opened, each page reached, then sent.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_DAYS, funnelSteps, type Summary } from "../src/lib/forms/overviewWords.ts";

const VIEWS = 42;
const STARTS = 25;
const FILLS = 11;
const PAGE_2 = 22;
const PAGE_3 = 18;
const summary = (o: Partial<Summary> = {}): Summary => ({ days: DEFAULT_DAYS, views: VIEWS, views_before: 0, starts: STARTS, starts_before: 0, fills: FILLS, fills_before: 0, booked: 0, booked_before: 0, median_ms: null, visits: STARTS, steps: [], pages: [], channels: [], ...o });
const steps = (...reached: number[]) => reached.map((n, step) => ({ step, reached: n }));
const rows = (o: Partial<Summary>) => funnelSteps(summary(o)).map((r) => [r.label, r.n]);

test("a form with pages: opened, each page by its name, then sent", () => {
  assert.deepEqual(rows({ steps: steps(STARTS, PAGE_2, PAGE_3), pages: ["", "Details", "About you"] }), [["Viewed", VIEWS], ["Page 1", STARTS], ["Details", PAGE_2], ["About you", PAGE_3], ["Submitted", FILLS]]);
});

test("a form with one page has Started in the middle", () => {
  assert.deepEqual(rows({ steps: steps(STARTS), pages: [""] }), [["Viewed", VIEWS], ["Started", STARTS], ["Submitted", FILLS]]);
  assert.deepEqual(rows({ views: 0, starts: 0, fills: 0 }), [["Viewed", 0], ["Started", 0], ["Submitted", 0]]);
});

test("a page some people skip never reads lower than the one after it", () => {
  assert.deepEqual(rows({ steps: steps(STARTS, 1, PAGE_3), pages: ["", "", ""] }).map((r) => r[1]), [VIEWS, STARTS, PAGE_3, PAGE_3, FILLS]);
});

test("more answers than views still makes a funnel that only narrows", () => {
  assert.deepEqual(rows({ views: 2, starts: 1, fills: FILLS }).map((r) => r[1]), [FILLS, FILLS, FILLS]);
});
