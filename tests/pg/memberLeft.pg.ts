// Someone who leaves a workspace takes their access with them (260_member_left.sql), on a real database: their mailbox
// and the apps they signed in to go at once, removed or with their account deleted; keys made by hand and everyone
// else's stay; a lead they owned isn't sent to them; a workspace with people in it can still be deleted.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 4 });
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());

const hex = () => randomUUID().replace(/-/g, "").repeat(2);
const working = async (hash: string) => (await q(`select key_id from api_key_check($1)`, [hash])).length === 1;
const mailbox = async (ws: string, user: string) => (await q(`select mailbox_for($1, $2) b`, [ws, user]))[0].b as { email: string } | null;

/** A key an app gets by signing in as this person, the way /api/oauth/token makes it. */
async function signIn(ws: string, user: string, name = "Zapier") {
  const [code, hash] = [hex(), hex()];
  await q(`select oauth_code_add($1, 'zapier', $2, $3, 'https://zapier.com/x', '')`, [code, ws, user]);
  await q(`select oauth_code_use($1, 'zapier')`, [code]);
  await q(`select oauth_key_make($1, $2, 'clr_abcd', $3)`, [code, name, hash]);
  return hash;
}
async function byHand(ws: string, user: string) {
  const hash = hex();
  await q(`insert into api_keys (workspace_id, name, prefix, key_hash, created_by) values ($1, 'Our server', 'clr_abcd', $2, $3)`, [ws, hash, user]);
  return hash;
}
async function setup() {
  const [ws, owner, rep] = [randomUUID(), randomUUID(), randomUUID()];
  await q(`insert into workspaces (id, name) values ($1, 'Acme')`, [ws]);
  for (const [u, role] of [[owner, "owner"], [rep, "member"]]) {
    await q(`insert into auth.users (id, email) values ($1, $2)`, [u, `${u}@t.io`]);
    await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, $3)`, [ws, u, role]);
    await q(`select mailbox_connect($1, $2, 'gmail', $3, 'sealed')`, [ws, u, `${u}@t.io`]);
  }
  return { ws, owner, rep, app: await signIn(ws, rep), hand: await byHand(ws, rep), ownerApp: await signIn(ws, owner) };
}
type S = Awaited<ReturnType<typeof setup>>;

/** Removed by the owner in Settings › Team. */
async function remove(s: S) {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [s.owner, JSON.stringify({ sub: s.owner, role: "authenticated" })]);
    await c.query(`select member_remove($1, $2)`, [s.ws, s.rep]);
    await c.query("commit");
  } finally {
    c.release();
  }
}
async function gone(s: S) {
  assert.equal(await mailbox(s.ws, s.rep), null, "their mailbox");
  assert.equal(await working(s.app), false, "the app they signed in to");
  assert.equal(await working(s.hand), true, "a key made by hand is the owner's to revoke");
  assert.ok(await mailbox(s.ws, s.owner), "the owner's mailbox");
  assert.equal(await working(s.ownerApp), true, "the owner's app");
}

test("removed: their mailbox and apps stop at once, and nobody else's", async () => {
  const s = await setup();
  assert.ok(await mailbox(s.ws, s.rep));
  assert.equal(await working(s.app), true);
  await remove(s);
  await gone(s);
});

test("account deleted: the same", async () => {
  const s = await setup();
  await q(`delete from auth.users where id = $1`, [s.rep]);
  await gone(s);
});

test("a workspace is still deleted with everything in it", async () => {
  const s = await setup();
  await q(`delete from workspaces where id = $1`, [s.ws]);
  assert.equal((await q(`select 1 from mailboxes where workspace_id = $1`, [s.ws])).length, 0);
});

test("a lead they owned isn't sent to them, and is theirs again if they come back", async () => {
  const s = await setup();
  const contact = (await q(`insert into contacts (workspace_id, email, email_clean, owner_user_id) values ($1, 'ada@lead.io', 'ada@lead.io', $2) returning id`, [s.ws, s.rep]))[0].id;
  const wf = (await q(`insert into workflows (workspace_id, name) values ($1, 'Follow up') returning id`, [s.ws]))[0].id;
  const run = (await q(`insert into workflow_runs (workspace_id, workflow_id, contact_id, version, key) values ($1, $2, $3, 1, 'k') returning id`, [s.ws, wf, contact]))[0].id;
  const form = (await q(`insert into forms (workspace_id, name, status) values ($1, 'Demo', 'live') returning id`, [s.ws]))[0].id;
  await q(`insert into form_versions (form_id, workspace_id, version, body) values ($1, $2, 1, '{}')`, [form, s.ws]);
  const sub = (await q(`insert into submissions (workspace_id, form_id, form_version, idem_key, "values", contact_id) values ($1, $2, 1, $3, '{}', $4) returning id`, [s.ws, form, hex().slice(0, 24), contact]))[0].id;
  const owners = async () => [(await q(`select workflow_facts($1)->'owner'->>'id' o`, [run]))[0].o, (await q(`select form_notify_info($1)->'owner'->>'id' o`, [sub]))[0].o];
  assert.deepEqual(await owners(), [s.rep, s.rep]);
  await remove(s);
  assert.deepEqual(await owners(), [null, null]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'member')`, [s.ws, s.rep]);
  assert.deepEqual(await owners(), [s.rep, s.rep]);
});
