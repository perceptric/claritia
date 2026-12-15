import { apiError, apiJson } from "@/lib/api/errors";
import { txList } from "@/lib/emails/transactional";
import { begin, txFail } from "@/lib/emails/txApi";
import { logged } from "@/lib/api/log";

// Transactional sends, newest first (docs/transactional-newsletter-v4-plan.md T3): GET with emails:read and
// ?email=<ID>&to=<address>&status=<status>&since=<time>&limit=<1-100>&cursor=<next_cursor>.
const STATUSES = ["queued", "sending", "sent", "delivered", "opened", "clicked", "suppressed", "canceled", "bounced", "complained", "failed"];
const MAX = 100;
async function get_(request: Request) {
  const v = await begin(request, "emails:read");
  if ("denied" in v) return v.denied;
  const { c, rid } = v;
  const p = new URL(request.url).searchParams;
  const status = p.get("status") ?? undefined;
  if (status && !STATUSES.includes(status)) return apiError("validation_error", "invalid_fields", `status is one of ${STATUSES.join(", ")}.`, { requestId: rid, errors: [{ field: "status", message: "Unknown status." }] });
  const since = p.get("since") ?? undefined;
  if (since && Number.isNaN(Date.parse(since))) return apiError("validation_error", "invalid_fields", "since must be an ISO 8601 time.", { requestId: rid, errors: [{ field: "since", message: "Use an ISO 8601 time." }] });
  const limit = Math.min(MAX, Math.max(1, Number(p.get("limit")) || MAX));
  try {
    const page = await txList(c.sb, c.workspaceId, { email: p.get("email") ?? undefined, to: p.get("to") ?? undefined, status, since: since ? new Date(since).toISOString() : undefined, limit, cursor: p.get("cursor") ?? undefined });
    return apiJson({ ...page, request_id: rid }, { requestId: rid });
  } catch (e) {
    return txFail(e, rid);
  }
}

export const GET = logged("/api/v1/emails/sends", get_);
