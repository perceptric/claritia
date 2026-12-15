// The /api/v1 error shape and request ids (docs/transactional-newsletter-v4-plan.md T1):
//   { "error": { "type", "code", "message", "errors": [{ "field", "message" }] }, "request_id": "req_…" }
// Every answer carries X-Request-Id: the caller's own (up to 100 characters) or a new one. Messages are written for
// people; a caught error's text only reaches here through publicMessage (src/lib/http.ts).

import { randomBytes } from "node:crypto";
import { publicMessage } from "../http.ts";
import { userMessage } from "../errors.ts";

export type ApiErrorType =
  | "validation_error"
  | "invalid_request_error"
  | "authentication_error"
  | "permission_error"
  | "not_found_error"
  | "conflict_error"
  | "rate_limit_error"
  | "api_error";

const BAD_REQUEST = 400;
const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const CONFLICT = 409;
const TOO_MANY = 429;
const SERVER_ERROR = 500;
const OK = 200;
/** Random bytes in a new request id: 12 bytes are 16 characters after `req_`. */
const ID_BYTES = 12;

export const ERROR_STATUS: Record<ApiErrorType, number> = {
  validation_error: BAD_REQUEST,
  invalid_request_error: BAD_REQUEST,
  authentication_error: UNAUTHORIZED,
  permission_error: FORBIDDEN,
  not_found_error: NOT_FOUND,
  conflict_error: CONFLICT,
  rate_limit_error: TOO_MANY,
  api_error: SERVER_ERROR,
};

export type FieldError = { field: string; message: string };
export type ApiErrorBody = { error: { type: ApiErrorType; code: string; message: string; errors?: FieldError[] }; request_id: string };
export type ApiErrorOpts = { errors?: FieldError[]; requestId?: string; status?: number; headers?: HeadersInit };

// A caller's request id: 1 to 100 printable ASCII characters with no spaces. Matches "order-1042/retry"; rejects
// "has space" and anything over 100 characters. https://regex101.com/?regex=%5E%5B%5Cx21-%5Cx7e%5D%7B1%2C100%7D%24
const SAFE_ID = /^[\x21-\x7e]{1,100}$/;

/** The request's id: the caller's X-Request-Id when it is up to 100 plain characters, or a new `req_…`. */
export function requestId(request?: Request | null): string {
  const own = request?.headers.get("x-request-id")?.trim();
  return own && SAFE_ID.test(own) ? own : `req_${randomBytes(ID_BYTES).toString("base64url")}`;
}

/** An /api/v1 error answer, with X-Request-Id. The status follows the type unless `status` is given. */
export function apiError(type: ApiErrorType, code: string, message: string, o: ApiErrorOpts = {}): Response {
  const id = o.requestId ?? requestId();
  const body: ApiErrorBody = { error: { type, code, message, ...(o.errors?.length ? { errors: o.errors } : {}) }, request_id: id };
  const headers = new Headers(o.headers);
  headers.set("x-request-id", id);
  return Response.json(body, { status: o.status ?? ERROR_STATUS[type], headers });
}

/** A caught error as an /api/v1 answer: our own message as a 400 (or `status`), anything else a 500 with a ref. */
export function apiFail(e: unknown, o: ApiErrorOpts & { code?: string } = {}): Response {
  const known = userMessage(e);
  if (known) return apiError("invalid_request_error", o.code ?? "invalid_request", known, o);
  return apiError("api_error", "internal_error", publicMessage(e), { ...o, status: SERVER_ERROR });
}

/** A JSON answer with X-Request-Id and any other headers. */
export function apiJson(body: unknown, o: { status?: number; requestId: string; headers?: HeadersInit }): Response {
  const headers = new Headers(o.headers);
  headers.set("x-request-id", o.requestId);
  return Response.json(body, { status: o.status ?? OK, headers });
}

/** The X-RateLimit-* headers (and Retry-After when refused) for an api_rate_take answer. */
export type RateAnswer = { ok: boolean; limit: number; remaining: number; reset: number; retry_after: number; too_big?: boolean };
export function rateHeaders(r: RateAnswer | null | undefined): Record<string, string> {
  if (!r) return {};
  const h: Record<string, string> = {
    "x-ratelimit-limit": String(r.limit),
    "x-ratelimit-remaining": String(Math.max(0, r.remaining)),
    "x-ratelimit-reset": String(Math.max(0, r.reset)),
  };
  if (!r.ok) h["retry-after"] = String(Math.max(1, r.retry_after));
  return h;
}
