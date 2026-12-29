// Sending on a real database with the real worker jobs and fake providers (261_sending_fixes.sql): each test is one way
// the December 2026 audit made sending lose, hold up or repeat something.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";
import { SendError, type Outgoing } from "../../src/lib/email/provider.ts";
import { resendClient } from "../../src/lib/email/resend.ts";
import { runJob, type Job, type Rpc } from "../../src/lib/jobs.ts";
import { viaMailbox } from "../../src/lib/mailbox/server.ts";
import { seal } from "../../src/lib/seal.ts";
import { deliver } from "../../worker-intel/jobs/deliver.ts";
import { send, type Sender } from "../../worker-intel/jobs/email.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
process.env.SECRETS_KEY ??= "s".repeat(40);
process.env.GOOGLE_CLIENT_ID ??= "g";
process.env.GOOGLE_CLIENT_SECRET ??= "g";
const pool = new pg.Pool({ connectionString: url, max: 6 });
const rpc = pgRpc(pool);
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
const one = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await q(sql, p))[0] as T;
after(() => pool.end());

const domain = (ws: string, d: string, days: number) =>
  q(`insert into sending_domains (workspace_id, domain, mail_from, tracking_host, status, verified_at) values ($1, $2, $3, $4, 'verified', now() - make_interval(days => $5))`, [ws, d, `b.${d}`, `t.${d}`, days]);
async function setup(people = 0) {
  const [ws, user] = [randomUUID(), randomUUID()];
  const tag = ws.slice(0, 8);
  await q(`insert into workspaces (id, name) values ($1, 'Fixes')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [user, `${user}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, user]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'scale')`, [ws]);
  await domain(ws, `w${tag}.com`, 90);
  await q(`insert into send_settings (workspace_id, from_name, from_email, address, quiet_start, quiet_end) values ($1, 'F', $2, '14 Elm St', 0, 0)`, [ws, `news@w${tag}.com`]);
  await q(`insert into contacts (workspace_id, email, email_clean, country) select $1, 'p' || g || '@' || $2, 'p' || g || '@' || $2, 'US' from generate_series(1, $3) g`, [ws, `${tag}.io`, people]);
  return { ws, user, tag };
}
type S = Awaited<ReturnType<typeof setup>>;
const go = (s: S, id: string, o: object = {}) => q(`select email_campaign_send($1, $2, $3, $4)`, [s.ws, s.user, id, { subject: "S", html: "<p>Hi</p>", text: "Hi", links: [], lists: [], everyone: true, ...o }]);
async function campaign(s: S, o: object = {}) {
  const { id } = await one<{ id: string }>(`insert into emails (workspace_id, name, kind, subject, html, text, status) values ($1, 'S', 'broadcast', '', '', '', 'draft') returning id`, [s.ws]);
  await go(s, id, o);
  return id;
}
const code = async (s: S) => (await one<{ id: string }>(`insert into emails (workspace_id, name, kind, subject, html, text, status, marketing) values ($1, 'code', 'transactional', 'Code', '<p>1</p>', '1', 'sent', false) returning id`, [s.ws])).id;
const put = async (s: S, email: string, opts: object = {}, files: object[] | null = null) =>
  (await one<{ r: { id: string } }>(`select transactional_send_v2($1, $2, 'a@b.co', '{}', null, null, $3, $4) r`, [s.ws, email, opts, files && JSON.stringify(files)])).r.id;
const counts = async (email: string) => Object.fromEntries((await q(`select status, count(*)::int n from email_messages where email_id = $1 group by 1`, [email])).map((r) => [r.status, r.n]));
const row = (id: string) => one<{ status: string; provider_id: string | null; error: string | null }>(`select status, provider_id, error from email_messages where id = $1`, [id]);
const blocked = async (ws: string) => (await q(`select email_clean e, reason r from suppressions where workspace_id = $1 order by 1`, [ws])).map((x) => `${x.e} ${x.r}`);
const event = async (e: object) => (await one<{ r: string }>(`select email_event_apply($1) r`, [{ event_id: randomUUID(), ...e }])).r;
function inbox() {
  const sent: Outgoing[] = [];
  const sender: Sender = { send: async (m) => `p-${randomUUID()}-${sent.push(m)}` };
  return { sent, sender };
}
const run = (ws: string, sender: Sender, o: { roundMs?: number; priority?: number; fetcher?: typeof fetch } = {}) =>
  send(rpc, { sender, base: "https://a.test", secret: "s".repeat(40), roundMs: 5_000, sleep: async () => {}, ...o })(
    { id: randomUUID(), workspace_id: ws, kind: "send", key: ws, payload: {}, attempts: 1, max_attempts: 3, priority: o.priority ?? 1 },
    new AbortController().signal,
  );
async function as(user: string, sql: string, p: unknown[]) {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [user, JSON.stringify({ sub: user, role: "authenticated" })]);
    const r = await c.query(sql, p);
    await c.query("commit");
    return r.rows;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}
const sendJob = (ws: string) => one<{ priority: number; payload: object }>(`select priority, payload from jobs where workspace_id = $1 and kind = 'send' and status = 'queued'`, [ws]);

test("a complaint or hard bounce blocks the person when the send had no clear answer (19)", async () => {
  for (const [kind, reason] of [["complained", "complained"], ["bounced", "bounced"]]) {
    const s = await setup(3);
    const c = await campaign(s);
    const none = () => Promise.reject(new SendError("no answer", { unknown: true }));
    await run(s.ws, { send: none, batch: none });
    assert.deepEqual(await counts(c), { unknown: 3 });
    const m = await one<{ id: string; to_email: string }>(`select id, to_email from email_messages where email_id = $1 limit 1`, [c]);
    assert.equal(await event({ kind, provider_id: `re-${m.id}`, message_id: m.id }), "ok");
    assert.deepEqual([(await row(m.id)).status, (await row(m.id)).provider_id, await blocked(s.ws)], [kind, `re-${m.id}`, [`${m.to_email} ${reason}`]]);
    const next = inbox();
    await campaign(s);
    await run(s.ws, next.sender);
    assert.equal(next.sent.length, 2);
    assert.ok(!next.sent.some((x) => x.to === m.to_email), "never emailed again");
  }
});

test("a bounce while the email waits for its next try blocks the person, and the try isn't made (19)", async () => {
  const s = await setup(1);
  const c = await campaign(s);
  await run(s.ws, { send: () => Promise.reject(new SendError("timeout", { unknown: true })) });
  assert.deepEqual(await counts(c), { queued: 1 });
  const m = await one<{ id: string }>(`select id from email_messages where email_id = $1`, [c]);
  assert.equal(await event({ kind: "bounced", bounce: "hard", provider_id: `re-${m.id}`, message_id: m.id }), "ok");
  await q(`update email_messages set send_after = now() where id = $1`, [m.id]);
  const o = inbox();
  await run(s.ws, o.sender);
  assert.deepEqual([o.sent.length, (await row(m.id)).status, (await blocked(s.ws)).length], [0, "bounced", 1]);
});

test("a complaint about the other copy of an email that went twice still blocks the person (19)", async () => {
  const s = await setup();
  const id = await put(s, await code(s), { retry_unclear: true });
  await run(s.ws, inbox().sender);
  const before = await row(id);
  assert.equal(await event({ kind: "delivered", provider_id: "first", message_id: id }), "unknown_message");
  assert.equal(await event({ kind: "bounced", bounce: "hard", provider_id: `first-${id}`, message_id: id }), "ok");
  assert.deepEqual(await row(id), before, "the email keeps its own answer");
  assert.deepEqual(await blocked(s.ws), ["a@b.co bounced"]);
  assert.equal(await event({ kind: "complained", provider_id: `first-${id}`, message_id: id }), "ok");
  assert.deepEqual(await blocked(s.ws), ["a@b.co complained"]);
});

test("an odd address sent from a mailbox takes nobody else's email with it (18)", async () => {
  const s = await setup();
  await q(`select mailbox_connect($1, $2, 'gmail', 'me@acme.com', $3)`, [s.ws, s.user, seal(JSON.stringify({ access: "t", refresh: "r", expiresAt: Date.now() + 3_600_000 }))]);
  const { id: e } = await one<{ id: string }>(`insert into emails (workspace_id, name, kind, subject, html, text, marketing) values ($1, 'E', 'journey', 'Hi', '<p>x</p>', 'x', false) returning id`, [s.ws]);
  for (const a of ["ana,smith@lead.io", "bo@lead.io", "cy@lead.io"]) {
    const { id } = await one<{ id: string }>(`insert into contacts (workspace_id, email, email_clean) values ($1, $2, $2) returning id`, [s.ws, a]);
    await q(`insert into email_messages (workspace_id, email_id, contact_id, to_email, dedupe, sender_user) values ($1, $2, $3, $4, $4, $5)`, [s.ws, e, id, a, a.startsWith("ana") ? s.user : null]);
  }
  const o = inbox();
  await run(s.ws, { send: async (m, k) => (m.to.includes(",") ? Promise.reject(new SendError("Bad address", { status: 422, invalid: true })) : o.sender.send(m, k)) }, { fetcher: (async () => assert.fail("nothing goes from the mailbox")) as never });
  assert.deepEqual([o.sent.map((m) => m.to).sort(), await counts(e)], [["bo@lead.io", "cy@lead.io"], { failed: 1, sent: 2 }]);
});

test("a sign-in code takes the urgent lane, and campaigns never hold its loop (20)", async () => {
  const s = await setup(60);
  const c = await campaign(s);
  assert.equal((await sendJob(s.ws)).priority, 1);
  await q(`delete from jobs where workspace_id = $1`, [s.ws]);
  await put(s, await code(s));
  assert.equal((await sendJob(s.ws)).priority, 0);
  await q(`delete from jobs where workspace_id = $1`, [s.ws]);
  await q(`select sends_due()`);
  assert.equal((await sendJob(s.ws)).priority, 0, "a scheduled one or another try too");
  await q(`delete from jobs where workspace_id = $1`, [s.ws]);
  const o = inbox();
  await run(s.ws, o.sender, { priority: 0 });
  assert.equal(o.sent[0]!.to, "a@b.co");
  assert.ok(((await counts(c)).queued ?? 0) >= 30, "the campaign's rest is left");
  assert.ok((await sendJob(s.ws)).priority > 0, "out of the urgent lane");
});

test("Cancel waits for a round being claimed, and then refuses: nobody is emailed twice (46)", async () => {
  const s = await setup(20);
  const c = await campaign(s);
  const a = await pool.connect();
  await a.query("begin");
  await a.query(`select send_claim($1, 14)`, [s.ws]);
  const cancel = as(s.user, `select email_campaign_cancel($1, $2)`, [s.ws, c]);
  const refused = assert.rejects(cancel, /already went/);
  await new Promise((r) => setTimeout(r, 200));
  await a.query("commit");
  a.release();
  await refused;
  assert.deepEqual(await counts(c), { queued: 6, sending: 14 });
  const other = await campaign(s);
  assert.equal((await as(s.user, `select email_campaign_cancel($1, $2) ok`, [s.ws, other]))[0]!.ok, true, "before any goes, as ever");
});

test("retry_unclear is kept when a worker stops mid-send, whoever notices first (47)", async () => {
  const s = await setup();
  const e = await code(s);
  const [again, plain] = [await put(s, e, { retry_unclear: true }), await put(s, e)];
  await q(`select send_claim($1)`, [s.ws]);
  await q(`update email_messages set claimed_at = now() - interval '11 minutes' where workspace_id = $1`, [s.ws]);
  await q(`delete from jobs where workspace_id = $1`, [s.ws]);
  await q(`select sends_due()`);
  assert.equal((await sendJob(s.ws)).priority, 0);
  const o = inbox();
  await run(s.ws, o.sender);
  assert.deepEqual([o.sent.length, (await row(again)).status, (await row(plain)).status], [1, "sent", "unknown"]);
});

test("a new domain over its daily limit doesn't hold up an older domain's campaign, nor do people who are skipped (48)", async () => {
  const s = await setup(700);
  await domain(s.ws, `new${s.tag}.com`, 0);
  const slow = await campaign(s, { from_email: `a@new${s.tag}.com` });
  await q(`update email_messages set send_after = now() - interval '1 hour' where email_id = $1`, [slow]);
  await q(`update email_messages set status = 'sent', sent_at = now() where id in (select id from email_messages where email_id = $1 limit 500)`, [slow]);
  await q(`insert into suppressions (workspace_id, email_clean, reason, source) select $1, 'p' || g || '@' || $2, 'unsubscribed', 'link' from generate_series(1, 100) g`, [s.ws, `${s.tag}.io`]);
  const { id: old } = await one<{ id: string }>(`insert into emails (workspace_id, name, kind, subject, html, text, status, marketing) values ($1, 'old', 'broadcast', 'S', '<p>x</p>', 'x', 'sending', true) returning id`, [s.ws]);
  await q(`insert into email_messages (workspace_id, email_id, contact_id, to_email, dedupe, send_after) select $1, $2, id, email_clean, 'old:' || id, now() - make_interval(secs => case when split_part(email_clean, '@', 1) in (select 'p' || g from generate_series(1, 100) g) then 60 else 1 end) from contacts where workspace_id = $1`, [s.ws, old]);
  const batch = (await one<{ c: { email_id: string }[] }>(`select send_claim($1, 14) c`, [s.ws])).c;
  assert.deepEqual([batch.length, new Set(batch.map((m) => m.email_id))], [14, new Set([old])], "one round is enough to reach it");
  assert.equal((await one<{ n: number }>(`select count(*)::int n from email_messages where email_id = $1 and status = 'queued' and send_after <= now()`, [slow])).n, 0, "the other waits whole");
});

test("Resume starts the count again; new bounces still pause (49)", async () => {
  const s = await setup(520);
  const c = await campaign(s);
  await q(`update email_messages set status = 'sent', sent_at = now() - interval '2 days', provider_id = id::text where email_id = $1`, [c]);
  const ids = (await q(`select id from email_messages where email_id = $1 limit 60`, [c])).map((r) => r.id as string);
  const bounce = async (from: number, to: number) => {
    for (const id of ids.slice(from, to)) await event({ kind: "bounced", bounce: "hard", provider_id: id });
  };
  const paused = async () => (await one<{ paused: boolean }>(`select paused from send_settings where workspace_id = $1`, [s.ws])).paused;
  await bounce(0, 21);
  assert.equal(await paused(), true);
  await as(s.user, `select send_resume($1)`, [s.ws]);
  await bounce(21, 22);
  assert.equal(await paused(), false);
  await q(`update email_messages set sent_at = now() where email_id = $1`, [c]);
  await bounce(22, 60);
  assert.equal(await paused(), true, "bounces after it count");
});

test("a finished email held for weeks goes out whole; one whose content is gone isn't sent (51)", async () => {
  const s = await setup();
  const own = (await one<{ r: string | { id: string } }>(`select transactional_own($1, 'receipts') r`, [s.ws])).r;
  const email = typeof own === "string" ? own : own.id;
  const opts = { subject: "Receipt 42", body: { html: "<p>You paid $42</p>", text: "You paid $42" } };
  const [kept, lost] = [await put(s, email, opts, [{ filename: "r.pdf", type: "application/pdf", content: "aGk=" }]), await put(s, email, opts)];
  await q(`delete from tx_bodies where message_id = $1`, [lost]);
  await q(`update email_messages set created_at = now() - interval '40 days' where id = $1`, [kept]);
  for (const t of ["tx_bodies", "tx_attachments"]) await q(`update ${t} set created_at = now() - interval '40 days' where message_id = $1`, [kept]);
  await q(`select transactional_daily()`);
  const o = inbox();
  await run(s.ws, o.sender);
  assert.deepEqual(o.sent.map((m) => [m.subject, m.text, m.attachments?.length]), [["Receipt 42", "You paid $42", 1]]);
  assert.deepEqual([(await row(kept)).status, (await row(lost)).status], ["sent", "failed"]);
  assert.equal((await q(`select 1 from tx_bodies where message_id = $1`, [kept])).length, 0, "and then its content goes");
});

test("a refused provider key makes mail wait, and tells whoever runs the server (52)", async () => {
  const s = await setup(30);
  const c = await campaign(s);
  let calls = 0;
  const cl = resendClient({ apiKey: "x", fetchFn: (async () => (calls++, Response.json({ name: "invalid_api_key", message: "API key is invalid" }, { status: 401 }))) as never });
  await run(s.ws, { send: cl.send, batch: cl.batch });
  assert.deepEqual([calls, await counts(c)], [1, { queued: 30 }]);
  assert.ok((await one<{ n: number }>(`select count(*)::int n from ops_failures where kind = 'sending' and name like 'Resend refused%'`)).n);
  assert.equal((await q(`select 1 from email_messages where email_id = $1 and send_after > now() + interval '4 minutes'`, [c])).length, 14);
  await q(`update email_messages set send_after = now() where email_id = $1`, [c]);
  const o = inbox();
  await run(s.ws, o.sender);
  assert.equal(o.sent.length, 30, "all go once the key works");
});

test("the limit per person counts emails claimed together: one goes, the rest are decided after (97)", async () => {
  const s = await setup(2);
  await q(`update send_settings set cap_count = 1 where workspace_id = $1`, [s.ws]);
  for (let i = 0; i < 3; i++) await campaign(s);
  const o = inbox();
  await run(s.ws, o.sender);
  assert.equal(o.sent.length, 2, "one each");
  await q(`update email_messages set send_after = now() where workspace_id = $1 and status = 'queued'`, [s.ws]);
  await run(s.ws, o.sender);
  assert.deepEqual([o.sent.length, (await q(`select 1 from email_messages where workspace_id = $1 and skip_reason = 'cap'`, [s.ws])).length], [2, 4]);
});

test("flaky: a form delivery whose ending can't be saved is tried again once its lease is over (50)", async () => {
  const s = await setup();
  const { id: form } = await one<{ id: string }>(`insert into forms (workspace_id, name) values ($1, 'F') returning id`, [s.ws]);
  const { id: sub } = await one<{ id: string }>(`insert into submissions (workspace_id, form_id, form_version, values, idem_key) values ($1, $2, 1, '{"a":"b"}', $3) returning id`, [s.ws, form, randomUUID()]);
  const { id: dest } = await one<{ id: string }>(`insert into form_destinations (workspace_id, form_id, kind, name) values ($1, $2, 'webhook', 'Hook') returning id`, [s.ws, form]);
  await q(`insert into form_destination_secrets (destination_id, sealed) values ($1, $2)`, [dest, seal(JSON.stringify({ url: "https://hook.example/x" }))]);
  const { id } = await one<{ id: string }>(`insert into deliveries (workspace_id, submission_id, destination_id, status) values ($1, $2, $3, 'queued') returning id`, [s.ws, sub, dest]);
  await q(`select enqueue_job($1, 'deliver', $2, $3, 0, 6)`, [s.ws, id, { delivery_id: id }]);
  let down = 3;
  let posts = 0;
  const flaky: Rpc = async (fn, a) => (fn === "delivery_finish" && down-- > 0 ? { data: null, error: { message: "connection terminated" } } : rpc(fn, a));
  const h = deliver(pool, flaky, { fetcher: (async () => new Response("", { status: posts++ ? 200 : 503 })) as never, resolve: (async () => [{ address: "93.184.216.34", family: 4 }]) as never });
  const step = async () => {
    const job = await one<Job>(`update jobs set status = 'running', locked_by = 'w', attempts = attempts + 1, locked_until = now() + interval '2 minutes' where workspace_id = $1 and kind = 'deliver' and status = 'queued' returning *`, [s.ws]);
    return runJob(rpc, "w", job, h, 120);
  };
  assert.equal(await step(), "failed");
  const t = await one<{ ok: boolean }>(`select j.run_after >= d.lease_until ok from jobs j, deliveries d where d.id = $1 and j.key = d.id::text`, [id]);
  assert.equal(t.ok, true, "not before the lease ends");
  await q(`update deliveries set lease_until = now() where id = $1`, [id]);
  assert.equal(await step(), "done");
  assert.deepEqual([posts, (await one(`select status from deliveries where id = $1`, [id])).status], [2, "done"]);
});

test("a submission let out of Spam reaches webhooks once; one marked by hand isn't sent again (95)", async () => {
  const s = await setup();
  const { id: form } = await one<{ id: string }>(`insert into forms (workspace_id, name) values ($1, 'F') returning id`, [s.ws]);
  await q(`insert into webhook_endpoints (workspace_id, sealed, host, secret_hint, events) values ($1, 'x', 'hooks.acme.com', 'abcd', '{form.submitted}')`, [s.ws]);
  const { id: contact } = await one<{ id: string }>(`insert into contacts (workspace_id, email, email_clean) values ($1, 'a@b.co', 'a@b.co') returning id`, [s.ws]);
  const fill = async (spam: boolean, c: string | null) =>
    (await one<{ id: string }>(`insert into submissions (workspace_id, form_id, form_version, values, idem_key, spam, contact_id) values ($1, $2, 1, '{}', $3, $4, $5) returning id`, [s.ws, form, randomUUID(), spam, c])).id;
  const sends = async () => (await q(`select 1 from webhook_deliveries where workspace_id = $1`, [s.ws])).length;
  const held = await fill(true, null);
  assert.equal(await sends(), 0);
  await q(`select submission_release($1, null, '{}')`, [held]);
  assert.equal(await sends(), 1);
  const lead = await fill(false, contact);
  assert.equal(await sends(), 2);
  await q(`delete from webhook_deliveries where submission_id = $1`, [lead]); // cleaned after 30 days
  await q(`update submissions set spam = true where id = $1`, [lead]);
  await q(`select submission_release($1, null, '{}')`, [lead]);
  assert.equal(await sends(), 1);
});

test("a mailbox connected again during a send keeps its new sign-in (105)", async () => {
  const token = (a: string, ms: number) => seal(JSON.stringify({ access: a, refresh: `r-${a}`, expiresAt: Date.now() + ms }));
  for (const answer of [() => Response.json({ error: "invalid_grant" }, { status: 400 }), () => Response.json({ access_token: "old2", expires_in: 3600 })]) {
    const s = await setup();
    const connect = (email: string, sealed: string) => q(`select mailbox_connect($1, $2, 'gmail', $3, $4)`, [s.ws, s.user, email, sealed]);
    const fresh = token("new", 3_600_000);
    await connect("old@x.com", token("old", -1000));
    const fetcher = (async (u: string) => {
      if (u.includes("/messages/send")) return Response.json({ id: "g1" });
      await connect("new@x.com", fresh);
      return answer();
    }) as unknown as typeof fetch;
    await viaMailbox(rpc, s.ws, s.user, () => "x", { fetcher });
    assert.deepEqual(await one(`select email, status, sealed from mailboxes where workspace_id = $1`, [s.ws]), { email: "new@x.com", status: "ok", sealed: fresh });
  }
  const s = await setup();
  await q(`select mailbox_connect($1, $2, 'gmail', 'old@x.com', $3)`, [s.ws, s.user, token("old", 3_600_000)]);
  let n = 0;
  const revoked = (async (u: string) => (u.includes("/messages/send") ? Response.json({}, { status: 401 }) : n++ ? assert.fail() : Response.json({ access_token: "t2", expires_in: 3600 }))) as unknown as typeof fetch;
  await viaMailbox(rpc, s.ws, s.user, () => "x", { fetcher: revoked });
  assert.equal((await one(`select status from mailboxes where workspace_id = $1`, [s.ws])).status, "reconnect", "a sign-in that's gone, refreshed meanwhile, still reads so");
});
