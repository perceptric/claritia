// Workflow fixes on a real database (supabase/migrations/262_workflow_fixes.sql): conditions in workflow emails read
// each person's fields and tags; a person enters once however many events arrive together; a database that doesn't
// answer delays a run and never drops a step; Try again starts a run that stopped between steps and takes the way it
// took; one worker moves a run; and an older editor never removes a teammate's email.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, test } from "node:test";
import pg from "pg";
import { readEmailDoc } from "../../src/lib/design/email/doc.ts";
import type { Job, Rpc } from "../../src/lib/jobs.ts";
import { renderMessage } from "../../src/lib/email/render.ts";
import { SendError } from "../../src/lib/email/provider.ts";
import { ensurePayload } from "../../src/lib/workflows/stepEmails.ts";
import { emptyBody, type Body, type Step } from "../../src/lib/workflows/types.ts";
import { workflowNow, workflowRun, type WorkflowDeps } from "../../worker-intel/jobs/workflows.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";

// Publishing runs on the server only; here that check has nothing to stop.
registerHooks({ resolve: (name, context, next) => (name === "server-only" ? { url: "data:text/javascript,", shortCircuit: true } : next(name, context)) });
const { publishWorkflow } = await import("../../src/lib/workflows/publish.ts");

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 8 });
const rpc = pgRpc(pool);
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());

async function person(ws: string, role = "member") {
  const user = randomUUID();
  await q(`insert into auth.users (id, email) values ($1, $2)`, [user, `${user}@acme.com`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, $3)`, [ws, user, role]);
  return user;
}
async function workspace() {
  const ws = randomUUID();
  await q(`insert into workspaces (id, name) values ($1, 'Acme')`, [ws]);
  return { ws, user: await person(ws, "owner") };
}
async function contact(ws: string, fields: object = {}) {
  const email = `p${randomUUID().slice(0, 8)}@acme.com`;
  const id = (await q(`select contacts_upsert($1, 'csv', $2) r`, [ws, JSON.stringify([{ email, email_clean: email, email_class: "work", first_name: "Dana" }])]))[0].r.ids[0] as string;
  await q(`update contacts set fields = $2 where id = $1`, [id, fields]);
  return { id, email };
}
/** Run SQL as a signed-in person. */
async function as(user: string, sql: string, p: unknown[] = []) {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)", [user, JSON.stringify({ sub: user })]);
    const r = await c.query(sql, p);
    await c.query("commit");
    return r.rows;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}

/** As much of Supabase's client as publishWorkflow uses. */
const db = {
  rpc: (fn: string, a: Record<string, unknown>) => rpc(fn, { ...a, p_emails: JSON.stringify(a.p_emails) }),
  from: (table: string) => {
    const where: string[] = [];
    const p: unknown[] = [];
    let cols = "*";
    let one = false;
    const b: Record<string, unknown> = {
      select: (c: string) => ((cols = c.replace(/(\w+):(\w+)->>(\w+)/g, "$2->>'$3' as $1")), b),
      eq: (c: string, v: unknown) => (p.push(v), where.push(`${c} = $${p.length}`), b),
      order: () => b,
      maybeSingle: () => ((one = true), b),
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => q(`select ${cols} from ${table} where ${where.join(" and ")}`, p).then((r) => ({ data: one ? (r[0] ?? null) : r, error: null })).then(ok, no),
    };
    return b;
  },
} as never;

const words = (id: string, html: string) => ({ id, type: "text", html: `<p>${html}</p>` });
const docOf = (...blocks: object[]) => readEmailDoc({ version: 1, settings: { preheader: "" }, sections: [{ id: "sec1", stackOnPhone: true, columns: [{ id: "col1", width: 100, blocks }] }] }, { allowHtml: true });
const email = (id: string, subject = `Subject ${id}`, doc = docOf(words(`t${id}`, `Words of ${id}`))): Step => ({ id, kind: "email", from: "team", approved: true, email: { subject, preheader: "", paragraphs: [], cta_label: "", cta_url: "", doc } });
const task = (id: string): Step => ({ id, kind: "route" });
const hook = (id: string): Step => ({ id, kind: "webhook", url: "https://hooks.example.com/x" });
const wait = (id: string, days = 1): Step => ({ id, kind: "wait", days, hours: 0 }) as Step;
const flow = (steps: Step[], o: Partial<Body> = {}): Body => ({ ...emptyBody(), trigger: { kind: "clicked", emails: [] }, steps, ...o });

async function live(ws: string, user: string, body: Body): Promise<string> {
  const id = (await q(`insert into workflows (workspace_id, name, draft) values ($1, 'Test', $2) returning id`, [ws, body]))[0].id as string;
  assert.deepEqual(await publishWorkflow(db, { id, workspace_id: ws, draft: body }, { user, owner: async () => true }), { version: 1 });
  return id;
}
const start = async (ws: string, wf: string, c: string) => (await q(`insert into workflow_runs (workspace_id, workflow_id, version, contact_id, key) values ($1, $2, 1, $3, $4) returning id`, [ws, wf, c, `t:${c}`]))[0].id as string;
const job = (ws: string, key = ws): Job => ({ id: randomUUID(), workspace_id: ws, kind: "workflow_run", key, payload: {}, attempts: 1, max_attempts: 3 });
const opts: WorkflowDeps = { roundMs: 5_000, secret: "s".repeat(40), resolve: (async () => [{ address: "93.184.216.34", family: 4 }]) as never };
const move = (ws: string, d: WorkflowDeps = {}, r: Rpc = rpc) => workflowRun(r, { ...opts, ...d })(job(ws), new AbortController().signal);
const run = async (id: string) => (await q(`select * from workflow_runs where id = $1`, [id]))[0];
const ledger = async (id: string) => Object.fromEntries((await q(`select step_id, status from workflow_steps_done where run_id = $1`, [id])).map((r) => [r.step_id, r.status]));
const due = (id: string) => q(`update workflow_runs set next_at = now() - interval '1 second' where id = $1`, [id]);
const emailsOf = async (run: string) => (await q(`select dedupe from email_messages where dedupe like $1 order by created_at`, [`wf:${run}:%`])).map((m) => m.dedupe.split(":")[2]);
/** The database that times out the first `n` calls of one function. */
const flaky = (fn: string, n = 1): Rpc => async (f, a) => (f === fn && n-- > 0 ? { data: null, error: { message: "canceling statement due to statement timeout", code: "57014" } } : rpc(f, a));
const status = (code: number) => (async () => new Response("", { status: code })) as unknown as typeof fetch;

const showTo = (id: string, field: string, op: string, value: string, says: string) => ({ id, type: "widget", kind: "showto", props: { cond: { field, op, value }, html: `<p>${says}</p>` } });
const shown = async (run: string) => {
  const m = (await q(`select m.vars, e.html from email_messages m join emails e on e.id = m.email_id where m.dedupe like $1`, [`wf:${run}:%`]))[0];
  const { html } = renderMessage({ id: randomUUID(), to: "a@b.co", contact_id: null, email_id: "e", kind: "journey", marketing: true, subject: "S", preheader: null, html: m.html, text: "", links: [], from_name: null, from_email: "a@b.co", reply_to: null, address: null, topic: null, mail_from: null, per_second: 1, vars: m.vars }, { base: "https://x.y", secret: "s".repeat(40) });
  return ["FOR-VIPS", "FOR-THE-REST", "TAGGED", "UNTAGGED"].filter((w) => html.includes(`>${w}<`));
};
const conditional = () => docOf(words("t1", "Hello"), showTo("w1", "field.tier", "is", "vip", "FOR-VIPS"), showTo("w2", "field.tier", "is_not", "vip", "FOR-THE-REST"), showTo("w3", "tags", "contains", "Beta", "TAGGED"), showTo("w4", "tags", "not_contains", "Beta", "UNTAGGED"));

test("Show to in a workflow email reads each person's fields and the tags they have in Audiences", async () => {
  const { ws, user } = await workspace();
  const wf = await live(ws, user, flow([email("e1", "S", conditional())]));
  const vip = await contact(ws, { tier: "vip" });
  // A tag taken off in Audiences still sits in the old field: it doesn't count.
  const other = await contact(ws, { tags: ["beta"] });
  await q(`delete from contact_tags where contact_id = $1`, [other.id]);
  await q(`select contacts_tag_names($1, $2, '{Beta}', 'manual')`, [ws, [vip.id]]);
  const [a, b] = [await start(ws, wf, vip.id), await start(ws, wf, other.id)];
  await move(ws);
  assert.deepEqual(await shown(a), ["FOR-VIPS", "TAGGED"]);
  assert.deepEqual(await shown(b), ["FOR-THE-REST", "UNTAGGED"]);
});

test("a workflow email built before the fix, with no mark in its HTML, gets each person's values too", async () => {
  const { ws, user } = await workspace();
  const wf = await live(ws, user, flow([email("e1", "S", conditional())]));
  await q(`update emails set html = replace(html, '<!--clr-vars-->', '') where id in (select email_id from workflow_emails where workflow_id = $1)`, [wf]);
  assert.equal((await q(`select html like '%clr-vars%' marked, vars_needed from emails where id in (select email_id from workflow_emails where workflow_id = $1)`, [wf]))[0].vars_needed, true);
  const r = await start(ws, wf, (await contact(ws, { tier: "vip" })).id);
  await move(ws);
  assert.deepEqual(await shown(r), ["FOR-VIPS", "UNTAGGED"]);
  // An email that tests only what every send has asks for nothing more.
  const plain = await live(ws, user, flow([email("e1", "S", docOf(words("t1", "Hi"), showTo("w1", "first_name", "is", "Dana", "x")))]));
  assert.equal((await q(`select vars_needed from emails where id in (select email_id from workflow_emails where workflow_id = $1)`, [plain]))[0].vars_needed, false);
});

test("two events at once enter a person once", async () => {
  const { ws, user } = await workspace();
  const wf = await live(ws, user, flow([task("t")], { trigger: { kind: "event", name: "signup" }, entry: { mode: "once", gapDays: 30 } } as Partial<Body>));
  const c = await contact(ws);
  const send = `select api_event_send($1, 'signup', $2, '{}', '{}', false, null, '{}', null) r`;
  const [a, b] = [await pool.connect(), await pool.connect()];
  try {
    await a.query("begin");
    await a.query(send, [ws, c.email]);
    const second = b.query(send, [ws, c.email]);
    await new Promise((ok) => setTimeout(ok, 200));
    await a.query("commit");
    assert.equal((await second).rows[0].r.workflows, 0);
  } finally {
    a.release();
    b.release();
  }
  // By hand and from the API at once, too.
  await Promise.all([q(`select api_workflow_enter($1, $2, $3)`, [ws, wf, (await contact(ws)).id]), as(user, `select workflow_enter($1, $2)`, [wf, [c.id]])]);
  assert.equal((await q(`select count(*)::int n from workflow_runs where workflow_id = $1 and contact_id = $2`, [wf, c.id]))[0].n, 1);
  const people = await Promise.all(Array.from({ length: 10 }, () => contact(ws)));
  await Promise.all(people.flatMap((p) => [1, 2, 3].map(() => q(`select api_workflow_enter($1, $2, $3)`, [ws, wf, p.id])).concat([1, 2].map(() => q(send, [ws, p.email])))));
  assert.equal((await q(`select count(*)::int n from workflow_runs where workflow_id = $1 and contact_id = any($2)`, [wf, people.map((p) => p.id)]))[0].n, 10);
});

test("a database that doesn't answer during a step delays it, and it goes later", async () => {
  const { ws, user } = await workspace();
  const wf = await live(ws, user, flow([email("e1"), task("t")]));
  const r = await start(ws, wf, (await contact(ws)).id);
  await move(ws, {}, flaky("workflow_email"));
  assert.deepEqual([(await run(r)).status, (await run(r)).at_step, await ledger(r)], ["active", "e1", {}]);
  await due(r);
  await move(ws);
  assert.deepEqual([(await run(r)).status, await ledger(r), await emailsOf(r)], ["done", { e1: "done", t: "done" }, ["e1"]]);
});

test("a refusal still fails the step at once, and a day of no answer does too", async () => {
  const { ws, user } = await workspace();
  const wf = await live(ws, user, flow([email("e1"), task("t")]));
  const no: Rpc = async (f, a) => (f === "workflow_email" ? { data: null, error: { message: "This email was never made live", code: "P0001" } } : rpc(f, a));
  const r1 = await start(ws, wf, (await contact(ws)).id);
  await move(ws, {}, no);
  assert.deepEqual([(await run(r1)).status, await ledger(r1)], ["done", { e1: "failed", t: "done" }]);
  const r2 = await start(ws, wf, (await contact(ws)).id);
  const down = flaky("workflow_email", 9);
  await move(ws, {}, down);
  await q(`update workflow_runs set next_at = now(), wait = jsonb_set(wait, '{since}', to_jsonb(now() - interval '25 hours')) where id = $1`, [r2]);
  await move(ws, {}, down);
  assert.deepEqual([(await run(r2)).status, await ledger(r2)], ["done", { e1: "failed", t: "done" }]);
});

for (const fn of ["workflow_facts", "workflow_stopped", "workflow_step_begin", "workflow_step_done"])
  test(`a database that doesn't answer between steps (${fn}) delays the run, and each email goes once`, async () => {
    const { ws, user } = await workspace();
    const wf = await live(ws, user, flow([email("e1"), email("e2")]));
    const r = await start(ws, wf, (await contact(ws)).id);
    await move(ws, {}, flaky(fn));
    const x = await run(r);
    assert.deepEqual([x.status, x.claimed_at, x.tries, x.exit_reason], ["active", null, 1, null]);
    await due(r);
    await move(ws);
    assert.deepEqual([(await run(r)).status, (await run(r)).tries, await ledger(r), await emailsOf(r)], ["done", 0, { e1: "done", e2: "done" }, ["e1", "e2"]]);
  });

test("a run that gave up between steps starts again from Try again, where it stopped", async () => {
  const { ws, user } = await workspace();
  const wf = await live(ws, user, flow([hook("h"), email("e1"), wait("w"), email("e2")]));
  const r = await start(ws, wf, (await contact(ws)).id);
  await move(ws, { fetcher: status(500) });
  await q(`update workflow_runs set next_at = now(), tries = 288 where id = $1`, [r]);
  await move(ws, {}, flaky("workflow_facts"));
  const x = await run(r);
  assert.deepEqual([x.status, x.at_step, x.exit_reason, /timeout/.test(x.error)], ["failed", "w", "stopped on an error", true]);
  await as(user, `select workflow_retry($1)`, [r]);
  await move(ws);
  assert.deepEqual([(await run(r)).status, (await run(r)).error, await ledger(r), await emailsOf(r)], ["done", null, { h: "failed", e1: "done", w: "done", e2: "done" }, ["e1", "e2"]]);
  await assert.rejects(as(await person((await workspace()).ws), `select workflow_retry($1)`, [r]), /Run not found/);
});

test("Try again on an earlier step takes the way the run took, and waits for nothing twice", async () => {
  const { ws, user } = await workspace();
  const wf = await live(
    ws,
    user,
    flow([
      hook("h"),
      { id: "wu", kind: "wait_until", event: "meeting.booked", days: 3, yes: [email("booked")], no: [email("not")] },
      { id: "br", kind: "branch", match: "all", conds: [{ field: "contact.seniority", op: "one_of", value: ["VP"] }], yes: [email("ceo"), { id: "x", kind: "exit" }], no: [email("rest")] } as Step,
      email("last"),
    ]),
  );
  const c = await contact(ws);
  await q(`update contacts set seniority = 'VP' where id = $1`, [c.id]);
  const r = await start(ws, wf, c.id);
  await move(ws, { fetcher: status(500) });
  await q(`insert into contact_events (workspace_id, contact_id, kind, data, source) values ($1, $2, 'meeting.booked', '{}', 'meetings')`, [ws, c.id]);
  await due(r);
  await move(ws);
  assert.deepEqual(await emailsOf(r), ["booked", "ceo"]);
  assert.equal((await run(r)).status, "exited");
  // Since then they changed jobs. Try again on the webhook sends only the webhook.
  await q(`update contacts set seniority = 'Manager' where id = $1`, [c.id]);
  await as(user, `select workflow_retry($1)`, [r]);
  await move(ws, { fetcher: status(200) });
  assert.deepEqual([(await run(r)).status, (await run(r)).exit_reason, await emailsOf(r)], ["exited", "exit step", ["booked", "ceo"]]);
  assert.equal((await ledger(r)).h, "done");
});

test("the provider saying not now is counted from the step, not from the start of the run", async () => {
  const { ws, user } = await workspace();
  const wf = await live(ws, user, flow([wait("w", 2), { id: "s", kind: "slack", to: user, text: "Hot lead" }], { stopOn: ["booked"] }));
  const r = await start(ws, wf, (await contact(ws)).id);
  await move(ws);
  await q(`update workflow_runs set started_at = now() - interval '2 days', next_at = now() - interval '1 second' where id = $1`, [r]);
  let n = 0;
  const mail = { base: "https://a.b", from: "x@y.com", mailer: { send: async () => { if (++n === 1) throw new SendError("rate", { later: true }); return { id: "1" }; } } } as never;
  await move(ws, { mail });
  assert.equal((await run(r)).status, "active");
  await due(r);
  await move(ws, { mail });
  assert.deepEqual([n, (await run(r)).status, await ledger(r)], [2, "done", { w: "done", s: "done" }]);
});

test("a run one worker is moving isn't taken by another, and is free once it waits or its workflow pauses", async () => {
  const { ws, user } = await workspace();
  const wf = await live(ws, user, flow([task("t"), hook("h"), wait("w"), email("e1")]));
  const r = await start(ws, wf, (await contact(ws)).id);
  let inside = () => {};
  let go = () => {};
  const entered = new Promise<void>((ok) => (inside = ok));
  const gate = new Promise<void>((ok) => (go = ok));
  const fetcher = (async () => (inside(), await gate, new Response("ok"))) as unknown as typeof fetch;
  const first = workflowNow(rpc, { ...opts, fetcher })(job(ws, r), new AbortController().signal);
  await entered;
  await move(ws, { fetcher });
  assert.deepEqual(await ledger(r), { t: "done", h: "running" });
  go();
  await first;
  assert.deepEqual([(await run(r)).status, (await run(r)).claimed_at], ["waiting", null]);
  // Paused while a step runs: nothing holds the run when the workflow is back on.
  const r2 = await start(ws, wf, (await contact(ws)).id);
  await move(ws, { fetcher: (async () => (await q(`update workflows set status = 'paused' where id = $1`, [wf]), new Response("ok"))) as unknown as typeof fetch });
  assert.deepEqual([(await run(r2)).at_step, (await run(r2)).claimed_at], ["w", null]);
});

test("an editor on an older draft never removes a teammate's email; the newest one does", async () => {
  const { ws, user: ann } = await workspace();
  const bo = await person(ws);
  const [one, two] = [flow([email("e1")]), flow([email("e1"), email("e2")])];
  const id = (await q(`insert into workflows (workspace_id, name, draft) values ($1, 'W', $2) returning id`, [ws, one]))[0].id;
  const ensure = async (u: string, b: Body, rev: number | null) => (await as(u, `select workflow_email_ensure($1, $2, $3, $4) r`, [ws, id, JSON.stringify(ensurePayload(b)), rev]))[0].r as { step: string; rev: number }[];
  const copies = async () => (await q(`select step_id from emails where workflow_id = $1 order by step_id`, [id])).map((r) => r.step_id);
  assert.equal((await ensure(ann, one, 0))[0]!.rev, 0);
  await ensure(bo, two, 0);
  // Bo's step isn't saved yet, and Ann's draft is still the newest one saved.
  await ensure(ann, one, 0);
  assert.deepEqual(await copies(), ["e1", "e2"]);
  await as(bo, `select workflow_save($1, $2, 'W', $3, 0)`, [ws, id, two]);
  await ensure(ann, one, 0);
  // A tab from before the fix says nothing about its draft.
  await as(ann, `select workflow_email_ensure(p_ws => $1, p_wf => $2, p_steps => $3)`, [ws, id, JSON.stringify(ensurePayload(one))]);
  assert.deepEqual(await copies(), ["e1", "e2"]);
  await ensure(ann, one, 1);
  assert.deepEqual(await copies(), ["e1"]);
});
