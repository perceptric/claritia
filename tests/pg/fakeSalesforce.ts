// A fake Salesforce org that keeps its records between calls (docs/salesforce-import-plan.md step 0), and the pieces
// the Salesforce tests share: a workspace, a connected source, people. It answers what the sync uses: queries by time,
// id and email, describe, limits, and Composite creates and updates, with Salesforce's limits (10 changes of type in a
// call, no writes to a converted Lead). `hook` answers or breaks a call before it happens, `after` once it has.
process.env.SECRETS_KEY ||= "test-secrets-key-that-is-long-enough-1234";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { ctxFor } from "../../worker-intel/jobs/ctx.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";
import { seal } from "../../src/lib/seal.ts";
import type { RunOpts } from "../../src/lib/sources/run.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_MAX = 8;
export const pool = new pg.Pool({ connectionString: url, max: POOL_MAX });
// Rows are read by column name in the tests, whatever their shape.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyRow = Record<string, any>;
export const q = async (sql: string, p: unknown[] = []): Promise<AnyRow[]> => (await pool.query(sql, p)).rows;
export const rpc = pgRpc(pool);

const HOUR_MS = 3_600_000;
const OK = 200;
const BAD_REQUEST = 400;
const NOT_FOUND = 404;
const ID_DIGITS = 12;
const MAX_TYPE_CHANGES = 10;
const DAILY_MAX = 100_000;
const DAILY_LEFT = 99_000;
const HOST_LEN = 8;
export const BOX = "Claritia_Do_Not_Sync__c";

/** Sync as the sheet turns it on, sending everyone unless a test says otherwise. */
export const SYNC = { sync: true, direction: "both", objects: { contacts: "both", companies: "in", opportunities: "off" }, push_new: "all", every_min: 5, basis: "legitimate_interest" };

export async function workspace() {
  const ws = randomUUID();
  const owner = randomUUID();
  await q(`insert into workspaces (id, name) values ($1, 'Fern')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [owner, `${owner}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, owner]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'business')`, [ws]);
  return { ws, owner };
}

const sealed = (host: string) => seal(JSON.stringify({ type: "oauth", access: "tok", refresh: "ref", expiresAt: Date.now() + HOUR_MS, extra: { instance_url: `https://${host}.my.salesforce.com` } }));

export async function source(ws: string, settings: object = SYNC): Promise<string> {
  const id = (await q(`insert into sources (workspace_id, kind, name, settings, status, next_run_at) values ($1, 'salesforce', 'Salesforce', $2, 'active', now()) returning id`, [ws, JSON.stringify(settings)]))[0]!.id as string;
  await q(`insert into source_secrets (source_id, sealed) values ($1, $2)`, [id, sealed(`o${ws.slice(0, HOST_LEN)}`)]);
  return id;
}
/** The same org under another address, so nothing read before (its field list) is remembered. */
export const newHost = (ws: string, src: string) => q(`update source_secrets set sealed = $2 where source_id = $1`, [src, sealed(`h${ws.slice(0, HOST_LEN)}`)]);

export async function person(ws: string, email: string, extra: Record<string, unknown> = {}): Promise<string> {
  const v: Record<string, unknown> = { workspace_id: ws, email, email_clean: email, source: "form", ...extra };
  const cols = Object.keys(v);
  return (await q(`insert into contacts (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")}) returning id`, Object.values(v)))[0]!.id as string;
}
export const contact = async (ws: string, email: string) => (await q(`select * from contacts where workspace_id = $1 and email_clean = $2 and deleted_at is null`, [ws, email]))[0];
export const edit = (id: string, values: object) => rpc("contact_update", { p_id: id, p_source: "manual", p_values: values });
export const optOut = (ws: string, email: string, reason = "unsubscribed") => rpc("suppress", { p_ws: ws, p_source: "email", p_rows: [{ email_clean: email, reason }] });
export const blocked = async (ws: string, email: string): Promise<string | null> => (await q(`select reason from suppressions where workspace_id = $1 and email_clean = $2`, [ws, email]))[0]?.reason ?? null;
export const logOf = (src: string) => q(`select direction, action, reason, error, fields, external_id, local_id from sync_log where source_id = $1 order by id`, [src]);

export type Rec = AnyRow & { Id: string };
export type Call = { method: string; path: string; soql: string; records: Rec[] };
type Refusal = { statusCode: string; message: string } | null | undefined;
const PREFIX: Record<string, string> = { Lead: "00Q", Contact: "003", Task: "00T", Account: "001" };
const json = (b: unknown, status = OK) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
// "FROM Lead WHERE" gives Lead. https://regex101.com/?regex=FROM%20(%5Cw%2B)&testString=FROM%20Lead%20WHERE
const FROM = /FROM (\w+)/;
// "SystemModstamp >= 2026-01-01T00:00:00Z ORDER" gives the time. https://regex101.com/?regex=SystemModstamp%20%3E%3D%20(%5CS%2B)
const SINCE = /SystemModstamp >= (\S+)/;
// "WHERE Id IN ('a','b')" gives Id and its values. https://regex101.com/?regex=WHERE%20(Id%7CEmail)%20IN%20%5C((.*%3F)%5C)
const IN = /WHERE (Id|Email) IN \((.*?)\)/;
// "SELECT Id, Email FROM Lead" gives "Id, Email". https://regex101.com/?regex=SELECT%20(.*%3F)%20FROM
const SELECT = /SELECT (.*?) FROM/;

export class Org {
  recs: Rec[] = [];
  calls: Call[] = [];
  /** Custom fields the org has, as describe lists them. */
  fields: { name: string; updateable?: boolean; createable?: boolean }[] = [];
  describeDown = false;
  hook?: (c: Call) => Response | void | Promise<Response | void>;
  after?: (c: Call) => void | Promise<void>;
  refuse?: (type: string, r: Rec, method: string) => Refusal;
  private made = 0;

  add(type: string, r: AnyRow): Rec {
    this.made += 1;
    const x: Rec = { type, Id: PREFIX[type] + String(this.made).padStart(ID_DIGITS, "0"), IsDeleted: false, HasOptedOutOfEmail: false, SystemModstamp: new Date().toISOString(), ...r };
    this.recs.push(x);
    return x;
  }
  of(type: string): Rec[] {
    return this.recs.filter((r) => r.type === type && !r.IsDeleted);
  }
  /** A person's edit in Salesforce. */
  change(r: Rec, v: AnyRow) {
    Object.assign(r, v, { SystemModstamp: new Date().toISOString() });
  }
  writes(method?: string): Rec[] {
    return this.calls.filter((c) => c.path.endsWith("/composite/sobjects") && (!method || c.method === method)).flatMap((c) => c.records);
  }

  fetcher = (async (u: string, init?: RequestInit) => {
    const x = new URL(String(u));
    const c: Call = { method: init?.method ?? "GET", path: x.pathname, soql: x.searchParams.get("q") ?? "", records: init?.body ? ((JSON.parse(String(init.body)) as { records?: Rec[] }).records ?? []) : [] };
    this.calls.push(c);
    const instead = await this.hook?.(c);
    if (instead) return instead;
    const res = this.answer(c);
    await this.after?.(c);
    return res;
  }) as typeof fetch;

  private answer(c: Call): Response {
    if (c.path.endsWith("/limits")) return json({ DailyApiRequests: { Max: DAILY_MAX, Remaining: DAILY_LEFT } });
    if (c.path.includes("/describe")) return this.describeDown ? json([{ message: "describe is off" }], BAD_REQUEST) : json({ fields: this.fields });
    if (c.path.includes("/query")) return this.query(c);
    if (c.path.endsWith("/composite/sobjects")) return this.save(c);
    return json([], NOT_FOUND);
  }

  private query(c: Call): Response {
    const type = FROM.exec(c.soql)?.[1] ?? "";
    const cols = (SELECT.exec(c.soql)?.[1] ?? "").split(", ");
    if (cols.includes(BOX) && !this.fields.some((f) => f.name === BOX)) return json([{ message: `No such column '${BOX}' on entity '${type}'` }], BAD_REQUEST);
    const since = SINCE.exec(c.soql)?.[1]?.replace("Z", "") ?? "";
    const asked = IN.exec(c.soql);
    const values = new Set((asked?.[2] ?? "").split(",").map((v) => v.slice(1, -1)));
    const newestFirst = c.soql.includes("SystemModstamp DESC");
    const records = this.recs
      .filter((r) => r.type === type && (c.path.includes("queryAll") || !r.IsDeleted) && r.SystemModstamp >= since)
      .filter((r) => !asked || values.has(asked[1] === "Email" ? String(r.Email).toLowerCase() : r.Id))
      .filter((r) => !c.soql.includes("IsConverted = false") || !r.IsConverted)
      .sort((a, b) => (a.SystemModstamp < b.SystemModstamp ? -1 : 1) * (newestFirst ? -1 : 1));
    // Only the columns asked for come back, like the real one.
    const plain = cols.filter((k) => !k.includes("."));
    const shown = (r: Rec) => Object.fromEntries(plain.map((k) => [k, r[k] ?? (k === BOX ? false : null)]));
    return json({ done: true, records: records.map((r) => ({ Account: r.Account, ...shown(r) })) });
  }

  private save(c: Call): Response {
    const types = c.records.map((r) => (r.attributes as { type: string }).type);
    if (types.filter((t, i) => t !== types[i - 1]).length > MAX_TYPE_CHANGES) return json([{ message: "Cannot have more than 10 chunks in a single operation." }], BAD_REQUEST);
    return json(c.records.map((r, i) => this.saveOne(c.method, types[i]!, r)));
  }

  private saveOne(method: string, type: string, r: Rec) {
    const no = (statusCode: string, message: string) => ({ success: false, errors: [{ statusCode, message }] });
    const why = this.refuse?.(type, r, method);
    if (why) return no(why.statusCode, why.message);
    const { attributes, id, ...v } = r;
    if (method === "POST") return { success: true, id: this.add((attributes as { type: string }).type, v).Id, errors: [] };
    const at = this.recs.find((y) => y.Id === id);
    if (!at || at.IsDeleted) return no("ENTITY_IS_DELETED", "entity is deleted");
    if (at.IsConverted) return no("CANNOT_UPDATE_CONVERTED_LEAD", "cannot reference converted lead");
    this.change(at, v);
    return { success: true, id, errors: [] };
  }
}

export const opts = (o: Org): RunOpts => ({ rpc, clean: (ws) => ctxFor(pool, ws), fetcher: o.fetcher, sleep: async () => {}, local: true });
