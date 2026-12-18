import { isMember } from "@/lib/contacts/server";
import { enqueueTiaTask, getTask } from "@/lib/campaigns/server";
import { bad, fail } from "@/lib/http";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";

// Assign to Tia (docs/campaigns-notion-plan.md N5). The screens change tasks through the table; after a person gives a
// task to Tia, they call this so her job (campaign_task_tia) is queued. One job per task change, so calling twice
// queues it once.
//   POST { workspaceId, taskId } → { queued }: true when the task is Tia's and still to do.

const NOT_FOUND = 404;
const NOT_SET_UP = 500;

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await request.json().catch(() => ({}))) as { workspaceId?: unknown; taskId?: unknown };
  const ws = typeof b.workspaceId === "string" && isUuid(b.workspaceId) ? b.workspaceId : "";
  if (!ws || !(await isMember(auth, ws))) return bad("Workspace not found.", NOT_FOUND);
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", NOT_SET_UP);
  try {
    const task = await getTask(db, ws, b.taskId);
    return Response.json({ queued: await enqueueTiaTask(db, ws, task) });
  } catch (e) {
    return fail(e);
  }
}
