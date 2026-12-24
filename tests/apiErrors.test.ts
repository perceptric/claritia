// The /api/v1 error shape (src/lib/api/errors.ts, docs/transactional-newsletter-v4-plan.md T1): each type answers its
// status, the body is { error: { type, code, message, errors }, request_id }, the request id is the caller's when it's
// safe and a new one otherwise, and the rate headers follow api_rate_take's answer.
import assert from "node:assert/strict";
import { test } from "node:test";
import { apiError, apiFail, ERROR_STATUS, rateHeaders, requestId, type ApiErrorType } from "../src/lib/api/errors.ts";
import { UserError } from "../src/lib/errors.ts";

test("each type answers its status, with the body and X-Request-Id", async () => {
  const want: Record<ApiErrorType, number> = { validation_error: 400, invalid_request_error: 400, authentication_error: 401, permission_error: 403, not_found_error: 404, conflict_error: 409, rate_limit_error: 429, api_error: 500 };
  for (const [type, status] of Object.entries(want) as [ApiErrorType, number][]) {
    assert.equal(ERROR_STATUS[type], status);
    const r = apiError(type, "some_code", "Words.", { requestId: "req_1" });
    assert.equal(r.status, status);
    assert.equal(r.headers.get("x-request-id"), "req_1");
    assert.deepEqual(await r.json(), { error: { type, code: "some_code", message: "Words." }, request_id: "req_1" });
  }
  const withFields = await apiError("validation_error", "missing_data", "Missing data: order.", { errors: [{ field: "data.order", message: "Required by the email." }], requestId: "r" }).json();
  assert.deepEqual(withFields.error.errors, [{ field: "data.order", message: "Required by the email." }]);
});

test("a request id is the caller's when it's plain and short, or a new req_", () => {
  const ask = (v: string) => requestId(new Request("https://x.test", { headers: { "x-request-id": v } }));
  assert.equal(ask("order-1042/retry"), "order-1042/retry");
  assert.match(ask("has space"), /^req_[A-Za-z0-9_-]{16}$/);
  assert.match(ask("x".repeat(101)), /^req_/);
  assert.match(requestId(), /^req_/);
  assert.notEqual(requestId(), requestId());
});

test("a caught error: ours is a 400 with its words, anything else a 500 with a ref and no raw text", async () => {
  const ours = await apiFail(new UserError("Select a list."), { requestId: "r" }).json();
  assert.equal(ours.error.message, "Select a list.");
  const raw = apiFail(new Error("relation email_messages does not exist"), { requestId: "r" });
  assert.equal(raw.status, 500);
  const body = await raw.json();
  assert.equal(body.error.type, "api_error");
  assert.doesNotMatch(body.error.message, /relation/);
  assert.match(body.error.message, /Ref /);
});

test("rate headers, with Retry-After only when refused", () => {
  assert.deepEqual(rateHeaders({ ok: true, limit: 60, remaining: 59, reset: 1, retry_after: 0 }), { "x-ratelimit-limit": "60", "x-ratelimit-remaining": "59", "x-ratelimit-reset": "1" });
  assert.equal(rateHeaders({ ok: false, limit: 60, remaining: 0, reset: 60, retry_after: 0 })["retry-after"], "1");
  assert.deepEqual(rateHeaders(undefined), {});
});
