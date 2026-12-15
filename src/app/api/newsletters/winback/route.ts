import Anthropic from "@anthropic-ai/sdk";
import { cachedStep, hashKey, usageOf } from "@/lib/ai/cache";
import { linkBase } from "@/lib/email/render";
import { homePath } from "@/lib/newsletters/paths";
import type { AiInput } from "@/lib/newsletters/tia";
import { plainWinback, readWinback, winbackBody, winbackInput, WINBACK_MODEL, WINBACK_SYSTEM, type WinbackEmail } from "@/lib/newsletters/winback";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";
import { bad, fail } from "@/lib/http";

// Win them back (docs/transactional-newsletter-v4-plan.md K7): POST { topicId } answers { workflowId }. Any member.
// Makes the newsletter's win-back list and its ready-made workflow once (a second call returns the same one), with
// the two emails written by Tia in the newsletter's voice (Sonnet through the step cache, keyed by the newsletter's
// name, description and recent posts) or plain ones when there's no answer. The screen then makes it live
// (/api/workflows/publish) and starts it (newsletter_winback_start).

const MAX_TOKENS = 1200;
const TIMEOUT_MS = 45_000;
const RETRIES = 2;
const NOT_FOUND = 404;

type Cold = { workflow: string | null; workflow_status: string | null };

async function writeEmails(ws: string, topic: string, name: string): Promise<WinbackEmail[]> {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  const db = serviceClient();
  if (!apiKey || !db) return plainWinback(name);
  const facts = await db.rpc("publication_ai_input", { p_topic: topic });
  if (facts.error || !facts.data) return plainWinback(name);
  const input = winbackInput(facts.data as AiInput);
  const rpc = (fn: string, args: Record<string, unknown>) => db.rpc(fn, args);
  try {
    const r = await cachedStep(rpc, ws, "newsletter_winback", hashKey(WINBACK_MODEL, "winback-1", topic, input), async () => {
      const client = new Anthropic({ apiKey, maxRetries: RETRIES, timeout: TIMEOUT_MS });
      const msg = await client.messages.create({ model: WINBACK_MODEL, max_tokens: MAX_TOKENS, system: WINBACK_SYSTEM, messages: [{ role: "user", content: input }] });
      const answer = msg.content.map((c) => (c.type === "text" ? c.text : "")).join("\n");
      return { result: readWinback(answer), model: WINBACK_MODEL, usage: usageOf(msg.usage) };
    });
    return r.result ?? plainWinback(name);
  } catch {
    return plainWinback(name);
  }
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await request.json().catch(() => ({}))) as { topicId?: unknown };
  const topic = typeof b.topicId === "string" && isUuid(b.topicId) ? b.topicId : null;
  if (!topic) return bad("Newsletter not found.", NOT_FOUND);
  const pub = await auth.sb.from("publications").select("workspace_id, slug").eq("topic_id", topic).maybeSingle();
  if (pub.error || !pub.data) return bad("Newsletter not found.", NOT_FOUND);
  const { workspace_id: ws, slug } = pub.data as { workspace_id: string; slug: string };
  const cold = await auth.sb.rpc("publication_cold", { p_topic: topic });
  if (cold.error) return fail(cold.error);
  const had = cold.data as Cold;
  if (had.workflow && had.workflow_status) return Response.json({ workflowId: had.workflow });

  const list = await auth.sb.rpc("newsletter_winback_list", { p_topic: topic });
  if (list.error) return fail(list.error);
  const topicRow = await auth.sb.from("topics").select("name").eq("id", topic).maybeSingle();
  const name = String((topicRow.data as { name?: string } | null)?.name ?? "this newsletter");
  const emails = await writeEmails(ws, topic, name);
  const body = winbackBody(String(list.data), emails, `${linkBase()}${homePath(slug)}`);
  const saved = await auth.sb.rpc("workflow_save", { p_ws: ws, p_id: null, p_name: `${name} win back`, p_draft: body, p_revision: null });
  if (saved.error) return fail(saved.error);
  const workflowId = (saved.data as { id: string }).id;
  const kept = await auth.sb.rpc("newsletter_winback_save", { p_topic: topic, p_workflow: workflowId });
  if (kept.error) return fail(kept.error);
  return Response.json({ workflowId });
}
