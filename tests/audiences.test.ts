// Audiences (docs/transactional-newsletter-v4-plan.md K8 to K10): the segment whitelist the builder checks against,
// import extras, and the export file.
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkCond, checkRule, emptyRule, newCond } from "../src/lib/emails/segmentSql.ts";
import { blankClear, cleanTags, importTag, MAX_TAGS } from "../src/lib/emails/importExtras.ts";
import { exportEmail } from "../src/lib/emails/exportMail.ts";
import { exportCsv, readerExport, type ExportRow } from "../src/lib/emails/readerExport.ts";
import type { Job, Rpc } from "../src/lib/jobs.ts";

const ID = "0f8e2c1a-1b2c-4d3e-8f90-123456789abc";
const NOW = Date.parse("2026-12-15T00:00:00Z");
const TWO = 2;
const THREE = 3;
const FIVE = 5;
const GROUPS_OVER = 11;
const CONDS_OVER = 51;
const TAGS_OVER = 30;
const DAYS_OVER = 400;
const ATTEMPTS = 5;

test("the segment whitelist takes known kinds and operators and refuses the rest", () => {
  assert.deepEqual(checkCond({ kind: "tag", op: "is", tag: ID }), { kind: "tag", op: "is", tag: ID });
  assert.deepEqual(checkCond({ kind: "field", op: "contains", key: "company", value: " O'Brien & Co " }), { kind: "field", op: "contains", key: "company", value: "O'Brien & Co" });
  assert.deepEqual(checkCond({ kind: "field", op: "empty", key: "company", value: "x" }), { kind: "field", op: "empty", key: "company" });
  assert.deepEqual(checkCond({ kind: "country", op: "is", value: "us" }), { kind: "country", op: "is", value: "US" });
  assert.deepEqual(checkCond({ kind: "sql", op: "is", value: "1" }), { error: "Check the conditions." });
  assert.deepEqual(checkCond({ kind: "tag", op: "drop", tag: ID }), { error: "Check the conditions." });
  assert.deepEqual(checkCond({ kind: "field", op: "is", key: "a') or (1=1", value: "x" }), { error: "Select a field." });
  assert.deepEqual(checkCond({ kind: "field", op: "before", key: "renews", value: "31/03/2026" }), { error: "Enter a date, such as 2026-03-31." });
  assert.deepEqual(checkCond({ kind: "stars", op: "at_least", topic: ID, value: "6" }), { error: "Select 1 to 5 stars." });
  assert.deepEqual(checkCond({ kind: "status", op: "is", topic: "x", value: "cold" }), { error: "Select a topic." });
  assert.deepEqual(checkCond({ kind: "recent", op: "opened", days: DAYS_OVER }), { error: "Select 1 to 365 days." });
  assert.deepEqual(checkCond({ kind: "came_from", op: "is", topic: ID, value: "x'; drop" }), { error: "Select a source." });
});

test("a rule needs a condition in each group, caps groups and conditions, and keeps exclude", () => {
  assert.deepEqual(checkRule({ groups: [] }), { error: "Add a condition." });
  assert.deepEqual(checkRule(emptyRule()), { error: "Add a condition to each group." });
  const tag = newCond("tag", { tag: ID });
  const r = checkRule({ groups: [{ match: "any", exclude: true, conds: [tag] }] });
  assert.deepEqual(r, { rule: { groups: [{ match: "any", exclude: true, conds: [tag] }] } });
  const many = Array.from({ length: GROUPS_OVER }, () => ({ match: "all", conds: [tag] }));
  assert.deepEqual(checkRule({ groups: many }), { error: "Use up to 10 groups." });
  const big = Array.from({ length: CONDS_OVER }, () => tag);
  assert.deepEqual(checkRule({ groups: [{ match: "all", conds: big }] }), { error: "Use up to 50 conditions." });
  assert.deepEqual(checkRule({ groups: [{ conds: [tag, { kind: "tag", tag: "nope" }] }] }), { error: "Select a tag." });
});

test("import extras: the default tag, clean tags, and which columns a blank cell clears", () => {
  assert.equal(importTag(new Date(NOW)), "Imported Dec 15 2026", "no comma, which would split it into two tags");
  assert.deepEqual(cleanTags([" Fair ", "fair", "", THREE, "VIP"]), ["Fair", "VIP"]);
  assert.equal(cleanTags(Array.from({ length: TAGS_OVER }, (_, i) => `t${i}`)).length, MAX_TAGS);
  assert.deepEqual(blankClear(["Email", "Name", "Team", "Notes"], ["email", "full_name", "custom", "skip"]), { cols: ["first_name", "last_name"], custom: ["team"] });
});

const row = (over: Partial<ExportRow> = {}): ExportRow => ({ id: ID, email: "ana@x.io", name: "Ana", status: "subscribed", stars: FIVE, joined: "2026-03-01T10:00:00Z", source: "embed", tags: "VIP, Fair", fields: { team: 'Red, "A"' }, ...over });

test("the export file has one header, one line a reader, and keeps commas and quotes in their cell", () => {
  const csv = exportCsv([row(), row({ email: "ben@x.io", name: null, stars: null, fields: null })], [{ key: "team", label: "Team" }]);
  const lines = csv.split("\r\n");
  assert.equal(lines[0], "email,name,status,stars,joined,source,tags,Team");
  assert.equal(lines[1], `ana@x.io,Ana,subscribed,5,2026-03-01,embed,"VIP, Fair","Red, ""A"""`);
  assert.equal(lines[TWO], "ben@x.io,,subscribed,,2026-03-01,embed,\"VIP, Fair\",");
  assert.ok(exportEmail({ what: "Notes", workspace: "Juniper", rows: 1, link: "https://f.test/a?b=1&c=2" }, 7).html.includes("b=1&amp;c=2"));
});

test("the export job stops for an export that's gone or already mailed, and fails for good without a mailer", async () => {
  const calls: string[] = [];
  const answers: Record<string, unknown> = {};
  const rpc: Rpc = async (fn) => (calls.push(fn), { data: answers[fn] ?? null, error: null });
  const job: Job = { id: "j", workspace_id: "w", kind: "reader_export", key: ID, payload: { export: ID }, attempts: 1, max_attempts: ATTEMPTS };
  const storage = { put: async () => {}, sign: async () => "https://f.test/x" };
  const run = (mailer: Parameters<typeof readerExport>[1]["mailer"]) => readerExport(rpc, { storage, mailer, from: "s@x.test" })(job, new AbortController().signal);
  await run(null);
  assert.deepEqual(calls, ["reader_export_get"], "no export: nothing to do");
  answers.reader_export_get = { id: ID, workspace_id: "w", state: "done", path: "w/x.csv", rows: 1, mailed_at: "2026-12-15", to: "a@x.io", workspace: "J", what: "N", fields: [] };
  calls.length = 0;
  await run(null);
  assert.deepEqual(calls, ["reader_export_get"], "mailed already: never again");
  answers.reader_export_get = { ...(answers.reader_export_get as object), mailed_at: null };
  calls.length = 0;
  await assert.rejects(run(null), (e: Error) => e.message.includes("Resend isn't set up"));
  assert.deepEqual(calls, ["reader_export_get", "reader_export_finish"]);
});
