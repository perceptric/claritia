// Ask Tia (docs/audienceful-gaps-plan.md G10): the agent bar on every page. Tia uses the same tools as the MCP server
// (forms, routing and emails), acting for the signed-in person with their role. Every model call goes through the
// step cache, so a chat replayed with the same data never calls the model again. A tool that sends, schedules or
// publishes is never run by the model: it becomes a Confirm card, and only the card's token runs it (agentConfirm).

import { randomBytes } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import type { ApiCaller } from "../apiAuth.ts";
import { addUsage, cachedStep, hashKey, usageOf, type Usage } from "../ai/cache.ts";
import { CHAT_MODEL, type Model } from "../ai/chatModel.ts";
import type { Rpc } from "../jobs.ts";
import { publicMessage } from "../http.ts";
import type { Tool } from "../mcpProtocol.ts";

export const AGENT_MODEL = CHAT_MODEL;
/** Tools that send, schedule or make something live: a Confirm card first, and only for owners. */
export const CONFIRM_TOOLS = new Set(["send_test", "schedule_campaign", "send_email", "publish_form", "send_test_email"]);
const MAX_ROUNDS = 6;
const MAX_HISTORY = 12;
const MAX_TEXT = 4000;
const MAX_RESULT = 8000;
const TOKEN_BYTES = 12;

export type AgentMsg = { role: "user" | "assistant"; text: string };
export type Pending = { token: string; tool: string; args: Record<string, unknown>; summary: string };
export type PageCtx = { route: string; id?: string; title?: string };
export type AgentDeps = { model: Model | null; rpc: Rpc; ctx: ApiCaller & { userId: string }; role: string | null; tools: Tool<ApiCaller>[] };
export type TurnOut = { reply: string; pending: Pending | null; ran: string[]; usage: Usage };

const SYSTEM = [
  "You are Tia, the assistant inside Claritia: forms that turn visitors into leads, meetings that book them, and workflows and emails that follow up.",
  "Answer questions about the account by calling the tools, then reply in two or three short sentences with the numbers that matter. Never guess a number a tool can tell you.",
  "Do work when asked: write emails, make and edit forms, explain routing. Drafts are safe to change.",
  "Sending, scheduling and publishing show the person a Confirm card: call the tool with the right arguments and say in one sentence what will happen. Don't ask in words first.",
  "Plain words, no markdown headings, no emoji.",
].join("\n");

const zero = (): Usage => ({ input: 0, output: 0, cache_read: 0, cache_write: 0 });

/** The tool list as the model sees it, cached as one block. */
export function toolDefs(tools: Tool<ApiCaller>[]): Anthropic.Beta.BetaTool[] {
  return tools.map((t, i) => ({
    name: t.name,
    description: `${t.title}. ${t.description}`.slice(0, 1000),
    input_schema: t.inputSchema as Anthropic.Beta.BetaTool["input_schema"],
    ...(i === tools.length - 1 ? { cache_control: { type: "ephemeral" as const } } : {}),
  }));
}

/** One line for the Confirm card: the tool and what it was given. */
export function summaryOf(tool: Tool<ApiCaller>, args: Record<string, unknown>): string {
  const parts = Object.entries(args)
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .map(([k, v]) => `${k.replace(/_/g, " ")}: ${typeof v === "string" ? v : JSON.stringify(v)}`.slice(0, 160));
  return [tool.title, ...parts].join(" · ").slice(0, 600);
}

const pageLine = (p?: PageCtx) => (p ? `The person is on ${p.title || p.route}${p.id ? ` (${p.route}/${p.id})` : ""}.` : "");

/** One turn: the person's words, tool calls in order, and Tia's reply or a Confirm card. */
export async function agentTurn(d: AgentDeps, input: { message: string; history: AgentMsg[]; page?: PageCtx }): Promise<TurnOut> {
  if (!d.model) return { reply: "The AI isn't set up on this server.", pending: null, ran: [], usage: zero() };
  const byName = new Map(d.tools.map((t) => [t.name, t]));
  const defs = toolDefs(d.tools);
  const system: Anthropic.Beta.BetaTextBlockParam[] = [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }];
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    ...input.history.slice(-MAX_HISTORY).map((h) => ({ role: h.role, content: h.text.slice(0, MAX_TEXT) }) as Anthropic.Beta.BetaMessageParam),
    { role: "user", content: `${pageLine(input.page)}\n\n${input.message.slice(0, MAX_TEXT)}`.trim() },
  ];
  while (messages.length && messages[0]!.role !== "user") messages.shift();
  let usage = zero();
  const ran: string[] = [];
  const said: string[] = [];

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const key = hashKey(AGENT_MODEL, "agent-1", SYSTEM, defs, messages, d.ctx.userId);
    const step = await cachedStep(d.rpc, d.ctx.workspaceId, "agent_chat", key, async () => {
      const res = await d.model!({ system, tools: defs, messages });
      return { result: { content: res.content, stop: res.stop_reason }, model: AGENT_MODEL, usage: usageOf(res.usage), keep: res.stop_reason !== "refusal" };
    });
    usage = addUsage(usage, step.usage);
    const { content, stop } = step.result as { content: Anthropic.Beta.BetaContentBlock[]; stop: string | null };
    if (stop === "refusal") return { reply: "I can't help with that one.", pending: null, ran, usage };
    const text = content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
    if (text) said.push(text);
    const calls = content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (!calls.length || stop !== "tool_use") return { reply: said.join("\n\n") || "Done.", pending: null, ran, usage };

    messages.push({ role: "assistant", content: content as Anthropic.Beta.BetaContentBlockParam[] });
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const c of calls) {
      const tool = byName.get(c.name);
      const args = (c.input ?? {}) as Record<string, unknown>;
      if (!tool) {
        results.push({ type: "tool_result", tool_use_id: c.id, content: `No tool called ${c.name}.`, is_error: true });
        continue;
      }
      if (CONFIRM_TOOLS.has(tool.name)) {
        // Never run here. An owner gets a Confirm card; anyone else is told no.
        if (d.role !== "owner") {
          results.push({ type: "tool_result", tool_use_id: c.id, content: "Only a workspace owner can send, schedule or publish. Tell the person to ask an owner.", is_error: true });
          continue;
        }
        const pending: Pending = { token: randomBytes(TOKEN_BYTES).toString("base64url"), tool: tool.name, args, summary: summaryOf(tool, args) };
        return { reply: said.join("\n\n"), pending, ran, usage };
      }
      try {
        const r = await tool.run(d.ctx, args);
        ran.push(tool.name);
        results.push({ type: "tool_result", tool_use_id: c.id, content: r.text.slice(0, MAX_RESULT), ...(r.isError ? { is_error: true } : {}) });
      } catch (e) {
        results.push({ type: "tool_result", tool_use_id: c.id, content: publicMessage(e).slice(0, MAX_RESULT), is_error: true });
      }
    }
    messages.push({ role: "user", content: results });
  }
  return { reply: said.join("\n\n") || "That took too many steps. Try asking in smaller parts.", pending: null, ran, usage };
}

/** The person pressed Confirm: run the action the card holds, if the token is the one Tia gave. */
export async function agentConfirm(d: AgentDeps, pending: Pending | null, token: string): Promise<{ reply: string; ok: boolean }> {
  if (!pending || !token || pending.token !== token) return { reply: "That action isn't waiting any more.", ok: false };
  if (d.role !== "owner") return { reply: "Only a workspace owner can send, schedule or publish.", ok: false };
  const tool = d.tools.find((t) => t.name === pending.tool);
  if (!tool || !CONFIRM_TOOLS.has(tool.name)) return { reply: "That action isn't waiting any more.", ok: false };
  try {
    const r = await tool.run(d.ctx, pending.args);
    return { reply: r.text, ok: !r.isError };
  } catch (e) {
    return { reply: publicMessage(e), ok: false };
  }
}
