"use client";

// Chat (docs/conversion-layout-plan.md Part 2, docs/tia-everywhere.md): the first item of the sidebar, every chat with
// Tia in one place, the way Arrowsterr keeps them. On the left, all of the person's chats, newest first, grouped by
// day, each with where it started (the box at the foot of a page, Social, a campaign) and a search; on the right, the
// open chat. It's the same chat as the panel the box opens (useTiaChat's shared chat in AgentBar.tsx), so a question
// asked anywhere carries on here, and /chat/<id> opens one. Tia reads the account and does work with the MCP server's
// tools, with a Confirm card before anything sends, schedules or goes live.

import { useEffect, useMemo, useRef, useState } from "react";
import { groupChats } from "@/lib/agent/chats";
import { activeItem, hueOf, type Route } from "@/lib/nav";
import { Pencil, Plus, Search, Trash } from "../Icons";
import {
  CHATS_EVENT,
  openHref,
  TiaInput,
  TiaThread,
  useTiaChat,
} from "./AgentBar";
import { askConfirm, askText } from "./Dialogs";
import { SkillCards } from "./skills/parts";
import { TiaAvatar } from "./Tia";
import { HUE_TEXT } from "./Hue";
import { NAV_ICONS } from "./Sidebar";
import { toast } from "./Toaster";
import {
  errorText,
  getJson,
  IconButton,
  Page,
  useQuery,
  type ViewProps,
} from "./ui";

const IDEAS = [
  "How did my last campaign do?",
  "Build a signup form for my email list",
  "Write a welcome email for new customers",
  "Which forms got the most fills this month?",
];

type Place = { route: string; id: string; title: string };
type ChatRow = {
  id: string;
  title: string;
  place: Place | null;
  updatedAt: string;
};
export const chatsKey = (ws: string) => `tia_chats:${ws}`;

/** Today, Yesterday, Previous 7 days and Older, by the chat's last message. */
const timeOf = (iso: string, group: string) => {
  const d = new Date(iso);
  if (group === "Today" || group === "Yesterday")
    return d.toLocaleTimeString("en", { hour: "numeric", minute: "2-digit" });
  return d.toLocaleDateString("en", { month: "short", day: "numeric" });
};

/** Where a chat started, as the sidebar names and colors it. */
function PlaceTag({ place }: { place: Place | null }) {
  if (!place || place.route === "chat")
    return <span className="text-faint">Chat</span>;
  const item = activeItem(place.route as Route, place.id);
  const icon = item ? (NAV_ICONS[item.key] ?? NAV_ICONS[item.route]) : null;
  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      {icon && item ? (
        <span className={`shrink-0 [&_svg]:size-3 ${HUE_TEXT[hueOf(item)]}`}>
          {icon}
        </span>
      ) : null}
      <span className="min-w-0 truncate">
        {place.title || item?.label || "Claritia"}
      </span>
    </span>
  );
}

export function ChatView({ session, ws, id, navigate }: ViewProps) {
  const t = useTiaChat({
    session,
    ws,
    on: !id,
    page: { route: "chat", id: "", title: "Chat" },
  });
  const input = useRef<HTMLTextAreaElement>(null);
  const chats = useQuery(
    chatsKey(ws.id),
    () =>
      getJson<{ chats: ChatRow[] }>(
        session,
        `/api/agent?workspaceId=${ws.id}&list=1`,
      ).then((r) => r.chats),
    { staleMs: 5_000 },
  );
  const [q, setQ] = useState("");
  const empty = !t.messages.length;
  const { open, reload } = { open: t.open, reload: chats.reload };

  // /chat/<id> opens that chat (a row here, or Open in Chat from a page's panel).
  useEffect(() => {
    if (id) void open(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  // A chat made or answered anywhere shows in the list.
  useEffect(() => {
    window.addEventListener(CHATS_EVENT, reload);
    return () => window.removeEventListener(CHATS_EVENT, reload);
  }, [reload]);
  // The box moves from the middle to the bottom with the first question: keep typing in it.
  useEffect(() => {
    input.current?.focus();
  }, [empty, t.loaded]);

  const fresh = () => {
    t.fresh();
    if (id) navigate("chat");
    input.current?.focus();
  };
  const rename = async (c: ChatRow) => {
    const title = await askText("Rename chat", {
      initial: c.title,
      ok: "Rename",
    });
    if (title === null || !title.trim()) return;
    try {
      await send("PATCH", { workspaceId: ws.id, chatId: c.id, title });
      chats.set((all) =>
        (all ?? []).map((x) =>
          x.id === c.id ? { ...x, title: title.trim() } : x,
        ),
      );
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    }
  };
  const remove = async (c: ChatRow) => {
    if (
      !(await askConfirm("Delete this chat?", { ok: "Delete", danger: true }))
    )
      return;
    try {
      await send("DELETE", null, `&chatId=${c.id}`);
      chats.set((all) => (all ?? []).filter((x) => x.id !== c.id));
      if (t.chat?.id === c.id) fresh();
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    }
  };
  const send = async (
    method: "PATCH" | "DELETE",
    body: object | null,
    query = "",
  ) => {
    const res = await fetch(
      `/api/agent${method === "DELETE" ? `?workspaceId=${ws.id}${query}` : ""}`,
      {
        method,
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      },
    );
    if (!res.ok)
      throw new Error(
        ((await res.json().catch(() => ({}))) as { error?: string }).error ||
          "That didn't work. Try again.",
      );
  };

  const groups = useMemo(
    () => groupChats(chats.data ?? [], q, new Date()),
    [chats.data, q],
  );

  const list = (
    <aside
      aria-label="Chats"
      className="hidden w-[280px] shrink-0 flex-col border-r border-line md:flex"
    >
      <div className="flex flex-col gap-2 p-3">
        <button
          type="button"
          onClick={fresh}
          className="press flex h-9 items-center gap-2 rounded-sm px-2.5 text-[13.5px] font-medium text-ink hover:bg-hover focus-visible:shadow-focus"
        >
          <Pencil size={15} />
          New chat
        </button>
        <label className="flex h-9 items-center gap-2 rounded-md bg-paper px-2.5 text-muted">
          <Search size={14} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search chats"
            aria-label="Search chats"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-faint"
          />
        </label>
      </div>
      <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {chats.loaded && !groups.length ? (
          <p className="px-2.5 py-2 text-[13px] text-muted">
            {q ? "No chats match." : "Your chats with Tia show here."}
          </p>
        ) : null}
        {groups.map(({ g, rows }) => (
          <section key={g} className="mb-3">
            <h3 className="px-2.5 pt-2 pb-1 text-[12px] font-medium text-faint">
              {g}
            </h3>
            <ul className="flex flex-col gap-px">
              {rows.map((c) => {
                const on = t.chat?.id === c.id;
                return (
                  <li key={c.id} className="group/chat relative">
                    <button
                      type="button"
                      onClick={() => navigate("chat", c.id)}
                      aria-current={on ? "page" : undefined}
                      className={`flex w-full min-w-0 flex-col gap-0.5 rounded-md py-2 pr-16 pl-2.5 text-left transition-colors duration-[120ms] focus-visible:shadow-focus ${on ? "bg-chip" : "hover:bg-hover"}`}
                    >
                      <span className="min-w-0 text-[13px] leading-snug break-words text-ink">
                        {c.title || "New chat"}
                      </span>
                      <span className="flex min-w-0 items-center gap-1.5 text-[12px] text-muted">
                        <PlaceTag place={c.place} />
                        <span className="shrink-0 text-faint">
                          · {timeOf(c.updatedAt, g)}
                        </span>
                      </span>
                    </button>
                    <span className="absolute top-1.5 right-1.5 hidden gap-0.5 group-focus-within/chat:flex group-hover/chat:flex">
                      <IconButton
                        label="Rename"
                        onClick={() => void rename(c)}
                        className="!size-7"
                      >
                        <Pencil size={13} />
                      </IconButton>
                      <IconButton
                        label="Delete"
                        onClick={() => void remove(c)}
                        className="!size-7"
                      >
                        <Trash size={13} />
                      </IconButton>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </nav>
    </aside>
  );

  return (
    <Page
      title={empty ? "Chat" : t.chat?.title || "New chat"}
      flush
      actions={
        <IconButton label="New chat" onClick={fresh} disabled={!!t.busy}>
          <Plus size={15} />
        </IconButton>
      }
    >
      <div className="flex h-full min-h-0">
        {list}
        {empty ? (
          <div className="flex min-h-full min-w-0 flex-1 flex-col items-center justify-center-safe gap-6 overflow-y-auto [overflow-anchor:none] px-4 pt-12 pb-24 text-center md:px-6">
            {t.loaded || id ? (
              <>
                <TiaAvatar size={112} />
                <h2 className="text-[28px] leading-[34px] font-semibold tracking-[-0.025em] break-words text-ink">
                  What should Tia do?
                </h2>
                <TiaInput
                  t={t}
                  inputRef={input}
                  rows={2}
                  size="lg"
                  className="w-full max-w-[640px] text-left"
                />
                {t.skills.length ? (
                  <SkillCards
                    skills={t.skills}
                    onPick={(s) => {
                      t.pickSkill(s, s.starter);
                      input.current?.focus();
                    }}
                    className="max-w-[760px]"
                  />
                ) : null}
                <div className="w-full max-w-[640px]">
                  <TiaThread
                    t={t}
                    ideas={t.skills.length ? [] : IDEAS}
                    size="lg"
                    onOpen={openHref(navigate)}
                  />
                </div>
              </>
            ) : null}
          </div>
        ) : (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="mx-auto flex w-full max-w-[720px] min-w-0 flex-col px-4 py-8 md:px-6">
                <TiaThread
                  t={t}
                  ideas={IDEAS}
                  size="lg"
                  onOpen={openHref(navigate)}
                />
              </div>
            </div>
            <div className="mx-auto w-full max-w-[720px] min-w-0 px-4 pb-6 md:px-6">
              <TiaInput t={t} inputRef={input} rows={1} size="lg" />
            </div>
          </div>
        )}
      </div>
    </Page>
  );
}
