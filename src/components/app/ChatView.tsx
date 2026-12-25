"use client";

// Chat (docs/conversion-layout-plan.md Part 2, docs/tia-everywhere.md): Chats in the sidebar opens it. The
// page is the open chat; every chat is in the sidebar beside it (ChatsNav.tsx), and in this header's Chats menu on phones. The
// open one is renamed or deleted from this header too (ChatRecents.tsx). It's the same chat as the panel the box opens
// (useTiaChat's shared chat in AgentBar.tsx), so a question asked anywhere carries on here, and /chat/<id> opens one.
// Tia reads the account and does work with the MCP server's tools, with a Confirm card before anything sends,
// schedules or goes live.
// A form or an email she makes opens beside the chat (ChatWork.tsx): it takes the left and the chat a column on the
// right, as on Campaigns. Where there's no room for both, her card under the reply opens it over the chat instead.

import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { ListIcon, Pencil, Plus, Trash } from "../Icons";
import { openHref, TiaInput, TiaThread, useTiaChat } from "./AgentBar";
import { useChatList } from "./ChatRecents";
import { ChatsTree } from "./ChatsNav";
import { Popover } from "./FilterBar";
import { SkillCards } from "./skills/parts";
import { TiaAvatar } from "./Tia";
import { IconButton, Loading, Page, type ViewProps } from "./ui";

const ChatWork = lazy(() => import("./ChatWork").then((m) => ({ default: m.ChatWork })));

const IDEAS = [
  "Summarize my last campaign's performance",
  "Build a signup form for my email list",
  "Write a welcome email for new customers",
  "Rank my forms by submissions this month",
];

export function ChatView({ sb, session, ws, id, navigate }: ViewProps) {
  const t = useTiaChat({
    session,
    ws,
    on: !id,
    page: { route: "chat", id: "", title: "Chat" },
    beside: true,
  });
  const [list, setList] = useState<HTMLElement | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  // The same list as the sidebar and Search: renaming here renames there.
  const { chats, rename, remove } = useChatList(session, ws.id);
  const empty = !t.messages.length;
  const open = t.open;
  const saved = t.chat?.id
    ? (chats.find((c) => c.id === t.chat!.id) ?? {
        id: t.chat.id,
        title: t.chat.title,
      })
    : null;

  // /chat/<id> opens that chat (a row in the sidebar or Search, or Open in Chat from a page's panel).
  useEffect(() => {
    if (id) void open(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  // The box moves from the middle to the bottom with the first question: keep typing in it.
  useEffect(() => {
    input.current?.focus();
  }, [empty, t.loaded]);

  const fresh = () => {
    t.fresh();
    if (id) navigate("chat");
    input.current?.focus();
  };

  return (
    <Page
      title={(!empty && saved?.title) || "New chat"}
      flush
      actions={
        <>
          {saved && !empty ? (
            <>
              <IconButton label="Rename" onClick={() => void rename(saved)}>
                <Pencil size={15} />
              </IconButton>
              <IconButton
                label="Delete"
                disabled={!!t.busy}
                onClick={() =>
                  void remove(saved, true).then((gone) => {
                    if (gone && id) navigate("chat");
                  })
                }
              >
                <Trash size={15} />
              </IconButton>
            </>
          ) : null}
          {/* Phones have no sidebar of chats: the list and New chat are here for them. */}
          <span className="flex md:hidden">
            <IconButton label="Chats" onClick={(e) => setList(list ? null : e.currentTarget)}>
              <ListIcon size={15} />
            </IconButton>
            {list ? (
              <Popover anchor={list} onClose={() => setList(null)} width={280}>
                <div className="px-2 pb-1">
                  <ChatsTree
                    session={session}
                    ws={ws.id}
                    route="chat"
                    q=""
                    navigate={(to, chatId) => {
                      setList(null);
                      navigate(to, chatId);
                    }}
                  />
                </div>
              </Popover>
            ) : null}
            <IconButton label="New chat" onClick={fresh} disabled={!!t.busy}>
              <Plus size={15} />
            </IconButton>
          </span>
        </>
      }
    >
      <div className="@container relative flex h-full min-h-0">
        {t.work ? (
          <div
            data-chat-work=""
            className={`min-h-0 min-w-0 flex-1 bg-paper @min-[760px]:static @min-[760px]:flex ${t.workBy === "person" ? "absolute inset-0 z-10 flex" : "hidden"}`}
          >
            <Suspense fallback={<Loading />}>
              <ChatWork
                key={t.work.href}
                sb={sb}
                ws={ws}
                navigate={openHref(navigate)}
                made={t.work}
                works={t.works}
                onPick={t.show}
                onName={t.named}
                onClose={() => t.show(null)}
              />
            </Suspense>
          </div>
        ) : null}
        {empty ? (
          <div className="flex min-h-full min-w-0 flex-1 flex-col items-center justify-center-safe gap-6 overflow-y-auto [overflow-anchor:none] px-4 pt-12 pb-24 text-center md:px-6">
            {t.loaded || id ? (
              <>
                <TiaAvatar size={112} />
                <h2 className="text-[28px] leading-[34px] font-bold tracking-[-0.035em] break-words text-ink">
                  Assign a task to Tia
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
          <div
            className={`flex min-h-0 min-w-0 flex-1 flex-col ${t.work ? "border-line @min-[760px]:w-[380px] @min-[760px]:flex-none @min-[760px]:border-l" : ""}`}
          >
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="mx-auto flex w-full max-w-[720px] min-w-0 flex-col px-4 py-8 md:px-6">
                <TiaThread
                  t={t}
                  ideas={IDEAS}
                  size="lg"
                  onOpen={openHref(navigate)}
                  onShow={t.show}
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
