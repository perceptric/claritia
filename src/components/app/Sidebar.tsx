"use client";

// The side rail (docs/app-structure.md Part 1, docs/tia-everywhere.md): Create, New chat with the search over the chats,
// Skills, then Forms and each part from src/lib/nav.ts, and every chat below them in groups (ChatsNav.tsx). Social and
// Emails show their pages beside the row while the pointer is on it, and a click opens them under the row and keeps them
// open. Apps and Settings sit at the very bottom above the account, whose menu holds the theme and Sign out. The open
// item is a white tile on a ring shadow, raised off the gray shell. The button beside the logo collapses it to icons (kept
// on this computer) and opens it again. It folds by itself between 768 and 1,280 px and while Form Studio is open
// (docs/studio-v2-plan.md, Part 1: the Studio sends "claritia:studio"), where the button keeps it open until that changes;
// folded, it opens over the page while the pointer is on it and folds again when the pointer leaves.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Session } from "@supabase/supabase-js";
import {
  activeItem,
  hueOf,
  MAIN_LABEL,
  NAV,
  SECTION_LABEL,
  type NavItem,
  type NavSection,
  type Route as NavRoute,
} from "@/lib/nav";
import {
  BookOpen,
  BarChart,
  Box,
  Branch,
  Chat,
  Radar,
  Plug,
  CalendarIcon,
  Check,
  ChevronDown,
  FileText,
  FormIcon,
  Grid,
  Globe,
  LogOut,
  Mail,
  Megaphone,
  Message,
  ListIcon,
  Inbox,
  Moon,
  Plus,
  Send,
  Settings,
  SidebarIcon,
  Sun,
  Users,
  Wand,
} from "../Icons";
import { Logo } from "../Logo";
import { HUE_TEXT, HueTile } from "./Hue";
import { ChatsTree, NewChat, plainClick } from "./ChatsNav";
import { Popover } from "./FilterBar";
import { useSkills } from "./skills/parts";
import { Avatar, type Route } from "./ui";

/** One icon per sidebar item, by its key. */
export const NAV_ICONS: Record<string, React.ReactNode> = {
  chat: <Chat size={14} />,
  skills: <Wand size={14} />,
  campaigns: <Megaphone size={14} />,
  audiences: <Users size={14} />,
  pages: <FileText size={14} />,
  blog: <BookOpen size={14} />,
  ads: <Radar size={14} />,
  identity: <Radar size={14} />,
  templates: <Grid size={14} />,
  "emails-campaigns": <Send size={14} />,
  "social-home": <CalendarIcon size={14} />,
  "social-posts": <ListIcon size={14} />,
  "social-inbox": <Inbox size={14} />,
  "social-analytics": <BarChart size={14} />,
  "social-accounts": <Users size={14} />,
  objects: <Box size={14} />,
  workflows: <Branch size={14} />,
  forms: <FormIcon size={14} />,
  emails: <Mail size={14} />,
  apps: <Plug size={14} />,
  settings: <Settings size={14} />,
  "emails-home": <Send size={14} />,
  "emails-automations": <Branch size={14} />,
  "emails-analytics": <BarChart size={14} />,
  "emails-audiences": <Users size={14} />,
  "emails-domains": <Globe size={14} />,
};

const RAIL_KEY = "claritia:nav-rail";

/** Whether Form Studio is open: the sidebar folds for it. */
function useStudioOpen(): boolean {
  const [studio, setStudio] = useState(false);
  useEffect(() => {
    const on = (e: Event) => setStudio(!!(e as CustomEvent<boolean>).detail);
    window.addEventListener("claritia:studio", on);
    return () => window.removeEventListener("claritia:studio", on);
  }, []);
  return studio;
}

/**
 * Open or collapsed. With room for it, the person's choice (kept on this computer). Where it folds by itself (a narrower
 * window, Form Studio), it's folded until they open it, and only until they leave that window or the Studio.
 */
function useCollapse(auto: boolean): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return typeof window !== "undefined" && localStorage.getItem(RAIL_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [held, setHeld] = useState(false);
  const [was, setWas] = useState(auto);
  if (was !== auto) {
    setWas(auto);
    setHeld(false);
  }
  const toggle = () => {
    if (auto) return setHeld(!held);
    setCollapsed(!collapsed);
    try {
      localStorage.setItem(RAIL_KEY, collapsed ? "0" : "1");
    } catch {}
  };
  return [auto ? held : !collapsed, toggle];
}

/** True on screens 1,280 px and wider, where the sidebar can stay open. */
function useWideScreen(): boolean {
  const q = "(min-width: 1280px)";
  const [on, setOn] = useState(
    () => typeof window !== "undefined" && window.matchMedia(q).matches,
  );
  useEffect(() => {
    const m = window.matchMedia(q);
    const change = () => setOn(m.matches);
    change();
    m.addEventListener("change", change);
    return () => m.removeEventListener("change", change);
  }, []);
  return on;
}

/** How long the pointer rests on the folded sidebar before it opens (ms). */
const PEEK_IN = 80;

/**
 * Open while the pointer is on the folded sidebar, folded again when it leaves. A short wait on each side stops flicker.
 * Resting on the collapse button doesn't open it, so a click there lands (`hold`, `resume`), and collapsing folds it at
 * once and keeps it folded until the pointer has left and come back (`shut`).
 */
function usePeek(): [
  boolean,
  { hold: () => void; resume: (e: React.PointerEvent) => void; shut: () => void },
  {
    onPointerEnter: (e: React.PointerEvent) => void;
    onPointerLeave: (e: React.PointerEvent) => void;
    onFocus: (e: React.FocusEvent) => void;
    onBlur: (e: React.FocusEvent) => void;
  },
] {
  const [peek, setPeek] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quiet = useRef(false);
  const hold = () => void (timer.current && clearTimeout(timer.current));
  const later = (v: boolean, ms: number) => {
    hold();
    timer.current = setTimeout(() => setPeek(v), ms);
  };
  useEffect(
    () => () => void (timer.current && clearTimeout(timer.current)),
    [],
  );
  return [
    peek,
    {
      hold,
      resume: (e) => e.pointerType !== "touch" && !quiet.current && later(true, PEEK_IN),
      shut: () => {
        hold();
        quiet.current = true;
        setPeek(false);
      },
    },
    {
      onPointerEnter: (e) => {
        quiet.current = false;
        if (e.pointerType !== "touch") later(true, PEEK_IN);
      },
      onPointerLeave: (e) => e.pointerType !== "touch" && later(false, 180),
      onFocus: (e) => !(e.target as Element).closest("[data-collapse]") && later(true, 0),
      onBlur: (e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          later(false, 0);
      },
    },
  ];
}

const SECTIONS_KEY = "claritia:nav-open";

/** Which of Social and Emails are open under their row (kept on this computer). Both start shut; a click opens them. */
function useSections(): [
  Partial<Record<NavSection, boolean>>,
  (s: NavSection) => void,
] {
  const [opened, setOpened] = useState<Partial<Record<NavSection, boolean>>>(
    () => {
      try {
        return typeof window !== "undefined"
          ? JSON.parse(localStorage.getItem(SECTIONS_KEY) || "{}")
          : {};
      } catch {
        return {};
      }
    },
  );
  const toggle = (sec: NavSection) => {
    const next = { ...opened, [sec]: !opened[sec] };
    setOpened(next);
    try {
      localStorage.setItem(SECTIONS_KEY, JSON.stringify(next));
    } catch {}
  };
  return [opened, toggle];
}

/** How long the pointer rests on a row before its pages show, and how long they stay once it has left (ms). */
const FLY_IN = 120;
const FLY_OUT = 220;

/** The pages of Social or Emails beside their row while the pointer is on it: one section at a time. */
function useFlyout() {
  const [fly, setFly] = useState<{ sec: NavSection; anchor: HTMLElement } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = () => void (timer.current && clearTimeout(timer.current));
  const close = useCallback(() => {
    stop();
    setFly(null);
  }, []);
  const show = (sec: NavSection, anchor: HTMLElement) => {
    stop();
    // Already looking at one: the other shows at once.
    timer.current = setTimeout(() => setFly({ sec, anchor }), fly ? 0 : FLY_IN);
  };
  const leave = () => {
    stop();
    timer.current = setTimeout(() => setFly(null), FLY_OUT);
  };
  useEffect(() => stop, []);
  return { fly, show, leave, stay: stop, close };
}

/** The menu itself, to the right of its row, following it while the folded sidebar opens. */
function Flyout({ anchor, label, onClose, onEnter, onLeave, children }: { anchor: HTMLElement; label: string; onClose: () => void; onEnter: () => void; onLeave: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      const r = anchor.getBoundingClientRect();
      const h = box.current?.offsetHeight ?? 0;
      setPos({ left: r.right + 6, top: Math.max(8, Math.min(r.top - 4, window.innerHeight - h - 8)) });
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(anchor);
    if (box.current) watch.observe(box.current);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      watch.disconnect();
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [anchor]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);
  return createPortal(
    <div
      ref={box}
      role="group"
      aria-label={`${label} pages`}
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
      style={{ position: "fixed", left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? "visible" : "hidden" }}
      className="anim-rise-sm z-[95] flex w-[196px] flex-col gap-px rounded-lg bg-card p-1 shadow-float"
    >
      <p className="px-2 pt-1.5 pb-1 text-[12px] font-medium text-muted">{label}</p>
      {children}
    </div>,
    document.body,
  );
}

export type CreateItem = { group: string; label: string; run: () => void };
/** A workspace this person is in (133_signup.sql). */
export type WorkspaceChoice = { id: string; name: string; role: string };

export type SidebarProps = {
  route: Route;
  id: string;
  navigate: (r: Route, id?: string, query?: string) => void;
  counts: Partial<Record<string, number>>;
  /** A small amber dot when an item needs a step. */
  dots?: Partial<Record<string, boolean>>;
  wsName: string;
  /** Every workspace this person is in; more than one shows a switcher on the name. */
  workspaces?: WorkspaceChoice[];
  wsId?: string;
  onPickWorkspace?: (id: string) => void;
  email: string;
  theme: "light" | "dark";
  onTheme: () => void;
  onSignOut: () => void;
  /** Load a section's code ahead, when its item is hovered. */
  onPreload?: (r: Route) => void;
  create: CreateItem[];
  start?: React.ReactNode;
  /** The alerts bell, beside the account. */
  bell?: React.ReactNode;
  /** Signed in, the sidebar lists the chats with Tia. */
  session?: Session;
  /** New chat: a fresh chat on the Chat page. */
  onNewChat?: () => void;
};

export function Sidebar(p: SidebarProps) {
  const active = activeItem(p.route as NavRoute, p.id);
  const studio = useStudioOpen();
  const [opened, toggleSection] = useSections();
  const wideScreen = useWideScreen();
  const [peek, { hold, resume, shut: shutPeek }, peekOn] = usePeek();
  const { fly, show, leave, stay, close } = useFlyout();
  const [q, setQ] = useState("");
  const ws = p.wsId ?? "";
  const skills = useSkills(p.session as Session, ws, !!p.session && !!ws).data?.length;
  const newChat = p.onNewChat ?? (() => p.navigate("chat"));
  // Pinned open, it has its own room. Folded, it opens over the page while the pointer is on it.
  const [pinned, toggleCollapse] = useCollapse(!wideScreen || studio);
  const wide = pinned || peek;
  const rail = !wide;
  // On phones the sidebar is a top row with labels; from 768 px it shows labels only when open.
  const md = (c: string) => (wide ? "" : c);

  return (
    // The holder keeps the folded width in the page, so the open sidebar sits over the page instead of pushing it.
    <div
      className={`relative shrink-0 transition-[width] duration-200 md:h-full ${pinned ? "md:w-60" : "md:w-[68px]"}`}
    >
      <aside
        {...peekOn}
        className={`flex flex-col gap-2.5 p-3 transition-[width] duration-200 md:absolute md:inset-y-0 md:left-0 md:z-40 md:py-4 ${wide ? "md:w-60" : "md:w-[68px]"} ${peek && !pinned ? "bg-shell md:shadow-[1px_0_0_var(--color-line)]" : ""}`}
      >
        {/* The mark and the name, never cut; the workspace on its own line, in full. Folded to icons: the mark alone. */}
        <div className={`flex flex-col gap-1 px-2 ${md("md:items-center")}`}>
          <div className={`flex items-center justify-between gap-2 ${md("md:flex-col")}`}>
            <Logo nameClass={md("md:hidden")} />
            <CollapseButton
              open={pinned}
              onClick={() => {
                close();
                shutPeek();
                toggleCollapse();
              }}
              onPointerEnter={rail ? hold : undefined}
              onPointerLeave={rail ? resume : undefined}
            />
          </div>
          {p.wsName && (p.workspaces?.length ?? 0) > 1 && p.onPickWorkspace ? (
            <WorkspaceSwitch
              name={p.wsName}
              current={p.wsId ?? ""}
              workspaces={p.workspaces!}
              onPick={p.onPickWorkspace}
              className={`flex ${md("md:hidden")}`}
            />
          ) : p.wsName ? (
            <span
              className={`text-[13px] leading-snug text-muted [overflow-wrap:anywhere] ${md("md:hidden")}`}
            >
              {p.wsName}
            </span>
          ) : null}
        </div>
        <CreateButton items={p.create} rail={rail} />
        {/* New chat with the search over the chats, then Skills. */}
        <div className="hidden flex-col gap-0.5 md:flex">
          <NewChat ws={ws} route={p.route} rail={rail} q={q} onQ={setQ} onNew={newChat} />
          {NAV.filter((n) => n.key === "skills").map((n) => (
            <Utility
              key={n.key}
              icon={<Wand size={15} />}
              label={n.label}
              count={skills}
              href={`/${n.route}`}
              on={p.route === n.route}
              onClick={() => p.navigate(n.route as Route, n.page)}
              onPreload={p.onPreload ? () => p.onPreload?.(n.route as Route) : undefined}
              rail={rail}
            />
          ))}
        </div>
        <nav
          aria-label="Main"
          className="-mx-1 flex gap-1 overflow-x-auto px-1 md:mt-3 md:min-h-0 md:flex-1 md:flex-col md:gap-0.5 md:overflow-y-auto md:overflow-x-hidden"
        >
          {NAV.filter(
            (n) => !n.section || NAV.find((m) => m.section === n.section) === n,
          ).map((n) => {
            // A search over the chats shows them alone.
            if (q.trim() && wide && n.group === "main") return null;
            // Social and Emails hold pages: beside the row on hover, under it once clicked. "Marketing" heads the main items on the open sidebar.
            const items = n.section
              ? NAV.filter((m) => m.section === n.section)
              : [n];
            const link = (m: NavItem) => (
              <NavLink
                key={m.key}
                n={m}
                on={active?.key === m.key}
                count={p.counts[m.key]}
                dot={!!p.dots?.[m.key]}
                navigate={m.key === "chat" ? newChat : p.navigate}
                preload={p.onPreload}
                rail={rail}
              />
            );
            const label =
              n === NAV.find((m) => m.group === "main") ? (
                rail ? (
                  <span
                    aria-hidden="true"
                    className="mx-2 my-2 hidden h-px shrink-0 bg-line md:block"
                  />
                ) : (
                  <p className="hidden shrink-0 px-2 pt-3 pb-1 text-[12px] font-medium text-muted md:block">
                    {MAIN_LABEL}
                  </p>
                )
              ) : null;
            if (!n.section)
              return (
                // Settings sits at the bottom of the sidebar on wider screens; on phones it stays in the row.
                <span
                  key={n.key}
                  className={
                    n.group === "settings" || n.group === "top"
                      ? "contents md:hidden"
                      : "contents"
                  }
                >
                  {label}
                  {link(n)}
                </span>
              );
            const sec = n.section;
            const shut = !opened[sec];
            const inside = items.some((m) => m.key === active?.key);
            // Shut with its page open: the row lights like the page's own item.
            const lit = shut && inside;
            return (
              <span key={sec} className="contents">
                <button
                  type="button"
                  aria-expanded={!shut}
                  aria-label={rail ? SECTION_LABEL[sec] : undefined}
                  onClick={() => {
                    close();
                    toggleSection(sec);
                  }}
                  onPointerEnter={(e) => shut && e.pointerType !== "touch" && show(sec, e.currentTarget)}
                  onPointerLeave={(e) => e.pointerType !== "touch" && leave()}
                  className={`hidden h-[32px] shrink-0 items-center gap-2.5 rounded-md px-2 text-[14px] transition-[background-color,color,box-shadow] duration-[150ms] md:flex ${md("md:justify-center")} ${lit ? "bg-tile font-semibold text-ink shadow-tile" : "font-medium text-body hover:bg-hover hover:text-ink"}`}
                >
                  <HueTile
                    hue={hueOf({ key: sec, route: "emails", section: sec })}
                  >
                    {sec === "social" ? (
                      <Message size={14} />
                    ) : (
                      <Mail size={14} />
                    )}
                  </HueTile>
                  <span className={`whitespace-nowrap ${md("md:hidden")}`}>
                    {SECTION_LABEL[sec]}
                  </span>
                  <span
                    aria-hidden="true"
                    className={`ml-auto text-muted transition-transform duration-[150ms] ${md("md:hidden")} ${shut ? "-rotate-90" : ""}`}
                  >
                    <ChevronDown size={13} />
                  </span>
                </button>
                <span
                  className={`contents ${shut ? "md:hidden" : rail ? "" : "md:flex md:flex-col md:gap-[1px] md:[&>a]:pl-[38px]"}`}
                >
                  {items.map(link)}
                </span>
                {fly?.sec === sec && shut ? (
                  <Flyout anchor={fly.anchor} label={SECTION_LABEL[sec]} onClose={close} onEnter={stay} onLeave={leave}>
                    {items.map((m) => (
                      <NavLink
                        key={m.key}
                        n={m}
                        on={active?.key === m.key}
                        count={p.counts[m.key]}
                        dot={!!p.dots?.[m.key]}
                        navigate={(...to) => {
                          close();
                          p.navigate(...to);
                        }}
                        preload={p.onPreload}
                      />
                    ))}
                  </Flyout>
                ) : null}
              </span>
            );
          })}
          {wide && p.session && ws ? (
            <div className="hidden md:block">
              <ChatsTree session={p.session} ws={ws} route={p.route} q={q} navigate={p.navigate} name />
            </div>
          ) : null}
        </nav>
        {wide ? p.start : null}
        <div className="hidden flex-col gap-0.5 md:flex">
          {NAV.filter((n) => n.group === "settings").map((n) => (
            <NavLink
              key={n.key}
              n={n}
              on={active?.key === n.key}
              count={p.counts[n.key]}
              dot={!!p.dots?.[n.key]}
              navigate={p.navigate}
              preload={p.onPreload}
              rail={rail}
            />
          ))}
        </div>
        <div
          className={`hidden items-center gap-1 px-1 pt-1 md:flex ${md("md:flex-col")}`}
        >
          <Account email={p.email} theme={p.theme} onTheme={p.onTheme} onSignOut={p.onSignOut} rail={rail} />
          {p.bell}
        </div>
      </aside>
    </div>
  );
}

/** Collapses the sidebar to icons, or keeps it open. Beside the logo; under the mark when folded. Not on phones. */
function CollapseButton({ open, onClick, onPointerEnter, onPointerLeave }: { open: boolean; onClick: () => void; onPointerEnter?: () => void; onPointerLeave?: (e: React.PointerEvent) => void }) {
  const label = open ? "Collapse sidebar" : "Expand sidebar";
  return (
    <button
      type="button"
      data-collapse=""
      aria-label={label}
      title={label}
      aria-expanded={open}
      onClick={onClick}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      className="press hidden size-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-hover hover:text-ink md:flex"
    >
      <SidebarIcon size={16} />
    </button>
  );
}

/** The account at the foot: a click opens the email, the theme and Sign out. */
function Account({ email, theme, onTheme, onSignOut, rail }: { email: string; theme: "light" | "dark"; onTheme: () => void; onSignOut: () => void; rail: boolean }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setAnchor(null), []);
  const row = "mx-1 flex min-h-8 items-center gap-2 rounded-md px-2.5 text-left text-[13px] text-ink hover:bg-hover focus-visible:bg-hover focus-visible:outline-none";
  return (
    <>
      <button
        type="button"
        aria-label="Account"
        title={email}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
        className={`flex h-10 min-w-0 items-center gap-2.5 rounded-md px-1 text-[14px] font-medium text-body hover:bg-hover hover:text-ink ${rail ? "justify-center" : "flex-1"} ${anchor ? "bg-hover text-ink" : ""}`}
      >
        <Avatar label={email} size={28} />
        {rail ? null : (
          <>
            <span className="flex-1 text-left">Account</span>
            <ChevronDown size={13} className="mr-1 rotate-180 text-muted" />
          </>
        )}
      </button>
      {anchor ? (
        <Popover anchor={anchor} onClose={close} width={216}>
          <div role="menu" aria-label="Account" className="flex flex-col py-1">
            <p className="mx-1 px-2.5 py-1.5 text-[12px] leading-snug text-muted [overflow-wrap:anywhere]">{email}</p>
            <hr className="my-1 border-line" />
            <button type="button" role="menuitem" onClick={onTheme} className={row}>
              {theme === "dark" ? <Sun size={14} className="text-muted" /> : <Moon size={14} className="text-muted" />}
              {theme === "dark" ? "Light mode" : "Dark mode"}
            </button>
            <button type="button" role="menuitem" onClick={onSignOut} className={row}>
              <LogOut size={14} className="text-muted" />
              Sign out
            </button>
          </div>
        </Popover>
      ) : null}
    </>
  );
}

/** One utility row: an icon, a name and a count; it lights like any open page. */
function Utility({
  icon,
  label,
  count,
  href,
  on = false,
  onClick,
  onPreload,
  rail,
}: {
  icon: React.ReactNode;
  label: string;
  count?: number;
  href: string;
  on?: boolean;
  onClick: () => void;
  onPreload?: () => void;
  rail: boolean;
}) {
  return (
    <a
      href={href}
      onClick={(e) => {
        if (!plainClick(e)) return;
        e.preventDefault();
        onClick();
      }}
      onPointerEnter={onPreload}
      onFocus={onPreload}
      aria-current={on ? "page" : undefined}
      title={rail ? label : undefined}
      className={`flex h-[32px] shrink-0 items-center gap-2.5 rounded-md px-2 text-[14px] transition-[background-color,color,box-shadow] duration-[150ms] ${rail ? "md:justify-center" : ""} ${on ? "bg-tile font-semibold text-ink shadow-tile" : "font-medium text-body hover:bg-hover hover:text-ink"}`}
    >
      <span aria-hidden="true" className="flex size-[20px] shrink-0 items-center justify-center text-ink">
        {icon}
      </span>
      <span className={rail ? "sr-only" : "flex-1 whitespace-nowrap"}>{label}</span>
      {count && !rail ? <span className="px-1 text-[12px] font-normal tabular-nums text-muted">{count}</span> : null}
    </a>
  );
}

function NavLink({
  n,
  on,
  count,
  dot,
  navigate,
  icon,
  preload,
  rail,
}: {
  n: NavItem;
  on: boolean;
  count?: number;
  dot?: boolean;
  navigate: SidebarProps["navigate"];
  icon?: React.ReactNode;
  preload?: SidebarProps["onPreload"];
  rail?: boolean;
}) {
  const glyph = icon ?? NAV_ICONS[n.key] ?? NAV_ICONS[n.route];
  const md = (c: string) => (rail ? c : "");
  return (
    <a
      href={`/${n.route}${n.page ? `/${n.page}` : ""}`}
      onClick={(e) => {
        e.preventDefault();
        navigate(n.route as Route, n.page);
      }}
      onPointerEnter={preload ? () => preload(n.route as Route) : undefined}
      onFocus={preload ? () => preload(n.route as Route) : undefined}
      aria-current={on ? "page" : undefined}
      title={n.label}
      className={`flex h-[32px] shrink-0 items-center gap-2.5 rounded-md px-2 text-[14px] transition-[background-color,color,box-shadow] duration-[150ms] ${md("md:justify-center")} ${on ? "bg-tile font-semibold text-ink shadow-tile" : "font-medium text-body hover:bg-hover hover:text-ink"}`}
    >
      <span
        aria-hidden="true"
        className={`relative flex size-[20px] shrink-0 items-center justify-center ${n.section ? HUE_TEXT[hueOf(n)] : ""}`}
      >
        {n.section ? glyph : <HueTile hue={hueOf(n)}>{glyph}</HueTile>}
        {dot && rail ? (
          <span className="absolute -top-0.5 -right-0.5 hidden size-1.5 rounded-full bg-butter md:block" />
        ) : null}
      </span>
      <span className={`whitespace-nowrap ${md("md:hidden")}`}>{n.label}</span>
      {dot ? (
        <span
          role="img"
          aria-label="Action required"
          title="Action required"
          className={`ml-auto size-1.5 shrink-0 rounded-full bg-butter ${md("md:hidden")}`}
        />
      ) : null}
      {count ? (
        <span
          className={`${dot ? "ml-1.5" : "ml-auto"} px-1 text-[12px] font-normal tabular-nums text-muted ${md("md:hidden")}`}
        >
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </a>
  );
}

/** "+ Create": one menu for everything you can make, grouped like the sidebar. */
function CreateButton({
  items,
  rail,
}: {
  items: CreateItem[];
  rail?: boolean;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const open = !!anchor;
  const setOpen = (v: boolean) => (v ? null : setAnchor(null));
  const groups = [...new Set(items.map((i) => i.group))];
  useEffect(() => {
    if (!open) return;
    const first = document.querySelector<HTMLElement>("[data-create-item]");
    first?.focus();
  }, [open]);
  return (
    <>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
        className="press flex h-[34px] items-center justify-center gap-1.5 rounded-sm bg-tile px-3.5 text-[14px] font-semibold text-ink shadow-outline transition-colors duration-[150ms] hover:bg-paper"
      >
        <Plus size={14} />
        <span className={rail ? "md:hidden" : ""}>Create</span>
        <ChevronDown size={12} className={rail ? "md:hidden" : ""} />
      </button>
      {open ? (
        <Popover anchor={anchor} onClose={() => setOpen(false)} width={240}>
          <div
            role="menu"
            aria-label="Create"
            className="flex max-h-[70vh] flex-col overflow-y-auto py-1"
          >
            {groups.map((g) => (
              <div key={g} className="flex flex-col py-1">
                <p className="px-3 pb-1 text-[12px] text-muted">{g}</p>
                {items
                  .filter((i) => i.group === g)
                  .map((i) => (
                    <button
                      key={i.label}
                      type="button"
                      role="menuitem"
                      data-create-item=""
                      onClick={() => {
                        setOpen(false);
                        i.run();
                      }}
                      className="mx-1 flex h-8 items-center gap-2 rounded-lg px-2.5 text-left text-[13px] text-ink hover:bg-hover focus-visible:bg-hover focus-visible:outline-none"
                    >
                      <Plus size={13} className="text-muted" />
                      {i.label}
                    </button>
                  ))}
              </div>
            ))}
          </div>
        </Popover>
      ) : null}
    </>
  );
}

/** The workspace name as a button: the workspaces this person is in, the open one ticked. */
function WorkspaceSwitch({
  name,
  current,
  workspaces,
  onPick,
  className,
}: {
  name: string;
  current: string;
  workspaces: WorkspaceChoice[];
  onPick: (id: string) => void;
  className: string;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
        className={`-mx-1 items-start gap-1 rounded-md px-1 py-0.5 text-left text-[12px] leading-snug text-muted hover:bg-hover hover:text-ink ${className}`}
      >
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{name}</span>
        <ChevronDown size={12} className="mt-0.5 shrink-0" />
      </button>
      {anchor ? (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={240}>
          <div
            role="menu"
            aria-label="Workspaces"
            className="flex max-h-[60vh] flex-col overflow-y-auto py-1"
          >
            {workspaces.map((w) => (
              <button
                key={w.id}
                type="button"
                role="menuitemradio"
                aria-checked={w.id === current}
                onClick={() => {
                  setAnchor(null);
                  if (w.id !== current) onPick(w.id);
                }}
                className="mx-1 flex min-h-8 items-start gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-ink hover:bg-hover focus-visible:bg-hover focus-visible:outline-none"
              >
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  {w.name}
                </span>
                {w.id === current ? (
                  <Check size={13} className="mt-0.5 shrink-0 text-signal" />
                ) : null}
              </button>
            ))}
          </div>
        </Popover>
      ) : null}
    </>
  );
}
