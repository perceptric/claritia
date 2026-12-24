import "server-only";
import { requireKey, requireScope, type ApiCaller } from "../apiAuth.ts";
import type { Scope } from "../apiScopes.ts";
import { allowed } from "../forms/server.ts";
import { apiError as v2Error, ERROR_STATUS, requestId, type ApiErrorType, type FieldError } from "./errors.ts";

// The door of the T-B routes (webhooks, webhook events, events, request logs): a working key with the scope the
// route needs (T-A's requireKey and requireScope in the v2 shape), and 120 calls a minute per key. Sends have their
// own plan limits (api_rate_take, 199); these routes read and set up, so a flat limit is enough.

const PER_MINUTE = 120;
const MINUTE_S = 60;
export type Keyed = ApiCaller & { rid: string };

/** `perMinute` when a route checks its own limits too (events). */
export async function keyed(request: Request, scope: Scope, perMinute = PER_MINUTE): Promise<Keyed | { denied: Response }> {
  const rid = requestId(request);
  const c = await requireKey(request, { shape: "v2", requestId: rid });
  if ("denied" in c) return c;
  const no = requireScope(c, scope, { shape: "v2", requestId: rid });
  if (no) return { denied: no };
  if (!allowed(`v1:${c.keyId}`, perMinute)) return { denied: v2Error("rate_limit_error", "rate_limited", "Too many requests. Wait a minute.", { requestId: rid, headers: { "retry-after": String(MINUTE_S) } }) };
  return { ...c, rid };
}

const TYPE_OF = new Map<number, ApiErrorType>(Object.entries(ERROR_STATUS).map(([t, s]) => [s, t as ApiErrorType]));

/** An error answer by status, in T-A's shape: { error: { type, code, message, errors? }, request_id }. */
export function apiError(rid: string, status: number, code: string, message: string, o: { errors?: FieldError[]; headers?: Record<string, string> } = {}): Response {
  const type = TYPE_OF.get(status) ?? (status >= ERROR_STATUS.api_error ? "api_error" : "invalid_request_error");
  return v2Error(type, code, message, { requestId: rid, status, errors: o.errors, headers: o.headers });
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
