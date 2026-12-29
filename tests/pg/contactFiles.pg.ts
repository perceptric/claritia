// Big contact files on a real database (supabase/migrations/196_contact_files.sql, src/lib/emails/fileImport.ts):
// a member must say the people agreed, the file must have an email column and the list must be the workspace's; the
// job reads the file in parts cut anywhere (inside a quoted value, inside a character), and an import stopped
// halfway by a failed download, or split into many short rounds, ends with exactly the people and counts of a run
// that never stopped. A batch sent twice is saved once. The last failed try marks the import failed, keeps the
// history and deletes the parts.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";
import type { DnsLookup } from "../../src/lib/email/check.ts";
import { runJob, type Job } from "../../src/lib/jobs.ts";
import { contactsImport, IMPORT_MAX_ATTEMPTS, type Storage } from "../../src/lib/emails/fileImport.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_SIZE = 6;
const pool = new pg.Pool({ connectionString: url, max: POOL_SIZE });
const rpc = pgRpc(pool);
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
const one = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await q(sql, p))[0] as T;
after(() => pool.end());

const MAIL_PRIORITY = 10;
const TAG_LENGTH = 8;
/** Rows in the file: two full batches of 1,000 and part of a third. */
const ROWS = 2500;
/** Every 50 rows hold one of each kind of row the cleaning leaves out or fixes. */
const CYCLE = 50;
const ROLE_ROW = 0;
const THROWAWAY_ROW = 1;
const DEAD_ROW = 2;
const BLANK_ROW = 3;
const REPEAT_ROW = 6;
const TYPO_ROW = 7;
const ACCENT_ROW = 9;
/** Kinds of row the cleaning counts as skipped (a blank email, a repeat), and kinds that never join the list
 * (those two, a throwaway address and a dead domain). */
const SKIPPED_KINDS = 2;
const LEFT_OUT_KINDS = 4;
/** Where the file is cut into parts, as shares of its bytes: the cuts land inside values and characters. */
const FIRST_CUT = 0.27;
const SECOND_CUT = 0.51;
const THIRD_CUT = 0.77;
const CUTS = [FIRST_CUT, SECOND_CUT, THIRD_CUT];
const SECOND_TRY = 2;
const STORAGE_ERROR = "File storage answered 502.";
const BULK_LANE = 2;
/** The part whose first download fails in the stopped run: by then the first batch is saved. */
const FAILING_PART = 2;
const FULL_BATCH = 1000;
const LAST_TRY = IMPORT_MAX_ATTEMPTS;
const LONG_ROUND_MS = 600_000;
/** Enough rounds of one batch each to finish the file. */
const MAX_ROUNDS = 10;

const dnsError = (code: string) => Object.assign(new Error(code), { code });
function fakeDns(dead: string): DnsLookup {
  const mx = async (name: string) => {
    if (name === dead) throw dnsError("ENOTFOUND");
    return [{ exchange: `mx.${name}`, priority: MAIL_PRIORITY }];
  };
  const none = async (): Promise<string[]> => {
    throw dnsError("ENOTFOUND");
  };
  return { mx, a: none, aaaa: none };
}

/** The file: Email, Name (a full name) and Plan (a custom field), with quoted values that hold commas, quotes and
 * line breaks, accented names, and every 50 rows a shared inbox, a throwaway address, a dead domain, a blank email,
 * a repeat and a misspelled domain. */
function csv(tag: string): string {
  const good = `good-${tag}.io`;
  const email = (i: number): string => {
    const k = i % CYCLE;
    if (k === ROLE_ROW) return `info@r${i}-${tag}.io`;
    if (k === THROWAWAY_ROW) return `x${i}@mailinator.com`;
    if (k === DEAD_ROW) return `y${i}@dead-${tag}.io`;
    if (k === BLANK_ROW) return "";
    if (k === REPEAT_ROW) return email(i - 1);
    if (k === TYPO_ROW) return `t${i}-${tag}@gmial.com`;
    return `p${i}@${good}`;
  };
  const name = (i: number) => (i % CYCLE === ACCENT_ROW ? "Zoé Ærø" : `"Ana ""A"" Lopez, Jr\nthe second"`);
  const rows = Array.from({ length: ROWS }, (_, i) => `${email(i)},${name(i)},Pro ${i}`);
  return ["Email,Name,Plan", ...rows].join("\r\n") + "\r\n";
}

/** The file in parts, from storage that can fail once on one part. */
function storage(bytes: Uint8Array, o: { failOnce?: number } = {}) {
  const edges = [0, ...CUTS.map((c) => Math.floor(bytes.length * c)), bytes.length];
  const parts = edges.slice(1).map((end, i) => bytes.slice(edges[i], end));
  const failed = new Set<number>();
  const removed: string[] = [];
  const s: Storage = {
    part: async (_ws, _id, n) => {
      if (n === o.failOnce && !failed.has(n)) {
        failed.add(n);
        throw new Error(STORAGE_ERROR);
      }
      return parts[n]!;
    },
    remove: async (_ws, id) => void removed.push(id),
  };
  return { s, parts: parts.length, removed };
}

/** A workspace with an owner, a member and a list, and the file. */
async function setup() {
  const ws = randomUUID();
  const owner = randomUUID();
  const member = randomUUID();
  const tag = ws.slice(0, TAG_LENGTH);
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2), ($3, $4)`, [owner, `${owner}@t.io`, member, `${member}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'member')`, [ws, owner, member]);
  const list = (await one<{ id: string }>(`insert into lists (workspace_id, name) values ($1, 'Customers') returning id`, [ws])).id;
  const bytes = new TextEncoder().encode(csv(tag));
  return { ws, owner, member, list, tag, bytes };
}
type Setup = Awaited<ReturnType<typeof setup>>;

const as = async <T>(user: string, sql: string, p: unknown[]): Promise<T> => {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);
    const r = (await c.query(sql, p)).rows[0] as T;
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
};
const failsWith = (p: Promise<unknown>, words: string) => assert.rejects(p, (e: Error) => e.message.includes(words));
const HEAD = ["Email", "Name", "Plan"];
const FIELDS = ["email", "full_name", "custom"];

const start = async (s: Setup, o: { user?: string; consent?: boolean; fields?: string[]; list?: string; parts?: number } = {}) => {
  const id = randomUUID();
  await as(o.user ?? s.member, `select contact_file_start($1, $2, $3, 'customers.csv', $4, $5, $6, $7, $8)`, [
    s.ws,
    id,
    o.list ?? s.list,
    s.bytes.length,
    o.parts ?? CUTS.length + 1,
    JSON.stringify(HEAD),
    JSON.stringify(o.fields ?? FIELDS),
    o.consent ?? true,
  ]);
  return id;
};
const job = (s: Setup, id: string, attempts = 1): Job => ({ id: randomUUID(), workspace_id: s.ws, kind: "contacts_import", key: id, payload: { import: id, lane: "bulk" }, attempts, max_attempts: IMPORT_MAX_ATTEMPTS });
const run = (s: Setup, id: string, st: Storage, o: { attempts?: number; roundMs?: number } = {}) =>
  contactsImport(rpc, { storage: st, dns: fakeDns(`dead-${s.tag}.io`), roundMs: o.roundMs ?? LONG_ROUND_MS })(job(s, id, o.attempts), new AbortController().signal);
const fileRow = (id: string) => one<{ status: string; rows_done: number; bytes_done: string; size: string; counts: Record<string, number>; error: string | null }>(`select * from contact_files where id = $1`, [id]);

/** What an import left in the workspace: the counts, the history and the people. */
async function outcome(s: Setup, id: string) {
  const f = await fileRow(id);
  const n = async (sql: string) => (await one<{ n: number }>(sql, [s.ws])).n;
  return {
    status: f.status,
    rows: f.rows_done,
    counts: f.counts,
    logs: await n(`select count(*)::int n from contact_import_log where workspace_id = $1`),
    contacts: await n(`select count(*)::int n from contacts where workspace_id = $1`),
    members: await n(`select count(*)::int n from list_members where workspace_id = $1`),
    agreed: await n(`select count(*)::int n from consents where workspace_id = $1 and basis = 'opt_in' and status = 'granted'`),
  };
}

test("a member must say the people agreed; the file needs an email column and the workspace's own list", async () => {
  const s = await setup();
  await failsWith(start(s, { consent: false }), "Tick that they agreed");
  await failsWith(start(s, { fields: ["full_name", "full_name", "custom"] }), "Pick which column holds the email");
  await failsWith(start(s, { fields: ["email", "email", "custom"] }), "Pick which column holds the email");
  const other = await setup();
  await failsWith(start(s, { list: other.list }), "List not found");
  // The owner may import people who didn't agree; they come in with no consent.
  const id = await start(s, { user: s.owner, consent: false });
  const jobs = await q(`select payload, priority, max_attempts from jobs where workspace_id = $1 and kind = 'contacts_import'`, [s.ws]);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].payload.import, id);
  assert.equal(jobs[0].priority, BULK_LANE);
  const st = storage(s.bytes);
  await run(s, id, st.s);
  const o = await outcome(s, id);
  assert.equal(o.status, "done");
  assert.equal(o.agreed, 0);
  assert.ok(o.contacts > 0);
});

test("a run stopped halfway, or split into short rounds, ends exactly like a run that never stopped", async () => {
  const whole = await setup();
  const wholeId = await start(whole);
  const wholeStore = storage(whole.bytes);
  await run(whole, wholeId, wholeStore.s);
  const expected = await outcome(whole, wholeId);
  assert.equal(expected.status, "done");
  assert.equal(expected.rows, ROWS);
  assert.equal(expected.logs, 1);
  assert.deepEqual(wholeStore.removed, [wholeId]);
  // Each kind of row is counted: one of each every 50 rows.
  const each = ROWS / CYCLE;
  assert.equal(expected.counts.disposable, each);
  assert.equal(expected.counts.dead, each);
  assert.equal(expected.counts.shared, each);
  assert.equal(expected.counts.fixed, each);
  assert.equal(expected.counts.skipped, each * SKIPPED_KINDS);
  assert.equal(expected.members, ROWS - each * LEFT_OUT_KINDS);
  assert.equal(expected.agreed, expected.contacts);
  const zoe = await one<{ first_name: string; last_name: string; fields: Record<string, string> }>(`select first_name, last_name, fields from contacts where workspace_id = $1 and email_clean = $2`, [whole.ws, `p${ACCENT_ROW}@good-${whole.tag}.io`]);
  assert.equal(zoe.first_name, "Zoé");
  assert.equal(zoe.last_name, "Ærø");
  assert.equal(zoe.fields.plan, `Pro ${ACCENT_ROW}`);
  const typo = await one<{ n: number }>(`select count(*)::int n from contacts where workspace_id = $1 and email_clean like '%@gmail.com'`, [whole.ws]);
  assert.equal(typo.n, each);

  // Stopped: a part fails to download after the first batch is saved. The job is tried again and goes on from there.
  const stopped = await setup();
  const stoppedId = await start(stopped);
  const flaky = storage(stopped.bytes, { failOnce: FAILING_PART });
  await failsWith(run(stopped, stoppedId, flaky.s), STORAGE_ERROR);
  const halfway = await fileRow(stoppedId);
  assert.equal(halfway.status, "running");
  assert.equal(halfway.rows_done, FULL_BATCH);
  assert.ok(Number(halfway.bytes_done) > 0 && Number(halfway.bytes_done) < Number(halfway.size));
  await run(stopped, stoppedId, flaky.s, { attempts: SECOND_TRY });
  assert.deepEqual(await outcome(stopped, stoppedId), expected);

  // Short rounds: each round saves one batch and queues the next in the bulk lane.
  const rounds = await setup();
  const roundsId = await start(rounds);
  const st = storage(rounds.bytes);
  const step = async (left: number): Promise<void> => {
    assert.ok(left > 0, "the import never finished");
    await run(rounds, roundsId, st.s, { roundMs: 0 });
    if ((await fileRow(roundsId)).status !== "done") return step(left - 1);
  };
  await step(MAX_ROUNDS);
  assert.deepEqual(await outcome(rounds, roundsId), expected);
  const queued = await q(`select priority from jobs where workspace_id = $1 and kind = 'contacts_import'`, [rounds.ws]);
  assert.ok(queued.every((j) => j.priority === BULK_LANE));
});

test("a batch sent twice is saved once", async () => {
  const s = await setup();
  const id = await start(s);
  const row = [{ email: `a@good-${s.tag}.io`, email_clean: `a@good-${s.tag}.io`, email_class: "work" }];
  const apply = () => one<{ r: { applied: boolean } }>(`select contact_file_apply($1, 0, 1, 10, $2, '{"skipped":1}') r`, [id, JSON.stringify(row)]);
  assert.equal((await apply()).r.applied, true);
  assert.equal((await apply()).r.applied, false);
  const f = await fileRow(id);
  assert.equal(f.rows_done, 1);
  assert.deepEqual(f.counts, { added: 1, created: 1, skipped: 1, disposable: 0, shared: 0, dead: 0, fixed: 0, unread: 0 });
});

test("the last failed try marks the import failed, keeps the history and deletes the parts", async () => {
  const s = await setup();
  const id = await start(s);
  const st = storage(s.bytes, { failOnce: FAILING_PART });
  await failsWith(run(s, id, st.s, { attempts: LAST_TRY }), STORAGE_ERROR);
  const f = await fileRow(id);
  assert.equal(f.status, "failed");
  assert.equal(f.error, STORAGE_ERROR);
  const o = await outcome(s, id);
  assert.equal(o.logs, 1);
  assert.equal(o.rows, FULL_BATCH);
  assert.deepEqual(st.removed, [id]);
  // A job that comes after the end does nothing.
  await run(s, id, storage(s.bytes).s);
  assert.equal((await fileRow(id)).status, "failed");
});

test("a deploy in the middle of an import, even on its last try, puts it back in line and it ends like any other", async () => {
  const s = await setup();
  const id = await start(s);
  const st = storage(s.bytes);
  const handler = contactsImport(rpc, { storage: st.s, dns: fakeDns(`dead-${s.tag}.io`), roundMs: LONG_ROUND_MS });
  const claim = async (attempts: number): Promise<Job> =>
    (await one<Job>(`update jobs set status = 'running', locked_by = 'w', locked_until = now() + interval '5 minutes', attempts = $3 where workspace_id = $1 and key = $2 and status = 'queued' returning *`, [s.ws, id, attempts]));
  // The worker is told to stop while the first batch is being saved.
  const stop = new AbortController();
  const stopping: typeof rpc = async (fn, args) => {
    if (fn === "contact_file_apply") stop.abort();
    return rpc(fn, args);
  };
  const stopped = contactsImport(stopping, { storage: st.s, dns: fakeDns(`dead-${s.tag}.io`), roundMs: LONG_ROUND_MS });
  assert.equal(await runJob(rpc, "w", await claim(LAST_TRY), stopped, undefined, { stop: stop.signal }), "released");
  const halfway = await fileRow(id);
  assert.deepEqual([halfway.status, halfway.rows_done, st.removed.length], ["running", FULL_BATCH, 0]);
  assert.equal(await runJob(rpc, "w", await claim(LAST_TRY), handler), "done");
  const o = await outcome(s, id);
  assert.deepEqual([o.status, o.rows, o.logs], ["done", ROWS, 1]);
  assert.equal(o.members, ROWS - (ROWS / CYCLE) * LEFT_OUT_KINDS);
});
