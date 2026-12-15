import { requireKey } from "@/lib/apiAuth";
import { txStatus } from "@/lib/emails/transactional";
import { logged } from "@/lib/api/log";

// One transactional send's state (docs/audienceful-gaps-plan.md G6): GET /api/v1/emails/<id> with an API key.
async function get(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = await requireKey(request);
  if ("denied" in c) return c.denied;
  const s = await txStatus(c.sb, c.workspaceId, (await params).id);
  if (!s) return Response.json({ error: "Send not found." }, { status: 404 });
  return Response.json(s);
}

export const GET = logged("/api/v1/emails/{id}", get);
