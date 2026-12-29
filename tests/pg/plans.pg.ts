// Plans on a real database (supabase/migrations/120_plans.sql, 225_package_pricing.sql, docs/pricing.md): the trial's
// 250th fill is the last that shows, and two fills racing for it both save with exactly one under the cap; a repeat
// send, spam and tests never count, a released spam fill does; an upgrade shows every hidden answer. Two Tia steps
// racing for the last credits never both get them. The trial lasts 14 days (30 for older workspaces, 254), its limits cover both months it spans,
// and when it ends sending, Tia and new fills wait. Old plan ids map to the new ones; what Settings › Billing reads.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { uuid7 } from "./ids.ts";
import { checkForm } from "../../src/lib/forms/schema.ts";
import { prepareSubmit } from "../../src/lib/forms/submit.ts";
import { TEMPLATES } from "../../src/lib/forms/templates.ts";
import { sendTips } from "../../src/lib/tips/send.ts";
import { ctxFor } from "../../worker-intel/jobs/ctx.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 12 });
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());

async function workspace(plan?: string) {
  const ws = uuid7();
  const user = uuid7();
  await q(`insert into workspaces (id, name) values ($1, 'Plans')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [user, `${user}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, user]);
  if (plan) await q(`insert into workspace_billing (workspace_id, plan) values ($1, $2)`, [ws, plan]);
  return { ws, user };
}
const key = () => "k".repeat(16) + uuid7().replace(/-/g, "").slice(0, 20);
const fill = (ws: string, o: { spam?: boolean; test?: boolean } = {}) =>
  q(`insert into submissions (workspace_id, form_version, idem_key, spam, test) values ($1, 1, $2, $3, $4) returning id`, [ws, key(), o.spam ?? false, o.test ?? false]).then((r) => r[0].id as string);
const used = async (ws: string) => (await q(`select submissions, ai_credits from plan_usage where workspace_id = $1 and month = plan_month()`, [ws]))[0] ?? { submissions: 0, ai_credits: 0 };
const hidden = async (ws: string) => Number((await q(`select count(*) n from submissions where workspace_id = $1 and over_cap`, [ws]))[0].n);

test("Free: fill 251 is saved and hidden; two racing for the last slot both save, exactly one counts under the cap", async () => {
  const { ws } = await workspace();
  await q(`insert into plan_usage (workspace_id, month, submissions) values ($1, plan_month(), 248)`, [ws]);
  // 249, then two at once for 250: both save, one shows, one is hidden.
  await fill(ws);
  const [a, b] = await Promise.all([fill(ws), fill(ws)]);
  assert.ok(a && b);
  assert.equal((await used(ws)).submissions, 251);
  assert.equal(await hidden(ws), 1, "exactly one of the two racing fills is past the cap");
  await fill(ws);
  assert.equal(await hidden(ws), 2);
  assert.equal(Number((await q(`select count(*) n from submissions where workspace_id = $1`, [ws]))[0].n), 4, "no fill is ever dropped");
});

test("many fills at once past the cap: every one saves and the count is exact", async () => {
  const { ws } = await workspace();
  await q(`insert into plan_usage (workspace_id, month, submissions) values ($1, plan_month(), 240)`, [ws]);
  await Promise.all(Array.from({ length: 20 }, () => fill(ws)));
  assert.equal((await used(ws)).submissions, 260);
  assert.equal(await hidden(ws), 10, "fills 251 to 260 are hidden, 241 to 250 show");
});

test("spam, tests and a repeated send never count; a spam fill let through does", async () => {
  const { ws, user } = await workspace();
  await fill(ws, { spam: true });
  await fill(ws, { test: true });
  assert.equal((await used(ws)).submissions, 0);
  const s = await fill(ws, { spam: true });
  await q(`update submissions set spam = false where id = $1`, [s]);
  assert.equal((await used(ws)).submissions, 1, "released from spam: counted once");
  await q(`update submissions set spam = false where id = $1`, [s]);
  assert.equal((await used(ws)).submissions, 1, "a second release changes nothing");

  // The same send three times at once, through form_submit: one fill, one count.
  const r = checkForm(TEMPLATES.find((t) => t.key === "contact_sales")!.form());
  if ("errors" in r) throw new Error(r.errors.join(" "));
  const id = (await q(`insert into forms (workspace_id, name, draft) values ($1, 'Contact', $2) returning id`, [ws, r.form]))[0].id as string;
  const v = (await q(`select form_publish($1, $2, $3) as v`, [id, user, r.form]))[0].v as number;
  const fields = r.form.steps.flatMap((x) => x.fields);
  const answers = Object.fromEntries(fields.filter((f) => f.required).map((f) => [f.id, f.type === "email" ? "dana@acme.com" : "Dana"]));
  const prep = prepareSubmit(r.form, v, { v: 1, version: v, key: key(), answers, ms: 5000 }, await ctxFor(pool, ws));
  if (!("args" in prep)) throw new Error(JSON.stringify(prep));
  const a = prep.args;
  await Promise.all([1, 2, 3].map(() => q(`select form_submit($1, $2, $3, $4, $5, $6, $7, $8, $9, false)`, [id, a.p_version, a.p_idem, a.p_values, a.p_hidden, a.p_contact, a.p_consent, a.p_country, a.p_spam])));
  assert.equal((await used(ws)).submissions, 2, "a send repeated by the browser counts once");
});

test("paid plans never hide; an upgrade shows every hidden answer", async () => {
  const paid = await workspace("starter");
  await q(`insert into plan_usage (workspace_id, month, submissions) values ($1, plan_month(), 300)`, [paid.ws]);
  await fill(paid.ws);
  assert.equal(await hidden(paid.ws), 0);

  const { ws } = await workspace();
  await q(`insert into plan_usage (workspace_id, month, submissions) values ($1, plan_month(), 250)`, [ws]);
  await fill(ws);
  await fill(ws);
  assert.equal(await hidden(ws), 2);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'pro')`, [ws]);
  assert.equal(await hidden(ws), 0, "upgraded: every answer shows");
});

test("AI credits: two steps racing for the last ones never both get them", async () => {
  const { ws } = await workspace();
  await q(`insert into plan_usage (workspace_id, month, ai_credits) values ($1, plan_month(), 92)`, [ws]);
  const got = await Promise.all([1, 2, 3, 4].map(() => q(`select ai_credit_take($1, 8) ok`, [ws]).then((r) => r[0].ok as boolean)));
  assert.equal(got.filter(Boolean).length, 1, "only one 8-credit step fits in the last 8");
  assert.equal((await used(ws)).ai_credits, 100);
  assert.equal((await q(`select ai_credit_take($1, 1) ok`, [ws]))[0].ok, false);
  await q(`select ai_credit_give($1, 8)`, [ws]);
  assert.equal((await used(ws)).ai_credits, 92);
  assert.equal((await q(`select ai_credit_take($1, 0) ok`, [ws]))[0].ok, true, "a free step always goes");
  const pro = await workspace("pro");
  await q(`insert into plan_usage (workspace_id, month, ai_credits) values ($1, plan_month(), 7495)`, [pro.ws]);
  assert.equal((await q(`select ai_credit_take($1, 5) ok`, [pro.ws]))[0].ok, true, "Pro has 7,500");
  assert.equal((await q(`select ai_credit_take($1, 1) ok`, [pro.ws]))[0].ok, false);
  // 1,000 bought on top: racing for the last ones, they still never pass it.
  await q(`update workspace_billing set extra_credits = 1000 where workspace_id = $1`, [pro.ws]);
  const more = await Promise.all([1, 2, 3].map(() => q(`select ai_credit_take($1, 500) ok`, [pro.ws]).then((r) => r[0].ok as boolean)));
  assert.equal(more.filter(Boolean).length, 2);
  await q(`update workspace_billing set status = 'trialing', trial_ends_at = now() + interval '5 days' where workspace_id = $1`, [pro.ws]);
  assert.equal((await q(`select workspace_credits_cap($1) c`, [pro.ws]))[0].c, 7500, "extra credits wait for the first payment");
});

const type = (o: Record<string, unknown>) => JSON.stringify({ kind: "one", active: true, hosts: [], settings: {}, ...o });
const check = async (ws: string, id: string | null, t: string) => (await q(`select plan_check_type($1, $2, $3::jsonb) r`, [ws, id, t]))[0].r as string | null;
async function saveType(ws: string, hosts: string[], o: Record<string, unknown> = {}) {
  return (
    await q(`insert into meeting_types (workspace_id, slug, name, kind, hosts, settings, active) values ($1, $2, 'Call', $3, $4, '{}', $5) returning id`, [
      ws,
      `t-${uuid7().slice(-8)}`,
      o.kind ?? "one",
      JSON.stringify(hosts.map((u) => ({ user_id: u }))),
      o.active ?? true,
    ])
  )[0].id as string;
}

test("hosts: the people in active meeting types and their owners, counted once", async () => {
  const { ws, user } = await workspace("pro");
  const b = uuid7();
  const c = uuid7();
  await saveType(ws, [user, b]);
  await saveType(ws, [b]);
  await saveType(ws, [c], { active: false });
  assert.equal((await q(`select plan_hosts($1) n`, [ws]))[0].n, 2);
  await q(`update meeting_types set owner_user_id = $2 where workspace_id = $1 and active`, [ws, c]);
  assert.equal((await q(`select plan_hosts($1) n`, [ws]))[0].n, 3, "an owner can be booked too");
});

test("calendars per seat: Free 1, paid 6, a reconnect always fits, Zoom isn't a calendar", async () => {
  const { ws, user } = await workspace();
  const calCheck = async (provider: string, email: string) => (await q(`select plan_check_calendar($1, $2, $3, $4) r`, [ws, user, provider, email]))[0].r as string | null;
  assert.equal(await calCheck("google", "a@acme.com"), null);
  await q(`insert into calendar_accounts (workspace_id, user_id, provider, account_email) values ($1, $2, 'google', 'a@acme.com')`, [ws, user]);
  assert.equal(await calCheck("google", "A@acme.com"), null, "the same account again is a reconnect");
  assert.match((await calCheck("microsoft", "a@acme.com"))!, /1 calendar/);
  assert.equal(await calCheck("zoom", "a@acme.com"), null);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'starter')`, [ws]);
  assert.equal(await calCheck("microsoft", "a@acme.com"), null, "every paid plan has 6");
  for (const n of [2, 3, 4, 5, 6]) await q(`insert into calendar_accounts (workspace_id, user_id, provider, account_email) values ($1, $2, 'google', $3)`, [ws, user, `c${n}@acme.com`]);
  assert.match((await calCheck("microsoft", "a@acme.com"))!, /Each seat can connect 6 calendars/, "the 7th is refused");
  await q(`update workspace_billing set plan = 'business' where workspace_id = $1`, [ws]);
  assert.match((await calCheck("microsoft", "a@acme.com"))!, /6 calendars/, "Business has 6 too");
});

test("Settings › Billing reads the plan and this month; members only; old ids map to the new plans", async () => {
  const { ws, user } = await workspace("pro");
  await q(`update workspace_billing set billing_interval = 'year' where workspace_id = $1`, [ws]);
  await fill(ws);
  await q(`select ai_credit_take($1, 3)`, [ws]);
  const s = (await q(`select plan_status($1) s`, [ws]))[0].s;
  assert.deepEqual(
    [s.plan, s.interval, s.submissions, s.submissions_cap, s.ai_credits, s.ai_credits_cap, s.sends_cap, s.socials_cap, s.open, s.trial_end],
    ["pro", "year", 1, 10000, 3, 7500, 50000, 15, true, null],
  );
  const c = await pool.connect();
  try {
    const stranger = uuid7();
    await c.query(`set role authenticated`);
    await c.query(`select set_config('request.jwt.claim.sub', $1, false)`, [stranger]);
    await assert.rejects(c.query(`select plan_status($1)`, [ws]), /Workspace not found/);
    await assert.rejects(c.query(`select ai_credit_take($1, 1)`, [ws]), /permission denied/);
    await assert.rejects(c.query(`select plan_open($1)`, [ws]), /permission denied/);
    await assert.rejects(c.query(`update plan_usage set ai_credits = 0`), /permission denied/);
    await c.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user]);
    assert.equal((await c.query(`select plan_status($1) s`, [ws])).rows[0].s.plan, "pro");
  } finally {
    await c.query(`reset role`);
    await c.query(`select set_config('request.jwt.claim.sub', '', false)`);
    c.release();
  }
  for (const [old, now] of [["team", "pro"], ["starter", "growth"], ["business", "scale"], ["free", "trial"]]) {
    await q(`update workspace_billing set plan = $2 where workspace_id = $1`, [ws, old]);
    assert.equal((await q(`select plan from workspace_billing where workspace_id = $1`, [ws]))[0].plan, now, `${old} is saved as ${now}`);
  }
});

test("the trial: 14 days from the start, its limits cover both months it spans, and when it ends the workspace is on Free", async () => {
  const { ws } = await workspace();
  const s0 = (await q(`select plan_status($1) s`, [ws]))[0].s;
  assert.equal(s0.plan, "trial");
  assert.equal(s0.open, true);
  const days = (new Date(s0.trial_end).getTime() - Date.now()) / 86_400_000;
  assert.ok(days > 13.9 && days <= 14, "14 days from when the workspace was made");
  // A trial that started last month: what it used then counts against the same trial.
  await q(`insert into workspace_billing (workspace_id, plan, trial_ends_at) values ($1, 'trial', now() + interval '1 hour')`, [ws]);
  await q(`insert into plan_usage (workspace_id, month, ai_credits, sends, submissions) values ($1, (plan_month() - interval '1 month')::date, 95, 900, 249)`, [ws]);
  assert.equal((await q(`select send_month_room($1) r`, [ws]))[0].r, 100);
  assert.equal((await q(`select ai_credit_take($1, 6) ok`, [ws]))[0].ok, false, "95 used last month leaves 5");
  assert.equal((await q(`select ai_credit_take($1, 5) ok`, [ws]))[0].ok, true);
  await fill(ws);
  assert.equal(await hidden(ws), 0, "fill 250 of the trial shows");
  await fill(ws);
  assert.equal(await hidden(ws), 1, "fill 251 is saved and hidden");
  const s1 = (await q(`select plan_status($1) s`, [ws]))[0].s;
  assert.deepEqual([s1.ai_credits, s1.sends, s1.submissions], [100, 900, 251]);
  // The trial ends: the workspace is on Free by itself, and its own month alone counts.
  await q(`update workspace_billing set trial_ends_at = now() - interval '1 minute' where workspace_id = $1`, [ws]);
  assert.equal((await q(`select workspace_plan($1) p`, [ws]))[0].p, "free");
  assert.equal((await q(`select plan from workspace_billing where workspace_id = $1`, [ws]))[0].plan, "trial", "nothing had to be saved");
  const f = (await q(`select plan_status($1) s`, [ws]))[0].s;
  assert.deepEqual([f.plan, f.open, f.trial_end, f.sends, f.sends_cap, f.ai_credits, f.ai_credits_cap, f.submissions, f.submissions_cap, f.socials_cap], ["free", true, null, 0, 500, 5, 100, 2, 100, 1]);
  assert.equal((await q(`select send_month_room($1) r`, [ws]))[0].r, 500);
  assert.equal((await q(`select ai_credit_take($1, 1) ok`, [ws]))[0].ok, true);
  // Free shows 100 answers a month and saves the rest hidden: two racing for the last one, exactly one shows.
  await q(`update plan_usage set submissions = 99 where workspace_id = $1 and month = plan_month()`, [ws]);
  await Promise.all([fill(ws), fill(ws)]);
  assert.equal(await hidden(ws), 2, "one from the trial, one from Free");
  // Picking a plan opens everything and shows every hidden fill; last month's use no longer counts.
  await q(`update workspace_billing set plan = 'growth' where workspace_id = $1`, [ws]);
  assert.equal(await hidden(ws), 0);
  assert.equal((await q(`select plan_open($1) o`, [ws]))[0].o, true);
  assert.equal((await q(`select send_month_room($1) r`, [ws]))[0].r, 10000);
  assert.equal((await q(`select ai_credit_take($1, 900) ok`, [ws]))[0].ok, true, "Growth has 2,000 a month");
});

const DAYS_LEFT = `select extract(epoch from plan_trial_end($1) - now()) / 86400 d`;
const daysLeft = async (ws: string) => Math.round(Number((await q(DAYS_LEFT, [ws]))[0].d));

test("254: workspaces made before it keep 30 days, running it again changes nothing, and owners can't change theirs", async () => {
  // As the database was before 254, with one workspace in it.
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query("alter table workspaces drop column trial_days");
    const [old, fresh] = [uuid7(), uuid7()];
    await c.query(`insert into workspaces (id, name, created_at) values ($1, 'Old', now() - interval '20 days')`, [old]);
    const sql = readFileSync(new URL("../../supabase/migrations/254_trial_14_days.sql", import.meta.url), "utf8");
    await c.query(sql);
    await c.query(`insert into workspaces (id, name) values ($1, 'New')`, [fresh]);
    await c.query(sql);
    const left = async (ws: string) => Math.round(Number((await c.query(DAYS_LEFT, [ws])).rows[0].d));
    assert.equal(await left(old), 10, "30 days, 20 of them gone");
    assert.equal(await left(fresh), 14);
    // An unfinished checkout leaves a billing row with no date: the same trial.
    await c.query(`insert into workspace_billing (workspace_id, stripe_customer_id) values ($1, 'cus_old')`, [old]);
    assert.equal(await left(old), 10);
  } finally {
    await c.query("rollback");
    c.release();
  }
  assert.equal((await q(`select has_column_privilege('authenticated', 'public.workspaces', 'trial_days', 'update') x`))[0].x, false);
});

test("254: a form made in chat and claimed late still gets a full trial, and never a shorter one", async () => {
  const { user } = await workspace();
  const claim = async (age: number, days: number) => {
    const hash = createHash("sha256").update(uuid7()).digest("hex");
    const ws = uuid7();
    await q(`insert into workspaces (id, name, guest_token_hash, guest_until, created_at, trial_days) values ($1, 'Guest', $2, now(), now() - make_interval(days => $3), $4)`, [ws, hash, age, days]);
    await q(`select guest_claim($1, $2)`, [hash, user]);
    return daysLeft(ws);
  };
  assert.equal(await claim(13, 14), 14);
  assert.equal(await claim(5, 30), 25, "made before 254: its 30 days");
});

test("the trial emails' list: every trial near its end, only once, and no one with a plan or an old trial", async () => {
  const make = async (o: { end: string; plan?: string; tips?: boolean }) => {
    const { ws, user } = await workspace();
    // Made long before TIPS_START, so only the trial emails reach it.
    await q(`update workspaces set created_at = '2026-01-01' where id = $1`, [ws]);
    await q(`insert into workspace_billing (workspace_id, plan, trial_ends_at, status) values ($1, $2, now() + $3::interval, $4)`, [ws, o.plan ?? "trial", o.end, o.plan ? "trialing" : null]);
    if (o.tips === false) await q(`update workspace_members set tips = false where workspace_id = $1`, [ws]);
    return `${user}@t.io`;
  };
  const [ending, ended] = [await make({ end: "2 days" }), await make({ end: "-1 day" })];
  const quiet = [await make({ end: "10 days" }), await make({ end: "-9 days" }), await make({ end: "2 days", plan: "growth" }), await make({ end: "2 days", tips: false })];
  const got: string[] = [];
  const now = new Date();
  now.setUTCHours(12, 0, 0, 0);
  const o = { mailer: { send: async (m: { to: string }) => (got.push(m.to), "id") }, base: "https://app.tryclaritia.com", secret: "x".repeat(40), env: {}, now: () => now, wait: async () => {} };
  // Two workers at once, then a restart.
  await Promise.all([sendTips(pool, o), sendTips(pool, o)]);
  await sendTips(pool, o);
  for (const to of [ending, ended]) assert.equal(got.filter((x) => x === to).length, 1, "exactly one email");
  for (const to of quiet) assert.ok(!got.includes(to));
});

test("254: a plan picked during the trial sends Growth's emails at most until its first payment", async () => {
  const room = async (plan: string, status: string | null, extra = 0, periodStart = "20 days") => {
    const { ws } = await workspace();
    await q(`insert into workspace_billing (workspace_id, plan, status, extra_sends, trial_ends_at, period_start) values ($1, $2, $3, $4, now(), now() + $5::interval)`, [ws, plan, status, extra, periodStart]);
    return (await q(`select workspace_sends_cap($1) c`, [ws]))[0].c;
  };
  assert.equal(await room("trial", null), 500, "its trial ends now: Free");
  assert.equal(await room("growth", "trialing"), 10000);
  assert.equal(await room("scale", "trialing", 3_000_000), 10000, "packs wait for the first payment too");
  assert.equal(await room("scale", "active", 50000), 250000);
  assert.equal(await room("scale", "past_due", 50000, "2 days"), 10000, "the first payment failed");
  assert.equal(await room("scale", "past_due"), 200000, "a later payment failed");
  assert.equal(await room("pro", null), 50000, "a plan given by hand has no status");
});

test("a workspace older than its trial with no billing row is on Free", async () => {
  const { ws } = await workspace();
  await q(`update workspaces set created_at = now() - interval '31 days' where id = $1`, [ws]);
  assert.equal((await q(`select plan_open($1) o`, [ws]))[0].o, true);
  assert.equal((await q(`select workspace_plan($1) p`, [ws]))[0].p, "free");
  assert.equal((await q(`select send_month_room($1) r`, [ws]))[0].r, 500);
});

test("259: teams that already pay are given the price they pay, once, and never one Stripe has set", async () => {
  const sql = readFileSync(new URL("../../supabase/migrations/259_free_plan.sql", import.meta.url), "utf8");
  const make = async (plan: string, interval: string, packs: object, cents: number | null = null, sub: string | null = "sub_x") => {
    const { ws } = await workspace();
    await q(`insert into workspace_billing (workspace_id, plan, billing_interval, packs, plan_cents, stripe_subscription_id) values ($1, $2, $3, $4, $5, $6)`, [ws, plan, interval, packs, cents, sub]);
    return ws;
  };
  const all = [await make("growth", "month", { "50k": 1 }), await make("scale", "year", { "10k": 2, "100k": 1 }), await make("pro", "month", {}, 19900), await make("pro", "month", {}, null, null), await make("trial", "month", {})];
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(sql);
    await c.query(sql);
    const got = [];
    for (const ws of all) got.push(Object.values((await c.query(`select plan_cents, extras_cents from workspace_billing where workspace_id = $1`, [ws])).rows[0]));
    assert.deepEqual(got, [[4900, 4000], [31900, 9000], [19900, null], [null, null], [null, null]]);
  } finally {
    await c.query("rollback");
    c.release();
  }
});
