// A form's own workflow on a real database (234, docs/forms-guided.md): it comes with the form and goes with it, the
// emails that were on move into it with their words, each answer starts it once (also one with no email), nobody gets an
// email twice, off stays off, and the workflow functions leave it to its form. Needs PG_URL with every migration.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { after, test } from "node:test";
import pg from "pg";
import type { Job } from "../../src/lib/jobs.ts";
import { SendError } from "../../src/lib/email/provider.ts";
import { problems, cleanBody } from "../../src/lib/workflows/check.ts";
import type { Body, Step } from "../../src/lib/workflows/types.ts";
import { formNotify } from "../../worker-intel/jobs/forms.ts";
import { moveRun, workflowRun } from "../../worker-intel/jobs/workflows.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 8 });
const rpc = pgRpc(pool);
after(() => pool.end());
const q = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows as T[];
const one = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await q<T>(sql, p))[0]!;
const refused = (p: Promise<unknown>, words: string) => assert.rejects(p, (e: Error) => e.message.includes(words));
const signal = () => new AbortController().signal;

async function as<T = Record<string, unknown>>(user: string, sql: string, p: unknown[] = []): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user]);
    await c.query(`set role authenticated`);
    return (await c.query(sql, p)).rows[0] as T;
  } finally {
    await c.query(`reset role`);
    await c.query(`select set_config('request.jwt.claim.sub', '', false)`);
    c.release();
  }
}

const FIELDS = { steps: [{ id: "s1", fields: [{ id: "f1", key: "email", type: "email", label: "Email", required: false }, { id: "f2", key: "first_name", type: "text", label: "Name", required: false }] }] };
type Flow = { id: string; name: string; status: string; live_version: number | null; draft: Body };
const flowOf = (form: string) => one<Flow>("select id, name, status, live_version, draft from workflows where form_id = $1", [form]);

async function workspace() {
  const [ws, u] = [randomUUID(), randomUUID()];
  const mail = `o-${ws.slice(0, 8)}@team.io`;
  await q("insert into workspaces (id, name) values ($1, 'Acme')", [ws]);
  await q("insert into auth.users (id, email) values ($1, $2)", [u, mail]);
  await q("insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')", [ws, u]);
  return { ws, u, mail };
}
type W = Awaited<ReturnType<typeof workspace>>;
async function form(w: W, over: object = {}, name = "Contact us") {
  return (await one<{ id: string }>("insert into forms (workspace_id, name, draft, created_by) values ($1, $2, $3, $4) returning id", [w.ws, name, { ...FIELDS, ...over }, w.u])).id;
}
/** Publishes a form, and its workflow the way startFormFlow does. */
async function publish(w: W, id: string, flow = true) {
  const draft = (await one<{ draft: object }>("select draft from forms where id = $1", [id])).draft;
  await q("select form_publish($1, $2, $3)", [id, w.u, draft]);
  const f = await flowOf(id);
  if (flow) await q("select workflow_publish($1, $2, $3, '[]')", [f.id, w.u, f.draft]);
  return f.id;
}
async function answer(id: string, email: string | null, name = "Maya") {
  const contact = email ? { email, email_clean: email, email_class: "work", first_name: name } : null;
  return (await one<{ r: { id: string } }>("select form_submit_all($1, 1, $2, $3, '{}', $4, '{}', 'US', null, false) r", [id, randomUUID(), { email, first_name: name }, contact])).r.id;
}

function worker(fail: (to: string, n: number) => Error | null = () => null) {
  const mails: { to: string; raw: string }[] = [];
  const tries = new Map<string, number>();
  const mailer = {
    send: async (m: { to: string; raw: string }) => {
      const n = (tries.get(m.to) ?? 0) + 1;
      tries.set(m.to, n);
      const e = fail(m.to, n);
      if (e) throw e;
      mails.push(m);
      return "id";
    },
  };
  const opts = { mailer: mailer as never, base: "https://app.test", from: "mail@tryclaritia.com" };
  const clock = { at: null as number | null };
  const deps = { mail: opts, now: () => clock.at ?? Date.now() };
  const notify = formNotify(rpc, { ...opts, move: moveRun(rpc, deps) });
  /** Every queued form_notify job of a workspace, as the worker takes them. */
  const go = async (ws: string) => {
    const jobs = await q<{ id: string; key: string; payload: Record<string, unknown> }>("delete from jobs where workspace_id = $1 and kind = 'form_notify' returning id, key, payload", [ws]);
    for (const j of jobs) await notify({ ...j, kind: "form_notify", workspace_id: ws, attempts: 1, max_attempts: 3 } as Job, signal());
    return jobs.length;
  };
  const timer = (ws: string) => workflowRun(rpc, deps)({ id: randomUUID(), kind: "workflow_run", key: ws, workspace_id: ws, payload: {}, attempts: 1, max_attempts: 3 } as Job, signal());
  return { go, timer, mails, clock, to: () => mails.map((m) => m.to).sort() };
}

test("a new form has its workflow: both emails, ready to go, waiting for the form", async () => {
  const w = await workspace();
  const id = await form(w);
  const f = await flowOf(id);
  assert.deepEqual([f.name, f.status, f.live_version], ["Contact us", "draft", null]);
  assert.deepEqual(f.draft.steps.map((s) => [s.id, s.kind]), [["reply", "reply"], ["team", "team"]]);
  assert.deepEqual((f.draft.steps[1] as Extract<Step, { kind: "team" }>).to, [w.mail]);
  assert.deepEqual(problems(cleanBody(f.draft)), []);
  assert.deepEqual(cleanBody(f.draft).steps, f.draft.steps, "the words the database starts with are the ones the app keeps");
  await q("update forms set name = 'Say hello' where id = $1", [id]);
  assert.equal((await flowOf(id)).name, "Say hello");
  await q("delete from forms where id = $1", [id]);
  assert.equal((await q("select 1 from workflows where form_id = $1", [id])).length, 0);
});

test("each answer sends the thank-you and the team email once, also with the job run twice", async () => {
  const w = await workspace();
  const id = await form(w);
  await publish(w, id);
  const sid = await answer(id, "maya@linear.app");
  const k = worker();
  assert.equal(await k.go(w.ws), 1, "one job an answer");
  assert.deepEqual(k.to(), ["maya@linear.app", w.mail].sort());
  await q("select enqueue_job($1, 'form_notify', $2, $3)", [w.ws, `form_notify:${sid}`, { submission: sid }]);
  await k.go(w.ws);
  assert.equal(k.mails.length, 2);
  const runs = await q("select status, contact_id from workflow_runs where workspace_id = $1", [w.ws]);
  assert.deepEqual(runs.map((r) => r.status), ["done"]);
  // The same person again: a second answer, a second pair of emails.
  await answer(id, "maya@linear.app");
  await k.go(w.ws);
  assert.equal(k.mails.length, 4);
});

// A complete workflow on a form (docs/b2b-workflows.md): its lead alert is a Slack message, and an email without Slack.
test("a lead alert with no Slack goes by email, and never twice to someone the form already told", async () => {
  const w = await workspace();
  const rep = randomUUID();
  const repMail = `rep-${rep.slice(0, 8)}@team.io`;
  await q("insert into auth.users (id, email) values ($1, $2)", [rep, repMail]);
  await q("insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'member')", [w.ws, rep]);
  const id = await form(w);
  await q("update workflows set draft = jsonb_set(draft, '{steps}', (select jsonb_agg(s) from jsonb_array_elements(draft->'steps') s where s->>'kind' <> 'reply')) where form_id = $1", [id]);
  await publish(w, id);
  const alert = async (to: string, stopOn?: string[]) => {
    const body = { trigger: { kind: "form", forms: [id] }, steps: [{ id: "s1", kind: "slack", to, text: "New demo request" }], goals: [], entry: { mode: "once", gapDays: 30 }, ...(stopOn ? { stopOn } : {}) };
    const wf = (await one<{ id: string }>("insert into workflows (workspace_id, name, draft) values ($1, 'Demo', $2) returning id", [w.ws, body])).id;
    await q("select workflow_publish($1, $2, $3, '[]')", [wf, w.u, JSON.stringify(body)]);
    return async () => (await one<{ status: string }>("select d.status from workflow_steps_done d join workflow_runs r on r.id = d.run_id where r.workflow_id = $1", [wf])).status;
  };
  const [toRep, toMaker, before] = [await alert(rep, ["booked"]), await alert(w.u, ["booked"]), await alert(rep)];
  await answer(id, "maya@linear.app");
  const k = worker();
  await k.go(w.ws);
  assert.deepEqual(k.to(), [w.mail], "the form's own notification, and no plain confirmation");
  await q("select workflow_scan()");
  await k.timer(w.ws);
  assert.deepEqual(k.to(), [w.mail, repMail].sort());
  assert.deepEqual([await toRep(), await toMaker(), await before()], ["done", "skipped", "skipped"]);
  assert.match(k.mails.find((m) => m.to === repMail)!.raw, /New demo request/);
});

test("an answer with no email still reaches the team", async () => {
  const w = await workspace();
  const id = await form(w);
  await publish(w, id);
  await answer(id, null);
  const k = worker();
  await k.go(w.ws);
  assert.deepEqual(k.to(), [w.mail]);
  const steps = await q("select d.step_id, d.status from workflow_steps_done d join workflow_runs r on r.id = d.run_id where r.workspace_id = $1 order by d.step_id", [w.ws]);
  assert.deepEqual(steps.map((s) => [s.step_id, s.status]), [["reply", "skipped"], ["team", "done"]]);
});

test("off sends nothing, spam and tests send nothing", async () => {
  const w = await workspace();
  const id = await form(w);
  const flow = await publish(w, id);
  await as(w.u, "select workflow_set_status($1, 'paused')", [flow]);
  await answer(id, "maya@linear.app");
  const k = worker();
  assert.equal(await k.go(w.ws), 0, "nothing to send, so no job");
  await as(w.u, "select workflow_set_status($1, 'live')", [flow]);
  const spam = await answer(id, "eve@linear.app");
  await q("update submissions set spam = true where id = $1", [spam]);
  await k.go(w.ws);
  assert.equal(k.mails.length, 0);
  assert.equal((await q("select 1 from workflow_runs where workspace_id = $1", [w.ws])).length, 0);
});

test("the provider saying not now: the run waits at the step and sends only what's left", async () => {
  const w = await workspace();
  const id = await form(w);
  await publish(w, id);
  await answer(id, "maya@linear.app");
  const k = worker((to, n) => (to === w.mail && n === 1 ? new SendError("rate", { later: true }) : null));
  await k.go(w.ws);
  assert.deepEqual(k.to(), ["maya@linear.app"]);
  const r = await one<{ status: string; at_step: string; later: boolean }>("select status, at_step, next_at > now() later from workflow_runs where workspace_id = $1", [w.ws]);
  assert.deepEqual([r.status, r.at_step, r.later], ["active", "team", true]);
  await q("update workflow_runs set next_at = now() where workspace_id = $1", [w.ws]);
  await k.timer(w.ws);
  assert.deepEqual(k.to(), ["maya@linear.app", w.mail].sort());
  assert.equal((await one("select status from workflow_runs where workspace_id = $1", [w.ws])).status, "done");
});

test("steps after a wait go on, for a run with no contact too", async () => {
  const w = await workspace();
  const id = await form(w);
  const f = await flowOf(id);
  const body = { ...f.draft, steps: [...f.draft.steps, { id: "w1", kind: "wait", days: 1, hours: 0 }, { id: "t2", kind: "team", to: ["late@team.io"], subject: "Still there", answers: false }] };
  await q("update workflows set draft = $2 where id = $1", [f.id, body]);
  await publish(w, id);
  await answer(id, null);
  const k = worker();
  await k.go(w.ws);
  assert.deepEqual(k.to(), [w.mail]);
  k.clock.at = Date.now() + 2 * 86_400_000;
  await q("update workflow_runs set next_at = now() - interval '1 minute' where workspace_id = $1", [w.ws]);
  k.clock.at = Date.now() + 2 * 86_400_000;
  await k.timer(w.ws);
  assert.deepEqual(k.to(), ["late@team.io", w.mail].sort());
});

test("forms made before: emails that were on move over as they were, off stays off", async () => {
  const w = await workspace();
  const notify = { on: true, to: ["sam@team.io", "kim@team.io"], subject: "New lead: {{name}}", answers: false, slack: false };
  const reply = { on: true, from: "owner", subject: "Hello {{first_name|there}}", body: "We got it.", workOnly: true };
  const both = await form(w, { notify, reply }, "Both");
  const alert = await form(w, { notify, reply: { ...reply, on: false } }, "Alert only");
  const none = await form(w, { notify: { ...notify, on: false }, reply: { ...reply, on: false } }, "None");
  const edited = await form(w, { notify }, "Edited");
  const draftOn = await form(w, { reply }, "Draft on");
  const slackOnly = await form(w, { notify: { ...notify, to: [], slack: true } }, "Slack only");
  for (const id of [both, alert, none, edited, slackOnly]) await publish(w, id, false);
  await q("update forms set draft = jsonb_set(draft, '{notify,subject}', '\"Soon\"') where id = $1", [edited]);
  await q("delete from workflows where workspace_id = $1", [w.ws]);
  const sql = await readFile(new URL("../../supabase/migrations/234_form_workflows.sql", import.meta.url), "utf8");
  // The migration's own block, again: it only touches forms with no workflow.
  await q(sql.slice(sql.indexOf("-- The forms made before this")).split(/(?=^do \$\$;?$)/m)[1]!);
  const live = async (id: string) => (await one<{ body: Body }>("select v.body from workflows w join workflow_versions v on v.workflow_id = w.id and v.version = w.live_version where w.form_id = $1", [id])).body;

  const a = await flowOf(both);
  assert.deepEqual([a.status, a.live_version], ["live", 1]);
  assert.deepEqual((await live(both)).steps, [{ id: "reply", kind: "reply", from: "owner", subject: "Hello {{first_name|there}}", body: "We got it.", workOnly: true }, { id: "team", kind: "team", to: ["sam@team.io", "kim@team.io"], subject: "New lead: {{name}}", answers: false }]);
  assert.deepEqual((await live(alert)).steps.map((s) => s.id), ["team"], "the reply that was off isn't sent");
  const n = await flowOf(none);
  assert.deepEqual([n.status, n.live_version], ["paused", null]);
  assert.equal((n.draft.steps[0] as Extract<Step, { kind: "reply" }>).body, "We got it.", "words written before are kept");
  assert.equal((((await live(edited)).steps[0]) as Extract<Step, { kind: "team" }>).subject, "New lead: {{name}}");
  assert.equal(((await flowOf(edited)).draft.steps[0] as Extract<Step, { kind: "team" }>).subject, "Soon", "an edit not published yet waits in the draft");
  assert.equal((await flowOf(draftOn)).status, "draft");
  assert.equal((await flowOf(slackOnly)).status, "paused", "a form that only posts in Slack sends no email");

  // An answer the old way sent for already: its workflow doesn't send it again.
  const sid = await answer(both, "maya@linear.app");
  await q("select form_notify_claim($1, $2)", [sid, ["reply", "alert:sam@team.io"]]);
  const k = worker();
  await k.go(w.ws);
  assert.deepEqual(k.to(), ["kim@team.io"]);
});

test("the workflow functions leave a form's workflow to its form", async () => {
  const w = await workspace();
  const id = await form(w);
  const f = await flowOf(id);
  await refused(as(w.u, "select workflow_delete($1)", [f.id]), "belongs to its form");
  await refused(as(w.u, "select workflow_rename($1, 'X')", [f.id]), "Rename the form");
  await refused(as(w.u, "select workflow_duplicate($1)", [f.id]), "copied with its form");
  // Off and on again before the form is out: it goes back to waiting for the form.
  await as(w.u, "select workflow_set_status($1, 'paused')", [f.id]);
  await as(w.u, "select workflow_set_status($1, 'live')", [f.id]);
  assert.equal((await flowOf(id)).status, "draft");
  // Saving keeps its name and the form it starts from.
  const rev = (await one<{ draft_revision: number }>("select draft_revision from workflows where id = $1", [f.id])).draft_revision;
  await as(w.u, "select workflow_save($1, $2, 'Other', $3, $4)", [w.ws, f.id, { ...f.draft, trigger: { kind: "form", forms: [] } }, rev]);
  const after = await flowOf(id);
  assert.deepEqual([after.name, after.draft.trigger], ["Contact us", { kind: "form", forms: [id] }]);
  const flows = await as<{ r: { form_id: string; emails: number; live: boolean; answers: number }[] }>(w.u, "select form_flows($1) r", [w.ws]);
  assert.deepEqual(flows.r.map((x) => [x.form_id, x.emails, x.live, x.answers]), [[id, 2, false, 0]]);
  const other = await workspace();
  assert.deepEqual((await as<{ r: unknown[] }>(other.u, "select form_flows($1) r", [w.ws])).r, []);
});

test("the list counts a form's answers, without spam and tests", async () => {
  const w = await workspace();
  const id = await form(w);
  await publish(w, id);
  await answer(id, "ana@linear.app");
  await q("update submissions set spam = true where id = $1", [await answer(id, "eve@linear.app")]);
  await q("update submissions set test = true where id = $1", [await answer(id, "tom@linear.app")]);
  const flows = await as<{ r: { form_id: string; answers: number }[] }>(w.u, "select form_flows($1) r", [w.ws]);
  assert.deepEqual(flows.r.map((x) => [x.form_id, x.answers]), [[id, 1]]);
});

test("a copy of a form takes its workflow's steps along, and off when the original is off", async () => {
  const w = await workspace();
  const a = await form(w);
  const fa = await flowOf(a);
  const [reply, team] = fa.draft.steps;
  await q("update workflows set draft = jsonb_set(draft, '{steps}', $2), status = 'paused' where id = $1", [fa.id, JSON.stringify([{ ...reply!, subject: "My words" }, team])]);
  const b = await form(w, {}, "Contact us copy");
  await as(w.u, "select form_flow_copy($1, $2)", [a, b]);
  const fb = await flowOf(b);
  assert.deepEqual([fb.status, (fb.draft.steps[0] as { subject: string }).subject, fb.draft.trigger], ["paused", "My words", { kind: "form", forms: [b] }]);
  const other = await workspace();
  await refused(as(other.u, "select form_flow_copy($1, $2)", [a, b]), "Form not found");
});

test("Email my results can be claimed, once", async () => {
  const w = await workspace();
  const id = await form(w);
  await publish(w, id);
  const sid = await answer(id, "maya@linear.app");
  const claim = async () => (await one<{ r: string[] }>("select form_notify_claim($1, '{results}') r", [sid])).r;
  assert.deepEqual(await claim(), ["results"]);
  assert.deepEqual(await claim(), []);
});
