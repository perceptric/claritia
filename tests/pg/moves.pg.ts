// Move from another tool on a real database (supabase/migrations/188_moves.sql, src/lib/sources/moves.ts, run.ts):
// saved API pages from Mailchimp, Kit and beehiiv go through the real movers, runMove and move_apply. Someone who
// unsubscribed in one list stays unsubscribed even when another list says subscribed; cleaned addresses are
// suppressed; pending people come across with no consent; a page that fails is read again from the same place with
// nothing doubled; a second move reuses the same lists; beehiiv makes a newsletter with its past issues in the
// archive; a tool that turns the key down ends the move as failed, and Try again carries on.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import pg from "pg";
import { seal } from "../../src/lib/seal.ts";
import { MOVERS } from "../../src/lib/sources/moves.ts";
import { deps, runMove, type RunOpts } from "../../src/lib/sources/run.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";
import { movePage } from "../../worker-intel/jobs/sources.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const SECRET = "s".repeat(40);
const MAX_PAGES = 40;
const pool = new pg.Pool({ connectionString: url, max: 6 });
const rpc = pgRpc(pool);
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());
before(() => {
  process.env.SECRETS_KEY = SECRET;
});

const page = (name: string) => readFileSync(new URL(`../fixtures/moves/${name}.json`, import.meta.url), "utf8");

/** The tools' APIs, from saved pages. `failOnce`: a page that answers 400 the first time it's asked for. */
function api(o: { failOnce?: string; deny?: boolean } = {}) {
  const failed = new Set<string>();
  const calls: string[] = [];
  const fetcher = (async (input: string | URL | Request) => {
    const u = new URL(String(input instanceof Request ? input.url : input));
    const s = u.pathname + "?" + u.searchParams.toString();
    calls.push(s);
    const json = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "application/json" } });
    if (o.deny) return json('{"title":"API Key Invalid"}', 401);
    if (o.failOnce && s.includes(o.failOnce) && !failed.has(s)) {
      failed.add(s);
      return json('{"detail":"Something broke"}', 400);
    }
    const p = u.pathname;
    const sp = u.searchParams;
    if (p === "/3.0/lists") return json(page("mailchimp_lists"));
    const mc = p.match(/^\/3\.0\/lists\/(\w+)\/members$/);
    if (mc) return json(page(`mailchimp_${mc[1]}_${sp.get("offset")}`));
    if (p === "/v3/subscribers") return json(page(sp.get("subscriber_state") === "cancelled" ? "kit_cancelled_1" : "kit_subscribers_1"));
    if (p === "/v3/tags") return json(page("kit_tags"));
    const kt = p.match(/^\/v3\/tags\/(\d+)\/subscriptions$/);
    if (kt) return json(page(`kit_tag_${kt[1]}`));
    if (p === "/v2/publications") return json(page("beehiiv_pubs"));
    if (p === "/v2/publications/pub_1/subscriptions") return json(page(sp.get("cursor") === "c2" ? "beehiiv_subs_2" : "beehiiv_subs_1"));
    if (p === "/v2/publications/pub_1/posts") return json(page("beehiiv_posts_1"));
    return json('{"error":"not found"}', 404);
  }) as typeof fetch;
  return { fetcher, calls };
}

const opts = (fetcher: typeof fetch): RunOpts => ({ rpc, clean: async () => ({ custom: [] }) as never, fetcher, sleep: async () => {} });

async function as<T>(user: string, sql: string, p: unknown[] = []): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user]);
    return (await c.query(sql, p)).rows[0] as T;
  } finally {
    await c.query(`select set_config('request.jwt.claim.sub', '', false)`);
    c.release();
  }
}

async function setup(kind: "mailchimp" | "kit" | "beehiiv") {
  const ws = randomUUID();
  const owner = randomUUID();
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'pro')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [owner, `${owner}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, owner]);
  const source = (await q(`insert into sources (workspace_id, kind, name) values ($1, $2, $2) returning id`, [ws, kind]))[0].id as string;
  await q(`insert into source_secrets (source_id, sealed, hook_sealed) values ($1, $2, $3)`, [
    source,
    seal(JSON.stringify({ type: "key", values: { api_key: "k123-us21" } })),
    seal(JSON.stringify({ token: randomBytes(8).toString("hex"), secret: null })),
  ]);
  return { ws, owner, source };
}
type S = Awaited<ReturnType<typeof setup>>;

/** What the Apps page does: find what's there, pick it all, start. */
async function start(s: S, fetcher: typeof fetch) {
  const d = (await deps(opts(fetcher), s.source))!;
  const found = await MOVERS[d.ctx.source.kind as "mailchimp"].found(d.ctx);
  return (await as<{ id: string }>(s.owner, `select move_start($1, $2, $3) id`, [s.ws, s.source, JSON.stringify(found)])).id;
}

/** The move_page jobs, one after another, retrying a page that throws. */
async function drain(id: string, fetcher: typeof fetch) {
  let errors = 0;
  for (let i = 0; i < MAX_PAGES; i++) {
    try {
      if (!(await runMove(opts(fetcher), id)).more) return errors;
    } catch (e) {
      if (process.env.MOVE_DEBUG) console.error(e);
      errors++;
    }
  }
  throw new Error("The move never finished");
}

const contact = async (s: S, email: string) => (await q(`select id, first_name, last_name, created_at, fields from contacts where workspace_id = $1 and email_clean = $2 and deleted_at is null`, [s.ws, email]))[0];
const basis = async (cid: string) => (await q(`select basis from consents where contact_id = $1 and channel = 'email' order by at desc, id desc limit 1`, [cid]))[0]?.basis as string | undefined;
const suppressed = async (s: S, email: string) => (await q(`select reason from suppressions where workspace_id = $1 and email_clean = $2`, [s.ws, email]))[0]?.reason as string | undefined;
const membersOf = async (s: S, name: string) =>
  (await q(`select c.email_clean e, m.added_at from list_members m join lists l on l.id = m.list_id join contacts c on c.id = m.contact_id where l.workspace_id = $1 and l.name = $2 order by 1`, [s.ws, name])).map((r) => r.e as string);

test("Mailchimp: lists come across with consent, tags and dates; whoever left stays out", async () => {
  const s = await setup("mailchimp");
  const { fetcher } = api();
  const id = await start(s, fetcher);
  assert.equal(await drain(id, fetcher), 0);
  const [m] = await q(`select status, counts from moves where id = $1`, [id]);
  assert.equal(m.status, "done");
  assert.equal(m.counts.people, 7);

  // Ben unsubscribed from Customers; Webinar still says subscribed. He stays unsubscribed everywhere.
  const ben = await contact(s, "ben@juniper.io");
  assert.equal(await suppressed(s, "ben@juniper.io"), "unsubscribed");
  assert.notEqual(await basis(ben.id), "opt_in");
  assert.deepEqual(await membersOf(s, "Webinar"), ["ana@juniper.io"]);
  assert.equal(await suppressed(s, "cleo@juniper.io"), "cleaned");

  const dan = await contact(s, "dan@juniper.io");
  assert.equal(await basis(dan.id), undefined);
  assert.deepEqual(await membersOf(s, "Customers"), ["ana@juniper.io", "eve@juniper.io"]);

  const ana = await contact(s, "ana@juniper.io");
  assert.equal(ana.first_name, "Ana");
  assert.equal(await basis(ana.id), "opt_in");
  assert.deepEqual(ana.fields.tags, ["Paid", "VIP", "Webinar"]);
  assert.equal(new Date(ana.created_at).toISOString(), "2021-03-04T10:00:00.000Z");
  const [added] = await q(`select m.added_at from list_members m join lists l on l.id = m.list_id where l.workspace_id = $1 and l.name = 'Customers' and m.contact_id = $2`, [s.ws, ana.id]);
  assert.equal(new Date(added.added_at).toISOString(), "2021-03-04T10:00:00.000Z");

  // Joining a moved list starts no workflow.
  assert.equal((await q(`select 1 from contact_events where workspace_id = $1 and kind = 'list.joined'`, [s.ws])).length, 0);
});

test("a page that fails is read again from the same place, and nothing is doubled", async () => {
  const s = await setup("mailchimp");
  const { fetcher, calls } = api({ failOnce: "offset=1000" });
  const id = await start(s, fetcher);
  assert.equal(await drain(id, fetcher), 1);
  assert.equal(calls.filter((c) => c.includes("/lists/a1/members") && c.includes("offset=1000")).length, 2);
  assert.equal(calls.filter((c) => c.includes("/lists/a1/members") && c.includes("offset=0")).length, 1);
  assert.deepEqual(await membersOf(s, "Customers"), ["ana@juniper.io", "eve@juniper.io"]);
  const [m] = await q(`select status, counts from moves where id = $1`, [id]);
  assert.equal(m.status, "done");
  assert.equal(m.counts.people, 7);
});

test("moving again reuses the lists and adds nothing", async () => {
  const s = await setup("mailchimp");
  const { fetcher } = api();
  await drain(await start(s, fetcher), fetcher);
  const before = await q(`select (select count(*) from lists where workspace_id = $1) l, (select count(*) from list_members where workspace_id = $1) m, (select count(*) from consents where workspace_id = $1) c, (select count(*) from contacts where workspace_id = $1) p`, [s.ws]);
  const second = await start(s, fetcher);
  await drain(second, fetcher);
  const again = await q(`select (select count(*) from lists where workspace_id = $1) l, (select count(*) from list_members where workspace_id = $1) m, (select count(*) from consents where workspace_id = $1) c, (select count(*) from contacts where workspace_id = $1) p`, [s.ws]);
  assert.deepEqual(again, before);
  await assert.rejects(as(s.owner, `select move_start($1, $2, $3)`, [s.ws, s.source, JSON.stringify([])]), /Pick what to move/);
});

test("a stranger can't start a move", async () => {
  const s = await setup("mailchimp");
  await assert.rejects(as(randomUUID(), `select move_start($1, $2, $3)`, [s.ws, s.source, JSON.stringify([{ id: "a1", name: "Customers", size: 1 }])]), /owner/);
});

test("Kit: active people subscribed, cancelled people suppressed, tags added to people already moved", async () => {
  const s = await setup("kit");
  const { fetcher } = api();
  const id = await start(s, fetcher);
  await drain(id, fetcher);
  assert.deepEqual(await membersOf(s, "Kit subscribers"), ["fay@juniper.io", "gus@juniper.io"]);
  assert.equal(await suppressed(s, "hal@juniper.io"), "unsubscribed");
  const fay = await contact(s, "fay@juniper.io");
  assert.equal(fay.last_name, "Lo");
  assert.deepEqual(fay.fields.tags, ["Course"]);
  assert.equal(await contact(s, "nobody@juniper.io"), undefined);
});

test("beehiiv: a newsletter with its people and its past issues in the archive", async () => {
  const s = await setup("beehiiv");
  const { fetcher } = api();
  const id = await start(s, fetcher);
  await drain(id, fetcher);
  const [pub] = await q(`select p.topic_id, p.slug from publications p join topics t on t.id = p.topic_id where p.workspace_id = $1 and t.name = 'Field Notes'`, [s.ws]);
  assert.ok(pub);
  const subs = (await q(`select c.email_clean e from subscriptions u join contacts c on c.id = u.contact_id where u.topic_id = $1 and u.status = 'subscribed' order by 1`, [pub.topic_id])).map((r) => r.e);
  assert.deepEqual(subs, ["ivy@juniper.io", "lea@juniper.io"]);
  assert.equal(await suppressed(s, "jon@juniper.io"), "unsubscribed");
  const kai = await contact(s, "kai@juniper.io");
  assert.equal(await basis(kai.id), undefined);
  const ivy = await contact(s, "ivy@juniper.io");
  assert.equal(ivy.fields.job_title, "Editor");
  assert.deepEqual(ivy.fields.tags, ["Founding"]);
  const [arch] = await q(`select newsletter_public($1) p`, [pub.slug]);
  assert.deepEqual(arch.p.issues.map((i: { subject: string }) => i.subject), ["Issue one"]);
  // A second move doesn't add the issue twice or make a second newsletter.
  await drain(await start(s, fetcher), fetcher);
  assert.equal((await q(`select 1 from emails where workspace_id = $1 and import_key is not null`, [s.ws])).length, 1);
  assert.equal((await q(`select 1 from publications where workspace_id = $1`, [s.ws])).length, 1);
});

test("a tool that turns the key down ends the move as failed, and Try again carries on", async () => {
  const s = await setup("mailchimp");
  const id = await start(s, api().fetcher);
  const job = { id: randomUUID(), workspace_id: s.ws, kind: "move_page", key: `${id}:0`, payload: { move_id: id }, attempts: 1, max_attempts: 5 };
  await assert.rejects(movePage(pool, rpc, { fetcher: api({ deny: true }).fetcher, sleep: async () => {} })(job, new AbortController().signal));
  const [m] = await q(`select status, error from moves where id = $1`, [id]);
  assert.equal(m.status, "failed");
  assert.match(m.error, /API Key Invalid|Sign in again/);
  await as(s.owner, `select move_resume($1)`, [id]);
  const ok = api().fetcher;
  await drain(id, ok);
  assert.equal((await q(`select status from moves where id = $1`, [id]))[0].status, "done");
  assert.deepEqual(await membersOf(s, "Customers"), ["ana@juniper.io", "eve@juniper.io"]);
});
