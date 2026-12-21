"use client";

// Chats with Tia, kept the way Claude keeps them (docs/tia-everywhere.md): the newest under Recents in the sidebar, every
// one in Search (⌘K), and Rename and Delete in the open chat's header. One list, read once and shared through the query
// cache, so the sidebar, Search and the Chat page always agree.

import { useCallback, useEffect } from "react";
import type { Session } from "@supabase/supabase-js";
import { CHATS_EVENT, startChat } from "./AgentBar";
import { askConfirm, askText } from "./Dialogs";
import { toast } from "./Toaster";
import { errorText, getJson, useQuery } from "./ui";

export type ChatPlace = { route: string; id: string; title: string };
export type ChatRow = {
  id: string;
  title: string;
  place: ChatPlace | null;
  updatedAt: string;
};
export const chatsKey = (ws: string) => `tia_chats:${ws}`;
/** How many chats Recents shows; older ones are a search away. */
export const RECENTS = 12;

async function send(
  token: string,
  method: "PATCH" | "DELETE",
  body: object | null,
  query = "",
) {
  const res = await fetch(`/api/agent${query}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok)
    throw new Error(
      ((await res.json().catch(() => ({}))) as { error?: string }).error ||
        "That didn't work. Try again.",
    );
}

/** Every chat in the workspace, newest first, with Rename and Delete. */
export function useChatList(session: Session | null, ws: string | null) {
  const q = useQuery(
    session && ws ? chatsKey(ws) : null,
    () =>
      getJson<{ chats: ChatRow[] }>(
        session!,
        `/api/agent?workspaceId=${ws}&list=1`,
      ).then((r) =>
        [...r.chats].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      ),
    { staleMs: 5_000 },
  );
  const { reload, set } = q;
  // A chat made or answered anywhere shows at once.
  useEffect(() => {
    window.addEventListener(CHATS_EVENT, reload);
    return () => window.removeEventListener(CHATS_EVENT, reload);
  }, [reload]);

  const rename = useCallback(
    async (c: Pick<ChatRow, "id" | "title">) => {
      if (!session || !ws) return;
      const title = await askText("Rename chat", {
        initial: c.title,
        ok: "Rename",
      });
      if (title === null || !title.trim()) return;
      try {
        await send(session.access_token, "PATCH", {
          workspaceId: ws,
          chatId: c.id,
          title,
        });
        set((all) =>
          (all ?? []).map((x) =>
            x.id === c.id ? { ...x, title: title.trim() } : x,
          ),
        );
        window.dispatchEvent(new Event(CHATS_EVENT));
      } catch (e) {
        toast({ text: errorText(e), tone: "error" });
      }
    },
    [session, ws, set],
  );

  /** True once the chat is gone; the open chat becomes a new one. */
  const remove = useCallback(
    async (c: Pick<ChatRow, "id">, open: boolean) => {
      if (!session || !ws) return false;
      if (
        !(await askConfirm("Delete this chat?", {
          ok: "Delete",
          danger: true,
        }))
      )
        return false;
      try {
        await send(
          session.access_token,
          "DELETE",
          null,
          `?workspaceId=${ws}&chatId=${c.id}`,
        );
        set((all) => (all ?? []).filter((x) => x.id !== c.id));
        if (open) startChat(ws);
        return true;
      } catch (e) {
        toast({ text: errorText(e), tone: "error" });
        return false;
      }
    },
    [session, ws, set],
  );

  return { chats: q.data ?? [], loaded: !!q.data, rename, remove };
}

/** Recents in the open sidebar: the newest chats, each a link that opens it on the Chat page. */
export function Recents({
  chats,
  current,
  onOpen,
}: {
  chats: ChatRow[];
  /** The open chat's id, lit while the Chat page shows it. */
  current: string;
  onOpen: (id: string) => void;
}) {
  if (!chats.length) return null;
  return (
    <section aria-label="Recents" className="hidden md:block">
      <p className="px-2 pt-4 pb-1 text-[12px] text-faint">Recents</p>
      <ul className="flex flex-col gap-px">
        {chats.slice(0, RECENTS).map((c) => {
          const on = c.id === current;
          return (
            <li key={c.id}>
              <a
                href={`/chat/${c.id}`}
                aria-current={on ? "page" : undefined}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
                  e.preventDefault();
                  onOpen(c.id);
                }}
                className={`block rounded-md px-2 py-1.5 text-[13.5px] leading-snug break-words transition-colors duration-[120ms] focus-visible:shadow-focus ${on ? "bg-chip text-ink" : "text-body hover:bg-hover hover:text-ink"}`}
              >
                {c.title || "New chat"}
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
