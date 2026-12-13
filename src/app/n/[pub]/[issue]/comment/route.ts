import { serviceClient } from "@/lib/serviceClient";
import { linkBase } from "@/lib/email/render";
import { esc } from "@/lib/newsletters/archive";
import { issueKey } from "@/lib/newsletters/paths";
import { isUuid } from "@/lib/uuid";
import { formSession, notice, readForm, seeOther, BAD, NOT_FOUND } from "@/lib/newsletters/readerRoutes";

// A comment or a reply from a post's page (docs/newsletter-v3-plan.md). Who may comment is the post's setting, checked
// in the database (post_comment_add); a refusal shows its reason with a way back.

const MAX_COMMENT = 4000;
// The reasons post_comment_add gives; anything else is the server's fault and shows as such.
const REASONS = ["Comments are off", "Comments are for paid", "Write a comment", "Keep comments under", "a lot of comments today", "That comment is gone", "Sign in to comment"];
const reason = (message: string) => (REASONS.some((r) => message.includes(r)) ? message : "Something went wrong. Try again in a minute.");

export async function POST(request: Request, { params }: { params: Promise<{ pub: string; issue: string }> }) {
  const { pub, issue } = await params;
  const key = issueKey(issue);
  const db = serviceClient();
  if (!key || !db) return notice(NOT_FOUND, "Not found", "This post isn't here.");
  const form = await readForm(request);
  const back = `${linkBase()}/n/${pub}/${issue}`;
  const session = formSession(request, form);
  if (!session) return seeOther(`${back}#comments`);
  const parent = form.get("parent") ?? "";
  const { error } = await db.rpc("post_comment_add", {
    p_slug: pub,
    p_issue: key,
    p_session: session,
    p_body: (form.get("body") ?? "").slice(0, MAX_COMMENT + 1),
    p_parent: isUuid(parent) ? parent : null,
  });
  if (error) return notice(BAD, "Comment not posted", reason(error.message), `<a class="btn" href="${esc(`${back}#comments`)}">Back to the post</a>`);
  return seeOther(`${back}?n=posted#comments`);
}
