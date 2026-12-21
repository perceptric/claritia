// The visit panel's one-line story and signals (src/lib/visitors/story.ts). A signal that isn't true costs more than
// none, so each one is checked against the visit's own rows.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Visit } from "../src/lib/visitors/feed.ts";
import { cameFrom, duration, relatedVisits, signalsOf, storyOf } from "../src/lib/visitors/story.ts";

const AT = Date.parse("2026-12-20T12:00:00Z");
const visit = (o: Partial<Visit> = {}): Visit => ({
  id: "v1",
  at: AT,
  last: AT + 120_000,
  site: "acme.com",
  company: { name: "Northwind", domain: "northwind.io" },
  country: "US",
  city: "",
  source: "Search",
  referrer: "google.com",
  pages: [{ path: "/", at: AT }, { path: "/pricing", at: AT + 40_000 }, { path: "/demo", at: AT + 80_000 }],
  active: 123,
  contact: null,
  ...o,
});

test("the story says where they came from, what they read and what they filled", () => {
  assert.equal(storyOf(visit()), "Came from a Google search, read 3 pages over 2m 03s.");
  assert.equal(
    storyOf(visit({ contact: { name: "Jane", title: "", email: "jane@northwind.io", form: "Book a demo", at: AT } })),
    "Came from a Google search, read 3 pages over 2m 03s, then filled Book a demo.",
  );
  assert.equal(storyOf(visit({ source: "Direct", referrer: "", pages: [{ path: "/", at: AT }], active: 0 })), "Came straight to the site, read 1 page.");
  assert.equal(cameFrom({ source: "AI", referrer: "chatgpt.com" }), "ChatGPT");
  assert.equal(cameFrom({ source: "Referral", referrer: "www.partner.io" }), "partner.io");
  assert.equal(duration(60), "1m");
});

test("signals come only from what the visit did", () => {
  const plain = signalsOf(visit({ pages: [{ path: "/blog/a", at: AT }], active: 30 }), []);
  assert.deepEqual(plain, []);
  const labels = signalsOf(
    visit({ source: "AI", referrer: "perplexity.ai", contact: { name: "Jane", title: "", email: "j@n.io", form: "Book a demo", at: AT } }),
    [visit({ id: "old", at: AT - 86_400_000 })],
  ).map((s) => s.label);
  assert.deepEqual(labels, ["Filled Book a demo", "Saw pricing", "Saw the demo page", "Came back", "Found you on Perplexity", "Read for 2m 03s"]);
});

test("a third visit says so", () => {
  const older = [visit({ id: "a", at: AT - 2 }), visit({ id: "b", at: AT - 1 })];
  assert.ok(signalsOf(visit(), older).some((x) => x.label === "3rd visit"));
});

test("other visits are the same company or the same person, newest first, never itself", () => {
  const me = visit({ contact: { name: "Jane", title: "", email: "jane@gmail.com", form: "Newsletter", at: AT }, company: null });
  const all = [
    me,
    visit({ id: "a", at: AT - 3, company: null, contact: { name: "Jane", title: "", email: "jane@gmail.com", form: "x", at: AT - 3 } }),
    visit({ id: "b", at: AT - 1 }),
    visit({ id: "c", at: AT - 2, company: null }),
  ];
  assert.deepEqual(relatedVisits(me, all).map((x) => x.id), ["a"]);
  const co = visit({ id: "z" });
  assert.deepEqual(relatedVisits(co, [...all, co]).map((x) => x.id), ["b"]);
});
