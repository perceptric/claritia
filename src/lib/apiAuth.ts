import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hashKey, isScope, keyFromHeader, type Scope } from "./apiKeys.ts";
import { apiError, ERROR_STATUS, type ApiErrorType } from "./api/errors.ts";
import { serviceClient } from "./serviceClient.ts";
import { publicMessage } from "./http.ts";

/**
 * Who calls: a key's server client and workspace. `userId` is set when a signed-in person calls through Ask Tia (the
 * agent bar, docs/audienceful-gaps-plan.md G10): tools then act for that person, with their role, in place of the
 * key's maker. `scopes` null (or left out) is full access; `test` marks a test key (T6); `legacy422` marks a key made
 * before 199, which still gets 422 for a blocked address (T1).
 */
export type ApiCaller = {
  sb: SupabaseClient;
  keyId: string;
  workspaceId: string;
  userId?: string;
  scopes?: Scope[] | null;
  test?: boolean;
  legacy422?: boolean;
  /** The one domain it may send from, when it's kept to one (253). */
  fromDomain?: string | null;
  plan?: string;
  keyName?: string;
  keyPrefix?: string;
  /** The campaign Tia is working on, when she is (pieceLink.ts). */
  campaignId?: string;
  /** The signed-in person in a chat with Tia: their own connection, so row security decides what her people and records
   * tools reach (docs/tia-data-plan.md). Never set for a key or a background task. */
  person?: { sb: SupabaseClient; role: string };
  /** The zone Tia reads and says times in (teamTime.ts). */
  zone?: string;
};

/** How a refusal reads: the old `{ error }` (the default, for older routes and CLIs) or the v1 error shape (T1). */
export type KeyOpts = { shape?: "v2"; requestId?: string };

type KeyRow = {
  key_id: string;
  workspace_id: string;
  name: string;
  prefix: string;
  scopes: string[] | null;
  expired: boolean;
  test: boolean;
  legacy_422: boolean;
  from_domain?: string | null;
  plan: string;
};
type Kept = Omit<ApiCaller, "sb"> & { until: number; expired: boolean };

const callerOf = (sb: SupabaseClient, k: Kept): ApiCaller => ({
  sb,
  keyId: k.keyId,
  workspaceId: k.workspaceId,
  scopes: k.scopes ?? null,
  test: k.test ?? false,
  legacy422: k.legacy422 ?? false,
  fromDomain: k.fromDomain ?? null,
  plan: k.plan,
  keyName: k.keyName,
  keyPrefix: k.keyPrefix,
});

/**
 * Check a request carries a working API key. Returns a server client and the key's workspace; every query a route
 * makes with it must filter by that workspace. Or a Response to send back: 401 for a missing, wrong, revoked or
 * expired key (`key_expired`).
 */
export async function requireKey(request: Request, o: KeyOpts = {}): Promise<ApiCaller | { denied: Response }> {
  const deny = (type: ApiErrorType, code: string, error: string) =>
    o.shape === "v2"
      ? { denied: apiError(type, code, error, { requestId: o.requestId }) }
      : { denied: Response.json({ error }, { status: ERROR_STATUS[type] }) };
  const key = keyFromHeader(request.headers.get("authorization"));
  if (!key) return deny("authentication_error", "missing_key", "Send an API key as 'Authorization: Bearer clr_...'. Create one in Settings.");
  const sb = serviceClient();
  if (!sb) return deny("api_error", "not_configured", "The server is not set up for API keys.");
  const hash = hashKey(key);
  let kept = keys.get(hash);
  if (!kept || kept.until <= Date.now()) {
    const { data, error } = await sb.rpc("api_key_check", { p_hash: hash });
    if (error) return deny("api_error", "internal_error", publicMessage(error));
    const row = (data as KeyRow[] | null)?.[0];
    if (!row) {
      keys.delete(hash);
      return deny("authentication_error", "invalid_key", "This API key is invalid or was revoked.");
    }
    if (keys.size >= MAX_KEPT) keys.delete(keys.keys().next().value!);
    kept = {
      keyId: row.key_id,
      workspaceId: row.workspace_id,
      scopes: row.scopes?.filter(isScope) ?? null,
      test: row.test,
      legacy422: row.legacy_422,
      fromDomain: row.from_domain ?? null,
      plan: row.plan,
      keyName: row.name,
      keyPrefix: row.prefix,
      expired: row.expired,
      until: Date.now() + KEY_TTL_MS,
    };
    keys.set(hash, kept);
  }
  if (kept.expired) return deny("authentication_error", "key_expired", "This API key has expired. Create a new one in Settings.");
  return callerOf(sb, kept);
}

/**
 * Why this key can't go on, or null when it can. With a scope: the key lacks it. Without one (forms, answers, tests,
 * campaigns: nothing a scope covers): only a key with full access can, and a test key only reads (`write` false).
 */
export function keyRefusal(caller: Pick<ApiCaller, "scopes" | "test">, scope: Scope | undefined, write = false): string | null {
  if (scope) return !caller.scopes || caller.scopes.includes(scope) ? null : `This key can't do that. It needs the ${scope} scope.`;
  if (caller.scopes) return "This key can't do that. It needs a key with full access.";
  return caller.test && write ? "A test key can't change anything here. Use a live key." : null;
}

/** requireKey for a route no scope covers: see keyRefusal. Anything but a GET is a change. */
export async function requireFullKey(request: Request): Promise<ApiCaller | { denied: Response }> {
  const c = await requireKey(request);
  if ("denied" in c) return c;
  const no = keyRefusal(c, undefined, request.method !== "GET");
  return no ? { denied: Response.json({ error: no }, { status: ERROR_STATUS.permission_error }) } : c;
}

/**
 * A 403 `permission_denied` when the key lacks `scope`, or null when it may go on. A key with no scopes (every key
 * made before 199, and Ask Tia) has full access. `write` doesn't include `read`.
 */
export function requireScope(caller: ApiCaller, scope: Scope, o: KeyOpts = {}): Response | null {
  const message = keyRefusal(caller, scope);
  if (!message) return null;
  return o.shape === "v2"
    ? apiError("permission_error", "permission_denied", message, { requestId: o.requestId, errors: [{ field: "scope", message: scope }] })
    : Response.json({ error: message }, { status: ERROR_STATUS.permission_error });
}

// A working key, kept a minute by its hash so a script's calls don't each look it up. A revoked key stops within that
// minute (or at once when this process revokes it: forgetKey). Wrong keys are never kept; an expired one is, so it
// keeps answering key_expired without a read.
const KEY_TTL_MS = 60_000;
const MAX_KEPT = 2000;
const keys = new Map<string, Kept>();

/** Drop kept keys: one by its id, or all. */
export function forgetKey(keyId?: string) {
  if (!keyId) return keys.clear();
  for (const [h, v] of keys) if (v.keyId === keyId) keys.delete(h);
}

export type ApiProject = { id: string; name: string };
export type Problem = { error: string; status: number };

/** A project of the caller's workspace, by id or name. With no ref, the workspace's only project. */
export async function resolveProject(caller: ApiCaller, ref: unknown): Promise<ApiProject | Problem> {
  const { data, error } = await caller.sb.from("projects").select("id, name").eq("workspace_id", caller.workspaceId).order("created_at");
  if (error) return { error: publicMessage(error), status: 500 };
  const projects = (data ?? []) as ApiProject[];
  if (ref === undefined || ref === null || ref === "") {
    if (projects.length === 1) return projects[0]!;
    return { error: projects.length ? `Select a project: ${projects.map((p) => p.name).join(", ")}.` : "This workspace has no projects yet.", status: 400 };
  }
  if (typeof ref !== "string") return { error: "The project must be an id or a name.", status: 400 };
  const want = ref.trim().toLowerCase();
  const found = projects.find((p) => p.id === ref.trim()) ?? projects.find((p) => p.name.toLowerCase() === want);
  return found ?? { error: `Project ${ref} not found.`, status: 404 };
}

/** The same, as a Response to send back when it isn't found. */
export async function findProject(caller: ApiCaller, ref: unknown): Promise<ApiProject | { denied: Response }> {
  const p = await resolveProject(caller, ref);
  return "error" in p ? { denied: Response.json({ error: p.error }, { status: p.status }) } : p;
}
