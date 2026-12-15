import "server-only";
import { requireKey, type ApiCaller } from "../apiAuth.ts";
import { allowed } from "../forms/server.ts";
import { apiError, requireScope } from "./tbShim.ts";

// The door of the T-B routes (webhooks, webhook events, events, request logs): a working key with the scope the
// route needs, 120 calls a minute per key (T-A's plan limits take over at the merge).

export async function keyed(request: Request, scope: string): Promise<ApiCaller | { denied: Response }> {
  const c = await requireKey(request);
  if ("denied" in c) return c;
  if (!allowed(`v1:${c.keyId}`, 120)) {
    const r = apiError(429, "rate_limited", "Too many calls. Wait a minute.");
    r.headers.set("Retry-After", "60");
    return { denied: r };
  }
  const no = requireScope(c, scope);
  return no ? { denied: no } : c;
}

/** A JSON body, or null when it isn't an object. */
export async function jsonBody(request: Request): Promise<Record<string, unknown> | null> {
  const b = (await request.json().catch(() => null)) as unknown;
  return b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : null;
}

/** A page's size from ?limit=, 1 to 100. */
export const limitOf = (q: URLSearchParams, def = 50) => Math.min(Math.max(Number(q.get("limit")) || def, 1), 100);

/** A cursor: the created_at of the last row of the page before, as ISO time. */
export function cursorOf(q: URLSearchParams): string | null | false {
  const c = q.get("cursor");
  if (!c) return null;
  const t = Date.parse(c);
  return Number.isFinite(t) ? new Date(t).toISOString() : false;
}
