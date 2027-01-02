// Forms and cards in Tia's chat (docs/tia-data-plan.md Part 4), without a database: what a form may ask, what an answer
// must be, and that a long answer from a tool says it was cut.
import assert from "node:assert/strict";
import { test } from "node:test";
import { clip } from "../src/lib/agent/agent.ts";
import { answersText, MAX_FIELDS, readAnswers, readForm } from "../src/lib/agent/chatForm.ts";
import { columnOf, NAMES, RECORDS } from "../src/lib/agent/records.ts";

const form = (fields: object[]) => {
  const r = readForm({ title: "Webinar details", fields });
  assert.ok("form" in r, "error" in r ? r.error : "");
  return r.form;
};
const errorOf = (r: object) => ("error" in r ? String(r.error) : "");

test("a form takes the app's field types, and refuses secrets, too many fields and a choice with no options", () => {
  const f = form([{ label: "Start date", type: "date", value: "2027-03-01" }, { label: "Format", type: "select", options: ["Online", "In person"] }]);
  assert.deepEqual(f.fields.map((x) => x.type), ["date", "select"]);
  assert.equal(f.fields[0]!.value, "2027-03-01");
  for (const label of ["Password", "API key", "Card number"]) assert.ok(errorOf(readForm({ title: "x", fields: [{ label, type: "text" }] })), label);
  assert.ok(errorOf(readForm({ title: "x", fields: Array.from({ length: MAX_FIELDS + 1 }, (_, i) => ({ label: `F${i}`, type: "text" })) })));
  assert.ok(errorOf(readForm({ title: "x", fields: [{ label: "Format", type: "select" }] })));
  assert.ok(errorOf(readForm({ title: "x", fields: [] })));
});

test("answers are checked against the form that was shown: required, types, choices and no extra keys", () => {
  const f = form([{ label: "Email", type: "email", required: true }, { label: "Seats", type: "number" }, { label: "Format", type: "select", options: ["Online", "In person"] }]);
  const [email, seats, format] = f.fields.map((x) => x.key) as [string, string, string];
  assert.match(errorOf(readAnswers(f, {})), /email/i);
  assert.match(errorOf(readAnswers(f, { [email]: "ana@" })), /Email/);
  assert.match(errorOf(readAnswers(f, { [email]: "ana@acme.com", [seats]: "many" })), /Seats/);
  assert.match(errorOf(readAnswers(f, { [email]: "ana@acme.com", [format]: "By boat" })), /Format/);
  const ok = readAnswers(f, { [email]: "ana@acme.com", [seats]: "40", role: "owner" });
  assert.ok("values" in ok);
  assert.ok(!("role" in ok.values));
  assert.match(answersText(f, ok.values), /Email: ana@acme\.com[\s\S]*Seats: 40/);
});

test("a tool's long answer ends at a whole line and says it was cut", () => {
  assert.equal(clip("short"), "short");
  const long = Array.from({ length: 2000 }, (_, i) => `- person ${i}`).join("\n");
  const [kept, note] = clip(long).split("\n[");
  assert.ok(long.startsWith(`${kept}\n`));
  assert.match(note!, /Cut here.*isn't shown/);
});

test("only listed columns can be read, never keys, tokens or a path into another table", () => {
  const people = RECORDS.people!;
  assert.equal(columnOf(people, "email"), "email");
  assert.equal(columnOf(people, "fields.plan"), "fields->>plan");
  for (const no of ["workspace_id", "source_ids", "fields.a,b", "fields.a->b", "companies(name)", "*", "", null]) assert.equal(columnOf(people, no), null, String(no));
  for (const [k, r] of Object.entries(RECORDS)) assert.doesNotMatch(r.columns, /token|secret|sealed|password|\bhtml\b|\bvars\b/, k);
  for (const n of Object.values(NAMES)) assert.ok(Object.values(RECORDS).some((r) => r.table === n.table), n.table);
});
