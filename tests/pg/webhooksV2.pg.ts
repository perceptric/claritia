// Stage T-B on a real database (supabase/migrations/206_webhooks_logs_events.sql, worker-intel/jobs/webhooks.ts):
// a flaky endpoint that fails 3 times then answers is sent once in the end; 20 failures in a row or a 410 turn an
// endpoint off and email its owner; email, person and newsletter events reach the endpoints that want them;
// "Transactional only" leaves campaign emails out; an API event starts its workflow once, and a repeat key starts
// nothing; the request log and MCP approvals work once.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";
import { sealEndpoint } from "../../src/lib/meetings/webhooks.ts";
import { emptyBody, type Body } from "../../src/lib/workflows/types.ts";
import { webhookOnce } from "../../worker-intel/jobs/webhooks.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 6 });
const rpc = pgRpc(pool);
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());

const KEY = "k".repeat(40);
const PUBLIC = async () => [{ address: "93.184.216.34", family: 4 }];
const FAILS_TO_OFF = 20;
const hex = (n: number) => randomUUID().replace(/-/g, "").repeat(2).slice(0, n);
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** A fetcher that answers each call with the next status, then 200. */
const net = (...codes: number[]) => {
  const calls: { body: string; headers: Record<string, string> }[] = [];
  const fetcher = (async (_url: string, init: RequestInit) => {
    calls.push({ body: init.body as string, headers: init.headers as Record<string, string> });
    return new Response("ok", { status: codes.shift() ?? 200 });
  }) as unknown as typeof fetch;
  return { calls, fetcher };
};
const deps = (fetcher: typeof fetch) => ({ fetcher, resolve: PUBLIC as never, base: "https://app.test", secret: KEY, rand: () => 0.5, sleep: async () => {} });

async function setup() {
  const ws = randomUUID();
  const user = randomUUID();
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [user, `${user.slice(0, 8)}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, user]);
  return { ws, user };
}
type S = Awaited<ReturnType<typeof setup>>;

async function endpoint(s: S, events: string[], o: { txOnly?: boolean } = {}) {
  const e = sealEndpoint("https://hooks.example.com/in", "whsec_test", KEY);
  const id = (await q(`select webhook_save($1, null, $2, $3, $4, $5, '', true, $6) id`, [s.ws, e.host, e.sealed, e.hint, events, s.user]))[0].id as string;
  if (o.txOnly === false) await q(`select webhook_tx_only($1, $2, false)`, [s.ws, id]);
  return id;
}
const sends = (ep: string) => q(`select id, event, status, attempts, code, body, answer_head from webhook_deliveries where endpoint_id = $1 order by created_at`, [ep]);

async function emailOf(ws: string, kind: "transactional" | "broadcast") {
  return (await q(`insert into emails (workspace_id, name, kind, subject, html, text, status, slug) values ($1, 'Receipt', $2, 'Hi', '<p>Hi</p>', 'Hi', 'draft', $3) returning id`, [ws, kind, kind === "transactional" ? `r${hex(6)}` : null]))[0].id as string;
}
async function message(ws: string, email: string) {
  return (await q(`insert into email_messages (workspace_id, email_id, to_email, status, dedupe) values ($1, $2, 'ana@example.com', 'queued', $3) returning id`, [ws, email, randomUUID()]))[0].id as string;
}

test("flaky: an endpoint that fails 3 times then answers gets the send once, with the same bytes each try", async () => {
  const s = await setup();
  const ep = await endpoint(s, ["person.created"]);
  await q(`insert into contacts (workspace_id, email, email_clean, source) values ($1, 'ana@example.com', 'ana@example.com', 'api')`, [s.ws]);
  const [d] = await sends(ep);
  assert.equal(d.event, "person.created");
  const jobs = await q(`select payload from jobs where workspace_id = $1 and kind = 'webhook_deliver'`, [s.ws]);
  assert.deepEqual(jobs.map((j) => j.payload.delivery_id), [d.id]);
  const n = net(500, 503, 502);
  const tries = [];
  for (let i = 0; i < 4; i++) tries.push(await webhookOnce(rpc, deps(n.fetcher), d.id, false));
  assert.deepEqual(tries.map((t) => t.retry?.retryAfterS ?? null), [30, 60, 120, null]);
  const [done] = await sends(ep);
  assert.equal(done.status, "done");
  assert.equal(done.attempts, 4);
  assert.equal(done.answer_head, "ok");
  assert.equal(new Set(n.calls.map((c) => c.body)).size, 1, "every try sends the same bytes");
  assert.match(n.calls[0]!.headers["Claritia-Signature"] ?? n.calls[0]!.headers["claritia-signature"] ?? "", /^t=\d+,v1=[0-9a-f]{64}$/);
  const [row] = await q(`select active, failures_in_row from webhook_endpoints where id = $1`, [ep]);
  assert.deepEqual(row, { active: true, failures_in_row: 0 });
  assert.equal((await webhookOnce(rpc, deps(net().fetcher), d.id, false)).retry, undefined, "a late duplicate sends nothing");
});

test("20 failed sends in a row turn the endpoint off and email the owner; turning it on starts over", async () => {
  const s = await setup();
  const ep = await endpoint(s, ["person.created"]);
  for (let i = 0; i < FAILS_TO_OFF; i++) {
    await q(`insert into contacts (workspace_id, email, email_clean, source) values ($1, $2, $2, 'api')`, [s.ws, `p${i}@example.com`]);
  }
  const list = await sends(ep);
  assert.equal(list.length, FAILS_TO_OFF);
  for (const d of list.slice(0, -1)) await webhookOnce(rpc, deps(net(500).fetcher), d.id, true);
  assert.equal((await q(`select active from webhook_endpoints where id = $1`, [ep]))[0].active, true, "19 is not enough");
  await webhookOnce(rpc, deps(net(500).fetcher), list.at(-1)!.id, true);
  const [off] = await q(`select active, off_reason, failures_in_row from webhook_endpoints where id = $1`, [ep]);
  assert.deepEqual(off, { active: false, off_reason: "failing", failures_in_row: FAILS_TO_OFF });
  const mail = await q(`select payload from jobs where workspace_id = $1 and kind = 'webhook_off_email'`, [s.ws]);
  assert.equal(mail.length, 1);
  const info = (await q(`select webhook_off_info($1) x`, [ep]))[0].x;
  assert.equal(info.off_reason, "failing");
  assert.equal(info.to.length, 1);
  await q(`update webhook_endpoints set active = true where id = $1`, [ep]);
  assert.deepEqual((await q(`select off_reason, failures_in_row from webhook_endpoints where id = $1`, [ep]))[0], { off_reason: null, failures_in_row: 0 });
});

test("a 410 turns an endpoint off at once and later sends are not tried", async () => {
  const s = await setup();
  const ep = await endpoint(s, ["person.created"]);
  await q(`insert into contacts (workspace_id, email, email_clean, source) values ($1, 'a@example.com', 'a@example.com', 'api'), ($1, 'b@example.com', 'b@example.com', 'api')`, [s.ws]);
  const [a, b] = await sends(ep);
  await webhookOnce(rpc, deps(net(410).fetcher), a.id, false);
  assert.deepEqual((await q(`select active, off_reason from webhook_endpoints where id = $1`, [ep]))[0], { active: false, off_reason: "gone" });
  const n = net();
  await webhookOnce(rpc, deps(n.fetcher), b.id, false);
  assert.equal(n.calls.length, 0);
  assert.equal((await sends(ep))[1].status, "failed");
});

test("email events: each status change once; Transactional only leaves campaigns out; bot opens send nothing", async () => {
  const s = await setup();
  const events = ["email.sent", "email.delivered", "email.opened", "email.clicked", "email.bounced"];
  const txOnly = await endpoint(s, events);
  const every = await endpoint(s, events, { txOnly: false });
  const tx = await message(s.ws, await emailOf(s.ws, "transactional"));
  const camp = await message(s.ws, await emailOf(s.ws, "broadcast"));
  for (const m of [tx, camp]) {
    await q(`update email_messages set status = 'sent', sent_at = now() where id = $1`, [m]);
    await q(`update email_messages set status = 'delivered', delivered_at = now() where id = $1`, [m]);
    await q(`update email_messages set status = 'delivered' where id = $1`, [m]);
  }
  await q(`update email_messages set first_open_at = now(), bot_open = true where id = $1`, [camp]);
  await q(`update email_messages set first_open_at = now(), first_click_at = now() where id = $1`, [tx]);
  const a = await sends(txOnly);
  // An open and a click in one update are written in the same moment, so the order between them is not fixed.
  assert.deepEqual(a.map((d) => d.event).sort(), ["email.clicked", "email.delivered", "email.opened", "email.sent"]);
  const sent = a.find((d) => d.event === "email.sent")!;
  assert.equal(sent.body.data.transactional, true);
  assert.equal(sent.body.data.id, tx);
  assert.match(sent.body.id, /^evt_[0-9a-f]{32}$/);
  const b = await sends(every);
  assert.deepEqual(b.map((d) => d.event).sort(), ["email.clicked", "email.delivered", "email.delivered", "email.opened", "email.sent", "email.sent"]);
});

test("person and newsletter events", async () => {
  const s = await setup();
  const ep = await endpoint(s, ["person.created", "person.updated", "person.unsubscribed", "newsletter.subscribed", "newsletter.unsubscribed"]);
  const c = (await q(`insert into contacts (workspace_id, email, email_clean, source) values ($1, 'ana@example.com', 'ana@example.com', 'api') returning id`, [s.ws]))[0].id as string;
  await q(`update contacts set first_name = 'Ana' where id = $1`, [c]);
  await q(`insert into suppressions (workspace_id, email_clean, reason, source) values ($1, 'ana@example.com', 'unsubscribed', 'link')`, [s.ws]);
  await q(`insert into suppressions (workspace_id, email_clean, reason, source) values ($1, 'other@example.com', 'bounced', 'resend')`, [s.ws]);
  const topic = (await q(`insert into topics (workspace_id, name) values ($1, 'Weekly') returning id`, [s.ws]))[0].id as string;
  await q(`insert into subscriptions (workspace_id, contact_id, topic_id, status) values ($1, $2, $3, 'subscribed')`, [s.ws, c, topic]);
  await q(`update subscriptions set status = 'unsubscribed' where contact_id = $1 and topic_id = $2`, [c, topic]);
  const got = (await sends(ep)).map((d) => d.event);
  assert.deepEqual(got, ["person.created", "person.updated", "person.unsubscribed", "newsletter.subscribed", "newsletter.unsubscribed"]);
  assert.equal((await sends(ep))[1].body.data.first_name, "Ana");
});

const eventFlow = (where: object[] = []): Body => ({ ...emptyBody(), trigger: { kind: "event", name: "order_placed", where } as Body["trigger"], steps: [{ id: "t1", kind: "route" }] as Body["steps"] });

test("an API event starts its workflow once; its tests filter; a repeat key starts nothing; an unknown person needs add_contact", async () => {
  const s = await setup();
  const body = eventFlow([{ field: "total", op: "gt", value: "10" }]);
  const wf = (await q(`insert into workflows (workspace_id, name, draft) values ($1, 'Orders', $2) returning id`, [s.ws, JSON.stringify(body)]))[0].id as string;
  await q(`select workflow_publish($1, $2, $3, '[]')`, [wf, s.user, JSON.stringify(body)]);
  assert.equal((await q(`select trigger_kind from workflows where id = $1`, [wf]))[0].trigger_kind, "event");
  const add = (props: object, key: string | null, addContact = true) =>
    q(`select api_event_add($1, 'order_placed', 'Ana@Example.com', $2, '{"first_name":"Ana","plan":"pro"}', $3, $4) a`, [s.ws, JSON.stringify(props), addContact, key]).then((r) => r[0].a);
  await assert.rejects(add({ total: 5 }, null, false), /person_not_found/);
  const small = await add({ total: 5 }, null);
  assert.equal(small.workflows, 0, "the test fails for a small order");
  const [person] = await q(`select first_name, source, fields from contacts where id = $1`, [small.contact_id]);
  assert.deepEqual(person, { first_name: "Ana", source: "api", fields: { plan: "pro" } });
  const [x, y] = await Promise.all([add({ total: 42 }, "order-1042"), add({ total: 42 }, "order-1042")]);
  assert.equal(x.id, y.id);
  assert.deepEqual([x.repeat, y.repeat].sort(), [false, true]);
  const runs = await q(`select key from workflow_runs where workflow_id = $1`, [wf]);
  assert.deepEqual(runs.map((r) => r.key), [`ev:${x.id}`]);
  const props = (await q(`select workflow_run_event(id) p from workflow_runs where workflow_id = $1`, [wf]))[0].p;
  assert.deepEqual(props, { total: 42 });
  const names = (await q(`select api_event_names($1) n`, [s.ws]))[0].n;
  assert.equal(names[0].name, "order_placed");
});

test("event tests: is, one_of, numbers, filled", async () => {
  const m = async (props: object, where: object[]) => (await q(`select event_where_match($1, $2) m`, [JSON.stringify(props), JSON.stringify(where)]))[0].m as boolean;
  assert.equal(await m({ plan: "Pro" }, [{ field: "plan", op: "is", value: "pro" }]), true);
  assert.equal(await m({ plan: "free" }, [{ field: "plan", op: "one_of", value: ["pro", "team"] }]), false);
  assert.equal(await m({ total: "18.5" }, [{ field: "total", op: "between", value: [10, 20] }]), true);
  assert.equal(await m({ total: "abc" }, [{ field: "total", op: "gt", value: "1" }]), false);
  assert.equal(await m({}, [{ field: "coupon", op: "filled" }]), false);
  assert.equal(await m({}, []), true);
});

test("the request log: a call by key hash is kept and read a page at a time; other workspaces see nothing", async () => {
  const s = await setup();
  const other = await setup();
  const hash = hex(64);
  const key = (await q(`insert into api_keys (workspace_id, name, prefix, key_hash) values ($1, 'App', 'clr_abcd', $2) returning id`, [s.ws, hash]))[0].id as string;
  assert.equal((await q(`select api_request_log($1, 'POST', '/api/v1/emails/send', 400, 12, 'req_1', 'missing_data', 'Missing data: order.') ok`, [hash]))[0].ok, true);
  await q(`select api_request_log($1, 'GET', '/api/v1/me', 200, 3, 'req_2', null, null)`, [hash]);
  assert.equal((await q(`select api_request_log($1, 'GET', '/api/v1/me', 200, 3, 'req_3', null, null) ok`, [hex(64)]))[0].ok, false, "an unknown key writes nothing");
  const page = (await q(`select api_requests_page($1, '4xx', null, null, 10) p`, [s.ws]))[0].p;
  assert.equal(page.length, 1);
  assert.equal(page[0].error_code, "missing_data");
  assert.equal(page[0].key_id, key);
  assert.equal((await q(`select api_requests_page($1, null, null, null, 10) p`, [s.ws]))[0].p.length, 2);
  assert.equal((await q(`select api_requests_page($1, null, null, null, 10) p`, [other.ws]))[0].p.length, 0);
  assert.ok((await q(`select last_used_at from api_keys where id = $1`, [key]))[0].last_used_at);
});

test("an MCP approval is read by a member, taken once, before it runs out", async () => {
  const s = await setup();
  const stranger = await setup();
  const key = (await q(`insert into api_keys (workspace_id, name, prefix, key_hash) values ($1, 'Claude', 'clr_abcd', $2) returning id`, [s.ws, hex(64)]))[0].id as string;
  const token = hex(32);
  await q(`select mcp_approval_add($1, $2, $3, 'send_email', '{"email":"receipt","to":"ana@example.com"}', '{"subject":"Hi"}')`, [s.ws, key, sha(token)]);
  const read = (await q(`select mcp_approval_read($1) a`, [sha(token)]))[0].a;
  assert.equal(read.tool, "send_email");
  assert.equal(read.key_name, "Claude");
  assert.equal((await q(`select mcp_approval_take($1, $2) a`, [sha(token), stranger.user]))[0].a, null, "someone outside the workspace can't");
  const took = await Promise.all([q(`select mcp_approval_take($1, $2) a`, [sha(token), s.user]), q(`select mcp_approval_take($1, $2) a`, [sha(token), s.user])]);
  assert.equal(took.filter((r) => r[0].a).length, 1, "two clicks at once send once");
  const late = hex(32);
  await q(`select mcp_approval_add($1, $2, $3, 'send_test_email', '{}', '{}')`, [s.ws, key, sha(late)]);
  await q(`update mcp_approvals set expires_at = now() - interval '1 minute' where token_hash = $1`, [sha(late)]);
  assert.equal((await q(`select mcp_approval_take($1, $2) a`, [sha(late), s.user]))[0].a, null);
});
