import { apiError, apiJson } from "@/lib/api/errors";
import { txStatus } from "@/lib/emails/transactional";
import { begin, txFail } from "@/lib/emails/txApi";
import { logged } from "@/lib/api/log";

// One transactional send's state (docs/audienceful-gaps-plan.md G6): GET /api/v1/emails/<id> with an API key. Kept
// for older callers; /api/v1/emails/sends/<id> is its new home (T3) and answers the same.
async function get_(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const v = await begin(request, "emails:read");
  if ("denied" in v) return v.denied;
  try {
    const s = await txStatus(v.c.sb, v.c.workspaceId, (await params).id);
    if (!s) return apiError("not_found_error", "send_not_found", "Send not found.", { requestId: v.rid });
    return apiJson({ ...s, request_id: v.rid }, { requestId: v.rid });
  } catch (e) {
    return txFail(e, v.rid);
  }
}

export const GET = logged("/api/v1/emails/{id}", get_);
