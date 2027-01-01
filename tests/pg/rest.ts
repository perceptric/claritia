// The app's own routes on a real database, with no Supabase: a small PostgREST (only what these tests ask of it) that
// supabase-js talks to unchanged, a fake Anthropic, and the "@/" and "server-only" imports Next.js resolves.
import { createHmac, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import http from "node:http";
import { registerHooks } from "node:module";
import type { AddressInfo } from "node:net";
import { pathToFileURL } from "node:url";
import pg from "pg";

const SRC = new URL("../../src/", import.meta.url);
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
    if (spec === "next/server") return next("next/server.js", ctx);
    const base = spec.startsWith("@/") ? new URL(spec.slice(2), SRC) : spec.startsWith(".") && ctx.parentURL?.startsWith(SRC.href) ? new URL(spec, ctx.parentURL) : null;
    if (base && !/\.\w+$/.test(base.pathname))
      for (const end of [".ts", ".tsx", "/index.ts"]) if (existsSync(new URL(base.href + end))) return { url: base.href + end, shortCircuit: true };
    return base && spec.startsWith("@/") ? { url: pathToFileURL(base.pathname).href, shortCircuit: true } : next(spec, ctx);
  },
});

for (const type of [1082, 1114, 1184]) pg.types.setTypeParser(type, (v: string) => v);
const pool = new pg.Pool({ connectionString: process.env.PG_URL, max: 8 });
export const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;

const SECRET = "x".repeat(40);
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
/** A signed-in person's token. */
export function jwt(sub: string) {
  const h = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, role: "authenticated", aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 })}`;
  return `${h}.${createHmac("sha256", SECRET).update(h).digest("base64url")}`;
}

/** Whose token a request carries; null for the server's own key. */
const subOf = (h?: string) => {
  const body = h?.replace("Bearer ", "").split(".")[1];
  return body ? (JSON.parse(Buffer.from(body, "base64url").toString()) as { sub: string }).sub : null;
};

const name = (s: string) => `"${s.replace(/"/g, "")}"`;
/** "pending->>token" or a plain column. */
const col = (s: string) => {
  const [c, key] = s.split("->>");
  return key ? `${name(c!)}->>'${key.replace(/'/g, "")}'` : name(c!);
};
const cols = (s: string | null) => (!s || s === "*" ? "*" : s.split(",").map((c) => col(c.trim())).join(", "));
const OPS: Record<string, string> = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=", ilike: "ilike" };
const NOT_FILTERS = ["select", "order", "limit", "offset", "columns", "on_conflict"];
function where(params: URLSearchParams, vals: unknown[]) {
  const out = [...params].flatMap(([k, v]) => {
    if (NOT_FILTERS.includes(k)) return [];
    const not = v.startsWith("not.");
    const [, op, val] = /^(\w+)\.(.*)$/s.exec(not ? v.slice(4) : v)!;
    let e = `${col(k)} is ${val}`;
    if (op === "in") e = `${col(k)}::text = any($${vals.push(val!.slice(1, -1).split(",").map((x) => x.replace(/^"|"$/g, "")))}::text[])`;
    else if (op !== "is") {
      if (!OPS[op!]) throw new Error(`rest.ts doesn't know ${op}`);
      e = `${col(k)} ${OPS[op!]} $${vals.push(val)}`;
    }
    return [not ? `not (${e})` : e];
  });
  return out.length ? ` where ${out.join(" and ")}` : "";
}
const order = (o: string | null) => (o ? ` order by ${o.split(",").map((x) => { const [k, ...f] = x.split("."); return `${name(k!)} ${f.includes("desc") ? "desc" : "asc"}`; }).join(", ")}` : "");

async function rpc(c: pg.PoolClient, fn: string, body: string) {
  const names = Object.keys(JSON.parse(body || "{}"));
  const p = (await c.query(
    `select p.proretset as many, t.typtype = 'c' as row, p.prorettype = 'void'::regtype as nothing, p.proargnames as names,
       array(select format_type(x, null) from unnest(coalesce(p.proallargtypes, p.proargtypes::oid[])) x) as types
     from pg_proc p join pg_type t on t.oid = p.prorettype
     where p.proname = $1 and p.pronamespace = 'public'::regnamespace and $2::text[] <@ coalesce(p.proargnames, '{}') order by p.pronargs limit 1`,
    [fn, names],
  )).rows[0];
  if (!p) throw Object.assign(new Error(`Could not find the function public.${fn}`), { code: "PGRST202" });
  const call = `${name(fn)}(${names.map((n) => `${name(n)} => x.${name(n)}`).join(", ")})`;
  const from = names.length ? ` from json_to_record($1) as x(${names.map((n) => `${name(n)} ${p.types[p.names.indexOf(n)]}`).join(", ")})` : "";
  const vals = names.length ? [body] : [];
  if (p.many || p.row) {
    const { rows } = await c.query(from ? `select f.*${from}, lateral ${call} f` : `select * from ${call} f`, vals);
    return p.many ? rows : rows[0];
  }
  const { rows } = await c.query(`select to_json(${call}) as v${from}`, vals);
  return p.nothing ? null : rows[0]?.v;
}

async function table(c: pg.PoolClient, method: string, t: string, params: URLSearchParams, body: string) {
  const vals: unknown[] = [];
  const back = ` returning ${cols(params.get("select"))}`;
  if (method === "GET") {
    const w = where(params, vals);
    return (await c.query(`select ${cols(params.get("select"))} from ${name(t)}${w}${order(params.get("order"))}${params.get("limit") ? ` limit ${Number(params.get("limit"))}` : ""}${params.get("offset") ? ` offset ${Number(params.get("offset"))}` : ""}`, vals)).rows;
  }
  if (method === "DELETE") return (await c.query(`delete from ${name(t)}${where(params, vals)}${back}`, vals)).rows;
  const given = JSON.parse(body);
  const rows = Array.isArray(given) ? given : [given];
  const names = Object.keys(rows[0]).map(name);
  if (method === "PATCH") {
    vals.push(JSON.stringify(given));
    return (await c.query(`with x as (select * from json_populate_record(null::${name(t)}, $1)) update ${name(t)} set ${names.map((n) => `${n} = (select ${n} from x)`).join(", ")}${where(params, vals)}${back}`, vals)).rows;
  }
  const conflict = params.get("on_conflict") ?? (await c.query(`select a.attname from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey) where i.indrelid = $1::regclass and i.indisprimary`, [t])).rows.map((r) => r.attname).join(",");
  const upsert = params.has("upsert") ? ` on conflict (${conflict}) do update set ${names.map((n) => `${n} = excluded.${n}`).join(", ")}` : "";
  return (await c.query(`insert into ${name(t)} (${names.join(", ")}) select ${names.join(", ")} from json_populate_recordset(null::${name(t)}, $1)${upsert}${back}`, [JSON.stringify(rows)])).rows;
}

const read = async (req: http.IncomingMessage) => {
  let s = "";
  for await (const c of req) s += c;
  return s;
};
const rest = http.createServer(async (req, res) => {
  const u = new URL(req.url!, "http://x");
  const body = await read(req);
  const prefer = String(req.headers.prefer ?? "");
  if (prefer.includes("merge-duplicates")) u.searchParams.set("upsert", "1");
  const send = (code: number, o?: unknown) => res.writeHead(code, { "content-type": "application/json" }).end(o === undefined ? "" : JSON.stringify(o));
  const c = await pool.connect();
  try {
    await c.query("begin");
    // A signed-in person's token acts as them, with row security, as PostgREST does; the server's key passes it by.
    const sub = subOf(req.headers.authorization);
    if (sub) await c.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true), set_config('role', 'authenticated', true)`, [sub, JSON.stringify({ sub, role: "authenticated" })]);
    const path = u.pathname.replace("/rest/v1/", "");
    if (req.method === "HEAD") {
      const vals: unknown[] = [];
      const [{ n }] = (await c.query(`select count(*)::int n from ${name(path)}${where(u.searchParams, vals)}`, vals)).rows;
      await c.query("commit");
      return void res.writeHead(200, { "content-range": `*/${n}` }).end();
    }
    const out = path.startsWith("rpc/") ? await rpc(c, path.slice(4), body) : await table(c, req.method!, path, u.searchParams.has("upsert") ? new URLSearchParams([...u.searchParams]) : u.searchParams, body);
    await c.query("commit");
    if (path.startsWith("rpc/")) return send(200, out ?? null);
    if (String(req.headers.accept).includes("pgrst.object")) return out.length === 1 ? send(200, out[0]) : send(406, { code: "PGRST116", message: "Not one row", details: `The result contains ${out.length} rows` });
    send(200, req.method === "GET" || prefer.includes("return=representation") ? out : undefined);
  } catch (e) {
    await c.query("rollback").catch(() => undefined);
    send(400, { code: (e as { code?: string }).code ?? "XX", message: (e as Error).message });
  } finally {
    c.release();
  }
});

/** What the fake model answers: a message, or an error status. Tests set it. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Answer = (body: any) => object | Promise<object>;
export const ai: { answer: Answer } = { answer: () => block([say("Hi.")], "end_turn") };
const claude = http.createServer(async (req, res) => {
  const r = (await ai.answer(JSON.parse(await read(req)))) as { status?: number };
  if (r.status) return res.writeHead(r.status, { "content-type": "application/json", "x-should-retry": "false" }).end(JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } }));
  res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(r));
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const block = (content: object[], stop: string): any => ({ id: "m", type: "message", role: "assistant", model: "x", content, stop_reason: stop, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });
export const toolUse = (tool: string, input: unknown) => ({ type: "tool_use", id: `t_${randomUUID().slice(0, 8)}`, name: tool, input });
export const say = (text: string) => ({ type: "text", text, citations: null });

const listen = async (s: http.Server) => {
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
};
/** Starts both and points the app at them. Import the app's modules after this. */
export async function start() {
  Object.assign(process.env, { SUPABASE_URL: await listen(rest), SUPABASE_SECRET_KEY: "service", SUPABASE_PUBLISHABLE_KEY: "public", SUPABASE_JWT_SECRET: SECRET, ANTHROPIC_BASE_URL: await listen(claude), ANTHROPIC_API_KEY: "fake", NO_PROXY: "127.0.0.1" });
}
export async function stop() {
  for (const s of [rest, claude]) {
    s.closeAllConnections();
    s.close();
  }
  await pool.end();
}

/** A workspace with an owner, a running campaign and, when given, its time zone. */
export async function team(tz?: string) {
  const [ws, ana] = [randomUUID(), randomUUID()];
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [ana, `${ana}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, ana]);
  if (tz) await q(`insert into send_settings (workspace_id, timezone) values ($1, $2)`, [ws, tz]);
  const plan = (await q(`insert into campaign_plans (workspace_id, name, status, owner_id) values ($1, 'Launch', 'running', $2) returning id`, [ws, ana]))[0].id as string;
  return { ws, ana, plan };
}
