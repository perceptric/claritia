import { requireKey } from "@/lib/apiAuth";
import { txStatus } from "@/lib/emails/transactional";

// One transactional send's state (docs/audienceful-gaps-plan.md G6): GET /api/v1/emails/<id> with an API key.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = await requireKey(request);
  if ("denied" in c) return c.denied;
  const s = await txStatus(c.sb, c.workspaceId, (await params).id);
  if (!s) return Response.json({ error: "Send not found." }, { status: 404 });
  return Response.json(s);
}
