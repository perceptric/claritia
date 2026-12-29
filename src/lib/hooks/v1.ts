import "server-only";
import { requireFullKey, requireKey, requireScope, type ApiCaller } from "../apiAuth.ts";
import type { Scope } from "../apiScopes.ts";
import { allowed } from "../forms/server.ts";
import { viaOfKeyName, type Via } from "./api.ts";

// The Forms API's door (docs/integrations-plan.md, Next step 1): a working API key, 120 calls a minute per key, and
// the app the key belongs to (a key made by signing in to Zapier is named "Zapier").

export type FormsCaller = ApiCaller & { via: Via };

const names = new Map<string, { via: Via; until: number }>();

/** `need` is the scope the route takes, "any" when every working key may call it, or nothing: full access only. */
export async function formsCaller(request: Request, need?: Scope | "any"): Promise<FormsCaller | { denied: Response }> {
  const c = await (need ? requireKey(request) : requireFullKey(request));
  if ("denied" in c) return c;
  const no = need && need !== "any" ? requireScope(c, need) : null;
  if (no) return { denied: no };
  if (!allowed(`v1:${c.keyId}`, 120)) return { denied: Response.json({ error: "Too many requests. Wait a minute." }, { status: 429, headers: { "Retry-After": "60" } }) };
  const hit = names.get(c.keyId);
  if (hit && hit.until > Date.now()) return { ...c, via: hit.via };
  const { data } = await c.sb.from("api_keys").select("name").eq("id", c.keyId).maybeSingle();
  const via = viaOfKeyName((data as { name?: string } | null)?.name);
  if (names.size > 2000) names.clear();
  names.set(c.keyId, { via, until: Date.now() + 300_000 });
  return { ...c, via };
}

export const bad = (error: string, status = 400) => Response.json({ error }, { status });
