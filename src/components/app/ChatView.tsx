"use client";

// Chat (docs/conversion-layout-plan.md Part 2, docs/redesign-plan.md R2): the first item of the sidebar, Tia's chat on a
// page of its own. The same chat as the Ask Tia panel (useTiaChat in AgentBar.tsx): it reads the account and does work
// with the MCP server's tools, with a Confirm card before anything sends, schedules or goes live. A new chat shows the
// drawing, one big title and the box; a chat under way is a 720px column with the box at the bottom, and its name in
// the header after Chat.

import { useEffect, useRef } from "react";
import { Plus } from "../Icons";
import { TiaInput, TiaThread, useTiaChat } from "./AgentBar";
import { Drawing } from "./Drawing";
import { IconButton, Page, type ViewProps } from "./ui";

const IDEAS = ["How did my last campaign do?", "Build a signup form for my email list", "Write a welcome email for new customers", "Which forms got the most fills this month?"];

export function ChatView({ session, ws }: ViewProps) {
  const t = useTiaChat({ session, ws, on: true, page: { route: "chat", id: "", title: "Chat" } });
  const input = useRef<HTMLTextAreaElement>(null);
  const empty = !t.messages.length;
  // The box moves from the middle to the bottom with the first question: keep typing in it.
  useEffect(() => {
    input.current?.focus();
  }, [empty, t.loaded]);
  const fresh = () => {
    t.fresh();
    input.current?.focus();
  };

  if (empty)
    return (
      <Page title="Chat" flush>
        <div className="flex min-h-full min-w-0 flex-col items-center justify-center gap-6 px-4 pt-12 pb-24 text-center md:px-6">
          {t.loaded ? (
            <>
              <Drawing kind="chat" mini="people" size={200} />
              <h2 className="text-[28px] leading-[34px] font-semibold tracking-[-0.025em] break-words text-ink">What should Tia do?</h2>
              <TiaInput t={t} inputRef={input} rows={2} size="lg" className="w-full max-w-[640px] text-left" />
              <div className="w-full max-w-[640px]">
                <TiaThread t={t} ideas={IDEAS} size="lg" />
              </div>
            </>
          ) : null}
        </div>
      </Page>
    );

  return (
    <Page
      title={t.chat?.title || "New chat"}
      back={{ label: "Chat", onClick: fresh }}
      flush
      actions={
        <IconButton label="New chat" onClick={fresh} disabled={!!t.busy}>
          <Plus size={15} />
        </IconButton>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex w-full max-w-[720px] min-w-0 flex-col px-4 py-8 md:px-6">
            <TiaThread t={t} ideas={IDEAS} size="lg" />
          </div>
        </div>
        <div className="mx-auto w-full max-w-[720px] min-w-0 px-4 pb-6 md:px-6">
          <TiaInput t={t} inputRef={input} rows={1} size="lg" />
        </div>
      </div>
    </Page>
  );
}
