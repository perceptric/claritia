import Anthropic from "@anthropic-ai/sdk";
import { cachedStep, hashKey, usageOf } from "@/lib/ai/cache";
import { linkBase } from "@/lib/email/render";
import { issueUrl } from "@/lib/newsletters/archive";
import { LINKEDIN_MODEL, LINKEDIN_SYSTEM, linkedinInput, readLinkedin } from "@/lib/newsletters/tia";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";
import { bad, fail } from "@/lib/http";

// A LinkedIn post for a published post (docs/newsletter-v3-plan.md, Live): POST { emailId } answers { text, url }.
// Any member of the post's workspace. Claude Haiku through the step cache, keyed by the post's words: asking again for
// the same post replays the saved answer, and Try again asks for a new one (`again` goes into the key).

const MAX_TOKENS = 900;
const TIMEOUT_MS = 30_000;
const RETRIES = 2;
const NOT_FOUND = 404;
const NO_SERVICE = 503;
const BAD_GATEWAY = 502;
const AGAIN_MAX = 20;

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await request.json().catch(() => ({}))) as { emailId?: unknown; again?: unknown };
  const id = typeof b.emailId === "string" && isUuid(b.emailId) ? b.emailId : null;
  if (!id) return bad("Post not found.", NOT_FOUND);
  // Read through the person's own client: no row means not their workspace.
  const row = await auth.sb.from("emails").select("id, workspace_id, topic_id, subject, preheader, text").eq("id", id).maybeSingle();
  if (row.error || !row.data?.topic_id) return bad("Post not found.", NOT_FOUND);
  const e = row.data as { workspace_id: string; topic_id: string; subject: string; preheader: string | null; text: string | null };
  const db = serviceClient();
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!db || !apiKey) return bad("Tia isn't set up on this server.", NO_SERVICE);
  const pub = await db.from("publications").select("slug").eq("topic_id", e.topic_id).maybeSingle();
  if (pub.error || !pub.data) return bad("Post not found.", NOT_FOUND);
  const url = issueUrl(linkBase(), (pub.data as { slug: string }).slug, e.subject, id);
  const input = linkedinInput({ title: e.subject, subtitle: e.preheader ?? "", text: e.text ?? "", url });
  const again = Math.min(Math.max(Number(b.again) || 0, 0), AGAIN_MAX);
  const rpc = (fn: string, args: Record<string, unknown>) => db.rpc(fn, args);
  try {
    const r = await cachedStep(rpc, e.workspace_id, "newsletter_linkedin", hashKey(LINKEDIN_MODEL, "linkedin-1", input, String(again)), async () => {
      const client = new Anthropic({ apiKey, maxRetries: RETRIES, timeout: TIMEOUT_MS });
      const msg = await client.messages.create({ model: LINKEDIN_MODEL, max_tokens: MAX_TOKENS, system: LINKEDIN_SYSTEM, messages: [{ role: "user", content: input }] });
      const answer = msg.content.map((c) => (c.type === "text" ? c.text : "")).join("\n");
      return { result: readLinkedin(answer, url), model: LINKEDIN_MODEL, usage: usageOf(msg.usage) };
    });
    if (!r.result) return bad("Tia didn't answer. Try again.", BAD_GATEWAY);
    return Response.json({ text: r.result, url });
  } catch (err) {
    return fail(err, BAD_GATEWAY);
  }
}
