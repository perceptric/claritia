// A small MCP server over Streamable HTTP, answering with plain JSON (no streaming, no sessions).
// Handles initialize, ping, tools/list and tools/call; notifications get no answer.

import { UserError } from "./errors.ts";
import { publicMessage } from "./http.ts";
import type { Scope } from "./apiScopes.ts";
import type { FormSpec } from "./agent/chatForm.ts";

export const MCP_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

export type ToolResult = { text: string; data?: unknown; isError?: boolean };
export type Tool<C> = {
  name: string;
  title: string;
  description: string;
  /** What outside apps read in place of `description`, when that one guides Tia: only what the tool does (docs/mcp.md). */
  about?: string;
  inputSchema: Record<string, unknown>;
  readOnly?: boolean;
  /** It sends, publishes or replaces what was there, so an app asks the person first. */
  destructive?: boolean;
  /** It reaches people or sites outside the workspace. */
  openWorld?: boolean;
  /** The API key scope that covers it. Without one, only a key with full access may use it (keyRefusal, apiAuth.ts). */
  scope?: Scope;
  /** For Tia's Confirm card: the call pinned to exactly what it will change, and the card's words. Throws when it can't be
   * done; null when this one needs no card. */
  confirm?: (ctx: C, args: Record<string, unknown>) => Promise<{ args: Record<string, unknown>; summary: string } | null>;
  /** Waits for a Confirm card that any member may press. Sends and publishing are for owners (CONFIRM_TOOLS, agent.ts). */
  memberConfirm?: boolean;
  /** Answers with a form the person fills in, in place of running; `run` then gets what they said as `answers`. */
  form?: (ctx: C, args: Record<string, unknown>) => Promise<{ args: Record<string, unknown>; form: FormSpec }>;
  run: (ctx: C, args: Record<string, unknown>) => Promise<ToolResult>;
};

type Message = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
type Reply = { jsonrpc: "2.0"; id: string | number | null; result?: unknown; error?: { code: number; message: string } };

/** A tool's mistake the agent can fix (a bad argument, a missing test): shown as an error result, not a crash. */
/** A tool's answer to the agent when a call can't be done, in words written for it. */
export class ToolError extends UserError {}

export function mcpServer<C>(opts: { name: string; title: string; version: string; instructions: string; tools: Tool<C>[]; /** Why this caller can't use a tool, or null. A tool it can't use isn't listed. */ refuse?: (ctx: C, tool: Tool<C>) => string | null }) {
  const byName = new Map(opts.tools.map((t) => [t.name, t]));
  const ok = (id: Reply["id"], result: unknown): Reply => ({ jsonrpc: "2.0", id, result });
  const fail = (id: Reply["id"], code: number, message: string): Reply => ({ jsonrpc: "2.0", id, error: { code, message } });

  async function one(ctx: C, m: Message): Promise<Reply | null> {
    if (!m || typeof m !== "object" || m.jsonrpc !== "2.0") return fail(null, -32600, "Not a JSON-RPC 2.0 message.");
    // Notifications and replies to us need no answer.
    if (m.id === undefined || m.id === null || typeof m.method !== "string") return null;
    const id = m.id;
    switch (m.method) {
      case "initialize": {
        const asked = String(m.params?.protocolVersion ?? "");
        return ok(id, {
          protocolVersion: MCP_VERSIONS.includes(asked) ? asked : MCP_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: opts.name, title: opts.title, version: opts.version },
          instructions: opts.instructions,
        });
      }
      case "ping":
        return ok(id, {});
      case "tools/list":
        return ok(id, {
          tools: opts.tools.filter((t) => !opts.refuse?.(ctx, t)).map((t) => ({
            name: t.name,
            title: t.title,
            description: t.about ?? t.description,
            inputSchema: t.inputSchema,
            annotations: { title: t.title, readOnlyHint: !!t.readOnly, destructiveHint: !!t.destructive, openWorldHint: !!t.openWorld },
          })),
        });
      case "tools/call": {
        const tool = byName.get(String(m.params?.name ?? ""));
        if (!tool) return fail(id, -32602, `Unknown tool: ${m.params?.name}`);
        const no = opts.refuse?.(ctx, tool);
        if (no) return ok(id, { content: [{ type: "text", text: no }], isError: true });
        const args = m.params?.arguments;
        if (args !== undefined && (typeof args !== "object" || args === null || Array.isArray(args))) return fail(id, -32602, "arguments must be an object.");
        try {
          const r = await tool.run(ctx, (args ?? {}) as Record<string, unknown>);
          return ok(id, { content: [{ type: "text", text: r.text }], ...(r.data !== undefined ? { structuredContent: r.data } : {}), isError: !!r.isError });
        } catch (e) {
          // A tool error goes back as a result the agent can read and act on: our own words, or a reference.
          return ok(id, { content: [{ type: "text", text: publicMessage(e) }], isError: true });
        }
      }
      default:
        return fail(id, -32601, `Unknown method: ${m.method}`);
    }
  }

  /** Answer an HTTP POST body: one message or a batch. Null means 202 with no body. */
  return async function handle(ctx: C, body: string): Promise<unknown | null> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      return fail(null, -32700, "The body isn't JSON.");
    }
    if (Array.isArray(parsed)) {
      const replies = (await Promise.all(parsed.map((m) => one(ctx, m as Message)))).filter((r): r is Reply => !!r);
      return replies.length ? replies : null;
    }
    return one(ctx, parsed as Message);
  };
}
