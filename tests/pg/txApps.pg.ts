// Sending for every app on a real database (253_transactional_apps.sql): a send's own From address, a key kept to one
// domain, another try when asked for, replies told once to the right workspace, and our own products' daily limit.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";
import { SendError, type Outgoing } from "../../src/lib/email/provider.ts";
import type { Job } from "../../src/lib/jobs.ts";
import { send, type Sender } from "../../worker-intel/jobs/email.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 8 });
const rpc = pgRpc(pool);
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
const one = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await q(sql, p))[0] as T;
after(() => pool.end());

async function setup() {
  const ws = randomUUID();
  const dom = `a${ws.slice(0, 8)}.com`;
  await q(`insert into workspaces (id, name) values ($1, 'Apps')`, [ws]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'scale')`, [ws]);
  for (const d of [dom, `two-${dom}`]) await q(`insert into sending_domains (workspace_id, domain, mail_from, tracking_host, status) values ($1, $2, $3, $4, 'verified')`, [ws, d, `bounce.${d}`, `t.${d}`]);
  await q(`insert into send_settings (workspace_id, from_name, from_email, address, quiet_start, quiet_end) values ($1, 'Apps', $2, '14 Elm St', 0, 0)`, [ws, `hi@${dom}`]);
  const email = (await one<{ id: string }>(`select transactional_own($1, 'sign-in') id`, [ws])).id;
  return { ws, dom, two: `two-${dom}`, email };
}
type S = Awaited<ReturnType<typeof setup>>;
const put = async (s: S, opts: object = {}, to = "ana@example.com") =>
  (await one<{ r: { id: string; status: string } }>(`select transactional_send_v2($1, $2, $3, '{}', $4, null, $5, null) r`, [s.ws, s.email, to, randomUUID(), { subject: "Code", body: { html: "<p>1</p>", text: "1" }, ...opts }])).r;
async function run(ws: string, how: (m: Outgoing) => Promise<string> = async () => `p-${randomUUID()}`): Promise<Outgoing[]> {
  const sent: Outgoing[] = [];
  const sender: Sender = { send: async (m) => (sent.push(m), how(m)), keyed: () => false };
  const job: Job = { id: randomUUID(), workspace_id: ws, kind: "send", key: ws, payload: {}, attempts: 1, max_attempts: 3 };
  await send(rpc, { sender, base: "https://app.test", secret: "s".repeat(40), roundMs: 2_000, sleep: async () => {} })(job, new AbortController().signal);
  return sent;
}
const status = async (id: string) => (await one<{ status: string }>(`select status from email_messages where id = $1`, [id])).status;
const due = (id: string) => q(`update email_messages set send_after = now() where id = $1`, [id]);

test("a send goes from its own address and carries its headers; without one it's the workspace's", async () => {
  const s = await setup();
  await put(s, { from: `Codes@${s.two}`, from_name: "N".repeat(100), headers: { "List-Unsubscribe": "<https://a.co/u>" } }, "a@example.com");
  await put(s, {}, "b@example.com");
  const by = Object.fromEntries((await run(s.ws)).map((m) => [m.to, m]));
  assert.equal(by["a@example.com"]!.from, `"${"N".repeat(100)}" <codes@${s.two}>`);
  assert.deepEqual(by["a@example.com"]!.headers, [{ name: "List-Unsubscribe", value: "<https://a.co/u>" }]);
  assert.equal(by["b@example.com"]!.from, `"Apps" <hi@${s.dom}>`);
});

test("another workspace's domain, or one nobody added, is refused; so is one that stopped being ready before the send", async () => {
  const [s, other] = [await setup(), await setup()];
  await assert.rejects(put(s, { from: `ceo@${other.dom}` }), new RegExp(`domain_not_verified:${other.dom}`));
  await assert.rejects(put(s, { from: "ceo@bank.example" }), /domain_not_verified/);
  const m = await put(s, { from: `a@${s.two}` });
  await q(`delete from sending_domains where workspace_id = $1 and domain = $2`, [s.ws, s.two]);
  assert.equal((await run(s.ws)).length, 0, "never sent from the workspace's address in its place");
  assert.notEqual(await status(m.id), "sent");
});

test("a key for one domain: only the emails:send scope, only that workspace's domains, and only from there", async () => {
  const [s, other] = [await setup(), await setup()];
  const user = randomUUID();
  await q(`insert into auth.users (id, email) values ($1, $2)`, [user, `${user}@x.co`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [s.ws, user]);
  const c = await pool.connect();
  const make = async (scopes: string[] | null, domain: string | null) => {
    await c.query("begin");
    try {
      await c.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)", [user, JSON.stringify({ sub: user, role: "authenticated" })]);
      const hash = randomUUID().replaceAll("-", "").repeat(2);
      await c.query("select create_api_key_v2($1, 'k', 'clr_abcd', $2, $3, null, false, $4)", [s.ws, hash, scopes, domain]);
      return hash;
    } finally {
      await c.query("commit").catch(() => {});
    }
  };
  try {
    await assert.rejects(make(null, s.two), /can only have the emails:send scope/);
    await assert.rejects(make(["emails:send", "people:read"], s.two), /can only have/);
    await assert.rejects(make(["emails:send"], other.dom), /Domain not found/);
    const hash = await make(["emails:send"], s.two.toUpperCase());
    assert.equal((await one<{ from_domain: string }>(`select from_domain from api_key_check($1)`, [hash])).from_domain, s.two);
    assert.equal((await one<{ from_domain: null }>(`select from_domain from api_key_check($1)`, [await make(null, null)])).from_domain, null);
  } finally {
    c.release();
  }
  await put(s, { from: `a@${s.two}`, key_domain: s.two });
  await put(s, { from: `a@mail.${s.two}`, key_domain: s.two });
  // two-x.com ends in x.com, but isn't under it.
  await assert.rejects(put(s, { from: `a@${s.two}`, key_domain: s.dom }), /key_domain/);
  await assert.rejects(put(s, { key_domain: s.two }), /key_domain/, "the workspace's own address is on another domain");
});

test("no answer from the mail service: tried again up to 3 times when asked for, never otherwise", async () => {
  const s = await setup();
  const silent = () => Promise.reject(new SendError("SES didn't respond", { unknown: true }));
  const plain = await put(s, {}, "plain@example.com");
  const code = await put(s, { retry_unclear: true }, "code@example.com");
  await run(s.ws, silent);
  assert.deepEqual([await status(plain.id), await status(code.id)], ["unknown", "queued"]);
  assert.equal((await one<{ n: number }>(`select count(*)::int n from tx_bodies where message_id = $1`, [code.id])).n, 1, "its body stays for the next try");
  await due(code.id);
  assert.deepEqual((await run(s.ws)).map((m) => [m.to, m.html]), [["code@example.com", "<p>1</p>"]]);
  assert.equal(await status(code.id), "sent");
  const never = await put(s, { retry_unclear: true });
  for (let i = 0; i < 3; i++) {
    await due(never.id);
    await run(s.ws, silent);
  }
  assert.equal(await status(never.id), "failed");
  assert.equal((await run(s.ws)).length, 0);
});

test("a worker that stopped mid-send: the one that asked goes back in line, the other stays unknown", async () => {
  const s = await setup();
  const plain = await put(s, {}, "plain@example.com");
  const code = await put(s, { retry_unclear: true }, "code@example.com");
  const stuck = (min: number) => q(`update email_messages set status = 'sending', claimed_at = now() - make_interval(mins => $2), attempts = greatest(attempts, 1) where id = any($1)`, [[plain.id, code.id], min]);
  await stuck(5);
  assert.equal((await run(s.ws)).length, 0, "still being sent");
  await stuck(11);
  assert.deepEqual((await run(s.ws)).map((m) => m.to), ["code@example.com"]);
  assert.deepEqual([await status(plain.id), await status(code.id)], ["unknown", "sent"]);
});

test("replies: the send's own address, told once to its workspace's webhooks, and no more than 50", async () => {
  const [s, other] = [await setup(), await setup()];
  for (const w of [s.ws, other.ws]) await q(`insert into webhook_endpoints (workspace_id, sealed, host, secret_hint, events, active) values ($1, 'x', 'app.example', 'abcd', '{email.replied}', true)`, [w]);
  const m = await put(s, { reply_domain: "reply.test", tags: [{ name: "ref", value: "42" }] });
  assert.equal((await run(s.ws))[0]!.replyTo, `r-${m.id}@reply.test`);
  const reply = async (ref: string, id = m.id) => (await one<{ n: number }>(`select tx_reply($1, $2, $3) n`, [id, ref, { text: "Thanks" }])).n;
  assert.deepEqual([await reply("sns-1"), await reply("sns-1"), await reply("x", randomUUID())], [1, 0, 0]);
  const rows = await q(`select workspace_id, body->'data'->'reply'->>'text' text, body->'data'->'tags'->0->>'value' ref from webhook_deliveries where event = 'email.replied' and workspace_id = any($1)`, [[s.ws, other.ws]]);
  assert.deepEqual(rows, [{ workspace_id: s.ws, text: "Thanks", ref: "42" }]);
  for (let i = 2; i <= 50; i++) assert.equal(await reply(`sns-${i}`), 1);
  assert.equal(await reply("sns-51"), 0);
  for (const role of ["anon", "authenticated"]) assert.equal((await one<{ ok: boolean }>(`select has_function_privilege($1, 'tx_reply(uuid,text,jsonb)', 'execute') ok`, [role])).ok, false);
});

test("our own products start at 10,000 a day, others at 1,000, and nobody has a limit after six weeks", async () => {
  const [s, own] = [await setup(), await setup()];
  await q(`update send_settings set own_product = true where workspace_id = $1`, [own.ws]);
  for (const w of [s, own]) {
    await put(w);
    await q(`update tx_day set sends = 1000 where workspace_id = $1`, [w.ws]);
  }
  await assert.rejects(put(s), /daily_limit_exceeded:1000/);
  await put(own);
  await q(`update tx_day set sends = 10000 where workspace_id = $1`, [own.ws]);
  await assert.rejects(put(own), /daily_limit_exceeded:10000/);
  assert.equal((await one<{ c: number }>(`select (transactional_usage($1)->>'day_cap')::int c`, [own.ws])).c, 10000);
  await q(`update send_settings set tx_started_at = now() - interval '43 days' where workspace_id = $1`, [own.ws]);
  await put(own);
});
