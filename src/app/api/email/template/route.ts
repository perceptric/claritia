import { bodyOf } from "@/lib/body";
import { cachedStep, hashKey } from "@/lib/ai/cache";
import { isMember } from "@/lib/contacts/server";
import { EMAIL_CHAT_MODEL } from "@/lib/design/email/chat";
import { emailTemplateBySlug } from "@/lib/design/email/gallery/catalog";
import { templateDoc } from "@/lib/design/email/gallery/kit";
import { REWRITE_SYSTEM, REWRITE_TOOL, rewriteTemplate, type RewriteAsk } from "@/lib/design/email/gallery/rewrite";
import { emailChatParts } from "@/lib/emails/server";
import { claudeChat } from "@/lib/forms/claude";
import { bad, publicMessage } from "@/lib/http";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";

// Use template (docs/email-templates-plan.md, "In the app"): POST { workspaceId, template, about? } answers { doc,
// subject, preheader }, the gallery email in the workspace brand's words. Nothing is saved here: the screen that asked
// makes the draft. Through the step cache, so the same ask replays without calling the model.

const MAX_ABOUT = 2000;

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await bodyOf(request)) as { workspaceId?: unknown; template?: unknown; about?: unknown };
  if (!(await isMember(auth, b.workspaceId))) return bad("Workspace not found.", 404);
  const ws = b.workspaceId as string;
  const t = typeof b.template === "string" ? emailTemplateBySlug(b.template) : undefined;
  if (!t) return bad("Template not found.", 404);
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", 500);
  const model = claudeChat();
  if (!model) return bad("The AI isn't configured on the server (ANTHROPIC_API_KEY).", 503);
  const doc = templateDoc(t);
  const parts = await emailChatParts(db, ws, doc);
  const ask: RewriteAsk = { brand: parts.brand ?? null, about: typeof b.about === "string" ? b.about.trim().slice(0, MAX_ABOUT) : "", forms: parts.links?.forms ?? [] };
  const rpc = (fn: string, args: Record<string, unknown>) => db.rpc(fn, args);
  try {
    const r = await cachedStep(rpc, ws, "email_template", hashKey(EMAIL_CHAT_MODEL, REWRITE_SYSTEM, REWRITE_TOOL, t.slug, doc, ask), async () => {
      const { usage, ...result } = await rewriteTemplate(model, t, ask);
      return { result, model: EMAIL_CHAT_MODEL, usage };
    });
    return Response.json(r.result);
  } catch (e) {
    return bad(publicMessage(e), 502);
  }
}
