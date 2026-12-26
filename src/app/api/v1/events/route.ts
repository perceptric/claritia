import { isUuid } from "@/lib/uuid";
import { fillHookBody, isApiEvent, itemOf, sampleItem, type HookBody, type HookFill } from "@/lib/hooks/api";
import { bad, formsCaller } from "@/lib/hooks/v1";
import { logged } from "@/lib/api/log";
import { apiError, jsonBody, keyed } from "@/lib/api/v1";
import { allowed } from "@/lib/forms/server";
import { fromDb, readFiles } from "@/lib/emails/transactional";
import { txFail } from "@/lib/emails/txApi";
import { checkEvent, eventRefusal, type EventProblem } from "@/lib/workflows/apiEvents";

/**
 * The last events of a kind, newest first, as the hook would send them: an app's sample step, a polling trigger,
 * and Find fill (?email=). GET ?event=form.submitted&form=<id>&email=<email>&limit=3. With &sample=1, a workspace
 * with none yet gets one made-up item marked test.
 */
async function get(request: Request) {
  const c = await formsCaller(request);
  if ("denied" in c) return c.denied;
  const q = new URL(request.url).searchParams;
  const event = q.get("event") ?? "form.submitted";
  if (!isApiEvent(event)) return bad("Unknown event.");
  const form = q.get("form") || null;
  if (form && !isUuid(form)) return bad("Form not found.", 404);
  const email = (q.get("email") ?? "").trim().toLowerCase().slice(0, 254) || null;
  const limit = Math.min(Math.max(Number(q.get("limit")) || 3, 1), 100);
  const { data, error } = await c.sb.rpc("api_recent", { p_ws: c.workspaceId, p_event: event, p_form: form, p_email: email, p_limit: limit });
  if (error) return bad("The events couldn't be loaded. Try again.", 500);
  const rows = (data ?? []) as unknown[];
  const items = rows.filter(Boolean).map((r) => itemOf(event === "form.submitted" ? fillHookBody(r as HookFill, c.workspaceId) : (r as HookBody)));
  if (!items.length && q.get("sample") === "1") items.push(sampleItem(event));
  return Response.json({ items });
}

/** Calls a minute for one key: a flat stop first; past 120, only a transactional workflow's event, which has the plan's own rate. */
const HARD_LIMIT = 3000;
const PLAIN_LIMIT = 120;

/**
 * An event that starts workflows (T10, 233), with events:write: { event, email, properties?, fields?, add_contact?,
 * idempotency_key? }. Each live workflow with an Event trigger for this name starts at once. A transactional workflow
 * also takes reply_to, cc, bcc, headers, tags, attachments and scheduled_at for its first email, needs no contact, and
 * refuses the call when its email can't go. Answers 202 { id, event, contact_id, workflows, emails, repeat }. The same
 * key within 24 hours answers the first call again, with Idempotent-Replay: true.
 */
async function post(request: Request) {
  const c = await keyed(request, "events:write", HARD_LIMIT);
  if ("denied" in c) return c.denied;
  const b = await jsonBody(request);
  if (!b) return apiError(c.rid, 400, "invalid_json", "Send a JSON object.");
  const refuse = (p: EventProblem) =>
    apiError(c.rid, p.status, p.code, p.message, {
      errors: p.errors ?? (p.field ? [{ field: p.field, message: p.message }] : undefined),
      ...(p.retryAfterS ? { headers: { "retry-after": String(p.retryAfterS) } } : {}),
    });
  const e = checkEvent(b, request.headers.get("idempotency-key"));
  if ("code" in e) return refuse(e);
  const x = e.extras;
  try {
    const { files, meta } = await readFiles(x.attachments, fetch);
    const { data, error } = await c.sb.rpc(e.consent ? "api_event_consented" : "api_event_send", {
      p_ws: c.workspaceId, p_name: e.event, p_email: e.email, p_props: e.properties, p_fields: e.fields, p_add: e.addContact, p_key: e.key,
      p_opts: {
        test_key: c.test, rate: true, key_id: c.keyId, tx_only: !allowed(`v1:events:${c.keyId}`, PLAIN_LIMIT),
        reply_to: x.replyTo, cc: x.cc, bcc: x.bcc, headers: x.headers, tags: x.tags, send_at: x.sendAt, attachments_meta: meta.length ? meta : undefined,
      },
      p_files: files.length ? files : null,
      ...(e.consent ? { p_consent: e.consent } : {}),
    });
    if (error) {
      const r = eventRefusal(error.message);
      if (r) return refuse(r);
      const t = fromDb(error.message);
      return t.status >= 500 ? refuse({ status: 500, code: "server_error", message: "Couldn't save the event. Try again." }) : txFail(t, c.rid);
    }
    const ans = data as { repeat?: boolean };
    return Response.json(ans, { status: 202, headers: ans.repeat ? { "Idempotent-Replay": "true" } : undefined });
  } catch (err) {
    return txFail(err, c.rid);
  }
}

export const GET = logged("/api/v1/events", get);
export const POST = logged("/api/v1/events", post);
