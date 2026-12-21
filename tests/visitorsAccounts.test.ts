// Accounts, journeys and scores in the Visitors demo (src/lib/visitors/accounts.ts). A wrong score or a made-up name
// costs more than none, so these check that the score always explains itself and that names only come from forms.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildAccounts,
  demoHistory,
  milestonesOf,
  POINTS,
  READY,
  scoreOf,
  stageOf,
  type Touch,
} from "../src/lib/visitors/accounts.ts";
import {
  DEMO_COMPANIES,
  demoStart,
  demoTick,
} from "../src/lib/visitors/demo.ts";

const NOW = Date.parse("2026-12-20T12:00:00Z");
const DAY = 86_400_000;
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

test("the reasons add up to the score, for every account on every tick", () => {
  let visits = demoStart(NOW);
  for (let tick = 1; tick < 40; tick++) {
    visits = demoTick(visits, tick, NOW + tick * 3500);
    for (const a of buildAccounts(visits, NOW + tick * 3500)) {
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
  assert.notEqual(stageOf(scoreOf(many, NOW).score), "Ready to buy");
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
  assert.equal(s.reasons[0]!.label, "Asked for a demo");
  const ms = milestonesOf(touches).map((m) => m.label);
  assert.deepEqual(
    ms,
    ["First visit", "Engaged", "Became known", "Ready to buy"].filter((l) =>
      ms.includes(l),
    ),
  );
  assert.ok(ms.includes("Ready to buy") && ms.includes("Became known"));
});

test("people come only from their own form fills, never from a visit alone", () => {
  const visits = demoStart(NOW, 30);
  for (const a of buildAccounts(visits, NOW)) {
    const named = new Set(
      a.touches.filter((t) => t.kind === "form").map((t) => t.who),
    );
    for (const p of a.people)
      assert.ok(
        named.has(p.name),
        `${p.name} at ${a.name} never filled a form`,
      );
    for (const t of a.touches)
      if (t.kind === "email")
        assert.ok(
          named.has(t.who),
          "emails only go to someone who gave their address",
        );
  }
});

test("history is seeded, in the past, and in order", () => {
  for (const c of DEMO_COMPANIES) {
    const h = demoHistory(c.domain, NOW);
    assert.deepEqual(h, demoHistory(c.domain, NOW));
    for (let i = 1; i < h.length; i++) assert.ok(h[i]!.at >= h[i - 1]!.at);
    assert.ok(h.every((t) => t.at < NOW && t.at > NOW - 31 * DAY));
  }
});

test("accounts are sorted by score, and the lead came from a visit before the first form", () => {
  const accounts = buildAccounts(demoStart(NOW, 20), NOW);
  assert.equal(accounts.length, DEMO_COMPANIES.length);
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
