"use client";

// Ask Tia (docs/audienceful-gaps-plan.md G10): a pill at the foot of every page opens a panel on the right that keeps
// the page in view. Tia answers questions about the account and does work with the MCP server's tools; a send,
// schedule or publish shows a Confirm card first (src/lib/agent/agent.ts). The page's place goes with each question.
// ⌘K's "Ask Tia" opens it too.

import { useEffect, useRef, useState } from "react";
import { Send, X } from "../Icons";
import { AiAvatar, AiMark } from "./Ai";
import { Button, ErrorNote, errorText, getJson, IconButton, postJson, type ViewProps } from "./ui";

type Msg = { role: "user" | "assistant"; text: string };
type Chat = { id: string; title: string; messages: Msg[]; pending: { token: string; summary: string } | null };

export const ASK_TIA_EVENT = "claritia:ask-tia";
const IDEAS = ["How did my last email do?", "Which forms got the most fills this month?", "Draft a welcome email for new customers"];

/** Pages with their own Tia bar (Form Studio, the email canvas) keep theirs; the pill stays out of the way there. */
export const hidesPill = (route: string, id: string) => (route === "forms" && !!id && id !== "templates") || (route === "emails" && id.startsWith("campaigns/"));

export function AgentBar({ session, ws, route, id, title }: Pick<ViewProps, "session" | "ws"> & { route: string; id: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [chat, setChat] = useState<Chat | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"" | "ask" | "confirm">("");
  const [error, setError] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(ASK_TIA_EVENT, show);
    return () => window.removeEventListener(ASK_TIA_EVENT, show);
  }, []);
  useEffect(() => {
    if (!open || loaded) return;
    getJson<{ chat: Chat | null }>(session, `/api/agent?workspaceId=${ws.id}`)
      .then((r) => setChat(r.chat))
      .catch((e) => setError(errorText(e)))
      .finally(() => setLoaded(true));
  }, [open, loaded, session, ws.id]);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [chat, busy]);

  const post = async (body: object, kind: "ask" | "confirm") => {
    setBusy(kind);
    setError("");
    try {
      const r = await postJson<{ chat: Chat | null }>(session, "/api/agent", { workspaceId: ws.id, chatId: chat?.id, ...body });
      setChat(r.chat);
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy("");
    }
  };
  const ask = async (words: string) => {
    const message = words.trim();
    if (!message || busy) return;
    setText("");
    // Shown at once; the saved chat replaces it.
    setChat((c) => ({ id: c?.id ?? "", title: c?.title ?? "", pending: null, messages: [...(c?.messages ?? []), { role: "user", text: message }] }));
    const ok = await post({ message, page: { route, id, title } }, "ask");
    if (!ok) setText(message);
  };
  const fresh = () => {
    setChat(null);
    setError("");
    input.current?.focus();
  };

  if (!open)
    return hidesPill(route, id) ? null : (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="press absolute right-4 bottom-4 z-30 inline-flex items-center gap-2 rounded-full bg-card px-4 py-2 text-[13px] text-ink shadow-chip hover:shadow-hover focus-visible:shadow-focus"
      >
        <AiMark size={14} /> Ask Tia anything
      </button>
    );

  const messages = chat?.messages ?? [];
  return (
    <aside
      aria-label="Ask Tia"
      onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
      className="anim-rise-sm absolute inset-y-0 right-0 z-40 flex w-full min-w-0 flex-col bg-card shadow-hover sm:w-[400px] md:rounded-r-xl"
    >
      <header className="flex min-w-0 items-center gap-2.5 border-b border-line px-4 py-3">
        <AiAvatar size={26} working={busy === "ask"} />
        <span className="min-w-0 flex-1 text-[14px] font-medium text-ink">Tia</span>
        {messages.length ? (
          <Button variant="ghost" size="sm" onClick={fresh} disabled={!!busy}>
            New chat
          </Button>
        ) : null}
        <IconButton label="Close" onClick={() => setOpen(false)}>
          <X size={15} />
        </IconButton>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {messages.length ? (
          <ul className="flex min-w-0 flex-col gap-4">
            {messages.map((m, i) => (
              <li key={i} className={`flex min-w-0 gap-2.5 ${m.role === "user" ? "justify-end" : ""}`}>
                {m.role === "assistant" ? <AiAvatar size={22} /> : null}
                <p className={`min-w-0 text-[13.5px] leading-relaxed break-words whitespace-pre-wrap ${m.role === "user" ? "max-w-[85%] rounded-2xl bg-paper px-3.5 py-2 text-ink shadow-chip" : "flex-1 text-body"}`}>{m.text}</p>
              </li>
            ))}
            {busy === "ask" ? (
              <li className="flex items-center gap-2.5">
                <AiAvatar size={22} working />
                <span className="anim-shimmer h-3 w-24 rounded-full bg-paper-deep" />
              </li>
            ) : null}
          </ul>
        ) : (
          <div className="flex min-w-0 flex-col gap-2">
            {IDEAS.map((q) => (
              <button key={q} type="button" onClick={() => void ask(q)} className="press w-fit max-w-full rounded-full bg-paper px-3.5 py-1.5 text-left text-[13px] text-ink shadow-chip hover:bg-hover focus-visible:shadow-focus">
                {q}
              </button>
            ))}
          </div>
        )}
        {chat?.pending ? (
          <section aria-label="Confirm" className="mt-4 flex min-w-0 flex-col gap-3 rounded-xl bg-paper p-4 shadow-rest">
            <p className="min-w-0 text-[13px] break-words text-ink">{chat.pending.summary}</p>
            <div className="flex min-w-0 flex-wrap gap-2">
              <Button size="sm" onClick={() => void post({ confirm: chat.pending!.token }, "confirm")} busy={busy === "confirm"} disabled={!!busy}>
                Confirm
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void post({ cancel: chat.pending!.token }, "confirm")} disabled={!!busy}>
                Cancel
              </Button>
            </div>
          </section>
        ) : null}
        <ErrorNote message={error} onClose={() => setError("")} className="mt-3" />
        <div ref={end} />
      </div>
      <form
        className="flex min-w-0 items-end gap-2 border-t border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(text);
        }}
      >
        <textarea
          ref={input}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void ask(text);
            }
          }}
          rows={2}
          placeholder="Ask Tia anything"
          aria-label="Ask Tia"
          className="min-w-0 flex-1 resize-none rounded-lg bg-paper px-3 py-2 text-[13.5px] text-ink shadow-input outline-none placeholder:text-faint"
        />
        <IconButton label="Send" type="submit" disabled={!text.trim() || !!busy} className="bg-brand text-on-brand hover:bg-brand-hover hover:text-on-brand">
          <Send size={14} />
        </IconButton>
      </form>
    </aside>
  );
}
