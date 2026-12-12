import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hashKey, keyFromHeader } from "./apiKeys.ts";
import { serviceClient } from "./serviceClient.ts";
import { publicMessage } from "./http.ts";

/**
 * Who calls: a key's server client and workspace. `userId` is set when a signed-in person calls through Ask Tia (the
 * agent bar, docs/audienceful-gaps-plan.md G10): tools then act for that person, with their role, in place of the
 * key's maker.
 */
export type ApiCaller = { sb: SupabaseClient; keyId: string; workspaceId: string; userId?: string };

/**
 * Check a request carries a working API key. Returns a server client and the key's workspace; every query a route
 * makes with it must filter by that workspace. Or a Response to send back.
 */
export async function requireKey(request: Request): Promise<ApiCaller | { denied: Response }> {
  const deny = (error: string, status: number) => ({ denied: Response.json({ error }, { status }) });
  const key = keyFromHeader(request.headers.get("authorization"));
  if (!key) return deny("Send an API key as 'Authorization: Bearer clr_...'. Make one in Settings.", 401);
  const sb = serviceClient();
  if (!sb) return deny("The server is not set up for API keys.", 500);
  const hash = hashKey(key);
  const hit = keys.get(hash);
  if (hit && hit.until > Date.now()) return { sb, keyId: hit.keyId, workspaceId: hit.workspaceId };
  const { data, error } = await sb.rpc("api_key_auth", { p_hash: hash });
  if (error) return deny(error.message, 500);
  const row = (data as { key_id: string; workspace_id: string }[] | null)?.[0];
  if (!row) {
    keys.delete(hash);
    return deny("This API key is wrong or was revoked.", 401);
  }
  if (keys.size >= 2000) keys.delete(keys.keys().next().value!);
  keys.set(hash, { keyId: row.key_id, workspaceId: row.workspace_id, until: Date.now() + KEY_TTL_MS });
  return { sb, keyId: row.key_id, workspaceId: row.workspace_id };
}

// A working key's workspace, kept a minute by its hash so a script's calls don't each look it up. A revoked key
// stops within that minute (or at once when this process revokes it: forgetKey). Wrong keys are never kept.
const KEY_TTL_MS = 60_000;
const keys = new Map<string, { keyId: string; workspaceId: string; until: number }>();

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
    return { error: projects.length ? `Pick a project: ${projects.map((p) => p.name).join(", ")}.` : "This workspace has no projects yet.", status: 400 };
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
