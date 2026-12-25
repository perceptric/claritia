// Finished emails on a real database (244_finished_emails.sql): the body goes out as given and is deleted after, under
// the sender's name; an ID the workspace doesn't have is made once, however many ask at the same time; webhooks carry
// the send's tags; every plan has its own rate; a designed email with a sender's name still goes as before; nobody signed in can read a body.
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
const SHORT_ID = 8;
const pool = new pg.Pool({ connectionString: url, max: 8 });
const rpc = pgRpc(pool);
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
const one = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await q(sql, p))[0] as T;
after(() => pool.end());

async function setup() {
  const ws = randomUUID();
  const dom = `f${ws.slice(0, SHORT_ID)}.acme.com`;
  await q(`insert into workspaces (id, name) values ($1, 'Flex')`, [ws]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'pro')`, [ws]);
  await q(`insert into sending_domains (workspace_id, domain, mail_from, tracking_host, status) values ($1, $2, $3, $4, 'verified')`, [ws, dom, `bounce.${dom}`, `t.${dom}`]);
  await q(`insert into send_settings (workspace_id, from_name, from_email, address, quiet_start, quiet_end) values ($1, 'Flex', $2, '14 Elm St', 0, 0)`, [ws, `hi@${dom}`]);
  return { ws, from: `hi@${dom}` };
}
const own = async (ws: string, ref: string) => (await one<{ id: string }>(`select transactional_own($1, $2) id`, [ws, ref])).id;
const put = async (ws: string, email: string, to: string, opts: object) =>
  (await one<{ r: { id: string; status: string } }>(`select transactional_send_v2($1, $2, $3, '{}', $4, null, $5, null) r`, [ws, email, to, randomUUID(), opts])).r;
async function run(ws: string): Promise<Outgoing[]> {
  const sent: Outgoing[] = [];
  const sender: Sender = { send: async (m) => (sent.push(m), `p-${randomUUID()}`) };
  const job: Job = { id: randomUUID(), workspace_id: ws, kind: "send", key: ws, payload: {}, attempts: 1, max_attempts: 3 };
  await send(rpc, { sender, base: "https://app.test", secret: "s".repeat(40), roundMs: 2_000, sleep: async () => {} })(job, new AbortController().signal);
  return sent;
}
const bodies = async (ws: string) => (await one<{ n: number }>(`select count(*)::int n from tx_bodies b join email_messages m on m.id = b.message_id where m.workspace_id = $1`, [ws])).n;
const HTML = `<html><body><p>Hi {{first_name}}</p><a href="https://app.example/q/abc">Open quote</a></body></html>`;

test("it goes out as given, under the sender's name, and its body is deleted", async () => {
  const s = await setup();
  const email = await own(s.ws, "flexmatica");
  await put(s.ws, email, "ana@example.com", { subject: "Quote {{x}}", from_name: "Bright, Search", reply_to: "sam@bright.example", body: { html: HTML, text: "Hi {{first_name}}" }, tags: [{ name: "ref", value: "42" }] });
  assert.equal(await bodies(s.ws), 1);
  const [m] = await run(s.ws);
  assert.deepEqual([m.html, m.text, m.subject, m.from, m.replyTo], [HTML, "Hi {{first_name}}", "Quote {{x}}", `"Bright, Search" <${s.from}>`, "sam@bright.example"]);
  assert.equal(m.tags.ref, "42");
  assert.ok(!m.headers.some((h) => h.name === "List-Unsubscribe"));
  assert.equal(await bodies(s.ws), 0);
});

test("an ID is made once, even when eight first sends come together; bad IDs are refused", async () => {
  const s = await setup();
  const ids = await Promise.all(Array.from({ length: 8 }, () => own(s.ws, "Order-Emails")));
  assert.equal(new Set(ids).size, 1);
  assert.equal(await own(s.ws, ids[0]!), ids[0], "by its id too");
  const other = await setup();
  assert.notEqual(await own(other.ws, "order-emails"), ids[0], "each workspace has its own");
  await assert.rejects(own(s.ws, "no spaces"), /email_id_invalid/);
  await assert.rejects(own(other.ws, ids[0]!), /email_id_invalid/);
});

test("a webhook carries the send's tags, for a bounce and for a blocked address", async () => {
  const s = await setup();
  await q(`insert into webhook_endpoints (workspace_id, sealed, host, secret_hint, events, active) values ($1, 'x', 'app.example', 'abcd', '{email.bounced,email.suppressed}', true)`, [s.ws]);
  const email = await own(s.ws, "flexmatica");
  const opts = (ref: string) => ({ subject: "Hi", body: { html: HTML, text: "Hi" }, tags: [{ name: "ref", value: ref }] });
  const a = await put(s.ws, email, "gone@example.com", opts("one"));
  await run(s.ws);
  await q(`update email_messages set status = 'bounced', bounced = 'hard' where id = $1`, [a.id]);
  await q(`insert into suppressions (workspace_id, email_clean, reason, source) values ($1, 'gone@example.com', 'bounced', 'test')`, [s.ws]);
  assert.equal((await put(s.ws, email, "gone@example.com", opts("two"))).status, "skipped");
  assert.equal(await bodies(s.ws), 0, "nothing kept for a blocked address");
  const got = await q(`select event, body->'data'->'tags'->0->>'value' ref from webhook_deliveries where workspace_id = $1 order by event`, [s.ws]);
  assert.deepEqual(got, [{ event: "email.bounced", ref: "one" }, { event: "email.suppressed", ref: "two" }]);
});

test("a designed email takes a sender's name and keeps its own body; no one signed in reads a body", async () => {
  const s = await setup();
  const id = (await one<{ id: string }>(`insert into emails (workspace_id, name, kind, subject, html, text, status, marketing, slug, built_rev) values ($1, 'R', 'transactional', 'Yours', '<html><body>Hello</body></html>', 'Hello', 'draft', false, 'r', 0) returning id`, [s.ws])).id;
  await put(s.ws, id, "ana@example.com", { from_name: "Björk" });
  await put(s.ws, id, "ben@example.com", {});
  const out = await run(s.ws);
  assert.deepEqual(out.map((m) => [m.to, m.text, m.from]).sort(), [["ana@example.com", "Hello", `=?UTF-8?B?${Buffer.from("Björk").toString("base64")}?= <${s.from}>`], ["ben@example.com", "Hello", `"Flex" <${s.from}>`]]);
  for (const role of ["anon", "authenticated"]) {
    const [t, f] = (await q(`select has_table_privilege($1, 'tx_bodies', 'select') t, has_function_privilege($1, 'transactional_own(uuid, text)', 'execute') f`, [role])).flatMap((r) => [r.t, r.f]);
    assert.deepEqual([t, f], [false, false], role);
  }
});

test("every plan has its own rate, under its old and its new name", async () => {
  const rates = await q(`select p, (api_rate_plan(p)).per_s, (api_rate_plan(p)).burst from unnest(array['free', 'starter', 'growth', 'team', 'pro', 'business', 'scale']) p`);
  assert.deepEqual(rates.map((r) => [r.p, r.per_s, r.burst]), [["free", 1, 3], ["starter", 2, 3], ["growth", 2, 3], ["team", 10, 5], ["pro", 10, 5], ["business", 30, 10], ["scale", 30, 10]]);
});
