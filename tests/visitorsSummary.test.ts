// The pictures over the visits table (src/lib/visitors/summary.ts) and the flags they use.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { COUNTRY_CODES } from "../src/lib/forms/countries.ts";
import type { Visit } from "../src/lib/visitors/feed.ts";
import { foldPages, inShow, sourceKey, sum, talliesFrom, tallyOf, topCounts, upTo, visitsByDay } from "../src/lib/visitors/summary.ts";

const visit = (o: Partial<Visit>): Visit => ({ id: "v", at: 0, last: 0, site: "acme.com", company: null, country: "", city: "", source: "Direct", referrer: "", pages: [], active: 0, contact: null, ...o });
const time = (day: number, hour = 9) => new Date(2026, 11, day, hour).getTime();
const at = (day: number, hour = 9) => tallyOf(visit({ at: time(day, hour) }));
const buying = (p: string) => p === "/pricing";

test("visits are counted by day, today last, with quiet days at 0 and older ones left out", () => {
  const days = visitsByDay([at(23, 0), at(23, 23), at(21), at(1)], time(23, 11), 4);
  assert.deepEqual(days.map((d) => [d.key, d.n]), [["2026-12-20", 0], ["2026-12-21", 1], ["2026-12-22", 0], ["2026-12-23", 2]]);
});

test("the top values come biggest first, blanks are left out, and the selected one always stays", () => {
  const v = ["US", "US", "VN", "", "EG", "FR", "FR", "FR"].map((key) => ({ key, n: 1 }));
  assert.deepEqual(topCounts(v, "", 2), [{ key: "FR", n: 3 }, { key: "US", n: 2 }]);
  assert.deepEqual(topCounts(v, "VN", 2), [{ key: "FR", n: 3 }, { key: "VN", n: 1 }]);
  assert.deepEqual(topCounts([], "VN"), [{ key: "VN", n: 0 }]);
});

test("counts from the server add up the way loaded visits do, and junk is left out", () => {
  const day = "2026-12-23";
  const rows = talliesFrom([{ day, country: "US", source: "google.com", named: false, company: true, ai: false, n: 2400 }, { day: "", country: "DE", source: "AI", named: true, company: false, ai: true, n: 3 }, null, { n: "x" }]);
  assert.equal(sum(rows), 2403);
  assert.deepEqual((["all", "forms", "companies", "ai", "unknown"] as const).map((s) => sum(rows.filter((t) => inShow(s, t)))), [2403, 3, 2400, 3, 3]);
  assert.equal(visitsByDay(rows, time(23), 1)[0]!.n, 2400);
  assert.deepEqual(tallyOf(visit({ at: time(23), country: "US", source: "Search", referrer: "www.google.com", company: { name: "A", domain: "a.io" } })), { ...rows[0], n: 1 });
  assert.deepEqual(talliesFrom("junk"), []);
});

test("while older visits are missing the list stops where they start, and never skips one", () => {
  const visits = [90, 80, 20].map((last) => visit({ id: String(last), last }));
  assert.deepEqual(upTo(visits, 9, 80).rows.map((v) => v.last), [90, 80], "the older named one waits");
  assert.equal(upTo(visits, 9, 80).older, true);
  assert.deepEqual(upTo(visits, 3, 80), { rows: visits, older: false }, "every one is loaded");
  assert.deepEqual(upTo(visits, 9, 0), { rows: visits, older: false }, "the server has no more");
});

test("a source is the site that sent the visit, else its kind", () => {
  assert.equal(sourceKey({ source: "Search", referrer: "www.google.com" }), "google.com");
  assert.equal(sourceKey({ source: "Direct", referrer: "" }), "Direct");
});

test("repeated pages fold into one, long visits end in a number, and a buying page is never the one hidden", () => {
  assert.deepEqual(foldPages(["/", "/", "/blog", "/"], buying), { shown: [{ path: "/", times: 2 }, { path: "/blog", times: 1 }, { path: "/", times: 1 }], more: 0 });
  const long = foldPages(["/a", "/b", "/c", "/d", "/e", "/pricing"], buying, 3);
  assert.deepEqual(long.shown.map((p) => p.path), ["/a", "/b", "/pricing"]);
  assert.equal(long.more, 3);
});

test("every country has its flag", () => {
  const missing = COUNTRY_CODES.filter((c) => !existsSync(new URL(`../public/flags/${c.toLowerCase()}.svg`, import.meta.url)));
  assert.deepEqual(missing, []);
});
