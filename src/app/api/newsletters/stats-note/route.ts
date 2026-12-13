import Anthropic from "@anthropic-ai/sdk";
import { cachedStep, hashKey, usageOf } from "@/lib/ai/cache";
import { NOTE_MODEL, NOTE_SYSTEM, readStatsNote, statsNoteInput, type StatsFacts } from "@/lib/newsletters/tia";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";
import { bad } from "@/lib/http";

// Tia's note on Stats (docs/newsletter-v3-plan.md): POST { topicId, days } answers { note }. Any member: the numbers
// are read as the member, so nobody gets a note on a newsletter they can't see. Claude Haiku through the step cache,
// keyed by the numbers themselves, so the same numbers never cost a second call. No key or no answer gives no note.

const MAX_TOKENS = 200;
const TIMEOUT_MS = 20_000;
const RETRIES = 2;
const NOT_FOUND = 404;
const SPANS = new Set([7, 30, 90]);
const DEFAULT_DAYS = 30;

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await request.json().catch(() => ({}))) as { topicId?: unknown; days?: unknown };
  const topic = typeof b.topicId === "string" && isUuid(b.topicId) ? b.topicId : null;
  if (!topic) return bad("Newsletter not found.", NOT_FOUND);
  const days = typeof b.days === "number" && SPANS.has(b.days) ? b.days : DEFAULT_DAYS;
  const stats = await auth.sb.rpc("publication_stats", { p_topic: topic, p_days: days });
  if (stats.error || !stats.data) return bad("Newsletter not found.", NOT_FOUND);
  const pub = await auth.sb.from("publications").select("workspace_id").eq("topic_id", topic).maybeSingle();
  const ws = (pub.data as { workspace_id: string } | null)?.workspace_id;
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  const db = serviceClient();
  if (!apiKey || !db || !ws) return Response.json({ note: "" });
  const input = statsNoteInput(stats.data as StatsFacts);
  const rpc = (fn: string, args: Record<string, unknown>) => db.rpc(fn, args);
  try {
    const r = await cachedStep(rpc, ws, "newsletter_stats_note", hashKey(NOTE_MODEL, "stats-note-1", topic, input), async () => {
      const client = new Anthropic({ apiKey, maxRetries: RETRIES, timeout: TIMEOUT_MS });
      const msg = await client.messages.create({ model: NOTE_MODEL, max_tokens: MAX_TOKENS, system: NOTE_SYSTEM, messages: [{ role: "user", content: input }] });
      const answer = msg.content.map((c) => (c.type === "text" ? c.text : "")).join("\n");
      return { result: readStatsNote(answer), model: NOTE_MODEL, usage: usageOf(msg.usage) };
    });
    return Response.json({ note: r.result });
  } catch {
    return Response.json({ note: "" });
  }
}
