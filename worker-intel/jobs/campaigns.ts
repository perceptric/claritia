// Campaigns as projects on claritia-intel (docs/campaigns-notion-plan.md N5 and N6).
//   campaign_task_tia: a task given to Tia. The agent and its tools live in the app, so this asks the app to run it
//     (POST /api/campaigns/tasks/run with the shared secret from app_config). The job keeps the retries; its key
//     (task:<id>:<rev>) keeps one run per change. A run that can't finish leaves the task blocked with a note, never in
//     Doing.
//   alerts_email: every 15 minutes, one email per person with their unread alerts, and one per campaign once Tia is done
//     on it, showing what she made (alerts_to_email marks them, so two workers never send the same alert).
//   campaign_daily: every hour, for each workspace where it's 7:40 to 8:39 (its sending time zone, else UTC): a late
//     alert for whoever owns each late task, and Tia's one comment on the campaign listing what's late. No AI call: the
//     words come from the data. Both writes skip what the last 20 hours already wrote, so a restart doesn't repeat.

import type pg from "pg";
import { JobError, call, type Handler, type Rpc } from "../../src/lib/jobs.ts";
import { isUuid } from "../../src/lib/uuid.ts";
import { mime } from "../../src/lib/email/mime.ts";
import { alertEmail, digestsOf, worksArgs, type AlertGroup, type Digest, type Works } from "../../src/lib/campaigns/alertMail.ts";
import { dailyDue, lateAlerts, lateComment, LATE_PREFIX, TIA_NOTE_MAX, type LatePlan } from "../../src/lib/campaigns/project.ts";
import type { Mailer } from "./mailer.ts";

type Log = (msg: string, extra?: Record<string, unknown>) => void;
type Fetch = typeof fetch;

/** The run can take a few minutes (the route allows 300 seconds). */
const RUN_TIMEOUT_MS = 295_000;
const SERVER_ERROR = 500;
const TOO_MANY = 429;
const TIMED_OUT = 408;
const GAVE_UP = "I couldn't complete this task. Assign it to me again or to a team member.";
const TITLE_MAX = 300;

/** The secret the app checks on calls from the database and the workers (x-claritia-sync). */
async function syncSecret(pool: pg.Pool): Promise<string> {
  const r = await pool.query<{ value: string }>(`select value from app_config where key = 'github_sync_secret'`);
  return r.rows[0]?.value ?? "";
}

/** The task stays out of Doing: blocked with a note, only while it's still Tia's and unfinished. */
export async function giveUp(pool: pg.Pool, ws: string, task: string, why: string): Promise<void> {
  await pool.query(`update campaign_tasks set status = 'blocked', tia_note = $3 where id = $1 and workspace_id = $2 and assignee = 'tia' and status in ('todo', 'doing')`, [
    task,
    ws,
    why.slice(0, TIA_NOTE_MAX),
  ]);
}

export const campaignTaskTia =
  (pool: pg.Pool, o: { base: string; fetch?: Fetch; secret?: () => Promise<string> }): Handler =>
  async (job, signal) => {
    const task = String(job.payload.task_id ?? "");
    const ws = job.workspace_id ?? "";
    if (!isUuid(task) || !isUuid(ws)) throw new JobError("campaign_task_tia needs a task and a workspace", { retry: false });
    const last = job.attempts >= job.max_attempts;
    const secret = await (o.secret ?? (() => syncSecret(pool)))();
    if (!secret) throw new JobError("app_config has no github_sync_secret", { retry: false });
    const send = o.fetch ?? fetch;
    let res: Response;
    try {
      res = await send(`${o.base}/api/campaigns/tasks/run`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-claritia-sync": secret },
        // A retry may find the task already in Doing from its own first try.
        body: JSON.stringify({ workspaceId: ws, taskId: task, resume: job.attempts > 1 }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(RUN_TIMEOUT_MS)]),
      });
    } catch (e) {
      if (last) await giveUp(pool, ws, task, GAVE_UP);
      throw new JobError(`The app didn't respond: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (res.ok) return;
    const said = ((await res.json().catch(() => ({}))) as { error?: string }).error ?? `HTTP ${res.status}`;
    const retry = res.status >= SERVER_ERROR || res.status === TOO_MANY || res.status === TIMED_OUT;
    if (!retry || last) await giveUp(pool, ws, task, retry ? GAVE_UP : said);
    throw new JobError(`The run failed: ${said}`, { retry });
  };

// Alert emails --------------------------------------------------------------------------------------------------------

export type AlertsDeps = { mailer: Mailer | null; base: string; from: string; log?: Log };

/** What Tia made, to draw in her email. The email goes without its pictures when this can't be read. */
async function worksFor(rpc: Rpc, dg: Digest, log?: Log): Promise<Works | null> {
  if (!dg.plan) return null;
  try {
    return await call<Works | null>(rpc, "alert_works", worksArgs(dg));
  } catch (e) {
    log?.("alert email pictures not read", { plan: dg.plan.id, error: e instanceof Error ? e.message : String(e) });
    return null;
  }
}

/** Emails every person their unread alerts: Tia's finished work per campaign, the rest in one email. */
export async function alertsEmail(rpc: Rpc, d: AlertsDeps): Promise<{ sent: number; failed: number }> {
  if (!d.mailer) return { sent: 0, failed: 0 };
  const groups = await call<AlertGroup[]>(rpc, "alerts_to_email", {});
  const digests = digestsOf(groups ?? []);
  const mailer = d.mailer;
  const sendOne = async (dg: (typeof digests)[number]): Promise<boolean> => {
    const works = await worksFor(rpc, dg, d.log);
    try {
      const parts = alertEmail(dg, d.base, works);
      const raw = mime({ from: { name: "Claritia", email: d.from }, to: dg.email, replyTo: null, subject: parts.subject, html: parts.html, text: parts.text });
      await mailer.send({ from: d.from, to: dg.email, raw, tags: { campaign_alerts: dg.user_id } });
      return true;
    } catch (e) {
      // The alerts stay in the app's bell; the email isn't tried again.
      d.log?.("alert email failed", { user: dg.user_id, error: e instanceof Error ? e.message : String(e) });
      return false;
    }
  };
  // One person after another, so the provider sees a steady trickle.
  const results = await digests.reduce<Promise<boolean[]>>(async (acc, dg) => [...(await acc), await sendOne(dg)], Promise.resolve([]));
  return { sent: results.filter(Boolean).length, failed: results.filter((x) => !x).length };
}

// The daily check -----------------------------------------------------------------------------------------------------

/** What the last 20 hours already wrote counts as today's check. */
const SAME_DAY = "20 hours";

/** Runs `fn` on one worker at a time: the others find the lock taken and skip this run (null). */
async function alone<T>(pool: pg.Pool, name: string, fn: () => Promise<T>): Promise<T | null> {
  const c = await pool.connect();
  try {
    const { rows } = await c.query<{ ok: boolean }>(`select pg_try_advisory_lock(hashtext($1)) as ok`, [name]);
    if (!rows[0]?.ok) return null;
    try {
      return await fn();
    } finally {
      await c.query(`select pg_advisory_unlock(hashtext($1))`, [name]).catch(() => undefined);
    }
  } finally {
    c.release();
  }
}

/** The alert emails, on one worker at a time, so a person gets one email a run (alerts_email). */
export const alertsEmailAlone = (pool: pg.Pool, rpc: Rpc, d: AlertsDeps) => alone(pool, "claritia:alerts_email", () => alertsEmail(rpc, d));

/** The daily check, on one worker at a time. */
export const campaignDailyAlone = (pool: pg.Pool, rpc: Rpc, now: Date = new Date()) => alone(pool, "claritia:campaign_daily", () => campaignDaily(pool, rpc, now));

/** The daily check for every workspace where it's due now. Returns how many alerts and comments it wrote. */
export async function campaignDaily(pool: pg.Pool, rpc: Rpc, now: Date = new Date()): Promise<{ alerts: number; comments: number }> {
  const plans = (await call<LatePlan[]>(rpc, "campaigns_late", {})) ?? [];
  if (!plans.length) return { alerts: 0, comments: 0 };
  const wss = [...new Set(plans.map((p) => p.workspace_id))];
  const zones = await pool.query<{ workspace_id: string; timezone: string }>(`select workspace_id, timezone from send_settings where workspace_id = any($1::uuid[])`, [wss]);
  const tz = new Map(zones.rows.map((r) => [r.workspace_id, r.timezone]));
  const due = plans.filter((p) => dailyDue(tz.get(p.workspace_id) ?? "UTC", now));
  if (!due.length) return { alerts: 0, comments: 0 };
  const people = [...new Set(due.flatMap((p) => p.late.map((t) => t.assignee)).filter(isUuid))];
  const named = await pool.query<{ id: string; email: string }>(`select id, email from auth.users where id = any($1::uuid[])`, [people]);
  const names = Object.fromEntries(named.rows.map((r) => [r.id, (r.email ?? "").split("@")[0] ?? ""]));

  const one = async (p: LatePlan) => {
    const alerts = lateAlerts(p);
    const wrote = await Promise.all(
      alerts.map((a) =>
        pool.query(
          `insert into user_alerts (workspace_id, user_id, kind, title, href)
           select $1, $2, 'late', $3, $4
           where not exists (select 1 from user_alerts where user_id = $2 and kind = 'late' and href = $4 and created_at > now() - $5::interval)`,
          [p.workspace_id, a.user_id, a.task.text.slice(0, TITLE_MAX), a.href, SAME_DAY],
        ),
      ),
    );
    // Tia's comment: written with no signed-in user, so its author is Tia.
    const c = await pool.query(
      `insert into campaign_comments (workspace_id, plan_id, target, target_id, text)
       select $1, $2, 'plan', $2, $3
       where not exists (select 1 from campaign_comments where plan_id = $2 and target = 'plan' and author is null and text like $4 and created_at > now() - $5::interval)`,
      [p.workspace_id, p.plan_id, lateComment(p, names), `${LATE_PREFIX}%`, SAME_DAY],
    );
    return { alerts: wrote.reduce((n, r) => n + (r.rowCount ?? 0), 0), comments: c.rowCount ?? 0 };
  };
  const done = await Promise.all(due.map(one));
  return done.reduce((a, b) => ({ alerts: a.alerts + b.alerts, comments: a.comments + b.comments }), { alerts: 0, comments: 0 });
}
