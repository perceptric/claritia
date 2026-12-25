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

/** An email's parts, decoded. */
const words = (m: Mail) => m.raw.split(/\r?\n\r?\n|\r?\n--/).map((x) => (/^[A-Za-z0-9+/=\s]+$/.test(x) ? Buffer.from(x, "base64").toString("utf8") : x)).join("\n");

test("Tia's finished work on a campaign waits until she's done there, then goes in one email that shows it", async () => {
  const s = await setup("America/New_York");
  const to = `ana-${s.ana.slice(0, NAME_CHARS)}@t.io`;
  const sent: Mail[] = [];
  const run = async (r = rpc) => {
    await alertsEmail(r, { mailer: { send: async (m: Mail) => (sent.push(m), "id") }, base: "https://app.tryclaritia.com", from: "notify@tryclaritia.com" });
    return sent.filter((m) => m.to === to);
  };
  const [form] = await q(`insert into forms (workspace_id, name, draft) values ($1, 'Webinar sign-up', $2) returning id`, [s.ws, JSON.stringify({ title: "Save your place", steps: [{ id: "a", fields: [{ id: "e", type: "email", label: "Work email" }] }], submit: { label: "Sign up" } })]);
  await q(`insert into brand_kits (workspace_id, name, tokens) values ($1, 'Juniper', '{"buttonBg":"#3450d1","buttonText":"#ffffff"}')`, [s.ws]);
  const first = await s.task("Build the form", "tia", "2999-01-01", "doing");
  const second = await s.task("Write the invite", "tia", "2999-01-01", "doing");
  const finish = async (id: string, minutesAgo: number, made: unknown[] = []) => {
    await q(`update campaign_tasks set status = 'review', tia_note = 'All set.', tia_made = $2 where id = $1`, [id, JSON.stringify(made)]);
    await q(`update user_alerts set created_at = now() - make_interval(mins => $2) where href like '%' || $1`, [id, minutesAgo]);
  };

  await finish(first, 40, [{ kind: "Form", name: "Webinar sign-up", href: `/forms/${form.id}` }]);
  assert.equal((await run()).length, 0, "she's still writing the invite");
  await finish(second, 5);
  assert.equal((await run()).length, 0, "the last one only just finished");
  await finish(second, 16);
  const [one] = await run();
  assert.equal((await run()).length, 1, "both tasks in one email, once");
  assert.match(one!.raw, /Subject: Ready for review: a form for Spring launch/);
  const html = words(one!);
  for (const x of ["Build the form", "Write the invite", "Save your place", "#3450d1"]) assert.ok(html.includes(x), x);
});

test("a stuck task doesn't hold the email past its limits, and a failed read of the work only drops the pictures", async () => {
  const s = await setup("UTC");
  const to = `ana-${s.ana.slice(0, NAME_CHARS)}@t.io`;
  const done = await s.task("Build the form", "tia", "2999-01-01", "doing");
  await s.task("Write the invite", "tia", "2999-01-01", "doing");
  await q(`update campaign_tasks set status = 'review', tia_note = 'All set.' where id = $1`, [done]);
  await q(`update user_alerts set created_at = now() - interval '181 minutes' where workspace_id = $1`, [s.ws]);
  const sent: Mail[] = [];
  const flaky = (async (fn: string, args: Record<string, unknown>) => {
    if (fn === "alert_works") throw new Error("connection reset");
    return rpc(fn, args);
  }) as typeof rpc;
  await alertsEmail(flaky, { mailer: { send: async (m: Mail) => (sent.push(m), "id") }, base: "https://app.tryclaritia.com", from: "notify@tryclaritia.com" });
  assert.equal(sent.filter((m) => m.to === to).length, 1);
});

test("someone who left the workspace gets no email about it, and works are read from one workspace only", async () => {
  const s = await setup("UTC");
  const other = await setup("UTC");
  await q(`insert into user_alerts (workspace_id, user_id, kind, title, created_at) values ($1, $2, 'assigned', 'Book the room', now() - interval '20 minutes')`, [s.ws, s.ben]);
  await q(`delete from workspace_members where workspace_id = $1 and user_id = $2`, [s.ws, s.ben]);
  const sent: Mail[] = [];
  await alertsEmail(rpc, { mailer: { send: async (m: Mail) => (sent.push(m), "id") }, base: "https://app.tryclaritia.com", from: "notify@tryclaritia.com" });
  assert.equal(sent.filter((m) => m.to.startsWith(`ben-${s.ben.slice(0, NAME_CHARS)}`)).length, 0);
  const [f] = await q(`insert into forms (workspace_id, name) values ($1, 'Theirs') returning id`, [other.ws]);
  const [r] = await q(`select alert_works($1, $2, '{}', array[$3]::uuid[], '{}') as w`, [s.ws, s.plan, f.id]);
  assert.deepEqual(r.w.forms, []);
  for (const role of ["anon", "authenticated"]) assert.equal((await q(`select has_function_privilege($1, 'alert_works(uuid, uuid, uuid[], uuid[], uuid[])', 'execute') as ok`, [role]))[0].ok, false);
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
