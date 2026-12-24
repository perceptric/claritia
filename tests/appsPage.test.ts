// The Apps page's shelves, lines and search (src/lib/sources/shelves.ts, docs/apps-page.md).
import assert from "node:assert/strict";
import { test } from "node:test";
import { AUTOMATION_APPS } from "../src/lib/oauth/apps.ts";
import { catOf } from "../src/lib/sources/appGroups.ts";
import { PAGE_TOOLS } from "../src/lib/sources/details.ts";
import { APP_LINES, appsPick, findApps, RECOMMENDED, shelfOf, shelfOrder, SHELVES, type Findable } from "../src/lib/sources/shelves.ts";

const APPS: Findable[] = [
  ...PAGE_TOOLS.map((e) => ({ key: e.kind, name: e.label, shelf: shelfOf(catOf(e)) })),
  { key: "stripe_pay", name: "Stripe", shelf: "commerce" },
  ...AUTOMATION_APPS.map((a) => ({ key: a.id, name: a.name, shelf: "ai" as const })),
];
/** A card's few words fit one or two lines at its narrowest. */
const LINE_MAX = 34;
const keys = (q: string) => findApps(APPS, q).map((a) => a.key);

test("every app has a few words of its own that don't repeat its name", () => {
  for (const a of APPS) {
    const line = APP_LINES[a.key];
    assert.ok(line, `${a.key} has no line`);
    assert.ok(line.length <= LINE_MAX, `${a.key}: "${line}" is ${line.length} long`);
    assert.ok(!line.startsWith(a.name), `${a.key}: "${line}" repeats the name`);
    assert.ok(!/[.?]$/.test(line), `${a.key}: "${line}" is a few words, not a sentence`);
  }
});

test("each shelf is worth opening, and holds a recommended app's key only if the app is real", () => {
  for (const s of SHELVES.filter((x) => x.id !== "ai")) assert.ok(APPS.filter((a) => a.shelf === s.id).length >= 5, s.label);
  for (const k of RECOMMENDED) assert.ok(APPS.some((a) => a.key === k), k);
});

test("search finds a name first, then a kind of app, and nothing for nonsense", () => {
  assert.deepEqual(keys("  HUBS "), ["hubspot"]);
  assert.equal(keys("s")[0], APPS.find((a) => a.name.toLowerCase().startsWith("s"))!.key);
  assert.ok(keys("crm").includes("pipedrive"), "a CRM without CRM in its name");
  assert.ok(keys("crm").indexOf("zoho") < keys("crm").indexOf("pipedrive"), "names come before kinds");
  assert.ok(keys("analytics").includes("posthog"));
  assert.deepEqual(keys("zzzz"), []);
  assert.equal(findApps(APPS, "  ").length, APPS.length);
});

test("recommended apps lead their shelf and nothing is lost", () => {
  const crm = shelfOrder(APPS).filter((a) => a.shelf === "crm");
  assert.deepEqual(crm.slice(0, 2).map((a) => a.key), ["hubspot", "attio"]);
  assert.equal(shelfOrder(APPS).length, APPS.length);
});

test("an address opens its part, and an old or odd one still opens the page", () => {
  assert.equal(appsPick("crm"), "crm");
  assert.equal(appsPick("move"), "migrate");
  assert.equal(appsPick(""), "all");
  assert.equal(appsPick("warehouse"), "all");
  assert.equal(appsPick(undefined), "all");
});
