// Transactional sends on a real database (supabase/migrations/187_transactional.sql, worker-intel/jobs/email.ts): the
// same key sent by two calls at once is one email; a bounced address is logged and never sent, while a marketing
// unsubscribe doesn't stop a receipt; the send fills the call's data and carries no unsubscribe footer; a provider
// that fails is tried again, then the send is failed once and nothing more goes out.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import pg from "pg";
import { SendError, type Outgoing } from "../../src/lib/email/provider.ts";
import type { Job } from "../../src/lib/jobs.ts";
import { send, type Sender } from "../../worker-intel/jobs/email.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const SECRET = "s".repeat(40);
const pool = new pg.Pool({ connectionString: url, max: 8 });
const rpc = pgRpc(pool);
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());
before(() => {
  process.env.SECRETS_KEY = SECRET;
});
const ATTEMPTS = 3;
const ROUND_MS = 2_000;

const job = (ws: string): Job => ({ id: randomUUID(), workspace_id: ws, kind: "send", key: ws, payload: {}, attempts: 1, max_attempts: ATTEMPTS });
const runSend = (ws: string, sender: Sender) => send(rpc, { sender, base: "https://app.test", secret: SECRET, roundMs: ROUND_MS, sleep: async () => {} })(job(ws), new AbortController().signal);

async function setup() {
  const ws = randomUUID();
  const dom = `t${ws.slice(0, 8)}.acme.com`;
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'pro')`, [ws]);
  await q(`insert into sending_domains (workspace_id, domain, mail_from, tracking_host, status) values ($1, $2, $3, $4, 'verified')`, [ws, dom, `bounce.${dom}`, `t.${dom}`]);
  await q(`insert into send_settings (workspace_id, from_name, from_email, address, quiet_start, quiet_end) values ($1, 'Juniper', $2, '14 Elm St', 0, 0)`, [ws, `hi@${dom}`]);
  const email = (await q(
    `insert into emails (workspace_id, name, kind, subject, html, text, status, marketing, slug, built_rev) values ($1, 'Receipt', 'transactional', 'Order {{order}}', '<html><body><p>Total {{total|soon}} for {{order}}</p></body></html>', 'Total {{total|soon}} for {{order}}', 'draft', false, 'receipt', 0) returning id`,
    [ws],
  ))[0].id as string;
  return { ws, email };
}
type S = Awaited<ReturnType<typeof setup>>;
const sendOne = (s: S, to: string, key: string | null, data: object = { order: "1042" }) => q(`select transactional_send($1, $2, $3, $4, $5, null) r`, [s.ws, s.email, to, data, key]).then((r) => r[0].r as { id: string; status: string; repeat: boolean });

test("the same key from two calls at once is one email", async () => {
  const s = await setup();
  const [a, b] = await Promise.all([sendOne(s, "ana@example.com", "order-1042"), sendOne(s, "ana@example.com", "order-1042")]);
  assert.equal(a.id, b.id);
  assert.deepEqual([a.repeat, b.repeat].sort(), [false, true]);
  const third = await sendOne(s, "ana@example.com", "order-1042", { order: "9999" });
  assert.equal(third.id, a.id);
  const rows = await q(`select count(*)::int n from email_messages where workspace_id = $1`, [s.ws]);
  assert.equal(rows[0].n, 1);
});

test("a bounced address is logged and never sent; a marketing unsubscribe still gets its receipt", async () => {
  const s = await setup();
  await q(`insert into suppressions (workspace_id, email_clean, reason, source) values ($1, 'gone@example.com', 'bounced', 'resend'), ($1, 'left@example.com', 'unsubscribed', 'link')`, [s.ws]);
  const gone = await sendOne(s, "gone@example.com", "k1");
  assert.equal(gone.status, "skipped");
  const left = await sendOne(s, "Left@Example.com", "k2");
  assert.equal(left.status, "queued");
  const sent: Outgoing[] = [];
  await runSend(s.ws, { send: async (m) => (sent.push(m), `p-${randomUUID()}`) });
  assert.deepEqual(sent.map((m) => m.to), ["left@example.com"]);
  const [log] = await q(`select status, skip_reason from email_messages where id = $1`, [gone.id]);
  assert.deepEqual(log, { status: "skipped", skip_reason: "suppressed" });
});

test("the send fills the call's data and has no unsubscribe footer", async () => {
  const s = await setup();
  await sendOne(s, "ana@example.com", "k3", { order: "1042", total: "$18" });
  const sent: Outgoing[] = [];
  await runSend(s.ws, { send: async (m) => (sent.push(m), `p-${randomUUID()}`) });
  assert.equal(sent.length, 1);
  assert.equal(sent[0]!.subject, "Order 1042");
  assert.match(sent[0]!.html, /Total \$18 for 1042/);
  assert.doesNotMatch(sent[0]!.html, /Unsubscribe/);
  assert.equal(sent[0]!.headers.some((h) => h.name === "List-Unsubscribe"), false);
});

test("a provider that keeps failing is tried again, then failed once; nothing more goes out", async () => {
  const s = await setup();
  const m = await sendOne(s, "ana@example.com", "k4");
  let calls = 0;
  const failing: Sender = {
    send: async () => {
      calls++;
      throw new SendError("Resend answered 500", { status: 500, retry: true });
    },
  };
  for (let i = 0; i < ATTEMPTS + 2; i++) {
    await q(`update email_messages set send_after = now() where id = $1 and status = 'queued'`, [m.id]);
    await runSend(s.ws, failing).catch(() => {});
  }
  const [row] = await q(`select status, attempts from email_messages where id = $1`, [m.id]);
  assert.equal(row.status, "failed");
  assert.ok(calls >= 2 && calls <= ATTEMPTS, `tried ${calls} times`);
  const before = calls;
  await runSend(s.ws, failing).catch(() => {});
  assert.equal(calls, before);
});

test("a removed email can't be sent; a bad address is refused", async () => {
  const s = await setup();
  await assert.rejects(sendOne(s, "not-an-address", "k5"), /Check the to address/);
  await q(`update emails set status = 'archived' where id = $1`, [s.email]);
  await assert.rejects(sendOne(s, "ana@example.com", "k6"), /Email not found/);
});
