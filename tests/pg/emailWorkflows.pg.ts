// Emails › Workflows on a real database (supabase/migrations/218_email_workflows.sql; docs/email-workflows-plan.md):
// each meeting type gets its own meeting workflows, made from the workspace's so nothing it sent changes; a type's
// paused or edited workflow changes only that type's meetings; a new type copies an older type's; copies don't count
// toward the 100; and workflows and one-time sends can be renamed, copied and filed in folders.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import pg from "pg";
import type { Job } from "../../src/lib/jobs.ts";
import { keepManageToken } from "../../src/lib/meetings/links.ts";
import { newToken, tokenHash } from "../../src/lib/meetings/server.ts";
import { systemEnsurePayload } from "../../src/lib/meetings/systemEmails.ts";
import { DEFAULT_SETTINGS } from "../../src/lib/meetings/types.ts";
import { meetingFlow, meetingFlowsPayload, RETIRED_STARTING } from "../../src/lib/workflows/meetingFlows.ts";
import { meetingNotify, type Mail, type Mailer, type MeetingOpts } from "../../worker-intel/jobs/meetings.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_SIZE = 6;
const pool = new pg.Pool({ connectionString: url, max: POOL_SIZE });
const rpc = pgRpc(pool);
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());

const SECRET_LENGTH = 40;
const SECRET = "s".repeat(SECRET_LENGTH);
const D = 86_400_000;
const MINUTE = 60_000;
const DAYS_AHEAD = 3;
const MEETING_MINUTES = 30;
const GUEST_ID_LENGTH = 8;
const HOST_SLUG_LENGTH = 6;
const MAX_ATTEMPTS = 5;
/** Each meeting type's own workflows (218), and every meeting workflow before 218. */
const PER_TYPE = 6;
const ALL_KINDS = 7;
const DAY_MINUTES = 1440;
const TWO_HOURS = 120;
const TYPES_FOR_LIMIT = 4;
const SHARED_ROWS = 98;

/** Fails unless the call is refused with an error whose message holds these words. */
async function refused(call: Promise<unknown>, words: string) {
  await assert.rejects(call, (e: Error) => e.message.includes(words));
}
let sent: Mail[] = [];
const mailer: Mailer = {
  async send(m) {
    sent.push(m);
    return randomUUID();
  },
};
const opts: MeetingOpts = { mailer, base: "https://app.test", secret: SECRET, from: "meetings@tryclaritia.com" };
const signal = new AbortController().signal;
before(() => {
  process.env.SECRETS_KEY = SECRET;
});
beforeEach(() => {
  sent = [];
});

async function as<T>(user: string, fn: (q: (sql: string, p?: unknown[]) => Promise<Record<string, unknown>[]>) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user]);
    await c.query(`set role authenticated`);
    return await fn(async (sql, p = []) => (await c.query(sql, p)).rows);
  } finally {
    await c.query(`reset role`);
    await c.query(`select set_config('request.jwt.claim.sub', '', false)`);
    c.release();
  }
}

type Ws = { ws: string; host: string };
async function workspace(): Promise<Ws> {
  const ws = randomUUID();
  const host = randomUUID();
  await q(`insert into workspaces (id, name) values ($1, 'Acme')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [host, `${host}@acme.test`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'member')`, [ws, host]);
  await q(`insert into booking_profiles (workspace_id, user_id, slug, name) values ($1, $2, $3, 'Sam Lee')`, [ws, host, `sam-${host.slice(0, HOST_SLUG_LENGTH)}`]);
  await as(host, (x) => x(`select system_email_ensure($1, $2::jsonb)`, [ws, JSON.stringify(systemEnsurePayload())]));
  return { ws, host };
}
async function meetingType(w: Ws, slug: string): Promise<string> {
  const settings = { ...DEFAULT_SETTINGS, notice: 0, window: 7, reminders: [DAY_MINUTES] };
  return (await q(`insert into meeting_types (workspace_id, slug, name, kind, hosts, settings) values ($1, $2, $3, 'one', $4, $5) returning id`, [w.ws, slug, slug, JSON.stringify([{ user_id: w.host }]), settings]))[0].id as string;
}
type Flow = { id: string; kind: string; name: string; status: string; type: string | null };
const ensure = (w: Ws) => as(w.host, async (x) => (await x(`select meeting_flows_ensure($1, $2::jsonb, $3::text[]) r`, [w.ws, JSON.stringify(meetingFlowsPayload()), RETIRED_STARTING]))[0]!.r as Flow[]);
const ofType = async (type: string) => q(`select id, meeting_kind kind, status, draft, folder_id from workflows where meeting_type_id = $1 order by meeting_kind`, [type]);

async function meeting(w: Ws, type: string) {
  const token = newToken();
  const start = new Date(Date.now() + DAYS_AHEAD * D).toISOString();
  const end = new Date(Date.parse(start) + MEETING_MINUTES * MINUTE).toISOString();
  const guest = `${randomUUID().slice(0, GUEST_ID_LENGTH)}@lead.test`;
  const id = (
    await q(
      `insert into meetings (workspace_id, type_id, hosts, guest_email, guest_name, guest_tz, answers, start_at, end_at, block_start, block_end, status, source, token_hash, location)
       values ($1, $2, $3, $4, 'Dana Lee', 'America/New_York', '{}', $5, $6, $5, $6, 'booked', 'page', $7, '{"kind":"google_meet","url":"https://meet.google.com/abc-defg-hij"}') returning id`,
      [w.ws, type, [w.host], guest, start, end, tokenHash(token)],
    )
  )[0].id as string;
  await q(`insert into meeting_events (meeting_id, kind) values ($1, 'booked')`, [id]);
  await keepManageToken(rpc, id, token, SECRET);
  return { id, guest };
}
const job = (w: Ws, kind: string, payload: Record<string, unknown>): Job => ({ id: randomUUID(), workspace_id: w.ws, kind, key: "", payload, attempts: 1, max_attempts: MAX_ATTEMPTS });
const notify = (w: Ws, meeting: string) => meetingNotify(rpc, opts)(job(w, "meeting_notify", { meeting, event: "booked" }), signal);
const remindJobs = (meeting: string) => q(`select payload->>'minutes' m from jobs where kind = 'meeting_remind' and status = 'queued' and payload->>'meeting' = $1 order by (payload->>'minutes')::int desc`, [meeting]);

test("each meeting type gets its own six meeting workflows, started only by its meetings; Pick a time stays one", async () => {
  const w = await workspace();
  const a = await meetingType(w, "intro-call");
  const b = await meetingType(w, "product-demo");
  const all = await ensure(w);
  const owns = await Promise.all([a, b].map(async (t) => ({ t, own: await ofType(t) })));
  owns.forEach(({ t, own }) => {
    assert.deepEqual(own.map((r) => r.kind).sort(), ["after", "canceled", "confirmed", "moved", "no_show", "reminders"]);
    const meetingTriggers = own.map((r) => (r.draft as { trigger: { kind: string; types?: string[] } }).trigger).filter((tr) => tr.kind === "meeting");
    assert.ok(meetingTriggers.length === PER_TYPE && meetingTriggers.every((tr) => JSON.stringify(tr.types) === JSON.stringify([t])), "the trigger names the type");
  });
  const shared = await q(`select meeting_kind from workflows where workspace_id = $1 and meeting_kind is not null and meeting_type_id is null`, [w.ws]);
  assert.deepEqual(shared.map((r) => r.meeting_kind), ["pick_time"]);
  assert.equal(all.length, 2 * PER_TYPE + 1);
  assert.equal((await ensure(w)).length, 2 * PER_TYPE + 1, "calling again makes nothing new");
  const folders = await q(`select distinct f.name from workflows x join workflow_folders f on f.id = x.folder_id where x.workspace_id = $1 and x.meeting_kind is not null`, [w.ws]);
  assert.deepEqual(folders.map((r) => r.name), ["Meetings"]);
});

test("the migration's fill keeps what each type sent: a paused workflow stays paused and edited reminders carry over", async () => {
  const w = await workspace();
  // Before 218: the workspace's own set, with After the meeting paused and reminders 2 hours before.
  const made = await ensure(w);
  assert.equal(made.length, ALL_KINDS);
  const id = (k: string) => made.find((f) => f.kind === k)!.id;
  await as(w.host, (x) => x(`select workflow_set_status($1, 'paused')`, [id("after")]));
  await q(`select workflow_publish($1, $2, $3::jsonb, '[]'::jsonb, null)`, [id("reminders"), w.host, JSON.stringify(meetingFlow("reminders", [TWO_HOURS]).body)]);
  const t = await meetingType(w, "intro-call");
  // What the migration runs for every such workspace.
  await q(`select meeting_types_flows_fill($1, null)`, [w.ws]);
  const own = await ofType(t);
  assert.equal(own.length, PER_TYPE);
  assert.equal(own.find((r) => r.kind === "after")!.status, "paused");
  const m = await meeting(w, t);
  await notify(w, m.id);
  assert.deepEqual((await remindJobs(m.id)).map((r) => r.m), ["120"], "the edited reminder time");
  assert.ok(sent.some((x) => x.to === m.guest), "the confirmation went");
  const left = await q(`select meeting_kind from workflows where workspace_id = $1 and meeting_type_id is null and meeting_kind is not null`, [w.ws]);
  assert.deepEqual(left.map((r) => r.meeting_kind), ["pick_time"], "the workspace's own six went once each type had its copy");
});

test("pausing one type's Reminders stops reminders for that type only", async () => {
  const w = await workspace();
  const a = await meetingType(w, "intro-call");
  const b = await meetingType(w, "product-demo");
  await ensure(w);
  const remA = (await ofType(a)).find((r) => r.kind === "reminders")!;
  await as(w.host, (x) => x(`select workflow_set_status($1, 'paused')`, [remA.id]));
  const ma = await meeting(w, a);
  const mb = await meeting(w, b);
  await notify(w, ma.id);
  await notify(w, mb.id);
  assert.equal((await remindJobs(ma.id)).length, 0, "Intro call: none");
  assert.deepEqual((await remindJobs(mb.id)).map((r) => r.m), ["1440", "60"], "Product demo: the starting day and hour before");
  // The invite workflows of one type can't be paused either.
  const confB = (await ofType(b)).find((r) => r.kind === "confirmed")!;
  await refused(as(w.host, (x) => x(`select workflow_set_status($1, 'paused')`, [confB.id])), "calendar invite");
});

test("a new meeting type copies the oldest type's workflows at once, paused ones included", async () => {
  const w = await workspace();
  const a = await meetingType(w, "intro-call");
  await ensure(w);
  const afterA = (await ofType(a)).find((r) => r.kind === "after")!;
  await as(w.host, (x) => x(`select workflow_set_status($1, 'paused')`, [afterA.id]));
  const c = await meetingType(w, "follow-up");
  const got = await as(w.host, async (x) => (await x(`select meeting_type_flows($1, $2, $3::jsonb) r`, [w.ws, c, JSON.stringify(meetingFlowsPayload())]))[0]!.r as Flow[]);
  assert.deepEqual(got.map((f) => f.kind), ["confirmed", "reminders", "moved", "canceled", "after", "no_show"]);
  assert.equal(got.find((f) => f.kind === "after")!.status, "paused");
  const other = randomUUID();
  await q(`insert into auth.users (id, email) values ($1, $2)`, [other, `${other}@else.test`]);
  await refused(as(other, (x) => x(`select meeting_type_flows($1, $2, null)`, [w.ws, c])), "Workspace not found");
  // Deleting the meeting type takes its workflows with it.
  await q(`select meeting_type_delete($1, $2)`, [w.ws, c]);
  assert.equal((await ofType(c)).length, 0);
});

test("a type's copies don't count toward the 100 workflows", async () => {
  const w = await workspace();
  await Array.from({ length: TYPES_FOR_LIMIT }, (_, i) => i).reduce(async (p, i) => (await p, void (await meetingType(w, `type-${i}`))), Promise.resolve());
  await ensure(w);
  await q(`insert into workflows (workspace_id, name, draft) select $1, 'Flow ' || g, '{}' from generate_series(1, $2::int) g`, [w.ws, SHARED_ROWS]);
  const one = await as(w.host, async (x) => (await x(`select workflow_save($1, null, 'One more', '{}'::jsonb, null) r`, [w.ws]))[0]!.r as { id: string });
  assert.ok(one.id, "24 copies plus 99 of the workspace's own still leaves room for the hundredth");
  await refused(as(w.host, (x) => x(`select workflow_save($1, null, 'Too many', '{}'::jsonb, null)`, [w.ws])), "Up to 100 workflows");
});

test("workflows rename and copy; meeting workflows can't be copied", async () => {
  const w = await workspace();
  const t = await meetingType(w, "intro-call");
  await ensure(w);
  const folder = (await q(`insert into workflow_folders (workspace_id, name, position) values ($1, 'Onboarding', 5) returning id`, [w.ws]))[0].id as string;
  const wf = (await q(`insert into workflows (workspace_id, name, draft, folder_id) values ($1, 'Welcome series', '{"steps":[]}', $2) returning id`, [w.ws, folder]))[0].id as string;
  await as(w.host, (x) => x(`select workflow_rename($1, 'Welcome')`, [wf]));
  assert.equal((await q(`select name from workflows where id = $1`, [wf]))[0].name, "Welcome");
  await refused(as(w.host, (x) => x(`select workflow_rename($1, '  ')`, [wf])), "Name the workflow");
  const copy = (await as(w.host, (x) => x(`select workflow_duplicate($1) r`, [wf])))[0]!.r as string;
  const row = (await q(`select name, status, folder_id, live_version from workflows where id = $1`, [copy]))[0];
  assert.deepEqual([row.name, row.status, row.folder_id, row.live_version], ["Welcome copy", "draft", folder, null]);
  const conf = (await ofType(t)).find((r) => r.kind === "confirmed")!;
  await refused(as(w.host, (x) => x(`select workflow_duplicate($1)`, [conf.id])), "can't be copied");
  const other = randomUUID();
  await q(`insert into auth.users (id, email) values ($1, $2)`, [other, `${other}@else.test`]);
  await refused(as(other, (x) => x(`select workflow_rename($1, 'Mine')`, [wf])), "Workflow not found");
});

test("one-time sends rename, copy as a draft and sit in a workflow folder", async () => {
  const w = await workspace();
  const folder = (await q(`insert into workflow_folders (workspace_id, name, position) values ($1, 'One-time sends', 1) returning id`, [w.ws]))[0].id as string;
  const id = (await as(w.host, (x) => x(`select email_draft_save($1, null, 'Spring launch', 'Spring is here', 'Faster forms', '{"sections":[]}'::jsonb) r`, [w.ws])))[0]!.r as string;
  assert.equal((await as(w.host, (x) => x(`select email_set_folder($1, $2, $3) r`, [w.ws, id, folder])))[0]!.r, true);
  await as(w.host, (x) => x(`select email_rename($1, $2, 'Spring launch 2027')`, [w.ws, id]));
  await q(`update emails set status = 'sent' where id = $1`, [id]);
  await as(w.host, (x) => x(`select email_rename($1, $2, 'Spring launch (sent)')`, [w.ws, id]));
  const copy = (await as(w.host, (x) => x(`select email_duplicate($1, $2) r`, [w.ws, id])))[0]!.r as string;
  const row = (await q(`select name, subject, status, folder_id, kind from emails where id = $1`, [copy]))[0];
  assert.deepEqual([row.name, row.subject, row.status, row.folder_id, row.kind], ["Spring launch (sent) copy", "Spring is here", "draft", folder, "broadcast"]);
  // A folder that's deleted leaves its sends with none.
  await as(w.host, (x) => x(`select workflow_folder_delete($1, $2)`, [w.ws, folder]));
  assert.equal((await q(`select folder_id from emails where id = $1`, [id]))[0].folder_id, null);
  // Only one-time sends: a System email can't be filed or renamed here.
  const sys = (await q(`select id from emails where workspace_id = $1 and kind = 'system' limit 1`, [w.ws]))[0].id as string;
  assert.equal((await as(w.host, (x) => x(`select email_set_folder($1, $2, null) r`, [w.ws, sys])))[0]!.r, false);
  await refused(as(w.host, (x) => x(`select email_rename($1, $2, 'Mine')`, [w.ws, sys])), "Email not found");
});
