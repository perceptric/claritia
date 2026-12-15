import Anthropic from "@anthropic-ai/sdk";
import { cachedStep, hashKey, usageOf } from "@/lib/ai/cache";
import { SUBJECTS_MODEL, SUBJECTS_SYSTEM, readSubjects, subjectsInput } from "@/lib/newsletters/subjects";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";
import { bad, publicMessage } from "@/lib/http";
import { UserError } from "@/lib/errors";

// Subject ideas in the writer (docs/transactional-newsletter-v4-plan.md K1): POST { topicId, title, words } answers
// { titles: [5] }. Any member. Claude Haiku through the step cache, keyed by the post's words, so asking again for the
// same words replays and never calls the model.

const MAX_TOKENS = 400;
const TIMEOUT_MS = 20_000;
const RETRIES = 2;
const NOT_FOUND = 404;
const UNAVAILABLE = 503;
const MAX_TITLE = 200;
const MAX_WORDS = 20_000;
const MIN_WORDS = 20;

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await request.json().catch(() => ({}))) as { topicId?: unknown; title?: unknown; words?: unknown };
  const topic = typeof b.topicId === "string" && isUuid(b.topicId) ? b.topicId : null;
  if (!topic) return bad("Newsletter not found.", NOT_FOUND);
  const pub = await auth.sb.from("topics").select("workspace_id, name").eq("id", topic).maybeSingle();
  if (pub.error || !pub.data) return bad("Newsletter not found.", NOT_FOUND);
  const { workspace_id: ws, name } = pub.data as { workspace_id: string; name: string };
  const title = typeof b.title === "string" ? b.title.slice(0, MAX_TITLE) : "";
  const words = typeof b.words === "string" ? b.words.slice(0, MAX_WORDS) : "";
  if (words.trim().length < MIN_WORDS) return bad("Write a few lines first.");
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  const db = serviceClient();
  if (!apiKey || !db) return bad("Tia isn't set up on this server.", UNAVAILABLE);
  const input = subjectsInput({ newsletter: name, title, words });
  const rpc = (fn: string, args: Record<string, unknown>) => db.rpc(fn, args);
  try {
    const r = await cachedStep(rpc, ws, "newsletter_subjects", hashKey(SUBJECTS_MODEL, "subjects-1", topic, input), async () => {
      const client = new Anthropic({ apiKey, maxRetries: RETRIES, timeout: TIMEOUT_MS });
      const msg = await client.messages.create({ model: SUBJECTS_MODEL, max_tokens: MAX_TOKENS, system: SUBJECTS_SYSTEM, messages: [{ role: "user", content: input }] });
      const answer = msg.content.map((c) => (c.type === "text" ? c.text : "")).join("\n");
      const titles = readSubjects(answer);
      if (!titles.length) throw new UserError("Tia had no titles this time. Try again.");
      return { result: titles, model: SUBJECTS_MODEL, usage: usageOf(msg.usage) };
    });
    return Response.json({ titles: r.result });
  } catch (e) {
    return bad(publicMessage(e), UNAVAILABLE);
  }
}
