// The Visitors demo (src/lib/visitors/demo.ts) and its address (/visitors, hidden from the sidebar like Ads).
import assert from "node:assert/strict";
import { test } from "node:test";
import { NAV, resolveRoute } from "../src/lib/nav.ts";
import { DEMO_COMPANIES, demoStart, demoTick, demoVisit, withForm } from "../src/lib/visitors/demo.ts";

const NOW = Date.parse("2026-12-20T12:00:00Z");

test("a demo run is the same every time", () => {
  assert.deepEqual(demoStart(NOW), demoStart(NOW));
  assert.deepEqual(demoVisit(7, NOW), demoVisit(7, NOW));
});

test("every visit reads at least one page, in order, and has a real place", () => {
  for (let n = 1; n < 300; n++) {
    const v = demoVisit(n, NOW);
    assert.ok(v.pages.length >= 1);
    for (let i = 1; i < v.pages.length; i++) assert.ok(v.pages[i]!.at > v.pages[i - 1]!.at);
    assert.ok(v.pages.every((p) => p.path.startsWith("/") && !/[?#]/.test(p.path)), "no query string or hash");
    assert.match(v.country, /^[A-Z]{2}$/);
  }
});

test("a name only ever comes from a form, at the visitor's own company", () => {
  for (let n = 1; n < 300; n++) {
    const v = withForm(demoVisit(n, NOW), n);
    if (!v.company) {
      assert.equal(v.contact, null, "no company, no guessed name");
      continue;
    }
    assert.ok(v.contact);
    assert.ok(v.contact.email.endsWith(`@${v.company.domain}`));
    const people = DEMO_COMPANIES.find((c) => c.domain === v.company!.domain)!.people.map((p) => p.name);
    assert.ok(people.includes(v.contact.name));
    assert.ok(v.contact.form);
  }
});

test("the stream adds a visit on top, and every fourth tick names a visitor instead", () => {
  let visits = demoStart(NOW);
  const ids = new Set(visits.map((v) => v.id));
  for (let tick = 1; tick <= 40; tick++) {
    const named = visits.filter((v) => v.contact).length;
    const next = demoTick(visits, tick, NOW + tick * 1000);
    if (tick % 4 === 3 && visits.some((v) => v.company && !v.contact)) {
      assert.equal(next.length, visits.length, "naming adds no row");
      assert.equal(next.filter((v) => v.contact).length, named + 1);
    } else {
      assert.ok(!ids.has(next[0]!.id), "a new visit, with a new id");
      ids.add(next[0]!.id);
    }
    assert.ok(next.length <= 60);
    assert.equal(new Set(next.map((v) => v.id)).size, next.length, "ids stay unique");
    visits = next;
  }
});

test("/visitors opens the demo, from its one sidebar item", () => {
  assert.deepEqual(resolveRoute("visitors", ""), { route: "visitors", id: "" });
  assert.equal(NAV.filter((n) => n.route === "visitors").length, 1);
});
