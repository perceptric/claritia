import { test } from "node:test";
import assert from "node:assert/strict";
import { clearReaderCookie, formKey, formKeyOk, makeJoined, newReaderToken, readerCookie, readerSession, readJoined, safeNext } from "../src/lib/newsletters/reader.ts";

// Readers on a newsletter's site (docs/newsletter-v3-plan.md): the session cookie stays on its newsletter's pages,
// forms need the session's own key, and sign-in never sends people to another site.

const SECRET = "x".repeat(40);
const req = (cookie: string) => new Request("https://app.example.com/n/field", { headers: { cookie } });

test("a session cookie is read back, anything else is ignored", () => {
  const t = newReaderToken();
  assert.equal(readerSession(req(`a=1; clr_reader=${t}; b=2`)), t);
  assert.equal(readerSession(req("clr_reader=short")), "");
  assert.equal(readerSession(req("")), "");
});

test("the cookie is scoped to one newsletter and works from the sandboxed pages", () => {
  const c = readerCookie("field", "tok");
  assert.match(c, /Path=\/n\/field;/);
  assert.match(c, /HttpOnly/);
  assert.match(c, /Secure/);
  assert.match(c, /SameSite=None/);
  assert.match(clearReaderCookie("field"), /Max-Age=0/);
});

test("a form key works only for its own session", () => {
  const a = newReaderToken();
  const b = newReaderToken();
  const key = formKey(a, SECRET);
  assert.equal(formKeyOk(a, key, SECRET), true);
  assert.equal(formKeyOk(b, key, SECRET), false);
  assert.equal(formKeyOk("", key, SECRET), false);
  assert.equal(formKeyOk(a, "", SECRET), false);
});

test("after sign-in: pages of this newsletter only", () => {
  assert.equal(safeNext("field", "/n/field/why-1a2b3c4d#comments"), "/n/field/why-1a2b3c4d#comments");
  assert.equal(safeNext("field", "/n/field"), "/n/field");
  assert.equal(safeNext("field", "/n/other/post-1a2b3c4d"), "/n/field");
  assert.equal(safeNext("field", "/n/fieldx/post"), "/n/field");
  assert.equal(safeNext("field", "https://evil.com"), "/n/field");
  assert.equal(safeNext("field", "//evil.com"), "/n/field");
  assert.equal(safeNext("field", null), "/n/field");
});

test("the after-signup token: signed, for an hour, for one person", () => {
  const j = { topic: "11111111-1111-4111-8111-111111111111", contact: "22222222-2222-4222-8222-222222222222", pending: true };
  const now = Date.parse("2026-12-13T12:00:00Z");
  const t = makeJoined(j, now, SECRET);
  assert.deepEqual(readJoined(t, now, SECRET), j);
  const LATER_MS = 61 * 60_000;
  assert.equal(readJoined(t, now + LATER_MS, SECRET), null);
  const forged = t.replace("22222222", "33333333");
  assert.equal(readJoined(forged, now, SECRET), null);
  assert.equal(readJoined("nope", now, SECRET), null);
});
