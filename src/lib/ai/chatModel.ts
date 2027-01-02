// The model the app's chats run on (email, routing, scoring and workflows), and the shape of one chat call. Kept apart
// from the client (src/lib/forms/claude.ts), so code and tests can name them without loading the server's client.

import type Anthropic from "@anthropic-ai/sdk";

export const CHAT_MODEL = "claude-sonnet-5-5";
/**
 * The models a person can pick in Tia's chat box, best first. `credits`: how many times a step's AI credits each one
 * uses (docs/pricing.md, Credits by model), shown in its hint.
 */
export const TIA_MODELS = [
  { id: "claude-opus-5-5", name: "Opus 5.5", hint: "Best for plans and long emails. 4 credits a step", credits: 4 },
  { id: "claude-sonnet-5-5", name: "Sonnet 5.5", hint: "Smarter, for harder work. 2 credits a step", credits: 2 },
  { id: "claude-haiku-5-5", name: "Haiku 5.5", hint: "Quickest, for most work. 1 credit a step", credits: 1 },
] as const;
export type TiaModel = (typeof TIA_MODELS)[number]["id"];
/** What Tia's chat box starts on, and a question with no model uses. */
export const TIA_MODEL: TiaModel = "claude-haiku-5-5";
/** A picked model, or the default when it isn't one of Tia's. */
export const tiaModelOf = (v: unknown): TiaModel => TIA_MODELS.find((m) => m.id === v)?.id ?? TIA_MODEL;
/** How many times a step's credits this model uses. */
export const modelCredits = (id: string): number => TIA_MODELS.find((m) => m.id === id)?.credits ?? 1;
/**
 * One chat call: the system prompt, the tools and the messages so far. Tests pass a fake. `cacheChat` marks the end of the
 * messages for Claude's prompt cache, for a turn that sends them again on its next call.
 */
export type Model = (params: { system: Anthropic.Beta.BetaTextBlockParam[]; tools: Anthropic.Beta.BetaTool[]; messages: Anthropic.Beta.BetaMessageParam[]; cacheChat?: boolean }) => Promise<Anthropic.Beta.BetaMessage>;
