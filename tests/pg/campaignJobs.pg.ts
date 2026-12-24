// The campaign jobs on claritia-intel (docs/campaigns-notion-plan.md N5 and N6) against a real database: the daily
// check writes one late alert per task and one comment by Tia, only in the hour from 7:40 in the workspace's time zone,
// and a second run (a restart, a second worker) writes nothing new; the alert email goes once per person, alerts from
// two workspaces in one email, and is never sent twice; a Tia run that can't finish leaves the task blocked.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";
import { pgRpc } from "../../worker-intel/rpc.ts";
import { alertsEmail, campaignDaily, campaignDailyAlone, giveUp } from "../../worker-intel/jobs/campaigns.ts";
import type { Mail } from "../../worker-intel/jobs/mailer.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_SIZE = 4;
const pool = new pg.Pool({ connectionString: url, max: POOL_SIZE });
after(() => pool.end());
const rpc = pgRpc(pool);
/** A short, unique email name per run. */
const NAME_CHARS = 6;
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;

/** 7:50 in Chicago (UTC-6 in January) on 2027-01-05. */
const CHICAGO_750 = new Date("2027-01-05T13:50:00Z");
/** 7:50 UTC on the same day: 1:50 in Chicago, too early there. */
const UTC_750 = new Date("2027-01-05T07:50:00Z");

async function setup(tz: string) {
  const ws = randomUUID();
  const [ana, ben] = [randomUUID(), randomUUID()];
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2), ($3, $4)`, [ana, `ana-${ana.slice(0, NAME_CHARS)}@t.io`, ben, `ben-${ben.slice(0, NAME_CHARS)}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'member')`, [ws, ana, ben]);
  await q(`insert into send_settings (workspace_id, timezone) values ($1, $2)`, [ws, tz]);
  const [plan] = await q(`insert into campaign_plans (workspace_id, name, status, owner_id, made_by) values ($1, 'Spring launch', 'running', $2, 'person') returning id`, [ws, ana]);
  const task = async (text: string, assignee: string, due: string, status = "todo") =>
    (await q(`insert into campaign_tasks (plan_id, workspace_id, text, assignee, due, status) values ($1, $2, $3, $4, $5, $6) returning id`, [plan.id, ws, text, assignee, due, status]))[0].id as string;
  return { ws, ana, ben, plan: plan.id as string, task };
}

test("the daily check alerts each late task's owner once and Tia comments once, at 7:40 local", async () => {
  const s = await setup("America/Chicago");
  const late = await s.task("Book the room", s.ben, "2020-01-02");
  const tias = await s.task("Write the invite", "tia", "2020-01-01");
  await s.task("Not late", s.ben, "2999-01-01");
  await s.task("In review", s.ben, "2020-01-01", "review");

  // Too early in Chicago: nothing for this workspace.
  await campaignDaily(pool, rpc, UTC_750);
  assert.equal((await q(`select 1 from user_alerts where workspace_id = $1`, [s.ws])).length, 0);

  await campaignDaily(pool, rpc, CHICAGO_750);
  const alerts = await q(`select user_id, kind, href from user_alerts where workspace_id = $1 and kind = 'late' order by href`, [s.ws]);
  assert.deepEqual(
    alerts.map((a) => [a.user_id, a.href]).sort(),
    [
      [s.ben, `/campaigns/${s.plan}/task/${late}`],
      [s.ana, `/campaigns/${s.plan}/task/${tias}`],
    ].sort(),
  );
  const comments = await q(`select author, target, text from campaign_comments where plan_id = $1`, [s.plan]);
  assert.equal(comments.length, 1);
  assert.equal(comments[0].author, null);
  assert.equal(comments[0].target, "plan");
  assert.ok(String(comments[0].text).startsWith("Overdue: Write the invite (due Jan 1, Tia), Book the room (due Jan 2, ben-"));
  const activity = await q(`select what from campaign_activity where plan_id = $1 and what = 'commented'`, [s.plan]);
  assert.equal(activity.length, 1);

  // A restart in the same hour, and two workers at once: nothing new.
  await Promise.all([campaignDaily(pool, rpc, CHICAGO_750), campaignDailyAlone(pool, rpc, CHICAGO_750)]);
  assert.equal((await q(`select 1 from user_alerts where workspace_id = $1 and kind = 'late'`, [s.ws])).length, alerts.length);
  assert.equal((await q(`select 1 from campaign_comments where plan_id = $1`, [s.plan])).length, 1);
});

test("alerts go out in one email per person, from every workspace, and never twice", async () => {
  const a = await setup("UTC");
  const b = await setup("UTC");
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'member')`, [b.ws, a.ben]);
  const old = `now() - interval '20 minutes'`;
  await q(`insert into user_alerts (workspace_id, user_id, kind, title, href, created_at) values ($1, $2, 'mention', 'Brief', '/campaigns/x', ${old}), ($3, $2, 'assigned', 'Book the room', '/campaigns/y', ${old})`, [a.ws, a.ben, b.ws]);
  // Too new, already read, and a late one (late alerts stay in the app): none of these are emailed.
  await q(`insert into user_alerts (workspace_id, user_id, kind, title) values ($1, $2, 'mention', 'Fresh')`, [a.ws, a.ben]);
  await q(`insert into user_alerts (workspace_id, user_id, kind, title, read_at, created_at) values ($1, $2, 'mention', 'Read', now(), ${old})`, [a.ws, a.ben]);
  await q(`insert into user_alerts (workspace_id, user_id, kind, title, created_at) values ($1, $2, 'late', 'Late', ${old})`, [a.ws, a.ben]);

  const sent: Mail[] = [];
  const mailer = { send: async (m: Mail) => (sent.push(m), "id") };
  await alertsEmail(rpc, { mailer, base: "https://app.tryclaritia.com", from: "notify@tryclaritia.com" });
  const mine = sent.filter((m) => m.to === `ben-${a.ben.slice(0, NAME_CHARS)}@t.io`);
  assert.equal(mine.length, 1);
  assert.ok(mine[0]!.raw.includes("2 updates on your campaigns"));
  assert.ok(!mine[0]!.raw.includes("Fresh"));

  const before = sent.length;
  await alertsEmail(rpc, { mailer, base: "https://app.tryclaritia.com", from: "notify@tryclaritia.com" });
  assert.equal(sent.filter((m) => m.to === mine[0]!.to).length, 1, "the same alerts are never emailed twice");
  assert.ok(sent.length >= before);
});

test("a Tia run that can't finish leaves her task blocked with a note, and leaves others alone", async () => {
  const s = await setup("UTC");
  const doing = await s.task("Write the invite", "tia", "2999-01-01", "doing");
  const bens = await s.task("Book the room", s.ben, "2999-01-01", "doing");
  await giveUp(pool, s.ws, doing, "I couldn't finish this.");
  await giveUp(pool, s.ws, bens, "nope");
  const rows = await q(`select id, status, tia_note from campaign_tasks where id = any($1::uuid[])`, [[doing, bens]]);
  const by = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.equal(by[doing].status, "blocked");
  assert.equal(by[doing].tia_note, "I couldn't finish this.");
  assert.equal(by[bens].status, "doing");
});
