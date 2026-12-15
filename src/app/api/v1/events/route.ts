import { isUuid } from "@/lib/uuid";
import { fillHookBody, isApiEvent, itemOf, sampleItem, type HookBody, type HookFill } from "@/lib/hooks/api";
import { bad, formsCaller } from "@/lib/hooks/v1";
import { logged } from "@/lib/api/log";
import { apiError } from "@/lib/api/tbShim";
import { jsonBody, keyed } from "@/lib/api/v1";
import { checkEvent, eventRefusal } from "@/lib/workflows/apiEvents";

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
  if (error) return bad("Couldn't read the events. Try again.", 500);
  const rows = (data ?? []) as unknown[];
  const items = rows.filter(Boolean).map((r) => itemOf(event === "form.submitted" ? fillHookBody(r as HookFill, c.workspaceId) : (r as HookBody)));
  if (!items.length && q.get("sample") === "1") items.push(sampleItem(event));
  return Response.json({ items });
}

/**
 * An event that starts workflows (T10), with events:write: { event, email, properties?, fields?, add_contact?,
 * idempotency_key? }. Kept on the person's activity for 30 days; each live workflow with an Event trigger for this
 * name starts. Answers 202 { id, event, contact_id, workflows, repeat }. The same key within 24 hours answers the
 * first call again, with Idempotent-Replay: true.
 */
async function post(request: Request) {
  const c = await keyed(request, "events:write");
  if ("denied" in c) return c.denied;
  const b = await jsonBody(request);
  if (!b) return apiError(400, "invalid_json", "Send a JSON object.");
  const e = checkEvent(b, request.headers.get("idempotency-key"));
  if ("code" in e) return apiError(e.status, e.code, e.message, e.field ? { errors: [{ field: e.field, message: e.message }] } : {});
  const { data, error } = await c.sb.rpc("api_event_add", {
    p_ws: c.workspaceId, p_name: e.event, p_email: e.email, p_props: e.properties, p_fields: e.fields, p_add: e.addContact, p_key: e.key,
  });
  if (error) {
    const r = eventRefusal(error.message);
    return apiError(r.status, r.code, r.message, r.field ? { errors: [{ field: r.field, message: r.message }] } : {});
  }
  const ans = data as { repeat?: boolean };
  return Response.json(ans, { status: 202, headers: ans.repeat ? { "Idempotent-Replay": "true" } : undefined });
}

export const GET = logged("/api/v1/events", get);
export const POST = logged("/api/v1/events", post);
