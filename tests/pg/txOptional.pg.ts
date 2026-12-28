// An app's tips beside its sign-in codes on a real database (255_optional_emails.sql): a complaint about a tip stops
// tips and never a code, a bounce stops both, and tips count and pause with campaigns.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";
import type { Outgoing } from "../../src/lib/email/provider.ts";
import type { Job } from "../../src/lib/jobs.ts";
import { send, type Sender } from "../../worker-intel/jobs/email.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 4 });
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
const one = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await q(sql, p))[0] as T;
after(() => pool.end());

async function setup() {
  const ws = randomUUID();
  const dom = `o${ws.slice(0, 8)}.com`;
  await q(`insert into workspaces (id, name) values ($1, 'Tips')`, [ws]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'scale')`, [ws]);
  await q(`insert into sending_domains (workspace_id, domain, mail_from, tracking_host, status) values ($1, $2, $3, $4, 'verified')`, [ws, dom, `bounce.${dom}`, `t.${dom}`]);
  await q(`insert into send_settings (workspace_id, from_name, from_email, address, quiet_start, quiet_end) values ($1, 'Tips', $2, '14 Elm St', 0, 0)`, [ws, `hi@${dom}`]);
  return { ws, email: (await one<{ id: string }>(`select transactional_own($1, 'product') id`, [ws])).id };
}
type S = Awaited<ReturnType<typeof setup>>;
const put = async (s: S, optional: boolean, to = "ana@example.com") =>
  (await one<{ r: { id: string; status: string } }>(`select transactional_send_v2($1, $2, $3, '{}', $4, null, $5, null) r`, [s.ws, s.email, to, randomUUID(), { subject: optional ? "Tip" : "Code", ...(optional ? { optional } : {}), body: { html: "<p>1</p>", text: "1" } }])).r;
async function run(ws: string): Promise<string[]> {
  const sent: string[] = [];
  const sender: Sender = { send: async (m: Outgoing) => (sent.push(m.subject), `p-${randomUUID()}`), keyed: () => false };
  const job: Job = { id: randomUUID(), workspace_id: ws, kind: "send", key: ws, payload: {}, attempts: 1, max_attempts: 3 };
  await send(pgRpc(pool), { sender, base: "https://app.test", secret: "s".repeat(40), roundMs: 2_000, sleep: async () => {} })(job, new AbortController().signal);
  return sent;
}
const event = async (id: string, kind: string) => {
  const { provider_id } = await one<{ provider_id: string }>(`select provider_id from email_messages where id = $1`, [id]);
  return (await one<{ r: string }>(`select email_event_apply($1) r`, [{ kind, provider_id, event_id: randomUUID() }])).r;
};

test("a complaint about a tip stops tips, and codes still arrive", async () => {
  const s = await setup();
  const tip = await put(s, true);
  const waiting = await put(s, true);
  await q(`update email_messages set send_after = now() + interval '1 day' where id = $1`, [waiting.id]);
  assert.deepEqual(await run(s.ws), ["Tip"]);
  assert.equal(await event(tip.id, "complained"), "ok");
  assert.equal((await put(s, true)).status, "skipped");
  assert.equal((await put(s, false)).status, "queued");
  await q(`update email_messages set send_after = now() where id = $1`, [waiting.id]);
  assert.deepEqual(await run(s.ws), ["Code"], "the tip that was already waiting is skipped");
});

test("a complaint about a code, and a bounce of either, stop everything", async () => {
  for (const [optional, kind] of [[false, "complained"], [false, "bounced"], [true, "bounced"]] as const) {
    const s = await setup();
    const m = await put(s, optional);
    await run(s.ws);
    await event(m.id, kind);
    assert.deepEqual([(await put(s, true)).status, (await put(s, false)).status], ["skipped", "skipped"], `${optional} ${kind}`);
  }
});

test("codes go before tips, whichever came first", async () => {
  const s = await setup();
  await put(s, true);
  await put(s, false);
  assert.deepEqual(await run(s.ws), ["Code", "Tip"]);
});

test("too many complaints about tips pause tips and campaigns, not codes", async () => {
  const s = await setup();
  await q(
    `insert into email_messages (workspace_id, email_id, to_email, dedupe, status, sent_at, tx, tx_extra, provider_id)
     select $1::uuid, $2::uuid, 'p' || n || '@example.com', 'old' || n, 'sent', now() - interval '2 days', true, '{"optional": true}', ($1::uuid)::text || n from generate_series(1, 600) n`,
    [s.ws, s.email],
  );
  for (const n of [1, 2]) await q(`select email_event_apply($1)`, [{ kind: "complained", provider_id: `${s.ws}${n}`, event_id: randomUUID() }]);
  assert.deepEqual(await one(`select paused, tx_paused from send_settings where workspace_id = $1`, [s.ws]), { paused: true, tx_paused: false });
  await assert.rejects(put(s, true, "new@example.com"), /transactional_paused/);
  await put(s, false, "new@example.com");
  assert.deepEqual(await run(s.ws), ["Code"]);
});
