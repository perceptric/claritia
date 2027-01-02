import { bodyOf } from "@/lib/body";
import { chatName, nameDue, TITLE, type NamedChat } from "@/lib/agent/chatName";
import { isMember } from "@/lib/contacts/server";
import {
  agentConfirm,
  agentTurn,
  CONFIRM_TOOLS,
  readSubmit,
  type AgentDeps,
  type AgentMsg,
  type PageCtx,
  type Pending,
  type TurnOut,
  type TurnState,
} from "@/lib/agent/agent";
import { agentTools, CHAT_RULES, CHAT_TOOLS } from "@/lib/agent/tools";
import type { Topic } from "@/lib/agent/chats";
import { businessContext } from "@/lib/business/server";
import { memoryLines } from "@/lib/agent/campaignTools";
import { catalogText, usable } from "@/lib/agent/skills/format";
import { SYSTEM_SKILLS, systemSkill } from "@/lib/agent/skills/system";
import { suiteConnected, SUITE_LABEL, type SuiteApp } from "@/lib/agent/suite";
import { tiaModelOf } from "@/lib/ai/chatModel";
import { claudeChat, claudeJson } from "@/lib/forms/claude";
import { bad, publicMessage } from "@/lib/http";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";
import { randomUUID } from "node:crypto";
import { UserError } from "@/lib/errors";
import { teamZone } from "@/lib/teamTime";
import { dateIn, dayOf, validZone } from "@/lib/time";
import { madePlanOf } from "@/lib/campaigns/shape";
import { mergeMade } from "@/lib/agent/made";

// Ask Tia, the agent bar (docs/audienceful-gaps-plan.md G10). Chats are kept for each person (agent_chats, 190).
// Every chat is listed on the Chat page with where it started (place, 229; docs/tia-everywhere.md).
//   GET ?workspaceId= → { chat }: the person's latest chat.
//   GET ?workspaceId=&chatId= → { chat }: that chat, to carry on wherever it's opened.
//   GET ?workspaceId=&list=1 → { chats: [{ id, title, place, topic, pinnedAt, named, waiting, updatedAt }] }: all of the
//     person's chats, newest first. `named` is false until Tia or the person named it; `waiting` has a Confirm card.
//   PATCH { workspaceId, chatId, title? , pinned? } → { ok }: renames it, or pins it.
//   POST { workspaceId, name: [chatId] } → { named: [{ id, title, topic }] }: Tia names the ones that are due (235).
//   DELETE ?workspaceId=&chatId= → { ok }: deletes it.
//   POST { workspaceId, chatId?, message, page?, zone? } → { chat }: one turn (zone: the browser's, used until the team
//     sets its own); a send, schedule or publish comes back as
//     chat.pending (a Confirm card) and doesn't run.
//   POST { workspaceId, chatId, confirm: token } → { chat }: runs the waiting action when the token matches.
//   POST { workspaceId, chatId, cancel: token } → { chat }: drops it.
//   POST { workspaceId, chatId, submit: token, values } → { chat }: the form waiting in chat.pending.form, filled in. Its
//     answers are checked against the form the chat kept, then saved, or given to Tia, who carries on (docs/tia-data-plan.md
//     Part 4). One that doesn't fit answers { error } and the form stays.
//   POST { workspaceId, fresh: true } → { chat: null }: the next message starts a new chat.
// A campaign's Tia panel passes planId (216): its chats are kept apart from the Ask Tia ones, and Tia is told which
// campaign it's about. Each reply keeps what Tia made (`made`), shown under it; a form or an email also opens beside
// the chat (src/lib/agent/made.ts).

export const maxDuration = 300;
/** The most chats named in one request. */
const NAME_AT_ONCE = 10;

type Chat = {
  id: string;
  title: string;
  messages: AgentMsg[];
  pending: Pending | null;
  plan_id?: string | null;
};
const COLS = "id, title, messages, pending, plan_id";
const shown = (c: Chat | null) =>
  c
    ? {
        id: c.id,
        title: c.title,
        messages: c.messages,
        pending: c.pending
          ? { token: c.pending.token, summary: c.pending.summary, ...(c.pending.form ? { form: c.pending.form } : {}) }
          : null,
        planId: c.plan_id ?? null,
      }
    : null;
/** How many chats the Chat page lists. */
const LIST = 300;
type Place = { route: string; id: string; title: string };
/** The database doesn't have agent_chats.place yet (229 not run). */
const noPlace = (e: { code?: string; message?: string }) =>
  e.code === "42703" || /place/.test(e.message ?? "");
type ListRow = {
  id: string;
  title: string;
  place: Place | null;
  plan_id: string | null;
  updated_at: string;
  topic?: Topic | null;
  named_at?: number;
  renamed?: boolean;
  pinned_at?: string | null;
  /** The waiting Confirm card's token, read only to know there is one. */
  waiting?: string | null;
};

/** The most of an attached file's text Tia reads. */
const FILE_TEXT = 40_000;
const FILE_NAME = 120;

/** A text file the person attached in the chat box: its name and words, cut to size. */
function fileOf(v: unknown): { name: string; text: string } | null {
  if (!v || typeof v !== "object") return null;
  const f = v as { name?: unknown; text?: unknown };
  if (
    typeof f.name !== "string" ||
    typeof f.text !== "string" ||
    !f.text.trim()
  )
    return null;
  return { name: f.name.slice(0, FILE_NAME), text: f.text.slice(0, FILE_TEXT) };
}

function pageOf(v: unknown): PageCtx | undefined {
  if (!v || typeof v !== "object") return undefined;
  const p = v as Record<string, unknown>;
  const s = (x: unknown) =>
    typeof x === "string" ? x.slice(0, 120) : undefined;
  return s(p.route)
    ? { route: s(p.route)!, id: s(p.id), title: s(p.title) }
    : undefined;
}

const planOf = (v: unknown) => (typeof v === "string" && isUuid(v) ? v : null);

/** Shown when another tab pressed the card's button first. */
const NOT_WAITING = "That action isn't waiting any more.";
/** What a turn that stopped says it did, so the person, and Tia's next turn, build on it. */
const stopped = (s: TurnState, why = "") =>
  [...s.said, `I stopped before I finished.${why ? ` ${why}` : ""} ${s.made.length ? `Already saved: ${s.made.map((m) => `${m.kind} ${m.name}`).join(", ")}.` : "Some changes are already saved."} Ask me to continue.`].join("\n\n");

/** Today where the team is, and how Tia passes times. */
const todayLine = (tz: string) => {
  const today = dateIn(Date.now(), tz);
  return `Today is ${today} (${dayOf(today)}). The team's time zone is ${tz}: every time they say is in it. Pass times to tools as they say them, with no offset, like ${today}T09:00:00, and say times back in that zone.`;
};

/** What this team's chat adds to Tia's instructions: today, the business, her notes, the apps on and the campaign. */
async function extraFor(
  ctx: AgentDeps["ctx"],
  connected: SuiteApp[],
  planId: string | null,
): Promise<string> {
  const [notes, business] = await Promise.all([
    memoryLines(ctx),
    businessContext(ctx.sb, ctx.workspaceId),
  ]);
  const { data: plan } = planId
    ? await ctx.sb
        .from("campaign_plans")
        .select("id, name")
        .eq("id", planId)
        .eq("workspace_id", ctx.workspaceId)
        .maybeSingle()
    : { data: null };
  const p = plan as { id: string; name: string } | null;
  return [
    todayLine(ctx.zone ?? "UTC"),
    business ||
      "This business has no map or brand yet: they can import their website in Settings › Business.",
    notes
      ? `What you remember about this team:\n${notes}`
      : "You have no notes about this team yet.",
    connected.includes("capybaroar")
      ? "Social accounts are connected. Every post you write is a draft on the Social calendar (Social in the sidebar) until the person approves it there."
      : "Social accounts aren't connected: for social pieces, add them to the plan and say social accounts are connected in Social › Accounts. Never name the tool behind social accounts.",
    "Campaigns have no blog posts or SEO: never plan, write or offer them",
    p
      ? `This chat is about the campaign ${p.name} (${p.id}). Work on it unless the person says otherwise.`
      : "",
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
  const noStore = { headers: { "cache-control": "no-store" } };
  if (params.get("list") === "1") {
    const read = (cols: string) =>
      auth.sb
        .from("agent_chats")
        .select(cols)
        .eq("workspace_id", ws)
        .eq("user_id", auth.user.id)
        .order("updated_at", { ascending: false })
        .limit(LIST);
    let { data, error } = await read("id, title, place, plan_id, updated_at, topic, named_at, renamed, pinned_at, waiting:pending->>token");
    // Before 229 there's no place: the list still shows, without where each chat started.
    if (error && noPlace(error))
      ({ data, error } = await read("id, title, plan_id, updated_at"));
    if (error) return bad(publicMessage(error), 500);
    const rows = ((data ?? []) as unknown as ListRow[]).map((r) => ({
      ...r,
      place: r.place ?? null,
    }));
    // A campaign's chat says which campaign, by its name now.
    const plans = [
      ...new Set(rows.map((r) => r.plan_id).filter((x): x is string => !!x)),
    ];
    const { data: named } = plans.length
      ? await auth.sb.from("campaign_plans").select("id, name").in("id", plans)
      : { data: [] };
    const nameOf = new Map(
      ((named ?? []) as { id: string; name: string }[]).map((p) => [
        p.id,
        p.name,
      ]),
    );
    const chats = rows.map((r) => ({
      id: r.id,
      title: r.title,
      place:
        r.plan_id && nameOf.has(r.plan_id)
          ? { route: "campaigns", id: r.plan_id, title: nameOf.get(r.plan_id)! }
          : r.place,
      topic: r.plan_id ? "campaigns" : (r.topic ?? null),
      pinnedAt: r.pinned_at ?? null,
      named: !!r.named_at || !!r.renamed,
      waiting: !!r.waiting,
      updatedAt: r.updated_at,
    }));
    return Response.json({ chats }, noStore);
  }
  const chatId = params.get("chatId");
  if (chatId) {
    if (!isUuid(chatId)) return bad("Chat not found.", 404);
    const { data } = await auth.sb
      .from("agent_chats")
      .select(COLS)
      .eq("workspace_id", ws)
      .eq("user_id", auth.user.id)
      .eq("id", chatId)
      .maybeSingle();
    if (!data) return bad("Chat not found.", 404);
    return Response.json({ chat: shown(data as Chat) }, noStore);
  }
  const plan = planOf(params.get("planId"));
  const q = auth.sb
    .from("agent_chats")
    .select(COLS)
    .eq("workspace_id", ws)
    .eq("user_id", auth.user.id);
  const { data } = await (plan ? q.eq("plan_id", plan) : q.is("plan_id", null))
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return Response.json({ chat: shown(data as Chat | null) }, noStore);
}

/** The person's own chat in a workspace they belong to, for a rename or delete: the server's client and its id. */
async function ownChat(request: Request, ws: unknown, chatId: unknown) {
  const auth = await requireUser(request);
  if ("denied" in auth) return { denied: auth.denied };
  if (typeof ws !== "string" || !isUuid(ws) || !(await isMember(auth, ws)))
    return { denied: bad("Workspace not found.", 404) };
  if (typeof chatId !== "string" || !isUuid(chatId))
    return { denied: bad("Chat not found.", 404) };
  const db = serviceClient();
  if (!db) return { denied: bad("The server is not set up for this.", 500) };
  const { data } = await db
    .from("agent_chats")
    .select("id")
    .eq("id", chatId)
    .eq("workspace_id", ws)
    .eq("user_id", auth.user.id)
    .maybeSingle();
  if (!data) return { denied: bad("Chat not found.", 404) };
  return { db, id: chatId };
}

export async function PATCH(request: Request) {
  const b = (await bodyOf(request)) as {
    workspaceId?: unknown;
    chatId?: unknown;
    title?: unknown;
    pinned?: unknown;
  };
  const c = await ownChat(request, b.workspaceId, b.chatId);
  if ("denied" in c) return c.denied;
  if (typeof b.pinned === "boolean") {
    const { error } = await c.db.from("agent_chats").update({ pinned_at: b.pinned ? new Date().toISOString() : null }).eq("id", c.id);
    return error ? bad(publicMessage(error), 500) : Response.json({ ok: true });
  }
  const title =
    typeof b.title === "string"
      ? b.title.replace(/\s+/g, " ").trim().slice(0, TITLE)
      : "";
  if (!title) return bad("Enter a chat name.");
  const { error } = await c.db
    .from("agent_chats")
    .update({ title, renamed: true })
    .eq("id", c.id);
  if (error) return bad(publicMessage(error), 500);
  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  const q = new URL(request.url).searchParams;
  const c = await ownChat(request, q.get("workspaceId"), q.get("chatId"));
  if ("denied" in c) return c.denied;
  const { error } = await c.db.from("agent_chats").delete().eq("id", c.id);
  if (error) return bad(publicMessage(error), 500);
  return Response.json({ ok: true });
}

/** Names the person's chats that are due one. A chat that can't be named now keeps its first message. */
async function nameChats(db: NonNullable<ReturnType<typeof serviceClient>>, ws: string, userId: string, raw: unknown[]) {
  const ids = raw.filter((x): x is string => typeof x === "string" && isUuid(x)).slice(0, NAME_AT_ONCE);
  const model = claudeJson();
  if (!ids.length || !model) return Response.json({ named: [] });
  const { data, error } = await db.from("agent_chats").select("id, title, messages, named_at, renamed").in("id", ids).eq("workspace_id", ws).eq("user_id", userId);
  if (error) return bad(publicMessage(error), 500);
  const named = await Promise.all(
    ((data ?? []) as (NamedChat & { id: string })[]).map(async (c) => {
      try {
        if (!nameDue(c)) {
          // Renamed by the person before 236 kept track of it.
          if (!c.named_at && !c.renamed && c.messages.length) await db.from("agent_chats").update({ renamed: true }).eq("id", c.id);
          return null;
        }
        const n = await chatName((fn, args) => db.rpc(fn, args), ws, model, c.messages);
        if (!n) return null;
        // A name the person gave it in the meantime stays.
        const { data: put } = await db.from("agent_chats").update({ title: n.title, topic: n.topic, named_at: n.at }).eq("id", c.id).eq("renamed", false).select("id");
        return put?.length ? { id: c.id, title: n.title, topic: n.topic } : null;
      } catch (e) {
        console.error("chat name", e instanceof Error ? e.message : e);
        return null;
      }
    }),
  );
  return Response.json({ named: named.filter((x) => x !== null) });
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await bodyOf(request)) as {
    workspaceId?: unknown;
    chatId?: unknown;
    planId?: unknown;
    message?: unknown;
    page?: unknown;
    confirm?: unknown;
    cancel?: unknown;
    submit?: unknown;
    values?: unknown;
    fresh?: unknown;
    model?: unknown;
    file?: unknown;
    skill?: unknown;
    name?: unknown;
    zone?: unknown;
  };
  const ws =
    typeof b.workspaceId === "string" && isUuid(b.workspaceId)
      ? b.workspaceId
      : "";
  const role = ws ? await isMember(auth, ws) : null;
  if (!role) return bad("Workspace not found.", 404);
  if (b.fresh === true) return Response.json({ chat: null });
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", 500);

  if (Array.isArray(b.name)) return nameChats(db, ws, auth.user.id, b.name);

  let chat: Chat | null = null;
  if (typeof b.chatId === "string" && isUuid(b.chatId)) {
    const { data } = await db
      .from("agent_chats")
      .select(COLS)
      .eq("id", b.chatId)
      .eq("workspace_id", ws)
      .eq("user_id", auth.user.id)
      .maybeSingle();
    chat = data as Chat | null;
    if (!chat) return bad("Chat not found.", 404);
  }
  // A campaign's chat opened elsewhere (the Chat page) is still about that campaign.
  const plan = planOf(b.planId) ?? chat?.plan_id ?? null;
  const place = pageOf(b.page);
  const [connected, team] = await Promise.all([
    suiteConnected(db, ws).catch(() => [] as SuiteApp[]),
    teamZone(db, ws),
  ]);
  const zone = team === "UTC" && typeof b.zone === "string" && validZone(b.zone) ? b.zone : team;
  const ctx = { sb: db, keyId: "", workspaceId: ws, userId: auth.user.id, person: { sb: auth.sb, role }, zone, ...(plan ? { campaignId: plan } : {}) };
  const modelId = tiaModelOf(b.model);
  const deps: AgentDeps = {
    model: claudeChat(modelId),
    modelId,
    rpc: (fn, args) => db.rpc(fn, args),
    ctx,
    role,
    tools: [...agentTools(connected), ...CHAT_TOOLS],
    modelOf: (id) => claudeChat(tiaModelOf(id)),
  };
  // A skill picked in the box (docs/tia-skills-plan.md Part 3.1): found here by its key, never taken from the client.
  const picked = systemSkill(b.skill);
  if (picked && usable(picked, connected)) deps.skill = picked;
  // What this request adds to the chat, over what it saved while it ran; the rest of the chat may be another tab's by
  // now and is left alone, like the name (agent_chat_turn, 265).
  const turn = randomUUID();
  const seen = chat?.pending?.token ?? null;
  const save = async (
    c: { title?: string; messages: AgentMsg[]; pending: Pending | null },
    madePlan: string | null = null,
  ): Promise<Chat> => {
    const messages = c.messages.map((m) => ({ ...m, turn }));
    if (chat) {
      const { data, error } = await db.rpc("agent_chat_turn", { p_chat: chat.id, p_turn: turn, p_messages: messages, p_pending: c.pending, p_seen: seen, p_plan: madePlan });
      if (error) throw error;
      if (!data) throw new UserError("This chat was deleted.");
      return (chat = data as Chat);
    }
    const row = { messages, pending: c.pending, ...(madePlan ? { plan_id: madePlan } : {}) };
    const where = place
      ? { route: place.route, id: place.id ?? "", title: place.title ?? "" }
      : null;
    const insert = (more: object) =>
      db
        .from("agent_chats")
        .insert({
          plan_id: plan,
          ...more,
          ...row,
          title: c.title ?? "",
          workspace_id: ws,
          user_id: auth.user.id,
        })
        .select(COLS)
        .single();
    let { data, error } = await insert({ place: where });
    if (error && noPlace(error)) ({ data, error } = await insert({}));
    if (error) throw error;
    return (chat = data as Chat);
  };
  /** Takes the card off the chat: only one request gets it, so an action runs once however many tabs press its button. */
  const take = async (token: string) => {
    const { data, error } = await db.from("agent_chats").update({ pending: null }).eq("id", chat!.id).eq("pending->>token", token).select("id");
    if (error) throw error;
    return (data ?? []).length > 0;
  };
  /** Puts a form back that couldn't be saved or answered, so what the person typed isn't lost. */
  const putBack = async (card: Pending) => {
    await db.from("agent_chats").update({ pending: card }).eq("id", chat!.id).is("pending", null);
  };
  /** The chat as it is now, for a tab whose card is gone. */
  const gone = async (id: string) => {
    const { data } = await db.from("agent_chats").select(COLS).eq("id", id).maybeSingle();
    const c = shown(data as Chat | null);
    return Response.json({ chat: c && { ...c, messages: [...c.messages, { role: "assistant", text: NOT_WAITING }] } });
  };

  // Tia's own form, taken and waiting for her answer: put back when she can't give one.
  let taken: Pending | null = null;
  try {
    if (typeof b.confirm === "string" || typeof b.cancel === "string") {
      if (!chat) return bad("Chat not found.", 404);
      if (typeof b.cancel === "string") {
        const sends = !!chat.pending && CONFIRM_TOOLS.has(chat.pending.tool);
        if (!(await take(b.cancel))) return gone(chat.id);
        return Response.json({
          chat: shown(
            await save({
              messages: [
                { role: "assistant", text: `Canceled. Nothing was ${sends ? "sent" : "changed"}.` },
              ],
              pending: null,
            }),
          ),
        });
      }
      const card = chat.pending;
      if (!(await take(b.confirm as string))) return gone(chat.id);
      const r = await agentConfirm(deps, card, b.confirm as string);
      return Response.json({
        chat: shown(
          await save({
            messages: [{ role: "assistant", text: r.reply, ...(r.made?.length ? { made: r.made } : {}) }],
            // One that didn't go through can be tried again.
            pending: r.ok ? null : card,
          }),
        ),
      });
    }
    let message = typeof b.message === "string" ? b.message.trim() : "";
    if (typeof b.submit === "string") {
      const card = chat?.pending;
      if (!chat) return bad("Chat not found.", 404);
      if (!card?.form || card.token !== b.submit) return gone(chat.id);
      const sent = readSubmit(deps, card, b.values);
      if ("error" in sent) return bad(sent.error);
      if (!(await take(card.token))) return gone(chat.id);
      if ("save" in sent) {
        const r = await sent.save();
        if (!r.ok) {
          await putBack(card);
          return bad(r.reply);
        }
        return Response.json({ chat: shown(await save({ messages: [{ role: "assistant", text: r.reply, ...(r.made?.length ? { made: r.made } : {}) }], pending: null })) });
      }
      taken = card;
      message = sent.say;
    }
    if (!message) return bad("Enter a message.");
    const history = chat?.messages ?? [];
    deps.shared = `${CHAT_RULES}\n\n${catalogText(SYSTEM_SKILLS, connected)}`;
    deps.extra = await extraFor(ctx, connected, plan);
    const file = fileOf(b.file);
    // The file's words go to Tia with this question only; the chat keeps its name.
    const asked = file
      ? `${message}\n\nAttached file "${file.name}":\n${file.text}`
      : message;
    const title = chat?.title || message.slice(0, TITLE);
    const asks: AgentMsg = { role: "user", text: file ? `${message}\n\nAttached: ${file.name}` : message };
    // Kept after every change she makes, so an AI failure or a restart never hides what's already made.
    let partly: TurnState | null = null;
    const keep = (s: TurnState, why?: string) => {
      const made = mergeMade(s.made);
      return save({ title, messages: [asks, { role: "assistant", text: stopped({ ...s, made }, why), ...(made.length ? { made } : {}) }], pending: null }, plan ? null : madePlanOf(made));
    };
    deps.onTool = async (s) => {
      if (s.doing || !s.changed) return;
      partly = s;
      await keep(s).catch((e) => console.error("chat turn", e));
    };
    let out: TurnOut;
    try {
      out = await agentTurn(deps, { message: asked, history, page: place });
    } catch (e) {
      if (!partly) throw e;
      const saved = await keep(partly, publicMessage(e));
      return Response.json({ chat: shown(saved), ...(!plan && saved.plan_id ? { planId: saved.plan_id } : {}) });
    }
    const reply = out.reply || (out.pending ? "This requires your approval." : "Done.");
    // A chat outside any campaign that makes one becomes that campaign's chat, and the page opens it.
    const madePlan = plan ? null : madePlanOf(out.made);
    const saved = await save(
      {
        title,
        messages: [
          asks,
          {
            role: "assistant",
            text: reply,
            ...(out.made.length ? { made: out.made } : {}),
            ...(out.skill ? { skill: out.skill } : {}),
          },
        ],
        pending: out.pending,
      },
      madePlan,
    );
    return Response.json({
      chat: shown(saved),
      ...(madePlan ? { planId: madePlan } : {}),
    });
  } catch (e) {
    if (taken) await putBack(taken);
    return bad(publicMessage(e), 502);
  }
}
