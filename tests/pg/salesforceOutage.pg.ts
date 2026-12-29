// A Salesforce sync that keeps going (supabase/migrations/264_audience_fixes.sql, docs/salesforce-robust-plan.md):
// an outage slows it and never stops it, a refused sign-in does stop it, an expired page link is read past, two
// Accounts with one website don't hold people back, someone deleted here stays deleted, and one email on a Lead and a
// Contact is one person.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { runPull } from "../../src/lib/sources/run.ts";
import { contact, opts, Org, pool, q, source, workspace } from "./fakeSalesforce.ts";

after(() => pool.end());
const BAD_REQUEST = 400;
const FORBIDDEN = 403;
const UNAVAILABLE = 503;
const ROUNDS = 6;
const MAX_WAIT_MIN = 61;
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
const state = async (id: string) => (await q(`select status, errors_in_row, last_error, extract(epoch from next_run_at - now()) / 60 wait from sources where id = $1`, [id]))[0]!;
const setup = async () => {
  const { ws } = await workspace();
  return { ws, id: await source(ws), org: new Org() };
};
const fails = async (org: Org, id: string, n: number) => {
  for (let i = 0; i < n; i++) await runPull(opts(org), id).catch(() => {});
};

test("an outage slows the sync down and never stops it", async () => {
  const { ws, id, org } = await setup();
  org.add("Lead", { Email: "a@b.io", LastName: "A" });
  org.hook = (c) => (c.path.includes("queryAll") ? json({ message: "down" }, UNAVAILABLE) : undefined);
  await fails(org, id, ROUNDS);
  const down = await state(id);
  assert.equal(down.status, "active");
  assert.equal(down.errors_in_row, ROUNDS);
  assert.ok(Number(down.wait) > 30 && Number(down.wait) < MAX_WAIT_MIN, `waits ${down.wait} minutes`);
  org.hook = undefined;
  await runPull(opts(org), id);
  assert.ok(await contact(ws, "a@b.io"));
  assert.equal((await state(id)).errors_in_row, 0);
});

test("a refused sign-in stops the sync; the day's limit used up doesn't", async () => {
  const { id, org } = await setup();
  org.hook = () => json([{ errorCode: "REQUEST_LIMIT_EXCEEDED", message: "TotalRequests Limit exceeded." }], FORBIDDEN);
  await fails(org, id, ROUNDS);
  assert.equal((await state(id)).status, "active");
  org.hook = () => json([{ errorCode: "INSUFFICIENT_ACCESS", message: "no" }], FORBIDDEN);
  await fails(org, id, ROUNDS);
  assert.equal((await state(id)).status, "error");
});

test("an expired page link is read past, from the last record's time", async () => {
  const { ws, id, org } = await setup();
  const first = { Id: "00Q0000000000A1", Email: "first@b.io", LastName: "F", IsDeleted: false, SystemModstamp: "2026-01-01T00:00:00.000Z" };
  org.add("Lead", { Email: "second@b.io", LastName: "S", SystemModstamp: "2026-01-02T00:00:00.000Z" });
  let started = false;
  org.hook = (c) => {
    if (c.path.includes("/query/01g")) return json([{ errorCode: "INVALID_QUERY_LOCATOR", message: "invalid query locator" }], BAD_REQUEST);
    if (started || !c.path.includes("queryAll") || !c.soql.includes("FROM Lead")) return;
    started = true;
    return json({ done: false, nextRecordsUrl: "/services/data/v60.0/query/01gX-2000", records: [first] });
  };
  await fails(org, id, 2);
  assert.ok(await contact(ws, "first@b.io"));
  assert.ok(await contact(ws, "second@b.io"));
  assert.ok(org.calls.some((c) => c.soql.includes("FROM Lead") && c.soql.includes(">= 2026-01-01")), "goes on from the last record");
});

test("two Accounts with one website are one company, and people still sync", async () => {
  const { ws, id, org } = await setup();
  org.add("Account", { Name: "Acme", Website: "https://acme.com" });
  org.add("Account", { Name: "Acme EU", Website: "https://acme.com" });
  org.add("Account", { Name: "Bolt", Website: "https://www.linkedin.com/company/bolt" });
  org.add("Account", { Name: "Crane", Website: "https://www.linkedin.com/company/crane" });
  org.add("Lead", { Email: "a@b.io", LastName: "A" });
  await runPull(opts(org), id);
  assert.ok(await contact(ws, "a@b.io"));
  const links = await q(`select local_id from source_links where source_id = $1 and object = 'company' and deleted_at is null`, [id]);
  assert.equal(links.length, org.of("Account").length);
  assert.equal(new Set(links.map((l) => l.local_id)).size, links.length - 1);
});

test("someone deleted here stays deleted, and a merge of them there doesn't stop the sync", async () => {
  const { ws, id, org } = await setup();
  const a = org.add("Lead", { Email: "a@b.io", LastName: "A" });
  const m = org.add("Lead", { Email: "m@b.io", LastName: "M" });
  await runPull(opts(org), id);
  await q(`update contacts set deleted_at = now() where workspace_id = $1 and email_clean = 'a@b.io'`, [ws]);
  org.change(a, { Title: "CEO" });
  await runPull(opts(org), id);
  assert.equal(await contact(ws, "a@b.io"), undefined);
  org.change(a, { IsDeleted: true, MasterRecordId: m.Id });
  org.change(m, { Title: "Boss" });
  await runPull(opts(org), id);
  assert.equal((await contact(ws, "m@b.io"))!.title, "Boss");
  assert.equal(await contact(ws, "a@b.io"), undefined);
});

test("one email on a Lead and a Contact: the Contact is the person, and nothing flips", async () => {
  const { ws, id, org } = await setup();
  org.add("Lead", { Email: "s@b.io", LastName: "S", Title: "Lead title" });
  org.add("Contact", { Email: "s@b.io", LastName: "S", Title: "Contact title" });
  await fails(org, id, ROUNDS);
  const c = (await contact(ws, "s@b.io"))!;
  assert.equal(c.title, "Contact title");
  const changes = await q(`select 1 from field_history where record_id = $1 and key = 'title'`, [c.id]);
  assert.ok(changes.length <= 2, `${changes.length} changes of title`);
  assert.equal(org.writes().length, 0);
});
