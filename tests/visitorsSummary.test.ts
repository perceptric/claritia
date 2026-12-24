// The pictures over the visits table (src/lib/visitors/summary.ts) and the flags they use.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { COUNTRY_CODES } from "../src/lib/forms/countries.ts";
import { foldPages, sourceKey, topCounts, visitsByDay } from "../src/lib/visitors/summary.ts";

const at = (day: number, hour = 9) => ({ at: new Date(2026, 11, day, hour).getTime() });
const buying = (p: string) => p === "/pricing";

test("visits are counted by day, today last, with quiet days at 0 and older ones left out", () => {
  const days = visitsByDay([at(23, 0), at(23, 23), at(21), at(1)], at(23, 11).at, 4);
  assert.deepEqual(days.map((d) => [d.key, d.n]), [["2026-12-20", 0], ["2026-12-21", 1], ["2026-12-22", 0], ["2026-12-23", 2]]);
});

test("the top values come biggest first, blanks are left out, and the selected one always stays", () => {
  const v = ["US", "US", "VN", "", "EG", "FR", "FR", "FR"];
  assert.deepEqual(topCounts(v, "", 2), [{ key: "FR", n: 3 }, { key: "US", n: 2 }]);
  assert.deepEqual(topCounts(v, "VN", 2), [{ key: "FR", n: 3 }, { key: "VN", n: 1 }]);
  assert.deepEqual(topCounts([], "VN"), [{ key: "VN", n: 0 }]);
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
