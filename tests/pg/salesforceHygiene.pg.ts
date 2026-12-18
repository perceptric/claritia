// Salesforce sync v2 on a real database (supabase/migrations/221_salesforce_rules.sql and 222_crm_campaigns.sql,
// docs/salesforce-hygiene-plan.md H1 to H3): field rules against a fake org, a converted Lead's link moving to its
// Contact, a record marked Do not sync held back both ways, a Salesforce merge joining two people, Campaign members
// waiting for the person, the daily cap stopping a round, and Retry from the log.
process.env.SECRETS_KEY ||= "test-secrets-key-that-is-long-enough-1234";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";
import { pgRpc } from "../../worker-intel/rpc.ts";
import { ctxFor } from "../../worker-intel/jobs/ctx.ts";
import { seal } from "../../src/lib/seal.ts";
import { runActivity, runPull, runPush, type RunOpts } from "../../src/lib/sources/run.ts";
import { RateLimited } from "../../src/lib/sources/types.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_MAX = 4;
const pool = new pg.Pool({ connectionString: url, max: POOL_MAX });
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());
const rpc = pgRpc(pool);

const EVERY_MIN = 5;
const SYNC_ON = { sync: true, direction: "both", objects: { contacts: "both", companies: "in", opportunities: "off" }, push_new: "all", every_min: EVERY_MIN, basis: "legitimate_interest" };
const HOUR_MS = 3_600_000;
const FAR = Date.now() + HOUR_MS;
const TAG_LEN = 6;
const DAILY_MAX = 100_000;
const PLENTY_LEFT = 90_000;
const HALF_LEFT = 50_000;
const LOW_CAP = 40;
const CAP = 60;
const OVER_CAP = 95;
const USED = 10;
const MAX = 100;
// Refusals, as the database words them. "Bad settings" matches; "Only owners can change sources" doesn't.
// https://regex101.com/?regex=Bad%20settings&testString=Bad%20settings
const BAD = /Bad settings/;
// "Only owners can retry" matches; "Source not found" doesn't. https://regex101.com/?regex=Only%20owners&testString=Only%20owners%20can%20retry
const OWNERS_ONLY = /Only owners/;
// "Pick up to 500 rows" matches; "Only owners can retry" doesn't. https://regex101.com/?regex=500&testString=Pick%20up%20to%20500%20rows
const UP_TO = /500/;
const OK = 200;
const ID_DIGITS = 12;
const TOO_MANY = 501;
const PREFIX: Record<string, string> = { Event: "00U", Task: "00T", Lead: "00Q", CampaignMember: "00v", CampaignMemberStatus: "01Y" };
const LEAD_A = "00Q0000000000A1";
const LEAD_B = "00Q0000000000B1";
const CONTACT_A = "0030000000000A1";
const CAMPAIGN = "7010000000000C1";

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
  const member = randomUUID();
  await q(`insert into workspaces (id, name) values ($1, 'Fern')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2), ($3, $4)`, [owner, `${owner}@t.io`, member, `${member}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'member')`, [ws, owner, member]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'business')`, [ws]);
  return { ws, owner, member };
}

async function source(ws: string, settings: object) {
  const id = (await q(`insert into sources (workspace_id, kind, name, settings, status, next_run_at) values ($1, 'salesforce', 'Salesforce', $2, 'active', now()) returning id`, [ws, JSON.stringify(settings)]))[0].id as string;
  const creds = { type: "oauth", access: "tok", refresh: "ref", expiresAt: FAR, extra: { instance_url: `https://fern${ws.slice(0, TAG_LEN)}.my.salesforce.com` } };
  await q(`insert into source_secrets (source_id, sealed) values ($1, $2)`, [id, seal(JSON.stringify(creds))]);
  return id;
}

async function person(ws: string, email: string, extra: Record<string, string> = {}) {
  const cols = ["workspace_id", "email", "email_clean", "source", ...Object.keys(extra)];
  const vals = [ws, email, email, "form", ...Object.values(extra)];
  return (await q(`insert into contacts (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")}) returning id`, vals))[0].id as string;
}

const link = (ws: string, src: string, local: string, ext: string, values: object) =>
  q(`insert into source_links (workspace_id, source_id, object, local_id, external_id, last_values) values ($1, $2, 'contact', $3, $4, $5)`, [ws, src, local, ext, JSON.stringify(values)]);

// A fake org: the Leads and Contacts the test gives, a describe that may list the Do not sync box, Campaign statuses,
// every write saved.
type Call = { method: string; path: string; body: { records?: Record<string, unknown>[] } | null };
type Org = { leads?: Record<string, unknown>[]; contacts?: Record<string, unknown>[]; doNotSync?: boolean; remaining?: number; members?: Record<string, unknown>[] };
function fakeOrg(o: Org = {}) {
  const calls: Call[] = [];
  let made = 0;
  const json = (b: unknown) => new Response(JSON.stringify(b), { status: OK, headers: { "content-type": "application/json" } });
  const stamp = new Date().toISOString();
  const rows = (xs: Record<string, unknown>[] | undefined) => (xs ?? []).map((r) => ({ IsDeleted: false, SystemModstamp: stamp, ...r }));
  const fetcher = (async (u: string, init?: RequestInit) => {
    const x = new URL(String(u));
    const c: Call = { method: init?.method ?? "GET", path: decodeURIComponent(`${x.pathname}${x.search}`), body: init?.body ? JSON.parse(String(init.body)) : null };
    calls.push(c);
    if (c.path.endsWith("/limits")) return json({ DailyApiRequests: { Max: DAILY_MAX, Remaining: o.remaining ?? PLENTY_LEFT } });
    if (c.path.includes("/describe")) return json({ fields: o.doNotSync ? [{ name: "Claritia_Do_Not_Sync__c", updateable: true, createable: true }] : [] });
    if (c.path.includes("/queryAll") && c.path.includes("FROM Lead")) return json({ done: true, records: rows(o.leads) });
    if (c.path.includes("/queryAll") && c.path.includes("FROM Contact")) return json({ done: true, records: rows(o.contacts) });
    if (c.path.includes("FROM CampaignMember ")) return json({ done: true, records: o.members ?? [] });
    if (c.path.includes("/queryAll") || c.path.includes("/query")) return json({ done: true, records: [] });
    if (c.path.endsWith("/composite/sobjects")) {
      return json(
        (c.body?.records ?? []).map((r) => {
          made += 1;
          const type = (r.attributes as { type: string }).type;
          return { success: true, id: c.method === "PATCH" ? r.id : `${PREFIX[type] ?? PREFIX.Lead}N${String(made).padStart(ID_DIGITS, "0")}` };
        }),
      );
    }
    return json({});
  }) as typeof fetch;
  return { fetcher, calls };
}

const opts = (fetcher: typeof fetch): RunOpts => ({ rpc, clean: (ws) => ctxFor(pool, ws), fetcher, sleep: async () => {}, local: true });
const writes = (calls: Call[], method: string, type?: string) =>
  calls.filter((c) => c.method === method && c.path.endsWith("/composite/sobjects")).flatMap((c) => c.body?.records ?? []).filter((r) => !type || (r.attributes as { type: string }).type === type);

test("each field mode decides which side keeps the value", async () => {
  const s = await workspace();
  const fields = { first_name: "sf_unless_empty", last_name: "sf", title: "claritia", phone: "both" };
  const id = await source(s.ws, { ...SYNC_ON, fields });
  const ana = await person(s.ws, "ana@acme.com", { first_name: "Ana", last_name: "Diaz", title: "CEO", phone: "+15550000001" });
  await link(s.ws, id, ana, LEAD_A, { email: "ana@acme.com", first_name: "Ana", last_name: "Diaz", title: "Founder", phone: "+15550000001" });
  // Salesforce: no first name, a new last name, a new title, a new phone.
  const org = fakeOrg({ leads: [{ Id: LEAD_A, Email: "ana@acme.com", FirstName: null, LastName: "Ruiz", Title: "Owner", Phone: "+15550000002" }] });
  await runPull(opts(org.fetcher), id);

  const [c] = await q(`select first_name, last_name, title, phone from contacts where id = $1`, [ana]);
  assert.equal(c.first_name, "Ana", "Salesforce unless empty: Salesforce had nothing, so ours stays");
  assert.equal(c.last_name, "Ruiz", "Salesforce always: Salesforce's value lands");
  assert.equal(c.title, "CEO", "Claritia always: ours stays");
  assert.equal(c.phone, "+15550000002", "Both ways: only Salesforce changed it, so its value lands");

  // What goes back out: Claritia's title, and the first name Salesforce was missing. Never the last name.
  const [patch] = writes(org.calls, "PATCH");
  assert.equal(patch?.Title, "CEO");
  assert.equal(patch?.FirstName, "Ana");
  assert.ok(!("LastName" in (patch ?? {})), "Salesforce always is never written");

  const [row] = await q(`select before, after, fields from sync_log where source_id = $1 and direction = 'in' and action = 'update'`, [id]);
  assert.ok(row.fields.includes("last_name"));
  assert.equal(row.before.last_name, "Diaz");
  assert.equal(row.after.last_name, "Ruiz");
});

test("a bad mode or a change to Email is refused", async () => {
  const s = await workspace();
  const id = await source(s.ws, SYNC_ON);
  const save = (settings: object) => as(s.owner, `select source_settings_save($1, 'Salesforce', $2)`, [id, JSON.stringify(settings)]);
  await assert.rejects(save({ ...SYNC_ON, fields: { email: "sf" } }), BAD);
  await assert.rejects(save({ ...SYNC_ON, fields: { owner_crm: "claritia" } }), BAD);
  await assert.rejects(save({ ...SYNC_ON, daily_cap: OVER_CAP }), BAD);
  await save({ ...SYNC_ON, fields: { title: "off" }, daily_cap: CAP });
  await q(`select source_api_save($1, $2, $3)`, [id, USED, MAX]);
  await save({ ...SYNC_ON, fields: { title: "off" }, daily_cap: CAP });
  const [{ settings }] = await q(`select settings from sources where id = $1`, [id]);
  assert.equal(settings.daily_cap, CAP);
  assert.equal(settings.api.used, USED, "an owner's save keeps the last API reading");
});

test("a converted Lead's link moves to its Contact", async () => {
  const s = await workspace();
  const id = await source(s.ws, SYNC_ON);
  const ana = await person(s.ws, "ana@acme.com", { first_name: "Ana" });
  await link(s.ws, id, ana, LEAD_A, { email: "ana@acme.com", first_name: "Ana" });
  const org = fakeOrg({ leads: [{ Id: LEAD_A, Email: "ana@acme.com", FirstName: "Ana", IsConverted: true, ConvertedContactId: CONTACT_A }] });
  await runPull(opts(org.fetcher), id);
  const links = await q(`select external_id, deleted_at is null as live from source_links where source_id = $1 and local_id = $2 order by external_id`, [id, ana]);
  assert.deepEqual(links.map((l) => [l.external_id, l.live]), [[CONTACT_A, true], [LEAD_A, false]]);
  const [log] = await q(`select action, reason from sync_log where source_id = $1 and external_id = $2`, [id, LEAD_A]);
  assert.deepEqual([log.action, log.reason], ["move", "converted"]);
  assert.equal((await q(`select count(*)::int as n from contacts where workspace_id = $1 and deleted_at is null`, [s.ws]))[0].n, 1, "no second person");
});

test("a record marked Do not sync is held back both ways, and syncs again when unticked", async () => {
  const s = await workspace();
  const id = await source(s.ws, SYNC_ON);
  const ana = await person(s.ws, "ana@acme.com", { first_name: "Ana" });
  await link(s.ws, id, ana, LEAD_A, { email: "ana@acme.com", first_name: "Ana" });
  const marked = fakeOrg({ doNotSync: true, leads: [{ Id: LEAD_A, Email: "ana@acme.com", FirstName: "Anna", Claritia_Do_Not_Sync__c: true }] });
  await runPull(opts(marked.fetcher), id);
  assert.ok(marked.calls.some((c) => c.path.includes("Claritia_Do_Not_Sync__c")), "the box is read where the org has it");
  assert.equal((await q(`select first_name from contacts where id = $1`, [ana]))[0].first_name, "Ana", "nothing came in");
  assert.equal((await q(`select blocked_at is not null as b from source_links where source_id = $1 and external_id = $2`, [id, LEAD_A]))[0].b, true);
  assert.equal((await q(`select reason from sync_log where source_id = $1 and action = 'skip'`, [id]))[0].reason, "do_not_sync");

  await q(`update contacts set title = 'CEO' where id = $1`, [ana]);
  const out = fakeOrg({ doNotSync: true });
  await runPush(opts(out.fetcher), id);
  assert.equal(writes(out.calls, "PATCH").length + writes(out.calls, "POST").length, 0, "never pushed");

  const unticked = fakeOrg({ doNotSync: true, leads: [{ Id: LEAD_A, Email: "ana@acme.com", FirstName: "Ana", Title: "CEO", Claritia_Do_Not_Sync__c: false }] });
  await runPull(opts(unticked.fetcher), id);
  assert.equal((await q(`select blocked_at is null as free from source_links where source_id = $1 and external_id = $2`, [id, LEAD_A]))[0].free, true);
});

test("a merge in Salesforce joins the two people linked to the records", async () => {
  const s = await workspace();
  const id = await source(s.ws, SYNC_ON);
  const a = await person(s.ws, "ana@acme.com", { first_name: "Ana" });
  const b = await person(s.ws, "ana.diaz@acme.com", { first_name: "Ana", phone: "+15550000009" });
  await link(s.ws, id, a, LEAD_A, { email: "ana@acme.com" });
  await link(s.ws, id, b, LEAD_B, { email: "ana.diaz@acme.com" });
  const org = fakeOrg({ leads: [{ Id: LEAD_A, Email: "ana@acme.com", IsDeleted: true, MasterRecordId: LEAD_B }] });
  await runPull(opts(org.fetcher), id);
  const [gone] = await q(`select deleted_at is not null as gone, merged_into from contacts where id = $1`, [a]);
  assert.deepEqual([gone.gone, gone.merged_into], [true, b]);
  assert.equal((await q(`select reason from sync_log where source_id = $1 and action = 'move'`, [id]))[0].reason, "merged");
});

test("Campaign members wait for the person, then go out once with the right status", async () => {
  const s = await workspace();
  const id = await source(s.ws, { ...SYNC_ON, activity: false });
  const type = (await q(`insert into meeting_types (workspace_id, slug, name, kind, settings) values ($1, $2, 'Demo', 'one', '{}') returning id`, [s.ws, `demo-${s.ws.slice(0, TAG_LEN)}`]))[0].id as string;
  await q(`select crm_campaign_set($1, 'meeting_type', $2, $3, 'Spring webinar')`, [id, type, CAMPAIGN]);
  const [got] = await as<{ g: { source_id: string; link: { campaign_id: string } } }>(s.member, `select crm_campaign_get('meeting_type', $1) as g`, [type]);
  assert.equal(got.g.link.campaign_id, CAMPAIGN);

  const cy = await person(s.ws, "cy@fern.io");
  const meeting = (
    await q(
      `insert into meetings (workspace_id, type_id, hosts, contact_id, guest_email, start_at, end_at, block_start, block_end, source, token_hash, location)
       values ($1, $2, array[$3::uuid], $4, 'cy@fern.io', now() + interval '1 day', now() + interval '1 day 30 minutes', now() + interval '1 day', now() + interval '1 day 30 minutes', 'page', $5, '{}') returning id`,
      [s.ws, type, s.owner, cy, randomUUID()],
    )
  )[0].id as string;
  await q(`select meeting_timeline($1, 'meeting.booked')`, [meeting]);

  const early = fakeOrg();
  await runActivity(opts(early.fetcher), id);
  assert.equal(writes(early.calls, "POST", "CampaignMember").length, 0, "no Salesforce record yet: waits");

  await link(s.ws, id, cy, LEAD_A, { email: "cy@fern.io" });
  const org = fakeOrg();
  await runActivity(opts(org.fetcher), id);
  const [m] = writes(org.calls, "POST", "CampaignMember");
  assert.deepEqual([m?.CampaignId, m?.LeadId, m?.Status], [CAMPAIGN, LEAD_A, "Booked"]);

  const again = fakeOrg();
  await runActivity(opts(again.fetcher), id);
  assert.equal(writes(again.calls, "POST", "CampaignMember").length + writes(again.calls, "PATCH", "CampaignMember").length, 0, "written once");

  // A no-show changes the member's status.
  await q(`select meeting_timeline($1, 'meeting.no_show')`, [meeting]);
  const later = fakeOrg();
  await runActivity(opts(later.fetcher), id);
  const [p] = writes(later.calls, "PATCH", "CampaignMember");
  assert.equal(p?.Status, "No-show");
});

test("the daily cap stops a round and the reading is saved", async () => {
  const s = await workspace();
  const id = await source(s.ws, { ...SYNC_ON, daily_cap: LOW_CAP });
  const org = fakeOrg({ remaining: HALF_LEFT });
  await assert.rejects(runPull(opts(org.fetcher), id), RateLimited);
  const [{ settings }] = await q(`select settings from sources where id = $1`, [id]);
  assert.deepEqual([settings.api.used, settings.api.max], [DAILY_MAX - HALF_LEFT, DAILY_MAX]);
  const [h] = await as<{ h: { waiting: boolean } }>(s.member, `select source_health($1) as h`, [id]);
  assert.equal(h.h.waiting, true);
});

test("Retry puts only failed rows back, for owners, up to 500", async () => {
  const s = await workspace();
  const id = await source(s.ws, SYNC_ON);
  const ana = await person(s.ws, "ana@acme.com");
  await q(`select sync_log_add($1, $2)`, [
    id,
    JSON.stringify([
      { direction: "out", object: "contact", local_id: ana, action: "error", error: "Blocked by rule", reason: "validation" },
      { direction: "out", object: "contact", local_id: ana, action: "update", fields: ["title"] },
    ]),
  ]);
  const ids = (await q(`select id from sync_log where source_id = $1 order by id`, [id])).map((r) => Number(r.id));
  await assert.rejects(as(s.member, `select sync_log_retry($1)`, [ids]), OWNERS_ONLY);
  await assert.rejects(as(s.owner, `select sync_log_retry($1)`, [Array.from({ length: TOO_MANY }, (_, i) => i)]), UP_TO);
  const [{ n }] = await as<{ n: number }>(s.owner, `select sync_log_retry($1) as n`, [ids]);
  assert.equal(n, 1);
  const [job] = await q(`select kind, payload from jobs where workspace_id = $1 and kind = 'crm_sync_out'`, [s.ws]);
  assert.deepEqual(job.payload.ids, [ana]);
  const list = await as<{ l: { action: string; reason: string | null; retried_at: string | null; email: string }[] }>(s.member, `select sync_log_list($1, 'failed') as l`, [id]);
  assert.equal(list[0].l.length, 1);
  assert.deepEqual([list[0].l[0].reason, list[0].l[0].email, !!list[0].l[0].retried_at], ["validation", "ana@acme.com", true]);
});
