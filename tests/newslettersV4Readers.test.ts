// Newsletter readers v4 (docs/transactional-newsletter-v4-plan.md K7 to K10): the segment whitelist the builder checks
// against, stars, a post's narrowing, import extras, the win-back emails and workflow, and the export file.
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkCond, checkRule, emptyRule, newCond } from "../src/lib/emails/segmentSql.ts";
import { starsOf, readReaderFilter, narrows, noFilter } from "../src/lib/newsletters/readers.ts";
import { blankClear, cleanTags, importTag, MAX_TAGS } from "../src/lib/emails/importExtras.ts";
import { plainWinback, readWinback, winbackBody, WINBACK_WAIT_DAYS } from "../src/lib/newsletters/winback.ts";
import { exportCsv, exportEmail, readerExport, type ExportRow } from "../src/lib/emails/readerExport.ts";
import type { Job, Rpc } from "../src/lib/jobs.ts";

const ID = "0f8e2c1a-1b2c-4d3e-8f90-123456789abc";
const DAY_MS = 86_400_000;
const NOW = Date.parse("2026-12-15T00:00:00Z");
const ago = (days: number) => new Date(NOW - days * DAY_MS).toISOString();
const ONE = 1;
const TWO = 2;
const THREE = 3;
const FOUR = 4;
const FIVE = 5;
const NINE = 9;
const GROUPS_OVER = 11;
const CONDS_OVER = 51;
const TAGS_OVER = 30;
const DAYS_OVER = 400;
const LONG_AGO = 400;
const RECENT = 10;
const TWO_MONTHS = 60;
const FIVE_MONTHS = 150;
const EIGHT_MONTHS = 250;
const TEN_MONTHS = 300;
const NEW_READER = 20;
const NOT_NEW = 90;
const ATTEMPTS = 5;

test("the segment whitelist takes known kinds and operators and refuses the rest", () => {
  assert.deepEqual(checkCond({ kind: "tag", op: "is", tag: ID }), { kind: "tag", op: "is", tag: ID });
  assert.deepEqual(checkCond({ kind: "field", op: "contains", key: "company", value: " O'Brien & Co " }), { kind: "field", op: "contains", key: "company", value: "O'Brien & Co" });
  assert.deepEqual(checkCond({ kind: "field", op: "empty", key: "company", value: "x" }), { kind: "field", op: "empty", key: "company" });
  assert.deepEqual(checkCond({ kind: "country", op: "is", value: "us" }), { kind: "country", op: "is", value: "US" });
  assert.deepEqual(checkCond({ kind: "sql", op: "is", value: "1" }), { error: "Check the conditions." });
  assert.deepEqual(checkCond({ kind: "tag", op: "drop", tag: ID }), { error: "Check the conditions." });
  assert.deepEqual(checkCond({ kind: "field", op: "is", key: "a') or (1=1", value: "x" }), { error: "Pick a field." });
  assert.deepEqual(checkCond({ kind: "field", op: "before", key: "renews", value: "31/03/2026" }), { error: "Enter a date like 2026-03-31." });
  assert.deepEqual(checkCond({ kind: "stars", op: "at_least", topic: ID, value: "6" }), { error: "Pick 1 to 5 stars." });
  assert.deepEqual(checkCond({ kind: "status", op: "is", topic: "x", value: "cold" }), { error: "Pick a newsletter." });
  assert.deepEqual(checkCond({ kind: "recent", op: "opened", days: DAYS_OVER }), { error: "Pick 1 to 365 days." });
  assert.deepEqual(checkCond({ kind: "came_from", op: "is", topic: ID, value: "x'; drop" }), { error: "Pick where they came from." });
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
  assert.deepEqual(checkRule({ groups: [{ conds: [tag, { kind: "tag", tag: "nope" }] }] }), { error: "Pick a tag." });
});

test("stars: paid and active readers get 5, fading over the year; new readers with no opens get 3", () => {
  assert.equal(starsOf(null, ago(LONG_AGO), true, NOW), FIVE);
  assert.equal(starsOf(ago(RECENT), ago(LONG_AGO), false, NOW), FIVE);
  assert.equal(starsOf(ago(TWO_MONTHS), ago(LONG_AGO), false, NOW), FOUR);
  assert.equal(starsOf(ago(FIVE_MONTHS), ago(LONG_AGO), false, NOW), THREE);
  assert.equal(starsOf(ago(EIGHT_MONTHS), ago(LONG_AGO), false, NOW), TWO);
  assert.equal(starsOf(ago(TEN_MONTHS), ago(LONG_AGO), false, NOW), ONE);
  assert.equal(starsOf(null, ago(NEW_READER), false, NOW), THREE);
  assert.equal(starsOf(null, ago(NOT_NEW), false, NOW), ONE);
});

test("a post's narrowing reads only ids and stars, and says when the stars are crossed", () => {
  assert.deepEqual(readReaderFilter(undefined), noFilter());
  assert.equal(narrows(noFilter()), false);
  const f = readReaderFilter({ tags: [ID, ID, "x"], segments: "nope", stars_min: THREE, stars_max: NINE });
  assert.deepEqual(f, { tags: [ID], segments: [], stars_min: THREE, stars_max: FIVE });
  assert.equal(narrows(f as ReturnType<typeof noFilter>), true);
  assert.deepEqual(readReaderFilter({ stars_min: FOUR, stars_max: TWO }), { error: "Check the stars." });
  assert.deepEqual(readReaderFilter("all"), { error: "Check who gets it." });
});

test("import extras: the default tag, clean tags, and which columns a blank cell clears", () => {
  assert.equal(importTag(new Date(NOW)), "Imported Dec 15, 2026");
  assert.deepEqual(cleanTags([" Fair ", "fair", "", THREE, "VIP"]), ["Fair", "VIP"]);
  assert.equal(cleanTags(Array.from({ length: TAGS_OVER }, (_, i) => `t${i}`)).length, MAX_TAGS);
  assert.deepEqual(blankClear(["Email", "Name", "Team", "Notes"], ["email", "full_name", "custom", "skip"]), { cols: ["first_name", "last_name"], custom: ["team"] });
});

test("win-back: Tia's answer is read only when it has both emails; the workflow waits for a click", () => {
  const two = { emails: plainWinback("Notes") };
  assert.deepEqual(readWinback(`Here you go: ${JSON.stringify(two)}`), plainWinback("Notes"));
  assert.equal(readWinback(JSON.stringify({ emails: [two.emails[0]] })), null);
  assert.equal(readWinback("no json"), null);
  const body = winbackBody(ID, plainWinback("Notes"), "https://x.test/n/notes");
  assert.deepEqual(body.trigger, { kind: "list", lists: [ID] });
  const [first, wait] = body.steps as { kind: string; days?: number; event?: string; yes?: { kind: string }[]; no?: { kind: string }[] }[];
  assert.equal(first!.kind, "email");
  assert.deepEqual([wait!.kind, wait!.event, wait!.days], ["wait_until", "email.clicked", WINBACK_WAIT_DAYS]);
  assert.deepEqual([wait!.yes!.map((s) => s.kind), wait!.no!.map((s) => s.kind)], [["exit"], ["email"]]);
});

const row = (over: Partial<ExportRow> = {}): ExportRow => ({ id: ID, email: "ana@x.io", name: "Ana", status: "subscribed", stars: FIVE, joined: "2026-03-01T10:00:00Z", source: "embed", tags: "VIP, Fair", fields: { team: 'Red, "A"' }, ...over });

test("the export file has one header, one line a reader, and keeps commas and quotes in their cell", () => {
  const csv = exportCsv([row(), row({ email: "ben@x.io", name: null, stars: null, fields: null })], [{ key: "team", label: "Team" }]);
  const lines = csv.split("\r\n");
  assert.equal(lines[0], "email,name,status,stars,joined,source,tags,Team");
  assert.equal(lines[1], `ana@x.io,Ana,subscribed,5,2026-03-01,embed,"VIP, Fair","Red, ""A"""`);
  assert.equal(lines[TWO], "ben@x.io,,subscribed,,2026-03-01,embed,\"VIP, Fair\",");
  assert.ok(exportEmail({ what: "Notes", workspace: "Juniper", rows: 1, link: "https://f.test/a?b=1&c=2" }).html.includes("b=1&amp;c=2"));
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
