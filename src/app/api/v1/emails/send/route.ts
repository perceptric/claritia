import { apiError, apiJson, rateHeaders } from "@/lib/api/errors";
import { sendParsed } from "@/lib/emails/transactional";
import { begin, notJson, txFail } from "@/lib/emails/txApi";
import { parseSend } from "@/lib/emails/txInput";
import { logged } from "@/lib/api/log";

// Send one transactional email (docs/transactional-build.md T1, T6, T13). POST with a key that has
// emails:send:
//   { "email": "order-receipt", "to": "ana@example.com", "data": { "order": "1042" }, "idempotency_key": "order-1042" }
// plus subject, preheader, fields, add_contact, reply_to, cc, bcc, headers, tags, attachments and scheduled_at.
// `draft` and `event_properties` are also read. Answers 202 { id, status, email, to, repeat, test, request_id }; a
// repeat of a key answers the first send with Idempotent-Replay: true (200); a key still being made answers 409. A
// blocked address answers 202 with status "suppressed" (422 for keys made before 199, as before).
async function post_(request: Request) {
  const v = await begin(request, "emails:send");
  if ("denied" in v) return v.denied;
  const { c, rid } = v;
  const body = await request.json().catch(() => undefined);
  if (body === undefined) return notJson(rid);
  const parsed = parseSend(body, { headerKey: request.headers.get("idempotency-key") });
  if ("errors" in parsed) return apiError("validation_error", "invalid_fields", parsed.errors[0]!.message, { errors: parsed.errors, requestId: rid });
  try {
    const r = await sendParsed(c.sb, c.workspaceId, parsed.input, { keyId: c.keyId, testKey: c.test, keyDomain: c.fromDomain });
    const headers: Record<string, string> = { ...rateHeaders(r.rate) };
    if (r.repeat) headers["idempotent-replay"] = "true";
    const suppressed = r.status === "skipped";
    if (suppressed && c.legacy422)
      return apiJson({ id: r.id, status: r.status, repeat: r.repeat, error: "This address bounced, complained or was blocked, so nothing was sent." }, { status: 422, requestId: rid, headers });
    const answer = { id: r.id, status: suppressed ? "suppressed" : r.status === "delivered" ? "queued" : r.status, email: parsed.input.email, to: parsed.input.to, repeat: r.repeat, test: r.test ?? c.test ?? false, request_id: rid };
    return apiJson(answer, { status: r.repeat ? 200 : 202, requestId: rid, headers });
  } catch (e) {
    return txFail(e, rid);
  }
}

export const POST = logged("/api/v1/emails/send", post_);
