// What the app makes by itself is made once when two tabs open together (239_made_once.sql): a person's first workspace,
// Campaigns' ready-made views, and the Meetings folder. The first call is held open, so both always overlap.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import pg from "pg";
import { uuid7 } from "./ids.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 12 });
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());

const TAG = uuid7().slice(-8);
const user = async (name: string) => {
  const id = uuid7();
  await q(`insert into auth.users (id, email) values ($1, $2)`, [id, `${name}-${TAG}@acme.com`]);
  return id;
};
/** A connection signed in as this person, inside a transaction. */
async function open(u: string) {
  const c = await pool.connect();
  await c.query("begin");
  await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [u]);
  return c;
}
const once = async <T>(u: string, sql: string, p: unknown[] = []): Promise<T> => {
  const c = await open(u);
  try {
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
/** Runs the same call from two tabs, the second while the first is still going. Answers both results. */
async function together<T>(u: string, sql: string, p: unknown[] = []): Promise<[T, T]> {
  const [a, b] = [await open(u), await open(u)];
  try {
    const first = (await a.query(sql, p)).rows[0] as T;
    const pid = (await b.query("select pg_backend_pid() pid")).rows[0].pid as number;
    const second = b.query(sql, p);
    // Until the second one waits for the first, or is already through (which is the bug).
    for (let i = 0; i < 100; i++) {
      const [s] = await q("select state, wait_event_type from pg_stat_activity where pid = $1", [pid]);
      if (s.wait_event_type === "Lock" || s.state === "idle in transaction") break;
      await new Promise((r) => setTimeout(r, 10));
    }
    await a.query("commit");
    const two = (await second).rows[0] as T;
    await b.query("commit");
    return [first, two];
  } finally {
    a.release();
    b.release();
  }
}
const mine = (u: string) => q("select w.id, w.name from workspace_members m join workspaces w on w.id = m.workspace_id where m.user_id = $1", [u]);
type Start = { s: { workspace: { id: string }; workspaces: unknown[] } };

test("two tabs signing in together open the same new workspace", async () => {
  const u = await user("vincent");
  const [a, b] = await together<Start>(u, "select app_start(null) s");
  assert.equal(a.s.workspace.id, b.s.workspace.id);
  assert.equal(b.s.workspaces.length, 1);
  assert.equal((await mine(u)).length, 1);
});

test("ten at once, for ten people, make one each", async () => {
  const people = await Promise.all(Array.from({ length: 10 }, (_, i) => user(`burst${i}`)));
  for (const u of people) await Promise.all(Array.from({ length: 10 }, () => once(u, "select app_start(null) s")));
  for (const u of people) assert.equal((await mine(u)).length, 1);
});

test("someone who left their first workspace gets a new one, once", async () => {
  const u = await user("leaver");
  const { s } = await once<Start>(u, "select app_start(null) s");
  await q("delete from workspace_members where user_id = $1", [u]);
  const [a, b] = await together<Start>(u, "select app_start(null) s");
  assert.equal(a.s.workspace.id, b.s.workspace.id);
  assert.notEqual(a.s.workspace.id, s.workspace.id);
  assert.equal((await mine(u)).length, 1);
  assert.equal((await q("select 1 from workspaces where id = $1", [s.workspace.id])).length, 1, "the old one stays for whoever is in it");
});

test("an invited person joins that workspace and gets none of their own, from two tabs too", async () => {
  const owner = await user("owner");
  const { s } = await once<Start>(owner, "select app_start(null) s");
  const u = await user("guest");
  await q("insert into invites (workspace_id, email, invited_by) values ($1, $2, $3)", [s.workspace.id, `guest-${TAG}@acme.com`, owner]);
  const [a, b] = await together<Start>(u, "select app_start(null) s");
  assert.deepEqual([a.s.workspace.id, b.s.workspace.id], [s.workspace.id, s.workspace.id]);
  assert.equal((await mine(u)).length, 1);
});

test("Campaigns' ready-made views and the Meetings folder are made once", async () => {
  const u = await user("views");
  const ws = (await once<Start>(u, "select app_start(null) s")).s.workspace.id;
  await together(u, "select campaign_views_seed($1, 'home') s", [ws]);
  assert.equal((await q("select 1 from campaign_views where workspace_id = $1 and scope = 'home'", [ws])).length, 3);
  const [a, b] = await together<{ id: string }>(u, "select meeting_folder($1) id", [ws]);
  assert.equal(a.id, b.id);
  assert.equal((await q("select 1 from workflow_folders where workspace_id = $1 and name = 'Meetings'", [ws])).length, 1);
});
