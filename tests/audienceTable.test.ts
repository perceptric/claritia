// Audiences as one table (215, docs/audiences-table-plan.md): rows from audiences_overview, the tabs, search and sort,
// and where each row sits.
import assert from "node:assert/strict";
import { test } from "node:test";
import { audienceItems, groupItems, shownItems, tabCounts, type Overview } from "../src/lib/emails/audienceTable.ts";

const F1 = "11111111-1111-4111-8111-111111111111";
const F2 = "22222222-2222-4222-8222-222222222222";
const GONE = "33333333-3333-4333-8333-333333333333";
const READY_VIEWS = 5;
const PAYING = 412;
const NEWSLETTER = 1920;
const EVERYONE = 2481;
const OLD = 3;
const BOOKED = 96;
const [OPENED_30, NEVER_OPENED, FILLED] = [1104, 380, 214];
/** Customers holds a list and a segment. */
const IN_CUSTOMERS = 2;

const OVERVIEW: Overview = {
  everyone: EVERYONE,
  folders: [
    { id: F1, name: "Customers" },
    { id: F2, name: "Events" },
  ],
  lists: [
    { id: "l1", name: "Paying customers", folder_id: F1, people: PAYING, ads: ["google_ads", "meta_ads"], updated_at: "2026-12-15T10:00:00Z" },
    { id: "l2", name: "Newsletter", folder_id: null, people: NEWSLETTER, ads: [], updated_at: "2026-12-16T10:00:00Z" },
    { id: "l3", name: "Old list", folder_id: GONE, people: OLD, ads: [], updated_at: "2026-01-02T10:00:00Z" },
  ],
  segments: [{ id: "s1", name: "Customers who booked", folder_id: F1, people: BOOKED, updated_at: "2026-12-14T10:00:00Z" }],
};
const READY = { opened_30: OPENED_30, never_opened: NEVER_OPENED, booked: BOOKED, filled: FILLED, duplicates: 0, stale: 0 };

test("every list, segment and ready-made view is a row; lists are the only Static ones", () => {
  const items = audienceItems(OVERVIEW, READY);
  assert.equal(items.length, OVERVIEW.lists.length + OVERVIEW.segments.length + READY_VIEWS);
  assert.deepEqual(tabCounts(items), { all: items.length, lists: OVERVIEW.lists.length, segments: 1 + READY_VIEWS });
  assert.deepEqual(items.find((i) => i.id === "l1")?.ads, ["google_ads", "meta_ads"]);
  assert.equal(items.find((i) => i.id === "filled")?.people, READY.filled);
  assert.equal(audienceItems(OVERVIEW, null).find((i) => i.id === "filled")?.people, null, "a count still loading shows nothing yet");
});

test("tabs, search and sort", () => {
  const items = audienceItems(OVERVIEW, READY);
  const names = (tab: "all" | "lists" | "segments", q: string, sort: "updated" | "name" | "people") => shownItems(items, tab, q, sort).map((i) => i.name);
  assert.deepEqual(names("lists", "", "updated"), ["Newsletter", "Paying customers", "Old list"], "newest change first");
  assert.deepEqual(names("lists", "", "people"), ["Newsletter", "Paying customers", "Old list"]);
  assert.deepEqual(names("lists", "", "name"), ["Newsletter", "Old list", "Paying customers"]);
  assert.deepEqual(shownItems(items, "lists", "", "name", true).map((i) => i.name), ["Paying customers", "Old list", "Newsletter"], "a second click on a header turns the order around");
  assert.deepEqual(names("all", "CUSTOM", "name"), ["Customers who booked", "Paying customers"], "search ignores case");
  const made = new Set(items.filter((i) => i.kind === "ready").map((i) => i.name));
  assert.ok(made.has(names("segments", "", "updated").at(-1) ?? ""), "the ready-made views come last when they never change");
});

test("rows sit at the top, under their folder, or under Ready-made; a folder that's gone puts its rows at the top", () => {
  const items = audienceItems(OVERVIEW, READY);
  const g = groupItems(shownItems(items, "all", "", "name"), items, OVERVIEW.folders, false);
  assert.deepEqual(g.loose.map((i) => i.name), ["Newsletter", "Old list"]);
  assert.deepEqual(
    g.folders.map((f) => [f.folder.name, f.items.map((i) => i.name), f.total]),
    [
      ["Customers", ["Customers who booked", "Paying customers"], IN_CUSTOMERS],
      ["Events", [], 0],
    ],
    "an empty folder still shows",
  );
  assert.equal(g.ready.length, READY_VIEWS);
  const narrowed = groupItems(shownItems(items, "lists", "", "name"), items, OVERVIEW.folders, true);
  assert.deepEqual(narrowed.folders.map((f) => f.folder.name), ["Customers"], "on a tab, folders with nothing shown go");
  assert.deepEqual(narrowed.folders[0]!.items.map((i) => i.name), ["Paying customers"]);
  assert.equal(narrowed.folders[0]!.total, IN_CUSTOMERS, "the folder's count is everything in it");
  assert.deepEqual(narrowed.ready, []);
});
