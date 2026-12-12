import { isMember } from "@/lib/contacts/server";
import { agentConfirm, agentTurn, type AgentDeps, type AgentMsg, type PageCtx, type Pending } from "@/lib/agent/agent";
import { AGENT_TOOLS } from "@/lib/agent/tools";
import { claudeChat } from "@/lib/forms/claude";
import { bad, publicMessage } from "@/lib/http";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";

// Ask Tia, the agent bar (docs/audienceful-gaps-plan.md G10). Chats are kept for each person (agent_chats, 190).
//   GET ?workspaceId= → { chat }: the person's latest chat.
//   POST { workspaceId, chatId?, message, page? } → { chat }: one turn; a send, schedule or publish comes back as
//     chat.pending (a Confirm card) and doesn't run.
//   POST { workspaceId, chatId, confirm: token } → { chat }: runs the waiting action when the token matches.
//   POST { workspaceId, chatId, cancel: token } → { chat }: drops it.
//   POST { workspaceId, fresh: true } → { chat: null }: the next message starts a new chat.

export const maxDuration = 60;
const KEEP = 40;
const TITLE = 80;

type Chat = { id: string; title: string; messages: AgentMsg[]; pending: Pending | null };
const shown = (c: Chat | null) => (c ? { id: c.id, title: c.title, messages: c.messages, pending: c.pending ? { token: c.pending.token, summary: c.pending.summary } : null } : null);

function pageOf(v: unknown): PageCtx | undefined {
  if (!v || typeof v !== "object") return undefined;
  const p = v as Record<string, unknown>;
  const s = (x: unknown) => (typeof x === "string" ? x.slice(0, 120) : undefined);
  return s(p.route) ? { route: s(p.route)!, id: s(p.id), title: s(p.title) } : undefined;
}

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const ws = new URL(request.url).searchParams.get("workspaceId") ?? "";
  if (!(await isMember(auth, ws))) return bad("Workspace not found.", 404);
  const { data } = await auth.sb.from("agent_chats").select("id, title, messages, pending").eq("workspace_id", ws).eq("user_id", auth.user.id).order("updated_at", { ascending: false }).limit(1).maybeSingle();
  return Response.json({ chat: shown(data as Chat | null) }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await request.json().catch(() => ({}))) as { workspaceId?: unknown; chatId?: unknown; message?: unknown; page?: unknown; confirm?: unknown; cancel?: unknown; fresh?: unknown };
  const ws = typeof b.workspaceId === "string" && isUuid(b.workspaceId) ? b.workspaceId : "";
  const role = ws ? await isMember(auth, ws) : null;
  if (!role) return bad("Workspace not found.", 404);
  if (b.fresh === true) return Response.json({ chat: null });
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", 500);

  let chat: Chat | null = null;
  if (typeof b.chatId === "string" && isUuid(b.chatId)) {
    const { data } = await db.from("agent_chats").select("id, title, messages, pending").eq("id", b.chatId).eq("workspace_id", ws).eq("user_id", auth.user.id).maybeSingle();
    chat = data as Chat | null;
    if (!chat) return bad("Chat not found.", 404);
  }
  const deps: AgentDeps = {
    model: claudeChat(),
    rpc: (fn, args) => db.rpc(fn, args),
    ctx: { sb: db, keyId: "", workspaceId: ws, userId: auth.user.id },
    role,
    tools: AGENT_TOOLS,
  };
  const save = async (c: { title: string; messages: AgentMsg[]; pending: Pending | null }) => {
    const row = { title: c.title, messages: c.messages.slice(-KEEP), pending: c.pending, updated_at: new Date().toISOString() };
    if (chat) {
      const { error } = await db.from("agent_chats").update(row).eq("id", chat.id);
      if (error) throw error;
      return { ...chat, ...row };
    }
    const { data, error } = await db.from("agent_chats").insert({ ...row, workspace_id: ws, user_id: auth.user.id }).select("id, title, messages, pending").single();
    if (error) throw error;
    return data as Chat;
  };

  try {
    if (typeof b.confirm === "string" || typeof b.cancel === "string") {
      if (!chat) return bad("Chat not found.", 404);
      if (typeof b.cancel === "string") {
        if (chat.pending?.token !== b.cancel) return Response.json({ chat: shown(chat) });
        return Response.json({ chat: shown(await save({ title: chat.title, messages: [...chat.messages, { role: "assistant", text: "Canceled. Nothing was sent." }], pending: null })) });
      }
      const r = await agentConfirm(deps, chat.pending, b.confirm as string);
      return Response.json({ chat: shown(await save({ title: chat.title, messages: [...chat.messages, { role: "assistant", text: r.reply }], pending: r.ok || chat.pending?.token !== b.confirm ? null : chat.pending })) });
    }
    const message = typeof b.message === "string" ? b.message.trim() : "";
    if (!message) return bad("Ask something.");
    const history = chat?.messages ?? [];
    const out = await agentTurn(deps, { message, history, page: pageOf(b.page) });
    const reply = out.reply || (out.pending ? "This needs your OK." : "Done.");
    const title = chat?.title || message.slice(0, TITLE);
    return Response.json({ chat: shown(await save({ title, messages: [...history, { role: "user", text: message }, { role: "assistant", text: reply }], pending: out.pending })) });
  } catch (e) {
    return bad(publicMessage(e), 502);
  }
}
