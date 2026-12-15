// API keys and soft bounces on a real database (199_transactional_v2.sql). Kept from the Transactional tests when
// Transactional was removed: an expired key reads as expired and no longer signs in, unknown scopes are refused, and
// the daily job deletes old keys; three soft bounces in a row block the address. The messages are made with
// transactional_send_v2, which 199 keeps in the database.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_MAX = 8;
const SHORT_ID = 8;
const pool = new pg.Pool({ connectionString: url, max: POOL_MAX });
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
const one = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await q(sql, p))[0] as T;
after(() => pool.end());

async function setup() {
  const ws = randomUUID();
  const owner = randomUUID();
  const dom = `t${ws.slice(0, SHORT_ID)}.acme.com`;
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'pro')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [owner, `owner-${ws.slice(0, SHORT_ID)}@team.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, owner]);
  await q(`insert into sending_domains (workspace_id, domain, mail_from, tracking_host, status) values ($1, $2, $3, $4, 'verified')`, [ws, dom, `bounce.${dom}`, `t.${dom}`]);
  await q(`insert into send_settings (workspace_id, from_name, from_email, address, quiet_start, quiet_end) values ($1, 'Juniper', $2, '14 Elm St', 0, 0)`, [ws, `hi@${dom}`]);
  const email = (
    await one<{ id: string }>(
      `insert into emails (workspace_id, name, kind, subject, html, text, status, marketing, slug, built_rev) values ($1, 'Receipt', 'transactional', 'Order {{order}}', '<html><body><p>Total for {{order}}</p></body></html>', 'Total for {{order}}', 'draft', false, 'receipt', 0) returning id`,
      [ws],
    )
  ).id;
  return { ws, email };
}
type S = Awaited<ReturnType<typeof setup>>;
type R = { id: string };
async function v2(s: S, to: string, key: string): Promise<R> {
  const r = await pool.query(`select transactional_send_v2($1, $2, $3, $4, $5, null, $6, $7) r`, [s.ws, s.email, to, { order: "1042" }, key, {}, null]);
  return r.rows[0].r as R;
}

test("an expired key reads as expired and no longer signs in; scopes outside the list are refused", async () => {
  const s = await setup();
  const hash = randomUUID().replace(/-/g, "").padEnd(64, "0");
  await q(`insert into api_keys (workspace_id, name, prefix, key_hash, scopes, expires_at) values ($1, 'Old', 'clr_ab12', $2, '{emails:send}', now() - interval '1 day')`, [s.ws, hash]);
  const k = await one<{ expired: boolean; scopes: string[]; plan: string; legacy_422: boolean }>(`select * from api_key_check($1)`, [hash]);
  assert.deepEqual([k.expired, k.scopes, k.plan, k.legacy_422], [true, ["emails:send"], "pro", false]);
  assert.equal((await q(`select * from api_key_auth($1)`, [hash])).length, 0);
  await assert.rejects(q(`insert into api_keys (workspace_id, name, prefix, key_hash, scopes) values ($1, 'Bad', 'clr_x', $2, '{emails:delete}')`, [s.ws, hash.replace(/0/g, "1")]), /api_keys_scopes_check/);
  // The daily job deletes keys 30 days after they expire.
  await q(`update api_keys set expires_at = now() - interval '31 days' where key_hash = $1`, [hash]);
  await q(`select transactional_daily()`);
  assert.equal((await q(`select 1 from api_keys where key_hash = $1`, [hash])).length, 0);
});

test("three soft bounces in a row within 7 days block the address", async () => {
  const s = await setup();
  const ids = await ["s1", "s2", "s3"].reduce<Promise<string[]>>(async (prev, k) => [...(await prev), (await v2(s, "soft@example.com", k)).id], Promise.resolve([]));
  await q(`update email_messages set status = 'sent', sent_at = now() where id = any($1)`, [ids]);
  await q(`update email_messages set bounced = 'soft' where id = any($1)`, [ids.slice(0, 2)]);
  assert.equal((await q(`select 1 from suppressions where workspace_id = $1`, [s.ws])).length, 0);
  await q(`update email_messages set bounced = 'soft' where id = $1`, [ids[2]]);
  assert.equal((await one<{ reason: string }>(`select reason from suppressions where workspace_id = $1 and email_clean = 'soft@example.com'`, [s.ws])).reason, "bounced");
});
