// Emails › Workflows on a real database (supabase/migrations/218_email_workflows.sql; docs/email-workflows-plan.md):
// workflows and one-time sends can be renamed, copied and filed in folders. The meeting workflows went with Scheduling.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_SIZE = 6;
const pool = new pg.Pool({ connectionString: url, max: POOL_SIZE });
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());

/** Fails unless the call is refused with an error whose message holds these words. */
async function refused(call: Promise<unknown>, words: string) {
  await assert.rejects(call, (e: Error) => e.message.includes(words));
}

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
  return { ws, host };
}

test("workflows rename and copy", async () => {
  const w = await workspace();
  const folder = (await q(`insert into workflow_folders (workspace_id, name, position) values ($1, 'Onboarding', 5) returning id`, [w.ws]))[0].id as string;
  const wf = (await q(`insert into workflows (workspace_id, name, draft, folder_id) values ($1, 'Welcome series', '{"steps":[]}', $2) returning id`, [w.ws, folder]))[0].id as string;
  await as(w.host, (x) => x(`select workflow_rename($1, 'Welcome')`, [wf]));
  assert.equal((await q(`select name from workflows where id = $1`, [wf]))[0].name, "Welcome");
  await refused(as(w.host, (x) => x(`select workflow_rename($1, '  ')`, [wf])), "Name the workflow");
  const copy = (await as(w.host, (x) => x(`select workflow_duplicate($1) r`, [wf])))[0]!.r as string;
  const row = (await q(`select name, status, folder_id, live_version from workflows where id = $1`, [copy]))[0];
  assert.deepEqual([row.name, row.status, row.folder_id, row.live_version], ["Welcome copy", "draft", folder, null]);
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
});
