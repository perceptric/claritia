// Faster Emails and Audiences (supabase/migrations/270_faster_loading.sql): form fills count from submissions, never
// spam or tests; the ready-made counts, the numbers over the table and the table itself agree with each other; the
// table's pages keep every sort's order; and the Workflows list counts emails from a draft's shape.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";
import { emailCount } from "../../src/components/app/workflows/emailCount.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 4 });
after(() => pool.end());

const q = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows as T[];
/** Rows, asked as a signed-in member. */
async function as<T>(user: string, sql: string, p: unknown[]): Promise<T[]> {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);
    await c.query("set local role authenticated");
    const r = (await c.query(sql, p)).rows as T[];
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}
async function setup() {
  const [ws, user, outsider] = [randomUUID(), randomUUID(), randomUUID()];
  await q(`insert into workspaces (id, name) values ($1, 'Fern')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $3), ($2, $4)`, [user, outsider, `${user}@t.io`, `${outsider}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'member')`, [ws, user]);
  return { ws, user, outsider };
}
const id = async (sql: string, p: unknown[]) => (await q<{ id: string }>(sql, p))[0]!.id;
const person = (ws: string, name: string, days = 0) => id(`insert into contacts (workspace_id, email, email_clean, first_name, created_at) values ($1, $2, $2, $3, now() - make_interval(days => $4)) returning id`, [ws, `${name.toLowerCase()}@fern.io`, name, days]);
const fill = (ws: string, form: string, contact: string, extra = "false, false") =>
  q(`insert into submissions (workspace_id, form_id, form_version, contact_id, idem_key, spam, test) values ($1, $2, 1, $3, 'fill-' || gen_random_uuid(), ${extra})`, [ws, form, contact]);
type Person = { id: string; first_name: string; forms: number; status: string };
const people = (s: { ws: string; user: string }, args = "") => as<Person>(s.user, `select * from audience_people($1${args})`, [s.ws]);

test("someone who filled a form is found by every way of asking, and spam or a test never counts", async () => {
  const s = await setup();
  const form = await id(`insert into forms (workspace_id, name) values ($1, 'Demo') returning id`, [s.ws]);
  const other = await id(`insert into forms (workspace_id, name) values ($1, 'Other') returning id`, [s.ws]);
  const [ana, spam, tester] = [await person(s.ws, "Ana"), await person(s.ws, "Spam"), await person(s.ws, "Tester")];
  await fill(s.ws, form, ana);
  await fill(s.ws, form, ana);
  await fill(s.ws, form, spam, "true, false");
  await fill(s.ws, form, tester, "false, true");

  const [counts] = await as<{ v: Record<string, number> }>(s.user, `select audience_ready_counts($1) v`, [s.ws]);
  assert.equal(counts!.v.filled, 1);
  assert.deepEqual((await people(s, `, p_ready => 'filled'`)).map((p) => [p.id, p.forms]), [[ana, 2]]);
  const [stats] = await as<{ v: Record<string, number> }>(s.user, `select audience_stats($1, p_ready => 'filled') v`, [s.ws]);
  assert.equal(stats!.v.people, 1);
  const [one] = await as<{ v: { forms: number; activity: { kind: string }[] } }>(s.user, `select audience_person($1, $2) v`, [s.ws, ana]);
  assert.equal(one!.v.forms, 2);
  assert.equal(one!.v.activity.filter((a) => a.kind === "form").length, 2);

  const inRule = (cond: object) => ruleIds(s, cond);
  assert.deepEqual(await inRule({ kind: "form", op: "did" }), [ana]);
  assert.deepEqual(await inRule({ kind: "form", op: "did", form, days: 7 }), [ana]);
  assert.deepEqual(await inRule({ kind: "form", op: "did", form: other }), []);
  assert.deepEqual((await inRule({ kind: "form", op: "did_not" })).sort(), [spam, tester].sort());
});
/** The people a segment with this one condition holds. */
async function ruleIds(s: { ws: string; user: string }, cond: object) {
  return (await as<{ x: string }>(s.user, `select audience_segment_ids($1, $2) x`, [s.ws, await id(`insert into segments (workspace_id, name, rule) values ($1, 'S' || gen_random_uuid(), $2) returning id`, [s.ws, { groups: [{ match: "all", exclude: false, conds: [cond] }] }])])).map((r) => r.x);
}

test("the numbers over the table agree with each person's status, with blocks and consents given and taken back", async () => {
  const s = await setup();
  const consent = (c: string, status: string, days: number) => q(`insert into consents (workspace_id, contact_id, channel, basis, status, source, at) values ($1, $2, 'email', 'opt_in', $3, 'form', now() - make_interval(days => $4))`, [s.ws, c, status, days]);
  const block = (email: string, reason: string, days: number) => q(`insert into suppressions (workspace_id, email_clean, reason, source, at) values ($1, $2, $3, 'app', now() - make_interval(days => $4))`, [s.ws, email, reason, days]);
  await consent(await person(s.ws, "In"), "granted", 5);
  const back = await person(s.ws, "Back", 40);
  await consent(back, "withdrawn", 20);
  await consent(back, "granted", 2);
  const left = await person(s.ws, "Left");
  await consent(left, "granted", 90);
  await consent(left, "withdrawn", 60);
  await consent(await person(s.ws, "Blocked"), "granted", 5);
  await block("blocked@fern.io", "manual", 3);
  await consent(await person(s.ws, "Bounced"), "granted", 5);
  await block("bounced@fern.io", "bounced", 3);
  await person(s.ws, "Never");

  const all = await people(s);
  const n = (st: string) => all.filter((p) => p.status === st).length;
  const [r] = await as<{ v: Record<string, number> }>(s.user, `select audience_stats($1) v`, [s.ws]);
  assert.deepEqual(r!.v, { people: 6, subscribed: n("subscribed"), unsubscribed: n("unsubscribed"), new_30: 5, new_before: 1, unsubscribed_30: 1 });
  assert.deepEqual([n("subscribed"), n("unsubscribed"), n("bounced"), n("no consent")], [2, 2, 1, 1]);
  await assert.rejects(as(s.outsider, `select audience_stats($1)`, [s.ws]), /Workspace not found/);
  assert.equal((await as(s.outsider, `select * from audience_people($1)`, [s.ws])).length, 0);
  assert.equal((await as(s.outsider, `select audience_ready_ids($1, 'stale')`, [s.ws])).length, 0);
});

test("every sort keeps its order over a page, empty ones last both ways", async () => {
  const s = await setup();
  const [ana, bo, cy] = [await person(s.ws, "Ana", 3), await person(s.ws, "Bo", 2), await person(s.ws, "Cy", 1)];
  await q(`update contacts set title = case id when $1 then 'CTO' when $2 then 'ads' end where id in ($1, $2, $3)`, [ana, bo, cy]);
  const email = await id(`insert into emails (workspace_id, name, subject, html, text, kind, status) values ($1, 'News', 'Hi', '', '', 'broadcast', 'sent') returning id`, [s.ws]);
  const mail = (c: string, days: number, opened: boolean) =>
    q(`insert into email_messages (workspace_id, email_id, contact_id, to_email, dedupe, status, sent_at, first_open_at) values ($1, $2, $3, 'x@fern.io', gen_random_uuid()::text, 'delivered', now() - make_interval(days => $4), case when $5 then now() end)`, [s.ws, email, c, days, opened]);
  await mail(ana, 1, false);
  await mail(bo, 9, true);
  const order = async (sort: string, desc: boolean, limit = 50) => (await people(s, `, p_sort => '${sort}', p_desc => ${desc}, p_limit => ${limit}`)).map((p) => p.first_name);
  assert.deepEqual(await order("added", true), ["Cy", "Bo", "Ana"]);
  assert.deepEqual(await order("added", false), ["Ana", "Bo", "Cy"]);
  assert.deepEqual(await order("title", false), ["Bo", "Ana", "Cy"]);
  assert.deepEqual(await order("title", true), ["Ana", "Bo", "Cy"]);
  assert.deepEqual(await order("last_email", true), ["Ana", "Bo", "Cy"]);
  assert.deepEqual(await order("last_email", false), ["Bo", "Ana", "Cy"]);
  assert.deepEqual(await order("stars", true), ["Bo", "Ana", "Cy"]);
  assert.deepEqual(await order("stars", false, 1), ["Ana"]);
});

test("the Workflows list counts the same emails without their content", async () => {
  const s = await setup();
  const mail = (n: string) => ({ id: n, kind: "email", email: { subject: "A long email", paragraphs: ["x".repeat(2000)] } });
  const draft = {
    trigger: { kind: "form", forms: [] },
    steps: [mail("a"), { id: "b", kind: "branch", conds: [], yes: [mail("c"), { id: "d", kind: "split", percent: 50, a: [mail("e")], b: [{ id: "r", kind: "reply" }] }], no: [] }, { id: "bad id!", kind: "email" }, { id: "w", kind: "wait", days: 1 }, "junk", null],
  };
  await q(`insert into workflows (workspace_id, name, draft) values ($1, 'Welcome', $2), ($1, 'Empty', '{}')`, [s.ws, draft]);
  const rows = await as<{ name: string; draft: unknown }>(s.user, `select * from workflow_rows($1)`, [s.ws]);
  const welcome = rows.find((r) => r.name === "Welcome")!;
  assert.equal(emailCount(welcome.draft), 4);
  assert.equal(emailCount(welcome.draft), emailCount(draft));
  assert.equal(emailCount(rows.find((r) => r.name === "Empty")!.draft), 0);
  assert.ok(JSON.stringify(welcome.draft).length < 600, "no email content");
  assert.equal((await as(s.outsider, `select * from workflow_rows($1)`, [s.ws])).length, 0);
});
