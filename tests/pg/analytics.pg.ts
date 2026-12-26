// Performance on a real database (supabase/migrations/189_analytics.sql, 249_performance_any_size.sql): every number from
// workspace_analytics is checked against hand-made rows. Opens from bots don't count, test sends don't count, everyone
// with an address counts (on a list or not), spam and test fills don't count, canceled meetings aren't bookings, and
// rows from before the period land in the period before. Then performance_emails: each email once over every page,
// workflows with their emails inside, and what can't be tracked.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 4 });
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());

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

type Counts = { sent: number; delivered: number; tracked: number; opened: number; clickable: number; clicked: number; unsubscribed: number };
type A = {
  days: number;
  people: number;
  people_before: number;
  now: Counts;
  before: Counts;
  last_at: string | null;
  domain: boolean;
  paused: { campaigns: boolean; tx: boolean } | null;
  recent: { to_email: string; name: string; tx: boolean; tracked: boolean; clickable: boolean; workflow_id: string | null }[];
  growth: { series: { d: string; n: number }[]; before: { d: string; n: number }[]; joined: number; left: number };
  emails: { name: string; sent: number; opened: number; clicked: number }[];
  workflows: { name: string; finished: number; started: number }[];
  sources: { source: string; n: number }[];
  forms: { name: string; fills: number; bookings: number }[];
  week: { meetings: number; fills: number; people: number; sent: number };
};

async function setup() {
  const ws = randomUUID();
  const owner = randomUUID();
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [owner, `${owner}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, owner]);
  const person = async (email: string, source: string, ago: string) =>
    (await q(`insert into contacts (workspace_id, email, email_clean, source, created_at) values ($1, $2, $2, $3, now() - $4::interval) returning id`, [ws, email, source, ago]))[0].id as string;
  const list = (await q(`insert into lists (workspace_id, name) values ($1, 'Customers') returning id`, [ws]))[0].id as string;
  const join = (c: string, ago: string) => q(`insert into list_members (list_id, contact_id, workspace_id, added_at) values ($1, $2, $3, now() - $4::interval)`, [list, c, ws, ago]);

  const ana = await person("ana@j.io", "form", "2 days");
  const ben = await person("ben@j.io", "form", "3 days");
  const cy = await person("cy@j.io", "shopify", "10 days");
  const old = await person("old@j.io", "import", "100 days");
  const gone = await person("gone@j.io", "form", "5 days");
  await join(ana, "2 days");
  await join(ben, "3 days");
  await join(cy, "10 days");
  await join(old, "100 days");
  await join(gone, "5 days");
  // Gone unsubscribed: still a contact, as Audiences counts everyone, and one who left.
  await q(`insert into suppressions (workspace_id, email_clean, reason, source, at) values ($1, 'gone@j.io', 'unsubscribed', 'email', now() - interval '1 day')`, [ws]);

  const email = async (name: string, kind: string) => (await q(`insert into emails (workspace_id, name, kind, subject, html, text, status) values ($1, $2, $3, 'Hi', '<p>x</p>', 'x', 'sent') returning id`, [ws, name, kind]))[0].id as string;
  const spring = await email("Spring", "broadcast");
  const summer = await email("Summer", "broadcast");
  const test = await email("Proof", "test");
  const msg = (e: string, c: string, ago: string, o: { open?: boolean; bot?: boolean; click?: boolean } = {}) =>
    q(
      `insert into email_messages (workspace_id, email_id, contact_id, to_email, dedupe, status, sent_at, first_open_at, bot_open, first_click_at)
       values ($1, $2, $3, 'x@j.io', $4, 'sent', now() - $5::interval, case when $6 then now() else null end, $7, case when $8 then now() else null end)`,
      [ws, e, c, randomUUID(), ago, !!o.open, !!o.bot, !!o.click],
    );
  // In the last 30 days: Spring 2 sent, 1 real open, 1 click; Summer 2 sent, 1 bot open, 0 clicks. A test send.
  await msg(spring, ana, "1 day", { open: true, click: true });
  await msg(spring, ben, "1 day");
  await msg(summer, ana, "20 days", { open: true, bot: true });
  await msg(summer, cy, "20 days");
  await msg(test, ana, "1 day", { open: true, click: true });
  // The 30 days before: one sent and opened.
  await msg(spring, old, "40 days", { open: true });

  const wf = (await q(`insert into workflows (workspace_id, name) values ($1, 'Welcome') returning id`, [ws]))[0].id as string;
  const run = (c: string, status: string) =>
    q(`insert into workflow_runs (workspace_id, workflow_id, version, key, contact_id, status, started_at, ended_at) values ($1, $2, 1, $3, $4, $5, now() - interval '2 days', case when $5 = 'done' then now() - interval '1 day' end)`, [ws, wf, randomUUID(), c, status]);
  await run(ana, "done");
  await run(ben, "done");
  await run(cy, "waiting");

  const form = (await q(`insert into forms (workspace_id, name) values ($1, 'Demo request') returning id`, [ws]))[0].id as string;
  const fill = async (o: { spam?: boolean; test?: boolean } = {}) =>
    (await q(`insert into submissions (workspace_id, form_id, form_version, idem_key, spam, test, created_at) values ($1, $2, 1, $3, $4, $5, now() - interval '1 day') returning id`, [ws, form, randomUUID(), !!o.spam, !!o.test]))[0].id as string;
  const f1 = await fill();
  const f2 = await fill();
  await fill({ spam: true });
  await fill({ test: true });
  const host = owner;
  const meet = (sub: string, status: string) =>
    q(
      `insert into meetings (workspace_id, hosts, guest_email, start_at, end_at, block_start, block_end, source, token_hash, submission_id, status)
       values ($1, array[$5::uuid], 'g@j.io', now() + interval '1 day', now() + interval '1 day 30 minutes', now() + interval '1 day', now() + interval '1 day 30 minutes', 'form', $2, $3, $4)`,
      [ws, randomUUID(), sub, status, host],
    );
  await meet(f1, "booked");
  await meet(f2, "canceled");
  return { ws, owner };
}

test("every number matches the rows it comes from", async () => {
  const s = await setup();
  const a = await as<{ a: A }>(s.owner, `select workspace_analytics($1, 30) a`, [s.ws]).then((r) => r.a);
  assert.equal(a.days, 30);
  assert.equal(a.people, 5);
  assert.equal(a.people_before, 1);
  assert.deepEqual(a.now, { sent: 4, delivered: 0, tracked: 4, opened: 1, clickable: 4, clicked: 1, unsubscribed: 0 });
  assert.deepEqual(a.before, { sent: 1, delivered: 0, tracked: 1, opened: 1, clickable: 1, clicked: 0, unsubscribed: 0 });
  assert.equal(a.domain, false);
  assert.equal(a.recent.length, 4);
  assert.equal(a.growth.joined, 4);
  assert.equal(a.growth.left, 1);
  assert.equal(a.growth.series.length, 30);
  assert.equal(a.growth.series[0].n, 1);
  assert.equal(a.growth.series.at(-1)!.n, 5);
  assert.deepEqual([a.growth.before.length, a.growth.before[0].n, a.growth.before.at(-1)!.n], [30, 1, 1]);
  assert.deepEqual(a.emails.map((e) => [e.name, e.sent, e.opened, e.clicked]), [["Spring", 2, 1, 1], ["Summer", 2, 0, 0]]);
  assert.deepEqual(a.workflows.map((w) => [w.name, w.finished, w.started]), [["Welcome", 2, 3]]);
  assert.deepEqual(a.sources, [{ source: "form", n: 3 }, { source: "shopify", n: 1 }]);
  assert.deepEqual(a.forms.map((f) => [f.name, f.fills, f.bookings]), [["Demo request", 2, 1]]);
  assert.deepEqual(a.week, { meetings: 1, fills: 2, people: 3, sent: 2 });
});

test("12 months reaches back further, and a stranger sees nothing", async () => {
  const s = await setup();
  const a = await as<{ a: A }>(s.owner, `select workspace_analytics($1, 365) a`, [s.ws]).then((r) => r.a);
  assert.equal(a.people_before, 0);
  assert.equal(a.now.sent, 5);
  assert.deepEqual(a.sources.find((x) => x.source === "import"), { source: "import", n: 1 });
  await assert.rejects(as(randomUUID(), `select workspace_analytics($1, 30)`, [s.ws]), /Workspace not found/);
});

// Performance at any size (249) -------------------------------------------------------------------------------------

type Row = { id: string; kind: string; name: string; sent: number; tracked: number; opened: number; clickable: number; clicked: number; attention: boolean; steps: { name: string; sent: number; attention: boolean }[] };
type Emails = { total: number; counts: Record<string, number>; rows: Row[] };

async function empty() {
  const ws = randomUUID();
  const owner = randomUUID();
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [owner, `${owner}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, owner]);
  const email = async (name: string, kind: string, marketing = true, subject = "Hi") =>
    (await q(`insert into emails (workspace_id, name, kind, subject, html, text, status, marketing) values ($1, $2, $3, $4, '<p>x</p>', 'x', 'sent', $5) returning id`, [ws, name, kind, subject, marketing]))[0].id as string;
  /** `n` sends of one email; the first ones opened, clicked or bounced. */
  const send = (e: string, n: number, o: { opened?: number; clicked?: number; bounced?: number; test?: boolean; tx?: boolean; finished?: boolean; ago?: string } = {}) =>
    q(
      `insert into email_messages (workspace_id, email_id, to_email, dedupe, status, sent_at, first_open_at, first_click_at, test, tx, tx_extra)
       select $1, $2, 'p' || i || '@j.io', gen_random_uuid()::text, case when i <= $6 then 'bounced' else 'delivered' end, now() - $10::interval - i * interval '1 second',
              case when i <= $4 then now() end, case when i <= $5 then now() end, $7, $8, case when $9 then '{"finished": true}'::jsonb end
       from generate_series(1, $3::int) i`,
      [ws, e, n, o.opened ?? 0, o.clicked ?? 0, o.bounced ?? 0, !!o.test, !!o.tx, !!o.finished, o.ago ?? "1 day"],
    );
  const report = (days = 30) => as<{ a: A }>(owner, `select workspace_analytics($1, $2) a`, [ws, days]).then((r) => r.a);
  const list = (o: { kind?: string; q?: string; sort?: string; turned?: boolean; offset?: number; limit?: number; days?: number } = {}) =>
    as<{ e: Emails }>(owner, `select performance_emails($1, $2, $3, $4, $5, $6, $7, $8) e`, [ws, o.days ?? 30, o.kind ?? "all", o.q ?? "", o.sort ?? "last", o.turned ?? false, o.offset ?? 0, o.limit ?? 10]).then((r) => r.e);
  return { ws, owner, email, send, report, list };
}

test("an app's emails count, tests don't, and what can't be seen isn't zero", async () => {
  const s = await empty();
  const receipt = await s.email("Receipt", "transactional", false);
  await s.send(receipt, 3, { tx: true });
  await s.send(receipt, 1, { tx: true, finished: true });
  await s.send(receipt, 5, { tx: true, test: true });
  // Added by the app, on no list: still a contact.
  await q(`insert into contacts (workspace_id, email, email_clean, source) values ($1, 'ana@j.io', 'ana@j.io', 'api')`, [s.ws]);
  const a = await s.report();
  assert.deepEqual(a.now, { sent: 4, delivered: 4, tracked: 0, opened: 0, clickable: 3, clicked: 0, unsubscribed: 0 });
  assert.equal(a.people, 1);
  assert.equal(a.week.sent, 4);
  assert.deepEqual(a.recent.map((r) => [r.name, r.tx, r.tracked]), Array(4).fill(["Receipt", true, false]));
  assert.equal(a.recent.filter((r) => r.clickable).length, 3);
  const e = await s.list();
  assert.deepEqual(e.rows.map((r) => [r.name, r.kind, r.sent, r.tracked, r.clickable]), [["Receipt", "transactional", 4, 0, 3]]);
});

test("a workflow is one row with its emails inside, whatever version sent them", async () => {
  const s = await empty();
  const wf = (await q(`insert into workflows (workspace_id, name) values ($1, 'Welcome') returning id`, [s.ws]))[0].id as string;
  const step = async (version: number, id: string, subject: string) => {
    const e = await s.email(`Welcome: ${subject}`, "journey", true, subject);
    await q(`insert into workflow_emails (workflow_id, version, step_id, email_id) values ($1, $2, $3, $4)`, [wf, version, id, e]);
    return e;
  };
  await s.send(await step(1, "a", "Hello"), 40, { opened: 10 });
  await s.send(await step(2, "a", "Hello again"), 20, { opened: 5 });
  await s.send(await step(2, "b", "Day two"), 60, { bounced: 6 });
  await s.send(await s.email("Spring", "broadcast"), 2, { ago: "3 days" });
  // Its workflow was deleted: the email still counts, on its own.
  await s.send(await s.email("Old: Bye", "journey"), 1, { ago: "4 days" });
  const e = await s.list();
  assert.deepEqual(e.rows.map((r) => [r.name, r.kind, r.sent, r.steps.map((x) => [x.name, x.sent])]), [
    ["Welcome", "workflow", 120, [["Hello again", 60], ["Day two", 60]]],
    ["Spring", "campaign", 2, []],
    ["Old: Bye", "workflow", 1, []],
  ]);
  assert.deepEqual(e.counts, { all: 3, campaign: 1, workflow: 2, transactional: 0, attention: 1 });
  assert.deepEqual((await s.list({ q: "day TWO" })).rows.map((r) => r.name), ["Welcome"]);
  assert.deepEqual((await s.list({ q: "100%_" })).rows, []);
  assert.equal((await s.report()).now.sent, 123);
});

test("every page shows each email once, and the totals match the report", async () => {
  const s = await empty();
  for (let i = 0; i < 37; i++) await s.send(await s.email(`Email ${i}`, i % 3 ? "broadcast" : "transactional", i % 3 > 0), 1 + (i % 4), { ago: "2 days" });
  const pages = await Promise.all([0, 10, 20, 30, 40].map((offset) => s.list({ offset })));
  assert.deepEqual(pages.map((p) => p.rows.length), [10, 10, 10, 7, 0]);
  const rows = pages.flatMap((p) => p.rows);
  assert.equal(new Set(rows.map((r) => r.id)).size, 37);
  assert.equal(rows.reduce((n, r) => n + r.sent, 0), (await s.report()).now.sent);
  assert.equal((await s.list({ kind: "transactional" })).total, 13);
  assert.equal((await s.list({ limit: 500 })).rows.length, 37);
});

test("a rate never puts one lucky send on top, and trouble shows from 50 sends", async () => {
  const s = await empty();
  await s.send(await s.email("Lucky", "broadcast"), 1, { opened: 1, clicked: 1 });
  await s.send(await s.email("Good", "broadcast"), 100, { opened: 60, clicked: 20 });
  await s.send(await s.email("Fair", "broadcast"), 100, { opened: 30, clicked: 5, bounced: 5 });
  await s.send(await s.email("Bad", "broadcast"), 100, { opened: 10, clicked: 1, bounced: 6 });
  await s.send(await s.email("Few", "broadcast"), 10, { bounced: 9 });
  await s.send(await s.email("Untracked", "transactional", false), 200, { tx: true });
  const names = async (o: Parameters<typeof s.list>[0]) => (await s.list(o)).rows.map((r) => r.name);
  assert.deepEqual(await names({ sort: "clicked" }), ["Good", "Fair", "Bad", "Untracked", "Lucky", "Few"]);
  assert.deepEqual(await names({ sort: "opened" }), ["Good", "Fair", "Bad", "Untracked", "Lucky", "Few"]);
  assert.deepEqual((await names({ sort: "opened", turned: true })).slice(0, 4), ["Bad", "Fair", "Good", "Untracked"]);
  assert.deepEqual((await names({ sort: "sent" }))[0], "Untracked");
  assert.deepEqual(await names({ kind: "attention" }), ["Bad"]);
});

test("a quiet period says when the last email went, and an outsider gets nothing", async () => {
  const s = await empty();
  const a0 = await s.report();
  assert.deepEqual([a0.last_at, a0.now.sent, a0.recent], [null, 0, []]);
  await s.send(await s.email("Spring", "broadcast"), 2, { ago: "20 days" });
  await s.send(await s.email("Proof", "test"), 1, {});
  const a = await s.report(7);
  assert.equal(a.now.sent, 0);
  assert.equal(Math.round((Date.now() - Date.parse(a.last_at!)) / 86_400_000), 20);
  assert.deepEqual(await s.list({ days: 7 }), { total: 0, counts: { all: 0, campaign: 0, workflow: 0, transactional: 0, attention: 0 }, rows: [] });
  await assert.rejects(as(randomUUID(), `select performance_emails($1)`, [s.ws]), /Workspace not found/);
});
