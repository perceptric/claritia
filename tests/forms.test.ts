import assert from "node:assert/strict";
import { test } from "node:test";
import { checkAnswers, pageOf, questionsOf, type FormDef, type FormField } from "../src/lib/forms/forms.ts";
import { renderForm } from "../src/lib/forms/render.ts";
import { keepListed, maskText, sortHash } from "../src/lib/forms/sort.ts";
import { submitForm } from "../src/lib/forms/submit.ts";
import type { CustomField } from "../src/lib/records/fields.ts";

const custom: CustomField[] = [
  { key: "need", label: "Need", type: "long_text", options: [] },
  { key: "urgency", label: "Urgency", type: "select", options: [{ value: "now", label: "Right now" }, { value: "later", label: "Later" }] },
  { key: "tools", label: "Tools", type: "multi_select", options: [{ value: "hub", label: "HubSpot" }, { value: "a,b", label: "Tool; with, marks" }] },
  { key: "seats", label: "Seats", type: "number", options: [] },
  { key: "rep", label: "Rep", type: "user", options: [] },
];
const fields: FormField[] = [
  { key: "email", label: "Work email" },
  { key: "f.need", label: "What do you need?", sort: ["urgency", "seats", "gone"] },
  { key: "f.tools", label: "Tools", tiles: true, required: true },
  { key: "f.seats", label: "Seats" },
  { key: "f.rep", label: "Rep" },
  { key: "f.gone", label: "Gone" },
];
const qs = questionsOf(fields, custom);
const form: FormDef = { id: "11111111-1111-4111-8111-111111111111", name: "Demo", status: "live", fields, button: "Send", thanks: "Thanks", consent: null };
const ok = { email: "jo@acme.com", "f.tools": ["hub"] };

test("deleted fields, teammates and fields AI can't fill are left out", () => {
  assert.deepEqual(qs.map((q) => q.key), ["email", "f.need", "f.tools", "f.seats"]);
  assert.deepEqual(qs[1].sort, ["urgency"]);
});

test("answers are checked against the questions, and keys nobody asked for are ignored", () => {
  const r = checkAnswers(qs, custom, { ...ok, "f.tools": ["a,b", "a,b", "hub"], "f.seats": "1,200", lead_status: "won", "f.urgency": "now" });
  assert.ok(!("error" in r));
  assert.deepEqual(r.fields, { tools: ["a,b", "hub"], seats: 1200 });
  assert.deepEqual(r.builtins, { email: "jo@acme.com" });
  for (const [v, key] of [[{ ...ok, email: "" }, "email"], [{ ...ok, "f.tools": ["zzz"] }, "f.tools"], [{ ...ok, "f.tools": [] }, "f.tools"], [{ ...ok, "f.seats": "lots" }, "f.seats"], [{ ...ok, "f.need": "x".repeat(2001) }, "f.need"], [null, "email"]] as const) {
    const e = checkAnswers(qs, custom, v);
    assert.ok("error" in e && e.key === key, key);
  }
});

test("None of these and Other answer a required tools question without making an option", () => {
  const none = checkAnswers(qs, custom, { email: "jo@acme.com", "f.tools:none": "1" });
  assert.ok(!("error" in none));
  assert.deepEqual(none.fields, {});
  assert.equal(none.answers[1].value, "None of these");
  const other = checkAnswers(qs, custom, { ...ok, "f.tools:other": "Acme CRM" });
  assert.ok(!("error" in other));
  assert.deepEqual(other.fields, { tools: ["hub"] });
  assert.equal(other.answers[1].value, "HubSpot, Other: Acme CRM");
});

test("the page keeps campaign tags and drops everything else in the link", () => {
  assert.equal(pageOf("https://a.com/x?utm_source=news&email=jo@acme.com&token=1#s"), "https://a.com/x?utm_source=news");
  assert.equal(pageOf("javascript:alert(1)"), null);
  assert.equal(pageOf("nope"), null);
});

test("nothing a team or a link writes becomes markup, and the form loads nothing from elsewhere", () => {
  const evil = '"><script>alert(1)</script>';
  const html = renderForm({ ...form, name: evil, button: evil, thanks: evil, consent: evil }, questionsOf([{ key: "email", label: evil }, { key: "f.tools", label: evil, tiles: true }], [{ ...custom[2], options: [{ value: evil, label: evil }] }]), { page: `https://a.com/${evil}` });
  assert.equal(html.match(/<script/g)!.length, 1);
  assert.ok(!html.includes(evil));
  assert.ok(!/(src|href)=/.test(html));
});

test("a bot that fills the hidden box is told ok and nothing is saved; a failed save says so", async () => {
  let calls = 0;
  const rpc = async () => (calls++, { data: null, error: { message: "db secret" } });
  const id = "22222222-2222-4222-8222-222222222222";
  assert.deepEqual(await submitForm(rpc, form, { custom }, { id, values: ok, fax: "x" }), { ok: true });
  assert.equal(calls, 0);
  const r = await submitForm(rpc, form, { custom }, { id, values: ok });
  assert.ok("error" in r && r.status === 500 && !r.error.includes("secret"));
  const bad = await submitForm(rpc, form, { custom }, { id, values: { ...ok, email: "jo@mailinator.com" } });
  assert.ok("error" in bad && bad.key === "email" && bad.status === 400);
  assert.ok("error" in (await submitForm(rpc, form, { custom }, { id: "x", values: ok })));
  assert.equal(calls, 1);
});

test("AI answers count only when they're on the list", () => {
  const f = [{ key: "urgency", label: "Urgency", options: [{ value: "now", label: "Right now" }] }];
  assert.deepEqual(keepListed({ urgency: "now", other: "x" }, f), { urgency: "now" });
  for (const v of ["urgent!!", "__unsure", null, 3]) assert.deepEqual(keepListed({ urgency: v }, f), {});
  assert.notEqual(sortHash("a", f), sortHash("a", [{ ...f[0], options: [] }]));
});

test("emails and phone numbers are hidden from the model, ordinary numbers aren't", () => {
  assert.equal(maskText("Mail jo.b+x@acme.co.uk or call +1 (415) 555-0100 about 1200 seats in 2027"), "Mail [email] or call [phone] about 1200 seats in 2027");
});
