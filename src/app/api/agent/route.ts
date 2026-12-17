import { isMember } from "@/lib/contacts/server";
import { agentConfirm, agentTurn, type AgentDeps, type AgentMsg, type PageCtx, type Pending } from "@/lib/agent/agent";
import { agentTools } from "@/lib/agent/tools";
import { memoryLines } from "@/lib/agent/campaignTools";
import { skillIndex } from "@/lib/agent/skills";
import { suiteConnected, SUITE_LABEL, type SuiteApp } from "@/lib/agent/suite";
import { tiaModelOf } from "@/lib/ai/chatModel";
import { claudeChat } from "@/lib/forms/claude";
import { bad, publicMessage } from "@/lib/http";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";
import { madePlanOf } from "@/lib/campaigns/shape";

// Ask Tia, the agent bar (docs/audienceful-gaps-plan.md G10). Chats are kept for each person (agent_chats, 190).
//   GET ?workspaceId= → { chat }: the person's latest chat.
//   POST { workspaceId, chatId?, message, page? } → { chat }: one turn; a send, schedule or publish comes back as
//     chat.pending (a Confirm card) and doesn't run.
//   POST { workspaceId, chatId, confirm: token } → { chat }: runs the waiting action when the token matches.
//   POST { workspaceId, chatId, cancel: token } → { chat }: drops it.
//   POST { workspaceId, fresh: true } → { chat: null }: the next message starts a new chat.
// A campaign's Tia panel passes planId (216): its chats are kept apart from the Ask Tia ones, and Tia is told which
// campaign it's about. Each reply keeps what Tia made (`made`), shown as links under it.

export const maxDuration = 300;
const KEEP = 40;
const TITLE = 80;

type Chat = { id: string; title: string; messages: AgentMsg[]; pending: Pending | null };
const shown = (c: Chat | null) => (c ? { id: c.id, title: c.title, messages: c.messages, pending: c.pending ? { token: c.pending.token, summary: c.pending.summary } : null } : null);

/** The most of an attached file's text Tia reads. */
const FILE_TEXT = 40_000;
const FILE_NAME = 120;

/** A text file the person attached in the chat box: its name and words, cut to size. */
function fileOf(v: unknown): { name: string; text: string } | null {
  if (!v || typeof v !== "object") return null;
  const f = v as { name?: unknown; text?: unknown };
  if (typeof f.name !== "string" || typeof f.text !== "string" || !f.text.trim()) return null;
  return { name: f.name.slice(0, FILE_NAME), text: f.text.slice(0, FILE_TEXT) };
}

function pageOf(v: unknown): PageCtx | undefined {
  if (!v || typeof v !== "object") return undefined;
  const p = v as Record<string, unknown>;
  const s = (x: unknown) => (typeof x === "string" ? x.slice(0, 120) : undefined);
  return s(p.route) ? { route: s(p.route)!, id: s(p.id), title: s(p.title) } : undefined;
}

const planOf = (v: unknown) => (typeof v === "string" && isUuid(v) ? v : null);

/** What this team's chat adds to Tia's instructions: today, her skills, her notes, the apps on and the campaign. */
async function extraFor(ctx: AgentDeps["ctx"], connected: SuiteApp[], planId: string | null): Promise<string> {
  const notes = await memoryLines(ctx);
  const { data: plan } = planId ? await ctx.sb.from("campaign_plans").select("id, name").eq("id", planId).eq("workspace_id", ctx.workspaceId).maybeSingle() : { data: null };
  const p = plan as { id: string; name: string } | null;
  return [
    `Today is ${new Date().toISOString().slice(0, 10)} (UTC).`,
    `Your skills (read one with read_skill before that kind of work):\n${skillIndex()}`,
    notes ? `What you remember about this team:\n${notes}` : "You have no notes about this team yet.",
    connected.includes("capybaroar")
      ? "Social accounts are connected. Every post you write is a draft on the Social calendar (Social in the sidebar) until the person approves it there."
      : "Social accounts aren't connected: for social pieces, add them to the plan and say social accounts are connected in Social › Accounts. Never name the tool behind social accounts.",
    "Campaigns have no blog posts or SEO: never plan, write or offer them",
    p ? `This chat is about the campaign ${p.name} (${p.id}). Work on it unless the person says otherwise.` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const params = new URL(request.url).searchParams;
  const ws = params.get("workspaceId") ?? "";
  if (!(await isMember(auth, ws))) return bad("Workspace not found.", 404);
  const plan = planOf(params.get("planId"));
  const q = auth.sb.from("agent_chats").select("id, title, messages, pending").eq("workspace_id", ws).eq("user_id", auth.user.id);
  const { data } = await (plan ? q.eq("plan_id", plan) : q.is("plan_id", null)).order("updated_at", { ascending: false }).limit(1).maybeSingle();
  return Response.json({ chat: shown(data as Chat | null) }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await request.json().catch(() => ({}))) as { workspaceId?: unknown; chatId?: unknown; planId?: unknown; message?: unknown; page?: unknown; confirm?: unknown; cancel?: unknown; fresh?: unknown; model?: unknown; file?: unknown };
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
  const plan = planOf(b.planId);
  const ctx = { sb: db, keyId: "", workspaceId: ws, userId: auth.user.id };
  const connected = await suiteConnected(db, ws).catch(() => [] as SuiteApp[]);
  const modelId = tiaModelOf(b.model);
  const deps: AgentDeps = {
    model: claudeChat(modelId),
    modelId,
    rpc: (fn, args) => db.rpc(fn, args),
    ctx,
    role,
    tools: agentTools(connected),
  };
  const save = async (c: { title: string; messages: AgentMsg[]; pending: Pending | null }, madePlan: string | null = null) => {
    const row = { title: c.title, messages: c.messages.slice(-KEEP), pending: c.pending, updated_at: new Date().toISOString(), ...(madePlan ? { plan_id: madePlan } : {}) };
    if (chat) {
      const { error } = await db.from("agent_chats").update(row).eq("id", chat.id);
      if (error) throw error;
      return { ...chat, ...row };
    }
    const { data, error } = await db.from("agent_chats").insert({ plan_id: plan, ...row, workspace_id: ws, user_id: auth.user.id }).select("id, title, messages, pending").single();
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
    deps.extra = await extraFor(ctx, connected, plan);
    const file = fileOf(b.file);
    // The file's words go to Tia with this question only; the chat keeps its name.
    const asked = file ? `${message}\n\nAttached file "${file.name}":\n${file.text}` : message;
    const out = await agentTurn(deps, { message: asked, history, page: pageOf(b.page) });
    const reply = out.reply || (out.pending ? "This needs your OK." : "Done.");
    const title = chat?.title || message.slice(0, TITLE);
    // A chat outside any campaign that makes one becomes that campaign's chat, and the page opens it.
    const madePlan = plan ? null : madePlanOf(out.made);
    const saved = await save({ title, messages: [...history, { role: "user", text: file ? `${message}\n\nAttached: ${file.name}` : message }, { role: "assistant", text: reply, ...(out.made.length ? { made: out.made } : {}) }], pending: out.pending }, madePlan);
    return Response.json({ chat: shown(saved), ...(madePlan ? { planId: madePlan } : {}) });
  } catch (e) {
    return bad(publicMessage(e), 502);
  }
}
