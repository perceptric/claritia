// Follow-ups that stop on their own, on a real database (docs/b2b-workflows.md, 238). The flaky cases are the point: a
// time booked before the run even starts, a booking while a worker holds the run, a second press, a worker that died
// after queueing an email, and a stop that must never cut another workflow's wait short.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";
import type { Job } from "../../src/lib/jobs.ts";
import { stepEmail } from "../../src/lib/nurture/email.ts";
import { sealToken } from "../../src/lib/slack/app.ts";
import { walk } from "../../src/lib/workflows/tree.ts";
import { emptyBody, type Body, type Step } from "../../src/lib/workflows/types.ts";
import { workflowRun, type WorkflowDeps } from "../../worker-intel/jobs/workflows.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";

process.env.SECRETS_KEY ??= "s".repeat(40);
const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 8 });
const rpc = pgRpc(pool);
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());

async function workspace() {
  const [ws, user] = [randomUUID(), randomUUID()];
  await q(`insert into workspaces (id, name) values ($1, 'Acme')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [user, `${user}@acme.com`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, user]);
  return { ws, user };
}
async function contact(ws: string, owner?: string) {
  const email = `p${randomUUID().slice(0, 8)}@acme.com`;
  const id = (await q(`select contacts_upsert($1, 'csv', $2) r`, [ws, JSON.stringify([{ email, email_clean: email, email_class: "work", first_name: "Dana", last_name: "Reed" }])]))[0].r.ids[0] as string;
  if (owner) await q(`update contacts set owner_user_id = $2 where id = $1`, [id, owner]);
  return { id, email };
}
const email = (id: string, link = ""): Step => ({ id, kind: "email", from: "team", approved: true, email: { subject: id, preheader: "", paragraphs: ["Hi {{first_name|there}}"], cta_label: link && "Select a time", cta_url: link } });
const wait = (id: string, days = 2): Step => ({ id, kind: "wait", days, hours: 0 });
const slack = (id: string): Step => ({ id, kind: "slack", to: "owner", text: "New demo request" });
const flow = (steps: Step[], o: Partial<Body> = {}): Body => ({ ...emptyBody(), trigger: { kind: "clicked", emails: [] }, steps, stopOn: ["booked"], ...o });

async function live(ws: string, user: string, body: Body) {
  const id = (await q(`insert into workflows (workspace_id, name, draft) values ($1, 'Demo', $2) returning id`, [ws, body]))[0].id as string;
  const emails: object[] = [];
  walk(body.steps, (s) => {
    if (s.kind === "email") emails.push({ step: s.id, subject: s.email.subject, preheader: "", ...stepEmail(s.email), links: s.email.cta_url ? [s.email.cta_url] : [] });
  });
  await q(`select workflow_publish($1, $2, $3, $4)`, [id, user, JSON.stringify(body), JSON.stringify(emails)]);
  return id;
}
async function start(ws: string, wf: string, c: string, key = randomUUID() as string) {
  return (await q(`insert into workflow_runs (workspace_id, workflow_id, version, contact_id, key) values ($1, $2, 1, $3, $4) returning id`, [ws, wf, c, key]))[0].id as string;
}
const job = (ws: string): Job => ({ id: randomUUID(), workspace_id: ws, kind: "workflow_run", key: ws, payload: {}, attempts: 1, max_attempts: 3 });
const runAll = (ws: string, d: WorkflowDeps = {}) => workflowRun(rpc, { roundMs: 5_000, secret: "s".repeat(40), base: "https://app.example.com", ...d })(job(ws), new AbortController().signal);
const run = async (id: string) => (await q(`select * from workflow_runs where id = $1`, [id]))[0];
const ledger = async (id: string) => Object.fromEntries((await q(`select step_id, status from workflow_steps_done where run_id = $1`, [id])).map((r) => [r.step_id, r.status]));
const sent = async (id: string) => (await q(`select dedupe, status, skip_reason from email_messages where dedupe like $1 order by created_at`, [`wf:${id}:%`])) as { dedupe: string; status: string; skip_reason: string | null }[];
const due = (id: string) => q(`update workflow_runs set next_at = now() - interval '1 second', claimed_at = null where id = $1`, [id]);
const booked = async (ws: string, c: string) => (await q(`select followup_stop($1, $2, 'booked', 'form') n`, [ws, c]))[0].n as number;
const events = async (c: string) => (await q(`select kind from contact_events where contact_id = $1 and kind like 'lead.%'`, [c])).map((r) => r.kind);

test("a time booked during a wait ends the run at once, and nothing more is ever sent", async () => {
  const { ws, user } = await workspace();
  const wf = await live(ws, user, flow([email("e1"), wait("w1"), email("e2")]));
  const c = await contact(ws);
  const r = await start(ws, wf, c.id);
  await runAll(ws);
  assert.equal((await run(r)).status, "waiting");
  assert.equal(await booked(ws, c.id), 1);
  const now = await run(r);
  assert.deepEqual([now.status, now.exit_reason], ["exited", "meeting booked"]);
  assert.deepEqual(await ledger(r), { e1: "done", w1: "skipped" });
  await due(r);
  await runAll(ws);
  assert.equal((await sent(r)).length, 1, "only the first email");
});

test("a time booked on the thank-you, before the run starts: the rep still hears, the contact gets nothing", async () => {
  const { ws, user } = await workspace();
  await q(`insert into slack_installs (workspace_id, team_id, team_name, sealed) values ($1, $2, 'Acme', $3)`, [ws, `T${Date.now()}${Math.random()}`.slice(0, 20), sealToken("xoxb-test")]);
  const wf = await live(ws, user, flow([slack("s1"), email("e1"), wait("w1"), email("e2")]));
  const c = await contact(ws, user);
  await booked(ws, c.id);
  await q(`update contact_events set at = now() - interval '2 minutes' where contact_id = $1 and kind = 'lead.booked'`, [c.id]);
  const r = await start(ws, wf, c.id);
  const told: { text: string; blocks: unknown[] }[] = [];
  await runAll(ws, { slack: (async (_t: string, _e: string, text: string, blocks: unknown[]) => (told.push({ text, blocks }), { status: "done" })) as never });
  assert.deepEqual([(await run(r)).status, (await run(r)).exit_reason], ["exited", "meeting booked"]);
  assert.equal((await sent(r)).length, 0);
  assert.equal(told.length, 1);
  const words = JSON.stringify(told[0]!.blocks);
  assert.match(words, new RegExp(`https://app.example.com/contacts/${c.id}`));
  assert.match(words, new RegExp(`"action_id":"followups_stop","value":"${r}"`));
});

test("booked before the run starts, with the alert behind a branch: the rep still hears", async () => {
  const { ws, user } = await workspace();
  await q(`insert into slack_installs (workspace_id, team_id, team_name, sealed) values ($1, $2, 'Acme', $3)`, [ws, `T${Date.now()}${Math.random()}`.slice(0, 20), sealToken("xoxb-test")]);
  const wf = await live(ws, user, flow([{ id: "b1", kind: "branch", match: "all", conds: [{ field: "answer.q.spend", op: "gt", value: 20000 }], yes: [slack("s1")], no: [slack("s2")] }, email("e1")]));
  const c = await contact(ws, user);
  await booked(ws, c.id);
  const r = await start(ws, wf, c.id);
  let told = 0;
  await runAll(ws, { slack: (async () => (told++, { status: "done" })) as never });
  assert.deepEqual([told, (await sent(r)).length, (await run(r)).exit_reason], [1, 0, "meeting booked"]);
});

test("the apps restart before 238 is run: every workflow goes on as before, and none is marked failed", async () => {
  const says = [
    { message: "Could not find the function public.workflow_stopped(p_run) in the schema cache", code: "PGRST202" },
    { message: "function public.workflow_stopped(p_run => unknown) does not exist", code: "42883" },
  ];
  for (const error of says) {
    const { ws, user } = await workspace();
    const old = (async (fn: string, args: Record<string, unknown>) => (fn === "workflow_stopped" ? { data: null, error } : rpc(fn, args))) as typeof rpc;
    const go = () => workflowRun(old, { roundMs: 5_000, secret: "s".repeat(40), base: "https://app.example.com" })(job(ws), new AbortController().signal);
    const wf = await live(ws, user, flow([email("e1"), wait("w1"), email("e2")]));
    const r = await start(ws, wf, (await contact(ws)).id);
    await go();
    assert.deepEqual([(await run(r)).status, (await sent(r)).length], ["waiting", 1]);
    await due(r);
    await go();
    assert.deepEqual([(await run(r)).status, (await run(r)).exit_reason, (await sent(r)).length], ["done", null, 2]);
  }
});

test("an old booking doesn't hold back someone who asks again, and an earlier stop doesn't either", async () => {
  const { ws, user } = await workspace();
  const wf = await live(ws, user, flow([email("e1"), wait("w1"), email("e2")]));
  const c = await contact(ws);
  await booked(ws, c.id);
  await q(`select followup_stop($1, $2, 'stopped', 'contact')`, [ws, c.id]);
  await q(`update contact_events set at = now() - interval '3 hours' where contact_id = $1 and kind = 'lead.booked'`, [c.id]);
  await new Promise((res) => setTimeout(res, 20));
  const r = await start(ws, wf, c.id);
  await runAll(ws);
  assert.equal((await run(r)).status, "waiting");
  assert.equal((await sent(r)).length, 1);
});

test("a booking while a worker holds the run: the run is left to it, and it stops before the next email", async () => {
  const { ws, user } = await workspace();
  const wf = await live(ws, user, flow([email("e1"), wait("w1"), email("e2")]));
  const c = await contact(ws);
  const r = await start(ws, wf, c.id);
  await runAll(ws);
  await due(r);
  await q(`select workflow_claim($1, 10)`, [ws]);
  assert.equal(await booked(ws, c.id), 0, "held: not touched");
  assert.equal((await run(r)).status, "waiting");
  // That worker went away; the next one takes the run over.
  await q(`update workflow_runs set claimed_at = null where id = $1`, [r]);
  await runAll(ws);
  assert.deepEqual([(await run(r)).status, (await run(r)).exit_reason], ["exited", "meeting booked"]);
  assert.equal((await sent(r)).length, 1);
});

test("a worker that died after queueing an email, then a booking: the run ends and the email isn't queued twice", async () => {
  const { ws, user } = await workspace();
  const wf = await live(ws, user, flow([email("e1"), wait("w1")]));
  const c = await contact(ws);
  const r = await start(ws, wf, c.id);
  await q(`select workflow_claim($1, 10)`, [ws]);
  await q(`select workflow_step_begin($1, 'e1', 1)`, [r]);
  await q(`select workflow_email($1, 'e1', '{}', null, null)`, [r]);
  await q(`update workflow_runs set claimed_at = now() - interval '3 minutes' where id = $1`, [r]);
  await booked(ws, c.id);
  await runAll(ws);
  assert.equal((await run(r)).status, "exited");
  assert.equal((await sent(r)).length, 1);
  assert.deepEqual(await ledger(r), { e1: "unknown" });
});

test("an email still held back by a send limit is taken back; one already sent stays as it is", async () => {
  const { ws, user } = await workspace();
  const wf = await live(ws, user, flow([email("e1"), wait("w0", 1), email("e2"), wait("w1")]));
  const c = await contact(ws);
  const r = await start(ws, wf, c.id);
  await runAll(ws);
  await q(`update email_messages set status = 'sent', sent_at = now() where dedupe = $1`, [`wf:${r}:e1`]);
  await due(r);
  await runAll(ws);
  assert.equal((await sent(r)).length, 2);
  await booked(ws, c.id);
  assert.deepEqual((await sent(r)).map((m) => [m.status, m.skip_reason]), [["sent", null], ["skipped", "canceled"]]);
});

test("the same booking reported twice is one event; the second ends nothing", async () => {
  const { ws, user } = await workspace();
  const wf = await live(ws, user, flow([wait("w1"), email("e1")]));
  const c = await contact(ws);
  await start(ws, wf, c.id);
  await runAll(ws);
  const both = await Promise.all([booked(ws, c.id), booked(ws, c.id)]);
  assert.equal(both[0]! + both[1]!, 1);
  await booked(ws, c.id);
  assert.ok((await events(c.id)).length <= 2);
});

test("a booking never touches a workflow that doesn't stop on one, not even its wait", async () => {
  const { ws, user } = await workspace();
  const { stopOn: _, ...plain } = flow([wait("w1", 5), email("e1")]);
  const wf = await live(ws, user, plain);
  const c = await contact(ws);
  const r = await start(ws, wf, c.id);
  await runAll(ws);
  const before = await run(r);
  assert.equal(await booked(ws, c.id), 0);
  await runAll(ws);
  const after = await run(r);
  assert.deepEqual([after.status, after.next_at.toISOString()], ["waiting", before.next_at.toISOString()]);
  // A stop by hand ends it, though.
  assert.equal((await q(`select followup_stop_run($1, $2, $3) n`, [ws, r, user]))[0].n, 1);
  assert.deepEqual([(await run(r)).status, (await run(r)).exit_reason], ["exited", "follow-ups stopped"]);
});

test("a paused workflow's run ends too, so turning it back on sends nothing", async () => {
  const { ws, user } = await workspace();
  const wf = await live(ws, user, flow([wait("w1"), email("e1")]));
  const c = await contact(ws);
  const r = await start(ws, wf, c.id);
  await runAll(ws);
  await q(`update workflows set status = 'paused' where id = $1`, [wf]);
  await booked(ws, c.id);
  await q(`update workflows set status = 'live' where id = $1`, [wf]);
  await due(r);
  await runAll(ws);
  assert.equal((await run(r)).status, "exited");
  assert.equal((await sent(r)).length, 0);
});

test("only the team can stop a contact's follow-ups, and only from its own workspace", async () => {
  const [a, b] = [await workspace(), await workspace()];
  const wf = await live(a.ws, a.user, flow([wait("w1"), email("e1")]));
  const c = await contact(a.ws);
  const r = await start(a.ws, wf, c.id);
  await runAll(a.ws);
  await assert.rejects(q(`select followup_stop_run($1, $2, $3)`, [b.ws, r, b.user]), /not_found/);
  await assert.rejects(q(`select followup_stop_run($1, $2, $3)`, [a.ws, r, b.user]), /not_member/);
  await assert.rejects(q(`select followup_stop($1, $2, 'booked', 'form')`, [b.ws, c.id]), /not_found/);
  const as = async (user: string, sql: string, p: unknown[]) => {
    const conn = await pool.connect();
    try {
      await conn.query("begin");
      await conn.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);
      const out = (await conn.query(sql, p)).rows[0].x;
      await conn.query("commit");
      return out;
    } catch (e) {
      await conn.query("rollback");
      throw e;
    } finally {
      conn.release();
    }
  };
  await assert.rejects(as(b.user, `select contact_followups($1) x`, [c.id]), /not found/);
  await assert.rejects(as(b.user, `select contact_followups_stop($1) x`, [c.id]), /not found/);
  assert.deepEqual((await as(a.user, `select contact_followups($1) x`, [c.id])).map((x: { name: string }) => x.name), ["Demo"]);
  assert.equal(await as(a.user, `select contact_followups_stop($1) x`, [c.id]), 1);
  assert.deepEqual(await as(a.user, `select contact_followups($1) x`, [c.id]), []);
  const acts = (await as(a.user, `select audience_person($1, $2) x`, [a.ws, c.id])).activity.map((x: { kind: string }) => x.kind);
  assert.ok(acts.includes("stopped"));
});

test("the API stops by email, and says when nobody has it", async () => {
  const { ws, user } = await workspace();
  const wf = await live(ws, user, flow([wait("w1"), email("e1")]));
  const c = await contact(ws);
  await start(ws, wf, c.id);
  await runAll(ws);
  assert.equal((await q(`select followup_stop_email($1, $2, 'booked') n`, [ws, ` ${c.email.toUpperCase()} `]))[0].n, 1);
  assert.equal((await q(`select followup_stop_email($1, 'nobody@acme.com', 'booked') n`, [ws]))[0].n, null);
});

test("a form's thank-you speaks only for the answer just sent: not a test, spam, an old one or another form's", async () => {
  const { ws, user } = await workspace();
  const wf = await live(ws, user, flow([wait("w1"), email("e1")]));
  const c = await contact(ws);
  const r = await start(ws, wf, c.id);
  await runAll(ws);
  const [form, other] = [randomUUID(), randomUUID()];
  for (const f of [form, other]) await q(`insert into forms (id, workspace_id, name) values ($1, $2, 'Demo')`, [f, ws]);
  const fill = async (o: { spam?: boolean; test?: boolean; at?: string; none?: boolean } = {}) =>
    (await q(`insert into submissions (workspace_id, form_id, form_version, contact_id, idem_key, spam, test, created_at) values ($1, $2, 1, $3, $4, $5, $6, now() - $7::interval) returning id`, [ws, form, o.none ? null : c.id, randomUUID(), !!o.spam, !!o.test, o.at ?? "0"]))[0].id as string;
  const said = async (f: string, s: string) => (await q(`select followup_booked_answer($1, $2) n`, [f, s]))[0].n;
  assert.equal(await said(form, await fill({ spam: true })), null);
  assert.equal(await said(form, await fill({ test: true })), null);
  assert.equal(await said(form, await fill({ at: "2 days" })), null);
  assert.equal(await said(form, await fill({ none: true })), null);
  const ok = await fill();
  assert.equal(await said(other, ok), null);
  assert.equal((await run(r)).status, "waiting");
  assert.equal(await said(form, ok), 1);
  assert.equal((await run(r)).status, "exited");
});

test("an email's calendar link opens our page only for a workflow that stops on a booking", async () => {
  const { ws, user } = await workspace();
  const link = "https://calendly.com/acme/demo";
  const { stopOn: _, ...plain } = flow([email("e1", link), wait("w1")]);
  const c = await contact(ws);
  for (const [body, opens] of [[flow([email("e1", link), wait("w1")]), true], [plain, false]] as const) {
    const wf = await live(ws, user, body);
    const r = await start(ws, wf, c.id);
    await runAll(ws);
    const m = (await q(`select id from email_messages where dedupe = $1`, [`wf:${r}:e1`]))[0].id;
    const page = (await q(`select followup_meeting($1, 0) p`, [m]))[0]?.p ?? null;
    if (!opens) assert.equal(page, null);
    else assert.deepEqual([page.url, page.contact_id, page.first_name, page.email], [link, c.id, "Dana", c.email]);
  }
});
