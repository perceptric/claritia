// Campaigns as projects (219, docs/campaigns-notion-plan.md N1): task status and done kept in step, saves that check
// rev, waiting on and subtasks kept inside a campaign, approvals that guard going live, comments that alert the people
// mentioned, activity from every change, templates that move dates, alerts that are each person's own, and outsiders
// seeing nothing.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_SIZE = 4;
const pool = new pg.Pool({ connectionString: url, max: POOL_SIZE });
after(() => pool.end());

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
  const [ana, ben, outsider] = [randomUUID(), randomUUID(), randomUUID()];
  await q(`insert into workspaces (id, name) values ($1, 'Juniper'), ($2, 'Other')`, [ws, other]);
  await q(`insert into auth.users (id, email) values ($1, $2), ($3, $4), ($5, $6)`, [ana, `${ana}@t.io`, ben, `${ben}@t.io`, outsider, `${outsider}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'member'), ($4, $5, 'owner')`, [ws, ana, ben, other, outsider]);
  const plan = (await as<{ id: string }>(ana,
    `insert into campaign_plans (workspace_id, name, status, starts_on, ends_on, owner_id, made_by)
     values ($1, 'Spring launch', 'running', '2027-01-25', '2027-02-20', $2, 'person') returning id`, [ws, ana]))[0].id;
  return { ws, other, ana, ben, outsider, plan };
}
const addTask = async (user: string, plan: string, ws: string, text: string, extra = "") =>
  (await as<{ id: string; rev: number }>(user, `insert into campaign_tasks (plan_id, workspace_id, text${extra ? ", " + extra.split("=")[0] : ""})
    values ($1, $2, $3${extra ? ", " + extra.split("=")[1] : ""}) returning id, rev`, [plan, ws, text]))[0];

test("status and the done box stay in step, and done_at marks when", async () => {
  const { ws, ana, plan } = await setup();
  const t = await addTask(ana, plan, ws, "Write the invite");
  await as(ana, `update campaign_tasks set status = 'done' where id = $1`, [t.id]);
  let r = await one<{ done: boolean; done_at: Date | null; status: string }>(`select done, done_at, status from campaign_tasks where id = $1`, [t.id]);
  assert.equal(r.done, true);
  assert.ok(r.done_at);
  await as(ana, `update campaign_tasks set done = false where id = $1`, [t.id]);
  r = await one(`select done, done_at, status from campaign_tasks where id = $1`, [t.id]);
  assert.equal(r.status, "todo");
  assert.equal(r.done_at, null);
  await as(ana, `update campaign_tasks set done = true where id = $1`, [t.id]);
  r = await one(`select done, done_at, status from campaign_tasks where id = $1`, [t.id]);
  assert.equal(r.status, "done");
});

test("a save that read an old rev changes nothing; Tia and a person both land in order", async () => {
  const { ws, ana, ben, plan } = await setup();
  const t = await addTask(ana, plan, ws, "Pick a speaker");
  const first = await as(ana, `update campaign_tasks set text = 'Pick two speakers' where id = $1 and rev = $2 returning rev`, [t.id, t.rev]);
  assert.equal(first.length, 1);
  const late = await as(ben, `update campaign_tasks set text = 'Pick a host' where id = $1 and rev = $2 returning rev`, [t.id, t.rev]);
  assert.equal(late.length, 0);
  await q(`update campaign_tasks set status = 'doing', assignee = 'tia' where id = $1`, [t.id]);
  const r = await one<{ text: string; status: string; rev: number }>(`select text, status, rev from campaign_tasks where id = $1`, [t.id]);
  assert.equal(r.text, "Pick two speakers");
  assert.equal(r.status, "doing");
  const SAVES = 2;
  assert.equal(r.rev, t.rev + SAVES);
  await as(ana, `select campaign_star($1, true)`, [plan]);
  const p = await one<{ rev: number }>(`select rev from campaign_plans where id = $1`, [plan]);
  assert.equal(p.rev, 0);
});

test("waiting on, subtasks and pieces stay inside the campaign; assignees are on the team", async () => {
  const { ws, other, ana, outsider, plan } = await setup();
  const a = await addTask(ana, plan, ws, "Draft");
  const b = await addTask(ana, plan, ws, "Review");
  await as(ana, `update campaign_tasks set waits_on = array[$1]::uuid[] where id = $2`, [a.id, b.id]);
  await failsWith(as(ana, `update campaign_tasks set waits_on = array[$1]::uuid[] where id = $1`, [a.id]), "wait on itself");
  const elsewhere = (await as<{ id: string }>(outsider, `insert into campaign_plans (workspace_id, name) values ($1, 'Theirs') returning id`, [other]))[0].id;
  const theirs = await addTask(outsider, elsewhere, other, "Their task");
  await failsWith(q(`update campaign_tasks set waits_on = array[$1]::uuid[] where id = $2`, [theirs.id, a.id]), "same campaign");
  await failsWith(q(`update campaign_tasks set parent_id = $1 where id = $2`, [theirs.id, a.id]), "same campaign");
  await failsWith(as(ana, `update campaign_tasks set assignee = $1 where id = $2`, [outsider, a.id]), "someone on the team");
  const sub = (await as<{ id: string }>(ana, `insert into campaign_tasks (plan_id, workspace_id, text, parent_id) values ($1, $2, 'Outline', $3) returning id`, [plan, ws, a.id]))[0];
  await failsWith(as(ana, `insert into campaign_tasks (plan_id, workspace_id, text, parent_id) values ($1, $2, 'Too deep', $3)`, [plan, ws, sub.id]), "parent");
  const [list] = await as<{ campaign_tasks_list: Array<{ id: string; subtasks: number }> }>(ana, `select campaign_tasks_list($1, $2)`, [ws, plan]);
  assert.equal(list.campaign_tasks_list.find((x) => x.id === a.id)?.subtasks, 1);
});

test("a piece with an approver can't go live until approved, and only the approver approves", async () => {
  const { ws, ana, ben, plan } = await setup();
  const item = (await as<{ id: string }>(ana, `insert into campaign_items (plan_id, workspace_id, kind, app, title, status, approver)
    values ($1, $2, 'email', 'claritia', 'Launch email', 'draft', $3) returning id`, [plan, ws, ben]))[0].id;
  const alerts = await as(ben, `select kind from user_alerts where kind = 'approve'`);
  assert.equal(alerts.length, 1);
  await failsWith(q(`update campaign_items set status = 'scheduled' where id = $1`, [item]), "needs approval");
  await failsWith(as(ana, `select campaign_item_approve($1)`, [item]), "Only the approver");
  await as(ben, `select campaign_item_approve($1)`, [item]);
  await q(`update campaign_items set status = 'scheduled' where id = $1`, [item]);
  await as(ana, `select campaign_item_send_back($1, 'Change the subject')`, [item]);
  const r = await one<{ status: string; approved_at: Date | null }>(`select status, approved_at from campaign_items where id = $1`, [item]);
  assert.equal(r.status, "draft");
  assert.equal(r.approved_at, null);
  const [page] = await as<{ campaign_page: { needs: { approve: unknown[] } } }>(ana, `select campaign_page($1, $2)`, [ws, plan]);
  assert.equal(page.campaign_page.needs.approve.length, 1);
});

test("comments alert the teammates they mention, and only the author edits them", async () => {
  const { ws, ana, ben, outsider, plan } = await setup();
  const t = await addTask(ana, plan, ws, "Write the invite");
  const c = (await as<{ id: string; author: string; mentions: string[] }>(ana, `insert into campaign_comments (workspace_id, plan_id, target, target_id, text, mentions, author)
    values ($1, $2, 'task', $3, 'Can you check this?', $4, $5) returning id, author, mentions`, [ws, plan, t.id, [ben, outsider], ben]))[0];
  assert.equal(c.author, ana);
  assert.deepEqual(c.mentions, [ben]);
  const [mine] = await as<{ alerts_list: { unread: number; alerts: Array<{ kind: string; href: string }> } }>(ben, `select alerts_list($1)`, [ws]);
  assert.equal(mine.alerts_list.unread, 1);
  assert.equal(mine.alerts_list.alerts[0].href, `/campaigns/${plan}/task/${t.id}`);
  await failsWith(as(ben, `update campaign_comments set text = 'Changed' where id = $1`, [c.id]), "Only the person");
  await as(ben, `update campaign_comments set resolved_at = now() where id = $1`, [c.id]);
  await as(ben, `select alerts_read($1)`, [ws]);
  const [after] = await as<{ alerts_list: { unread: number } }>(ben, `select alerts_list($1)`, [ws]);
  assert.equal(after.alerts_list.unread, 0);
  assert.equal((await as(ana, `select * from user_alerts`)).length, 0);
  await failsWith(as(ana, `insert into campaign_comments (workspace_id, plan_id, target, target_id, text) values ($1, $2, 'task', $3, 'Hi')`, [ws, plan, randomUUID()]), "isn't in this campaign");
});

test("activity records who did what; a task handed to review by Tia tells the owner", async () => {
  const { ws, ana, ben, plan } = await setup();
  const t = await addTask(ana, plan, ws, "Draft posts");
  await as(ana, `update campaign_tasks set assignee = $1 where id = $2`, [ben, t.id]);
  await as(ben, `update campaign_tasks set assignee = 'tia', status = 'doing' where id = $1`, [t.id]);
  await q(`update campaign_tasks set status = 'review', tia_note = 'Three drafts are ready' where id = $1`, [t.id]);
  const [a] = await as<{ campaign_activity_list: Array<{ what: string; actor: string | null }> }>(ana, `select campaign_activity_list($1, $2)`, [ws, plan]);
  const whats = a.campaign_activity_list.map((x) => x.what);
  ["created", "added_task", "assigned", "status"].forEach((w) => assert.ok(whats.includes(w), w));
  assert.equal(a.campaign_activity_list[0].actor, null);
  const own = await as<{ kind: string }>(ana, `select kind from user_alerts order by created_at`);
  assert.deepEqual(own.map((x) => x.kind), ["review"]);
  const bens = await as<{ kind: string }>(ben, `select kind from user_alerts`);
  assert.deepEqual(bens.map((x) => x.kind), ["assigned"]);
});

test("a template keeps dates as days from the start, across a month end", async () => {
  const { ws, ana, plan } = await setup();
  await as(ana, `insert into campaign_tasks (plan_id, workspace_id, text, due, assignee) values ($1, $2, 'Send invite', '2027-02-02', 'tia')`, [plan, ws]);
  await as(ana, `insert into campaign_items (plan_id, workspace_id, kind, app, title, goes_out, status) values ($1, $2, 'email', 'claritia', 'Invite', '2027-01-30 15:00+00', 'scheduled')`, [plan, ws]);
  await as(ana, `insert into campaign_docs (plan_id, workspace_id, title) values ($1, $2, 'Messaging')`, [plan, ws]);
  const [{ campaign_template_save: tpl }] = await as<{ campaign_template_save: string }>(ana, `select campaign_template_save($1, 'Launch template')`, [plan]);
  const [home] = await as<{ campaigns_home: unknown[] }>(ana, `select campaigns_home($1)`, [ws]);
  assert.equal(home.campaigns_home.length, 1);
  const [{ campaign_from_template: made }] = await as<{ campaign_from_template: string }>(ana, `select campaign_from_template($1, '2027-03-01', 'Summer launch')`, [tpl]);
  const p = await one<{ starts_on: string; ends_on: string; name: string }>(`select starts_on::text, ends_on::text, name from campaign_plans where id = $1`, [made]);
  assert.deepEqual(p, { starts_on: "2027-03-01", ends_on: "2027-03-27", name: "Summer launch" });
  const t = await one<{ due: string; status: string; assignee: string }>(`select due::text, status, assignee from campaign_tasks where plan_id = $1`, [made]);
  assert.deepEqual(t, { due: "2027-03-09", status: "todo", assignee: "tia" });
  const i = await one<{ day: string; status: string }>(`select (goes_out at time zone 'utc')::date::text as day, status from campaign_items where plan_id = $1`, [made]);
  assert.deepEqual(i, { day: "2027-03-06", status: "idea" });
  assert.equal((await q(`select 1 from campaign_docs where plan_id = $1`, [made])).length, 1);
});

test("outsiders see nothing, can't approve, star or read alerts", async () => {
  const { ws, ana, outsider, plan } = await setup();
  await addTask(ana, plan, ws, "Secret task");
  await as(ana, `insert into campaign_docs (plan_id, workspace_id, title) values ($1, $2, 'Plan')`, [plan, ws]);
  await as(ana, `select campaign_views_seed($1, 'home')`, [ws]);
  const seen = await Promise.all(["campaign_tasks", "campaign_docs", "campaign_activity", "campaign_views", "campaign_comments"]
    .map(async (t) => [t, (await as(outsider, `select * from ${t} where workspace_id = $1`, [ws])).length] as const));
  seen.forEach(([t, n]) => assert.equal(n, 0, t));
  const [h] = await as<{ campaigns_home: unknown[] }>(outsider, `select campaigns_home($1)`, [ws]);
  assert.equal(h.campaigns_home.length, 0);
  const [l] = await as<{ campaign_tasks_list: unknown[] }>(outsider, `select campaign_tasks_list($1)`, [ws]);
  assert.equal(l.campaign_tasks_list.length, 0);
  await failsWith(as(outsider, `select campaign_star($1, true)`, [plan]), "not found");
  await failsWith(as(outsider, `select campaign_views_seed($1, 'home')`, [ws]), "Not allowed");
  await failsWith(as(outsider, `select campaign_from_template($1, current_date)`, [plan]), "not found");
  await failsWith(as(ana, `insert into campaign_activity (workspace_id, plan_id, what) values ($1, $2, 'created')`, [ws, plan]), "row-level security");
  await failsWith(as(ana, `select alerts_to_email()`), "permission");
});

test("ready-made views are made once per place", async () => {
  const { ws, ana, plan } = await setup();
  await as(ana, `select campaign_views_seed($1, 'tasks')`, [ws]);
  await as(ana, `select campaign_views_seed($1, 'tasks')`, [ws]);
  await as(ana, `select campaign_views_seed($1, 'plan_tasks', $2)`, [ws, plan]);
  const v = await as<{ scope: string }>(ana, `select scope from campaign_views where workspace_id = $1`, [ws]);
  const TASK_VIEWS = 4;
  const PLAN_VIEWS = 3;
  assert.equal(v.filter((x) => x.scope === "tasks").length, TASK_VIEWS);
  assert.equal(v.filter((x) => x.scope === "plan_tasks").length, PLAN_VIEWS);
});

test("5,000 tasks across 25 campaigns list in under a second", async () => {
  const { ws, ana } = await setup();
  const PLANS = 25;
  const PER_PLAN = 200;
  const LIMIT_MS = 1000;
  await q(`insert into campaign_plans (workspace_id, name) select $1, 'Campaign ' || g from generate_series(1, $2) g`, [ws, PLANS]);
  await q(`insert into campaign_tasks (plan_id, workspace_id, text, due)
    select p.id, p.workspace_id, 'Task ' || g, current_date + g % 30 from campaign_plans p, generate_series(1, $2) g where p.workspace_id = $1 and p.name like 'Campaign %'`, [ws, PER_PLAN]);
  const start = Date.now();
  const [l] = await as<{ campaign_tasks_list: unknown[] }>(ana, `select campaign_tasks_list($1)`, [ws]);
  const [h] = await as<{ campaigns_home: unknown[] }>(ana, `select campaigns_home($1)`, [ws]);
  const took = Date.now() - start;
  assert.equal(l.campaign_tasks_list.length, PLANS * PER_PLAN);
  assert.equal(h.campaigns_home.length, PLANS + 1);
  assert.ok(took < LIMIT_MS, `took ${took}ms`);
});
