// merged with T-A: stand-ins for T-A's error helper (src/lib/api/errors.ts apiError) and key scopes (requireScope),
// so stage T-B compiles on its own. At the merge, point the imports of this file at T-A's and delete it.

import type { ApiCaller } from "../apiAuth.ts";

export type ApiErrorType =
  | "validation_error"
  | "invalid_request_error"
  | "authentication_error"
  | "permission_error"
  | "not_found_error"
  | "conflict_error"
  | "rate_limit_error"
  | "api_error";

const TYPE_OF: Record<number, ApiErrorType> = {
  400: "invalid_request_error",
  401: "authentication_error",
  403: "permission_error",
  404: "not_found_error",
  409: "conflict_error",
  422: "validation_error",
  429: "rate_limit_error",
};

/** One error shape for every /api/v1 route (T1): { error: { type, code, message, errors? } }. */
export function apiError(status: number, code: string, message: string, extra: { errors?: { field: string; message: string }[]; type?: ApiErrorType } = {}): Response {
  const type = extra.type ?? TYPE_OF[status] ?? (status >= 500 ? "api_error" : "invalid_request_error");
  return Response.json({ error: { type, code, message, ...(extra.errors ? { errors: extra.errors } : {}) } }, { status });
}

/** A key's scopes (T2): null is full access. T-A's keys carry them; a key without the field has full access. */
export function requireScope(caller: ApiCaller, scope: string): Response | null {
  const scopes = (caller as ApiCaller & { scopes?: string[] | null }).scopes;
  if (!scopes || scopes.includes(scope)) return null;
  return apiError(403, "permission_denied", `This key can't do that. It needs the ${scope} scope.`);
}
