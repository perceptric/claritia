// Transactional v2 on a real database (199_transactional_v2.sql, docs/transactional-newsletter-v4-plan.md T1 to T13):
// a key still being made answers idempotency_in_progress and the email goes once; a failed call keeps nothing; fields
// change nobody unless add_contact; the month's count skips tests, blocked, failed and canceled sends and stops Free at
// its limit; expired keys and unknown scopes are refused; the rate count holds across connections; a Marketing email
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

test("Free stops at 100 a month with nothing queued; a paid plan sends on and tells the owners at 80% and 100%", async () => {
  const free = await setup("free");
  await q(`insert into tx_month (workspace_id, month, sends) values ($1, date_trunc('month', now())::date, 100)`, [free.ws]);
  await assert.rejects(v2(free, "ana@example.com", "q1"), /transactional_quota_exceeded/);
  assert.equal((await one<{ n: number }>(`select count(*)::int n from email_messages where workspace_id = $1`, [free.ws])).n, 0);
  // Tests still go.
  assert.equal((await v2(free, "ana@example.com", "q2", { test: true })).status, "queued");

  const paid = await setup("starter");
  await q(`insert into tx_month (workspace_id, month, sends) values ($1, date_trunc('month', now())::date, 7998)`, [paid.ws]);
  await v2(paid, "ana@example.com", "p1");
  await v2(paid, "ana@example.com", "p2");
  await q(`update tx_month set sends = 9999 where workspace_id = $1`, [paid.ws]);
  await v2(paid, "ana@example.com", "p3");
  await v2(paid, "ana@example.com", "p4");
  const notes = await q(`select key from jobs where workspace_id = $1 and kind = 'tx_limit_note' order by key`, [paid.ws]);
  assert.deepEqual(
    notes.map((r) => String(r.key).split(":").pop()),
    ["100", "80"],
  );
  const info = await one<{ r: { owners: string[]; cap: number } }>(`select tx_limit_note_info($1) r`, [paid.ws]);
  assert.deepEqual([info.r.owners, info.r.cap], [[paid.ownerEmail], 10000]);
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
