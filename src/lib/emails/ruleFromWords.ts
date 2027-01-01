import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cachedStep, hashKey, usageOf } from "../ai/cache.ts";
import { EMAIL_CHAT_MODEL } from "../design/email/chat.ts";
import { readRuleAnswer, RULE_CHOICES_MAX, RULE_SYSTEM, ruleMessage, type Opt, type RuleChoices } from "./campaignRule.ts";
import type { Rule } from "./segmentSql.ts";

// A filter from a sentence, for a campaign's recipients (src/app/api/emails/rule) and for a segment Tia saves
// (docs/tia-data-plan.md): through the step cache, and kept only when every id in it is one the workspace has.

const OUT_TOKENS = 600;
const TIMEOUT_MS = 30_000;

const opts = (rows: unknown, id: string, label: string): Opt[] =>
  ((rows ?? []) as Record<string, unknown>[]).map((r) => ({ value: String(r[id] ?? ""), label: String(r[label] ?? "") })).filter((o) => o.value);

/** The workspace's names and ids a rule can pick from, read with the service key (the route checked membership). */
async function loadChoices(db: SupabaseClient, ws: string): Promise<RuleChoices> {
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

/** The filter a sentence asks for, or why there isn't one. `rule` is the filter so far; `today` the person's own day. */
export async function ruleFromWords(db: SupabaseClient, ws: string, apiKey: string, o: { text: string; rule: Rule | null; today: string }): Promise<ReturnType<typeof readRuleAnswer>> {
  const choices = await loadChoices(db, ws);
  const message = ruleMessage({ ...o, choices });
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
  return step.result;
}
