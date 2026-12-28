import { apiError, apiJson, rateHeaders } from "@/lib/api/errors";
import { sendParsed, takeRate, TxError } from "@/lib/emails/transactional";
import { begin, notJson, txFail } from "@/lib/emails/txApi";
import { LIMITS, parseSend } from "@/lib/emails/txInput";
import { logged } from "@/lib/api/log";

// Up to 100 transactional sends in one call (docs/transactional-build.md T13): POST { "emails": [ ...each
// as /api/v1/emails/send takes it ] }. Every send is checked first; one bad send refuses the whole call with its index
// in `errors`. The rate is taken for all of them at once, and the whole call is refused when it doesn't fit. The
// answer lists each result in order: { data: [{ id, status, repeat } or { error }], request_id }. A send that fails on our
// side is an error of its own once others went, so the caller knows which to try again; with none gone, it's a 500.
async function post_(request: Request) {
  const v = await begin(request, "emails:send");
  if ("denied" in v) return v.denied;
  const { c, rid } = v;
  const body = (await request.json().catch(() => undefined)) as { emails?: unknown } | unknown[] | undefined;
  if (body === undefined) return notJson(rid);
  const list = Array.isArray(body) ? body : body && typeof body === "object" && Array.isArray(body.emails) ? body.emails : null;
  if (!list || !list.length) return apiError("validation_error", "invalid_fields", "Pass emails: a list of sends.", { requestId: rid, errors: [{ field: "emails", message: "Required." }] });
  if (list.length > LIMITS.batch) return apiError("validation_error", "batch_too_large", `Up to ${LIMITS.batch} sends a call.`, { requestId: rid, errors: [{ field: "emails", message: `Up to ${LIMITS.batch}.` }] });
  const parsed = list.map((b) => parseSend(b));
  const errors = parsed.flatMap((p, i) => ("errors" in p ? p.errors.map((e) => ({ field: `emails[${i}].${e.field}`, message: e.message })) : []));
  if (errors.length) return apiError("validation_error", "invalid_fields", errors[0]!.message, { errors, requestId: rid });
  try {
    const rate = await takeRate(c.sb, c.workspaceId, c.keyId, list.length);
    let went = 0;
    let broke: unknown;
    const data = await parsed.reduce<Promise<object[]>>(async (prev, p) => {
      const done = await prev;
      if (!("input" in p)) return done;
      try {
        const r = await sendParsed(c.sb, c.workspaceId, p.input, { keyId: c.keyId, testKey: c.test, keyDomain: c.fromDomain, rate: false });
        went += 1;
        return [...done, { id: r.id, status: r.status === "skipped" ? "suppressed" : r.status === "delivered" ? "queued" : r.status, email: p.input.email, to: p.input.to, repeat: r.repeat, test: r.test ?? false }];
      } catch (e) {
        if (!(e instanceof TxError) || e.status >= 500) {
          broke ??= e;
          return [...done, { to: p.input.to, error: { type: "api_error", code: "internal_error", message: "Couldn't queue the email. Try again." } }];
        }
        return [...done, { to: p.input.to, error: { type: e.type, code: e.code, message: e.message, ...(e.errors ? { errors: e.errors } : {}) } }];
      }
    }, Promise.resolve([]));
    if (broke && !went) throw broke;
    return apiJson({ data, request_id: rid }, { status: 202, requestId: rid, headers: rateHeaders(rate) });
  } catch (e) {
    return txFail(e, rid);
  }
}

export const POST = logged("/api/v1/emails/send-batch", post_);
