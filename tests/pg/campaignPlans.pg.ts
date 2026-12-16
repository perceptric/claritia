// Campaigns that Tia plans (216, docs/tia-campaigns-plan.md): a campaign with its pieces and tasks, sign-ups counted
// from form fills that carry its tag, Tia's notes, the limits, and outsiders seeing nothing.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_SIZE = 4;
const pool = new pg.Pool({ connectionString: url, max: POOL_SIZE });
after(() => pool.end());
const NOTE_LIMIT = 60;
/** Sign-ups from the campaign's links: two from email, one from LinkedIn. Plus one spam fill and one other campaign. */
const FROM_EMAIL = 2;
const FROM_LINKEDIN = 1;
const SIGNUPS = FROM_EMAIL + FROM_LINKEDIN;
const PIECES = 2;

const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
const one = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await q(sql, p))[0] as T;

/** Runs a query as a signed-in user and returns every row. */
async function as<T = Record<string, unknown>>(user: string, sql: string, p: unknown[] = []): Promise<T[]> {
  const c = await pool.connect();
  try {
    await c.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user]);
    await c.query(`set role authenticated`);
    return (await c.query(sql, p)).rows as T[];
  } finally {
    await c.query(`reset role`);
    await c.query(`select set_config('request.jwt.claim.sub', '', false)`);
    c.release();
  }
}
const failsWith = (p: Promise<unknown>, words: string) => assert.rejects(p, (e: Error) => e.message.includes(words));

async function setup() {
  const ws = randomUUID();
  const other = randomUUID();
  const [member, outsider] = [randomUUID(), randomUUID()];
  await q(`insert into workspaces (id, name) values ($1, 'Juniper'), ($2, 'Other')`, [ws, other]);
  await q(`insert into auth.users (id, email) values ($1, $2), ($3, $4)`, [member, `${member}@t.io`, outsider, `${outsider}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner'), ($3, $4, 'owner')`, [ws, member, other, outsider]);
  const plan = (await one<{ id: string }>(
    `insert into campaign_plans (workspace_id, name, status, starts_on, ends_on, goal, goal_count, tag, made_by)
     values ($1, 'November webinar', 'running', current_date, current_date + 30, 'Sign-ups', 300, 'nov-webinar', 'tia') returning id`, [ws])).id;
  const form = (await one<{ id: string }>(`insert into forms (workspace_id, name) values ($1, 'Webinar sign-up') returning id`, [ws])).id;
  const fill = (hidden: Record<string, string>, spam = false) =>
    q(`insert into submissions (workspace_id, form_id, form_version, idem_key, hidden, spam) values ($1, $2, 1, $3, $4, $5)`, [ws, form, randomUUID(), JSON.stringify(hidden), spam]);
  await Promise.all(Array.from({ length: FROM_EMAIL }, () => fill({ utm_campaign: "nov-webinar", utm_source: "email" })));
  await fill({ utm_campaign: "Nov-Webinar ", utm_source: "linkedin", utm_content: "thread" });
  await fill({ utm_campaign: "nov-webinar", utm_source: "email" }, true);
  await fill({ utm_campaign: "spring-sale", utm_source: "email" });
  return { ws, other, member, outsider, plan };
}

test("a campaign holds its pieces and tasks, and counts sign-ups from fills with its tag", async () => {
  const { ws, member, plan } = await setup();
  await as(member, `insert into campaign_items (plan_id, workspace_id, kind, app, title, goes_out, status, made_by)
    values ($1, $2, 'email', 'claritia', 'Invite email', now() + interval '2 days', 'scheduled', 'tia'),
           ($1, $2, 'social', 'capybaroar', 'X thread', now() + interval '5 days', 'draft', 'tia')`, [plan, ws]);
  await as(member, `insert into campaign_tasks (plan_id, workspace_id, text) values ($1, $2, 'Pick a speaker')`, [plan, ws]);
  const [row] = await as<{ campaign_plans_overview: Array<Record<string, unknown>> }>(member, `select campaign_plans_overview($1)`, [ws]);
  const list = row.campaign_plans_overview;
  assert.equal(list.length, 1);
  assert.equal(list[0].items, PIECES);
  assert.equal(list[0].signups, SIGNUPS);
  assert.ok(list[0].next);
  const [s] = await as<{ campaign_plan_signups: { total: number; by_source: Array<{ source: string; n: number }> } }>(member, `select campaign_plan_signups($1, $2)`, [ws, plan]);
  assert.equal(s.campaign_plan_signups.total, SIGNUPS);
  assert.equal(s.campaign_plan_signups.by_source.find((b) => b.source === "email")?.n, FROM_EMAIL);
  assert.equal(s.campaign_plan_signups.by_source.find((b) => b.source === "linkedin")?.n, FROM_LINKEDIN);
});

test("the server's service calls read the overview with no signed-in user", async () => {
  const { ws } = await setup();
  const r = await one<{ campaign_plans_overview: unknown[] }>(`select campaign_plans_overview($1)`, [ws]);
  assert.equal(r.campaign_plans_overview.length, 1);
});

test("outsiders see nothing and can't add to another workspace's campaign", async () => {
  const { ws, other, outsider, plan } = await setup();
  assert.equal((await as(outsider, `select id from campaign_plans where workspace_id = $1`, [ws])).length, 0);
  const [o] = await as<{ campaign_plans_overview: unknown[] }>(outsider, `select campaign_plans_overview($1)`, [ws]);
  assert.equal(o.campaign_plans_overview.length, 0);
  const [s] = await as<{ campaign_plan_signups: { total: number } }>(outsider, `select campaign_plan_signups($1, $2)`, [ws, plan]);
  assert.equal(s.campaign_plan_signups.total, 0);
  // The piece takes its campaign's workspace, so naming their own workspace doesn't get it in.
  await assert.rejects(as(outsider, `insert into campaign_items (plan_id, workspace_id, kind, title) values ($1, $2, 'email', 'Sneaky')`, [plan, other]));
  await assert.rejects(as(outsider, `insert into tia_notes (workspace_id, text) values ($1, 'Sneaky')`, [ws]));
});

test("pieces and tasks go with their campaign, and a chat keeps its place", async () => {
  const { ws, member, plan } = await setup();
  await as(member, `insert into campaign_items (plan_id, workspace_id, kind, title) values ($1, $2, 'blog', 'Blog post')`, [plan, ws]);
  const chat = (await one<{ id: string }>(`insert into agent_chats (workspace_id, user_id, plan_id) values ($1, $2, $3) returning id`, [ws, member, plan])).id;
  await as(member, `delete from campaign_plans where id = $1`, [plan]);
  assert.equal((await q(`select 1 from campaign_items where plan_id = $1`, [plan])).length, 0);
  assert.equal((await one<{ plan_id: string | null }>(`select plan_id from agent_chats where id = $1`, [chat])).plan_id, null);
});

test("Tia keeps up to 60 notes", async () => {
  const { ws, member } = await setup();
  await q(`insert into tia_notes (workspace_id, kind, text) select $1, 'fact', 'note ' || g from generate_series(1, $2) g`, [ws, NOTE_LIMIT]);
  await failsWith(as(member, `insert into tia_notes (workspace_id, text) values ($1, 'one more')`, [ws]), "60 notes");
});

test("a campaign can't end before it starts", async () => {
  const { ws } = await setup();
  await assert.rejects(q(`insert into campaign_plans (workspace_id, name, starts_on, ends_on) values ($1, 'Backwards', current_date, current_date - 1)`, [ws]));
});
