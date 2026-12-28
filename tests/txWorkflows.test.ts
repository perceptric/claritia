// Transactional workflows without a database (docs/transactional-workflows.md): which emails are transactional, the
// details an app must send, what stops Publish, and how the API reads and answers a call.

import assert from "node:assert/strict";
import { test } from "node:test";
import { checkEvent, eventRefusal } from "../src/lib/workflows/apiEvents.ts";
import { eventSnippet, SNIPPET_LANGS } from "../src/lib/api/snippets.ts";
import { docFromBody } from "../src/lib/design/email/doc.ts";
import { cleanBody, docProblems, problems, stepProblems } from "../src/lib/workflows/check.ts";
import { withFooter, withoutFooter } from "../src/lib/workflows/stepEmails.ts";
import { detailsOf, exampleCall, txEmails } from "../src/lib/workflows/tx.ts";
import type { Body, Step } from "../src/lib/workflows/types.ts";

const email = (id: string, words: string, tx?: boolean): Step => ({ id, kind: "email", from: "team", approved: true, email: { subject: words, preheader: "", paragraphs: ["Hi"], cta_label: "", cta_url: "" }, ...(tx === undefined ? {} : { tx }) });
const wait: Step = { id: "w", kind: "wait", days: 1, hours: 0 };
const body = (steps: Step[], more: Partial<Body> = {}): Body => ({ trigger: { kind: "event", name: "login.code" }, steps, goals: [], entry: { mode: "once", gapDays: 30 }, tx: { hide: true }, ...more });

test("emails before a wait are transactional, later ones are marketing, and the switch wins", () => {
  assert.deepEqual([...txEmails(body([email("a", "x"), wait, email("b", "x"), email("c", "x", true)]))], ["a", "c"]);
  assert.deepEqual([...txEmails(body([email("a", "x", false), { id: "s", kind: "split", percent: 50, a: [email("b", "x"), wait], b: [email("c", "x")] }, email("d", "x")]))], ["b", "c"]);
  assert.equal(txEmails(body([email("a", "x")], { tx: undefined })).size, 0);
  assert.equal(txEmails(body([email("a", "x")], { trigger: { kind: "form", forms: [] } })).size, 0, "only an API event");
});

test("the details: required without a fallback, and only event values from a marketing email", () => {
  const b = body([email("a", "Code {{event.code}} for {{first_name|there}} {{order_id}}"), wait, email("b", "{{first_name|there}} {{event.plan|pro}}")]);
  assert.deepEqual(detailsOf(b), [{ key: "code", required: true }, { key: "order_id", required: true }, { key: "first_name", required: false }, { key: "plan", required: false }]);
  assert.deepEqual(Object.keys(exampleCall(b).properties!), ["code", "order_id", "plan"]);
});

test("Publish flags what can't be filled", () => {
  const words = (b: Body) => problems(b).map((p) => p.text).join(" | ");
  assert.equal(words(body([email("a", "Code {{code}}")])), "");
  assert.match(words(body([email("a", "Order {{order.id}}")])), /can't be filled/);
  assert.match(words(body([email("a", "Code {{event.code}}")], { tx: undefined })), /fallback/, "a marketing email with a blank code");
  assert.match(words(body([wait, email("a", "x")])), /sends immediately/);
});

test("a saved body keeps the switch, only on an API event", () => {
  const b = body([email("a", "x", false)], { tx: { hide: false } });
  assert.deepEqual(cleanBody(JSON.parse(JSON.stringify(b))), b);
  assert.equal(cleanBody({ ...b, trigger: { kind: "form", forms: [] } }).tx, undefined);
  assert.deepEqual(cleanBody({ ...b, tx: {} }).tx, { hide: true }, "hidden unless it's switched off");
});

test("the call takes a send's extras and names what's wrong", () => {
  const ok = checkEvent({ event: "a", email: "a@x.com", cc: "c@x.com", reply_to: "R@x.com" }, null);
  assert.ok(!("code" in ok));
  assert.deepEqual([ok.extras.cc, ok.extras.replyTo], [["c@x.com"], "r@x.com"]);
  const bad = checkEvent({ event: "a", email: "a@x.com", cc: "nope" }, null);
  assert.ok("code" in bad && bad.errors?.[0]?.field === "cc[0]");
  const gone = eventRefusal("missing_data:code,name");
  assert.deepEqual([gone?.status, gone?.code, gone?.errors?.map((e) => e.field)], [400, "missing_data", ["properties.code", "properties.name"]]);
  assert.equal(eventRefusal("workflow_paused")?.status, 409);
  assert.equal(eventRefusal("rate_limited:7")?.retryAfterS, 7);
  assert.equal(eventRefusal("domain_not_verified:acme.com"), null, "the sender's own words answer it");
});

test("a button may open a link the app sends, in a transactional email only", () => {
  const step = (url: string): Step => ({ id: "e1", kind: "email", from: "team", approved: true, email: { subject: "Reset your password", preheader: "", paragraphs: ["Here it is."], cta_label: "Reset", cta_url: url } });
  assert.deepEqual(stepProblems(step("{{event.reset_link}}"), true), []);
  assert.deepEqual(stepProblems(step("javascript:{{event.x}}"), true), ["The button needs an https:// link"]);
  assert.deepEqual(stepProblems(step("{{event.reset_link}}"), false), ["The button needs an https:// link"]);
  const doc = docFromBody({ subject: "x", preheader: "", paragraphs: ["Hi"], cta_label: "Reset", cta_url: "{{event.reset_link}}" });
  assert.deepEqual([docProblems(doc, true), docProblems(doc)], [[], ["The button needs an https:// link"]]);
});

test("a template's footer is left out of a transactional email", () => {
  const plain = docFromBody({ subject: "x", preheader: "", paragraphs: ["Hi"], cta_label: "", cta_url: "" });
  const with_ = withFooter(plain);
  assert.equal(with_.sections.length, plain.sections.length + 1);
  assert.deepEqual(withoutFooter(with_), plain);
  assert.deepEqual(withoutFooter(plain), plain);
});

test("the call to paste, in every language, carries the details as samples", () => {
  const call = { event: "login_code", email: "ana@example.com", properties: { code: "482913" } };
  for (const l of SNIPPET_LANGS) {
    const s = eventSnippet(l.id, "https://app.test/", call);
    assert.match(s, /https:\/\/app\.test\/api\/v1\/events/, l.id);
    assert.match(s, /482913/, l.id);
    assert.ok(!s.includes("clr_"), "no key in it");
  }
});

test("an event's email can be optional and carry a sender's name", () => {
  const ok = checkEvent({ event: "a", email: "a@x.com", optional: true, from_name: " Sam at Us " }, null);
  assert.ok(!("code" in ok));
  assert.deepEqual([ok.extras.optional, ok.extras.fromName], [true, "Sam at Us"]);
  const plain = checkEvent({ event: "a", email: "a@x.com", optional: false }, null);
  assert.ok(!("code" in plain) && plain.extras.optional === undefined);
  for (const [bad, field] of [[{ optional: "yes" }, "optional"], [{ from_name: "a\nb" }, "from_name"]] as const) {
    const r = checkEvent({ event: "a", email: "a@x.com", ...bad }, null);
    assert.ok("code" in r && r.errors?.[0]?.field === field);
  }
});
