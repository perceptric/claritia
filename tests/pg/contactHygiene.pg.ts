// Clean people on a real database (supabase/migrations/223_clean_people.sql, docs/salesforce-hygiene-plan.md H4):
// one person per email, unsubscribes only the person can undo, the duplicate finder with
// Merge and Not the same, people not engaged in 12 months, the Salesforce sheet's health, and the daily check.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_MAX = 4;
const pool = new pg.Pool({ connectionString: url, max: POOL_MAX });
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());

const FAILURES = 11;
const PAIRS = 2;
// A unique-email refusal: "duplicate key value violates unique constraint" matches; "null value" doesn't.
// https://regex101.com/?regex=duplicate%20key&testString=duplicate%20key%20value%20violates%20unique%20constraint
const DUPLICATE_KEY = /duplicate key/;

async function as<T>(user: string, sql: string, p: unknown[] = []): Promise<T[]> {
  const c = await pool.connect();
  try {
    await c.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user]);
    return (await c.query(sql, p)).rows as T[];
  } finally {
    await c.query(`select set_config('request.jwt.claim.sub', '', false)`);
    c.release();
  }
}

async function workspace() {
  const ws = randomUUID();
  const owner = randomUUID();
  await q(`insert into workspaces (id, name) values ($1, 'Fern')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [owner, `${owner}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, owner]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'business')`, [ws]);
  return { ws, owner };
}

async function person(ws: string, email: string, extra: Record<string, unknown> = {}) {
  const cols = ["workspace_id", "email", "email_clean", "source", ...Object.keys(extra)];
  const vals = [ws, email, email, "form", ...Object.values(extra)];
  return (await q(`insert into contacts (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")}) returning id`, vals))[0].id as string;
}

const topic = async (ws: string) => (await q(`insert into topics (workspace_id, name) values ($1, 'News') returning id`, [ws]))[0].id as string;
const statusOf = async (contact: string, t: string) => (await q(`select status from subscriptions where contact_id = $1 and topic_id = $2`, [contact, t]))[0]?.status as string | undefined;

test("one person per email", async () => {
  const s = await workspace();
  await person(s.ws, "ana@acme.com");
  await assert.rejects(person(s.ws, "ana@acme.com"), DUPLICATE_KEY);
});

test("an unsubscribe sticks: an import, a sync or a delete can't undo it; the person can", async () => {
  const s = await workspace();
  const t = await topic(s.ws);
  const ana = await person(s.ws, "ana@acme.com");
  await q(`insert into subscriptions (workspace_id, contact_id, topic_id, status) values ($1, $2, $3, 'unsubscribed')`, [s.ws, ana, t]);
  // An import or a sync writing it back.
  await q(`insert into subscriptions (workspace_id, contact_id, topic_id, status) values ($1, $2, $3, 'subscribed') on conflict (contact_id, topic_id) do update set status = 'subscribed'`, [s.ws, ana, t]);
  assert.equal(await statusOf(ana, t), "unsubscribed");

  await q(`insert into suppressions (workspace_id, email_clean, reason, source) values ($1, 'ana@acme.com', 'complained', 'test')`, [s.ws]);
  await q(`delete from suppressions where workspace_id = $1`, [s.ws]);
  await q(`update suppressions set reason = 'unsubscribed' where workspace_id = $1`, [s.ws]);
  const [sup] = await q(`select reason from suppressions where workspace_id = $1`, [s.ws]);
  assert.equal(sup?.reason, "complained", "still there, and still a complaint");

  // The person's own sign-up (marked for that one change) brings them back.
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`select set_config('claritia.resubscribe', 'on', true)`);
    await c.query(`update subscriptions set status = 'subscribed' where contact_id = $1`, [ana]);
    await c.query("commit");
  } finally {
    c.release();
  }
  assert.equal(await statusOf(ana, t), "subscribed");
});

test("the finder pairs people by phone or by name and company; Not the same hides a pair", async () => {
  const s = await workspace();
  const co = (await q(`insert into companies (workspace_id, name, domain) values ($1, 'Acme', 'acme.com') returning id`, [s.ws]))[0].id as string;
  await person(s.ws, "a1@acme.com", { phone: "+1 (555) 000-0001" });
  await person(s.ws, "a2@acme.com", { phone: "+15550000001" });
  const b1 = await person(s.ws, "b1@acme.com", { first_name: "Bo", last_name: "Li", company_id: co });
  const b2 = await person(s.ws, "bo.li@acme.com", { first_name: "Bo", last_name: "Li", company_id: co });
  await person(s.ws, "c@acme.com", { first_name: "Bo", last_name: "Li" });
  const [{ n }] = await q(`select contact_dupes_find($1) as n`, [s.ws]);
  assert.equal(n, PAIRS);
  const [{ again }] = await q(`select contact_dupes_find($1) as again`, [s.ws]);
  assert.equal(again, 0, "a pair is found once");
  const [{ l }] = await as<{ l: { why: string }[] }>(s.owner, `select contact_dupes_list($1) as l`, [s.ws]);
  assert.deepEqual(l.map((x) => x.why).sort(), ["name_company", "phone"]);
  await as(s.owner, `select contact_dupes_dismiss($1, $2)`, [b2, b1]);
  const [{ counts }] = await as<{ counts: { duplicates: number } }>(s.owner, `select audience_ready_counts($1) as counts`, [s.ws]);
  assert.equal(counts.duplicates, 1);
});

test("Merge moves everything over and keeps the stricter subscription", async () => {
  const s = await workspace();
  const t = await topic(s.ws);
  const keep = await person(s.ws, "ana@acme.com", { first_name: "Ana" });
  const drop = await person(s.ws, "ana.diaz@acme.com", { phone: "+15550000002", title: "CEO" });
  await q(`insert into subscriptions (workspace_id, contact_id, topic_id, status) values ($1, $2, $4, 'subscribed'), ($1, $3, $4, 'unsubscribed')`, [s.ws, keep, drop, t]);
  const list = (await q(`insert into lists (workspace_id, name) values ($1, 'VIP') returning id`, [s.ws]))[0].id as string;
  await q(`insert into list_members (workspace_id, list_id, contact_id) values ($1, $2, $3), ($1, $2, $4)`, [s.ws, list, keep, drop]);
  await q(`select contact_dupes_find($1)`, [s.ws]);

  await as(s.owner, `select contacts_merge($1, $2)`, [keep, drop]);
  const [k] = await q(`select phone, title, first_name from contacts where id = $1`, [keep]);
  assert.deepEqual([k.phone, k.title, k.first_name], ["+15550000002", "CEO", "Ana"], "blanks filled from the other");
  assert.equal(await statusOf(keep, t), "unsubscribed", "the stricter state wins");
  const members = await q(`select contact_id from list_members where list_id = $1`, [list]);
  assert.deepEqual(members.map((m) => m.contact_id), [keep], "one membership left");
  const [d] = await q(`select deleted_at is not null as gone, merged_into from contacts where id = $1`, [drop]);
  assert.deepEqual([d.gone, d.merged_into], [true, keep]);
  const [ev] = await q(`select kind from contact_events where contact_id = $1 and kind = 'contact.merged'`, [keep]);
  assert.equal(ev?.kind, "contact.merged", "written to the person's activity");
});

test("people with nothing in 12 months are marked, and the mark clears when they come back", async () => {
  const s = await workspace();
  const old = await person(s.ws, "old@acme.com");
  await q(`update contacts set created_at = now() - interval '2 years' where id = $1`, [old]);
  const fresh = await person(s.ws, "new@acme.com");
  await q(`select contacts_mark_stale($1)`, [s.ws]);
  const marked = await q(`select id from contacts where workspace_id = $1 and stale_at is not null`, [s.ws]);
  assert.deepEqual(marked.map((r) => r.id), [old]);
  assert.ok(fresh);
  await q(`insert into contact_events (workspace_id, contact_id, kind, data, source) values ($1, $2, 'email.opened', '{}', 'test')`, [s.ws, old]);
  await q(`select contacts_mark_stale($1)`, [s.ws]);
  assert.equal((await q(`select stale_at from contacts where id = $1`, [old]))[0].stale_at, null);
});

test("the daily check alerts owners once about a sync that keeps failing", async () => {
  const s = await workspace();
  const src = (await q(`insert into sources (workspace_id, kind, name, settings, status) values ($1, 'salesforce', 'Salesforce', '{"sync": true}', 'active') returning id`, [s.ws]))[0].id as string;
  const rows = Array.from({ length: FAILURES }, () => ({ direction: "out", object: "contact", action: "error", error: "Blocked" }));
  await q(`select sync_log_add($1, $2)`, [src, JSON.stringify(rows)]);
  await q(`select contact_hygiene_daily()`);
  await q(`select contact_hygiene_daily()`);
  const alerts = await q(`select title from user_alerts where workspace_id = $1 and kind = 'sync'`, [s.ws]);
  assert.equal(alerts.length, 1);
  assert.ok(String(alerts[0].title).includes(String(FAILURES)));
  const [{ h }] = await as<{ h: { failures: number } }>(s.owner, `select source_health($1) as h`, [src]);
  assert.equal(h.failures, FAILURES);
});
