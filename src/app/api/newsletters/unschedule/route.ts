import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";
import { bad, fail } from "@/lib/http";

// Take a scheduled post back to a draft (docs/newsletter-v3-plan.md, Publish): POST { emailId }. Any member.
// email_campaign_cancel runs as the member (refused once any of it went); then the post's time on the site is cleared,
// so the draft doesn't show there when that time comes.

const NOT_FOUND = 404;
const SERVER = 500;

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await request.json().catch(() => ({}))) as { emailId?: unknown };
  const id = typeof b.emailId === "string" && isUuid(b.emailId) ? b.emailId : null;
  if (!id) return bad("Post not found.", NOT_FOUND);
  const row = await auth.sb.from("emails").select("id, workspace_id").eq("id", id).maybeSingle();
  if (row.error || !row.data) return bad("Post not found.", NOT_FOUND);
  const cancel = await auth.sb.rpc("email_campaign_cancel", { p_ws: (row.data as { workspace_id: string }).workspace_id, p_email: id });
  if (cancel.error) return fail(cancel.error);
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", SERVER);
  const cleared = await db.from("posts").update({ published_at: null, updated_at: new Date().toISOString() }).eq("email_id", id);
  if (cleared.error) return fail(cleared.error, SERVER);
  return Response.json({ ok: true });
}
