// The model the app's chats run on (email, routing, scoring and workflows), and the shape of one chat call. Kept apart
// from the client (src/lib/forms/claude.ts), so code and tests can name them without loading the server's client.

import type Anthropic from "@anthropic-ai/sdk";

export const CHAT_MODEL = "claude-sonnet-5-5";
/** The models a person can pick in Tia's chat box, best first. Sonnet is the default. */
export const TIA_MODELS = [
  { id: "claude-opus-5-5", name: "Opus 5.5", hint: "Best for plans and long emails" },
  { id: "claude-sonnet-5-5", name: "Sonnet 5.5", hint: "Fast and smart, for most work" },
  { id: "claude-haiku-5-5", name: "Haiku 5.5", hint: "Quickest, for short edits" },
] as const;
export type TiaModel = (typeof TIA_MODELS)[number]["id"];
/** A picked model, or the default when it isn't one of Tia's. */
export const tiaModelOf = (v: unknown): TiaModel => TIA_MODELS.find((m) => m.id === v)?.id ?? CHAT_MODEL;
/**
 * One chat call: the system prompt, the tools and the messages so far. Tests pass a fake. `cacheChat` marks the end of the
 * messages for Claude's prompt cache, for a turn that sends them again on its next call.
 */
export type Model = (params: { system: Anthropic.Beta.BetaTextBlockParam[]; tools: Anthropic.Beta.BetaTool[]; messages: Anthropic.Beta.BetaMessageParam[]; cacheChat?: boolean }) => Promise<Anthropic.Beta.BetaMessage>;
