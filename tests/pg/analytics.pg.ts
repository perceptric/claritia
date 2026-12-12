// Analytics and Home on a real database (supabase/migrations/189_analytics.sql, G8 and G9): every number from
// workspace_analytics is checked against hand-made rows. Opens from bots don't count, test sends don't count, a
// suppressed person isn't "on your lists", spam and test fills don't count, canceled meetings aren't bookings, and
// rows from before the period land in the period before.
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

type A = {
  days: number;
  people: number;
  people_before: number;
  now: { sent: number; opened: number; clicked: number };
  before: { sent: number; opened: number; clicked: number };
  growth: { series: { d: string; n: number }[]; joined: number; left: number };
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
  // Gone unsubscribed: not on your lists any more, and one who left.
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
  assert.equal(a.people, 4);
  assert.equal(a.people_before, 1);
  assert.deepEqual(a.now, { sent: 4, opened: 1, clicked: 1 });
  assert.deepEqual(a.before, { sent: 1, opened: 1, clicked: 0 });
  assert.equal(a.growth.joined, 4);
  assert.equal(a.growth.left, 1);
  assert.equal(a.growth.series.length, 30);
  assert.equal(a.growth.series[0].n, 1);
  assert.equal(a.growth.series.at(-1)!.n, 4);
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
