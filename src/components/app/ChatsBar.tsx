"use client";

// Chat's own sidebar (docs/tia-everywhere.md), beside the Chat and Skills pages under their header, the way
// Arrowsterr's Zippie Chats lays it out: New chat, Search (finds chats as you type), Skills with its count, then every
// chat under Recents, each with Rename and Delete. The main sidebar keeps only Chat; ⌘K still searches everything and
// ⌘⇧O still starts a new chat. Phones keep New chat in the Chat page's header and Skills in the top row.

import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Pencil, Search, Wand, X } from "../Icons";
import { useOpenChatId } from "./AgentBar";
import { useChatList, type ChatRow } from "./ChatRecents";
import { useSkills } from "./skills/parts";
import { MoreMenu } from "./StatCards";
import type { Route } from "@/lib/nav";

export function ChatsBar({
  session,
  ws,
  route,
  navigate,
  onNewChat,
}: {
  session: Session;
  ws: string;
  /** The page beside it: "chat" or "skills". */
  route: Route;
  navigate: (to: Route, id?: string) => void;
  onNewChat: () => void;
}) {
  const { chats, loaded, rename, remove } = useChatList(session, ws);
  const skills = useSkills(session, ws).data ?? [];
  const open = useOpenChatId(ws);
  const current = route === "chat" ? open : "";
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (searching) box.current?.focus();
  }, [searching]);
  const stopSearch = () => {
    setQ("");
    setSearching(false);
  };

  const words = q.trim().toLowerCase();
  const found = words
    ? chats.filter((c) => (c.title || "New chat").toLowerCase().includes(words))
    : chats;

  const drop = (c: ChatRow) =>
    void remove(c, c.id === current).then((gone) => {
      if (gone && c.id === current) navigate("chat");
    });

  return (
    <aside
      aria-label="Chats"
      className="hidden w-60 shrink-0 flex-col border-r border-line md:flex"
    >
      <div className="flex flex-col gap-0.5 px-2 pt-2.5 pb-1.5">
        <Row icon={<Pencil size={15} />} label="New chat" keys="⌘⇧O" onClick={onNewChat} />
        {searching ? (
          <label className="flex h-8 min-w-0 items-center gap-2.5 rounded-md bg-card px-2 text-muted shadow-input">
            <Search size={15} className="shrink-0" />
            <input
              ref={box}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && stopSearch()}
              onBlur={() => !q.trim() && setSearching(false)}
              placeholder="Search chats"
              aria-label="Search chats"
              className="h-full min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-faint"
            />
            <button
              type="button"
              aria-label="Close search"
              onMouseDown={(e) => e.preventDefault()}
              onClick={stopSearch}
              className="grid size-5 shrink-0 place-items-center rounded-full text-faint hover:bg-hover hover:text-ink"
            >
              <X size={12} />
            </button>
          </label>
        ) : (
          <Row icon={<Search size={15} />} label="Search" onClick={() => setSearching(true)} />
        )}
        <Row
          icon={<Wand size={15} />}
          label="Skills"
          count={skills.length || undefined}
          href="/skills"
          on={route === "skills"}
          onClick={() => navigate("skills")}
        />
      </div>
      <nav aria-label="Recents" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-6">
        {found.length ? (
          <>
            <p className="px-2 pt-4 pb-1 text-[12px] text-faint">Recents</p>
            <ul className="flex flex-col gap-px">
              {found.map((c) => (
                <ChatLine
                  key={c.id}
                  c={c}
                  on={c.id === current}
                  onOpen={() => navigate("chat", c.id)}
                  onRename={() => void rename(c)}
                  onDelete={() => drop(c)}
                />
              ))}
            </ul>
          </>
        ) : loaded ? (
          <p className="px-2 pt-4 text-[12px] text-faint">{words ? "No chats match" : "No chats yet"}</p>
        ) : null}
      </nav>
    </aside>
  );
}

/** A row at the top: New chat, Search, Skills. Lit black while its page is open. */
function Row({
  icon,
  label,
  keys,
  count,
  href,
  on = false,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  keys?: string;
  count?: number;
  href?: string;
  on?: boolean;
  onClick: () => void;
}) {
  const look = `flex h-8 min-w-0 items-center gap-2.5 rounded-md px-2 text-[13.5px] transition-[background-color,color] duration-[150ms] focus-visible:shadow-focus ${on ? "bg-brand font-medium text-on-brand" : "text-body hover:bg-hover hover:text-ink"}`;
  const inner = (
    <>
      <span aria-hidden="true" className={`flex size-5 shrink-0 items-center justify-center ${on ? "" : "text-ink"}`}>
        {icon}
      </span>
      <span className="min-w-0 flex-1 text-left break-words">{label}</span>
      {keys ? (
        <kbd className={`font-sans text-[12px] ${on ? "text-on-brand/70" : "text-faint"}`}>{keys}</kbd>
      ) : null}
      {count != null ? (
        <span className={`text-[12px] tabular-nums ${on ? "text-on-brand/70" : "text-faint"}`}>{count}</span>
      ) : null}
    </>
  );
  if (href)
    return (
      <a
        href={href}
        aria-current={on ? "page" : undefined}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
          e.preventDefault();
          onClick();
        }}
        className={look}
      >
        {inner}
      </a>
    );
  return (
    <button type="button" onClick={onClick} title={keys ? `${label} (${keys})` : undefined} className={look}>
      {inner}
    </button>
  );
}

/** One chat: opens it on the Chat page; its menu renames or deletes it. */
function ChatLine({
  c,
  on,
  onOpen,
  onRename,
  onDelete,
}: {
  c: ChatRow;
  on: boolean;
  onOpen: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  return (
    <li
      className={`group flex min-w-0 items-center gap-0.5 rounded-md pr-1 transition-colors duration-[120ms] ${on ? "bg-chip text-ink" : "text-body hover:bg-hover hover:text-ink"}`}
    >
      <a
        href={`/chat/${c.id}`}
        aria-current={on ? "page" : undefined}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
          e.preventDefault();
          onOpen();
        }}
        className="min-w-0 flex-1 rounded-md px-2 py-1.5 text-[13.5px] leading-snug break-words focus-visible:shadow-focus"
      >
        {c.title || "New chat"}
      </a>
      <span className="opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
        <MoreMenu
          small
          label={`More for ${c.title || "New chat"}`}
          items={[
            { label: "Rename", run: onRename },
            { label: "Delete", run: onDelete, danger: true },
          ]}
        />
      </span>
    </li>
  );
}
