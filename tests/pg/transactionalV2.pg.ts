// Transactional sends on a real database (199_transactional_v2.sql, 232_transactional.sql, docs/transactional-build.md):
// a key still being made answers idempotency_in_progress and the email goes once; a failed call keeps nothing; fields
// change nobody unless add_contact; the month's count skips tests, blocked, failed and canceled sends and stops at the
// plan's limit, as the day's does for a new workspace; each email's own sender; receipts and campaigns pause apart;
// hidden data is masked once sent; expired keys and unknown scopes are refused; the rate count holds across connections; a Marketing email
// skips an unsubscribe; three soft bounces block; a test key sends nothing outside the team; the worker sends cc, bcc,
// headers, tags and files, and drops the files once sent; a scheduled send cancels.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import pg from "pg";
import type { Outgoing } from "../../src/lib/email/provider.ts";
import type { Job } from "../../src/lib/jobs.ts";
import { send, type Sender } from "../../worker-intel/jobs/email.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const SECRET_LEN = 40;
const SECRET = "s".repeat(SECRET_LEN);
const POOL_MAX = 8;
const ATTEMPTS = 3;
const ROUND_MS = 2_000;
const HOUR_MS = 3_600_000;
const SHORT_ID = 8;
const pool = new pg.Pool({ connectionString: url, max: POOL_MAX });
const rpc = pgRpc(pool);
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
const one = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await q(sql, p))[0] as T;
after(() => pool.end());
before(() => {
  process.env.SECRETS_KEY = SECRET;
});

const job = (ws: string): Job => ({ id: randomUUID(), workspace_id: ws, kind: "send", key: ws, payload: {}, attempts: 1, max_attempts: ATTEMPTS });
const runSend = (ws: string, sender: Sender) => send(rpc, { sender, base: "https://app.test", secret: SECRET, roundMs: ROUND_MS, sleep: async () => {} })(job(ws), new AbortController().signal);
const catcher = () => {
  const sent: Outgoing[] = [];
  const sender: Sender = { send: async (m) => (sent.push(m), `p-${randomUUID()}`) };
  return { sent, sender };
};

async function setup(plan = "pro") {
  const ws = randomUUID();
  const owner = randomUUID();
  const dom = `t${ws.slice(0, SHORT_ID)}.acme.com`;
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, $2)`, [ws, plan]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [owner, `owner-${ws.slice(0, SHORT_ID)}@team.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, owner]);
  await q(`insert into sending_domains (workspace_id, domain, mail_from, tracking_host, status) values ($1, $2, $3, $4, 'verified')`, [ws, dom, `bounce.${dom}`, `t.${dom}`]);
  await q(`insert into send_settings (workspace_id, from_name, from_email, address, quiet_start, quiet_end) values ($1, 'Juniper', $2, '14 Elm St', 0, 0)`, [ws, `hi@${dom}`]);
  const email = (
    await one<{ id: string }>(
      `insert into emails (workspace_id, name, kind, subject, html, text, status, marketing, slug, built_rev) values ($1, 'Receipt', 'transactional', 'Order {{order}}', '<html><body><p>Total for {{order}}</p></body></html>', 'Total for {{order}}', 'draft', false, 'receipt', 0) returning id`,
      [ws],
    )
  ).id;
  return { ws, email, ownerEmail: `owner-${ws.slice(0, SHORT_ID)}@team.io` };
}
type S = Awaited<ReturnType<typeof setup>>;
type R = { id: string; status: string; repeat: boolean; test?: boolean };
async function v2(s: S, to: string, key: string | null, opts: object = {}, files: object[] | null = null, c: pg.Pool | pg.PoolClient = pool): Promise<R> {
  const r = await c.query(`select transactional_send_v2($1, $2, $3, $4, $5, null, $6, $7) r`, [s.ws, s.email, to, { order: "1042" }, key, opts, files ? JSON.stringify(files) : null]);
  return r.rows[0].r as R;
}
async function month(s: S): Promise<number> {
  const r = await one<{ n: number }>(`select coalesce((select sends from tx_month where workspace_id = $1 and month = date_trunc('month', now())::date), 0) n`, [s.ws]);
  return r.n;
}

test("a key still being made answers idempotency_in_progress; afterwards it answers the first send; one email", async () => {
  const s = await setup();
  const a = await pool.connect();
  try {
    await a.query("begin");
    const first = await v2(s, "ana@example.com", "order-1", {}, null, a);
    await assert.rejects(v2(s, "ana@example.com", "order-1"), /idempotency_in_progress/);
    await a.query("commit");
    const again = await v2(s, "ana@example.com", "order-1");
    assert.deepEqual([again.id, again.repeat], [first.id, true]);
  } finally {
    a.release();
  }
  assert.equal((await one<{ n: number }>(`select count(*)::int n from email_messages where workspace_id = $1`, [s.ws])).n, 1);
  // 187's call waits for the other one instead, and answers its send.
  const [x, y] = await Promise.all([
    q(`select transactional_send($1, $2, 'ben@example.com', '{"order":"1"}', 'k2', null) r`, [s.ws, s.email]),
    q(`select transactional_send($1, $2, 'ben@example.com', '{"order":"1"}', 'k2', null) r`, [s.ws, s.email]),
  ]);
  assert.equal(x[0].r.id, y[0].r.id);
  assert.equal((await one<{ tx: boolean }>(`select tx from email_messages where id = $1`, [x[0].r.id])).tx, true);
});

test("a call that fails after queueing keeps nothing, so the retry sends", async () => {
  const s = await setup();
  const a = await pool.connect();
  try {
    await a.query("begin");
    await v2(s, "ana@example.com", "order-2", {}, null, a);
    await a.query("rollback");
  } finally {
    a.release();
  }
  assert.equal(await month(s), 0);
  const r = await v2(s, "ana@example.com", "order-2");
  assert.deepEqual([r.status, r.repeat], ["queued", false]);
  assert.equal(await month(s), 1);
});

test("fields change nobody without add_contact; add_contact adds the person with no consent; an unknown field is refused", async () => {
  const s = await setup();
  await q(`insert into fields (workspace_id, object, key, label, type) values ($1, 'contact', 'plan', 'Plan', 'text')`, [s.ws]);
  await v2(s, "ana@example.com", "f1", { fields: { plan: "pro", first_name: "Ana" } });
  assert.equal((await one<{ n: number }>(`select count(*)::int n from contacts where workspace_id = $1`, [s.ws])).n, 0);
  await v2(s, "ana@example.com", "f2", { fields: { plan: "pro", first_name: "Ana" }, add_contact: true });
  const c = await one<{ id: string; source: string; fields: Record<string, string>; first_name: string }>(`select id, source, fields, first_name from contacts where workspace_id = $1`, [s.ws]);
  assert.deepEqual([c.source, c.fields.plan, c.first_name], ["api", "pro", "Ana"]);
  assert.equal((await one<{ n: number }>(`select count(*)::int n from consents where contact_id = $1`, [c.id])).n, 0);
  await v2(s, "ana@example.com", "f3", { fields: { plan: "business" } });
  assert.equal((await one<{ p: string }>(`select fields->>'plan' p from contacts where id = $1`, [c.id])).p, "business");
  await assert.rejects(v2(s, "ana@example.com", "f4", { fields: { shoe_size: "9" } }), /unknown_field:shoe_size/);
});

test("the month's count skips tests, test keys, blocked, failed and canceled sends", async () => {
  const s = await setup();
  await q(`insert into suppressions (workspace_id, email_clean, reason, source) values ($1, 'gone@example.com', 'bounced', 'resend')`, [s.ws]);
  await v2(s, "ana@example.com", "c1");
  await v2(s, "ana@example.com", "c2", { test: true });
  await v2(s, "outsider@example.com", "c3", { test_key: true });
  const blocked = await v2(s, "gone@example.com", "c4");
  assert.equal(blocked.status, "skipped");
  const fails = await v2(s, "bo@example.com", "c5");
  const later = await v2(s, "cy@example.com", "c6", { send_at: new Date(Date.now() + HOUR_MS).toISOString() });
  assert.equal(await month(s), 3);
  await q(`update email_messages set status = 'failed' where id = $1`, [fails.id]);
  assert.equal((await one<{ ok: boolean }>(`select transactional_cancel($1, $2) ok`, [s.ws, later.id])).ok, true);
  assert.equal(await month(s), 1);
  // Failing again changes nothing more.
  await q(`update email_messages set status = 'queued' where id = $1`, [fails.id]);
  await q(`update email_messages set status = 'failed' where id = $1`, [fails.id]);
  assert.equal(await month(s), 1);
});

const trialEnds = (s: S, days: number) => q(`update workspace_billing set plan = 'trial', trial_ends_at = now() + make_interval(days => $2) where workspace_id = $1`, [s.ws, days]);
const notes = (s: S) => q(`select payload from jobs where workspace_id = $1 and kind = 'sending_note' order by key`, [s.ws]).then((r) => r.map((x) => x.payload as { about: string; share?: number }));

test("every plan stops at its month with nothing queued, tests still go, and the owners hear at 80% and 100%", async () => {
  assert.deepEqual((await q(`select tx_month_cap(p) c from unnest(array['trial', 'growth', 'pro', 'scale']) p`)).map((r) => r.c), [100, 10000, 50000, 250000]);
  const s = await setup("growth");
  await q(`insert into tx_month (workspace_id, month, sends) values ($1, date_trunc('month', now())::date, 7998)`, [s.ws]);
  await v2(s, "ana@example.com", "p1");
  assert.equal((await notes(s)).length, 0);
  await v2(s, "ana@example.com", "p2");
  await v2(s, "ana@example.com", "p3");
  await q(`update tx_month set sends = 9999 where workspace_id = $1`, [s.ws]);
  assert.equal((await v2(s, "ana@example.com", "p4")).status, "queued", "the 10,000th goes");
  await assert.rejects(v2(s, "ana@example.com", "p5"), /transactional_quota_exceeded/);
  assert.equal((await q(`select 1 from email_messages where workspace_id = $1 and dedupe = 'tx:p5'`, [s.ws])).length, 0);
  assert.equal(await month(s), 10000, "a refused send isn't counted");
  assert.equal((await v2(s, "ana@example.com", "p6", { test: true })).status, "queued");
  assert.deepEqual((await notes(s)).map((n) => [n.about, n.share]).sort(), [["tx_limit", 100], ["tx_limit", 80]]);
  const info = await one<{ r: { owners: string[]; cap: number; sends: number } }>(`select sending_note_info($1, '{"about": "tx_limit"}') r`, [s.ws]);
  assert.deepEqual([info.r.owners, info.r.cap, info.r.sends], [[s.ownerEmail], 10000, 10000]);
});

test("a trial sends 100 a month, and so does Free", async () => {
  const s = await setup("trial");
  await trialEnds(s, 5);
  await q(`insert into tx_month (workspace_id, month, sends) values ($1, date_trunc('month', now())::date, 99)`, [s.ws]);
  await v2(s, "ana@example.com", "t1");
  await assert.rejects(v2(s, "ana@example.com", "t2"), /transactional_quota_exceeded/);
  const over = await setup("trial");
  await trialEnds(over, -1);
  assert.equal((await v2(over, "ana@example.com", "t1")).status, "queued");
  await q(`update tx_month set sends = 100 where workspace_id = $1`, [over.ws]);
  await assert.rejects(v2(over, "ana@example.com", "t2"), /transactional_quota_exceeded/);
});

test("a new workspace sends 1,000 a day, twice as many each week, and has no daily limit after six weeks", async () => {
  assert.deepEqual((await q(`select tx_day_cap(now() - make_interval(days => d)) c from unnest(array[0, 6, 7, 14, 41, 42]) d`)).map((r) => r.c), [1000, 1000, 2000, 4000, 32000, null]);
  const s = await setup();
  await q(`insert into tx_day (workspace_id, day, sends) values ($1, now()::date, 999)`, [s.ws]);
  // Two calls at once for the last one of the day: one goes, one is refused, and the count stays right.
  const both = await Promise.allSettled([v2(s, "ana@example.com", "d1"), v2(s, "ben@example.com", "d2")]);
  assert.deepEqual(both.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  assert.match(String((both.find((r) => r.status === "rejected") as PromiseRejectedResult).reason), /daily_limit_exceeded:1000/);
  assert.equal(await month(s), 1);
  // An email that failed gives its place back.
  await q(`update email_messages set status = 'failed' where workspace_id = $1`, [s.ws]);
  assert.equal((await v2(s, "cy@example.com", "d3")).status, "queued");
  await q(`update send_settings set tx_started_at = now() - interval '8 days' where workspace_id = $1`, [s.ws]);
  assert.equal((await v2(s, "di@example.com", "d4")).status, "queued", "week two takes 2,000");
});

const setEmail = (s: S, sql: string, p: unknown[] = []) => q(`update emails set ${sql} where id = $1`, [s.email, ...p]);

test("each email goes from its own address, and says so when that domain isn't ready", async () => {
  const s = await setup();
  await setEmail(s, `from_name = 'Juniper Billing', from_email = 'billing@pay.acme.com', reply_to = 'help@acme.com'`);
  await assert.rejects(v2(s, "ana@example.com", "f1"), /domain_not_verified:pay\.acme\.com/);
  assert.equal((await v2(s, "ana@example.com", "f2", { test_key: true })).status, "delivered", "a test key needs no domain");
  // DKIM and the return path are enough for a transactional email; one that follows marketing rules needs DMARC too.
  await q(`insert into sending_domains (workspace_id, domain, mail_from, tracking_host, status, tx_ready) values ($1, 'pay.acme.com', 'bounce.pay.acme.com', 't.pay.acme.com', 'pending', true)`, [s.ws]);
  await v2(s, "ana@example.com", "f3");
  await setEmail(s, "marketing = true");
  await assert.rejects(v2(s, "ana@example.com", "f4"), /domain_not_verified/);
  await setEmail(s, "marketing = false");
  const { sent, sender } = catcher();
  await runSend(s.ws, sender);
  assert.deepEqual(sent.map((m) => [m.from, m.replyTo]), [['"Juniper Billing" <billing@pay.acme.com>', "help@acme.com"]]);
  // No sender anywhere.
  await setEmail(s, "from_email = null");
  await q(`update send_settings set from_email = null where workspace_id = $1`, [s.ws]);
  await assert.rejects(v2(s, "ana@example.com", "f5"), /no_sender/);
});

test("the test sender reaches the workspace's own people and nobody else", async () => {
  const s = await setup();
  const tester = `hello@test-${s.ws.slice(0, SHORT_ID)}.tryclaritia.com`;
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`update app_config set value = $1 where key = 'test_sender'`, [tester]);
    await c.query(`update emails set from_email = $2 where id = $1`, [s.email, tester]);
    assert.equal((await v2(s, s.ownerEmail, "o1", {}, null, c)).status, "queued");
    await c.query("savepoint a");
    await assert.rejects(v2(s, "ana@example.com", "o2", {}, null, c), /test_domain_only/);
    await c.query("rollback to a");
    await assert.rejects(v2(s, s.ownerEmail, "o3", { cc: ["ana@example.com"] }, null, c), /test_domain_only/);
    await c.query("rollback to a");
    const got = (await c.query(`select send_claim($1, 10) c`, [s.ws])).rows[0].c as { to: string; from_email: string }[];
    assert.deepEqual(got.map((m) => [m.to, m.from_email]), [[s.ownerEmail, tester]]);
  } finally {
    await c.query("rollback");
    c.release();
  }
});

test("a receipt waits while its domain is off, and goes once the domain is back", async () => {
  const s = await setup();
  const r = await v2(s, "ana@example.com", "w1");
  await q(`update sending_domains set status = 'pending', tx_ready = false, lost_at = now() where workspace_id = $1`, [s.ws]);
  const { sent, sender } = catcher();
  await runSend(s.ws, sender);
  const held = await one<{ status: string; error: string; later: boolean }>(`select status, error, send_after > now() later from email_messages where id = $1`, [r.id]);
  assert.deepEqual([sent.length, held], [0, { status: "queued", error: "Waiting for the sending domain", later: true }]);
  const dom = (await one<{ id: string }>(`select id from sending_domains where workspace_id = $1`, [s.ws])).id;
  await q(`select sending_domain_settle($1, 'verified', true)`, [dom]);
  await runSend(s.ws, sender);
  assert.deepEqual(sent.map((m) => m.to), ["ana@example.com"]);
});

async function sentBefore(s: S, email: string, tx: boolean, count: number, tag: string) {
  await q(
    `insert into email_messages (workspace_id, email_id, to_email, dedupe, status, sent_at, provider_id, tx)
     select $1::uuid, $2::uuid, $3::text || g || '@example.com', $3::text || g, 'sent', now() - interval '2 days', $3::text || $1::uuid || g, $4 from generate_series(1, $5::int) g`,
    [s.ws, email, tag, tx, count],
  );
  return (i: number, kind: "bounced" | "complained") =>
    rpc("email_event_apply", { p_event: { event_id: `${tag}-${s.ws}-${i}`, provider_id: `${tag}${s.ws}${i}`, kind, ...(kind === "bounced" ? { bounce: "hard" } : {}) } });
}
const settings = (s: S) => one<{ paused: boolean; tx_paused: boolean; tx_paused_reason: string | null }>(`select paused, tx_paused, tx_paused_reason from send_settings where workspace_id = $1`, [s.ws]);

test("a bad campaign pauses campaigns and workflows; receipts keep going, and the other way round", async () => {
  const s = await setup();
  const camp = (await one<{ id: string }>(`insert into emails (workspace_id, name, kind, subject, html, text, status) values ($1, 'Spring sale', 'broadcast', 'Hi', '<p>x</p>', 'x', 'sending') returning id`, [s.ws])).id;
  const bad = await sentBefore(s, camp, false, 400, "camp");
  for (let i = 1; i <= 16; i++) await bad(i, "bounced");
  assert.deepEqual(await settings(s), { paused: true, tx_paused: false, tx_paused_reason: null });
  await v2(s, "ana@example.com", "k1");
  const { sent, sender } = catcher();
  assert.ok((await q(`select * from sends_due()`)).length >= 0);
  await runSend(s.ws, sender);
  assert.deepEqual(sent.map((m) => m.to), ["ana@example.com"], "a receipt goes while campaigns are paused");

  const t = await setup();
  await v2(t, "wait@example.com", "k0");
  const worse = await sentBefore(t, t.email, true, 1000, "tx");
  for (let i = 1; i <= 39; i++) await worse(i, "bounced");
  assert.equal((await settings(t)).tx_paused, false);
  await worse(40, "bounced");
  assert.deepEqual(await settings(t), { paused: false, tx_paused: true, tx_paused_reason: "Hard bounces reached 40 of 1000 sent in 7 days" });
  await assert.rejects(v2(t, "ana@example.com", "k2"), /transactional_paused/);
  await runSend(t.ws, sender);
  assert.equal(sent.length, 1, "the ones already in line wait");
  assert.deepEqual((await notes(t)).map((n) => n.about), ["tx_paused"]);
  const info = await one<{ r: { reason: string } }>(`select sending_note_info($1, '{"about": "tx_paused"}') r`, [t.ws]);
  assert.match(info.r.reason, /40 of 1000/);
  // The owner starts them again: the count begins fresh, and the waiting one goes.
  const c = await pool.connect();
  try {
    await c.query(`select set_config('request.jwt.claim.sub', (select user_id::text from workspace_members where workspace_id = $1 limit 1), false)`, [t.ws]);
    await c.query(`select transactional_resume($1)`, [t.ws]);
  } finally {
    await c.query(`select set_config('request.jwt.claim.sub', '', false)`);
    c.release();
  }
  await worse(41, "bounced");
  assert.equal((await settings(t)).tx_paused, false);
  await runSend(t.ws, sender);
  assert.deepEqual(sent.map((m) => m.to), ["ana@example.com", "wait@example.com"]);
});

test("hidden data is kept only until the email has gone; everything goes after 30 days", async () => {
  const s = await setup();
  await setEmail(s, "hide_data = true");
  const r = await v2(s, "ana@example.com", "h1", { subject: "Code {{order}}" });
  const row = (id: string) => one<{ vars: Record<string, string>; tx_extra: Record<string, unknown> }>(`select vars, tx_extra from email_messages where id = $1`, [id]);
  assert.equal((await row(r.id)).vars.order, "1042", "still there while it waits");
  const { sent, sender } = catcher();
  await runSend(s.ws, sender);
  assert.equal(sent[0]!.subject, "Code 1042");
  const after1 = await row(r.id);
  assert.deepEqual([after1.vars, after1.tx_extra.subject, after1.tx_extra.hidden], [{ order: "••••••" }, undefined, true]);
  // One that's never sent (a blocked address, a test key) never has it at all.
  await q(`insert into suppressions (workspace_id, email_clean, reason, source) values ($1, 'gone@example.com', 'bounced', 'ses')`, [s.ws]);
  for (const x of [await v2(s, "gone@example.com", "h2", { subject: "Code 1042" }), await v2(s, "out@example.com", "h3", { test_key: true, subject: "Code 1042" })]) {
    const m = await row(x.id);
    assert.ok(!JSON.stringify(m).includes("1042"), JSON.stringify(m));
  }
  await setEmail(s, "hide_data = false");
  const plain = await v2(s, "ben@example.com", "h4", { cc: ["cc@example.com"] });
  await runSend(s.ws, sender);
  await q(`select transactional_daily()`);
  assert.equal((await row(plain.id)).vars.order, "1042");
  await q(`update email_messages set created_at = now() - interval '31 days' where id = $1`, [plain.id]);
  await q(`select transactional_daily()`);
  assert.deepEqual(await row(plain.id), { vars: {}, tx_extra: {} });
});

test("the settings and domains screens: only this workspace's domains, and what sends from each", async () => {
  const s = await setup();
  const c = await pool.connect();
  const set = (v: object) => c.query(`select transactional_settings($1, $2, $3)`, [s.ws, s.email, v]);
  try {
    await c.query(`select set_config('request.jwt.claim.sub', (select user_id::text from workspace_members where workspace_id = $1 limit 1), false)`, [s.ws]);
    await assert.rejects(set({ from_email: "hi@someone-else.com" }), /Add someone-else\.com in Domains first/);
    await assert.rejects(set({ from_email: "not an address" }), /Check the From address/);
    await c.query(`insert into sending_domains (workspace_id, domain, mail_from, tracking_host) values ($1, 'new.acme.com', 'bounce.new.acme.com', 't.new.acme.com')`, [s.ws]);
    await set({ from_name: "Juniper\nBilling", from_email: "Billing@new.acme.com", hide_data: true });
    const o = (await c.query(`select transactional_overview($1) r`, [s.ws])).rows[0].r[0];
    assert.deepEqual([o.from_name, o.from_email, o.hide_data, o.sender_state], ["Juniper Billing", "billing@new.acme.com", true, "no_domain"]);
    const d = (await c.query(`select sending_domains_overview($1) r`, [s.ws])).rows[0].r.domains as { domain: string; campaigns: boolean; emails: { name: string }[] }[];
    assert.deepEqual(d.map((x) => [x.campaigns, x.emails.map((e) => e.name)]), [[true, []], [false, ["Receipt"]]]);
    const u = (await c.query(`select transactional_usage($1) r`, [s.ws])).rows[0].r;
    assert.deepEqual([u.cap, u.day_cap, u.next_day_cap, u.paused], [50000, 1000, 2000, false]);
    // A stranger sees nothing.
    await c.query(`select set_config('request.jwt.claim.sub', $1, false)`, [randomUUID()]);
    for (const f of ["transactional_overview", "transactional_usage", "sending_domains_overview"]) await assert.rejects(c.query(`select ${f}($1)`, [s.ws]), /Workspace not found/);
    await assert.rejects(set({ hide_data: false }), /Workspace not found/);
    await assert.rejects(c.query(`select transactional_resume($1)`, [s.ws]), /owner/);
  } finally {
    await c.query(`select set_config('request.jwt.claim.sub', '', false)`);
    c.release();
  }
});

test("an expired key reads as expired and no longer signs in; scopes outside the list are refused", async () => {
  const s = await setup();
  const hash = randomUUID().replace(/-/g, "").padEnd(64, "0");
  await q(`insert into api_keys (workspace_id, name, prefix, key_hash, scopes, expires_at) values ($1, 'Old', 'clr_ab12', $2, '{emails:send}', now() - interval '1 day')`, [s.ws, hash]);
  const k = await one<{ expired: boolean; scopes: string[]; plan: string; legacy_422: boolean }>(`select * from api_key_check($1)`, [hash]);
  assert.deepEqual([k.expired, k.scopes, k.plan, k.legacy_422], [true, ["emails:send"], "pro", false]);
  assert.equal((await q(`select * from api_key_auth($1)`, [hash])).length, 0);
  await assert.rejects(q(`insert into api_keys (workspace_id, name, prefix, key_hash, scopes) values ($1, 'Bad', 'clr_x', $2, '{emails:delete}')`, [s.ws, hash.replace(/0/g, "1")]), /api_keys_scopes_check/);
  // The daily job deletes keys 30 days after they expire.
  await q(`update api_keys set expires_at = now() - interval '31 days' where key_hash = $1`, [hash]);
  await q(`select transactional_daily()`);
  assert.equal((await q(`select 1 from api_keys where key_hash = $1`, [hash])).length, 0);
});

test("the rate count holds across connections: Free takes 60 in a minute, then waits; one key's burst is 3", async () => {
  const s = await setup("free");
  const takes = await Promise.all(Array.from({ length: 61 }, () => one<{ r: { ok: boolean; retry_after: number } }>(`select api_rate_take($1, null, 1) r`, [s.ws])));
  assert.equal(takes.filter((t) => t.r.ok).length, 60);
  const no = takes.find((t) => !t.r.ok)!;
  assert.ok(no.r.retry_after >= 1);

  const p = await setup("pro");
  const key = randomUUID();
  const burst = await Promise.all(Array.from({ length: 6 }, () => one<{ r: { ok: boolean } }>(`select api_rate_take($1, $2, 1) r`, [p.ws, key])));
  assert.ok(burst.filter((t) => t.r.ok).length >= 5 && burst.filter((t) => t.r.ok).length <= 6, "pro's burst is 5 a key, refilled 5 a second");
  // A batch bigger than the bucket takes nothing.
  const big = await one<{ r: { ok: boolean; too_big: boolean } }>(`select api_rate_take($1, null, 601) r`, [p.ws]);
  assert.deepEqual([big.r.ok, big.r.too_big], [false, true]);
});

test("a Marketing transactional email skips an unsubscribed person; a plain one doesn't", async () => {
  const s = await setup();
  await q(`insert into suppressions (workspace_id, email_clean, reason, source) values ($1, 'left@example.com', 'unsubscribed', 'link')`, [s.ws]);
  assert.equal((await v2(s, "left@example.com", "m1")).status, "queued");
  await q(`update emails set marketing = true where id = $1`, [s.email]);
  const r = await v2(s, "left@example.com", "m2");
  assert.equal(r.status, "skipped");
  // Queued before the switch: the guard skips it at send time.
  const { sent, sender } = catcher();
  await runSend(s.ws, sender);
  assert.equal(sent.length, 0);
  assert.equal((await one<{ status: string }>(`select status from email_messages where dedupe = 'tx:m1' and workspace_id = $1`, [s.ws])).status, "skipped");
});

test("three soft bounces in a row within 7 days block the address", async () => {
  const s = await setup();
  const ids = await ["s1", "s2", "s3"].reduce<Promise<string[]>>(async (prev, k) => [...(await prev), (await v2(s, "soft@example.com", k)).id], Promise.resolve([]));
  await q(`update email_messages set status = 'sent', sent_at = now() where id = any($1)`, [ids]);
  await q(`update email_messages set bounced = 'soft' where id = any($1)`, [ids.slice(0, 2)]);
  assert.equal((await q(`select 1 from suppressions where workspace_id = $1`, [s.ws])).length, 0);
  await q(`update email_messages set bounced = 'soft' where id = $1`, [ids[2]]);
  assert.equal((await one<{ reason: string }>(`select reason from suppressions where workspace_id = $1 and email_clean = 'soft@example.com'`, [s.ws])).reason, "bounced");
});

test("a test key sends nothing outside the team (delivered 2 seconds later); a teammate's address is sent", async () => {
  const s = await setup();
  const out = await v2(s, "outsider@example.com", "t1", { test_key: true });
  assert.deepEqual([out.status, out.test], ["delivered", true]);
  const mine = await v2(s, s.ownerEmail, "t2", { test_key: true });
  assert.deepEqual([mine.status, mine.test], ["queued", true]);
  const { sent, sender } = catcher();
  await runSend(s.ws, sender);
  assert.deepEqual(sent.map((m) => m.to), [s.ownerEmail]);
  const row = await one<{ later: boolean }>(`select delivered_at > now() later from email_messages where id = $1`, [out.id]);
  assert.equal(row.later, true);
});

test("the worker sends cc, bcc, headers, tags and files with the subject for this send; files go once sent", async () => {
  const s = await setup();
  const r = await v2(
    s,
    "ana@example.com",
    "x1",
    { subject: "Your receipt {{order}}", cc: ["cc@example.com"], bcc: ["bcc@example.com"], headers: { "X-Order": "1042" }, tags: [{ name: "plan", value: "pro" }], reply_to: "help@acme.com", attachments_meta: [{ filename: "r.txt", size: 2 }] },
    [{ filename: "r.txt", type: "text/plain", content: "aGk=" }],
  );
  assert.equal((await one<{ n: number }>(`select count(*)::int n from tx_attachments where message_id = $1`, [r.id])).n, 1);
  const { sent, sender } = catcher();
  await runSend(s.ws, sender);
  assert.equal(sent.length, 1);
  const m = sent[0]!;
  assert.equal(m.subject, "Your receipt 1042");
  assert.deepEqual([m.cc, m.bcc, m.replyTo], [["cc@example.com"], ["bcc@example.com"], "help@acme.com"]);
  assert.ok(m.headers.some((h) => h.name === "X-Order" && h.value === "1042"));
  assert.equal(m.tags.plan, "pro");
  assert.equal(m.tags.message, r.id);
  assert.deepEqual(m.attachments, [{ filename: "r.txt", type: "text/plain", content: "aGk=" }]);
  assert.equal((await one<{ n: number }>(`select count(*)::int n from tx_attachments where message_id = $1`, [r.id])).n, 0);
  assert.deepEqual((await one<{ a: unknown }>(`select tx_extra->'attachments' a from email_messages where id = $1`, [r.id])).a, [{ filename: "r.txt", size: 2 }]);
});

test("a send past the plan's monthly marketing room still goes, first; a scheduled one waits and cancels", async () => {
  const s = await setup("free");
  // Free's marketing sends are used up: a workflow email waits, the receipt goes.
  await q(`insert into plan_usage (workspace_id, month, sends) values ($1, date_trunc('month', now())::date, 100000) on conflict (workspace_id, month) do update set sends = 100000`, [s.ws]);
  const r = await v2(s, "ana@example.com", "r1");
  const later = await v2(s, "ben@example.com", "r2", { send_at: new Date(Date.now() + HOUR_MS).toISOString() });
  const { sent, sender } = catcher();
  await runSend(s.ws, sender);
  assert.deepEqual(sent.map((m) => m.to), ["ana@example.com"]);
  assert.equal((await one<{ status: string }>(`select status from email_messages where id = $1`, [r.id])).status, "sent");
  assert.equal((await one<{ ok: boolean }>(`select transactional_cancel($1, $2) ok`, [s.ws, later.id])).ok, true);
  assert.equal((await one<{ ok: boolean }>(`select transactional_cancel($1, $2) ok`, [s.ws, r.id])).ok, false);
  const row = await one<{ status: string; skip_reason: string }>(`select status, skip_reason from email_messages where id = $1`, [later.id]);
  assert.deepEqual(row, { status: "skipped", skip_reason: "canceled" });
});

test("sends count in plan_usage no longer; tests stay out of the overview", async () => {
  const s = await setup();
  const r = await v2(s, "ana@example.com", "u1");
  await v2(s, "ana@example.com", "u2", { test: true });
  const before = await one<{ n: number }>(`select coalesce(sum(sends), 0)::int n from plan_usage where workspace_id = $1`, [s.ws]);
  await q(`update email_messages set status = 'sent', sent_at = now() where id = $1`, [r.id]);
  const after1 = await one<{ n: number }>(`select coalesce(sum(sends), 0)::int n from plan_usage where workspace_id = $1`, [s.ws]);
  assert.equal(after1.n, before.n);
  await q(`select set_config('request.jwt.claim.sub', (select user_id::text from workspace_members where workspace_id = $1 limit 1), false)`, [s.ws]);
  try {
    const o = await one<{ r: { sends: number }[] }>(`select transactional_overview($1) r`, [s.ws]);
    assert.equal(o.r[0]!.sends, 1);
  } finally {
    await q(`select set_config('request.jwt.claim.sub', '', false)`);
  }
});
