// Apps on a real database (supabase/migrations/185_apps.sql, docs/audienceful-gaps-plan.md G1 and G2): setup's picked
// tools are kept once each and in order, odd names are dropped, an outsider can't save them; a request for a tool
// is saved for members only and stops after 20 a day; setup counts the two new steps.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const DAY_LIMIT = 20;
const pool = new pg.Pool({ connectionString: url, max: 4 });
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());

async function as<T>(user: string, sql: string, p: unknown[] = []): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user]);
    return (await c.query(sql, p)).rows[0] as T;
  } finally {
    await c.query(`select set_config('request.jwt.claim.sub', '', false)`);
    c.release();
  }
}

async function setup() {
  const ws = randomUUID();
  const owner = randomUUID();
  const stranger = randomUUID();
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2), ($3, $4)`, [owner, `${owner}@t.io`, stranger, `${stranger}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, owner]);
  return { ws, owner, stranger };
}

test("picked tools are kept once each, in order, without odd names", async () => {
  const s = await setup();
  const r = await as<{ k: string[] }>(s.owner, `select picked_tools_save($1, $2) k`, [s.ws, ["shopify", "stripe", "shopify", "Bad Name", "clerk"]]);
  assert.deepEqual(r.k, ["shopify", "stripe", "clerk"]);
  const [row] = await q(`select picked_tools from workspaces where id = $1`, [s.ws]);
  assert.deepEqual(row.picked_tools, ["shopify", "stripe", "clerk"]);
  await assert.rejects(as(s.stranger, `select picked_tools_save($1, $2)`, [s.ws, ["wix"]]), /Workspace not found/);
});

test("app requests are for members and stop after 20 a day", async () => {
  const s = await setup();
  await assert.rejects(as(s.stranger, `select app_request_save($1, 'Klaviyo', null)`, [s.ws]), /Workspace not found/);
  await assert.rejects(as(s.owner, `select app_request_save($1, '  ', null)`, [s.ws]), /Name the tool/);
  for (const n of Array.from({ length: DAY_LIMIT }, (_, i) => i)) await as(s.owner, `select app_request_save($1, $2, 'sync buyers')`, [s.ws, `Tool ${n}`]);
  await assert.rejects(as(s.owner, `select app_request_save($1, 'One more', null)`, [s.ws]), /a lot of requests/);
  const [c] = await q(`select count(*)::int n from app_requests where workspace_id = $1`, [s.ws]);
  assert.equal(c.n, DAY_LIMIT);
});

test("setup counts the tools and domain steps, each once", async () => {
  const s = await setup();
  for (const step of ["tools", "domain.skip", "tools"]) await as(s.owner, `select setup_step($1, $2, '{}')`, [s.ws, step]);
  const rows = await q(`select action from audit_log where workspace_id = $1 order by action`, [s.ws]);
  assert.deepEqual(rows.map((r) => r.action), ["setup.domain.skip", "setup.tools"]);
  await assert.rejects(as(s.owner, `select setup_step($1, 'billing', '{}')`, [s.ws]), /Unknown setup step/);
});
