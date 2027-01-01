"use client";

// Ask Tia (docs/audienceful-gaps-plan.md G10): ⌘K's Ask Tia (or a page's Ask Tia button) opens a panel on the right that keeps
// the page in view. Tia answers questions about the account and does work with the MCP server's tools; a send,
// schedule or publish shows a Confirm card first (src/lib/agent/agent.ts). The page's place goes with each question.
// ⌘K's "Ask Tia" opens it too. The same chat fills the Chat page (ChatView, docs/conversion-layout-plan.md Part 2):
// useTiaChat holds it, TiaThread draws the messages and the Confirm card, TiaInput the box.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { dockHere } from "@/lib/agent/chats";
import type { FormSpec, FormValues } from "@/lib/agent/chatForm";
import { madeIn, workOf, worksIn, type Made } from "@/lib/agent/made";
import {
  CHAT_MODEL,
  TIA_MODELS,
  tiaModelOf,
  type TiaModel,
} from "@/lib/ai/chatModel";
import { cache } from "@/lib/queryCache";
import {
  ArrowUp,
  ArrowUpRight,
  Box,
  Eye,
  FormIcon,
  Mail,
  Mic,
  Paperclip,
  Pencil,
  X,
} from "../Icons";
import { AiAvatar, ClaudeLogo } from "./Ai";
import { ChatForm } from "./ChatForm";
import { HueTile } from "./Hue";
import { Reply } from "./Markdown";
import { Select } from "./Select";
import { useIsFullWindow } from "./fullWindow";
import { TiaFoot, TiaSide, useAskTia } from "./tiaRoom";
import {
  SkillGlyph,
  SlashMenu,
  useSkills,
  useSlashMenu,
  type SkillItem,
} from "./skills/parts";
import {
  Button,
  ErrorNote,
  errorText,
  getJson,
  IconButton,
  invalidate,
  postJson,
  type Route,
  type ViewProps,
} from "./ui";

type Msg = {
  role: "user" | "assistant";
  text: string;
  made?: Made[];
  skill?: { key: string; title: string };
};
type Chat = {
  id: string;
  title: string;
  messages: Msg[];
  pending: { token: string; summary: string; form?: FormSpec } | null;
  planId?: string | null;
};

const IDEAS = [
  "Summarize my last email's performance",
  "Rank my forms by submissions this month",
  "Draft a welcome email for new customers",
];

export type TiaChat = ReturnType<typeof useTiaChat>;

/** One chat with Tia: the saved chat (loaded once `on`), asking, confirming and starting over. */
/** `planId`: a campaign's own chat (its Tia panel), kept apart from Ask Tia's. */
/** Where the picked model is kept on this computer. */
const MODEL_KEY = "claritia:tia-model";
/** For values read once from the browser that nothing here needs to watch. */
const noSubscribe = () => () => {};
/** A file sent to Tia: its name and words. */
export type TiaFile = { name: string; text: string };

type Busy = "" | "ask" | "confirm";
type State = {
  ws: string;
  chat: Chat | null;
  loaded: boolean;
  busy: Busy;
  error: string;
  /** The skill picked in the box (docs/tia-skills-plan.md Part 3.1): it goes with each question until it's taken off. */
  skill: SkillItem | null;
  /** The form or email open beside the chat, by its page, and who opened it: Tia as she made it, or the person. */
  work: { href: string; by: "tia" | "person"; name?: string } | null;
};
const EMPTY: State = {
  ws: "",
  chat: null,
  loaded: false,
  busy: "",
  error: "",
  skill: null,
  work: null,
};

/**
 * The open chat, shared by every Tia box that isn't a campaign's own (docs/tia-everywhere.md): the Chat page, the box
 * at the foot of each page with its panel, and Social's panel all show the same chat, the way Arrowsterr does. A reply
 * asked for in one shows in all, and keeps coming in while you move between pages.
 */
const shared = { state: EMPTY, subs: new Set<() => void>(), loading: "" };
const setShared = (patch: Partial<State>) => {
  shared.state = { ...shared.state, ...patch };
  shared.subs.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  shared.subs.add(f);
  return () => void shared.subs.delete(f);
};
const readShared = () => shared.state;

/** The open shared chat's id in this workspace, or "" while it's a new chat (the sidebar lights it). */
export function useOpenChatId(ws: string): string {
  const s = useSyncExternalStore(subscribe, readShared, readShared);
  return s.ws === ws ? (s.chat?.id ?? "") : "";
}

/** The starter words a skill hands to the next shared box that opens (the Skills page's Use in chat). */
let draft = "";
/** Starts a new shared chat, with a skill picked and its words in the box when one is given. */
export function startChat(ws: string, skill: SkillItem | null = null) {
  if (shared.state.busy) return;
  draft = skill?.starter ?? "";
  setShared({ ...EMPTY, ws, loaded: true, skill });
}

/** A link in a reply ("/campaigns/<id>/piece/<id>") opened in the app: navigate("campaigns", "<id>/piece/<id>"). */
export const openHref = (navigate: ViewProps["navigate"]) => (href: string) => {
  const [first = "", ...rest] = href.split("?")[0]!.split("/").filter(Boolean);
  navigate(first as Route, rest.join("/"));
};

/** Said when a chat is made, answered, renamed or deleted, so the Chat page's list reads them again. */
export const CHATS_EVENT = "claritia:chats";
const chatsChanged = () => window.dispatchEvent(new Event(CHATS_EVENT));

/** Tia changed these: the lists that show them read again, and their editors open on what she wrote, never an old copy. */
export const workKey = (ws: string, id: string) => `tia_work:${ws}:${id}`;
function madeChanged(ws: string, made: Made[]) {
  for (const m of made) {
    if (m.kind === "Workflows") invalidate(`workflows_home:${ws}`);
    const work = workOf(m.href);
    if (!work) continue;
    invalidate(workKey(ws, work.id));
    if (work.kind === "form") {
      invalidate(`forms:${ws}`);
      invalidate(`form_names:${ws}`);
      invalidate("app_counts");
      cache.renew(`form:${ws}:${work.id}`);
    } else {
      invalidate(`email_campaigns:${ws}`);
      cache.renew(`campaign:${work.id}`);
      cache.renew(`email_canvas:em:${work.id}`);
    }
  }
}

/** What a saved form, a Confirm or Tia's own change to people can touch: their lists read again when they're on screen. */
const RECORD_KEYS = /^(?:audience\w*|lists|forms|form_names|workflows_home|email_campaigns|campaign_plans|landing_pages):/;
const PEOPLE = new Set(["Contact", "Contacts", "List", "Tag", "Field", "Segment"]);
function recordsChanged(ws: string) {
  invalidate((key) => RECORD_KEYS.test(key) && key.includes(ws));
  invalidate("app_counts");
}

/** The questions after which Tia names a chat for its goal: once answered, and again when the goal is clearer. */
const NAME_AFTER = [1, 3];
/** Has Tia name these chats (src/lib/agent/chatName.ts). Nothing waits for it; one that fails keeps its first message. */
export async function nameChats(session: ViewProps["session"], ws: string, ids: string[]) {
  try {
    const { named } = await postJson<{
      named: { id: string; title: string }[];
    }>(session, "/api/agent", { workspaceId: ws, name: ids });
    if (!named.length) return;
    const chat = shared.state.chat;
    const mine = named.find((n) => n.id === chat?.id);
    if (chat && mine) setShared({ chat: { ...chat, title: mine.title } });
    chatsChanged();
  } catch {}
}

export function useTiaChat({
  session,
  ws,
  on,
  page,
  planId,
  alone = false,
  beside = false,
}: Pick<ViewProps, "session" | "ws"> & {
  on: boolean;
  page: { route: string; id: string; title: string };
  planId?: string;
  /** A chat of this box's own, apart from the shared one (Campaigns' first prompt starts afresh each visit). */
  alone?: boolean;
  /** The Chat page: what Tia made opens beside the chat (ChatWork.tsx), and is what the next question is about. */
  beside?: boolean;
}) {
  const all = useSyncExternalStore(subscribe, readShared, readShared);
  const [own, setOwn] = useState<State>(EMPTY);
  const local = !!planId || alone;
  const s: State = local ? own : all.ws === ws.id ? all : EMPTY;
  // A campaign's panel keeps its own chat; every other box changes the shared one.
  const set = (patch: Partial<State> | ((prev: State) => Partial<State>)) => {
    if (local)
      return setOwn((prev) => ({
        ...prev,
        ...(typeof patch === "function" ? patch(prev) : patch),
      }));
    const prev =
      shared.state.ws === ws.id ? shared.state : { ...EMPTY, ws: ws.id };
    setShared({
      ...prev,
      ...(typeof patch === "function" ? patch(prev) : patch),
    });
  };
  const { chat, loaded, busy, error, skill } = s;
  const works = beside ? worksIn(chat?.messages ?? []) : [];
  const shown = beside && s.work ? workOf(s.work.href) : null;
  const found = shown && works.find((w) => workOf(w.href)?.id === shown.id);
  // An older chat doesn't have its name; the preview reads it (`named`).
  const work = found ? { ...found, name: found.name || (s.work?.name ?? "") } : null;
  const about = work && shown ? { route: work.kind === "Form" ? "forms" : "emails", id: shown.id, title: work.name || work.kind } : page;
  const skills = useSkills(session, ws.id, on);
  // The model picked on this computer: read from storage, with the default on the server and before it's read.
  const [picked, setPicked] = useState<TiaModel | null>(null);
  const stored = useSyncExternalStore(
    noSubscribe,
    () => localStorage.getItem(MODEL_KEY),
    () => null,
  );
  const model: TiaModel =
    picked ?? (stored === null ? CHAT_MODEL : tiaModelOf(stored));
  const [file, setFile] = useState<TiaFile | null>(null);
  // The page goes with each question unless its chip is taken off the box.
  const [withPage, setWithPage] = useState(true);
  const setModel = (m: TiaModel) => {
    setPicked(m);
    localStorage.setItem(MODEL_KEY, m);
  };
  const [text, setText] = useState(() => (local ? "" : draft));
  // The hand-off is read once, by the box that opened with it.
  useEffect(() => {
    if (!local) draft = "";
  }, [local]);
  // The campaign a reply just made (216), for a page that opens it.
  const [madePlan, setMadePlan] = useState<string | null>(null);

  useEffect(() => {
    if (!on || loaded) return;
    // The shared chat loads once for every box that shows it.
    const key = local ? "" : ws.id;
    if (key && shared.loading === key) return;
    if (key) shared.loading = key;
    getJson<{ chat: Chat | null }>(
      session,
      `/api/agent?workspaceId=${ws.id}${planId ? `&planId=${planId}` : ""}`,
    )
      .then((r) => set({ chat: r.chat, loaded: true }))
      .catch((e) => set({ error: errorText(e), loaded: true }))
      .finally(() => {
        if (key && shared.loading === key) shared.loading = "";
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, loaded, session, ws.id, planId, local]);

  const post = async (body: object, kind: "ask" | "confirm") => {
    set({ busy: kind, error: "" });
    try {
      const r = await postJson<{ chat: Chat | null; planId?: string }>(
        session,
        "/api/agent",
        {
          workspaceId: ws.id,
          chatId: chat?.id || undefined,
          ...(planId ? { planId } : {}),
          zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          ...body,
        },
      );
      // What the reply made: a form or an email opens beside the chat at once.
      const last = r.chat?.messages.at(-1);
      const made = last?.role === "assistant" ? (last.made ?? []) : [];
      const newest = made.findLast((m) => workOf(m.href));
      set({
        chat: r.chat,
        busy: "",
        ...(newest ? { work: { href: newest.href, by: "tia" } } : {}),
      });
      madeChanged(ws.id, made);
      if (kind === "confirm" || made.some((m) => PEOPLE.has(m.kind))) recordsChanged(ws.id);
      if (r.planId) setMadePlan(r.planId);
      chatsChanged();
      const asked = r.chat?.messages.filter((m) => m.role === "user").length;
      if (kind === "ask" && r.chat && NAME_AFTER.includes(asked ?? 0))
        void nameChats(session, ws.id, [r.chat.id]);
      return true;
    } catch (e) {
      set({ error: errorText(e), busy: "" });
      return false;
    }
  };
  const ask = async (words: string) => {
    const message = words.trim();
    if (!message || busy) return;
    setText("");
    // Shown at once; the saved chat replaces it.
    set((p) => ({
      chat: {
        id: p.chat?.id ?? "",
        title: p.chat?.title ?? "",
        pending: null,
        planId: p.chat?.planId ?? null,
        messages: [
          ...(p.chat?.messages ?? []),
          { role: "user", text: message },
        ],
      },
    }));
    const ok = await post(
      {
        message,
        model,
        ...(skill ? { skill: skill.key } : {}),
        ...(withPage ? { page: about } : {}),
        ...(file ? { file } : {}),
      },
      "ask",
    );
    if (!ok) setText(message);
    else setFile(null);
  };
  /** Sends the form waiting in the chat; one that couldn't be saved stays as it was filled in. */
  const submit = async (values: FormValues) => {
    await post({ submit: chat!.pending!.token, values, model, ...(withPage ? { page: about } : {}) }, "confirm");
  };
  const fresh = () =>
    set({ chat: null, error: "", loaded: true, skill: null, work: null });
  /** Open one of the chat's forms or emails beside it, or close it (null). */
  const show = (href: string | null) =>
    set({ work: href ? { href, by: "person" } : null });
  /** Open one of the person's chats (from the Chat page's list or its address) to carry on with it. */
  const open = async (id: string) => {
    if (chat?.id === id) return true;
    try {
      const r = await getJson<{ chat: Chat | null }>(
        session,
        `/api/agent?workspaceId=${ws.id}&chatId=${id}`,
      );
      set({ chat: r.chat, loaded: true, error: "", work: null });
      return true;
    } catch (e) {
      set({ error: errorText(e), loaded: true });
      return false;
    }
  };
  const named = (name: string) =>
    set((p) => ({ work: p.work ? { ...p.work, name } : null }));
  const setError = (e: string) => set({ error: e });
  /** Pick a skill for the next questions; a card's starter words go in the box when it's empty. */
  const pickSkill = (next: SkillItem | null, starter = "") => {
    set({ skill: next });
    if (next)
      setText((v) =>
        v.replace(/^\/\S*\s?/, "").trim()
          ? v.replace(/^\/\S*\s?/, "")
          : starter,
      );
  };
  return {
    skill,
    skills: skills.data ?? [],
    pickSkill,
    chat,
    loaded,
    text,
    setText,
    busy,
    error,
    setError,
    post,
    ask,
    submit,
    fresh,
    open,
    madePlan,
    messages: chat?.messages ?? [],
    model,
    setModel,
    file,
    setFile,
    withPage,
    setWithPage,
    page: about,
    works,
    work,
    workBy: s.work?.by ?? null,
    show,
    named,
  };
}

/** The skill a reply used, above it (docs/tia-skills-plan.md Part 3.3); it opens the skill's page. */
function UsedSkill({
  skill,
  onOpen,
}: {
  skill: { key: string; title: string };
  onOpen?: (href: string) => void;
}) {
  const href = `/skills/${skill.key.replace(/^system:/, "")}`;
  return (
    <a
      href={href}
      onClick={(e) => {
        if (!onOpen || e.metaKey || e.ctrlKey) return;
        e.preventDefault();
        onOpen(href);
      }}
      className="mb-1 inline-flex max-w-full items-center gap-1.5 rounded-sm text-[12px] text-faint hover:text-ink focus-visible:shadow-focus"
    >
      <Box size={12} />
      <span className="min-w-0 break-words">Used {skill.title}</span>
    </a>
  );
}

/** The links under a reply: what Tia made or changed, each opening where it lives. */
function MadeLinks({
  made,
  onOpen,
}: {
  made: Made[];
  onOpen?: (href: string) => void;
}) {
  return (
    <ul className="mt-2 flex min-w-0 flex-col gap-1">
      {made.map((m, i) => (
        <li
          key={`${i}:${m.href}`}
          className="flex min-w-0 flex-wrap items-center gap-1.5 text-[13px]"
        >
          <span className="text-muted">{VERB[m.verb] ?? m.verb}</span>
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

/** A form's or an email's icon on its section's tile. */
export function WorkTile({ kind, size = 32 }: { kind: "form" | "email"; size?: number }) {
  return (
    <HueTile hue={kind === "form" ? "sage" : "amber"} size={size}>
      {kind === "form" ? <FormIcon size={16} /> : <Mail size={16} />}
    </HueTile>
  );
}

/**
 * A form or an email Tia made, as a card under her reply. On the Chat page a click shows it beside the chat (`onShow`);
 * anywhere else it opens in its editor.
 */
function WorkCard({
  m,
  kind,
  on,
  onOpen,
  onShow,
}: {
  m: Made;
  kind: "form" | "email";
  on: boolean;
  onOpen?: (href: string) => void;
  onShow?: (href: string) => void;
}) {
  const act = onShow ?? onOpen;
  return (
    <a
      href={m.href}
      aria-current={on ? "true" : undefined}
      onClick={(e) => {
        if (!act || e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        act(m.href);
      }}
      className={`flex w-full max-w-[420px] min-w-0 items-center gap-3 rounded-xl p-3 transition-[background-color,box-shadow] duration-[150ms] hover:bg-hover focus-visible:shadow-focus ${on ? "bg-card shadow-picked" : "bg-card shadow-rest"}`}
    >
      <WorkTile kind={kind} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[14px] font-semibold break-words text-ink">
          {m.name || m.kind}
        </span>
        {m.name || m.verb ? (
          <span className="text-[12px] text-muted">
            {[m.name ? m.kind : "", VERB[m.verb] ?? m.verb]
              .filter(Boolean)
              .join(" · ")}
          </span>
        ) : null}
      </span>
      {onShow ? (
        <Eye size={15} className="shrink-0 text-faint" />
      ) : (
        <ArrowUpRight size={15} className="shrink-0 text-faint" />
      )}
    </a>
  );
}

/** Under a reply: its forms and emails as cards, and anything else it made as links. */
function MadeUnder({
  made,
  open,
  onOpen,
  onShow,
}: {
  made: Made[];
  open: Made | null;
  onOpen?: (href: string) => void;
  onShow?: (href: string) => void;
}) {
  const openId = open ? workOf(open.href)?.id : undefined;
  const cards = made.flatMap((m) => {
    const work = workOf(m.href);
    return work ? [{ m, work }] : [];
  });
  const links = made.filter((m) => !workOf(m.href));
  return (
    <>
      {cards.length ? (
        <div className="mt-3 flex min-w-0 flex-col gap-2">
          {cards.map(({ m, work }) => (
            <WorkCard
              key={work.id}
              m={work.id === openId ? { ...m, name: m.name || open!.name } : m}
              kind={work.kind}
              on={work.id === openId}
              onOpen={onOpen}
              onShow={onShow}
            />
          ))}
        </div>
      ) : null}
      {links.length ? <MadeLinks made={links} onOpen={onOpen} /> : null}
    </>
  );
}

/** The messages, Tia working, the ideas before the first question, the Confirm card and any error. */
export function TiaThread({
  t,
  ideas = IDEAS,
  size = "sm",
  onOpen,
  onShow,
}: {
  t: TiaChat;
  ideas?: string[];
  size?: "sm" | "lg";
  onOpen?: (href: string) => void;
  /** Shows a form or an email beside the chat, where there's room for it (the Chat page). */
  onShow?: (href: string) => void;
}) {
  const end = useRef<HTMLDivElement>(null);
  // The newest message in view; an empty chat (a new chat's start screen, its ideas) stays where it is.
  const said = t.messages.length > 0 || t.busy;
  const form = !!t.chat?.pending?.form;
  useEffect(() => {
    // A form brings itself into view (ChatForm.tsx).
    if (said && !form) end.current?.scrollIntoView({ block: "end" });
  }, [t.chat, t.busy, said, form]);
  const big = size === "lg";
  return (
    <>
      {t.messages.length ? (
        <ul className={`flex min-w-0 flex-col ${big ? "gap-6" : "gap-4"}`}>
          {t.messages.map((m, i) => (
            <li
              key={i}
              className={`flex min-w-0 ${big ? "gap-3" : "gap-2.5"} ${m.role === "user" ? "justify-end" : ""}`}
            >
              {m.role === "assistant" ? (
                <AiAvatar size={big ? 24 : 22} />
              ) : null}
              {m.role === "assistant" ? (
                <div className={`min-w-0 flex-1 ${big ? "pt-0.5" : ""}`}>
                  {m.skill ? (
                    <UsedSkill skill={m.skill} onOpen={onOpen} />
                  ) : null}
                  <Reply text={m.text} onOpen={onOpen} />
                  <MadeUnder
                    made={madeIn(m)}
                    open={t.work}
                    onOpen={onOpen}
                    onShow={onShow}
                  />
                </div>
              ) : (
                <p
                  className={`min-w-0 text-[14px] leading-relaxed break-words whitespace-pre-wrap text-ink ${big ? "max-w-[min(85%,520px)] rounded-xl bg-paper-deep px-3.5 py-2.5" : "max-w-[85%] rounded-2xl bg-paper px-3.5 py-2 shadow-chip"}`}
                >
                  {m.text}
                </p>
              )}
            </li>
          ))}
          {t.busy === "ask" ? (
            <li className={`flex items-center ${big ? "gap-3" : "gap-2.5"}`}>
              <AiAvatar size={big ? 24 : 22} working />
              {big ? (
                <span className="text-[14px] text-muted">Working</span>
              ) : (
                <span className="anim-shimmer h-3 w-24 rounded-full bg-paper-deep" />
              )}
            </li>
          ) : null}
        </ul>
      ) : (
        <div
          className={`flex min-w-0 flex-wrap gap-2 ${big ? "justify-center" : "flex-col"}`}
        >
          {ideas.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => void t.ask(q)}
              className={`press w-fit max-w-full rounded-sm bg-paper px-3.5 py-1.5 text-left text-ink shadow-chip hover:bg-hover focus-visible:shadow-focus ${big ? "text-[14px]" : "text-[13px]"}`}
            >
              {q}
            </button>
          ))}
        </div>
      )}
      {t.chat?.pending?.form ? (
        <ChatForm
          key={t.chat.pending.token}
          form={t.chat.pending.form}
          big={big}
          busy={t.busy === "confirm"}
          disabled={!!t.busy}
          onSend={(values) => void t.submit(values)}
          error={t.error}
          onError={t.setError}
          onCancel={() => void t.post({ cancel: t.chat!.pending!.token }, "confirm")}
        />
      ) : t.chat?.pending && big ? (
        <section
          aria-label="Confirm"
          className="mt-4 ml-9 flex min-w-0 flex-col overflow-hidden rounded-xl bg-card shadow-rest"
        >
          <div className="flex min-w-0 flex-col gap-1 px-4 py-3.5">
            <span className="text-[12px] font-medium text-muted">Confirm</span>
            <p className="max-h-60 min-w-0 overflow-y-auto text-[14px] break-words text-ink">
              {t.chat.pending.summary}
            </p>
          </div>
          <div className="flex min-w-0 flex-wrap gap-2 border-t border-line bg-paper px-4 py-2.5">
            <Button
              onClick={() =>
                void t.post({ confirm: t.chat!.pending!.token }, "confirm")
              }
              busy={t.busy === "confirm"}
              disabled={!!t.busy}
            >
              Confirm
            </Button>
            <Button
              variant="plain"
              onClick={() =>
                void t.post({ cancel: t.chat!.pending!.token }, "confirm")
              }
              disabled={!!t.busy}
            >
              Cancel
            </Button>
          </div>
        </section>
      ) : t.chat?.pending ? (
        <section
          aria-label="Confirm"
          className="mt-4 flex min-w-0 flex-col gap-3 rounded-xl bg-paper p-4 shadow-rest"
        >
          <p className="max-h-60 min-w-0 overflow-y-auto text-[13px] break-words text-ink">
            {t.chat.pending.summary}
          </p>
          <div className="flex min-w-0 flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() =>
                void t.post({ confirm: t.chat!.pending!.token }, "confirm")
              }
              busy={t.busy === "confirm"}
              disabled={!!t.busy}
            >
              Confirm
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                void t.post({ cancel: t.chat!.pending!.token }, "confirm")
              }
              disabled={!!t.busy}
            >
              Cancel
            </Button>
          </div>
        </section>
      ) : null}
      <ErrorNote
        message={form ? "" : t.error}
        onClose={() => t.setError("")}
        className="mt-3"
      />
      <div ref={end} className="scroll-mb-6" />
    </>
  );
}

/** The most of a file the box reads, and the words it keeps from it. */
const FILE_BYTES = 1_000_000;
const FILE_CHARS = 40_000;
/** The text kinds Attach takes. */
/** What Tia did to a piece, as the app words it. */
const VERB: Record<string, string> = { Made: "Created", Changed: "Updated" };
const FILE_TYPES = ".txt,.csv,.tsv,.md,.json,.html,.xml,.yaml,.yml,text/*";

type Speech = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  onresult:
    | ((e: {
        resultIndex: number;
        results: ArrayLike<
          ArrayLike<{ transcript: string }> & { isFinal: boolean }
        >;
      }) => void)
    | null;
  onend: (() => void) | null;
};
const speechMaker = (): (new () => Speech) | null => {
  const w = window as unknown as {
    SpeechRecognition?: new () => Speech;
    webkitSpeechRecognition?: new () => Speech;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

/** Talking into the box: the browser's own speech to text, where it has one. Each finished phrase is handed on. */
function useDictation(onWords: (words: string) => void) {
  const [on, setOn] = useState(false);
  const supported = useSyncExternalStore(
    noSubscribe,
    () => !!speechMaker(),
    () => false,
  );
  const rec = useRef<Speech | null>(null);
  useEffect(() => () => rec.current?.stop(), []);
  const toggle = () => {
    if (on) {
      rec.current?.stop();
      return;
    }
    const Maker = speechMaker();
    if (!Maker) return;
    const r = new Maker();
    r.continuous = true;
    r.interimResults = false;
    r.lang = navigator.language;
    r.onresult = (e) => {
      const words = Array.from(e.results)
        .slice(e.resultIndex)
        .filter((x) => x.isFinal)
        .map((x) => x[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (words) onWords(words);
    };
    r.onend = () => setOn(false);
    rec.current = r;
    r.start();
    setOn(true);
  };
  return { on, supported, toggle };
}

/** A chip on top of the box: what goes with the question, with an x to leave it out. */
function BoxChip({
  label,
  icon,
  onRemove,
}: {
  label: string;
  icon?: React.ReactNode;
  onRemove: () => void;
}) {
  return (
    <span className="inline-flex h-6 max-w-full min-w-0 items-center gap-1.5 rounded-sm bg-paper-deep pr-1 pl-2 text-[12px] font-medium text-body">
      {icon}
      <span className="min-w-0 break-words">{label}</span>
      <button
        type="button"
        aria-label={`Exclude ${label}`}
        title="Exclude"
        onClick={onRemove}
        className="inline-flex size-4 shrink-0 items-center justify-center rounded-full text-faint hover:text-ink focus-visible:shadow-focus"
      >
        <X size={11} />
      </button>
    </span>
  );
}

const MODEL_OPTIONS = TIA_MODELS.map((m) => ({
  value: m.id as TiaModel,
  label: m.name,
  hint: m.hint,
  icon: <ClaudeLogo size={16} />,
}));

/**
 * The box: Enter asks, Shift+Enter adds a line. Under the words: Attach (a text file goes with the next question),
 * the model picker with Claude's logo, the mic where the browser can turn speech into text, and a round Send.
 * The page Tia is asked from shows as a chip on top; its x leaves the page out. `lg` is the Chat page's bigger text.
 */
export function TiaInput({
  t,
  inputRef,
  rows = 2,
  className = "",
  size = "sm",
  placeholder = "Type a message...",
  compact = false,
}: {
  t: TiaChat;
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
  rows?: number;
  className?: string;
  size?: "sm" | "lg";
  placeholder?: string;
  /** One row (Attach, the words, the mic, Send) for the box at the foot of each page; the model is the one picked. */
  compact?: boolean;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState("");
  const { setText } = t;
  const mic = useDictation((words) =>
    setText((v) => (v.trim() ? `${v.trimEnd()} ${words}` : words)),
  );
  const ready = !!t.text.trim() && !t.busy;
  // Only a page about one thing (a campaign, a form) shows as a chip.
  const showPage = !!t.page.id && !!t.page.title && t.withPage;
  const picked = TIA_MODELS.find((m) => m.id === t.model) ?? TIA_MODELS[1];
  const textSize = size === "lg" ? "text-[14px]" : "text-[14px]";
  const sendLook = ready
    ? "bg-brand text-on-brand hover:bg-brand-hover hover:text-on-brand"
    : "bg-chip text-faint hover:bg-chip hover:text-faint";

  // "/" at the very start opens the skill menu (docs/tia-skills-plan.md Part 3.1), and swaps a picked skill; later
  // it's just a slash.
  const query =
    t.text.startsWith("/") && !t.text.includes("\n") ? t.text.slice(1) : null;
  const menu = useSlashMenu(t.skills, query, (s) => t.pickSkill(s, s.starter));
  const hint = t.skill ? `Use ${t.skill.title}` : placeholder;
  const keys = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (menu.onKey(e)) return;
    // Backspace in an empty box takes the skill off.
    if (e.key === "Backspace" && t.skill && !t.text) {
      e.preventDefault();
      t.pickSkill(null);
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void t.ask(t.text);
    }
  };
  const attach = async (f: File | undefined) => {
    setFileError("");
    if (!f) return;
    if (f.size > FILE_BYTES) {
      setFileError("This file exceeds 1 MB.");
      return;
    }
    const text = await f.text();
    // A NUL character means the file isn't text (a picture, a PDF).
    if (!text.trim() || text.includes("\u0000")) {
      setFileError("Attach a text file, such as a CSV or a .txt.");
      return;
    }
    t.setFile({ name: f.name, text: text.slice(0, FILE_CHARS) });
  };

  return (
    <form
      className={`relative flex min-w-0 flex-col gap-2 rounded-2xl bg-card ${compact ? "p-2 pl-3.5" : "pt-3 pr-2.5 pb-2.5 pl-4"} ${className.includes("shadow-") ? "" : "shadow-hover"} ${className}`}
      onSubmit={(e) => {
        e.preventDefault();
        void t.ask(t.text);
      }}
    >
      <SlashMenu menu={menu} onPick={(s) => t.pickSkill(s, s.starter)} />
      {showPage || t.file || t.skill ? (
        <div data-chips="" className="flex min-w-0 flex-wrap gap-1.5">
          {t.skill ? (
            <BoxChip
              label={t.skill.title}
              icon={<SkillGlyph group={t.skill.group} size={12} />}
              onRemove={() => t.pickSkill(null)}
            />
          ) : null}
          {showPage ? (
            <BoxChip
              label={t.page.title}
              onRemove={() => t.setWithPage(false)}
            />
          ) : null}
          {t.file ? (
            <BoxChip
              label={t.file.name}
              icon={<Paperclip size={12} className="text-muted" />}
              onRemove={() => t.setFile(null)}
            />
          ) : null}
        </div>
      ) : null}
      {compact ? (
        <div className="flex min-w-0 items-end gap-1">
          <IconButton
            label="Attach a file"
            onClick={() => picker.current?.click()}
            className="-ml-1.5"
          >
            <Paperclip size={16} />
          </IconButton>
          <input
            ref={picker}
            type="file"
            accept={FILE_TYPES}
            className="hidden"
            onChange={(e) => {
              void attach(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <textarea
            ref={inputRef}
            value={t.text}
            onChange={(e) => t.setText(e.target.value)}
            onKeyDown={keys}
            rows={1}
            placeholder={hint}
            aria-label="Ask Tia"
            className={`max-h-[min(160px,25dvh)] min-h-8 min-w-0 flex-1 resize-none self-center bg-transparent py-1 leading-relaxed text-ink outline-none [field-sizing:content] placeholder:text-faint ${textSize}`}
          />
          {mic.supported ? (
            <IconButton
              label={mic.on ? "Stop dictation" : "Dictate"}
              onClick={mic.toggle}
              className={mic.on ? "bg-hover text-ink" : ""}
            >
              <Mic size={16} />
            </IconButton>
          ) : null}
          <IconButton
            label="Send"
            type="submit"
            disabled={!ready}
            className={`disabled:opacity-100 ${sendLook}`}
          >
            <ArrowUp size={15} />
          </IconButton>
        </div>
      ) : (
        <>
          <textarea
            ref={inputRef}
            value={t.text}
            onChange={(e) => t.setText(e.target.value)}
            onKeyDown={keys}
            rows={rows}
            placeholder={hint}
            aria-label="Ask Tia"
            className={`min-h-10 min-w-0 resize-none bg-transparent leading-relaxed text-ink outline-none placeholder:text-faint ${textSize}`}
          />
          {fileError ? (
            <p className="text-[12px] text-rose">{fileError}</p>
          ) : null}
          <div className="flex min-w-0 flex-wrap items-center gap-1">
            <IconButton
              label="Attach a file"
              onClick={() => picker.current?.click()}
              className="-ml-1.5"
            >
              <Paperclip size={16} />
            </IconButton>
            <input
              ref={picker}
              type="file"
              accept={FILE_TYPES}
              className="hidden"
              onChange={(e) => {
                void attach(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <Select
              value={t.model}
              options={MODEL_OPTIONS}
              onChange={t.setModel}
              ariaLabel="Model"
              down
              menuWidth={260}
              shown={
                <span className="inline-flex items-center gap-1.5">
                  <ClaudeLogo size={15} />
                  {picked.name}
                </span>
              }
              className="h-8 rounded-sm px-2 text-[13px] font-medium text-body hover:bg-hover focus-visible:shadow-focus"
            />
            <span className="flex-1" />
            {mic.supported ? (
              <IconButton
                label={mic.on ? "Stop dictation" : "Dictate"}
                onClick={mic.toggle}
                className={mic.on ? "bg-hover text-ink" : ""}
              >
                <Mic size={16} />
              </IconButton>
            ) : null}
            <IconButton
              label="Send"
              type="submit"
              disabled={!ready}
              className={`disabled:opacity-100 ${sendLook}`}
            >
              <ArrowUp size={15} />
            </IconButton>
          </div>
        </>
      )}
    </form>
  );
}

/**
 * Where the box at the foot of the page shows: every page but Chat (the chat is the page) and those with Tia on the
 * right already (Campaigns, Social, a blog post, Form Studio, an email's Design).
 */

/**
 * Ask Tia everywhere (docs/tia-everywhere.md, like Omniscient's): a box floats at the foot of every page, and asking
 * opens the chat beside the page (tiaRoom.tsx): the same one that fills the Chat page. Open in Chat carries on there.
 * ⌘K's Ask Tia, or a page's own Ask Tia button, opens the panel too.
 */
export function AgentBar({
  session,
  ws,
  route,
  id,
  title,
  navigate,
}: Pick<ViewProps, "session" | "ws" | "navigate"> & {
  route: string;
  id: string;
  title: string;
}) {
  const [open, setOpen] = useState(false);
  // An editor that takes the whole window has Tia in its own panel.
  const fullWindow = useIsFullWindow();
  const docks = !fullWindow && dockHere(route, id);
  const t = useTiaChat({
    session,
    ws,
    on: open || docks,
    page: { route, id, title },
  });
  const input = useRef<HTMLTextAreaElement>(null);
  const dock = useRef<HTMLTextAreaElement>(null);

  const { setText } = t;
  // Words (a page's Ask Tia why) go in the box, ready to send. The Chat page is the chat: its own box takes them.
  useAskTia((words) => {
    if (words) setText(words);
    if (route === "chat") document.querySelector<HTMLTextAreaElement>('main textarea[aria-label="Ask Tia"]')?.focus();
    else setOpen(true);
  });
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  // The Chat page is the chat: the panel gives way to it.
  const [lastRoute, setLastRoute] = useState(route);
  if (route !== lastRoute) {
    setLastRoute(route);
    if (route === "chat") setOpen(false);
  }

  if (!open) {
    if (!docks) return null;
    // Asking from the box opens the panel, where the answer comes in.
    const docked: TiaChat = {
      ...t,
      ask: async (words: string) => {
        if (!words.trim() || t.busy) return;
        setOpen(true);
        await t.ask(words);
      },
    };
    return (
      <TiaFoot>
        <TiaInput
          t={docked}
          inputRef={dock}
          compact
          placeholder={title ? `Ask Tia about ${title}` : "Ask Tia"}
          className="shadow-hover dark:bg-chip"
        />
      </TiaFoot>
    );
  }

  return (
    <TiaSide label="Ask Tia" onClose={() => setOpen(false)}>
      <header className="flex min-w-0 items-center gap-1 border-b border-line py-2.5 pr-2.5 pl-4">
        <AiAvatar size={26} working={t.busy === "ask"} />
        <span className="ml-1.5 min-w-0 flex-1 text-[14px] font-medium break-words text-ink">
          {t.chat?.title || "Tia"}
        </span>
        {t.chat?.id ? (
          <IconButton
            label="Open in Chat"
            onClick={() => {
              setOpen(false);
              navigate("chat", t.chat!.id);
            }}
          >
            <ArrowUpRight size={15} />
          </IconButton>
        ) : null}
        {t.messages.length ? (
          <IconButton
            label="New chat"
            onClick={() => {
              t.fresh();
              input.current?.focus();
            }}
            disabled={!!t.busy}
          >
            <Pencil size={15} />
          </IconButton>
        ) : null}
        <IconButton label="Close" onClick={() => setOpen(false)}>
          <X size={15} />
        </IconButton>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <TiaThread t={t} onOpen={openHref(navigate)} />
      </div>
      <div data-foot="" className="shrink-0 border-t border-line p-3">
        <TiaInput t={t} inputRef={input} />
      </div>
    </TiaSide>
  );
}
