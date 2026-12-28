import { bodyOf } from "@/lib/body";
import Anthropic from "@anthropic-ai/sdk";
import { cachedStep, hashKey, OutOfCredits, usageOf } from "@/lib/ai/cache";
import { isMember } from "@/lib/contacts/server";
import { EMAIL_CHAT_MODEL } from "@/lib/design/email/chat";
import { readRuleAnswer, RULE_CHOICES_MAX, RULE_SYSTEM, ruleMessage, type Opt, type RuleChoices } from "@/lib/emails/campaignRule";
import { checkRule, type Rule } from "@/lib/emails/segmentSql";
import { bad, publicMessage } from "@/lib/http";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";

// Tia's box in a campaign's filter (docs/campaign-page-plan.md 2): POST { workspaceId, text, rule? } answers { rule }
// (null for everyone) or { error }. The workspace's names and ids (fields, tags, lists, segments, workflows, forms,
// sent emails, API events and topics, up to 200 of each) go to Claude with the sentence and the filter so far, through
// the step cache, so the same request replays without calling the model; the month's AI credits stop it as they stop
// the email chat. The answer is kept only when the whitelist takes it and every id in it is one of those listed.
// About $0.006 a sentence (docs/campaign-page-plan.md 6).

const TEXT_MAX = 500;
const OUT_TOKENS = 600;
const TIMEOUT_MS = 30_000;
const DAY_CHARS = 10;
const NOT_FOUND = 404;
const SERVER = 500;
const NO_AI = 503;
const NO_CREDITS = 402;
const AI_FAILED = 502;
type Db = NonNullable<ReturnType<typeof serviceClient>>;

const opts = (rows: unknown, id: string, label: string): Opt[] =>
  ((rows ?? []) as Record<string, unknown>[]).map((r) => ({ value: String(r[id] ?? ""), label: String(r[label] ?? "") })).filter((o) => o.value);

/** The workspace's names and ids a rule can pick from, read with the service key (the route checked membership). */
async function loadChoices(db: Db, ws: string): Promise<RuleChoices> {
  const cap = RULE_CHOICES_MAX;
  const [tags, fields, lists, segments, forms, workflows, posts, topics, events] = await Promise.all([
    db.from("tags").select("id, name").eq("workspace_id", ws).order("name").limit(cap),
    db.from("fields").select("key, label").eq("workspace_id", ws).eq("object", "contact").order("position").limit(cap),
    db.from("lists").select("id, name").eq("workspace_id", ws).order("name").limit(cap),
    db.from("segments").select("id, name").eq("workspace_id", ws).not("rule", "is", null).order("name").limit(cap),
    db.from("forms").select("id, name").eq("workspace_id", ws).order("name").limit(cap),
    db.from("workflows").select("id, name").eq("workspace_id", ws).order("name").limit(cap),
    db.from("emails").select("id, subject").eq("workspace_id", ws).eq("kind", "broadcast").neq("status", "draft").order("updated_at", { ascending: false }).limit(cap),
    db.from("topics").select("id, name").eq("workspace_id", ws).order("name").limit(cap),
    db.rpc("api_event_names", { p_ws: ws }),
  ]);
  const failed = [tags, fields, lists, segments, forms, workflows, posts, topics, events].find((r) => r.error);
  if (failed?.error) throw new Error(failed.error.message);
  return {
    tags: opts(tags.data, "id", "name"),
    fields: opts(fields.data, "key", "label"),
    lists: opts(lists.data, "id", "name"),
    segments: opts(segments.data, "id", "name"),
    forms: opts(forms.data, "id", "name"),
    workflows: opts(workflows.data, "id", "name"),
    posts: opts(posts.data, "id", "subject"),
    topics: opts(topics.data, "id", "name"),
    events: opts(events.data, "name", "name").slice(0, cap),
  };
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await bodyOf(request)) as { workspaceId?: unknown; text?: unknown; rule?: unknown; today?: unknown };
  if (!(await isMember(auth, b.workspaceId))) return bad("Workspace not found.", NOT_FOUND);
  const ws = b.workspaceId as string;
  const text = typeof b.text === "string" ? b.text.trim().slice(0, TEXT_MAX) : "";
  if (!text) return bad("Describe the recipients.");
  const checked = b.rule ? checkRule(b.rule) : null;
  const rule: Rule | null = checked && "rule" in checked ? checked.rule : null;
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", SERVER);
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) return bad("The AI isn't configured on the server (ANTHROPIC_API_KEY).", NO_AI);

  try {
    const choices = await loadChoices(db, ws);
    // The person's own day, so "this month" counts from their date; the server's when it's missing.
    const today = typeof b.today === "string" && b.today.length === DAY_CHARS ? b.today : new Date().toISOString().slice(0, DAY_CHARS);
    const message = ruleMessage({ text, rule, choices, today });
    const rpc = (fn: string, args: Record<string, unknown>) => db.rpc(fn, args);
    const key = hashKey(EMAIL_CHAT_MODEL, "rule-1", RULE_SYSTEM, message);
    const step = await cachedStep(rpc, ws, "email_rule", key, async () => {
      const client = new Anthropic({ apiKey, maxRetries: 1, timeout: TIMEOUT_MS });
      const msg = await client.messages.create({
        model: EMAIL_CHAT_MODEL,
        max_tokens: OUT_TOKENS,
        system: [{ type: "text", text: RULE_SYSTEM, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: message }],
      });
      const answer = msg.content.map((c) => (c.type === "text" ? c.text : "")).join("\n");
      const result = readRuleAnswer(answer, choices);
      return { result, model: EMAIL_CHAT_MODEL, usage: usageOf(msg.usage), keep: "rule" in result };
    });
    return Response.json(step.result);
  } catch (e) {
    if (e instanceof OutOfCredits) return bad(e.message, NO_CREDITS);
    return bad(publicMessage(e), AI_FAILED);
  }
}
