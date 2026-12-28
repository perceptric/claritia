// Scheduled work can't take each other down (252_steps_alone.sql): each step of the minute's work is broken in turn and
// the others still finish; a row that fails is skipped and the rest go on; what failed is counted and emailed at most
// once an hour, with no customer data.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import pg from "pg";
import { pgRpc } from "../../worker-intel/rpc.ts";
import { opsAlerts } from "../../worker-intel/jobs/opsAlerts.ts";
import { uuid7 } from "./ids.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 4 });
after(() => pool.end());

/** Run in a transaction that's always undone, so the functions broken here are whole again after. */
async function undone(fn: (q: (sql: string, p?: unknown[]) => Promise<Record<string, unknown>[]>) => Promise<void>) {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query("delete from ops_failures");
    await fn(async (sql, p = []) => (await c.query(sql, p)).rows);
  } finally {
    await c.query("rollback");
    c.release();
  }
}

/** Every step a tick runs, from its own source. */
async function stepsOf(tick: string) {
  const src = (await pool.query(`select prosrc from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace`, [tick])).rows[0].prosrc as string;
  return [...src.matchAll(/run_step\('([^']+)', (?:'|\$q\$)select (\w+)\(/g)].map((m) => ({ name: m[1]!, fn: m[2]! }));
}

/** Replace a function's body, keeping its arguments and result. */
const swap = (fn: string, body: string) => `do $do$ declare d text; begin
  select format($s$create or replace function public.%I(%s) returns %s language plpgsql security definer set search_path = public as $f$ ${body} $f$$s$, proname, pg_get_function_arguments(oid), pg_get_function_result(oid))
    into d from pg_proc where proname = '${fn}' and pronamespace = 'public'::regnamespace; execute d; end $do$`;

for (const tick of ["minute_tick", "prune_tick", "reports_nightly", "workflows_tick"]) {
  test(`${tick}: with any one step broken, every other step's work is kept`, async () => {
    const steps = await stepsOf(tick);
    assert.ok(steps.length >= 2);
    const fns = [...new Set(steps.map((s) => s.fn))].filter((f) => f !== "prune_batch");
    for (const broken of fns)
      await undone(async (q) => {
        await q(`create table public.t_ran (fn text)`);
        const ret = async (fn: string) => ((await q(`select pg_get_function_result(oid) r from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace`, [fn]))[0]!.r === "void" ? "return;" : "return 0;");
        for (const fn of fns) await q(swap(fn, fn === broken ? `begin insert into t_ran values ('${fn}'); raise exception 'bad row ana@acme.com'; end` : `begin insert into t_ran values ('${fn}'); ${await ret(fn)} end`));
        await q(`select ${tick}()`);
        const failed = await q(`select kind, name, code, n::int n from ops_failures where kind = 'step'`);
        const ran = (await q(`select fn from t_ran`)).map((r) => r.fn);
        assert.ok(!ran.includes(broken), "the broken step is undone");
        // Steps on a clock run only in their minute; those that always run must all be there.
        const always = tick === "minute_tick" ? ["fire_due_schedules", "sources_due", "nurture_advance", "sends_due"] : fns;
        for (const fn of always) if (fn !== broken) assert.ok(ran.includes(fn), `${fn} is kept when ${broken} fails`);
        if (always.includes(broken)) assert.deepEqual(failed, [{ kind: "step", name: broken, code: "P0001", n: 1 }]);
      });
  });
}

test("a step that runs out of time is undone and the next one still runs", () =>
  undone(async (q) => {
    await q(`set local statement_timeout = '400ms'`);
    await q(`do $$ begin perform run_step('slow', 'select pg_sleep(5)'); perform run_step('next', 'select ops_fail(''t'', ''ran'')'); end $$`);
    assert.deepEqual((await q(`select kind, name, code from ops_failures order by kind`)).map((r) => `${r.kind} ${r.name} ${r.code}`), ["step slow 57014", "t ran "]);
  }));

test("one bad enrollment is put off an hour and the others get their email", () =>
  undone(async (q) => {
    const ws = uuid7();
    await q(`insert into workspaces (id, name) values ($1, 'steps')`, [ws]);
    const email = (await q(`insert into emails (workspace_id, name, kind, subject, html, text) values ($1, 'Hi', 'broadcast', 'Hi', '<p>Hi</p>', 'Hi') returning id`, [ws]))[0]!.id;
    const n = (await q(`insert into nurtures (workspace_id, name, status, live_at) values ($1, 'N', 'live', now()) returning id`, [ws]))[0]!.id;
    await q(`insert into nurture_steps (workspace_id, nurture_id, position, wait_days, email_id, approved_at) values ($1, $2, 1, 0, $3, now())`, [ws, n, email]);
    for (const e of ["a", "bad", "c"]) {
      const c = (await q(`insert into contacts (workspace_id, email, email_clean) values ($1, $2, $2) returning id`, [ws, `${e}@acme.com`]))[0]!.id;
      await q(`insert into nurture_enrollments (workspace_id, nurture_id, contact_id, step, next_at) values ($1, $2, $3, 1, now() - interval '1 minute')`, [ws, n, c]);
    }
    await q(`create function public.t_bad() returns trigger language plpgsql as $$ begin if new.to_email like 'bad@%' then raise exception 'no'; end if; return new; end $$`);
    await q(`create trigger t_bad before insert on email_messages for each row execute function public.t_bad()`);
    await q(`select nurture_advance(500)`);
    assert.deepEqual((await q(`select to_email from email_messages where workspace_id = $1 order by 1`, [ws])).map((r) => r.to_email), ["a@acme.com", "c@acme.com"]);
    assert.equal((await q(`select count(*)::int n from nurture_enrollments where workspace_id = $1 and status = 'active' and next_at > now() + interval '50 minutes'`, [ws]))[0]!.n, 1);
    assert.equal((await q(`select n::int n from ops_failures where kind = 'row' and name = 'nurture_advance'`))[0]!.n, 1);
  }));

test("a job that gives up is counted; one that will try again isn't", () =>
  undone(async (q) => {
    const id = (await q(`insert into jobs (kind, key, status, attempts, max_attempts, locked_by, locked_until) values ('t_job', '', 'running', 1, 2, 'w', now() + interval '1 minute') returning id`))[0]!.id;
    await q(`select finish_job($1, 'w', false, 'x')`, [id]);
    assert.equal((await q(`select 1 from ops_failures where kind = 'job'`)).length, 0);
    await q(`update jobs set status = 'running', attempts = 2, locked_by = 'w' where id = $1`, [id]);
    await q(`select finish_job($1, 'w', false, 'x')`, [id]);
    await q(`insert into jobs (kind, key, status, attempts, max_attempts, locked_by, locked_until) select 't_job', '', 'running', 2, 2, 'w', now() - interval '1 minute' from generate_series(1, 3)`);
    await q(`select recover_jobs()`);
    assert.equal((await q(`select n::int n from ops_failures where kind = 'job' and name = 't_job'`))[0]!.n, 4);
  }));

test("failures are emailed once an hour for each, and again when the email itself failed", async () => {
  const rpc = pgRpc(pool);
  await pool.query(`delete from ops_failures`);
  const got: string[] = [];
  let down = true;
  const mailer = { send: async (m: { to: string; raw: string | Uint8Array }) => { if (down) throw new Error("smtp"); got.push(m.to); return { id: "x" }; } };
  const d = { mailer: mailer as never, from: "alerts@t.io", to: ["ops@t.io"], log: () => {} };
  const hourLater = () => pool.query(`update ops_failures set tried_at = tried_at - interval '61 minutes'`);
  await rpc("ops_fail", { p_kind: "submission", p_name: "refused", p_code: "22P05" });
  await assert.rejects(opsAlerts(rpc, d), /smtp/);
  down = false;
  await opsAlerts(rpc, d);
  assert.equal(got.length, 0, "not again within the hour");
  await hourLater();
  await opsAlerts(rpc, d);
  assert.equal(got.length, 1, "the email that failed is sent again");
  await hourLater();
  await opsAlerts(rpc, d);
  assert.equal(got.length, 1, "nothing new, no email");
  await Promise.all(Array.from({ length: 20 }, () => rpc("ops_fail", { p_kind: "submission", p_name: "refused", p_code: "22P05" })));
  await opsAlerts(rpc, d);
  await opsAlerts(rpc, d);
  assert.equal(got.length, 2, "twenty more are one email");
  await pool.query(`delete from ops_failures`);
});

test("only the server can count failures, and nobody can run a step by name", async () => {
  const may = (role: string, fn: string) => pool.query(`select has_function_privilege($1, $2, 'execute') ok`, [role, fn]).then((r) => r.rows[0].ok as boolean);
  for (const role of ["anon", "authenticated"]) for (const fn of ["ops_fail(text,text,text,int)", "ops_due()", "ops_told(jsonb)", "run_step(text,text)"]) assert.equal(await may(role, fn), false, `${role} ${fn}`);
  assert.equal(await may("service_role", "run_step(text,text)"), false);
  assert.equal(await may("service_role", "ops_fail(text,text,text,int)"), true);
});
