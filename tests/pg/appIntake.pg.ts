// App intake on a real database (supabase/migrations/186_app_intake.sql, src/lib/sources/apps.ts, run.ts): saved
// webhook bodies go through the real staging and runner, each sent twice and out of order. A repeat is one contact,
// one list member and one event; consent comes only from the tool's marketing field and never from an order; an
// opt-out that lands before the sign-up still wins; a first pull joins the list but starts no workflow; an App event
// starts a workflow; a checkout with no order in the hour becomes Abandoned checkout, once.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import pg from "pg";
import { seal } from "../../src/lib/seal.ts";
import { connectorFor } from "../../src/lib/sources/registry.ts";
import { runHooks } from "../../src/lib/sources/run.ts";
import type { HookEvent } from "../../src/lib/sources/types.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";
import { ctxFor } from "../../worker-intel/jobs/ctx.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const SECRET = "s".repeat(40);
const pool = new pg.Pool({ connectionString: url, max: 6 });
const rpc = pgRpc(pool);
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());
before(() => {
  process.env.SECRETS_KEY = SECRET;
});

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../fixtures/apps/${name}.json`, import.meta.url), "utf8")) as unknown;

/** A workspace with a connected tool and a list picked on it. */
async function setup(kind: string) {
  const ws = randomUUID();
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  // Integrations are on Starter and up (171_plan_locks.sql).
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'pro')`, [ws]);
  const list = (await q(`insert into lists (workspace_id, name) values ($1, 'Customers') returning id`, [ws]))[0].id as string;
  const source = (await q(`insert into sources (workspace_id, kind, name, settings) values ($1, $2, $2, $3) returning id`, [ws, kind, { list_id: list }]))[0].id as string;
  await q(`insert into source_secrets (source_id, sealed, hook_sealed) values ($1, $2, $3)`, [source, seal(JSON.stringify({ type: "hook" })), seal(JSON.stringify({ token: randomBytes(8).toString("hex"), secret: null }))]);
  return { ws, list, source };
}
type S = Awaited<ReturnType<typeof setup>>;

/** Stage a delivery the way the hook route does, then run the source_hook job's work. */
async function deliver(s: S, events: HookEvent[]) {
  await q(`select hook_stage_many($1, $2)`, [s.source, JSON.stringify(events.map((e) => ({ dedupe: e.dedupe, body: e })))]);
  await runHooks({ rpc, clean: (ws) => ctxFor(pool, ws) }, s.source);
}
const shopifyEvents = (name: string, topic: string, id: string) => connectorFor("shopify")!.parse!(fixture(name), new Headers({ "x-shopify-topic": topic, "x-shopify-webhook-id": id }));
const contact = async (s: S, email: string) => (await q(`select id from contacts where workspace_id = $1 and email_clean = $2 and deleted_at is null`, [s.ws, email]))[0]?.id as string | undefined;
const basis = async (cid: string) => (await q(`select basis from consents where contact_id = $1 order by at desc, id limit 1`, [cid]))[0]?.basis as string | undefined;
const events = async (cid: string, name: string) => (await q(`select data from contact_events where contact_id = $1 and kind = 'product.used' and data->>'name' = $2`, [cid, name])).length;
const members = async (s: S) => Number((await q(`select count(*) n from list_members where list_id = $1`, [s.list]))[0].n);
const joins = async (cid: string) => (await q(`select 1 from contact_events where contact_id = $1 and kind = 'list.joined'`, [cid])).length;

test("a Shopify customer sent twice is one contact, one member, one event, with consent", async () => {
  const s = await setup("shopify");
  const e = shopifyEvents("shopify_customer_create", "customers/create", "w1");
  await deliver(s, e);
  await deliver(s, e);
  const cid = await contact(s, "bob@biller.com");
  assert.ok(cid);
  assert.equal(await members(s), 1);
  assert.equal(await events(cid!, "shopify.customer"), 1);
  assert.equal(await basis(cid!), "opt_in");
});

test("an opt-out that lands before the sign-up still wins", async () => {
  const s = await setup("shopify");
  await deliver(s, shopifyEvents("shopify_customer_update_unsub", "customers/update", "w2"));
  await deliver(s, shopifyEvents("shopify_customer_create", "customers/create", "w1"));
  const cid = await contact(s, "bob@biller.com");
  const sup = await q(`select reason, source from suppressions where workspace_id = $1 and email_clean = 'bob@biller.com'`, [s.ws]);
  assert.deepEqual(sup, [{ reason: "unsubscribed", source: "shopify" }]);
  assert.notEqual(await basis(cid!), "opt_in");
});

test("an order never turns consent on, and starts an App event workflow", async () => {
  const s = await setup("shopify");
  const wf = (await q(`insert into workflows (workspace_id, name, status, live_version, trigger_kind, live_at) values ($1, 'Thanks', 'live', 1, 'product', now() - interval '1 minute') returning id`, [s.ws]))[0].id as string;
  await q(`insert into workflow_versions (workflow_id, workspace_id, version, body) values ($1, $2, 1, $3)`, [wf, s.ws, { trigger: { kind: "product", events: ["shopify.order"] }, steps: [], entry: { mode: "once" } }]);
  await deliver(s, shopifyEvents("shopify_order_create", "orders/create", "w3"));
  const cid = await contact(s, "jon@example.com");
  assert.equal(await basis(cid!), undefined);
  await q(`select workflow_scan()`);
  await q(`select workflow_scan()`);
  const runs = await q(`select contact_id from workflow_runs where workflow_id = $1`, [wf]);
  assert.deepEqual(runs.map((r) => r.contact_id), [cid]);
});

test("a checkout with no order is abandoned once; one followed by an order isn't", async () => {
  const s = await setup("shopify");
  await deliver(s, shopifyEvents("shopify_checkout_create", "checkouts/create", "w4"));
  const cid = (await contact(s, "jon@example.com"))!;
  const [job] = await q(`select payload from jobs where kind = 'app_checkout' and key = $1`, [`checkout:${s.source}:cfd3c1a1b2`]);
  assert.ok(job, "the hour check is queued");
  const due = async () => (await q(`select app_checkout_due($1, $2, 'cfd3c1a1b2', $3) r`, [s.source, cid, job.payload.data]))[0].r as boolean;
  assert.equal(await due(), true);
  assert.equal(await due(), false);
  assert.equal(await events(cid, "shopify.checkout_abandoned"), 1);

  const s2 = await setup("shopify");
  await deliver(s2, shopifyEvents("shopify_checkout_create", "checkouts/create", "w4"));
  await deliver(s2, shopifyEvents("shopify_order_create", "orders/create", "w3"));
  const c2 = (await contact(s2, "jon@example.com"))!;
  assert.equal((await q(`select app_checkout_due($1, $2, 'cfd3c1a1b2', '{}') r`, [s2.source, c2]))[0].r, false);
  assert.equal(await events(c2, "shopify.checkout_abandoned"), 0);
});

test("a first pull joins the list but starts nothing", async () => {
  const s = await setup("shopify");
  await q(`select app_intake($1, $2)`, [s.source, JSON.stringify([{ email: "old@shop.dev", marketing: true, backfill: true }])]);
  const cid = (await contact(s, "old@shop.dev"))!;
  assert.equal(await members(s), 1);
  assert.equal(await joins(cid), 0);
  assert.equal(await basis(cid), "opt_in");
  await q(`select app_intake($1, $2)`, [s.source, JSON.stringify([{ email: "new@shop.dev", event: "shopify.customer" }])]);
  assert.equal(await joins((await contact(s, "new@shop.dev"))!), 1);
});

test("each sign-in and website tool's saved body lands on a contact with its event", async () => {
  const cases: [string, string, string, string][] = [
    ["clerk", "clerk_user_created", "example@example.org", "signup"],
    ["auth0", "auth0_log_stream", "ada@lovelace.dev", "signup"],
    ["supabase_auth", "supabase_auth_insert", "grace@hopper.dev", "signup"],
    ["framer", "framer_form", "alan@bletchley.dev", "website.form"],
    ["wix", "wix_automation", "linus@kernel.dev", "website.form"],
    ["ghost", "ghost_member_added", "margaret@hamilton.dev", "signup"],
    ["stripe", "stripe_customer_created", "jenny.rosen@example.com", "stripe.customer"],
  ];
  for (const [kind, name, email, event] of cases) {
    const s = await setup(kind);
    const e = connectorFor(kind)!.parse!(fixture(name), new Headers({ "svix-id": "msg_1" }));
    await deliver(s, e);
    await deliver(s, e);
    const cid = await contact(s, email);
    assert.ok(cid, kind);
    assert.equal(await events(cid!, event), 1, kind);
    assert.equal(await members(s), 1, kind);
    assert.equal(await basis(cid!), kind === "ghost" ? "opt_in" : undefined, kind);
  }
});

test("a newsletter's list or another workspace's list is never joined", async () => {
  const s = await setup("clerk");
  const other = await setup("clerk");
  await q(`update sources set settings = $2 where id = $1`, [s.source, { list_id: other.list }]);
  await q(`select app_intake($1, $2)`, [s.source, JSON.stringify([{ email: "x@y.dev", event: "signup" }])]);
  assert.equal(await members(other), 0);
  assert.ok(await contact(s, "x@y.dev"));
});
