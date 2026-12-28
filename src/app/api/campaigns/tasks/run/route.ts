import { bodyOf } from "@/lib/body";
import { runTiaTask } from "@/lib/campaigns/tiaTask";
import { bad, fail } from "@/lib/http";
import { serviceClient } from "@/lib/serviceClient";
import { fromDatabase } from "@/lib/syncSecret";
import { isUuid } from "@/lib/uuid";

// Tia doing a task (docs/campaigns-notion-plan.md N5). Only claritia-intel's campaign_task_tia job calls this, with the
// shared secret from app_config (x-claritia-sync, like the database's own calls): the agent and its tools run in the
// app, the job keeps the retries and the one-run-per-change key.
//   POST { workspaceId, taskId, resume? } → { outcome: review | blocked | skipped, note? }; resume on the job's retries,
//     so a run that already took the task (Doing) goes on, and a second job for the same task doesn't.

export const maxDuration = 300;
const NOT_ALLOWED = 401;
const NOT_SET_UP = 500;

export async function POST(request: Request) {
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", NOT_SET_UP);
  if (!(await fromDatabase(db, request))) return bad("Not allowed.", NOT_ALLOWED);
  const b = (await bodyOf(request)) as { workspaceId?: unknown; taskId?: unknown; resume?: unknown };
  const ws = typeof b.workspaceId === "string" && isUuid(b.workspaceId) ? b.workspaceId : "";
  const task = typeof b.taskId === "string" && isUuid(b.taskId) ? b.taskId : "";
  if (!ws || !task) return bad("Pass workspaceId and taskId.");
  try {
    return Response.json(await runTiaTask(db, ws, task, { resume: b.resume === true }));
  } catch (e) {
    // Our own words (the task is gone) come back as 400 and aren't tried again; anything else is a 500 the job retries.
    return fail(e);
  }
}
