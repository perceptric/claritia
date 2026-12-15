"use client";

// The campaign's Design tab (docs/campaign-page-plan.md section 3), like Omniscient's Studio: Tia's chat on the left
// and the email on the right on a gray well, as it arrives, on a computer or a phone. A click on a part of the email
// puts it in the message box as a chip, and Tia changes only that part. Her turns go through /api/email/chat, the
// canvas's call; a change lands through the shell's edit (saved after a pause), and Undo puts back the last one. The
// chat stays while the person moves between tabs. Open full editor opens the email on its group's canvas.

import type { Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { EmailDoc } from "@/lib/design/email/doc";
import type { Scope } from "@/lib/design/email/scope";
import { errorText } from "@/lib/attempt";
import { UserError } from "@/lib/errors";
import { ArrowUp, Plus, Undo, X } from "../../../Icons";
import { AiAvatar, Dots } from "../../Ai";
import { buildDoc, filled, type CanvasKit } from "../canvas/preview";
import { UNGROUPED } from "../canvas/EmailCanvasPage";
import { kitsBrandFirst } from "@/lib/brand/workspaceKit";
import { Button, ErrorNote, IconButton, Loading, must, Segmented, useQuery } from "../../ui";
import { answerOf, chatBody, partLabel, pickTarget, scopeOf, SUGGESTIONS, type Ask, type ChatLine, type ChatOut } from "./designChat";
import type { CampaignProps } from "./types";

const PHONE_WIDTH = 375;
const MIN_FRAME_HEIGHT = 200;
type Device = "computer" | "phone";
const DEVICES: { value: Device; label: string }[] = [
  { value: "computer", label: "Computer" },
  { value: "phone", label: "Phone" },
];

/** The chat of each campaign on this page, kept while the person moves between tabs. */
type Chat = { log: ChatLine[]; ask: (Ask & { scope: Scope }) | null; undo: { doc: EmailDoc; subject: string } | null };
const EMPTY: Chat = { log: [], ask: null, undo: null };
const chats = new Map<string, Chat>();

export function Design(props: CampaignProps) {
  const { sb, ws, row, draft, doc } = props;
  const [picked, setPicked] = useState<string | null>(null);
  const [device, setDevice] = useState<Device>("computer");
  const kits = useQuery(`email_canvas_kits:${ws.id}`, async () => (must(await kitsBrandFirst(sb, ws.id, "id, tokens, logo_url, design")) ?? []) as CanvasKit[]);
  // A part Tia removed is no longer picked.
  const pick = picked && pickTarget(doc, picked) === picked ? picked : null;
  const chat = useChat(props, pick);

  return (
    <div className="flex min-h-full flex-col md:h-full md:flex-row" data-campaign-design="">
      <aside className="flex min-h-[460px] shrink-0 flex-col border-b border-line bg-card md:min-h-0 md:w-[380px] md:border-r md:border-b-0">
        <ChatHead onNew={draft ? chat.reset : undefined} />
        <Messages chat={chat} draft={draft} />
        {draft ? (
          <div className="flex shrink-0 flex-col gap-2 p-3">
            {!chat.busy ? <Suggestions items={SUGGESTIONS[scopeOf(pick).kind]} onPick={(s) => chat.send(s)} /> : null}
            <Composer busy={chat.busy} picked={pick ? partLabel(doc, pick) : null} onUnpick={() => setPicked(null)} onSend={chat.send} />
          </div>
        ) : null}
      </aside>
      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Toolbar {...props} device={device} onDevice={setDevice} undo={draft && chat.state.undo && !chat.busy ? chat.undo : undefined} />
        <div className="flex min-h-0 flex-1 flex-col items-center overflow-auto bg-paper px-6 py-7">
          {kits.error ? <ErrorNote message={kits.error} onRetry={kits.reload} /> : null}
          {!kits.error && !kits.data ? <Loading /> : null}
          {kits.data ? <Preview {...props} kits={kits.data} device={device} picked={pick} onPick={(id) => setPicked((p) => (p === id ? null : id))} /> : null}
        </div>
      </section>
    </div>
  );
}

// The chat ----------------------------------------------------------------------------------------------------------

async function post<T>(session: Session, url: string, body: unknown, signal: AbortSignal): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify(body), signal });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw data.error ? new UserError(data.error) : new Error(`${url} ${res.status}`);
  return data;
}

type ChatApi = ReturnType<typeof useChat>;

/** Tia's turns on this email: the log, her question, the last change to undo, and whether she's working. */
function useChat(props: CampaignProps, picked: string | null) {
  const { session, ws, row, doc, subject, preheader, edit } = props;
  const [state, setState] = useState<Chat>(() => chats.get(row.id) ?? EMPTY);
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const latest = useRef({ state, doc, subject, preheader, picked });
  latest.current = { state, doc, subject, preheader, picked };
  const update = useCallback(
    (fn: (c: Chat) => Chat) =>
      setState((c) => {
        const next = fn(c);
        chats.set(row.id, next);
        return next;
      }),
    [row.id],
  );
  // Leaving the tab stops a turn in flight; the chat itself stays.
  useEffect(() => () => abort.current?.abort(), []);

  const turn = async (message: string, confirmed: boolean, scope: Scope) => {
    const now = latest.current;
    const ac = new AbortController();
    abort.current = ac;
    setBusy(true);
    update((c) => ({ ...c, ask: null, log: [...c.log, { kind: "you", text: message }] }));
    const sent = { doc: now.doc, subject: now.subject };
    try {
      const body = chatBody({ workspaceId: ws.id, emailId: row.id, doc: now.doc, subject: now.subject, preheader: now.preheader, message, history: now.state.log, confirmed, scope });
      const out = await post<ChatOut>(session, "/api/email/chat", body, ac.signal);
      const { apply, line } = answerOf(out, sent);
      if (apply) edit(apply);
      update((c) => ({ log: line ? [...c.log, line] : c.log, ask: out.ask ? { ...out.ask, scope } : null, undo: apply ? sent : c.undo }));
    } catch (e) {
      if (!ac.signal.aborted) update((c) => ({ ...c, log: [...c.log, { kind: "error", text: errorText(e), message, confirmed, scope }] }));
    } finally {
      if (abort.current === ac) abort.current = null;
      if (!ac.signal.aborted) setBusy(false);
    }
  };

  const send = (raw: string, confirmed = false, scope?: Scope) => {
    const message = raw.trim();
    if (!message || busy) return;
    void turn(message, confirmed, scope ?? scopeOf(latest.current.picked));
  };
  const retry = (l: Extract<ChatLine, { kind: "error" }>) => {
    if (busy) return;
    // The failed ask and its error go; the turn asks again.
    update((c) => {
      const i = c.log.indexOf(l);
      return { ...c, log: c.log.filter((_, k) => k !== i && k !== i - 1) };
    });
    void turn(l.message, l.confirmed, l.scope);
  };
  const stop = () => {
    abort.current?.abort();
    setBusy(false);
  };
  const undo = () => {
    const u = latest.current.state.undo;
    if (!u) return;
    edit({ doc: u.doc, subject: u.subject });
    update((c) => ({ ...c, undo: null }));
  };
  const reset = () => update((c) => ({ ...EMPTY, undo: c.undo }));
  return { state, busy, send, retry, stop, undo, reset };
}

function ChatHead({ onNew }: { onNew?: () => void }) {
  return (
    <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-3">
      <AiAvatar size={24} />
      <span className="text-[13px] font-medium text-ink">Tia</span>
      <span className="flex-1" />
      {onNew ? (
        <IconButton label="New chat" onClick={onNew}>
          <Plus size={15} />
        </IconButton>
      ) : null}
    </div>
  );
}

function Messages({ chat, draft }: { chat: ChatApi; draft: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const { log, ask } = chat.state;
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [log.length, ask, chat.busy]);
  const lastTia = [...log].reverse().find((l) => l.kind === "tia");
  return (
    <div ref={box} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-3 py-4">
      <TiaSays text={draft ? "Tell me what to change, or click a part of the email." : "This email was sent, so it can't change."} />
      {log.map((l, i) => (
        <Message key={i} line={l} onRetry={() => (l.kind === "error" ? chat.retry(l) : undefined)} />
      ))}
      {ask && !chat.busy ? (
        <div className="ml-8 flex flex-col gap-2">
          {lastTia?.kind === "tia" && lastTia.text === ask.question ? null : <p className="text-[13px] break-words text-ink">{ask.question}</p>}
          <div className="flex flex-wrap gap-1.5">
            {ask.choices.map((c) => (
              <Button key={c} size="sm" variant="ghost" onClick={() => chat.send(c, true, ask.scope)}>
                {c}
              </Button>
            ))}
          </div>
        </div>
      ) : null}
      {chat.busy ? (
        <div className="flex items-center gap-2 text-[12.5px] text-muted">
          <AiAvatar size={24} working />
          <Dots />
          <button type="button" onClick={chat.stop} className="ml-auto rounded-sm font-medium text-ink underline underline-offset-2 focus-visible:shadow-focus focus-visible:outline-none">
            Stop
          </button>
        </div>
      ) : null}
    </div>
  );
}

function TiaSays({ text, lines = [], note }: { text: string; lines?: string[]; note?: string }) {
  return (
    <div className="flex min-w-0 gap-2">
      <AiAvatar size={24} />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 pt-0.5">
        {text ? <p className="text-[13px] break-words whitespace-pre-line text-ink">{text}</p> : null}
        {lines.length ? (
          <ul className="flex flex-col gap-0.5">
            {lines.map((x, k) => (
              <li key={k} className="text-[12px] break-words text-muted">
                {x}
              </li>
            ))}
          </ul>
        ) : null}
        {note ? <p className="text-[12px] break-words text-muted">{note}</p> : null}
      </div>
    </div>
  );
}

function Message({ line, onRetry }: { line: ChatLine; onRetry: () => void }) {
  if (line.kind === "you") return <p className="max-w-[85%] self-end rounded-xl bg-paper-deep px-3 py-2 text-[13px] break-words whitespace-pre-line text-ink">{line.text}</p>;
  if (line.kind === "tia") return <TiaSays text={line.text} lines={line.lines} note={line.note} />;
  return <ErrorNote message={line.text} onRetry={onRetry} />;
}

function Suggestions({ items, onPick }: { items: string[]; onPick: (s: string) => void }) {
  return (
    <div className="flex min-w-0 flex-wrap gap-1.5">
      {items.map((s) => (
        <button key={s} type="button" onClick={() => onPick(s)} className="press inline-flex min-h-7 max-w-full items-center rounded-sm bg-card px-2.5 py-1 text-left text-[12.5px] font-medium text-body shadow-chip hover:bg-paper hover:text-ink focus-visible:shadow-focus focus-visible:outline-none">
          {s}
        </button>
      ))}
    </div>
  );
}

function Composer({ busy, picked, onUnpick, onSend }: { busy: boolean; picked: { kind: string; words: string } | null; onUnpick: () => void; onSend: (text: string) => void }) {
  const [text, setText] = useState("");
  const send = () => {
    if (!text.trim() || busy) return;
    onSend(text);
    setText("");
  };
  const label = [picked?.kind, picked?.words].filter(Boolean).join(": ");
  return (
    <div className="flex flex-col rounded-xl bg-card shadow-rest">
      {picked ? (
        <div className="flex min-w-0 px-2.5 pt-2.5">
          <span className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-sm bg-paper-deep py-0.5 pr-0.5 pl-2 text-[12px] text-ink" title={label}>
            <span className="min-w-0 truncate">{label}</span>
            <button type="button" aria-label={`Remove ${picked.kind}`} onClick={onUnpick} className="flex size-5 shrink-0 items-center justify-center rounded-full text-muted hover:text-ink focus-visible:shadow-focus focus-visible:outline-none">
              <X size={11} />
            </button>
          </span>
        </div>
      ) : null}
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
        rows={2}
        aria-label="Ask Tia"
        placeholder={picked ? "Ask Tia to change this part" : "Ask Tia"}
        className="min-h-[52px] w-full resize-none bg-transparent px-3 pt-2.5 text-[13px] text-ink outline-none placeholder:text-faint focus-visible:outline-none"
      />
      <div className="flex items-center justify-end px-2 pb-2">
        <button
          type="button"
          aria-label="Send"
          title="Send"
          disabled={busy || !text.trim()}
          onClick={send}
          className="press flex size-8 shrink-0 items-center justify-center rounded-full bg-brand text-on-brand shadow-primary hover:bg-brand-hover focus-visible:shadow-focus focus-visible:outline-none disabled:opacity-45"
        >
          <ArrowUp size={15} />
        </button>
      </div>
    </div>
  );
}

// The email ---------------------------------------------------------------------------------------------------------

function Toolbar({ row, navigate, device, onDevice, undo }: CampaignProps & { device: Device; onDevice: (d: Device) => void; undo?: () => void }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-card px-4 py-2">
      <Segmented value={device} options={DEVICES} onChange={onDevice} label="Show on" size="sm" />
      <span className="flex-1" />
      {undo ? (
        <Button variant="plain" size="sm" onClick={undo}>
          <Undo size={13} /> Undo
        </Button>
      ) : null}
      <Button variant="ghost" size="sm" onClick={() => navigate("emails", `campaigns/group/${row.group_id ?? UNGROUPED}`, `pick=${row.id}`)}>
        Open full editor
      </Button>
    </div>
  );
}

function Preview({ draft, doc, subject, preheader, from, kits, device, picked, onPick }: CampaignProps & { kits: CanvasKit[]; device: Device; picked: string | null; onPick: (id: string | null) => void }) {
  const html = useMemo(() => {
    try {
      return filled(buildDoc({ ...doc, settings: { ...doc.settings, preheader } }, kits, { marks: draft }));
    } catch {
      return "";
    }
  }, [doc, preheader, kits, draft]);
  const width = device === "phone" ? PHONE_WIDTH : doc.settings.width;
  const choose = (id: string | null) => onPick(pickTarget(doc, id));
  return (
    <div className="flex w-full flex-col items-center gap-3">
      <div className="flex max-w-full min-w-0 flex-col gap-0.5" style={{ width }}>
        <p className="text-[14px] font-medium break-words text-ink">{subject.trim() || <span className="text-faint">No subject</span>}</p>
        <p className="text-[12.5px] break-words text-muted">{[from.name || from.email, preheader.trim()].filter(Boolean).join(" · ")}</p>
      </div>
      {html ? <Frame html={html} width={width} picked={picked} onPick={draft ? choose : undefined} /> : <ErrorNote message="This email can't be shown." />}
    </div>
  );
}

/** The email in a frame at its width: a click picks the part under it; the picked part and the hovered one are outlined. */
function Frame({ html, width, picked, onPick }: { html: string; width: number; picked: string | null; onPick?: (id: string | null) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [first] = useState(html);
  const [ready, setReady] = useState(false);
  const [height, setHeight] = useState(MIN_FRAME_HEIGHT);
  const [hover, setHover] = useState<string | null>(null);
  const pickRef = useRef(onPick);
  useEffect(() => {
    pickRef.current = onPick;
  });

  // New HTML goes into the same frame, so it doesn't flash.
  useEffect(() => {
    const d = frame.current?.contentDocument;
    if (!ready || !d) return;
    d.documentElement.innerHTML = new DOMParser().parseFromString(html, "text/html").documentElement.innerHTML;
  }, [html, ready]);

  // Outlines, drawn inside the frame.
  useEffect(() => {
    const d = frame.current?.contentDocument;
    if (!ready || !d?.head) return;
    const s = (d.getElementById("cd-pick") as HTMLStyleElement | null) ?? Object.assign(d.createElement("style"), { id: "cd-pick" });
    const color = getComputedStyle(document.documentElement).getPropertyValue("--color-signal").trim() || "currentColor";
    const at = (id: string) => `[data-eid="${CSS.escape(id)}"]`;
    s.textContent = [
      pickRef.current ? "[data-eid]{cursor:pointer}" : "",
      "a{cursor:default!important}",
      hover && hover !== picked && pickRef.current ? `${at(hover)}{outline:1px solid ${color}!important;outline-offset:-1px}` : "",
      picked ? `${at(picked)}{outline:2px solid ${color}!important;outline-offset:-2px}` : "",
    ].join("\n");
    d.head.append(s);
  }, [html, ready, hover, picked]);

  const wire = () => {
    const d = frame.current?.contentDocument;
    const View = d?.defaultView as (Window & typeof globalThis) | null | undefined;
    if (!d || !View) return;
    setReady(true);
    const partAt = (e: Event) => (e.target instanceof View.Element ? (e.target.closest("[data-eid]")?.getAttribute("data-eid") ?? null) : null);
    d.addEventListener(
      "click",
      (e) => {
        // Links and forms in the email never go anywhere here.
        e.preventDefault();
        pickRef.current?.(partAt(e));
      },
      true,
    );
    d.addEventListener("submit", (e) => e.preventDefault(), true);
    d.addEventListener("mouseover", (e) => setHover(partAt(e)));
    d.addEventListener("mouseleave", () => setHover(null));
    const measure = () => setHeight(Math.max(MIN_FRAME_HEIGHT, Math.ceil(d.documentElement.scrollHeight)));
    new View.ResizeObserver(measure).observe(d.documentElement);
    measure();
  };

  return <iframe ref={frame} title="The email" srcDoc={first} sandbox="allow-same-origin" onLoad={wire} className="block max-w-full shrink-0 rounded-md bg-white shadow-rest" style={{ width, height }} />;
}
