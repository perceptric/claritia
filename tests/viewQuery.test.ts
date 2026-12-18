// The database kit's view model (src/lib/db/viewQuery.ts): every filter rule, "me", several sorts with empty values
// last, the search, and groups (status in the options' order, people, dates by week, checkboxes).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Column } from "../src/components/app/db/types.ts";
import type { ViewConfig } from "../src/lib/campaigns/shape.ts";
import { applyView, groupRows, opsFor, passes, sortRows, spanOf, weekOf } from "../src/lib/db/viewQuery.ts";

type Row = { id: string; text: string; status: string; who: string; due: string | null; starts: string | null; points: number | null; done: boolean; labels: string[] };

/** Friday, December 18, 2026. */
const TODAY = "2026-12-18";
const MONDAY = "2026-12-14";
const ME_ID = "u1";
const LOW = 1;
const MID = 3;
const HIGH = 8;
const TWO = "2";

const STATUS: Column<Row> = {
  key: "status",
  label: "Status",
  kind: "status",
  get: (r) => r.status,
  options: [
    { value: "todo", label: "To do" },
    { value: "doing", label: "Doing" },
    { value: "done", label: "Done" },
  ],
};
const WHO: Column<Row> = { key: "who", label: "Assignee", kind: "person", get: (r) => r.who || null, people: [{ id: "u1", label: "Ana" }, { id: "tia", label: "Tia", tia: true }, { id: "u2", label: "Ben" }] };
const DUE: Column<Row> = { key: "due", label: "Due", kind: "dates", get: (r) => r.starts, getEnd: (r) => r.due };
const DONE: Column<Row> = { key: "done", label: "Checked", kind: "checkbox", get: (r) => r.done };
const LABELS: Column<Row> = { key: "labels", label: "Labels", kind: "multi", get: (r) => r.labels, options: [{ value: "web", label: "Web" }, { value: "ads", label: "Ads" }] };
const COLUMNS: Column<Row>[] = [{ key: "text", label: "Task", kind: "title", get: (r) => r.text }, STATUS, WHO, DUE, { key: "points", label: "Points", kind: "number", get: (r) => r.points }, DONE, LABELS];
const row = (id: string, o: Partial<Row>): Row => ({ id, text: id, status: "todo", who: "", due: null, starts: null, points: null, done: false, labels: [], ...o });
const ROWS: Row[] = [
  row("brief", { status: "doing", who: "u1", due: "2026-12-16", points: MID, labels: ["web"] }),
  row("ads copy", { status: "todo", who: "tia", due: "2026-12-20", starts: "2026-12-10", points: HIGH, labels: ["ads", "web"] }),
  row("launch", { status: "done", who: "u2", due: "2027-01-05", points: LOW, done: true }),
  row("recap", { status: "todo", who: "", due: null }),
  row("plan", { status: "todo", who: "u1", due: "2026-12-31" }),
];
const [BRIEF, ADS, , RECAP] = ROWS;
const ids = (rs: Row[]) => rs.map((r) => r.id);
const view = (config: ViewConfig, search?: string) => applyView(ROWS, COLUMNS, config, ME_ID, { today: TODAY, search });
const only = (config: ViewConfig, search?: string) => ids(view(config, search).groups[0]!.rows);

test("is, not and me", () => {
  assert.deepEqual(only({ filters: [{ field: "status", op: "is", value: "todo" }] }), ["ads copy", "recap", "plan"]);
  assert.deepEqual(only({ filters: [{ field: "status", op: "not", value: "todo" }] }), ["brief", "launch"]);
  assert.deepEqual(only({ filters: [{ field: "who", op: "is", value: "me" }] }), ["brief", "plan"]);
  assert.deepEqual(only({ filters: [{ field: "labels", op: "is", value: "web" }] }), ["brief", "ads copy"]);
  assert.deepEqual(only({ filters: [{ field: "done", op: "is", value: "true" }] }), ["launch"]);
});

test("contains and empty", () => {
  assert.deepEqual(only({ filters: [{ field: "text", op: "contains", value: "AD" }] }), ["ads copy"]);
  assert.deepEqual(only({ filters: [{ field: "who", op: "empty" }] }), ["recap"]);
  assert.deepEqual(only({ filters: [{ field: "who", op: "empty", value: "false" }] }), ["brief", "ads copy", "launch", "plan"]);
  assert.deepEqual(only({ filters: [{ field: "labels", op: "empty" }] }), ["launch", "recap", "plan"]);
});

test("within this week, this month and overdue, read on a span's end", () => {
  assert.deepEqual(only({ filters: [{ field: "due", op: "within", value: "week" }] }), ["brief", "ads copy"]);
  assert.deepEqual(only({ filters: [{ field: "due", op: "within", value: "month" }] }), ["brief", "ads copy", "plan"]);
  assert.deepEqual(only({ filters: [{ field: "due", op: "within", value: "overdue" }] }), ["brief"]);
});

test("before and after, on dates, today and numbers", () => {
  assert.deepEqual(only({ filters: [{ field: "due", op: "before", value: "2026-12-20" }] }), ["brief"]);
  assert.deepEqual(only({ filters: [{ field: "due", op: "after", value: "today" }] }), ["ads copy", "launch", "plan"]);
  assert.deepEqual(only({ filters: [{ field: "points", op: "after", value: TWO }] }), ["brief", "ads copy"]);
  assert.deepEqual(only({ filters: [{ field: "points", op: "before", value: TWO }] }), ["launch"]);
});

test("filters all have to pass, and an unknown column passes", () => {
  assert.deepEqual(only({ filters: [{ field: "status", op: "is", value: "todo" }, { field: "who", op: "is", value: "me" }] }), ["plan"]);
  assert.ok(passes(BRIEF!, { field: "gone", op: "is", value: "x" }, undefined, ME_ID, TODAY));
});

test("search reads titles and the labels of options and people", () => {
  assert.deepEqual(only({}, "ana"), ["brief", "plan"]);
  assert.deepEqual(only({}, "in progress"), []);
  assert.deepEqual(only({}, "doing"), ["brief"]);
});

test("several sorts, status in its options' order, empty values last both ways", () => {
  assert.deepEqual(ids(sortRows(ROWS, [{ field: "status", dir: "asc" }, { field: "points", dir: "desc" }], COLUMNS)), ["ads copy", "recap", "plan", "brief", "launch"]);
  assert.deepEqual(ids(sortRows(ROWS, [{ field: "points", dir: "asc" }], COLUMNS)), ["launch", "brief", "ads copy", "recap", "plan"]);
  assert.deepEqual(ids(sortRows(ROWS, [{ field: "points", dir: "desc" }], COLUMNS)), ["ads copy", "brief", "launch", "recap", "plan"]);
  assert.deepEqual(ids(sortRows(ROWS, [{ field: "who", dir: "asc" }], COLUMNS)), ["brief", "plan", "launch", "ads copy", "recap"]);
  assert.deepEqual(ids(sortRows(ROWS, [], COLUMNS)), ids(ROWS));
});

test("status groups follow the options, empty ones kept", () => {
  const g = view({ group: "status", filters: [{ field: "status", op: "not", value: "doing" }] }).groups;
  assert.deepEqual(
    g.map((x) => [x.key, x.label, ids(x.rows)]),
    [
      ["todo", "To do", ["ads copy", "recap", "plan"]],
      ["doing", "Doing", []],
      ["done", "Done", ["launch"]],
    ],
  );
});

test("people groups in the team's order with nobody last; multi puts a row in each", () => {
  const people = groupRows(ROWS, WHO);
  assert.deepEqual(
    people.map((x) => [x.key, ids(x.rows)]),
    [
      ["u1", ["brief", "plan"]],
      ["tia", ["ads copy"]],
      ["u2", ["launch"]],
      [null, ["recap"]],
    ],
  );
  assert.equal(people.at(-1)!.label, "No assignee");
  const labels = groupRows(ROWS, LABELS);
  assert.deepEqual(
    labels.map((x) => [x.key, ids(x.rows)]),
    [
      ["web", ["brief", "ads copy"]],
      ["ads", ["ads copy"]],
      [null, ["launch", "recap", "plan"]],
    ],
  );
});

test("dates group by the week a span starts, in order", () => {
  const g = groupRows(ROWS, DUE);
  assert.deepEqual(
    g.map((x) => [x.key, x.label, ids(x.rows)]),
    [
      ["2026-12-07", "Week of Dec 7", ["ads copy"]],
      ["2026-12-14", "Week of Dec 14", ["brief"]],
      ["2026-12-28", "Week of Dec 28", ["plan"]],
      ["2027-01-04", "Week of Jan 4", ["launch"]],
      [null, "No due", ["recap"]],
    ],
  );
});

test("checkbox groups and no group", () => {
  assert.deepEqual(
    groupRows(ROWS, DONE).map((x) => [x.key, x.label]),
    [
      ["false", "Not checked"],
      ["true", "Checked"],
    ],
  );
  assert.deepEqual(view({}).groups.map((x) => x.key), [null]);
});

test("week starts on Monday; spans and rules by kind", () => {
  assert.equal(weekOf(TODAY), MONDAY);
  assert.equal(weekOf(MONDAY), MONDAY);
  assert.equal(weekOf("2026-12-20"), MONDAY);
  assert.deepEqual(spanOf(DUE, BRIEF!), { start: "2026-12-16", end: "2026-12-16" });
  assert.deepEqual(spanOf(DUE, ADS!), { start: "2026-12-10", end: "2026-12-20" });
  assert.equal(spanOf(DUE, RECAP!), null);
  assert.deepEqual(opsFor("checkbox"), ["is"]);
  assert.ok(opsFor("dates").includes("within"));
});
