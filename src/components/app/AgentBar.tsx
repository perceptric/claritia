"use client";

// Ask Tia (docs/audienceful-gaps-plan.md G10): a pill at the foot of every page opens a panel on the right that keeps
// the page in view. Tia answers questions about the account and does work with the MCP server's tools; a send,
// schedule or publish shows a Confirm card first (src/lib/agent/agent.ts). The page's place goes with each question.
// ⌘K's "Ask Tia" opens it too. The same chat fills the Chat page (ChatView, docs/conversion-layout-plan.md Part 2):
// useTiaChat holds it, TiaThread draws the messages and the Confirm card, TiaInput the box.

import { useEffect, useRef, useState } from "react";
import { Send, X } from "../Icons";
import { AiAvatar, AiMark } from "./Ai";
import { Button, ErrorNote, errorText, getJson, IconButton, postJson, type ViewProps } from "./ui";

/** What Tia made or changed in a reply, as a link (docs/tia-campaigns-plan.md). */
export type MadeLink = { verb: string; kind: string; name: string; href: string };
type Msg = { role: "user" | "assistant"; text: string; made?: MadeLink[] };
type Chat = { id: string; title: string; messages: Msg[]; pending: { token: string; summary: string } | null };

export const ASK_TIA_EVENT = "claritia:ask-tia";
const IDEAS = ["How did my last email do?", "Which forms got the most fills this month?", "Draft a welcome email for new customers"];

/** Pages with their own Tia bar (Form Studio, the email canvas) keep theirs; the pill stays out of the way there. */
export const hidesPill = (route: string, id: string) => route === "chat" || route === "campaigns" || route === "social" || (route === "forms" && !!id && id !== "templates") || (route === "emails" && id.startsWith("campaigns/")) || (route === "pages" && !!id);

export type TiaChat = ReturnType<typeof useTiaChat>;

/** One chat with Tia: the saved chat (loaded once `on`), asking, confirming and starting over. */
/** `planId`: a campaign's own chat (its Tia panel), kept apart from Ask Tia's. */
export function useTiaChat({ session, ws, on, page, planId }: Pick<ViewProps, "session" | "ws"> & { on: boolean; page: { route: string; id: string; title: string }; planId?: string }) {
  const [chat, setChat] = useState<Chat | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"" | "ask" | "confirm">("");
  const [error, setError] = useState("");
  // The campaign a reply just made (216), for a page that opens it.
  const [madePlan, setMadePlan] = useState<string | null>(null);

  useEffect(() => {
    if (!on || loaded) return;
    getJson<{ chat: Chat | null }>(session, `/api/agent?workspaceId=${ws.id}${planId ? `&planId=${planId}` : ""}`)
      .then((r) => setChat(r.chat))
      .catch((e) => setError(errorText(e)))
      .finally(() => setLoaded(true));
  }, [on, loaded, session, ws.id, planId]);

  const post = async (body: object, kind: "ask" | "confirm") => {
    setBusy(kind);
    setError("");
    try {
      const r = await postJson<{ chat: Chat | null; planId?: string }>(session, "/api/agent", { workspaceId: ws.id, chatId: chat?.id, ...(planId ? { planId } : {}), ...body });
      setChat(r.chat);
      if (r.planId) setMadePlan(r.planId);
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
    const ok = await post({ message, page }, "ask");
    if (!ok) setText(message);
  };
  const fresh = () => {
    setChat(null);
    setError("");
  };
  return { chat, loaded, text, setText, busy, error, setError, post, ask, fresh, madePlan, messages: chat?.messages ?? [] };
}

/** The links under a reply: what Tia made or changed, each opening where it lives. */
function MadeLinks({ made, onOpen }: { made: MadeLink[]; onOpen?: (href: string) => void }) {
  return (
    <ul className="mt-2 flex min-w-0 flex-col gap-1">
      {made.map((m, i) => (
        <li key={`${i}:${m.href}`} className="flex min-w-0 flex-wrap items-center gap-1.5 text-[12.5px]">
          <span className="text-muted">{m.verb}</span>
          <a
            href={m.href}
            onClick={(e) => {
              if (!onOpen || e.metaKey || e.ctrlKey) return;
              e.preventDefault();
              onOpen(m.href);
            }}
            className="min-w-0 rounded-sm bg-paper px-1.5 py-0.5 break-words text-ink shadow-chip hover:bg-hover focus-visible:shadow-focus"
          >
            <span className="text-muted">{m.kind}: </span>
            {m.name}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** The messages, Tia working, the ideas before the first question, the Confirm card and any error. */
export function TiaThread({ t, ideas = IDEAS, size = "sm", onOpen }: { t: TiaChat; ideas?: string[]; size?: "sm" | "lg"; onOpen?: (href: string) => void }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [t.chat, t.busy]);
  const big = size === "lg";
  return (
    <>
      {t.messages.length ? (
        <ul className={`flex min-w-0 flex-col ${big ? "gap-6" : "gap-4"}`}>
          {t.messages.map((m, i) => (
            <li key={i} className={`flex min-w-0 ${big ? "gap-3" : "gap-2.5"} ${m.role === "user" ? "justify-end" : ""}`}>
              {m.role === "assistant" ? <AiAvatar size={big ? 24 : 22} /> : null}
              {m.role === "assistant" && m.made?.length ? (
                <div className={`min-w-0 flex-1 ${big ? "pt-0.5" : ""}`}>
                  <p className={`min-w-0 leading-relaxed break-words whitespace-pre-wrap text-body ${big ? "text-[14px]" : "text-[13.5px]"}`}>{m.text}</p>
                  <MadeLinks made={m.made} onOpen={onOpen} />
                </div>
              ) : (
                <p className={`min-w-0 leading-relaxed break-words whitespace-pre-wrap ${big ? "text-[14px]" : "text-[13.5px]"} ${m.role === "user" ? (big ? "max-w-[min(85%,520px)] rounded-xl bg-paper-deep px-3.5 py-2.5 text-ink" : "max-w-[85%] rounded-2xl bg-paper px-3.5 py-2 text-ink shadow-chip") : `flex-1 text-body ${big ? "pt-0.5" : ""}`}`}>{m.text}</p>
              )}
            </li>
          ))}
          {t.busy === "ask" ? (
            <li className={`flex items-center ${big ? "gap-3" : "gap-2.5"}`}>
              <AiAvatar size={big ? 24 : 22} working />
              {big ? <span className="text-[14px] text-muted">Working</span> : <span className="anim-shimmer h-3 w-24 rounded-full bg-paper-deep" />}
            </li>
          ) : null}
        </ul>
      ) : (
        <div className={`flex min-w-0 flex-wrap gap-2 ${big ? "justify-center" : "flex-col"}`}>
          {ideas.map((q) => (
            <button key={q} type="button" onClick={() => void t.ask(q)} className={`press w-fit max-w-full rounded-sm bg-paper px-3.5 py-1.5 text-left text-ink shadow-chip hover:bg-hover focus-visible:shadow-focus ${big ? "text-[13.5px]" : "text-[13px]"}`}>
              {q}
            </button>
          ))}
        </div>
      )}
      {t.chat?.pending && big ? (
        <section aria-label="Confirm" className="mt-4 ml-9 flex min-w-0 flex-col overflow-hidden rounded-xl bg-card shadow-rest">
          <div className="flex min-w-0 flex-col gap-1 px-4 py-3.5">
            <span className="text-[12px] font-medium text-muted">Confirm</span>
            <p className="min-w-0 text-[14px] break-words text-ink">{t.chat.pending.summary}</p>
          </div>
          <div className="flex min-w-0 flex-wrap gap-2 border-t border-line bg-paper px-4 py-2.5">
            <Button onClick={() => void t.post({ confirm: t.chat!.pending!.token }, "confirm")} busy={t.busy === "confirm"} disabled={!!t.busy}>
              Confirm
            </Button>
            <Button variant="plain" onClick={() => void t.post({ cancel: t.chat!.pending!.token }, "confirm")} disabled={!!t.busy}>
              Cancel
            </Button>
          </div>
        </section>
      ) : t.chat?.pending ? (
        <section aria-label="Confirm" className="mt-4 flex min-w-0 flex-col gap-3 rounded-xl bg-paper p-4 shadow-rest">
          <p className="min-w-0 text-[13px] break-words text-ink">{t.chat.pending.summary}</p>
          <div className="flex min-w-0 flex-wrap gap-2">
            <Button size="sm" onClick={() => void t.post({ confirm: t.chat!.pending!.token }, "confirm")} busy={t.busy === "confirm"} disabled={!!t.busy}>
              Confirm
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void t.post({ cancel: t.chat!.pending!.token }, "confirm")} disabled={!!t.busy}>
              Cancel
            </Button>
          </div>
        </section>
      ) : null}
      <ErrorNote message={t.error} onClose={() => t.setError("")} className="mt-3" />
      <div ref={end} />
    </>
  );
}

/** The box: Enter asks, Shift+Enter adds a line. `lg` is the Chat page's card, with Send under the text. */
export function TiaInput({ t, inputRef, rows = 2, className = "", size = "sm", placeholder = "Ask Tia anything" }: { t: TiaChat; inputRef?: React.RefObject<HTMLTextAreaElement | null>; rows?: number; className?: string; size?: "sm" | "lg"; placeholder?: string }) {
  const keys = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void t.ask(t.text);
    }
  };
  if (size === "lg")
    return (
      <form
        className={`flex min-w-0 flex-col gap-2 rounded-2xl bg-card pt-3 pr-3 pb-2 pl-4 shadow-hover ${className}`}
        onSubmit={(e) => {
          e.preventDefault();
          void t.ask(t.text);
        }}
      >
        <textarea ref={inputRef} value={t.text} onChange={(e) => t.setText(e.target.value)} onKeyDown={keys} rows={rows} placeholder={placeholder} aria-label="Ask Tia" className="min-h-10 min-w-0 resize-none bg-transparent text-[14px] leading-relaxed text-ink outline-none placeholder:text-faint" />
        <div className="flex min-w-0 items-center justify-end">
          <IconButton label="Send" type="submit" disabled={!t.text.trim() || !!t.busy} className="bg-brand text-on-brand hover:bg-brand-hover hover:text-on-brand">
            <Send size={14} />
          </IconButton>
        </div>
      </form>
    );
  return (
    <form
      className={`flex min-w-0 items-end gap-2 ${className}`}
      onSubmit={(e) => {
        e.preventDefault();
        void t.ask(t.text);
      }}
    >
      <textarea
        ref={inputRef}
        value={t.text}
        onChange={(e) => t.setText(e.target.value)}
        onKeyDown={keys}
        rows={rows}
        placeholder={placeholder}
        aria-label="Ask Tia"
        className="min-w-0 flex-1 resize-none rounded-lg bg-paper px-3 py-2 text-[13.5px] text-ink shadow-input outline-none placeholder:text-faint"
      />
      <IconButton label="Send" type="submit" disabled={!t.text.trim() || !!t.busy} className="bg-brand text-on-brand hover:bg-brand-hover hover:text-on-brand">
        <Send size={14} />
      </IconButton>
    </form>
  );
}

export function AgentBar({ session, ws, route, id, title }: Pick<ViewProps, "session" | "ws"> & { route: string; id: string; title: string }) {
  const [open, setOpen] = useState(false);
  const t = useTiaChat({ session, ws, on: open, page: { route, id, title } });
  const input = useRef<HTMLTextAreaElement>(null);

  const { setText } = t;
  useEffect(() => {
    // An event with words (a page's Ask Tia why) puts them in the box, ready to send.
    const show = (e: Event) => {
      const text = (e as CustomEvent<{ text?: string } | null>).detail?.text;
      if (text) setText(text);
      setOpen(true);
    };
    window.addEventListener(ASK_TIA_EVENT, show);
    return () => window.removeEventListener(ASK_TIA_EVENT, show);
  }, [setText]);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  if (!open)
    return hidesPill(route, id) ? null : (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="press absolute right-4 bottom-4 z-30 inline-flex items-center gap-2 rounded-sm bg-card px-4 py-2 text-[13px] text-ink shadow-chip hover:shadow-hover focus-visible:shadow-focus"
      >
        <AiMark size={14} /> Ask Tia anything
      </button>
    );

  return (
    <aside
      aria-label="Ask Tia"
      onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
      className="anim-rise-sm absolute inset-y-0 right-0 z-40 flex w-full min-w-0 flex-col bg-card shadow-hover sm:w-[400px] md:rounded-r-xl"
    >
      <header className="flex min-w-0 items-center gap-2.5 border-b border-line px-4 py-3">
        <AiAvatar size={26} working={t.busy === "ask"} />
        <span className="min-w-0 flex-1 text-[14px] font-medium text-ink">Tia</span>
        {t.messages.length ? (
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
        <IconButton label="Close" onClick={() => setOpen(false)}>
          <X size={15} />
        </IconButton>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <TiaThread t={t} />
      </div>
      <TiaInput t={t} inputRef={input} className="border-t border-line p-3" />
    </aside>
  );
}
