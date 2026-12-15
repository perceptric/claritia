import { apiError, apiJson } from "@/lib/api/errors";
import { txCancel, txStatus } from "@/lib/emails/transactional";
import { begin, txFail } from "@/lib/emails/txApi";
import { logged } from "@/lib/api/log";

// One transactional send (docs/transactional-newsletter-v4-plan.md T3, T13). GET with emails:read: its state, subject
// as sent, provider id, tags, data (values over 100 characters shortened) and every event. DELETE with emails:send
// cancels a send that hasn't gone yet (a scheduled one); one that went answers 409.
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

async function delete_(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const v = await begin(request, "emails:send");
  if ("denied" in v) return v.denied;
  try {
    const id = (await params).id;
    if (await txCancel(v.c.sb, v.c.workspaceId, id)) return apiJson({ id, status: "canceled", request_id: v.rid }, { requestId: v.rid });
    const s = await txStatus(v.c.sb, v.c.workspaceId, id);
    if (!s) return apiError("not_found_error", "send_not_found", "Send not found.", { requestId: v.rid });
    return apiError("conflict_error", "already_sent", `This send is ${s.status} and can't be canceled.`, { requestId: v.rid });
  } catch (e) {
    return txFail(e, v.rid);
  }
}

export const GET = logged("/api/v1/emails/sends/{id}", get_);
export const DELETE = logged("/api/v1/emails/sends/{id}", delete_);
