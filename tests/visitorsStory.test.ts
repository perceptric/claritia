// The visit panel's pages in sittings, where a visit came from, its other visits (src/lib/visitors/story.ts), and the
// funny names of visitors nobody knows yet (src/lib/visitors/names.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Visit } from "../src/lib/visitors/feed.ts";
import { NAME_COUNT, funnyFace, funnyName } from "../src/lib/visitors/names.ts";
import {
  cameFrom,
  countryName,
  duration,
  gap,
  relatedVisits,
  sittingsOf,
} from "../src/lib/visitors/story.ts";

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
  pages: [
    { path: "/", at: AT },
    { path: "/pricing", at: AT + 40_000 },
    { path: "/demo", at: AT + 80_000 },
  ],
  active: 123,
  contact: null,
  ...o,
});

test("where a visit came from, as words", () => {
  assert.equal(
    cameFrom({ source: "Search", referrer: "google.com" }),
    "a Google search",
  );
  assert.equal(cameFrom({ source: "AI", referrer: "chatgpt.com" }), "ChatGPT");
  assert.equal(
    cameFrom({ source: "Referral", referrer: "www.partner.io" }),
    "partner.io",
  );
  assert.equal(duration(60), "1m");
  assert.equal(duration(123), "2m 03s");
  assert.equal(countryName("US"), "United States");
  assert.equal(countryName(""), "");
});

test("pages fall into sittings: a gap over 30 minutes is a new one, and never reads as time on a page", () => {
  const m = 60_000;
  const s = sittingsOf([
    { path: "/pricing", at: AT + 2 * m },
    { path: "/", at: AT },
    { path: "/", at: AT + 103 * m },
    { path: "/", at: AT + 125 * m },
  ]);
  assert.equal(s.length, 2);
  assert.equal(s[0]!.after, null);
  assert.deepEqual(
    s[0]!.pages.map((p) => [p.path, p.stay]),
    [
      ["/", 120],
      ["/pricing", null],
    ],
  );
  assert.equal(s[1]!.after, 101 * 60);
  assert.deepEqual(
    s[1]!.pages.map((p) => p.stay),
    [22 * 60, null],
  );
  assert.equal(gap(101 * 60), "1h 41m");
  assert.equal(gap(35 * 60), "35m");
  assert.equal(gap(120 * 60), "2h");
  assert.deepEqual(sittingsOf([]), []);
});

test("a visitor nobody knows gets two silly words, the same ones every time", () => {
  assert.equal(funnyName("v1"), funnyName("v1"));
  assert.match(funnyName("v1"), /^[A-Z][a-z]+ [A-Z][a-z]+$/);
  const names = new Set(
    Array.from({ length: 500 }, (_, i) => funnyName(`visit-${i}`)),
  );
  assert.ok(names.size > 440, `${names.size} different names in 500`);
  assert.equal(NAME_COUNT, 64 * 64);
  // The face is the thing the name names, and it's the same every time too.
  assert.equal(funnyFace("v1"), funnyFace("v1"));
  assert.ok(/\p{Extended_Pictographic}/u.test(funnyFace("v1")));
  const faces = new Set(
    Array.from({ length: 500 }, (_, i) => funnyFace(`visit-${i}`)),
  );
  assert.ok(faces.size > 50, `${faces.size} faces`);
});

test("other visits are the same company or the same person, newest first, never itself", () => {
  const me = visit({
    contact: {
      name: "Jane",
      title: "",
      email: "jane@gmail.com",
      form: "Newsletter",
      at: AT,
    },
    company: null,
  });
  const all = [
    me,
    visit({
      id: "a",
      at: AT - 3,
      company: null,
      contact: {
        name: "Jane",
        title: "",
        email: "jane@gmail.com",
        form: "x",
        at: AT - 3,
      },
    }),
    visit({ id: "b", at: AT - 1 }),
    visit({ id: "c", at: AT - 2, company: null }),
  ];
  assert.deepEqual(
    relatedVisits(me, all).map((x) => x.id),
    ["a"],
  );
  const co = visit({ id: "z" });
  assert.deepEqual(
    relatedVisits(co, [...all, co]).map((x) => x.id),
    ["b"],
  );
});
