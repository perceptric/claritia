"use client";

// Chat (docs/conversion-layout-plan.md Part 2): the first item of the sidebar, Tia's chat on a page of its own. The
// same chat as the Ask Tia panel (useTiaChat in AgentBar.tsx): it reads the account and does work with the MCP
// server's tools, with a Confirm card before anything sends, schedules or goes live.

import { useEffect, useRef } from "react";
import { AiAvatar } from "./Ai";
import { TiaInput, TiaThread, useTiaChat } from "./AgentBar";
import { Button, type ViewProps } from "./ui";

const IDEAS = ["How did my last campaign do?", "Build a signup form for my newsletter", "Write a welcome email for new customers", "Which forms got the most fills this month?"];

export function ChatView({ session, ws }: ViewProps) {
  const t = useTiaChat({ session, ws, on: true, page: { route: "chat", id: "", title: "Chat" } });
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  const empty = !t.messages.length;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex min-h-[52px] min-w-0 flex-wrap items-center gap-2 border-b border-line px-4 py-2 md:px-6">
        <h1 className="min-w-0 flex-1 text-[16px] font-medium text-ink">Chat</h1>
        {!empty ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              t.fresh();
              input.current?.focus();
            }}
            disabled={!!t.busy}
          >
            New chat
          </Button>
        ) : null}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className={`mx-auto flex w-full max-w-[720px] min-w-0 flex-col px-4 md:px-6 ${empty ? "min-h-full justify-center gap-6 py-10" : "gap-4 py-8"}`}>
          {empty && t.loaded ? (
            <div className="flex flex-col items-center gap-3 text-center">
              <AiAvatar size={40} />
              <h2 className="text-[26px] font-medium tracking-[-0.03em] text-ink">What should we work on?</h2>
            </div>
          ) : null}
          {empty && t.loaded ? <TiaInput t={t} inputRef={input} rows={3} /> : null}
          <TiaThread t={t} ideas={IDEAS} size="lg" />
        </div>
      </div>
      {!empty ? (
        <div className="border-t border-line">
          <TiaInput t={t} inputRef={input} className="mx-auto w-full max-w-[720px] px-4 py-3 md:px-6" />
        </div>
      ) : null}
    </div>
  );
}
