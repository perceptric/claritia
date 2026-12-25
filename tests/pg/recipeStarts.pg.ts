// The complete workflows' other ways to start and end, on a real database (docs/b2b-workflows.md, 243): a trial that
// ends on a payment, a client workflow started by a list, and the alert to a teammate when there's no form and no Slack.
// The flaky cases are the point: a checkout with nothing to pay, a payment while a worker holds the run, a provider
// that says not now, and a worker that died after the alert went.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";
import { SendError } from "../../src/lib/email/provider.ts";
import type { Job } from "../../src/lib/jobs.ts";
import { stepEmail } from "../../src/lib/nurture/email.ts";
import { KICKOFF } from "../../src/lib/workflows/recipes/kickoff.ts";
import { recipeBody } from "../../src/lib/workflows/recipes/make.ts";
import { PAYMENT } from "../../src/lib/workflows/recipes/payment.ts";
import { TESTIMONIAL } from "../../src/lib/workflows/recipes/testimonial.ts";
import { walk } from "../../src/lib/workflows/tree.ts";
import { emptyBody, type Body, type Step } from "../../src/lib/workflows/types.ts";
import { workflowRun, type WorkflowDeps } from "../../worker-intel/jobs/workflows.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 6 });
const rpc = pgRpc(pool);
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());

const email = (id: string): Step => ({ id, kind: "email", from: "team", approved: true, email: { subject: id, preheader: "", paragraphs: ["Hi"], cta_label: "", cta_url: "" } });
const wait = (id: string): Step => ({ id, kind: "wait", days: 2, hours: 0 });
const alert = (id: string, to: string): Step => ({ id, kind: "slack", to, text: "New client" });
const body = (steps: Step[], o: Partial<Body> = {}): Body => ({ ...emptyBody(), trigger: { kind: "list", lists: [] }, steps, ...o });

async function workspace() {
  const [ws, user] = [randomUUID(), randomUUID()];
  await q(`insert into workspaces (id, name) values ($1, 'Acme')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [user, `${user}@acme.com`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, user]);
  return { ws, user, mail: `${user}@acme.com` };
}
async function contact(ws: string) {
  const mail = `p${randomUUID().slice(0, 8)}@linear.app`;
  return (await q(`select contacts_upsert($1, 'csv', $2) r`, [ws, JSON.stringify([{ email: mail, email_clean: mail, email_class: "work", first_name: "Dana", last_name: "Reed <b>" }])]))[0].r.ids[0] as string;
}
async function live(ws: string, user: string, b: Body) {
  const id = (await q(`insert into workflows (workspace_id, name, draft) values ($1, 'Kickoff', $2) returning id`, [ws, b]))[0].id as string;
  const emails: object[] = [];
  walk(b.steps, (s) => {
    if (s.kind === "email") emails.push({ step: s.id, subject: s.email.subject, preheader: "", ...stepEmail(s.email) });
  });
  await q(`select workflow_publish($1, $2, $3, $4)`, [id, user, JSON.stringify(b), JSON.stringify(emails)]);
  return id;
}
const start = async (ws: string, wf: string, c: string) => (await q(`insert into workflow_runs (workspace_id, workflow_id, version, contact_id, key) values ($1, $2, 1, $3, $4) returning id`, [ws, wf, c, randomUUID()]))[0].id as string;
const job = (ws: string): Job => ({ id: randomUUID(), workspace_id: ws, kind: "workflow_run", key: ws, payload: {}, attempts: 1, max_attempts: 3 });
const go = (ws: string, d: WorkflowDeps = {}) => workflowRun(rpc, { roundMs: 5_000, secret: "s".repeat(40), base: "https://app.example.com", ...d })(job(ws), new AbortController().signal);
const run = async (id: string) => (await q(`select * from workflow_runs where id = $1`, [id]))[0];
const ledger = async (id: string) => Object.fromEntries((await q(`select step_id, status from workflow_steps_done where run_id = $1`, [id])).map((r) => [r.step_id, r.status]));
const sent = async (id: string) => (await q(`select 1 from email_messages where dedupe like $1`, [`wf:${id}:%`])).length;
const due = (id: string) => q(`update workflow_runs set next_at = now() - interval '1 second', claimed_at = null where id = $1`, [id]);
const paid = (ws: string, c: string, total: unknown, ago = "0 seconds") => q(`insert into contact_events (workspace_id, contact_id, kind, data, source, at) values ($1, $2, 'product.used', $3, 'stripe', now() - $4::interval)`, [ws, c, { name: "stripe.payment", total }, ago]);
/** A worker's mailer: keeps what went, or answers what the test says. */
function mailer(refuse: (n: number) => Error | null = () => null) {
  const mails: { to: string; raw: string }[] = [];
  let n = 0;
  const send = async (m: { to: string; raw: string | Uint8Array }) => {
    const e = refuse(++n);
    if (e) throw e;
    mails.push({ to: m.to, raw: Buffer.from(m.raw as string).toString() });
    return `m${n}`;
  };
  return { mails, mail: { mailer: { send } as never, base: "https://app.example.com", from: "notify@claritia.com" } };
}
/** The words of a mail's text part, whichever way it was encoded. */
const words = (raw: string) => raw + [...raw.matchAll(/\r?\n\r?\n([A-Za-z0-9+/=\r\n]{40,})/g)].map((m) => Buffer.from(m[1]!, "base64").toString()).join("\n");

test("a payment ends a trial before its next email; a free checkout, an old payment and a payment elsewhere don't", async () => {
  const { ws, user } = await workspace();
  const wf = await live(ws, user, body([email("e1"), wait("w1"), email("e2")], { stopOn: ["paid"] }));
  const each = async (what: (c: string) => Promise<unknown>) => {
    const c = await contact(ws);
    const before = await run(await start(ws, wf, c));
    await go(ws);
    await what(c);
    await due(before.id);
    await go(ws);
    return [(await run(before.id)).status, (await run(before.id)).exit_reason, await sent(before.id)];
  };
  assert.deepEqual(await each((c) => paid(ws, c, 48)), ["exited", "payment received", 1]);
  assert.deepEqual(await each((c) => paid(ws, c, 0)), ["done", null, 2], "a free trial's own checkout");
  assert.deepEqual(await each((c) => paid(ws, c, "48")), ["done", null, 2], "a total that isn't a number never breaks a run");
  assert.deepEqual(await each((c) => paid(ws, c, 48, "3 days")), ["done", null, 2], "paid before this trial");
  const other = await contact(ws);
  assert.deepEqual(await each(() => paid(ws, other, 48)), ["done", null, 2], "someone else paid");
  // A booking doesn't end a trial: the days still count.
  assert.deepEqual(await each((c) => q(`select followup_stop($1, $2, 'booked', 'form')`, [ws, c])), ["done", null, 2]);
});

test("a payment while a worker holds the run: that worker's next email isn't sent", async () => {
  const { ws, user } = await workspace();
  const wf = await live(ws, user, body([email("e1"), wait("w1"), email("e2")], { stopOn: ["paid"] }));
  const c = await contact(ws);
  const r = await start(ws, wf, c);
  await go(ws);
  await q(`update workflow_runs set claimed_at = now() where id = $1`, [r]);
  await paid(ws, c, 48);
  assert.equal((await q(`select workflow_stopped($1) w`, [r]))[0].w, "paid");
  await due(r);
  await go(ws);
  assert.deepEqual([(await run(r)).status, await sent(r)], ["exited", 1]);
});

test("a client workflow with nothing to end it goes on after a booking, and still stops when the team says so", async () => {
  const { ws, user } = await workspace();
  const wf = await live(ws, user, body([email("e1"), wait("w1"), email("e2"), wait("w2"), email("e3")], { stopOn: [] }));
  const c = await contact(ws);
  const r = await start(ws, wf, c);
  await go(ws);
  await q(`select followup_stop($1, $2, 'booked', 'form')`, [ws, c]);
  await due(r);
  await go(ws);
  assert.deepEqual([(await run(r)).status, await sent(r)], ["waiting", 2]);
  await q(`select followup_stop($1, $2, 'stopped', 'app')`, [ws, c]);
  assert.deepEqual([(await run(r)).status, (await run(r)).exit_reason], ["exited", "follow-ups stopped"]);
});

test("no form and no Slack: the alert goes by email with who it is, once, and the run goes on", async () => {
  const { ws, user, mail } = await workspace();
  const wf = await live(ws, user, body([alert("s1", user), email("e1")], { stopOn: [] }));
  const c = await contact(ws);
  const r = await start(ws, wf, c);
  const k = mailer();
  await go(ws, k);
  assert.deepEqual(k.mails.map((m) => m.to), [mail]);
  const text = words(k.mails[0]!.raw);
  assert.match(text, /New client/);
  assert.match(text, /Dana Reed/);
  assert.match(text, new RegExp(`https://app\\.example\\.com/contacts/${c}`));
  assert.doesNotMatch(text, /Reed <b>[^<]*<\/p>/, "a name is never read as HTML");
  assert.deepEqual(await ledger(r), { s1: "done", e1: "done" });
  await due(r);
  await go(ws, k);
  assert.equal(k.mails.length, 1);
});

test("a workflow that isn't a complete one keeps its old way: no Slack, no alert", async () => {
  const { ws, user } = await workspace();
  const wf = await live(ws, user, body([alert("s1", user), email("e1")]));
  const r = await start(ws, wf, await contact(ws));
  const k = mailer();
  await go(ws, k);
  assert.equal(k.mails.length, 0);
  assert.deepEqual(await ledger(r), { s1: "skipped", e1: "done" });
});

test("the provider says not now: the run waits at the alert and sends it later, before the client's email", async () => {
  const { ws, user, mail } = await workspace();
  const wf = await live(ws, user, body([alert("s1", user), email("e1")], { stopOn: [] }));
  const r = await start(ws, wf, await contact(ws));
  const k = mailer((n) => (n === 1 ? new SendError("rate", { later: true }) : null));
  await go(ws, k);
  assert.deepEqual([(await run(r)).status, (await run(r)).at_step, k.mails.length, await sent(r)], ["active", "s1", 0, 0]);
  await due(r);
  await go(ws, k);
  assert.deepEqual([k.mails.map((m) => m.to), (await run(r)).status, await sent(r)], [[mail], "done", 1]);
});

test("a refused alert and one with no answer never hold back the client's email", async () => {
  for (const [e, status] of [[new SendError("bad address"), "failed"], [new SendError("timeout", { unknown: true }), "unknown"]] as const) {
    const { ws, user } = await workspace();
    const wf = await live(ws, user, body([alert("s1", user), email("e1")], { stopOn: [] }));
    const r = await start(ws, wf, await contact(ws));
    await go(ws, mailer(() => e));
    assert.deepEqual(await ledger(r), { s1: status, e1: "done" });
    assert.equal((await run(r)).status, "done");
  }
});

test("a worker that died mid-alert: the teammate is told again rather than never", async () => {
  const { ws, user, mail } = await workspace();
  const wf = await live(ws, user, body([alert("s1", user), email("e1")], { stopOn: [] }));
  const r = await start(ws, wf, await contact(ws));
  await q(`select workflow_step_begin($1, 's1', 1)`, [r]);
  await q(`update workflow_runs set at_step = 's1', next_at = now(), claimed_at = null where id = $1`, [r]);
  const k = mailer();
  await go(ws, k);
  assert.deepEqual(k.mails.map((m) => m.to), [mail]);
  assert.deepEqual(await ledger(r), { s1: "done", e1: "done" });
});

test("New client kickoff from start to end: added to the list, the form sent or not, and no early end", async () => {
  const { ws, user, mail } = await workspace();
  const list = (await q(`insert into lists (workspace_id, name) values ($1, 'New clients') returning id`, [ws]))[0].id as string;
  const b = recipeBody(KICKOFF, { start: { kind: "list", id: list }, style: null, lead: user, calendar: "https://calendly.com/acme/kickoff", form: `https://app.example.com/f/${randomUUID()}` });
  const wf = await live(ws, user, b);
  const [quick, slow] = [await contact(ws), await contact(ws)];
  await q(`insert into list_members (list_id, contact_id, workspace_id) select $1, c, $2 from unnest($3::uuid[]) c`, [list, ws, [quick, slow]]);
  await q(`select workflow_scan()`);
  await q(`select workflow_scan()`);
  const runs = await q(`select id, contact_id from workflow_runs where workflow_id = $1`, [wf]);
  assert.equal(runs.length, 2);
  const of = (c: string) => runs.find((r) => r.contact_id === c)!.id as string;
  const k = mailer();
  const step = async () => {
    for (const r of runs) await due(r.id);
    await go(ws, k);
  };
  await go(ws, k);
  assert.deepEqual(k.mails.map((m) => m.to), [mail, mail], "one alert for each client");
  assert.deepEqual([await sent(of(quick)), await sent(of(slow))], [1, 1]);
  await step(); // a day later: the access email, then the wait for the form
  assert.deepEqual([await sent(of(quick)), await sent(of(slow))], [2, 2]);
  await q(`insert into contact_events (workspace_id, contact_id, kind, data, source) values ($1, $2, 'form.submitted', '{}', 'form')`, [ws, quick]);
  await step();
  assert.equal(await sent(of(quick)), 2, "the form came: no reminder");
  // Three days on without it.
  await q(`update workflow_runs set wait = jsonb_set(wait, '{until}', to_jsonb(now() - interval '1 minute')) where id = $1`, [of(slow)]);
  await due(of(slow));
  await go(ws, k);
  assert.equal(await sent(of(slow)), 3, "the reminder");
  assert.equal(k.mails.length, 3, "and the team hears");
  assert.match(words(k.mails[2]!.raw), /Client intake form not received/);
  await step(); // the first-month review
  assert.deepEqual([await sent(of(quick)), await sent(of(slow))], [3, 4]);
  assert.deepEqual([(await run(of(quick))).status, (await run(of(slow))).status], ["done", "done"]);
});

/** The subjects a run has queued, in order. */
const subjects = async (id: string) => (await q(`select e.subject from email_messages m join emails e on e.id = m.email_id where m.dedupe like $1 order by m.created_at`, [`wf:${id}:%`])).map((r) => r.subject as string);

test("Finished project to testimonial: only a client who scored 9 or 10 is asked for a quote, and a low score brings a person", async () => {
  const { ws, user } = await workspace();
  const list = (await q(`insert into lists (workspace_id, name) values ($1, 'Finished projects') returning id`, [ws]))[0].id as string;
  const form = (await q(`insert into forms (workspace_id, name) values ($1, 'Client NPS') returning id`, [ws]))[0].id as string;
  const wf = await live(ws, user, recipeBody(TESTIMONIAL, { start: { kind: "list", id: list }, style: null, lead: user, calendar: "https://calendly.com/acme/review", form: `https://app.example.com/f/${form}` }));
  // 8 is polite, not happy. The silent one never opens the form, and the last answered something else.
  const scores: [string, unknown][] = [["ten", 10], ["nine as text", "9"], ["eight", 8], ["three", 3], ["silent", undefined], ["another form", null]];
  const who = new Map<string, string>();
  for (const [name] of scores) who.set(await contact(ws), name);
  await q(`insert into list_members (list_id, contact_id, workspace_id) select $1, c, $2 from unnest($3::uuid[]) c`, [list, ws, [...who.keys()]]);
  await q(`select workflow_scan()`);
  const runs = (await q(`select id, contact_id from workflow_runs where workflow_id = $1`, [wf])).map((r) => ({ id: r.id as string, contact: r.contact_id as string, name: who.get(r.contact_id)! }));
  assert.equal(runs.length, scores.length);
  const k = mailer();
  await go(ws, k);
  for (const r of runs) {
    const score = new Map(scores).get(r.name);
    if (score === undefined) continue;
    const values = score === null ? { "q.topic": "Billing" } : { "q.how_likely_are_you_to": score };
    await q(`insert into submissions (workspace_id, form_id, form_version, contact_id, idem_key, "values") values ($1, $2, 1, $3, $4, $5)`, [ws, form, r.contact, randomUUID(), values]);
    await q(`insert into contact_events (workspace_id, contact_id, kind, data, source) values ($1, $2, 'form.submitted', '{}', 'form')`, [ws, r.contact]);
  }
  for (let i = 0; i < 3; i++) {
    await q(`update workflow_runs set wait = jsonb_set(wait, '{until}', to_jsonb(now() - interval '1 minute')) where workflow_id = $1 and wait ? 'until'`, [wf]);
    for (const r of runs) await due(r.id);
    await go(ws, k);
  }
  const [first, quote, review, next] = TESTIMONIAL.emails.map((e) => e.subject);
  for (const r of runs) {
    const happy = r.name === "ten" || r.name === "nine as text";
    assert.deepEqual(await subjects(r.id), [first, happy ? quote : review, next], r.name);
  }
  assert.equal(k.mails.length, 1, "one alert, for the client who scored 3");
  assert.match(words(k.mails[0]!.raw), /Low satisfaction score/);
});

test("Failed payment recovery: a payment ends it before the next notice, and the next failure starts it again only after 20 days", async () => {
  const { ws, user } = await workspace();
  const b = recipeBody(PAYMENT, { start: { kind: "event", name: "payment.failed" }, style: null, lead: user, calendar: "https://calendly.com/acme/billing", product: "https://app.acme.com/billing" });
  const wf = await live(ws, user, b);
  const [pays, owes] = [await contact(ws), await contact(ws)];
  // The event as POST /api/v1/events adds it.
  const failed = async (c: string) => {
    const { email_clean } = (await q(`select email_clean from contacts where id = $1`, [c]))[0];
    await q(`select api_event_add($1, 'payment.failed', $2, '{}', '{}', false, $3)`, [ws, email_clean, randomUUID()]);
    await q(`select workflow_scan()`);
  };
  const runsOf = async (c: string) => await q(`select id, status, exit_reason from workflow_runs where workflow_id = $1 and contact_id = $2 order by started_at`, [wf, c]);
  for (const c of [pays, owes]) await failed(c);
  const k = mailer();
  await go(ws, k);
  await paid(ws, pays, 48);
  const [a, o] = [(await runsOf(pays))[0], (await runsOf(owes))[0]];
  for (let i = 0; i < 3; i++) {
    for (const r of [a, o]) await due(r.id);
    await go(ws, k);
  }
  assert.deepEqual(await subjects(a.id), [PAYMENT.emails[0]!.subject]);
  assert.deepEqual([(await run(a.id)).status, (await run(a.id)).exit_reason], ["exited", "payment received"]);
  assert.deepEqual(await subjects(o.id), PAYMENT.emails.map((e) => e.subject));
  assert.equal((await run(o.id)).status, "done");
  assert.equal(k.mails.length, 1, "the team hears about the one still open");
  // Another try on the same card a few days later isn't a new failure; next month's is.
  await failed(pays);
  assert.equal((await runsOf(pays)).length, 1);
  await q(`update workflow_runs set started_at = started_at - interval '21 days', ended_at = ended_at - interval '21 days' where id = $1`, [a.id]);
  await failed(pays);
  assert.equal((await runsOf(pays)).length, 2);
});
