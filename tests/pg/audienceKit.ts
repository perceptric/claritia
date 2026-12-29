// What the audience tests share: a workspace that can send, people imported the way the app does, and a draft sent to a
// rule, so a test can ask who a campaign would reach and why someone is held back.
process.env.SECRETS_KEY ||= "test-secrets-key-that-is-long-enough-1234";
import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import { cleanPeople, type FieldType } from "../../src/lib/emails/people.ts";
import { seal } from "../../src/lib/seal.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_MAX = 6;
const TAG_LEN = 8;
export const pool = new pg.Pool({ connectionString: url, max: POOL_MAX });
export const rpc = pgRpc(pool);
// Rows are read by column name in the tests, whatever their shape.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRow = Record<string, any>;
export const q = async (sql: string, p: unknown[] = []): Promise<AnyRow[]> => (await pool.query(sql, p)).rows;

/** One value, asked as a signed-in member. */
export async function as<T = string>(user: string, sql: string, p: unknown[] = []): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);
    await c.query("set local role authenticated");
    const r = (await c.query(sql, p)).rows[0] as { v: T };
    await c.query("commit");
    return r?.v;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}

export type Space = { ws: string; owner: string; tag: string };
export async function space(): Promise<Space> {
  const [ws, owner] = [randomUUID(), randomUUID()];
  const tag = ws.slice(0, TAG_LEN);
  const domain = `w${tag}.acme.com`;
  await q(`insert into workspaces (id, name) values ($1, 'Fern')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [owner, `${owner}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, owner]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'pro')`, [ws]);
  await q(`insert into sending_domains (workspace_id, domain, mail_from, tracking_host, status) values ($1, $2, $3, $4, 'verified')`, [ws, domain, `bounce.${domain}`, `t.${domain}`]);
  await q(`insert into send_settings (workspace_id, from_name, from_email, address, quiet_start, quiet_end) values ($1, 'A', $2, '14 Elm St', 0, 0)`, [ws, `news@${domain}`]);
  return { ws, owner, tag };
}

/** People imported with a yes, cleaned as the import cleans them. */
export const bring = (s: Space, rows: object[], types: FieldType[] = []) =>
  rpc("contacts_upsert", { p_ws: s.ws, p_source: "import", p_rows: cleanPeople(rows, types).rows.map((r) => ({ ...r, basis: "opt_in" })) });
export const idOf = async (s: Space, clean: string) => (await q(`select id from contacts where workspace_id = $1 and email_clean = $2 and deleted_at is null`, [s.ws, clean]))[0]?.id as string;
export const optOut = (s: Space, email: string, reason = "unsubscribed") => rpc("suppress", { p_ws: s.ws, p_source: "unsubscribe", p_rows: [{ email_clean: email, reason }] });

export const draft = async (s: Space, rule: unknown = null) =>
  (await q(`insert into emails (workspace_id, name, kind, subject, html, text, status, setup) values ($1, 'Spring', 'broadcast', '', '', '', 'draft', $2) returning id`, [s.ws, JSON.stringify({ rule })]))[0]!.id as string;
export const send = async (s: Space, email: string, rule: unknown = null) =>
  (await q(`select email_campaign_send($1, $2, $3, $4) r`, [s.ws, s.owner, email, { subject: "x", preheader: "", html: "<p>hi</p>", text: "hi", links: [], rule }]))[0]!.r;
/** Who a campaign to everyone would really reach: queued, and let through by the check at sending. */
export async function reached(s: Space, rule: unknown = null): Promise<string[]> {
  const e = await draft(s);
  await send(s, e, rule);
  return (await q(`select to_email from email_messages where email_id = $1 and email_guard(id) is null order by 1`, [e])).map((r) => r.to_email as string);
}

/** A connected app with a key. */
export async function app(s: Space, kind: string): Promise<string> {
  const id = (await q(`insert into sources (workspace_id, kind, name) values ($1, $2, $2) returning id`, [s.ws, kind]))[0]!.id as string;
  const hook = seal(JSON.stringify({ token: randomBytes(TAG_LEN).toString("hex"), secret: null }));
  await q(`insert into source_secrets (source_id, sealed, hook_sealed) values ($1, $2, $3)`, [id, seal(JSON.stringify({ type: "key", values: { api_key: "k123-us21" } })), hook]);
  return id;
}
