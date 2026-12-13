import Anthropic from "@anthropic-ai/sdk";
import { cachedStep, hashKey, usageOf } from "@/lib/ai/cache";
import { IDEAS_MODEL, IDEAS_SYSTEM, ideasInput, readIdeas, type AiInput } from "@/lib/newsletters/tia";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";
import { bad } from "@/lib/http";

// Post ideas on a newsletter's Home (docs/newsletter-v3-plan.md): POST { topicId } answers { ideas: [{ title, why }] }.
// Any member. Made from the last 10 posts' numbers by Claude Haiku through the step cache, keyed by the day, so each
// newsletter costs one call a day at most. No key or no answer gives no ideas: Home shows the box without them.

const DAY_CHARS = 10;
const MAX_TOKENS = 400;
const TIMEOUT_MS = 20_000;
const RETRIES = 2;
const NOT_FOUND = 404;

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await request.json().catch(() => ({}))) as { topicId?: unknown };
  const topic = typeof b.topicId === "string" && isUuid(b.topicId) ? b.topicId : null;
  if (!topic) return bad("Newsletter not found.", NOT_FOUND);
  const pub = await auth.sb.from("publications").select("workspace_id").eq("topic_id", topic).maybeSingle();
  if (pub.error || !pub.data) return bad("Newsletter not found.", NOT_FOUND);
  const ws = (pub.data as { workspace_id: string }).workspace_id;
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  const db = serviceClient();
  if (!apiKey || !db) return Response.json({ ideas: [] });
  const facts = await db.rpc("publication_ai_input", { p_topic: topic });
  if (facts.error || !facts.data) return Response.json({ ideas: [] });
  const input = ideasInput(facts.data as AiInput);
  const day = new Date().toISOString().slice(0, DAY_CHARS);
  const rpc = (fn: string, args: Record<string, unknown>) => db.rpc(fn, args);
  try {
    const r = await cachedStep(rpc, ws, "newsletter_ideas", hashKey(IDEAS_MODEL, "ideas-1", topic, day, input), async () => {
      const client = new Anthropic({ apiKey, maxRetries: RETRIES, timeout: TIMEOUT_MS });
      const msg = await client.messages.create({ model: IDEAS_MODEL, max_tokens: MAX_TOKENS, system: IDEAS_SYSTEM, messages: [{ role: "user", content: input }] });
      const answer = msg.content.map((c) => (c.type === "text" ? c.text : "")).join("\n");
      return { result: readIdeas(answer), model: IDEAS_MODEL, usage: usageOf(msg.usage) };
    });
    return Response.json({ ideas: r.result });
  } catch {
    return Response.json({ ideas: [] });
  }
}
