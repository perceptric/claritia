"use client";

// Chats with Tia, kept the way Claude keeps them (docs/tia-everywhere.md): every one under Recents in Chat's own sidebar
// (ChatsBar.tsx) and in Search (⌘K), with Rename and Delete there and in the open chat's header. One list, read once and
// shared through the query cache, so the chats sidebar, Search and the Chat page always agree.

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
        "Something went wrong. Try again.",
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
        !(await askConfirm("Delete this chat", {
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
