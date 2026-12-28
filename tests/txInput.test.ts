// A transactional send's body, checked (src/lib/emails/txInput.ts, docs/transactional-newsletter-v4-plan.md T1, T13):
// Audienceful's names are read too, every bad field is named at once, and the limits hold.
import assert from "node:assert/strict";
import { test } from "node:test";
import { base64Bytes, LIMITS, parseSend } from "../src/lib/emails/txInput.ts";

const NOW = Date.parse("2026-12-15T12:00:00Z");
const ok = (b: object) => {
  const r = parseSend(b, { now: NOW });
  assert.ok("input" in r, JSON.stringify(r));
  return r.input;
};
const fields = (b: unknown) => {
  const r = parseSend(b, { now: NOW });
  assert.ok("errors" in r, "expected errors");
  return r.errors.map((e) => e.field);
};

test("draft and event_properties are read as email and data; the header key is used when the body has none", () => {
  const i = ok({ draft: "receipt", to: " Ana@Example.com ", event_properties: { order: 1042 } });
  assert.deepEqual([i.email, i.to, i.data, i.key], ["receipt", "ana@example.com", { order: "1042" }, null]);
  const fromHeader = parseSend({ email: "r", to: "a@b.co" }, { headerKey: "k-1" });
  assert.ok("input" in fromHeader);
  assert.equal(fromHeader.input.key, "k-1");
  assert.equal(ok({ email: "r", to: "a@b.co", idempotency_key: "body" }).key, "body");
});

test("a finished email: html with its subject, its own text or none, a sender's name, and no data", () => {
  const i = ok({ email: "app", to: "a@b.co", subject: "Hi", html: "<p>{{x}}</p>", from_name: "  Bright Search ", tags: [{ name: "ref", value: "1" }] });
  assert.deepEqual([i.html, i.text, i.fromName], ["<p>{{x}}</p>", undefined, "Bright Search"]);
  assert.equal(ok({ email: "app", to: "a@b.co", from_name: "Björk & Co" }).fromName, "Björk & Co");
  assert.deepEqual(fields({ email: "app", to: "a@b.co", html: "<p>x</p>" }), ["subject"]);
  assert.deepEqual(fields({ email: "app", to: "a@b.co", text: "x" }), ["html"]);
  assert.deepEqual(fields({ email: "app", to: "a@b.co", subject: "Hi", html: "<p>x</p>", data: { a: "1" } }), ["data"]);
  assert.deepEqual(fields({ email: "app", to: "a@b.co", subject: "Hi", html: "x".repeat(LIMITS.body + 1) }), ["html"]);
  assert.deepEqual(fields({ email: "app", to: "a@b.co", from_name: "A\r\nBcc: x@y.co" }), ["from_name"]);
  assert.deepEqual(fields({ email: "app", to: "a@b.co", from_name: "x".repeat(LIMITS.fromName + 1) }), ["from_name"]);
});

test("every bad field is named at once", () => {
  assert.deepEqual(fields({ to: "nope", data: [] }), ["email", "to", "data"]);
  assert.deepEqual(fields(null), ["body"]);
  assert.deepEqual(fields({ email: "r", to: "a@b.co", subject: "x".repeat(LIMITS.subject + 1), add_contact: "yes", fields: [1] }), ["subject", "fields", "add_contact"]);
});

test("cc and bcc: up to 5 checked addresses, duplicates dropped", () => {
  const i = ok({ email: "r", to: "a@b.co", cc: ["x@y.co", "X@Y.co"], bcc: "z@y.co" });
  assert.deepEqual(i.cc, ["x@y.co"]);
  assert.deepEqual(i.bcc, ["z@y.co"]);
  assert.deepEqual(fields({ email: "r", to: "a@b.co", cc: ["bad"] }), ["cc[0]"]);
  assert.deepEqual(fields({ email: "r", to: "a@b.co", bcc: Array.from({ length: 6 }, (_, k) => `p${k}@y.co`) }), ["bcc"]);
});

test("the standard headers an app needs: one of each, an unsubscribe link in brackets, and one-click only with https", () => {
  const url = "<https://acme.com/u/1>";
  const post = "List-Unsubscribe=One-Click";
  const h = (headers: object) => ({ email: "r", to: "a@b.co", headers });
  assert.deepEqual(ok(h({ "list-unsubscribe": `${url}, <mailto:u@acme.com>`, "List-Unsubscribe-Post": post, References: "<1@acme.com>" })).headers, { "List-Unsubscribe": `${url}, <mailto:u@acme.com>`, "List-Unsubscribe-Post": post, References: "<1@acme.com>" });
  for (const bad of ["https://acme.com/u/1", "<http://acme.com/u>", "<javascript:x>", `${url}\r\nBcc: x@y.co`]) assert.deepEqual(fields(h({ "List-Unsubscribe": bad })), ["headers.List-Unsubscribe"], bad);
  assert.deepEqual(fields(h({ "List-Unsubscribe-Post": post })), ["headers.List-Unsubscribe-Post"]);
  assert.deepEqual(fields(h({ "List-Unsubscribe": "<mailto:u@acme.com>", "List-Unsubscribe-Post": post })), ["headers.List-Unsubscribe-Post"]);
  assert.deepEqual(fields(h({ "List-Unsubscribe": url, "list-unsubscribe": url })), ["headers.list-unsubscribe"]);
  assert.deepEqual(fields(h({ From: "x@y.co", To: "x@y.co", Subject: "x", "DKIM-Signature": "x", "Return-Path": "x" })).length, 5);
});

test("from is one bare address; retry_unclear and replies are true or false, and replies has no reply_to", () => {
  const b = { email: "r", to: "a@b.co" };
  const i = ok({ ...b, from: "Codes@Acme.com", retry_unclear: true, replies: true });
  assert.deepEqual([i.from, i.retryUnclear, i.replies], ["codes@acme.com", true, true]);
  for (const from of ["Ana <a@b.co>", "a@b.co,c@d.co", "nope", 1, "a@b.co\r\nBcc: x@y.co"]) assert.deepEqual(fields({ ...b, from }), ["from"]);
  assert.deepEqual(fields({ ...b, retry_unclear: "yes" }), ["retry_unclear"]);
  assert.equal(ok({ ...b, optional: true }).optional, true);
  assert.deepEqual(fields({ ...b, optional: 1 }), ["optional"]);
  assert.deepEqual(fields({ ...b, replies: true, reply_to: "x@y.co" }), ["reply_to"]);
});

test("headers must be X- and one line; tags are letters, digits, _ and -", () => {
  assert.deepEqual(ok({ email: "r", to: "a@b.co", headers: { "X-Order": 1042 } }).headers, { "X-Order": "1042" });
  assert.deepEqual(fields({ email: "r", to: "a@b.co", headers: { "Reply-To": "x", "X-Bad": "a\r\nBcc: evil@x.co" } }), ["headers.Reply-To", "headers.X-Bad"]);
  assert.deepEqual(ok({ email: "r", to: "a@b.co", tags: [{ name: "plan", value: "pro" }] }).tags, [{ name: "plan", value: "pro" }]);
  assert.deepEqual(fields({ email: "r", to: "a@b.co", tags: [{ name: "plan", value: "pro plus" }] }), ["tags[0]"]);
});

test("attachments: base64 or an https address, a name with no slashes, up to 5", () => {
  const i = ok({ email: "r", to: "a@b.co", attachments: [{ filename: "r.pdf", content: "aGk=\n" }, { filename: "b.pdf", url: "https://files.example.com/b.pdf" }] });
  assert.deepEqual(i.attachments?.map((a) => [a.filename, a.content ?? a.url]), [["r.pdf", "aGk="], ["b.pdf", "https://files.example.com/b.pdf"]]);
  assert.deepEqual(fields({ email: "r", to: "a@b.co", attachments: [{ filename: "../x", content: "aGk=" }, { filename: "a", url: "http://x.co/a" }, { filename: "a", content: "not base64!" }, { filename: "a" }] }), ["attachments[0].filename", "attachments[1].url", "attachments[2].content", "attachments[3]"]);
  assert.equal(base64Bytes("aGk="), 2);
});

test("scheduled_at: up to 7 days ahead; a time already passed sends now", () => {
  assert.equal(ok({ email: "r", to: "a@b.co", scheduled_at: "2026-12-16T12:00:00Z" }).sendAt, "2026-12-16T12:00:00.000Z");
  assert.equal(ok({ email: "r", to: "a@b.co", scheduled_at: "2026-12-15T11:00:00Z" }).sendAt, undefined);
  assert.deepEqual(fields({ email: "r", to: "a@b.co", scheduled_at: "2026-12-23T12:01:00Z" }), ["scheduled_at"]);
  assert.deepEqual(fields({ email: "r", to: "a@b.co", scheduled_at: "tomorrow" }), ["scheduled_at"]);
});

test("addresses are put as mail servers take them, and refused only when none could", () => {
  const to = (v: string) => ok({ email: "r", to: v }).to;
  assert.equal(to(" <Ana@B.co> "), "ana@b.co");
  assert.equal(to("ana@b.co."), "ana@b.co");
  assert.equal(to("ana@bücher.de"), "ana@xn--bcher-kva.de");
  for (const v of ["a..b@c.co", "o'neil+x/y=z@c.co", "ana_b@my_host.co", "a@b-c.d.co", "\"a,b\"@c.co"]) assert.equal(to(v), v);
  for (const v of ["ana@b..co", "ana@.co", "josé@b.co", "a,c@b.co", "ana<x>@b.co", "ana@b.co,", "ana@b.co;c@d.co", "ana@b"]) assert.deepEqual(fields({ email: "r", to: v }), ["to"], v);
  const more = ok({ email: "r", to: "a@b.co", cc: ["<Leo@b.co>"], reply_to: "Help@b.co." });
  assert.deepEqual([more.cc, more.replyTo], [["leo@b.co"], "help@b.co"]);
});

test("an idempotency key can be a number, and a long one isn't cut into another's", () => {
  const key = (v: unknown, headerKey?: string) => {
    const r = parseSend({ email: "r", to: "a@b.co", idempotency_key: v }, { headerKey, now: NOW });
    assert.ok("input" in r);
    return r.input.key;
  };
  assert.equal(key(1042), "1042");
  assert.equal(key(0, "h-1"), "h-1");
  assert.equal(key(true), null);
  assert.equal(key("k".repeat(LIMITS.key)), "k".repeat(LIMITS.key));
  const [a, b] = [key(`${"k".repeat(300)}1`), key(`${"k".repeat(300)}2`)];
  assert.ok(a !== b && a!.length === LIMITS.key && b!.length === LIMITS.key);
  assert.equal(a, key(`${"k".repeat(300)}1`));
});

test("base64 with no = at its end is taken, and what can't be base64 isn't", () => {
  const at = (content: string) => ({ email: "r", to: "a@b.co", attachments: [{ filename: "a.pdf", content }] });
  assert.equal(ok(at("aGk")).attachments![0]!.content, "aGk=");
  assert.equal(ok(at("aA")).attachments![0]!.content, "aA==");
  assert.equal(ok(at("aGkh")).attachments![0]!.content, "aGkh");
  assert.deepEqual(fields(at("aGkha")), ["attachments[0].content"]);
});

test("text the database can't keep is cleaned, and a long value stays whole", () => {
  const i = ok({ email: "r", to: "a@b.co", subject: "Hi\u0000 there", data: { name: "Ana\ud83d", note: "x".repeat(2500), face: "😀" } });
  assert.equal(i.subject, "Hi there");
  assert.deepEqual(i.data, { name: "Ana\ufffd", note: "x".repeat(2500), face: "😀" });
});
