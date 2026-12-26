// Transactional workflows against a real database (233, docs/transactional-workflows.md): an event sends its email in
// the same call, to anyone, every time; a call that can't send is refused and leaves nothing behind; what the app sent
// is gone once the run ends; and the steps after the emails run on their own job. Needs PG_URL with every migration.

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";
import type { Job } from "../../src/lib/jobs.ts";
import { neededData } from "../../src/lib/workflows/merge.ts";
import { txEmails } from "../../src/lib/workflows/tx.ts";
import type { Body, Step } from "../../src/lib/workflows/types.ts";
import { walk } from "../../src/lib/workflows/tree.ts";
import { send } from "../../worker-intel/jobs/email.ts";
import { workflowNow, workflowRun } from "../../worker-intel/jobs/workflows.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";

const url = process.env.PG_URL;
const SECRET = "s".repeat(40);
process.env.SECRETS_KEY ??= SECRET;
const pool = url ? new pg.Pool({ connectionString: url, max: 8 }) : null;
const rpc = pool ? pgRpc(pool) : (null as never);
after(() => pool?.end());
const q = async <T = Record<string, unknown>>(text: string, params: unknown[] = []) => (await pool!.query(text, params)).rows as T[];
const one = async <T = Record<string, unknown>>(text: string, params: unknown[] = []) => (await q<T>(text, params))[0]!;
const signal = () => new AbortController().signal;
const job = (ws: string, kind: string, key: string): Job => ({ id: randomUUID(), workspace_id: ws, kind, key, payload: {}, attempts: 1, max_attempts: 3 });

const email = (id: string, words = "Your code is {{event.code}}", more: Partial<Extract<Step, { kind: "email" }>> = {}): Step => ({ id, kind: "email", from: "team", approved: true, email: { subject: words, preheader: "", paragraphs: [words], cta_label: "", cta_url: "" }, ...more });
const wait: Step = { id: "w1", kind: "wait", days: 1, hours: 0 };
type Setup = { steps?: Step[]; hide?: boolean; tx?: boolean; name?: string; plan?: string };

async function publish(ws: string, u: string, o: Setup = {}) {
  const name = o.name ?? "login.code";
  const body: Body = { trigger: { kind: "event", name }, goals: [], entry: { mode: "once", gapDays: 30 }, steps: o.steps ?? [email("e1")], ...(o.tx === false ? {} : { tx: { hide: o.hide ?? true } }) };
  const tx = txEmails(body);
  const emails: object[] = [];
  walk(body.steps, (s) => {
    if (s.kind !== "email") return;
    const html = `<html><body><p>${s.email.paragraphs[0]}</p></body></html>`;
    const e = { step: s.id, subject: s.email.subject, preheader: "", html, text: s.email.paragraphs[0], links: [] };
    emails.push(tx.has(s.id) ? { ...e, tx: true, hide: body.tx!.hide, needs: neededData(s.email.subject, html) } : e);
  });
  const wf = (await one<{ id: string }>("insert into workflows (workspace_id, name, draft) values ($1, 'Codes', $2) returning id", [ws, body])).id;
  await q("select workflow_publish($1, $2, $3, $4)", [wf, u, JSON.stringify(body), JSON.stringify(emails)]);
  return wf;
}

async function setup(o: Setup = {}) {
  const ws = randomUUID();
  const u = randomUUID();
  const dom = `t${ws.slice(0, 8)}.acme.com`;
  await q("insert into workspaces (id, name) values ($1, 'A')", [ws]);
  await q("insert into workspace_billing (workspace_id, plan) values ($1, $2)", [ws, o.plan ?? "pro"]);
  await q("insert into auth.users (id, email) values ($1, $2)", [u, `o-${ws.slice(0, 8)}@team.io`]);
  await q("insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')", [ws, u]);
  await q("insert into sending_domains (workspace_id, domain, mail_from, tracking_host, status) values ($1, $2, $3, $4, 'verified')", [ws, dom, `b.${dom}`, `t.${dom}`]);
  // Quiet all day: a transactional email goes anyway.
  await q("insert into send_settings (workspace_id, from_name, from_email, address, quiet_start, quiet_end) values ($1, 'A', $2, '14 Elm St', 0, 23)", [ws, `hi@${dom}`]);
  return { ws, u, wf: await publish(ws, u, o) };
}
type S = Awaited<ReturnType<typeof setup>>;
type Answer = { id: string; contact_id: string | null; workflows: number; repeat: boolean; emails: { id: string; status: string; workflow: string }[] };
const call = async (s: S, to: string, props: object = { code: "482913" }, o: { add?: boolean; key?: string; opts?: object; files?: object[]; fields?: object; name?: string } = {}) =>
  (await one<{ r: Answer }>("select api_event_send($1, $2, $3, $4, $5, $6, $7, $8, $9) r", [s.ws, o.name ?? "login.code", to, props, o.fields ?? {}, o.add ?? false, o.key ?? null, o.opts ?? {}, o.files ? JSON.stringify(o.files) : null])).r;
const refused = async (p: Promise<unknown>) => p.then(() => "", (e: Error) => e.message);
type Mail = { to: string; subject: string; html: string; headers: { name: string }[]; attachments?: unknown[]; cc?: string[] };
async function deliver(ws: string): Promise<Mail[]> {
  const sent: Mail[] = [];
  const sender = { send: async (m: Mail) => (sent.push(m), `p-${randomUUID()}`) };
  await send(rpc, { sender, base: "https://app.test", secret: SECRET, roundMs: 2000, sleep: async () => undefined } as never)(job(ws, "send", ws), signal());
  return sent;
}
const count = async (ws: string, table: string) => Number((await one<{ n: string }>(`select count(*) n from ${table} where workspace_id = $1`, [ws])).n);
const runs = (ws: string) => q<{ id: string; status: string; at_step: string | null; contact_id: string | null }>("select id, status, at_step, contact_id from workflow_runs where workspace_id = $1 order by started_at", [ws]);

test("the email is queued inside the call, for someone not in Audiences, and goes in quiet hours", { skip: !url }, async () => {
  const s = await setup();
  const r = await call(s, "new@x.com");
  assert.equal(r.workflows, 1);
  assert.equal(r.emails.length, 1);
  assert.equal(r.emails[0]!.status, "queued");
  assert.equal(r.contact_id, null, "nobody was added to Audiences");
  assert.equal(await count(s.ws, "contacts"), 0);
  assert.ok(await one("select 1 from jobs where workspace_id = $1 and kind = 'send'", [s.ws]), "sending starts now");
  const [m, ...rest] = await deliver(s.ws);
  assert.equal(rest.length, 0);
  assert.equal(m!.subject, "Your code is 482913");
  assert.match(m!.html, /482913/);
  assert.doesNotMatch(m!.html, /nsubscribe/);
  assert.deepEqual(m!.headers.filter((h) => /unsubscribe/i.test(h.name)), []);
});

test("every call sends: twice in a row, after unsubscribing, and with 20 workflows waiting", { skip: !url }, async () => {
  const s = await setup();
  const c = (await one<{ id: string }>("insert into contacts (workspace_id, email, email_clean, source) values ($1, 'a@x.com', 'a@x.com', 'api') returning id", [s.ws])).id;
  await q("insert into suppressions (workspace_id, email_clean, reason, source) values ($1, 'a@x.com', 'unsubscribed', 'api')", [s.ws]);
  const other = await publish(s.ws, s.u, { name: "other", tx: false });
  await q("insert into workflow_runs (workspace_id, workflow_id, version, contact_id, key, status, next_at) select $1, $2, 1, $3, 'k' || i, 'waiting', now() + interval '3 days' from generate_series(1, 20) i", [s.ws, other, c]);
  await call(s, "a@x.com", { code: "111" });
  await call(s, "a@x.com", { code: "222" });
  assert.deepEqual((await deliver(s.ws)).map((m) => m.subject).sort(), ["Your code is 111", "Your code is 222"]);
});

test("a bounced address is answered as suppressed and nothing goes", { skip: !url }, async () => {
  const s = await setup();
  await q("insert into suppressions (workspace_id, email_clean, reason, source) values ($1, 'b@x.com', 'bounced', 'api')", [s.ws]);
  const r = await call(s, "b@x.com");
  assert.equal(r.emails[0]!.status, "skipped");
  assert.equal((await deliver(s.ws)).length, 0);
});

test("a missing detail refuses the call by name and leaves nothing behind", { skip: !url }, async () => {
  const s = await setup({ steps: [email("e1", "Hi {{first_name}}, order {{order_id}} is {{state|ready}}")] });
  assert.match(await refused(call(s, "a@x.com", {}, { add: true })), /missing_data:first_name,order_id/);
  assert.match(await refused(call(s, "a@x.com", { first_name: "Ana", order_id: { n: 1 } })), /missing_data:order_id/);
  for (const t of ["contacts", "workflow_runs", "email_messages", "contact_events", "workflow_run_data"]) assert.equal(await count(s.ws, t), 0, t);
  // A field, or the person's own name in Audiences, fills it too.
  await call(s, "a@x.com", { order_id: 7 }, { fields: { first_name: "Ana" } });
  await q("insert into contacts (workspace_id, email, email_clean, first_name, source) values ($1, 'b@x.com', 'b@x.com', 'Bo', 'api')", [s.ws]);
  await call(s, "b@x.com", { order_id: 8 });
  assert.deepEqual((await deliver(s.ws)).map((m) => m.subject).sort(), ["Hi Ana, order 7 is ready", "Hi Bo, order 8 is ready"]);
});

test("a call that can't send is refused: domain not ready, workflow paused, too many calls", { skip: !url }, async () => {
  const s = await setup();
  await q("update sending_domains set status = 'failed' where workspace_id = $1", [s.ws]);
  assert.match(await refused(call(s, "a@x.com")), /domain_not_verified/);
  assert.equal(await count(s.ws, "workflow_runs"), 0);
  await q("update sending_domains set status = 'verified' where workspace_id = $1", [s.ws]);
  await q("update workflows set status = 'paused' where id = $1", [s.wf]);
  assert.match(await refused(call(s, "a@x.com")), /workflow_paused/);
  await q("update workflows set status = 'live' where id = $1", [s.wf]);
  await call(s, "a@x.com", undefined, { opts: { rate: true } });
  await q("update api_rate set tokens = 0, at = clock_timestamp() where k = $1", [`ws:${s.ws}`]);
  assert.match(await refused(call(s, "a@x.com", undefined, { opts: { rate: true } })), /rate_limited:\d+/);
});

test("the same key answers the first call again and sends once", { skip: !url }, async () => {
  const s = await setup();
  const [a, b] = await Promise.all([call(s, "a@x.com", undefined, { key: "k1" }), call(s, "a@x.com", undefined, { key: "k1" })]);
  assert.equal(a.emails[0]!.id, b.emails[0]!.id);
  assert.deepEqual([a.repeat, b.repeat].sort(), [false, true]);
  assert.equal((await deliver(s.ws)).length, 1);
});

test("codes aren't kept: masked on the activity, gone from the run, hidden on the send", { skip: !url }, async () => {
  const s = await setup();
  await call(s, "a@x.com", { code: "482913" }, { add: true });
  const kept = async (table: string) => JSON.stringify(await q(`select * from ${table} where workspace_id = $1`, [s.ws]));
  assert.doesNotMatch(await kept("contact_events"), /482913/);
  assert.match(await kept("contact_events"), /"code"/, "the name stays, for the editor");
  assert.equal(await count(s.ws, "workflow_run_data"), 0);
  assert.equal((await runs(s.ws))[0]!.status, "done");
  await deliver(s.ws);
  assert.doesNotMatch(await kept("email_messages"), /482913/);
  // Off: the send keeps its details for the log; the activity still doesn't.
  const open = await setup({ hide: false });
  await call(open, "a@x.com", { code: "482913" }, { add: true });
  await deliver(open.ws);
  assert.match(JSON.stringify(await q("select vars from email_messages where workspace_id = $1", [open.ws])), /482913/);
  assert.doesNotMatch(JSON.stringify(await q("select data from contact_events where workspace_id = $1", [open.ws])), /482913/);
});

test("the steps after the emails run on their own job; a follow-up after a wait is marketing", { skip: !url }, async () => {
  const s = await setup({ steps: [email("e1"), wait, email("e2", "How is it going {{event.code|now}}"), email("e3", "Receipt {{code}}", { tx: true })] });
  await call(s, "a@x.com", { code: "777" });
  const [r] = await runs(s.ws);
  assert.equal(r!.at_step, "w1");
  assert.ok(await one("select 1 from jobs where kind = 'workflow_now' and key = $1 and priority = 0", [r!.id]));
  await workflowNow(rpc)(job(s.ws, "workflow_now", r!.id), signal());
  assert.equal((await runs(s.ws))[0]!.status, "waiting");
  assert.equal(await count(s.ws, "workflow_run_data"), 1, "kept while the run needs it");
  await q("update workflow_runs set next_at = now() - interval '1 minute' where id = $1", [r!.id]);
  await workflowRun(rpc, { roundMs: 3000 })(job(s.ws, "workflow_run", s.ws), signal());
  assert.equal((await runs(s.ws))[0]!.status, "done");
  const steps = await q<{ step_id: string; status: string }>("select step_id, status from workflow_steps_done where run_id = $1 order by at", [r!.id]);
  assert.deepEqual(Object.fromEntries(steps.map((x) => [x.step_id, x.status])), { e1: "done", w1: "done", e2: "skipped", e3: "done" }, "marketing needs the person in Audiences");
  assert.deepEqual((await deliver(s.ws)).map((m) => m.subject).sort(), ["Receipt 777", "Your code is 777"]);
  assert.equal(await count(s.ws, "workflow_run_data"), 0);
});

test("a later email that can't go fails the run, and Try again sends it", { skip: !url }, async () => {
  const s = await setup({ steps: [email("e1"), wait, email("e2", "Later {{code}}", { tx: true })] });
  await call(s, "a@x.com");
  await workflowNow(rpc)(job(s.ws, "workflow_now", (await runs(s.ws))[0]!.id), signal());
  await q("update workflow_runs set next_at = now() where workspace_id = $1", [s.ws]);
  await q("update sending_domains set status = 'failed' where workspace_id = $1", [s.ws]);
  await workflowRun(rpc, { roundMs: 2000 })(job(s.ws, "workflow_run", s.ws), signal());
  const [r] = await runs(s.ws);
  assert.equal(r!.status, "failed");
  await q("update sending_domains set status = 'verified' where workspace_id = $1", [s.ws]);
  const c = await pool!.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)", [s.u, JSON.stringify({ sub: s.u })]);
    await c.query("select workflow_retry($1)", [r!.id]);
    await c.query("commit");
  } finally {
    c.release();
  }
  await workflowRun(rpc, { roundMs: 2000 })(job(s.ws, "workflow_run", s.ws), signal());
  assert.equal((await runs(s.ws))[0]!.status, "done");
  assert.equal((await deliver(s.ws)).length, 2);
});

test("files, copies and a set time go with the first email; other workflows refuse them", { skip: !url }, async () => {
  const s = await setup();
  const files = [{ filename: "a.txt", type: "text/plain", content: "aGk=" }];
  await call(s, "a@x.com", undefined, { files, opts: { cc: ["c@x.com"], attachments_meta: [{ filename: "a.txt", size: 2, type: "text/plain" }] } });
  const [m] = await deliver(s.ws);
  assert.equal(m!.attachments?.length, 1);
  assert.deepEqual(m!.cc, ["c@x.com"]);
  const at = new Date(Date.now() + 3_600_000).toISOString();
  await call(s, "a@x.com", undefined, { opts: { send_at: at } });
  assert.equal((await deliver(s.ws)).length, 0, "it waits for its time");
  await publish(s.ws, s.u, { name: "plain", tx: false });
  assert.match(await refused(call(s, "a@x.com", {}, { name: "plain", add: true, opts: { cc: ["c@x.com"] } })), /transactional_only/);
});

test("a test key sends nothing real and doesn't add the person", { skip: !url }, async () => {
  const s = await setup({ steps: [email("e1"), wait, email("e2", "Later {{code}}", { tx: true })] });
  await call(s, "a@x.com", undefined, { add: true, opts: { test_key: true } });
  assert.equal((await deliver(s.ws)).length, 0);
  assert.equal(await count(s.ws, "contacts"), 0);
  assert.equal((await runs(s.ws))[0]!.status, "done");
});

test("an ordinary event workflow keeps its rules and starts at once", { skip: !url }, async () => {
  const s = await setup({ tx: false });
  assert.match(await refused(call(s, "a@x.com")), /person_not_found/);
  const r = await call(s, "a@x.com", { code: "1" }, { add: true });
  assert.deepEqual([r.workflows, r.emails.length], [1, 0]);
  assert.ok(await one("select 1 from jobs where kind = 'workflow_run' and workspace_id = $1", [s.ws]), "no wait for the minute timer");
  assert.equal((await call(s, "a@x.com")).workflows, 0, "once per person");
});

test("a workflow's emails stay out of the lists of emails sent by ID", { skip: !url }, async () => {
  const s = await setup();
  const c = await pool!.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)", [s.u, JSON.stringify({ sub: s.u })]);
    assert.deepEqual((await c.query("select transactional_overview($1) r", [s.ws])).rows[0].r, []);
    assert.match(await refused(c.query("select workflow_enter($1, $2)", [s.wf, [randomUUID()]])), /starts from your app/);
  } finally {
    await c.query("rollback");
    c.release();
  }
});

test("only the server can call the new functions or read what was sent", { skip: !url }, async () => {
  for (const role of ["anon", "authenticated"]) {
    const r = await one<{ a: boolean; b: boolean; c: boolean }>(
      "select has_function_privilege($1, 'api_event_send(uuid,text,text,jsonb,jsonb,boolean,text,jsonb,jsonb)', 'execute') a, has_function_privilege($1, 'workflow_email_tx(uuid,text,jsonb,jsonb)', 'execute') b, has_table_privilege($1, 'workflow_run_data', 'select') c", [role]);
    assert.deepEqual(r, { a: false, b: false, c: false });
  }
});

test("a test of the email being written: sent for real, marked, hidden after, counted nowhere", { skip: !url }, async () => {
  const s = await setup();
  const values = { name: "Codes", subject: "Your code is {{event.code}}", preheader: "", html: "<html><body><p>Hi</p></body></html>", text: "Hi", links: [], hide: true };
  const test_ = (u: string, to: string[]) => one<{ r: { to: string; id: string; status: string }[] }>("select workflow_email_test($1, $2, $3, $4, $5) r", [s.ws, u, JSON.stringify(values), to, JSON.stringify({ code: "482913" })]);
  const { r } = await test_(s.u, ["Ana@x.com", "leo@x.com"]);
  assert.deepEqual(r.map((x) => [x.to, x.status]), [["ana@x.com", "queued"], ["leo@x.com", "queued"]]);
  const sent = await deliver(s.ws);
  assert.equal(sent.length, 2);
  const m = await one<{ test: boolean; tx: boolean; vars: Record<string, string>; name: string }>("select m.test, m.tx, m.vars, e.name from email_messages m join emails e on e.id = m.email_id where m.id = $1", [r[0]!.id]);
  assert.deepEqual([m.test, m.tx, m.name], [true, true, "Codes"]);
  assert.ok(!JSON.stringify(m.vars).includes("482913"), "hidden once it went");
  assert.equal((await q("select 1 from tx_month where workspace_id = $1", [s.ws])).length, 0);
  assert.equal((await runs(s.ws)).length, 0, "no workflow started");
  assert.match(await refused(test_(randomUUID(), ["a@x.com"])), /Workspace not found/);
  assert.match(await refused(test_(s.u, [])), /1 to 5 addresses/);
});

test("an email sent by its ID goes in a workflow folder; a workflow's own copy doesn't", { skip: !url }, async () => {
  const s = await setup();
  const c = await pool!.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)", [s.u, JSON.stringify({ sub: s.u })]);
    const made = (await c.query("select transactional_new($1, 'Receipt', '{}') r", [s.ws])).rows[0].r as { id: string };
    const folder = (await c.query("insert into workflow_folders (workspace_id, name, position) values ($1, 'App', 0) returning id", [s.ws])).rows[0].id as string;
    const put = async (id: string) => (await c.query("select email_set_folder($1, $2, $3) r", [s.ws, id, folder])).rows[0].r as boolean;
    assert.equal(await put(made.id), true);
    assert.equal(await put((await c.query("select email_id from workflow_emails where workflow_id = $1", [s.wf])).rows[0].email_id), false);
    assert.equal((await c.query("select transactional_overview($1) r", [s.ws])).rows[0].r[0].folder_id, folder);
  } finally {
    await c.query("rollback");
    c.release();
  }
});

test("an event that says the person agreed: a contact outside the US gets the marketing emails, unless they opted out", { skip: !url }, async () => {
  const s = await setup({ name: "joined", tx: false });
  await q("update send_settings set quiet_start = 0, quiet_end = 0 where workspace_id = $1", [s.ws]);
  const said = async (to: string, consent: string, o: { key?: string; add?: boolean; opts?: object } = {}) =>
    (await one<{ r: Answer }>("select api_event_consented($1, 'joined', $2, '{\"code\":\"1\"}', '{\"country\":\"DE\"}', $3, $4, $5, null, $6) r", [s.ws, to, o.add ?? true, o.key ?? null, o.opts ?? {}, consent])).r;
  const basis = async (to: string) => (await q<{ b: string }>("select n.basis || ' ' || n.status || ' ' || n.source b from consents n join contacts c on c.id = n.contact_id where c.workspace_id = $1 and c.email = $2 order by n.at", [s.ws, to])).map((x) => x.b);
  const guard = async (to: string) => {
    const e = await one<{ id: string }>("insert into emails (workspace_id, name, kind, subject, html, text, status, marketing) values ($1, 'E', 'broadcast', 'Hi', '<p>Hi</p>', 'Hi', 'sent', true) returning id", [s.ws]);
    const m = await one<{ id: string }>("insert into email_messages (workspace_id, email_id, contact_id, to_email, dedupe) select $1, $3, id, email, gen_random_uuid()::text from contacts where workspace_id = $1 and email = $2 returning id", [s.ws, to, e.id]);
    return (await one<{ r: { reason?: string } | null }>("select email_guard($1) r", [m.id])).r?.reason ?? "goes";
  };

  await call(s, "silent@x.de", { code: "1" }, { name: "joined", add: true, fields: { country: "DE" } });
  assert.equal(await guard("silent@x.de"), "no_basis");
  await said("ana@x.de", "soft_opt_in", { key: "k1" });
  assert.equal(await guard("ana@x.de"), "goes");
  await said("ana@x.de", "soft_opt_in", { key: "k1" });
  await said("ana@x.de", "soft_opt_in");
  assert.deepEqual(await basis("ana@x.de"), ["soft_opt_in granted api"], "written once");
  await said("ana@x.de", "opt_in");
  await said("ana@x.de", "soft_opt_in");
  assert.deepEqual(await basis("ana@x.de"), ["soft_opt_in granted api", "opt_in granted api"], "the stronger one stays");

  await q("insert into consents (workspace_id, contact_id, channel, basis, status, source) select $1, id, 'email', 'opt_in', 'withdrawn', 'page' from contacts where workspace_id = $1 and email = 'ana@x.de'", [s.ws]);
  await said("ana@x.de", "opt_in");
  assert.equal(await guard("ana@x.de"), "withdrawn");
  assert.equal((await said("nobody@x.de", "opt_in", { add: false }).catch((e: Error) => e.message)) as unknown, "person_not_found");
  assert.match(await refused(said("ana@x.de", "yes")), /bad_consent/);
  await said("test@x.de", "opt_in", { opts: { test_key: true } });
  assert.deepEqual(await basis("test@x.de"), []);
});
