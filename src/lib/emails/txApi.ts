import "server-only";
import { requireKey, requireScope, type ApiCaller } from "../apiAuth.ts";
import type { Scope } from "../apiKeys.ts";
import { apiError, apiFail, rateHeaders, requestId } from "../api/errors.ts";
import { TxError } from "./transactional.ts";

// The start and the error answer of every /api/v1 email route (docs/transactional-newsletter-v4-plan.md T1): a request
// id, the key (401 in the v1 shape, key_expired included), the scope (403 permission_denied), and a caught error as
// the v1 error shape with the rate headers.

export type V1 = { c: ApiCaller; rid: string };

/** The caller and the request id, or the answer that refuses them. */
export async function begin(request: Request, scope: Scope): Promise<V1 | { denied: Response }> {
  const rid = requestId(request);
  const c = await requireKey(request, { shape: "v2", requestId: rid });
  if ("denied" in c) return c;
  const no = requireScope(c, scope, { shape: "v2", requestId: rid });
  return no ? { denied: no } : { c, rid };
}

/** A caught error as the v1 answer. */
export function txFail(e: unknown, rid: string): Response {
  if (e instanceof TxError) {
    const headers: Record<string, string> = { ...rateHeaders(e.rate) };
    if (e.retryAfterS) headers["retry-after"] = String(e.retryAfterS);
    return apiError(e.type, e.code, e.message, { errors: e.errors, requestId: rid, status: e.status, headers });
  }
  return apiFail(e, { requestId: rid });
}

/** A body that isn't JSON. */
export const notJson = (rid: string) => apiError("invalid_request_error", "invalid_json", "Send a JSON body.", { requestId: rid });
