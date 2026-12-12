import { requireKey } from "@/lib/apiAuth";
import { sendTransactional, TxError } from "@/lib/emails/transactional";
import { publicMessage } from "@/lib/http";

// Send one transactional email (docs/audienceful-gaps-plan.md G6). POST with an API key:
//   { "email": "order-receipt", "to": "ana@example.com", "data": { "order": "1042" }, "idempotency_key": "order-1042" }
// Answers { id, status, repeat }. The same key answers the first send and sends nothing more. A bounced or
// complaining address is logged as skipped and answered 422.
export async function POST(request: Request) {
  const c = await requireKey(request);
  if ("denied" in c) return c.denied;
  const b = (await request.json().catch(() => null)) as { email?: unknown; to?: unknown; data?: unknown; idempotency_key?: unknown } | null;
  if (!b) return Response.json({ error: "Send JSON." }, { status: 400 });
  try {
    const r = await sendTransactional(c.sb, c.workspaceId, { email: b.email, to: b.to, data: b.data, key: b.idempotency_key ?? request.headers.get("idempotency-key") });
    if (r.status === "skipped") return Response.json({ ...r, error: "This address bounced, complained or was blocked, so nothing was sent." }, { status: 422 });
    return Response.json(r, { status: r.repeat ? 200 : 202 });
  } catch (e) {
    if (e instanceof TxError) return Response.json({ error: publicMessage(e) }, { status: e.status, headers: e.retryAfterS ? { "Retry-After": String(e.retryAfterS) } : undefined });
    return Response.json({ error: "Couldn't send. Try again." }, { status: 500 });
  }
}
