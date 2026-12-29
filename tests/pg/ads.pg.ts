// Ads on a real database (supabase/migrations/198_ads.sql, worker-intel/jobs/ads.ts): a sync run twice writes
// nothing the second time; a member reads only their own workspace's numbers; a sync that fails halfway on a flaky
// platform (500s, then answers) ends with exactly the rows of a sync that never failed; the report counts each
// campaign's leads from form fills by utm_campaign; owners link lists (Google asks for its terms); and an audience
// sync stopped halfway (a lost answer while making the audience, then a platform outage between batches) resumes
// after the last batch that went up, makes one audience and sends each person once.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";
import { hashEmail } from "../../src/lib/ads/hash.ts";
import { windowPieces } from "../../src/lib/ads/numbers.ts";
import { JobError, type Job } from "../../src/lib/jobs.ts";
import { seal } from "../../src/lib/seal.ts";
import type { Creds } from "../../src/lib/sources/types.ts";
import { adsAudienceSync, adsSync } from "../../worker-intel/jobs/ads.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
process.env.SECRETS_KEY ||= "test-secret-key-0123456789-abcdefghijklmnop";
const POOL_SIZE = 6;
const pool = new pg.Pool({ connectionString: url, max: POOL_SIZE });
const rpc = pgRpc(pool);
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
const one = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await q(sql, p))[0] as T;
after(() => pool.end());

const MAX_ATTEMPTS = 5;
const SECOND_TRY = 2;
const THIRD_TRY = 3;
const OK = 200;
const CREATED = 201;
const FORBIDDEN = 403;
const SERVER_DOWN = 500;
/** The context's tries for a 5xx (the first and three more): this many 500s in a row fail the call. */
const TRIES_5XX = 4;
/** Two ad accounts, two campaigns each, 90 days on the first sync. */
const ACCOUNTS = ["1111111111", "2222222222"];
const CAMPAIGNS = ["Spring sale", "Brand"];
const FIRST_DAYS = 90;
const ROWS_FIRST_SYNC = ACCOUNTS.length * CAMPAIGNS.length * FIRST_DAYS;
/** Made-up numbers from the day and campaign, the same on every call. */
const SPEND_STEP = 1_250_000;
const IMPRESSIONS_PER_CLICK = 25;
const DAY_DIGITS = 2;
const CONVERSION_EVERY = 3;
const REPORT_DAYS = 30;
/** People in the linked list: three LinkedIn batches of 5,000 (the last one part full). */
const MEMBERS = 12_000;
const KINDS = 10;
const NO_CONSENT = 0;
const WITHDRAWN = 1;
const SUPPRESSED = 2;
const SOFT_OPT_IN = 3;
const ERASED = 4;
const DELETED = 5;
const LINKEDIN_ACCOUNT = "507404993";
const FIRST_SEGMENT = 900;
const ALL_SCOPES = "https://www.googleapis.com/auth/adwords https://www.googleapis.com/auth/datamanager https://www.googleapis.com/auth/userinfo.email";
const FAR = Date.parse("2030-01-01T00:00:00Z");
const TAG_LENGTH = 8;
/** YYYY-MM-DD. */
const DATE_LENGTH = 10;

const json = (body: unknown, status = OK) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const noSleep = async () => {};
const signal = () => new AbortController().signal;
const job = (ws: string, kind: string, payload: Record<string, unknown>, attempts = 1): Job => ({ id: randomUUID(), workspace_id: ws, kind, key: String(payload.source_id ?? payload.audience), payload, attempts, max_attempts: MAX_ATTEMPTS });

async function as<T = Record<string, unknown>>(user: string, sql: string, p: unknown[] = []): Promise<T[]> {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);
    await c.query("set local role authenticated");
    return (await c.query(sql, p)).rows as T[];
  } finally {
    await c.query("rollback");
    c.release();
  }
}
const failsWith = (p: Promise<unknown>, words: string) => assert.rejects(p, (e: Error) => e.message.includes(words));

/** A workspace with an owner and a member, and an ad connection with its sealed sign-in. */
async function setup(kind: string, creds: Creds) {
  const ws = randomUUID();
  const owner = randomUUID();
  const member = randomUUID();
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  // Integrations are on Starter and up (171_plan_locks.sql).
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'pro')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2), ($3, $4)`, [owner, `${owner}@t.io`, member, `${member}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'member')`, [ws, owner, member]);
  const source = (await one<{ id: string }>(`insert into sources (workspace_id, kind, name) values ($1, $2, $2) returning id`, [ws, kind])).id;
  await q(`insert into source_secrets (source_id, sealed) values ($1, $2)`, [source, seal(JSON.stringify(creds))]);
  return { ws, owner, member, source };
}
type Setup = Awaited<ReturnType<typeof setup>>;

const googleCreds: Creds = { type: "oauth", access: "tok", refresh: null, expiresAt: FAR, extra: { scope: ALL_SCOPES } };

/** Each campaign's day as Google Ads would report it: the same numbers for the same account, campaign and day. */
function googleRows(customer: string, from: string, to: string) {
  return windowPieces({ from, to }, 1).flatMap(({ from: day }) =>
    CAMPAIGNS.map((name, i) => {
      const seed = Number(day.slice(-DAY_DIGITS)) + i;
      return {
        campaign: { id: `${customer.slice(0, CAMPAIGNS.length + 1)}${i}`, name },
        metrics: { costMicros: String(seed * SPEND_STEP), impressions: String(seed * IMPRESSIONS_PER_CLICK), clicks: String(seed), conversions: seed % CONVERSION_EVERY },
        segments: { date: day },
      };
    }),
  );
}

/** A fake Google Ads API. `flaky`: how many 500s an account's report gets before it answers; `refused`: accounts
 * whose reports turn the sign-in down. */
function googleApi(flaky: Record<string, number> = {}, refused: string[] = []) {
  const left = new Map(Object.entries(flaky));
  const reports: string[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const address = String(input);
    if (address.endsWith("customers:listAccessibleCustomers")) return json({ resourceNames: ["customers/999"] });
    const customer = address.split("/customers/")[1]?.split("/")[0] ?? "";
    const query = String((JSON.parse(String(init?.body ?? "{}")) as { query?: string }).query ?? "");
    if (query.includes("FROM customer_client")) {
      const clients = ACCOUNTS.map((id) => ({ customerClient: { id, descriptiveName: `Account ${id}`, manager: false, currencyCode: "USD", status: "ENABLED" } }));
      return json([{ results: [{ customerClient: { id: "999", descriptiveName: "Agency", manager: true, currencyCode: "USD", status: "ENABLED" } }, ...clients] }]);
    }
    reports.push(customer);
    if (refused.includes(customer)) return json({ error: { message: "The caller does not have permission" } }, FORBIDDEN);
    const failures = left.get(customer) ?? 0;
    if (failures > 0) {
      left.set(customer, failures - 1);
      return json({ error: { message: "Internal error encountered." } }, SERVER_DOWN);
    }
    const [, from = "", , to = ""] = query.split("'");
    return json([{ results: googleRows(customer, from, to) }]);
  }) as typeof fetch;
  return { fetcher, reports };
}

const sync = (s: Setup, fetcher: typeof fetch, attempts = 1) => adsSync(rpc, { fetcher, sleep: noSleep })(job(s.ws, "ads_sync", { source_id: s.source }, attempts), signal());

/** The workspace's rows, without the ids and times that differ between workspaces. */
const statsOf = async (ws: string) =>
  q(`select account_id, campaign_id, campaign_name, day::text, spend_micros::text, impressions::text, clicks::text, conversions::text, updated_at
     from ad_stats where workspace_id = $1 order by account_id, campaign_id, day`, [ws]);
const withoutTimes = (rows: Record<string, unknown>[]) => rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "updated_at")));

test("a sync saves each account's campaigns by day, and a second run writes nothing", async () => {
  const s = await setup("google_ads", googleCreds);
  const api = googleApi();
  await sync(s, api.fetcher);
  const accounts = await q(`select account_id, name, currency, login_id from ad_accounts where source_id = $1 order by account_id`, [s.source]);
  assert.deepEqual(accounts, ACCOUNTS.map((id) => ({ account_id: id, name: `Account ${id}`, currency: "USD", login_id: "999" })));
  const first = await statsOf(s.ws);
  assert.equal(first.length, ROWS_FIRST_SYNC);
  const y = await one<{ synced_at: string | null; error: string | null; missing: string[] }>(`select synced_at, error, missing from ad_syncs where source_id = $1`, [s.source]);
  assert.ok(y.synced_at);
  assert.equal(y.error, null);
  assert.deepEqual(y.missing, []);

  await sync(s, api.fetcher);
  const second = await statsOf(s.ws);
  // Same rows, and none written again (their times didn't move).
  assert.deepEqual(second, first);
  assert.equal(api.reports.length, ACCOUNTS.length * SECOND_TRY);
});

test("a member reads only their own workspace's numbers; the job's functions are the server's", async () => {
  const a = await setup("google_ads", googleCreds);
  const b = await setup("google_ads", googleCreds);
  await sync(a, googleApi().fetcher);
  await sync(b, googleApi().fetcher);
  const mine = await as<{ n: number }>(a.member, `select count(*)::int n from ad_stats`);
  assert.equal(mine[0]?.n, (await one<{ n: number }>(`select count(*)::int n from ad_stats where workspace_id = $1`, [a.ws])).n);
  assert.equal((await as<{ n: number }>(a.member, `select count(*)::int n from ad_stats where workspace_id = $1`, [b.ws]))[0]?.n, 0);
  assert.equal((await as<{ n: number }>(a.member, `select count(*)::int n from ad_accounts where workspace_id = $1`, [b.ws]))[0]?.n, 0);
  assert.equal((await as<{ n: number }>(a.member, `select count(*)::int n from ad_syncs where workspace_id = $1`, [b.ws]))[0]?.n, 0);
  await failsWith(as(a.member, `select ads_report($1, 30)`, [b.ws]), "Workspace not found");
  await failsWith(as(a.member, `select ads_stats_save($1, '1111111111', current_date, current_date, '[]')`, [a.source]), "permission denied");
  await failsWith(as(a.member, `select ads_due()`), "permission denied");
});

test("a sync that fails halfway on a flaky platform ends with the rows of one that never failed", async () => {
  const clean = await setup("google_ads", googleCreds);
  await sync(clean, googleApi().fetcher);

  const flaky = await setup("google_ads", googleCreds);
  // The first account answers after one 500 (tried again inside the call); the second fails its whole first try.
  const api = googleApi({ [ACCOUNTS[0]!]: 1, [ACCOUNTS[1]!]: TRIES_5XX });
  await assert.rejects(sync(flaky, api.fetcher), (e: unknown) => e instanceof JobError && e.retry);
  const halfway = await statsOf(flaky.ws);
  assert.ok(halfway.length > 0 && halfway.every((r) => r.account_id === ACCOUNTS[0]));
  const y = await one<{ synced_at: string | null; error: string | null }>(`select synced_at, error from ad_syncs where source_id = $1`, [flaky.source]);
  assert.equal(y.synced_at, null);
  assert.equal(y.error, null);

  await sync(flaky, api.fetcher, SECOND_TRY);
  assert.deepEqual(withoutTimes(await statsOf(flaky.ws)), withoutTimes(await statsOf(clean.ws)));
  assert.ok((await one<{ synced_at: string | null }>(`select synced_at from ad_syncs where source_id = $1`, [flaky.source])).synced_at);

  // An account that turns the sign-in down is skipped: the others are saved, and the connection says which one.
  const partial = await setup("google_ads", googleCreds);
  await sync(partial, googleApi({}, [ACCOUNTS[1]!]).fetcher);
  const skipped = await one<{ synced_at: string | null; error: string | null }>(`select synced_at, error from ad_syncs where source_id = $1`, [partial.source]);
  assert.ok(skipped.synced_at);
  assert.ok(skipped.error?.startsWith(`Account ${ACCOUNTS[1]}:`));
  assert.deepEqual(withoutTimes(await statsOf(partial.ws)), withoutTimes(await statsOf(clean.ws)).filter((r) => r.account_id === ACCOUNTS[0]));

  // A platform that stays down: the last try says so on the connection.
  const down = await setup("google_ads", googleCreds);
  await assert.rejects(sync(down, googleApi({ [ACCOUNTS[0]!]: MAX_ATTEMPTS * TRIES_5XX }).fetcher, MAX_ATTEMPTS));
  assert.ok((await one<{ error: string }>(`select error from ad_syncs where source_id = $1`, [down.source])).error.includes(String(SERVER_DOWN)));
});

test("the report counts each campaign's leads from form fills by utm_campaign, each fill once overall", async () => {
  const s = await setup("google_ads", googleCreds);
  await sync(s, googleApi().fetcher);
  const form = (await one<{ id: string }>(`insert into forms (workspace_id, name) values ($1, 'Demo') returning id`, [s.ws])).id;
  const fill = (utm: string, o: { spam?: boolean; test?: boolean } = {}) =>
    q(`insert into submissions (workspace_id, form_id, form_version, idem_key, hidden, spam, test) values ($1, $2, 1, $3, $4, $5, $6)`, [s.ws, form, randomUUID(), { utm_campaign: utm }, !!o.spam, !!o.test]);
  await fill("Spring sale");
  await fill(" spring SALE ");
  await fill("Spring sale", { spam: true });
  await fill("Spring sale", { test: true });
  // By id: the second account's Brand campaign.
  const brandId = `${ACCOUNTS[1]!.slice(0, CAMPAIGNS.length + 1)}1`;
  await fill(brandId);
  await fill("Someone else's campaign");
  const [{ r }] = (await as<{ r: { leads: number; campaigns: { campaign_id: string; name: string; leads: number; spend_micros: number }[] } }>(s.member, `select ads_report($1, $2) r`, [s.ws, REPORT_DAYS])) as [{ r: { leads: number; campaigns: { campaign_id: string; name: string; leads: number; spend_micros: number }[] } }];
  const spring = r.campaigns.filter((c) => c.name === "Spring sale");
  assert.equal(spring.length, ACCOUNTS.length);
  assert.ok(spring.every((c) => c.leads === SECOND_TRY));
  assert.equal(r.campaigns.find((c) => c.campaign_id === brandId)?.leads, 1);
  // Three fills match: two by name (shared by two campaigns) and one by id.
  assert.equal(r.leads, THIRD_TRY);
  const spend = await one<{ n: string }>(`select sum(spend_micros)::text n from ad_stats where workspace_id = $1 and day >= current_date - ($2::int - 1)`, [s.ws, REPORT_DAYS]);
  assert.equal(String(r.campaigns.reduce((n, c) => n + Number(c.spend_micros), 0)), spend.n);
});

test("owners link lists to an ad account; members can't, and Google asks for its terms", async () => {
  const s = await setup("google_ads", googleCreds);
  await sync(s, googleApi().fetcher);
  const list = (await one<{ id: string }>(`insert into lists (workspace_id, name) values ($1, 'Customers') returning id`, [s.ws])).id;
  const link = (user: string, terms: boolean, account = ACCOUNTS[0]) => as<{ id: string }>(user, `select ads_audience_link($1, $2, $3, $4, $5) id`, [s.ws, list, s.source, account, terms]);
  await failsWith(link(s.member, true), "Only owners");
  await failsWith(link(s.owner, false), "Customer Match terms");
  await failsWith(link(s.owner, true, "3333333333"), "Ad account not found");
  // `as` rolls back, so link for real as the server would after the owner's call.
  await q(`select set_config('request.jwt.claim.sub', $1, false)`, [s.owner]);
  const id = (await one<{ id: string }>(`select ads_audience_link($1, $2, $3, $4, true) id`, [s.ws, list, s.source, ACCOUNTS[0]])).id;
  await q(`select set_config('request.jwt.claim.sub', '', false)`);
  const queued = await q(`select payload from jobs where workspace_id = $1 and kind = 'ads_audience_sync'`, [s.ws]);
  assert.equal(queued.length, 1);
  assert.equal(queued[0].payload.audience, id);
});

test("owners pick the ad accounts Claritia reads: the rest lose their numbers and audiences, and stay out", async () => {
  const s = await setup("google_ads", googleCreds);
  await sync(s, googleApi().fetcher);
  const [kept, dropped] = ACCOUNTS as [string, string];
  const list = (await one<{ id: string }>(`insert into lists (workspace_id, name) values ($1, 'Customers') returning id`, [s.ws])).id;
  const asOwner = async <T,>(sql: string, p: unknown[]) => {
    await q(`select set_config('request.jwt.claim.sub', $1, false)`, [s.owner]);
    try {
      return await one<T>(sql, p);
    } finally {
      await q(`select set_config('request.jwt.claim.sub', '', false)`);
    }
  };
  await asOwner(`select ads_audience_link($1, $2, $3, $4, true) id`, [s.ws, list, s.source, dropped]);
  const pick = (user: string, on: string[]) => as<{ n: number }>(user, `select ads_accounts_pick($1, $2) n`, [s.source, on]);
  await failsWith(pick(s.member, [kept]), "Only owners");
  await failsWith(pick(s.owner, []), "at least one");
  await failsWith(pick(s.owner, ["3333333333"]), "at least one");
  assert.equal((await asOwner<{ n: number }>(`select ads_accounts_pick($1, $2) n`, [s.source, [kept]])).n, 1);
  const left = await q(`select distinct account_id from ad_stats where source_id = $1`, [s.source]);
  assert.deepEqual(left.map((r) => r.account_id), [kept]);
  assert.equal((await q(`select 1 from ad_audiences where source_id = $1`, [s.source])).length, 0);

  // A sync that was already running when the pick was saved writes nothing for the account that's off.
  await q(`select ads_stats_save($1, $2, current_date - 1, current_date, $3)`, [s.source, dropped, JSON.stringify([{ campaign_id: "9", campaign_name: "Late", day: new Date().toISOString().slice(0, DATE_LENGTH), spend_micros: 1 }])]);
  assert.equal((await q(`select 1 from ad_stats where source_id = $1 and account_id = $2`, [s.source, dropped])).length, 0);
  await failsWith(asOwner(`select ads_audience_link($1, $2, $3, $4, true) id`, [s.ws, list, s.source, dropped]), "turned off");

  // The next sync, even on a flaky platform, reads only the account that's on.
  const api = googleApi({ [kept]: 1 });
  await sync(s, api.fetcher);
  assert.ok(!api.reports.includes(dropped));
  assert.equal((await q(`select 1 from ad_stats where source_id = $1 and account_id = $2`, [s.source, dropped])).length, 0);
  assert.equal((await one<{ off: boolean }>(`select off from ad_accounts where source_id = $1 and account_id = $2`, [s.source, dropped])).off, true);

  // Picked again, it's read again.
  await asOwner(`select ads_accounts_pick($1, $2) n`, [s.source, ACCOUNTS]);
  const again = googleApi();
  await sync(s, again.fetcher);
  assert.ok(again.reports.includes(dropped));
  assert.ok((await q(`select 1 from ad_stats where source_id = $1 and account_id = $2`, [s.source, dropped])).length > 0);
});

// Audiences ------------------------------------------------------------------------------------------------------------

/** A list of people of every kind: no consent, withdrawn, suppressed, soft opt-in, erased, deleted, and opted in. */
async function listOfPeople(s: Setup, tag: string) {
  const list = (await one<{ id: string }>(`insert into lists (workspace_id, name) values ($1, 'Webinar') returning id`, [s.ws])).id;
  const people = `(select c.id, c.email_clean, split_part(split_part(c.email_clean, '@', 1), '-', 2)::int n from contacts c where c.workspace_id = $1)`;
  await q(`insert into contacts (workspace_id, email, email_clean, source) select $1, e, e, 'import' from (select 'p-' || g || '@' || $2 e from generate_series(1, $3) g) x`, [s.ws, `${tag}.io`, MEMBERS]);
  await q(`insert into consents (workspace_id, contact_id, channel, basis, status, source, at)
           select $1, p.id, 'email', case when p.n % ${KINDS} = ${SOFT_OPT_IN} then 'soft_opt_in' else 'opt_in' end, 'granted', 'test', now() - interval '1 day'
           from ${people} p where p.n % ${KINDS} <> ${NO_CONSENT}`, [s.ws]);
  await q(`insert into consents (workspace_id, contact_id, channel, basis, status, source) select $1, p.id, 'email', 'opt_in', 'withdrawn', 'test' from ${people} p where p.n % ${KINDS} = ${WITHDRAWN}`, [s.ws]);
  await q(`insert into suppressions (workspace_id, email_clean, reason, source) select $1, p.email_clean, 'unsubscribed', 'test' from ${people} p where p.n % ${KINDS} = ${SUPPRESSED}`, [s.ws]);
  await q(`insert into erasures (workspace_id, value_hash) select $1, sha256(convert_to(p.email_clean, 'UTF8')) from ${people} p where p.n % ${KINDS} = ${ERASED}`, [s.ws]);
  await q(`update contacts c set deleted_at = now() from ${people} p where c.id = p.id and p.n % ${KINDS} = ${DELETED}`, [s.ws]);
  await q(`insert into list_members (list_id, contact_id, workspace_id, added_at) select $2, p.id, $1, now() - interval '1 hour' + p.n * interval '1 millisecond' from ${people} p`, [s.ws, list]);
  const ok = await q(`select p.email_clean from ${people} p where p.n % ${KINDS} > ${DELETED} order by p.n`, [s.ws]);
  return { list, eligible: ok.map((r) => hashEmail(r.email_clean as string)) };
}

/** A fake LinkedIn: segments found by our audience id; the answer to making one can be lost once; the batch call
 * can go down after a number of batches until it's healed. */
function linkedinApi() {
  const segments = new Map<string, string>();
  const state = { loseCreate: true, okBatches: 1, healed: false, creates: 0 };
  const received: string[][] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const address = String(input);
    if (address.includes("/dmpSegments?")) {
      const ours = new URL(address).searchParams.get("sourceSegmentId") ?? "";
      return json({ elements: segments.has(ours) ? [{ id: segments.get(ours), sourceSegmentId: ours }] : [] });
    }
    if (address.endsWith("/dmpSegments")) {
      state.creates += 1;
      const body = JSON.parse(String(init?.body)) as { sourceSegmentId: string };
      const id = String(FIRST_SEGMENT + segments.size);
      segments.set(body.sourceSegmentId, id);
      if (state.loseCreate) {
        state.loseCreate = false;
        throw new TypeError("fetch failed");
      }
      return new Response("", { status: CREATED, headers: { "x-restli-id": `urn:li:dmpSegment:${id}` } });
    }
    if (address.includes("/users")) {
      if (!state.healed && state.okBatches <= 0) throw new TypeError("fetch failed");
      state.okBatches -= 1;
      const body = JSON.parse(String(init?.body)) as { elements: { userIds: { idValue: string }[] }[] };
      received.push(body.elements.map((e) => e.userIds[0]!.idValue));
      return json({ elements: body.elements.map(() => ({ status: CREATED })) }, CREATED);
    }
    return json({ message: "no route" }, SERVER_DOWN);
  }) as typeof fetch;
  return { fetcher, segments, state, received };
}

test("an audience sync stopped halfway resumes after the last batch, makes one audience and sends each person once", async () => {
  const s = await setup("linkedin_ads", { type: "oauth", access: "tok", refresh: null, expiresAt: FAR, extra: { scope: "r_ads,r_ads_reporting,rw_dmp_segments" } });
  await q(`select ads_accounts_save($1, $2)`, [s.source, JSON.stringify([{ id: LINKEDIN_ACCOUNT, name: "Acme", currency: "USD" }])]);
  const { list, eligible } = await listOfPeople(s, s.ws.slice(0, TAG_LENGTH));
  const audience = (await one<{ id: string }>(`insert into ad_audiences (workspace_id, list_id, source_id, platform, account_id) values ($1, $2, $3, 'linkedin_ads', $4) returning id`, [s.ws, list, s.source, LINKEDIN_ACCOUNT])).id;
  const api = linkedinApi();
  const run = (attempts: number) => adsAudienceSync(rpc, { fetcher: api.fetcher, sleep: noSleep, settleS: 0 })(job(s.ws, "ads_audience_sync", { audience }, attempts), signal());
  const row = () => one<{ remote_id: string | null; sent: number; status: string; error: string | null; cursor_at: string | null }>(`select remote_id, sent, status, error, cursor_at from ad_audiences where id = $1`, [audience]);

  // 1: the platform makes the audience but its answer is lost. Nothing is saved; the job tries again later.
  await assert.rejects(run(1), (e: unknown) => e instanceof JobError && e.retry);
  assert.equal(api.segments.size, 1);
  assert.equal((await row()).remote_id, null);

  // 2: it finds the audience it made (no second one), sends the first batch, then the platform goes down.
  await assert.rejects(run(SECOND_TRY), (e: unknown) => e instanceof JobError && e.retry);
  const halfway = await row();
  assert.equal(halfway.remote_id, String(FIRST_SEGMENT));
  assert.equal(api.received.length, 1);
  assert.equal(halfway.sent, api.received[0]!.length);
  assert.ok(halfway.cursor_at);

  // 3: it picks up after the first batch and finishes.
  api.state.healed = true;
  await run(THIRD_TRY);
  const sent = api.received.flat();
  assert.equal(api.state.creates, 1);
  assert.equal(new Set(sent).size, sent.length, "nobody was sent twice");
  assert.deepEqual([...sent].sort(), [...eligible].sort());
  const done = await row();
  assert.equal(done.status, "ready");
  assert.equal(done.error, null);
  assert.equal(done.sent, eligible.length);

  // Run again: nothing new, nothing sent. A new person who agreed goes up alone.
  const batches = api.received.length;
  await run(1);
  assert.equal(api.received.length, batches);
  const late = (await one<{ id: string }>(`insert into contacts (workspace_id, email, email_clean, source) values ($1, 'late@x.io', 'late@x.io', 'form') returning id`, [s.ws])).id;
  await q(`insert into consents (workspace_id, contact_id, channel, basis, status, source) values ($1, $2, 'email', 'opt_in', 'granted', 'form')`, [s.ws, late]);
  await q(`insert into list_members (list_id, contact_id, workspace_id) values ($1, $2, $3)`, [list, late, s.ws]);
  await run(1);
  assert.deepEqual(api.received.at(-1), [hashEmail("late@x.io")]);
  assert.equal((await row()).sent, eligible.length + 1);
});

test("someone who agrees after they were passed, or joins with an old date, goes up the next day", async () => {
  const s = await setup("linkedin_ads", { type: "oauth", access: "tok", refresh: null, expiresAt: FAR, extra: { scope: "r_ads,r_ads_reporting,rw_dmp_segments" } });
  const list = (await one<{ id: string }>(`insert into lists (workspace_id, name) values ($1, 'Webinar') returning id`, [s.ws])).id;
  const agree = (id: string) => q(`insert into consents (workspace_id, contact_id, channel, basis, status, source) values ($1, $2, 'email', 'opt_in', 'granted', 'form')`, [s.ws, id]);
  const join = async (email: string, agreed: boolean, added: string) => {
    const id = (await one<{ id: string }>(`insert into contacts (workspace_id, email, email_clean, source) values ($1, $2, $2, 'form') returning id`, [s.ws, email])).id;
    if (agreed) await agree(id);
    await q(`insert into list_members (list_id, contact_id, workspace_id, added_at) values ($1, $2, $3, now() - $4::interval)`, [list, id, s.ws, added]);
    return id;
  };
  const later = await join("later@x.io", false, "2 days");
  await join("ok@x.io", true, "1 day");
  const never = await join("never@x.io", true, "3 days");
  const audience = (await one<{ id: string }>(`insert into ad_audiences (workspace_id, list_id, source_id, platform, account_id) values ($1, $2, $3, 'linkedin_ads', $4) returning id`, [s.ws, list, s.source, LINKEDIN_ACCOUNT])).id;
  const api = linkedinApi();
  Object.assign(api.state, { loseCreate: false, healed: true });
  const run = () => adsAudienceSync(rpc, { fetcher: api.fetcher, sleep: noSleep, settleS: 0 })(job(s.ws, "ads_audience_sync", { audience }), signal());
  await run();
  assert.deepEqual(api.received.at(-1)!.sort(), ["ok@x.io", "never@x.io"].map(hashEmail).sort());

  await agree(later);
  await join("moved@x.io", true, "400 days");
  await q(`insert into consents (workspace_id, contact_id, channel, basis, status, source) values ($1, $2, 'email', 'opt_in', 'withdrawn', 'form')`, [s.ws, never]);
  await q(`update ad_audiences set created_at = now() - interval '25 hours', tried_at = now() - interval '1 hour' where id = $1`, [audience]);
  await q(`select ads_due()`);
  assert.equal((await q(`select 1 from jobs where workspace_id = $1 and kind = 'ads_audience_sync' and key = $2`, [s.ws, audience])).length, 1);
  await run();
  // The one who withdrew since isn't sent again, and the count is this pass's.
  assert.deepEqual(api.received.at(-1)!.sort(), ["later@x.io", "moved@x.io", "ok@x.io"].map(hashEmail).sort());
  assert.deepEqual(await one(`select sent, status from ad_audiences where id = $1`, [audience]), { sent: 3, status: "ready" });
  // Not again until tomorrow.
  await q(`select ads_due()`);
  assert.ok((await one<{ cursor_at: string | null }>(`select cursor_at from ad_audiences where id = $1`, [audience])).cursor_at);
});

test("an account the team left out stays out after the platform hides it for a while", async () => {
  const s = await setup("google_ads", googleCreds);
  await sync(s, googleApi().fetcher);
  const [kept, out] = ACCOUNTS as [string, string];
  await q(`update ad_accounts set off = true where source_id = $1 and account_id = $2`, [s.source, out]);
  // A manager that refuses for a day: only the other account is listed.
  await q(`select ads_accounts_save($1, $2)`, [s.source, JSON.stringify([{ id: kept, name: "Kept", currency: "USD", login: "999" }])]);
  const api = googleApi();
  await sync(s, api.fetcher);
  assert.ok(!api.reports.includes(out));
  assert.deepEqual(await one(`select off from ad_accounts where source_id = $1 and account_id = $2`, [s.source, out]), { off: true });
});

test("an account with more rows than one save takes is saved in parts, and one too big to read doesn't stop the others", async () => {
  const day = new Date().toISOString().slice(0, DATE_LENGTH);
  const before = new Date(Date.now() - 86_400_000).toISOString().slice(0, DATE_LENGTH);
  const big = (perDay: number[]) => {
    const base = googleApi();
    return (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).includes(`/customers/${ACCOUNTS[0]}/`)) return base.fetcher(input, init);
      const results = perDay.flatMap((n, d) => Array.from({ length: n }, (_, k) => ({ campaign: { id: String(k + 1), name: "C" }, metrics: { costMicros: "1", clicks: "1" }, segments: { date: d ? before : day } })));
      return json([{ results }]);
    }) as typeof fetch;
  };
  const rows = async (s: Setup, account: string) => (await one<{ n: number }>(`select count(*)::int n from ad_stats where source_id = $1 and account_id = $2`, [s.source, account])).n;

  const split = await setup("google_ads", googleCreds);
  await sync(split, big([30_000, 30_000]));
  assert.equal(await rows(split, ACCOUNTS[0]!), 60_000);
  assert.equal(await rows(split, ACCOUNTS[1]!), ROWS_FIRST_SYNC / ACCOUNTS.length);

  const over = await setup("google_ads", googleCreds);
  await sync(over, big([50_001]));
  assert.equal(await rows(over, ACCOUNTS[1]!), ROWS_FIRST_SYNC / ACCOUNTS.length);
  const y = await one<{ synced_at: string | null; error: string }>(`select synced_at, error from ad_syncs where source_id = $1`, [over.source]);
  assert.ok(y.synced_at && y.error.startsWith(`Account ${ACCOUNTS[0]}:`));
});
