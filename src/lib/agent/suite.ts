// Capybaroar (social posts) and Arrowsterr (blog posts and SEO), called through their MCP servers with the key the
// team saved in Apps (docs/tia-campaigns-plan.md Part 3). Both take `Authorization: Bearer <key>` at /api/mcp.
// A server that wants a session first (Mcp-Session-Id) gets the MCP handshake, then the call again.

import type { SupabaseClient } from "@supabase/supabase-js";
import { unseal } from "../seal.ts";
import { dbError, UserError } from "../errors.ts";

export type SuiteApp = "capybaroar" | "arrowsterr";
/** What people and Tia call each app. Capybaroar is built in (white label), so its name never shows. */
export const SUITE_LABEL: Record<SuiteApp, string> = { capybaroar: "Social accounts", arrowsterr: "Arrowsterr" };
/** Where the team connects each app: social accounts on their own page, Arrowsterr in Apps. */
export const SUITE_CONNECT: Record<SuiteApp, string> = {
  capybaroar: "Connect your social accounts in Campaigns › Social accounts",
  arrowsterr: "Connect Arrowsterr in Apps",
};
const DEFAULT_BASE: Record<SuiteApp, string> = { capybaroar: "https://app.capybaroar.com", arrowsterr: "https://app.arrowsterr.com" };
const ENV_BASE: Record<SuiteApp, string> = { capybaroar: "CAPYBAROAR_URL", arrowsterr: "ARROWSTERR_URL" };
const PROTOCOL = "2025-06-18";
const TIMEOUT_MS = 30_000;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const MAX_TEXT = 20_000;

const dropSlashes = (s: string) => {
  let out = s;
  while (out.endsWith("/")) out = out.slice(0, -1);
  return out;
};
/** The app's address: CAPYBAROAR_URL or ARROWSTERR_URL on this server, or its public app. */
export const suiteBase = (app: SuiteApp) => dropSlashes(process.env[ENV_BASE[app]]?.trim() ?? "") || DEFAULT_BASE[app];

export type SuiteResult = { text: string; json: unknown; isError: boolean };
type Fetcher = typeof fetch;
type Rpc = { jsonrpc: "2.0"; id?: number; method: string; params?: unknown };

/** Reads a JSON-RPC answer that came as JSON or as a stream of `data:` lines. */
export function readRpc(body: string, contentType: string): { result?: { content?: { type: string; text?: string }[]; isError?: boolean }; error?: { message?: string } } | null {
  const parse = (s: string) => {
    try {
      return JSON.parse(s);
    } catch {
      return null;
    }
  };
  if (!contentType.includes("text/event-stream")) return parse(body);
  const events = body
    .split("\n")
    .filter((l) => l.startsWith("data:"))
    .map((l) => parse(l.slice("data:".length).trim()))
    .filter((m) => m && (m.result || m.error));
  return events.at(-1) ?? null;
}

const textOf = (r: NonNullable<ReturnType<typeof readRpc>>["result"]) =>
  (r?.content ?? [])
    .filter((c) => c.type === "text")
    .map((c) => c.text ?? "")
    .join("\n");
const jsonOf = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

async function post(base: string, key: string, msg: Rpc, session: string | null, fetcher: Fetcher): Promise<Response> {
  return fetcher(`${base}/api/mcp`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "user-agent": "Claritia",
      "mcp-protocol-version": PROTOCOL,
      ...(session ? { "mcp-session-id": session } : {}),
    },
    body: JSON.stringify(msg),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

/** The MCP handshake, for servers that keep a session. Returns the session id, or null when there's none. */
async function handshake(base: string, key: string, fetcher: Fetcher): Promise<string | null> {
  const res = await post(base, key, { jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: "Claritia", version: "1" } } }, null, fetcher);
  const session = res.headers.get("mcp-session-id");
  await res.text();
  if (session) await (await post(base, key, { jsonrpc: "2.0", method: "notifications/initialized" }, session, fetcher)).text();
  return session;
}

/** One tool call on the app's MCP server. Throws a plain line when the key or the server fails. */
export async function suiteCall(app: SuiteApp, key: string, name: string, args: Record<string, unknown>, o: { fetcher?: Fetcher; base?: string } = {}): Promise<SuiteResult> {
  const fetcher = o.fetcher ?? fetch;
  const base = o.base ?? suiteBase(app);
  const call: Rpc = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } };
  let res = await post(base, key, call, null, fetcher);
  if (res.status === HTTP_BAD_REQUEST || res.status === HTTP_NOT_FOUND) {
    // A server that keeps sessions refuses a call without one: shake hands, then call again.
    await res.text();
    const session = await handshake(base, key, fetcher);
    res = await post(base, key, call, session, fetcher);
  }
  if (res.status === HTTP_UNAUTHORIZED || res.status === HTTP_FORBIDDEN) throw new UserError(`${SUITE_LABEL[app]} turned down the key. ${SUITE_CONNECT[app]} again.`);
  const body = await res.text();
  if (!res.ok) throw new UserError(`${SUITE_LABEL[app]} didn't answer (${res.status}). Try again in a minute.`);
  const msg = readRpc(body, res.headers.get("content-type") ?? "");
  if (!msg) throw new UserError(`${SUITE_LABEL[app]} sent an answer Claritia couldn't read.`);
  if (msg.error) return { text: (msg.error.message ?? "It failed.").slice(0, MAX_TEXT), json: null, isError: true };
  const text = textOf(msg.result).slice(0, MAX_TEXT);
  return { text, json: jsonOf(text), isError: msg.result?.isError === true };
}

/** The key the team saved for the app in Apps, or null when it isn't connected. */
export async function suiteKey(db: SupabaseClient, ws: string, app: SuiteApp): Promise<string | null> {
  const { data, error } = await db.from("sources").select("id, status").eq("workspace_id", ws).eq("kind", app).maybeSingle();
  if (error) throw dbError(error);
  const src = data as { id: string; status: string } | null;
  if (!src || src.status === "disconnected") return null;
  const sec = await db.from("source_secrets").select("sealed").eq("source_id", src.id).maybeSingle();
  if (sec.error) throw dbError(sec.error);
  const sealed = (sec.data as { sealed: string } | null)?.sealed;
  if (!sealed) return null;
  const creds = JSON.parse(unseal(sealed)) as { values?: Record<string, string> };
  return creds.values?.api_key || null;
}

/** Which of the two apps the workspace has connected. */
export async function suiteConnected(db: SupabaseClient, ws: string): Promise<SuiteApp[]> {
  const { data, error } = await db.from("sources").select("kind").eq("workspace_id", ws).in("kind", ["capybaroar", "arrowsterr"]).neq("status", "disconnected");
  if (error) throw dbError(error);
  return ((data ?? []) as { kind: SuiteApp }[]).map((r) => r.kind);
}
