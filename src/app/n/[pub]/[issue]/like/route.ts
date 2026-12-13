import { serviceClient } from "@/lib/serviceClient";
import { linkBase } from "@/lib/email/render";
import { issueKey } from "@/lib/newsletters/paths";
import { formSession, notice, readForm, seeOther, NOT_FOUND } from "@/lib/newsletters/readerRoutes";

// Like or unlike a post from its page (docs/newsletter-v3-plan.md). The form carries the session's key, so a form on
// another site can't like for a reader. Back to the post either way.

export async function POST(request: Request, { params }: { params: Promise<{ pub: string; issue: string }> }) {
  const { pub, issue } = await params;
  const key = issueKey(issue);
  const db = serviceClient();
  if (!key || !db) return notice(NOT_FOUND, "Not found", "This post isn't here.");
  const form = await readForm(request);
  const back = `${linkBase()}/n/${pub}/${issue}`;
  const session = formSession(request, form);
  if (!session) return seeOther(`${back}#like`);
  const on = form.get("on") === "1";
  await db.rpc("post_like", { p_slug: pub, p_issue: key, p_session: session, p_on: on });
  return seeOther(`${back}${on ? "?n=liked" : ""}#like`);
}
