"use client";

// The chats' own sidebar (docs/tia-everywhere.md), beside the main one on Chat and Skills: New chat at the top with the
// search at the end of its row, Skills under it, then every chat in groups by what it's about, each hanging from its
// group on a thin line. The top stays put while the chats scroll. Tia names a chat for its goal
// (src/lib/agent/chatName.ts). Its menu pins, renames and deletes it.

import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { groupChats } from "@/lib/agent/chats";
import type { Route } from "@/lib/nav";
import { BookOpen, ChevronDown, Clock, FormIcon, Mail, Megaphone, Message, Pencil, Pin, Search, Users, Wand, X } from "../Icons";
import { nameChats, useOpenChatId } from "./AgentBar";
import { useChatList, type ChatRow } from "./ChatRecents";
import { useSkills } from "./skills/parts";
import { MoreMenu } from "./StatCards";

type GroupKey = ReturnType<typeof groupChats>[number]["key"];
const GROUP_ICON: Record<GroupKey, React.ReactNode> = {
  pinned: <Pin size={14} />,
  campaigns: <Megaphone size={14} />,
  emails: <Mail size={14} />,
  forms: <FormIcon size={14} />,
  social: <Message size={14} />,
  blog: <BookOpen size={14} />,
  audiences: <Users size={14} />,
  recents: <Clock size={14} />,
};
/** A new chat's address, for opening one in a new tab. */
const CHAT: string = "/chat";
const SKILLS: string = "/skills";
/** Chats a group shows before Show more. */
const SHOWN = 5;
/** Chats named in one go: what /api/agent takes. */
const BATCH = 10;

/** A plain click opens in the app; a modified one is the browser's (a new tab). */
const plainClick = (e: React.MouseEvent) => !(e.metaKey || e.ctrlKey || e.shiftKey || e.button);

const ROW = "flex h-[32px] items-center gap-2.5 rounded-md px-2 text-[14px] transition-[background-color,color,box-shadow] duration-[150ms]";
const LIT = "bg-tile font-semibold text-ink shadow-tile";
const UNLIT = "font-medium text-body hover:bg-hover hover:text-ink";

/** The second sidebar: New chat, Skills and the chats. Phones have the Chat header's Chats menu in its place. */
export function ChatsSidebar({ session, ws, route, navigate, onNew, onPreload }: { session: Session; ws: string; route: Route; navigate: (to: Route, id?: string) => void; onNew: () => void; onPreload?: (r: Route) => void }) {
  const [q, setQ] = useState("");
  const skills = useSkills(session, ws).data?.length;
  const preload = onPreload ? () => onPreload("skills") : undefined;
  const on = route === "skills";
  return (
    <aside aria-label="Chats sidebar" className="hidden w-60 shrink-0 flex-col border-l border-line md:flex md:h-full">
      <h2 className="px-5 pt-5 pb-3 text-[16px] leading-6 font-bold text-ink">Chats</h2>
      <div className="flex flex-col gap-0.5 px-3">
        <NewChat ws={ws} route={route} q={q} onQ={setQ} onNew={onNew} />
        <a
          href={SKILLS}
          aria-current={on ? "page" : undefined}
          onClick={(e) => {
            if (!plainClick(e)) return;
            e.preventDefault();
            navigate("skills");
          }}
          onPointerEnter={preload}
          onFocus={preload}
          className={`${ROW} ${on ? LIT : UNLIT}`}
        >
          <span aria-hidden="true" className="flex size-[20px] shrink-0 items-center justify-center text-ink">
            <Wand size={15} />
          </span>
          <span className="flex-1 whitespace-nowrap">Skills</span>
          {skills ? <span className="px-1 text-[12px] font-normal tabular-nums text-muted">{skills}</span> : null}
        </a>
      </div>
      <div className="mt-1 min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-3 pb-2">
        <ChatsTree session={session} ws={ws} route={route} q={q} navigate={navigate} name />
      </div>
    </aside>
  );
}

/** New chat, with the search over the chats at its end; the box takes the row's place while it's in use. */
function NewChat({ ws, route, q, onQ, onNew }: { ws: string; route: Route; q: string; onQ: (q: string) => void; onNew: () => void }) {
  const [searching, setSearching] = useState(false);
  const open = useOpenChatId(ws);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (searching) box.current?.focus();
  }, [searching]);
  const close = () => {
    onQ("");
    setSearching(false);
  };
  if (searching)
    return (
      <label className="flex h-[32px] min-w-0 items-center gap-2.5 rounded-md bg-card px-2 text-muted shadow-input">
        <span className="flex size-[20px] shrink-0 items-center justify-center">
          <Search size={15} />
        </span>
        <input
          ref={box}
          value={q}
          onChange={(e) => onQ(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && close()}
          onBlur={() => !q.trim() && close()}
          placeholder="Search chats"
          aria-label="Search chats"
          className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-faint"
        />
        <button type="button" aria-label="Close search" onMouseDown={(e) => e.preventDefault()} onClick={close} className="grid size-5 shrink-0 place-items-center rounded-full text-faint hover:bg-hover hover:text-ink">
          <X size={12} />
        </button>
      </label>
    );
  const on = route === "chat" && !open;
  return (
    <div className="flex items-center gap-0.5">
      <a
        href={CHAT}
        aria-current={on ? "page" : undefined}
        title="New chat (⌘⇧O)"
        onClick={(e) => {
          if (!plainClick(e)) return;
          e.preventDefault();
          onNew();
        }}
        className={`${ROW} min-w-0 flex-1 ${on ? LIT : UNLIT}`}
      >
        <span aria-hidden="true" className="flex size-[20px] shrink-0 items-center justify-center text-ink">
          <Pencil size={15} />
        </span>
        <span className="whitespace-nowrap">New chat</span>
      </a>
      <button type="button" aria-label="Search chats" title="Search chats" onClick={() => setSearching(true)} className="press grid size-8 shrink-0 place-items-center rounded-full text-muted hover:bg-hover hover:text-ink">
        <Search size={15} />
      </button>
    </div>
  );
}

/** Chats Tia was already asked to name, so one she can't name is asked about once until the page is loaded again. */
const tried = new Set<string>();

/** Every chat, in groups. `q` keeps the ones whose name or page matches. */
export function ChatsTree({ session, ws, route, q, navigate, name = false }: { session: Session; ws: string; route: Route; q: string; navigate: (to: Route, id?: string) => void; /** Have Tia name the ones without a name yet; the sidebar's list does. */ name?: boolean }) {
  const { chats, loaded, rename, remove, pin } = useChatList(session, ws);
  const open = useOpenChatId(ws);
  const current = route === "chat" ? open : "";

  // Ten at a time: naming them reads the list again, which brings the next ten.
  useEffect(() => {
    if (!name) return;
    const due = chats.filter((c) => c.named === false && !tried.has(c.id)).slice(0, BATCH);
    if (!due.length) return;
    due.forEach((c) => tried.add(c.id));
    void nameChats(session, ws, due.map((c) => c.id));
  }, [name, chats, session, ws]);

  const words = q.trim();
  const groups = groupChats(chats, words);
  if (!groups.length) return loaded ? <p className="px-2 pt-4 text-[12px] text-muted">{words ? "No matching chats" : "No chats yet"}</p> : null;
  return (
    <section aria-label="Chats" className="flex flex-col pb-2">
      {groups.map((g) => (
        <Group key={g.key} icon={GROUP_ICON[g.key]} label={g.label} rows={g.rows} current={current} all={!!words}>
          {(c) => (
            <ChatLine
              key={c.id}
              c={c}
              on={c.id === current}
              onOpen={() => navigate("chat", c.id)}
              onPin={() => void pin(c)}
              onRename={() => void rename(c)}
              onDelete={() =>
                void remove(c, c.id === current).then((gone) => {
                  if (gone && c.id === current) navigate("chat");
                })
              }
            />
          )}
        </Group>
      ))}
    </section>
  );
}

function Group({ icon, label, rows, current, all, children }: { icon: React.ReactNode; label: string; rows: ChatRow[]; current: string; /** Show every row, as a search does. */ all: boolean; children: (c: ChatRow) => React.ReactNode }) {
  const [more, setMore] = useState(false);
  // The open chat always shows, even past the first five.
  const shown = all || more ? rows : rows.filter((c, i) => i < SHOWN || c.id === current);
  const left = rows.length - shown.length;
  return (
    <div>
      <p className="flex items-center gap-2.5 px-2 pt-4 pb-1 text-[12px] font-medium text-muted">
        <span aria-hidden="true" className="flex size-[20px] shrink-0 items-center justify-center">
          {icon}
        </span>
        {label}
      </p>
      <ul className="flex flex-col gap-px">
        {shown.map(children)}
        {left > 0 ? (
          <li className={BRANCH}>
            <button type="button" onClick={() => setMore(true)} className="flex min-h-[30px] w-full items-center gap-1.5 rounded-md px-2 text-left text-[13px] text-muted hover:bg-hover hover:text-ink">
              <ChevronDown size={13} />
              Show {left} more
            </button>
          </li>
        ) : null}
      </ul>
    </div>
  );
}

/** A row hanging from its group: the branch to it, and the trunk on to the next. */
const BRANCH =
  "relative ml-[27px] before:pointer-events-none before:absolute before:-top-px before:-left-[10px] before:h-[17px] before:w-[8px] before:rounded-bl-[7px] before:border-b before:border-l before:border-line-strong not-last:after:pointer-events-none not-last:after:absolute not-last:after:-top-px not-last:after:-bottom-px not-last:after:-left-[10px] not-last:after:border-l not-last:after:border-line-strong";

function ChatLine({ c, on, onOpen, onPin, onRename, onDelete }: { c: ChatRow; on: boolean; onOpen: () => void; onPin: () => void; onRename: () => void; onDelete: () => void }) {
  const title = c.title || "New chat";
  return (
    <li className={BRANCH}>
      <div className={`group flex min-w-0 items-start gap-0.5 rounded-md pr-0.5 transition-[background-color,color,box-shadow] duration-[150ms] ${on ? "bg-tile text-ink shadow-tile" : "text-body hover:bg-hover hover:text-ink"}`}>
        <a
          href={`/chat/${c.id}`}
          aria-current={on ? "page" : undefined}
          onClick={(e) => {
            if (!plainClick(e)) return;
            e.preventDefault();
            onOpen();
          }}
          className={`min-w-0 flex-1 rounded-md px-2 py-[6px] text-[13px] leading-[18px] [overflow-wrap:anywhere] ${on ? "font-semibold" : ""}`}
        >
          {c.waiting ? <span role="img" aria-label="Approval required" title="Approval required" className="mr-1.5 inline-block size-1.5 rounded-full bg-butter align-middle" /> : null}
          {title}
        </a>
        <span className="pt-[3px] opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 has-[[aria-expanded=true]]:opacity-100 [@media(hover:none)]:opacity-100">
          <MoreMenu
            small
            label={`More for ${title}`}
            items={[
              { label: c.pinnedAt ? "Unpin" : "Pin", run: onPin },
              { label: "Rename", run: onRename },
              { label: "Delete", run: onDelete, danger: true },
            ]}
          />
        </span>
      </div>
    </li>
  );
}
