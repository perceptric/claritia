import { bodyOf } from "@/lib/body";
import { isMember } from "@/lib/contacts/server";
import { enqueueTiaTask, findPlan, getTask, writePieces } from "@/lib/campaigns/server";
import { bad, fail } from "@/lib/http";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";

// Assign to Tia (docs/campaigns-notion-plan.md N5). The screens change tasks through the table; after a person gives a
// task to Tia, they call this so her job (campaign_task_tia) is queued. One job per task change, so calling twice
// queues it once.
//   POST { workspaceId, taskId } → { queued }: true when the task is Tia's and still to do.
//   POST { workspaceId, planId, pieces } → { queued }: Tia writes these pieces, one task each (docs/tia-works-plan.md);
//     how many she has now.

const NOT_FOUND = 404;
const NOT_SET_UP = 500;
/** The most pieces one ask gives Tia. */
const PIECES_MAX = 50;

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await bodyOf(request)) as { workspaceId?: unknown; taskId?: unknown; planId?: unknown; pieces?: unknown };
  const ws = typeof b.workspaceId === "string" && isUuid(b.workspaceId) ? b.workspaceId : "";
  if (!ws || !(await isMember(auth, ws))) return bad("Workspace not found.", NOT_FOUND);
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", NOT_SET_UP);
  try {
    if (Array.isArray(b.pieces)) {
      const plan = await findPlan(db, ws, b.planId);
      const ids = b.pieces.filter((x): x is string => typeof x === "string").slice(0, PIECES_MAX);
      return Response.json({ queued: (await writePieces(db, ws, plan.id, ids)).length });
    }
    const task = await getTask(db, ws, b.taskId);
    return Response.json({ queued: await enqueueTiaTask(db, ws, task) });
  } catch (e) {
    return fail(e);
  }
}
