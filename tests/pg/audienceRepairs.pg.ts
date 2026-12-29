// Audience jobs that stopped short or left things behind (supabase/migrations/264_audience_fixes.sql): one app event
// counted twice, a merged tag's filters, crowds of people paired as doubles, a clean-up over 10,000 people, typed
// fields and stray quotes in an import, and a sign-in two jobs renew at once.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { contactsImport } from "../../src/lib/emails/fileImport.ts";
import type { FieldType } from "../../src/lib/emails/people.ts";
import type { DnsLookup } from "../../src/lib/email/check.ts";
import type { Job } from "../../src/lib/jobs.ts";
import { connectorFor } from "../../src/lib/sources/registry.ts";
import { deps, runHooks } from "../../src/lib/sources/run.ts";
import { AuthError } from "../../src/lib/sources/types.ts";
import { seal, unseal } from "../../src/lib/seal.ts";
import { app, as, bring, draft, idOf, pool, q, rpc, space, type Space } from "./audienceKit.ts";

after(() => pool.end());
const clean = async () => ({ custom: [] }) as never;
const CROWD = 8;
const PAIR = 2;
const OVER_BATCH = 10_001;
const SLOW_MS = 60_000;
const one = (cond: object) => ({ groups: [{ match: "all", exclude: false, conds: [cond] }] });
const matches = async (s: Space, rule: unknown) =>
  (await q(`select c.email_clean e from contacts c where c.id in (select audience_rule_ids($1, $2)) order by 1`, [s.ws, rule])).map((r) => (r.e as string).split("@")[0]);

test("an app's event counts once when its round stops halfway, and when two rounds run at once", async () => {
  const s = await space();
  const id = await app(s, "shopify");
  const order = async (n: number) => {
    const events = connectorFor("shopify")!.parse!({ id: n, email: "o@acme.io", total_price: "5", name: `#${n}` }, new Headers({ "x-shopify-topic": "orders/create", "x-shopify-webhook-id": `o${n}` }));
    await q(`select hook_stage_many($1, $2)`, [id, JSON.stringify(events.map((e) => ({ dedupe: e.dedupe, body: e })))]);
  };
  const counted = async () => (await q(`select 1 from contact_events where workspace_id = $1 and kind = 'product.used'`, [s.ws])).length;
  await order(1);
  let fail = true;
  const flaky = ((fn: string, a: Record<string, unknown>) => {
    if (fn !== "hook_events_done" || !fail) return rpc(fn, a);
    fail = false;
    throw new Error("connection lost");
  }) as typeof rpc;
  await assert.rejects(runHooks({ rpc: flaky, clean }, id));
  await runHooks({ rpc, clean }, id);
  assert.equal(await counted(), 1);
  await order(PAIR);
  await Promise.all([runHooks({ rpc, clean }, id), runHooks({ rpc, clean }, id)]);
  assert.equal(await counted(), PAIR);
});

test("merging a tag moves the filters that use it", async () => {
  const s = await space();
  await bring(s, [{ email: "a@acme.io" }, { email: "b@acme.io" }]);
  const tag = async (name: string) => (await q(`insert into tags (workspace_id, name) values ($1, $2) returning id`, [s.ws, name]))[0]!.id as string;
  const [from, into] = [await tag("customer"), await tag("Customers")];
  await q(`insert into contact_tags (contact_id, tag_id, workspace_id) values ($1, $2, $3)`, [await idOf(s, "a@acme.io"), from, s.ws]);
  const rule = (op: string) => one({ kind: "tag", op, tag: from });
  const seg = await as(s.owner, `select audience_segment_save($1, null, 'Not customers', $2) v`, [s.ws, rule("is_not")]);
  const waiting = await draft(s, rule("is"));
  await as(s.owner, `select audience_tag_merge($1, $2, $3) v`, [s.ws, from, into]);
  assert.deepEqual(await matches(s, (await q(`select rule from segments where id = $1`, [seg]))[0]!.rule), ["b"]);
  assert.deepEqual(await matches(s, (await q(`select setup->'rule' r from emails where id = $1`, [waiting]))[0]!.r), ["a"]);
});

test("a phone many people share pairs nobody; one two people share still does", async () => {
  const s = await space();
  await q(`insert into contacts (workspace_id, email, email_clean, phone) select $1, 'c' || i || '@acme.io', 'c' || i || '@acme.io', '+1 415 555 0100' from generate_series(1, $2::int) i`, [s.ws, CROWD]);
  await q(`insert into contacts (workspace_id, email, email_clean, phone) select $1, 'p' || i || '@acme.io', 'p' || i || '@acme.io', '+1 415 555 0199' from generate_series(1, $2::int) i`, [s.ws, PAIR]);
  const [a, b] = [await idOf(s, "c1@acme.io"), await idOf(s, "c2@acme.io")].sort();
  // A pair from before the limit goes too.
  await q(`insert into contact_dupes (workspace_id, a, b, why) values ($1, $2, $3, 'phone')`, [s.ws, a, b]);
  await q(`select contact_dupes_find($1)`, [s.ws]);
  const pairs = await q(`select x.email_clean a, y.email_clean b from contact_dupes d join contacts x on x.id = d.a join contacts y on y.id = d.b where d.workspace_id = $1`, [s.ws]);
  assert.deepEqual(pairs.map((p) => [p.a, p.b].sort()), [["p1@acme.io", "p2@acme.io"]]);
});

test("cleaning a list with more than 10,000 dead addresses works", { timeout: SLOW_MS }, async () => {
  const s = await space();
  const list = await as(s.owner, `select list_save($1, null, 'Big') v`, [s.ws]);
  await q(
    `with c as (insert into contacts (workspace_id, email, email_clean, email_check) select $1, 'b' || i || '@dead.io', 'b' || i || '@dead.io', 'invalid' from generate_series(1, $3::int) i returning id)
     insert into list_members (list_id, contact_id, workspace_id) select $2, id, $1 from c`,
    [s.ws, list, OVER_BATCH],
  );
  const check = (await q(`insert into list_checks (workspace_id, list_id, status, total) values ($1, $2, 'done', $3) returning id`, [s.ws, list, OVER_BATCH]))[0]!.id;
  await as(s.owner, `select list_check_clean($1, $2) v`, [s.ws, check]);
  assert.equal((await q(`select count(*)::int n from suppressions where workspace_id = $1 and reason = 'cleaned'`, [s.ws]))[0]!.n, OVER_BATCH);
});

/** A file through the import job, in one piece. */
async function importFile(s: Space, csv: string, fields: string[]) {
  const id = randomUUID();
  const body = new TextEncoder().encode(csv);
  const list = await as(s.owner, `select list_save($1, null, $2) v`, [s.ws, id]);
  await as(s.owner, `select contact_file_start($1, $2, $3, 'f.csv', $4, 1, $5, $6, true) v`, [s.ws, id, list, body.length, JSON.stringify(csv.split("\n")[0]!.split(",")), JSON.stringify(fields)]);
  const dns = { mx: async (n: string) => [{ exchange: `mx.${n}`, priority: 1 }], a: async () => [], aaaa: async () => [] } as DnsLookup;
  const fieldTypes = async (ws: string) => (await q(`select key, type, options from fields where workspace_id = $1 and object = 'contact'`, [ws])) as FieldType[];
  const job = { id: randomUUID(), workspace_id: s.ws, kind: "contacts_import", key: id, payload: { import: id }, attempts: 1, max_attempts: 8 } as Job;
  await contactsImport(rpc, { dns, fieldTypes, storage: { part: async () => body, remove: async () => {} } })(job, new AbortController().signal).catch(() => {});
  return (await q(`select status, error, counts from contact_files where id = $1`, [id]))[0]!;
}

test("an imported file's typed columns are stored in their type, and what doesn't fit is counted", async () => {
  const s = await space();
  const field = (label: string, type: string) => as(s.owner, `select audience_field_save($1, null, $2, $3, null) v`, [s.ws, label, type]);
  const [day, seats, vip] = [await field("Renewal", "date"), await field("Seats", "number"), await field("VIP", "checkbox")];
  const f = await importFile(s, `Email,Renewal,Seats,VIP\nfuture@${s.tag}.io,03/31/2028,"1,200",Yes\npast@${s.tag}.io,2025-01-05,lots,no`, ["email", "custom", "custom", "custom"]);
  assert.equal(f.status, "done", f.error as string);
  assert.equal(f.counts.unread, 1);
  assert.deepEqual(await matches(s, one({ kind: "field", op: "after", key: day, value: "2027-01-01" })), ["future"]);
  assert.deepEqual(await matches(s, one({ kind: "field", op: "before", key: day, value: "2026-01-01" })), ["past"]);
  assert.deepEqual(await matches(s, one({ kind: "field", op: "more", key: seats, value: "100" })), ["future"]);
  assert.deepEqual(await matches(s, one({ kind: "field", op: "is", key: vip, value: "true" })), ["future"]);
  assert.equal((await q(`select unread from contact_import_log where workspace_id = $1`, [s.ws]))[0]!.unread, 1);
});

test("a file with a quote that never closes fails with the row, instead of losing the rest", async () => {
  const s = await space();
  const f = await importFile(s, `Email,Company\na@${s.tag}.io,Acme\nb@${s.tag}.io,"Acme Inc\nc@${s.tag}.io,Acme\n`, ["email", "custom"]);
  assert.equal(f.status, "failed");
  assert.match(f.error as string, /Row 3/);
});

test("two jobs with one expired sign-in renew it once, and a revoked one says to sign in again", async () => {
  const BAD_REQUEST = 400;
  const ANSWER_MS = 30;
  process.env.AIRTABLE_CLIENT_ID ||= "id";
  process.env.AIRTABLE_CLIENT_SECRET ||= "secret";
  const s = await space();
  const id = await app(s, "airtable");
  const sign = (refresh: string) => q(`update source_secrets set sealed = $2 where source_id = $1`, [id, seal(JSON.stringify({ type: "oauth", access: "a0", refresh, expiresAt: 0 }))]);
  await sign("r0");
  let live = "r0";
  let renewed = 0;
  // Each refresh token works once.
  const fetcher = (async (u: string | URL, init?: RequestInit) => {
    if (!String(u).includes("/token")) return Response.json({ ok: true });
    await new Promise((r) => setTimeout(r, ANSWER_MS));
    if (new URLSearchParams(String(init?.body)).get("refresh_token") !== live) return Response.json({ error: "invalid_grant" }, { status: BAD_REQUEST });
    renewed += 1;
    live = `r${renewed}`;
    return Response.json({ access_token: `a${renewed}`, refresh_token: live, expires_in: 3600 });
  }) as typeof fetch;
  const o = { rpc, clean, fetcher };
  const ask = async () => {
    const jobs = await Promise.all([deps(o, id), deps(o, id)]);
    return Promise.allSettled(jobs.map((d) => d!.ctx.api("https://api.airtable.com/v0/meta/whoami")));
  };
  assert.deepEqual((await ask()).map((r) => r.status), ["fulfilled", "fulfilled"]);
  assert.equal(renewed, 1);
  assert.equal(JSON.parse(unseal((await q(`select sealed from source_secrets where source_id = $1`, [id]))[0]!.sealed)).refresh, live);
  await sign("revoked");
  const refused = await deps(o, id);
  await assert.rejects(refused!.ctx.api("https://api.airtable.com/v0/meta/whoami"), (e: Error) => e instanceof AuthError && e.message.startsWith("Sign in again") && !("status" in e && e.status));
  // The claim is given back, so the next sign-in renews at once.
  assert.equal(await rpc("source_refresh_claim", { p_id: id, p_on: true }).then((r) => r.data), true);
});
