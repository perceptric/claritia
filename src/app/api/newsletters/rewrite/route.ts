import Anthropic from "@anthropic-ai/sdk";
import { cachedStep, hashKey, usageOf } from "@/lib/ai/cache";
import { REWRITE_MAX, REWRITE_MODEL, REWRITE_SYSTEM, readRewrite, rewriteAsk, type RewriteHow } from "@/lib/newsletters/tia";
import { isMember } from "@/lib/contacts/server";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { bad, fail } from "@/lib/http";

// Rewrite with Tia in the writer (docs/newsletter-v3-plan.md, The writer): POST { workspaceId, text, how, note? }
// answers { text }. Any member. Claude Sonnet through the step cache: the same passage and ask replay the saved answer.

const HOWS: RewriteHow[] = ["shorter", "clearer", "friendlier", "fix", "ask"];
const MAX_TOKENS = 2000;
const TIMEOUT_MS = 45_000;
const RETRIES = 2;
const NOT_FOUND = 404;
const NO_SERVICE = 503;
const BAD_GATEWAY = 502;

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await request.json().catch(() => ({}))) as { workspaceId?: unknown; text?: unknown; how?: unknown; note?: unknown };
  if (!(await isMember(auth, b.workspaceId))) return bad("Workspace not found.", NOT_FOUND);
  const ws = b.workspaceId as string;
  const text = typeof b.text === "string" ? b.text.trim() : "";
  const how = HOWS.find((h) => h === b.how);
  const ask = how ? rewriteAsk(how, typeof b.note === "string" ? b.note : "") : "";
  if (!text) return bad("Select some words first.");
  if (text.length > REWRITE_MAX) return bad("Select less: up to 4,000 characters at a time.");
  if (!ask) return bad("Say how to rewrite it.");
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  const db = serviceClient();
  if (!apiKey || !db) return bad("Tia isn't set up on this server.", NO_SERVICE);
  const rpc = (fn: string, args: Record<string, unknown>) => db.rpc(fn, args);
  try {
    const r = await cachedStep(rpc, ws, "newsletter_rewrite", hashKey(REWRITE_MODEL, "rewrite-1", ask, text), async () => {
      const client = new Anthropic({ apiKey, maxRetries: RETRIES, timeout: TIMEOUT_MS });
      const msg = await client.messages.create({
        model: REWRITE_MODEL,
        max_tokens: MAX_TOKENS,
        system: REWRITE_SYSTEM,
        messages: [{ role: "user", content: `${ask}\n\nPassage:\n${text}` }],
      });
      const answer = msg.content.map((c) => (c.type === "text" ? c.text : "")).join("\n");
      return { result: readRewrite(answer), model: REWRITE_MODEL, usage: usageOf(msg.usage) };
    });
    if (!r.result) return bad("Tia didn't answer. Try again.", BAD_GATEWAY);
    return Response.json({ text: r.result });
  } catch (e) {
    return fail(e, BAD_GATEWAY);
  }
}
