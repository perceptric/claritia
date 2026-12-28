import { bodyOf } from "@/lib/body";
import { requireUser, roleIn } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { publishWorkflow } from "@/lib/workflows/publish";
import { isUuid } from "@/lib/uuid";
import { fail } from "@/lib/http";

// Make live (docs/enrich-workflows-reports.md 2.4): POST { workflowId, note } publishes the saved draft
// (src/lib/workflows/publish.ts), or answers with the problems left. A form's own workflow starts with its form, so
// it can't go live while the form is a draft.

const bad = (error: string, status = 400, extra: object = {}) => Response.json({ error, ...extra }, { status });

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await bodyOf(request)) as { workflowId?: unknown; note?: unknown };
  const id = typeof b.workflowId === "string" && isUuid(b.workflowId) ? b.workflowId : "";
  // Read through the person's own client: no row means not their workspace.
  const { data: w } = await auth.sb.from("workflows").select("id, workspace_id, draft, form_id").eq("id", id).maybeSingle();
  if (!w) return bad("Workflow not found.", 404);
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", 500);
  if (w.form_id) {
    const { data: f } = await db.from("forms").select("status").eq("id", w.form_id).maybeSingle();
    if (f?.status === "draft") return bad("This workflow activates when you publish the form.");
  }
  const r = await publishWorkflow(db, w, { user: auth.user.id, note: typeof b.note === "string" ? b.note : null, owner: async () => (await roleIn(auth, w.workspace_id)) === "owner" });
  if ("version" in r) return Response.json({ version: r.version });
  return r.cause ? fail(r.cause, r.status) : bad(r.error, r.status, r.problems ? { problems: r.problems } : {});
}
