// Forms' numbers as words (docs/forms-redesign-plan.md Part A, src/lib/forms/overviewWords.ts): the strip over the
// list, where a form lives, its line of fills, and one form's Results.
import assert from "node:assert/strict";
import { test } from "node:test";
import { changeNote, channelRows, durationText, falling, livesWords, rateNote, resultLines, sparkPoints, stopRows, stripLines, tiaWhy, type Summary } from "../src/lib/forms/overviewWords.ts";

const DAYS = 30;
const VIEWS = 22068;
const VIEWS_BEFORE = 19700;
const FILLS = 2190;
const FILLS_BEFORE = 1950;
const BOOKED = 214;
const BOOKED_FORMS = 3;
const MS_1M48 = 108_000;
const MS_40S = 40_000;
const MS_2M = 120_000;
const SPARK_W = 96;
const SPARK_H = 24;
const SPARK_PAD = 2;
const STARTED = 2980;
const PAGE_2 = 1410;
const RESULT_VIEWS = 4120;
const RESULT_FILLS = 386;
const RESULT_BOOKED = 312;
const TWO = 2;
const TEN = 10;
const HIGH = 5;
const LOW = 4;
const THREE = 3;

const summary = (o: Partial<Summary> = {}): Summary => ({
  days: DAYS,
  views: RESULT_VIEWS,
  views_before: 0,
  starts: STARTED,
  starts_before: 0,
  fills: RESULT_FILLS,
  fills_before: 0,
  booked: RESULT_BOOKED,
  booked_before: 0,
  median_ms: MS_1M48,
  visits: STARTED,
  steps: [],
  pages: [],
  channels: [],
  ...o,
});

test("the strip says each number against the range before", () => {
  const lines = stripLines({ views: VIEWS, views_before: VIEWS_BEFORE, fills: FILLS, fills_before: FILLS_BEFORE, booked: BOOKED, booked_before: 0, booked_forms: BOOKED_FORMS }, DAYS);
  assert.deepEqual(
    lines.map((l) => [l.label, l.value, l.note, l.tone]),
    [
      ["Views", "22,068", "+12% on the 30 before", "up"],
      ["Fills", "2,190", "+12% on the 30 before", "up"],
      ["Rate", "9.9%", "Steady", "flat"],
      ["Meetings booked", "214", "From 3 forms", "flat"],
    ],
  );
  assert.equal(changeNote(1, 0, DAYS).note, "None in the 30 before");
  assert.equal(changeNote(0, 0, DAYS).note, "");
  assert.equal(changeNote(BOOKED_FORMS, BOOKED_FORMS, DAYS).note, "Same as the 30 before");
  assert.deepEqual(changeNote(1, TWO, DAYS), { note: "-50% on the 30 before", tone: "down" });
  assert.deepEqual(rateNote([TWO, TEN], [1, TEN], DAYS), { note: "+10.0 pts on the 30 before", tone: "up" });
});

test("time to fill reads in minutes and seconds", () => {
  assert.equal(durationText(MS_1M48), "1m 48s");
  assert.equal(durationText(MS_40S), "40s");
  assert.equal(durationText(MS_2M), "2m");
  assert.equal(durationText(null), "");
});

test("where a form lives", () => {
  assert.deepEqual(livesWords({ kind: "none" }), { icon: "", text: "Not live", title: "", quiet: true });
  assert.equal(livesWords({ kind: "link" }).text, "Link");
  assert.equal(livesWords({ kind: "landing", text: "Free audit" }).text, "On the Free audit page");
  assert.deepEqual(livesWords({ kind: "embed", text: "acme.com/demo", url: "https://acme.com/demo?x=1" }), { icon: "code", text: "Embedded on acme.com/demo", title: "https://acme.com/demo?x=1", quiet: false });
  assert.equal(livesWords({ kind: "popup", text: "acme.com" }).text, "Popup on acme.com");
});

test("a line of fills: its points and whether it falls", () => {
  assert.equal(sparkPoints([0, 1], SPARK_W, SPARK_H, SPARK_PAD), "0.0,22.0 96.0,2.0");
  assert.equal(sparkPoints([1], SPARK_W, SPARK_H, SPARK_PAD), "");
  assert.equal(falling([HIGH, LOW, 1, 0]), true);
  assert.equal(falling([0, 1, LOW, HIGH]), false);
});

test("Results: the numbers on top", () => {
  const lines = resultLines(summary());
  assert.deepEqual(
    lines.map((l) => [l.label, l.value, l.note]),
    [
      ["Views", "4,120", "None in the 30 before"],
      ["Started", "2,980", "72% of views"],
      ["Fills", "386", "9.4% of views"],
      ["Booked", "312", "81% of fills"],
      ["Time to fill", "1m 48s", "Median"],
    ],
  );
});

test("Where people stop: views, each page reached, then the fills", () => {
  const rows = stopRows(summary({ pages: ["Intro", "", "Your company"], steps: [{ step: 0, reached: STARTED }, { step: 1, reached: STARTED }, { step: TWO, reached: PAGE_2 }] }));
  assert.deepEqual(rows.map((r) => [r.label, r.n, r.bad]), [["Intro", RESULT_VIEWS, false], ["Page 2", STARTED, false], ["Your company", PAGE_2, true], ["Thank you", RESULT_FILLS, true]]);
  assert.equal(rows[0]!.drop, null);
  const rise = stopRows(summary({ pages: ["Intro", "Your company"], steps: [{ step: 1, reached: 1 }] }));
  assert.equal(rise.at(-1)!.drop, null, "more fills than reached the last page is no drop");
  const one = stopRows(summary());
  assert.deepEqual(one.map((r) => r.label), ["Saw the form", "Started", "Thank you"]);
  assert.ok(tiaWhy("Demo request", DAYS, one).startsWith("Why do people stop on my Demo request form? In the last 30 days: Saw the form 4,120, Started 2,980 (-28%)"));
});

test("Where fills come from: each channel and its share", () => {
  const rows = channelRows(summary({ channels: [{ channel: "inline", fills: THREE }, { channel: "none", fills: 1 }] }));
  assert.deepEqual(rows, [{ label: "Website, in the page", fills: THREE, share: "75.0%" }, { label: "Other", fills: 1, share: "25.0%" }]);
});
