// Accounts, journeys and scores on the Visitors page (src/lib/visitors/accounts.ts). A wrong score or a made-up name
// costs more than none, so these check that the score always explains itself and that names only come from forms.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildAccounts,
  criteriaOf,
  milestonesOf,
  POINTS,
  READY,
  scoreOf,
  stageOf,
  type Touch,
} from "../src/lib/visitors/accounts.ts";
import type { Visit } from "../src/lib/visitors/feed.ts";

const NOW = Date.parse("2026-12-20T12:00:00Z");
const DAY = 86_400_000;

const COMPANIES = [
  { domain: "northwind.io", name: "Northwind" },
  { domain: "brightline.co", name: "Brightline" },
  { domain: "halcyonlabs.com", name: "Halcyon Labs" },
];
const PATHS = [["/"], ["/pricing"], ["/blog/a", "/docs"], ["/compare/hubspot", "/demo"], ["/customers", "/pricing"]];
/** A day of visits: some named by a form, some with no company. Seeded by n, so it's the same every run. */
function visitsFor(n: number): Visit[] {
  return Array.from({ length: n }, (_, i) => {
    const c = i % 4 === 3 ? null : COMPANIES[i % COMPANIES.length]!;
    const at = NOW - (n - i) * 3_600_000;
    const named = c && i % 5 === 2;
    return {
      id: `v${i}`,
      at,
      last: at + 60_000,
      site: "acme.com",
      company: c,
      country: "US",
      city: "",
      source: "Search",
      referrer: "google.com",
      pages: PATHS[i % PATHS.length]!.map((path, j) => ({ path, at: at + j * 10_000 })),
      active: 40,
      contact: named
        ? { name: `Person ${i}`, title: "", email: `p${i}@${c.domain}`, form: i % 2 ? "Book a demo" : "Newsletter", at: at + 30_000 }
        : null,
    };
  });
}
const visit = (
  at: number,
  pages: string[],
  extra: Partial<Touch> = {},
): Touch => ({
  id: `v${at}`,
  at,
  kind: "visit",
  who: null,
  source: "Search",
  referrer: "google.com",
  pages,
  ...extra,
});

test("the reasons add up to the score, for every account at every size", () => {
  for (let n = 1; n < 40; n++) {
    for (const a of buildAccounts(visitsFor(n), NOW)) {
      const sum = a.reasons.reduce((s, r) => s + r.points, 0);
      if (a.capped) assert.equal(a.score, 100);
      else assert.equal(a.score, sum, `${a.name}: ${a.score} vs ${sum}`);
      assert.ok(a.score >= 0 && a.score <= 100);
      assert.equal(a.stage, stageOf(a.score));
    }
  }
});

test("a touch counts in full today and half as much two weeks later", () => {
  const today = scoreOf([visit(NOW, ["/pricing"])], NOW);
  const old = scoreOf([visit(NOW - 14 * DAY, ["/pricing"])], NOW);
  assert.equal(today.score, POINTS.pricing.points);
  assert.equal(old.score, Math.round(POINTS.pricing.points / 2));
});

test("touches after the moment don't count, so last week's score is honest", () => {
  const touches = [
    visit(NOW - 10 * DAY, ["/"]),
    visit(NOW, ["/pricing", "/demo"]),
  ];
  assert.ok(
    scoreOf(touches, NOW - 7 * DAY).score < scoreOf(touches, NOW).score,
  );
});

test("reading lots of pages alone never looks like buying", () => {
  const many = Array.from({ length: 30 }, (_, i) =>
    visit(NOW - i * 60_000, ["/blog/a", "/blog/b", "/docs"]),
  );
  // Thirty visits on one day: only the page reading counts, and it stops at its cap.
  assert.ok(scoreOf(many, NOW).score <= 10);
  assert.notEqual(stageOf(scoreOf(many, NOW).score), "High intent");
});

test("asking for a demo after pricing and a return visit is ready to buy", () => {
  const touches: Touch[] = [
    visit(NOW - 2 * DAY, ["/pricing"]),
    visit(NOW - 60_000, ["/compare/hubspot", "/demo"]),
    {
      id: "f",
      at: NOW,
      kind: "form",
      who: "Jane Cooper",
      title: "Demo request",
    },
  ];
  const s = scoreOf(touches, NOW);
  assert.ok(s.score >= READY, `got ${s.score}`);
  assert.equal(s.reasons[0]!.label, "Requested a demo");
  const ms = milestonesOf(touches).map((m) => m.label);
  assert.deepEqual(
    ms,
    ["First visit", "Engaged", "Identified", "High intent"].filter((l) =>
      ms.includes(l),
    ),
  );
  assert.ok(ms.includes("High intent") && ms.includes("Identified"));
});

test("people come only from their own form submissions, never from a visit alone", () => {
  for (const a of buildAccounts(visitsFor(30), NOW)) {
    const named = new Set(
      a.touches.filter((t) => t.kind === "form").map((t) => t.who),
    );
    assert.ok(a.people.length > 0 || named.size === 0);
    for (const p of a.people)
      assert.ok(named.has(p.name), `${p.name} at ${a.name} never submitted a form`);
  }
});

test("a visit with no company is never an account", () => {
  const accounts = buildAccounts(visitsFor(12), NOW);
  assert.deepEqual(
    accounts.map((a) => a.domain).sort(),
    COMPANIES.map((c) => c.domain).sort(),
  );
  assert.equal(accounts.find((a) => a.domain === "northwind.io")?.name, "Northwind");
});

test("accounts are sorted by score, and the lead came from a visit before the first form", () => {
  const accounts = buildAccounts(visitsFor(20), NOW);
  assert.equal(accounts.length, COMPANIES.length);
  for (let i = 1; i < accounts.length; i++)
    assert.ok(accounts[i - 1]!.score >= accounts[i]!.score);
  for (const a of accounts) {
    const form = a.touches.find((t) => t.kind === "form");
    if (!form) assert.equal(a.leadFrom, null);
    else
      assert.ok(
        a.leadFrom && a.leadFrom.kind === "visit" && a.leadFrom.at <= form.at,
      );
    assert.equal(a.firstTouch?.kind, "visit");
  }
});

test("every rule shows once, the scored ones first", () => {
  const rows = criteriaOf([
    { rule: "ai", label: POINTS.ai.label, count: 1, points: 3 },
    { rule: "pricing", label: POINTS.pricing.label, count: 2, points: 23 },
  ]);
  assert.equal(rows.length, Object.keys(POINTS).length);
  assert.equal(new Set(rows.map((r) => r.rule)).size, rows.length);
  assert.deepEqual(
    rows.slice(0, 3).map((r) => [r.rule, r.points]),
    [["pricing", 23], ["ai", 3], ["demoForm", 0]],
  );
  assert.ok(rows.slice(2).every((r) => r.points === 0 && r.count === 0));
  assert.equal(rows.find((r) => r.rule === "pricing")?.worth, 12);
});
