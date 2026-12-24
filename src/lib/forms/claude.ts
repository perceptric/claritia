import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { CHAT_MODEL, type Model } from "../ai/chatModel.ts";

export { CHAT_MODEL, type Model };

// The app's chat model call: Claude Sonnet 5.5 with adaptive thinking at medium effort, and the server-side fallback for
// a declined request. Null when ANTHROPIC_API_KEY isn't set.
// One client per process (and per key): 45 s a call and one retry, so a chat turn can't hold a request for minutes.
let shared: { apiKey: string; client: Anthropic } | null = null;

/** `model`: one of Tia's models (TIA_MODELS); the env's FORMS_CHAT_MODEL or Sonnet when left out. Haiku has no
 * server-side fallback, so it goes without one. */
export function claudeChat(model?: string): Model | null {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) return null;
  if (shared?.apiKey !== apiKey) shared = { apiKey, client: new Anthropic({ apiKey, maxRetries: 1, timeout: 45_000 }) };
  const client = shared.client;
  return (p) =>
    client.beta.messages.create({
      model: model || process.env.FORMS_CHAT_MODEL?.trim() || CHAT_MODEL,
      max_tokens: 8000,
      thinking: { type: "adaptive" },
      output_config: { effort: "medium" },
      ...(model?.startsWith("claude-haiku") ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }),
      ...(p.cacheChat ? { cache_control: { type: "ephemeral" as const } } : {}),
      system: p.system,
      tools: p.tools,
      messages: p.messages,
    });
}
