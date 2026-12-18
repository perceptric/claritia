// Two-way Salesforce sync on a real database (supabase/migrations/220_salesforce_sync.sql,
// docs/salesforce-sync-plan.md): what the cron queues and for whom, the old job kinds still dropped, a full round
// against a fake Salesforce (a Lead in, a form fill out as a Lead, owner and status kept), meetings as Events that a
// move and a cancel change, a batch where one record fails, and a round that waits when the daily API calls run low.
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
const tag = (ws: string) => ws.slice(0, TAG_LEN);
const DAILY_MAX = 100_000;
const PLENTY_LEFT = 90_000;
const FEW_LEFT = 1_000;
const ID_DIGITS = 12;
const OK = 200;
const LINKED_BOTH = 2;
// Salesforce id prefixes by object: Event 00U, Task 00T, Lead 00Q.
const PREFIX: Record<string, string> = { Event: "00U", Task: "00T", Lead: "00Q" };

/** Runs SQL as a signed-in person, on one connection. */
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

async function workspace(plan: string) {
  const ws = randomUUID();
  const owner = randomUUID();
  await q(`insert into workspaces (id, name) values ($1, 'Fern')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [owner, `${owner}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, owner]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, $2)`, [ws, plan]);
  return { ws, owner };
}

async function source(ws: string, kind: string, settings: object, instance = `https://fern${tag(ws)}.my.salesforce.com`) {
  const id = (await q(`insert into sources (workspace_id, kind, name, settings, status, next_run_at) values ($1, $2, $3, $4, 'active', now() - interval '1 minute') returning id`, [ws, kind, kind, JSON.stringify(settings)]))[0].id as string;
  const creds = { type: "oauth", access: "tok", refresh: "ref", expiresAt: FAR, extra: { instance_url: instance } };
  await q(`insert into source_secrets (source_id, sealed) values ($1, $2)`, [id, seal(JSON.stringify(creds))]);
  return id;
}

const jobsOf = async (ws: string) => (await q(`select kind from jobs where workspace_id = $1 order by kind`, [ws])).map((r) => r.kind as string);

test("the cron queues a sync only for Salesforce with Sync on, on Business", async () => {
  const biz = await workspace("business");
  // Connected on Business, then moved down to Pro: the sync stops.
  const pro = await workspace("business");
  const off = await workspace("business");
  const hub = await workspace("business");
  await source(biz.ws, "salesforce", SYNC_ON);
  await source(pro.ws, "salesforce", SYNC_ON);
  await q(`update workspace_billing set plan = 'pro' where workspace_id = $1`, [pro.ws]);
  await source(off.ws, "salesforce", { ...SYNC_ON, sync: false });
  await source(hub.ws, "hubspot", SYNC_ON);
  await q(`select sources_due()`);
  assert.deepEqual(await jobsOf(biz.ws), ["crm_sync_activity", "crm_sync_in"]);
  assert.deepEqual(await jobsOf(pro.ws), [], "a plan below Business gets no sync");
  assert.deepEqual(await jobsOf(off.ws), [], "Sync off gets no sync");
  assert.deepEqual(await jobsOf(hub.ws), [], "only Salesforce syncs");

  // A person changed here queues the write out; Into Claritia only never writes out.
  await q(`insert into contacts (workspace_id, email, email_clean, source) values ($1, 'new@fern.io', 'new@fern.io', 'form')`, [biz.ws]);
  await q(`select sources_due()`);
  assert.ok((await jobsOf(biz.ws)).includes("crm_sync_out"));
  const inOnly = await workspace("business");
  await source(inOnly.ws, "salesforce", { ...SYNC_ON, direction: "in" });
  await q(`insert into contacts (workspace_id, email, email_clean, source) values ($1, 'x@fern.io', 'x@fern.io', 'form')`, [inOnly.ws]);
  await q(`select sources_due()`);
  assert.deepEqual(await jobsOf(inOnly.ws), ["crm_sync_in"]);
});

test("the old job kinds stay dropped, and settings refuse an unknown direction", async () => {
  const s = await workspace("business");
  await q(`select enqueue_job($1, 'source_pull', 'x', '{}', 0, 5)`, [s.ws]);
  assert.deepEqual(await jobsOf(s.ws), []);
  const [{ ok }] = await q(`select source_settings_ok('{"direction": "sideways"}') ok`);
  assert.equal(ok, false);
  const [{ good }] = await q(`select source_settings_ok('{"direction": "out", "sync": true}') good`);
  assert.equal(good, true);
});

test("Sync now refuses until Sync is on, then queues the right kind", async () => {
  const s = await workspace("business");
  const id = await source(s.ws, "salesforce", { ...SYNC_ON, sync: false });
  // Matches the refusal "Turn on Sync first"; not "Source not found".
  await assert.rejects(as(s.owner, `select source_sync_now($1)`, [id]), /Turn on Sync first/);
  await q(`update sources set settings = $2 where id = $1`, [id, JSON.stringify({ ...SYNC_ON, direction: "out" })]);
  await as(s.owner, `select source_sync_now($1)`, [id]);
  assert.deepEqual(await jobsOf(s.ws), ["crm_sync_out"]);
});

// A fake Salesforce org: one Lead to read, every write saved, the daily API calls left set by the test.
type Call = { method: string; path: string; body: { records?: Record<string, unknown>[] } | null };
function fakeOrg(o: { remaining?: number; failEmail?: string } = {}) {
  const calls: Call[] = [];
  let made = 0;
  const json = (b: unknown) => new Response(JSON.stringify(b), { status: OK, headers: { "content-type": "application/json" } });
  const fetcher = (async (u: string, init?: RequestInit) => {
    const x = new URL(String(u));
    const c: Call = { method: init?.method ?? "GET", path: decodeURIComponent(`${x.pathname}${x.search}`), body: init?.body ? JSON.parse(String(init.body)) : null };
    calls.push(c);
    if (c.path.endsWith("/limits")) return json({ DailyApiRequests: { Max: DAILY_MAX, Remaining: o.remaining ?? PLENTY_LEFT } });
    if (c.path.includes("/queryAll") && c.path.includes("FROM Lead"))
      return json({ done: true, records: [{ Id: "00Q000000000001", Email: "ana@acme.com", FirstName: "Ana", LastName: "Diaz", Status: "Working - Contacted", OwnerId: "005000000000001", IsDeleted: false, SystemModstamp: new Date().toISOString() }] });
    if (c.path.includes("/queryAll") && c.path.includes("FROM Account"))
      return json({ done: true, records: [{ Id: "001000000000001", Name: "Acme", Website: "https://acme.com", Industry: "Retail", IsDeleted: false, SystemModstamp: new Date().toISOString() }] });
    if (c.path.includes("/queryAll") || c.path.includes("/query")) return json({ done: true, records: [] });
    if (c.path.includes("/describe")) return json({ fields: [] });
    if (c.path.endsWith("/composite/sobjects")) {
      const recs = c.body?.records ?? [];
      return json(
        recs.map((r) => {
          if (o.failEmail && r.Email === o.failEmail) return { success: false, errors: [{ statusCode: "INVALID_EMAIL_ADDRESS", message: "Email: invalid email address" }] };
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
const writes = (calls: Call[], method: string) => calls.filter((c) => c.method === method && c.path.endsWith("/composite/sobjects")).flatMap((c) => c.body?.records ?? []);

test("a round reads the Lead in and sends a form fill out as a Lead, leaving owner and status alone", async () => {
  const s = await workspace("business");
  const id = await source(s.ws, "salesforce", SYNC_ON);
  await q(`insert into contacts (workspace_id, email, email_clean, first_name, last_name, source) values ($1, 'ben@fern.io', 'ben@fern.io', 'Ben', 'Okafor', 'form')`, [s.ws]);
  const org = fakeOrg();
  await runPull(opts(org.fetcher), id);

  const ana = (await q(`select c.id, c.first_name from contacts c where c.workspace_id = $1 and c.email_clean = 'ana@acme.com'`, [s.ws]))[0];
  assert.equal(ana?.first_name, "Ana", "the Lead came in");
  const acme = await q(`select name from companies where workspace_id = $1`, [s.ws]);
  assert.deepEqual(acme.map((r) => r.name), ["Acme"], "the Account came in as a company");
  const links = await q(`select external_id from source_links where source_id = $1 and object = 'contact' and deleted_at is null order by external_id`, [id]);
  assert.equal(links.length, LINKED_BOTH, "both people are linked");
  const created = writes(org.calls, "POST");
  const ben = created.find((r) => r.Email === "ben@fern.io");
  assert.equal((ben?.attributes as { type: string }).type, "Lead");
  assert.equal(ben?.Company, "[not provided]");
  assert.ok(writes(org.calls, "PATCH").every((r) => !("OwnerId" in r) && !("Status" in r)), "a record Salesforce has keeps its owner and status");
  const [run] = await q(`select last_error, errors_in_row from sources where id = $1`, [id]);
  assert.equal(run.last_error, null);

  // The next round has nothing new: nothing is written twice.
  const again = fakeOrg();
  await runPull(opts(again.fetcher), id);
  assert.equal(writes(again.calls, "POST").length, 0);
});

test("one bad record in a batch is logged and the rest still link", async () => {
  const s = await workspace("business");
  const id = await source(s.ws, "salesforce", { ...SYNC_ON, direction: "out" });
  await q(`insert into contacts (workspace_id, email, email_clean, last_name, source) values ($1, 'good@fern.io', 'good@fern.io', 'Good', 'form'), ($1, 'bad@fern.io', 'bad@fern.io', 'Bad', 'form')`, [s.ws]);
  const org = fakeOrg({ failEmail: "bad@fern.io" });
  const r = await runPush(opts(org.fetcher), id);
  assert.equal(r?.more, false);
  const links = await q(`select l.external_id, c.email_clean from source_links l join contacts c on c.id = l.local_id where l.source_id = $1`, [id]);
  assert.deepEqual(links.map((x) => x.email_clean), ["good@fern.io"]);
  const [err] = await q(`select error from sync_log where source_id = $1 and action = 'error'`, [id]);
  // Matches Salesforce's "Email: invalid email address"; not a blank error.
  assert.match(err.error, /invalid email/);
  assert.equal(writes(org.calls, "PATCH").length, 0, "Into Salesforce reads nothing and patches nothing new");
});

test("a meeting goes in as an Event; a move changes its time and a cancel marks it", async () => {
  const s = await workspace("business");
  const id = await source(s.ws, "salesforce", SYNC_ON);
  const contact = (await q(`insert into contacts (workspace_id, email, email_clean, source) values ($1, 'cy@fern.io', 'cy@fern.io', 'form') returning id`, [s.ws]))[0].id as string;
  await q(`insert into source_links (workspace_id, source_id, object, local_id, external_id) values ($1, $2, 'contact', $3, '00Q00000000000C')`, [s.ws, id, contact]);
  const type = (await q(`insert into meeting_types (workspace_id, slug, name, kind, settings) values ($1, $2, 'Intro call', 'one', '{}') returning id`, [s.ws, `intro-${tag(s.ws)}`]))[0].id as string;
  const meeting = (
    await q(
      `insert into meetings (workspace_id, type_id, hosts, contact_id, guest_email, start_at, end_at, block_start, block_end, source, token_hash, location)
       values ($1, $2, array[$3::uuid], $4, 'cy@fern.io', '2026-12-21T15:00:00Z', '2026-12-21T15:30:00Z', '2026-12-21T15:00:00Z', '2026-12-21T15:30:00Z', 'page', $5, '{"url": "https://meet.example.com/abc"}') returning id`,
      [s.ws, type, s.owner, contact, randomUUID()],
    )
  )[0].id as string;

  await q(`select meeting_timeline($1, 'meeting.booked')`, [meeting]);
  const first = fakeOrg();
  await runActivity(opts(first.fetcher), id);
  const [event] = writes(first.calls, "POST");
  assert.deepEqual([(event.attributes as { type: string }).type, event.WhoId, event.Subject, event.StartDateTime, event.EndDateTime, event.Location], ["Event", "00Q00000000000C", "Intro call", "2026-12-21T15:00:00Z", "2026-12-21T15:30:00Z", "https://meet.example.com/abc"]);
  const [{ external_id: eventId }] = await q(`select external_id from activity_out where source_id = $1 and kind = 'meeting.booked'`, [id]);

  await q(`update meetings set start_at = '2026-12-22T16:00:00Z', end_at = '2026-12-22T16:30:00Z', block_start = '2026-12-22T16:00:00Z', block_end = '2026-12-22T16:30:00Z' where id = $1`, [meeting]);
  await q(`select meeting_timeline($1, 'meeting.rescheduled')`, [meeting]);
  const moved = fakeOrg();
  await runActivity(opts(moved.fetcher), id);
  assert.deepEqual(writes(moved.calls, "POST"), [], "a move makes no second Event");
  const [patch] = writes(moved.calls, "PATCH");
  assert.deepEqual([patch.id, patch.StartDateTime], [eventId, "2026-12-22T16:00:00Z"]);

  await q(`update meetings set status = 'canceled', cancel_reason = 'Out sick' where id = $1`, [meeting]);
  await q(`select meeting_timeline($1, 'meeting.canceled')`, [meeting]);
  const canceled = fakeOrg();
  await runActivity(opts(canceled.fetcher), id);
  const [mark] = writes(canceled.calls, "PATCH");
  assert.deepEqual([mark.id, mark.Subject], [eventId, "Canceled: Intro call"]);

  // Each event went out once: a second round sends nothing.
  const none = fakeOrg();
  await runActivity(opts(none.fetcher), id);
  assert.equal(writes(none.calls, "POST").length + writes(none.calls, "PATCH").length, 0);
});

test("a round waits when Salesforce is near its daily API limit, and writes nothing", async () => {
  const s = await workspace("business");
  const id = await source(s.ws, "salesforce", SYNC_ON, `https://tight${tag(s.ws)}.my.salesforce.com`);
  await q(`insert into contacts (workspace_id, email, email_clean, source) values ($1, 'dee@fern.io', 'dee@fern.io', 'form')`, [s.ws]);
  const org = fakeOrg({ remaining: FEW_LEFT });
  await assert.rejects(runPull(opts(org.fetcher), id), (e) => e instanceof RateLimited && e.retryAfterS > 0);
  assert.equal(writes(org.calls, "POST").length, 0);
  assert.equal(org.calls.filter((c) => c.path.includes("query")).length, 0, "nothing was read");
});

test("a person's Salesforce record shows for members only", async () => {
  const s = await workspace("business");
  const id = await source(s.ws, "salesforce", SYNC_ON);
  const contact = (await q(`insert into contacts (workspace_id, email, email_clean, source) values ($1, 'eve@fern.io', 'eve@fern.io', 'form') returning id`, [s.ws]))[0].id as string;
  await q(`insert into source_links (workspace_id, source_id, object, local_id, external_id) values ($1, $2, 'contact', $3, '00Q00000000000E')`, [s.ws, id, contact]);
  const ask = async (user: string) => (await as<{ l: unknown }>(user, `select contact_crm_links($1) l`, [contact]))[0].l;
  assert.deepEqual(await ask(s.owner), [{ kind: "salesforce", external_id: "00Q00000000000E" }]);
  assert.deepEqual(await ask(randomUUID()), []);
  const [{ state }] = await as<{ state: { linked: number; allowed: boolean } }>(s.owner, `select source_sync_state($1) state`, [id]);
  assert.equal(state.linked, 1);
  assert.equal(state.allowed, true);
});
