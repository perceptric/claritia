"use client";

import { FieldName } from "./fieldIcons";
import { actionGlyph, plainText } from "./actionIcons";
import { Drawing, type DrawingKind } from "./Drawing";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import {
  Component,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { cache, type Snap } from "@/lib/queryCache";
import { Throbber } from "./Throbber";
import { HueTile, usePageLook } from "./Hue";
import { Check, Minus, Plus } from "../Icons";

import type { Route } from "@/lib/nav";
import { dbError, GENERIC, newRef, splitRef, UserError } from "@/lib/errors";
export type { Route };
export type Workspace = { id: string; name: string; features: string[] };
export type Project = {
  id: string;
  name: string;
  workspace_id: string;
  created_at: string;
};
export type Environment = {
  id: string;
  project_id: string;
  name: string;
  base_url: string;
  created_at: string;
};
export type Secret = {
  id: string;
  environment_id: string;
  name: string;
  updated_at: string;
};
export type Role = "owner" | "member";

export type ViewProps = {
  sb: SupabaseClient;
  session: Session;
  ws: Workspace;
  role: Role;
  /** Open a screen; `query` (like "tab=design") goes in the address after the record. */
  navigate: (r: Route, id?: string, query?: string) => void;
  /** The record in the address, like a contact's id in /contacts/<id>. */
  id: string;
  /** Change the workspace on screen (a rename shows everywhere without reloading the page). */
  onWorkspace?: (patch: Partial<Workspace>) => void;
};

// A page with unsaved changes can ask before anyone leaves it, from the sidebar or the back button.
let leaveGuard: (() => Promise<boolean>) | null = null;
export const setLeaveGuard = (fn: (() => Promise<boolean>) | null) => {
  leaveGuard = fn;
};
export const mayLeave = () =>
  leaveGuard ? leaveGuard() : Promise.resolve(true);

/** The app's shared cache (src/lib/queryCache.ts): screens paint from it at once and fetch again in the background. */
export { cache };
export const invalidate = (name: string | ((key: string) => boolean)) =>
  void cache.invalidate(name);

export type Query<T> = {
  data: T | null;
  error: string;
  /** True once this key has an answer (data, or null, or an error); false while it first loads. */
  loaded: boolean;
  /** True while a fetch is out (the data on screen may be the last answer). */
  fetching: boolean;
  /** Fetch again now. */
  reload: () => void;
  /** Change the data in place (a row that came back from a write). */
  set: (next: T | ((prev: T) => T)) => void;
  /** Change the data at once, send the write, and put it back (and throw) when the write fails. */
  mutate: <R>(
    change: (prev: T) => T,
    write: () => Promise<R>,
    opts?: { refetch?: boolean },
  ) => Promise<R>;
};

const noop = () => {};
const EMPTY_SNAP: Snap<never> = {
  data: undefined,
  error: "",
  at: 0,
  fetching: false,
};

/**
 * Read a key from the shared cache. Keys name what they hold, like `forms:<workspace>`, so every screen that
 * asks for the same key shares one answer; `invalidate("forms")` fetches it again wherever it's shown. The last
 * answer paints at once (a tab switch or the back button shows the page with no wait) and is fetched again when older
 * than `staleMs`. While a new key loads, the previous key's data stays on screen. A `null` key loads nothing.
 */
export function useQuery<T>(
  key: string | null,
  fn: () => Promise<T>,
  opts: { staleMs?: number } = {},
): Query<T> {
  const staleMs = opts.staleMs ?? 15_000;
  const latest = useRef(fn);
  useEffect(() => {
    latest.current = fn;
  });
  const subscribe = useCallback(
    (cb: () => void) => (key ? cache.subscribe(key, cb) : noop),
    [key],
  );
  const read = useCallback(
    (): Snap<T> => (key ? cache.get<T>(key) : EMPTY_SNAP),
    [key],
  );
  const snap = useSyncExternalStore(subscribe, read, read);
  useEffect(() => {
    if (!key) return;
    const run = () => latest.current();
    cache.register(key, run);
    if (cache.isStale(key, staleMs)) cache.fetch(key, run).catch(noop);
  }, [key, staleMs]);
  // While a new key loads, keep showing the last data (search, paging, the next record).
  const [last, setLast] = useState<{ data: T } | null>(null);
  if (snap.data !== undefined && last?.data !== snap.data)
    setLast({ data: snap.data });
  const data =
    snap.data !== undefined
      ? snap.data
      : snap.at || !key
        ? null
        : (last?.data ?? null);
  const reload = useCallback(() => {
    if (key) cache.fetch(key, () => latest.current(), true).catch(noop);
  }, [key]);
  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      if (key) cache.set<T>(key, next as T | ((prev: T | undefined) => T));
    },
    [key],
  );
  const mutate = useCallback(
    <R,>(
      change: (prev: T) => T,
      write: () => Promise<R>,
      o?: { refetch?: boolean },
    ) =>
      key ? cache.mutate<T, R>(key, (p) => change(p as T), write, o) : write(),
    [key],
  );
  return {
    data,
    error: snap.error,
    fetching: snap.fetching,
    loaded: snap.at > 0,
    reload,
    set,
    mutate,
  };
}

/** A key's data from the cache when fresh, else one shared fetch: for loaders that build on shared data. */
export function cached<T>(
  key: string,
  fn: () => Promise<T>,
  staleMs = 30_000,
): Promise<T> {
  if (!cache.isStale(key, staleMs))
    return Promise.resolve(cache.get<T>(key).data as T);
  return cache.fetch(key, fn);
}

/** Load data for this screen only, again when `key` changes or `reload` is called. Shared data uses `useQuery`. */
export function useLoad<T>(fn: () => Promise<T>, key: string) {
  const id = useId();
  return useQuery<T>(`local:${id}:${key}`, fn, { staleMs: Infinity });
}

// A screen's own state (search, page, selection, scroll) kept while you open a record and come back.
const kept = new Map<string, unknown>();

/** `useState` that outlives the screen: list → record → back finds the same search, page and selection. */
export function useKept<T>(key: string, initial: T | (() => T)) {
  const [v, setV] = useState<T>(() =>
    kept.has(key)
      ? (kept.get(key) as T)
      : typeof initial === "function"
        ? (initial as () => T)()
        : initial,
  );
  const set = useCallback(
    (next: T | ((prev: T) => T)) =>
      setV((prev) => {
        const n =
          typeof next === "function" ? (next as (p: T) => T)(prev) : next;
        kept.set(key, n);
        return n;
      }),
    [key],
  );
  return [v, set] as const;
}

/** A scroll box that comes back where you left it: put the returned ref on the element that scrolls. */
export function useKeptScroll(key: string) {
  return useCallback(
    (el: HTMLElement | null) => {
      if (!el) return;
      const top = kept.get(`scroll:${key}`) as number | undefined;
      if (top) requestAnimationFrame(() => (el.scrollTop = top));
      el.addEventListener(
        "scroll",
        () => kept.set(`scroll:${key}`, el.scrollTop),
        { passive: true },
      );
    },
    [key],
  );
}

/**
 * Call `fn` every `every` ms while `active` and the tab is visible; each call waits `backoff` times longer (up to
 * `max`), and polling stops after `stopAfter` ms. A tab coming back into view calls it once at once.
 */
export function usePoll(
  fn: () => void,
  active: boolean,
  {
    every = 10_000,
    backoff = 1,
    max = 60_000,
    stopAfter = Infinity,
  }: {
    every?: number;
    backoff?: number;
    max?: number;
    stopAfter?: number;
  } = {},
) {
  const latest = useRef(fn);
  useEffect(() => {
    latest.current = fn;
  });
  useEffect(() => {
    if (!active) return;
    const started = Date.now();
    let wait = every;
    let t: ReturnType<typeof setTimeout> | null = null;
    const next = () => {
      if (Date.now() - started > stopAfter) return;
      t = setTimeout(() => {
        if (document.visibilityState === "visible") latest.current();
        wait = Math.min(max, wait * backoff);
        next();
      }, wait);
    };
    next();
    const vis = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - started <= stopAfter
      )
        latest.current();
    };
    document.addEventListener("visibilitychange", vis);
    return () => {
      if (t) clearTimeout(t);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [active, every, backoff, max, stopAfter]);
}

/** The value, settled for `ms` (search boxes ask the server once you stop typing). */
export function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight)
      return p;
  }
  return null;
}

/**
 * Draw only the rows in view of a long list (over `min` rows). Put `box` (a ref callback) on the list's box, `data-row` on each row,
 * render rows `start` to `end`, and a spacer of `before` px above and `after` px below. Rows are measured as they draw.
 */
export function useWindowed(
  count: number,
  {
    estimate = 44,
    overscan = 12,
    min = 200,
  }: { estimate?: number; overscan?: number; min?: number } = {},
) {
  const [el, box] = useState<HTMLElement | null>(null);
  const on = count > min;
  const [range, setRange] = useState({ start: 0, end: 60, h: estimate });
  useLayoutEffect(() => {
    if (!on || !el) return;
    const scroller = scrollParent(el);
    const update = () => {
      const h =
        el.querySelector<HTMLElement>("[data-row]")?.getBoundingClientRect()
          .height || estimate;
      const viewTop = scroller ? scroller.getBoundingClientRect().top : 0;
      const viewH = scroller ? scroller.clientHeight : window.innerHeight;
      const startPx = Math.max(0, viewTop - el.getBoundingClientRect().top);
      const start = Math.max(0, Math.floor(startPx / h) - overscan);
      const end = Math.min(count, Math.ceil((startPx + viewH) / h) + overscan);
      setRange((r) =>
        r.start === start && r.end === end && r.h === h ? r : { start, end, h },
      );
    };
    update();
    const target: HTMLElement | Window = scroller ?? window;
    target.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      target.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [el, on, count, overscan, estimate]);
  if (!on) return { box, start: 0, end: count, before: 0, after: 0 };
  const start = Math.min(range.start, count);
  const end = Math.min(Math.max(range.end, start), count);
  return {
    box,
    start,
    end,
    before: start * range.h,
    after: (count - end) * range.h,
  };
}

/** Patch one row (by id) in every cached list under `name`, like a contact's status wherever it's listed. */
export function patchRows<R extends { id: string }>(
  name: string,
  id: string,
  patch: Partial<R> | ((r: R) => R),
) {
  for (const k of cache.keys(name)) {
    const rows = cache.get<unknown>(k).data;
    if (Array.isArray(rows) && rows.some((r: R) => r?.id === id))
      cache.set(
        k,
        rows.map((r: R) =>
          r?.id === id
            ? typeof patch === "function"
              ? patch(r)
              : { ...r, ...patch }
            : r,
        ),
      );
  }
}

/** Call one of our API routes as the signed-in user, and throw the route's error when it answers one. */
async function callApi<T>(
  session: Session,
  method: "GET" | "POST",
  path: string,
  body?: object,
): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${session.access_token}`,
    ...(body ? { "Content-Type": "application/json" } : {}),
  };
  const res = await fetch(path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (typeof data.error === "string" && data.error.trim())
      throw new UserError(data.error);
    // No answer we wrote (a proxy's page, a dropped connection): the plain line, with a ref to find it in the console.
    const ref = newRef();
    console.error(`[error ${ref}]`, method, path, res.status);
    throw new UserError(`${GENERIC} (Ref ${ref})`);
  }
  return data as T;
}

export const getJson = <T = Record<string, unknown>,>(
  session: Session,
  path: string,
) => callApi<T>(session, "GET", path);
export const postJson = <T = Record<string, unknown>,>(
  session: Session,
  path: string,
  body: object,
) => callApi<T>(session, "POST", path, body);

/** Throw a Supabase error so callers can show it. */
export function must<T>(res: {
  data: T | null;
  error: { message: string; code?: string } | null;
}): T {
  if (res.error) throw dbError(res.error);
  return res.data as T;
}

import { errorText } from "@/lib/attempt";
export { attempt, errorText } from "@/lib/attempt";

export function timeAgo(iso: string | null) {
  if (!iso) return "—";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.round(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** A page in the app: a crumb and a title, then the content. `onRename` makes the title an input you can type in. */
/** A section with tabs (Routing, Visitors...): every page inside it shows the section's title and tabs. */
/** `banner` is one slim line across the top of the work area, under the tabs (a Reconnect line). */
export type SectionNav = {
  title: string;
  tabs: {
    value: string;
    label: string;
    icon?: React.ReactNode;
    count?: number;
    dot?: string;
    badge?: number;
  }[];
  current: string;
  onPick: (v: string) => void;
  banner?: React.ReactNode;
};
const SectionCtx = createContext<SectionNav | null>(null);
export function Section({
  nav,
  children,
}: {
  nav: SectionNav;
  children: React.ReactNode;
}) {
  return <SectionCtx.Provider value={nav}>{children}</SectionCtx.Provider>;
}

// A page shown inside another page (Calendar › Settings shows Reminders and Webhooks on its right): no title or
// tabs of its own, only its actions and its body.
const InsetCtx = createContext(false);
export function Inset({ children }: { children: React.ReactNode }) {
  return <InsetCtx.Provider value>{children}</InsetCtx.Provider>;
}

/** A column beside every page's body, under its header: Chat's and Skills' own sidebar of chats (ChatsBar.tsx). */
const AsideCtx = createContext<React.ReactNode>(null);
export function PageAside({ aside, children }: { aside: React.ReactNode; children: React.ReactNode }) {
  return <AsideCtx.Provider value={aside}>{children}</AsideCtx.Provider>;
}

/**
 * Every screen's frame (docs/unify-plan.md 2.1): the title (or a back crumb and the record's name), one row of
 * actions on the right, the section's tabs under it, then the body. Inside a `Section`, pages show its title and tabs;
 * a page with `back` is a record or an editor and shows its own title instead.
 */
export function Page({
  icon,
  title,
  count,
  badge,
  actions,
  back,
  trail,
  flush = false,
  well = false,
  onRename,
  children,
}: {
  icon?: React.ReactNode;
  title: string;
  /** A state beside the title (Routing's Draft or Live). */
  badge?: React.ReactNode;
  onRename?: (name: string) => void;
  count?: number | string;
  actions?: React.ReactNode;
  back?: { label: string; onClick: () => void };
  /** The path to this page, a link each: Audiences, then a folder. `back` is a path of one. */
  trail?: { label: string; onClick: () => void }[];
  flush?: boolean;
  /** A report or dashboard: the body is the light gray well that cards sit on. Lists, records and editors stay white. */
  well?: boolean;
  children: React.ReactNode;
}) {
  const section = useContext(SectionCtx);
  const inset = useContext(InsetCtx);
  const aside = useContext(AsideCtx);
  const look = usePageLook();
  const path = trail ?? (back ? [back] : []);
  const tabs = section && !path.length ? section : null;
  const heading = tabs ? tabs.title : title;
  if (inset)
    return (
      <div className="flex h-full min-h-0 flex-col">
        {actions ? (
          <div className="flex min-h-[52px] shrink-0 flex-wrap items-center gap-2 border-b border-line px-4 py-2 md:px-6">
            <h2 className="min-w-0 flex-1 text-[16px] font-bold tracking-[-0.018em] break-words text-ink">
              {title}
            </h2>
            {actions}
          </div>
        ) : null}
        <div
          data-page-body
          className={`min-h-0 flex-1 overflow-auto ${flush ? "" : "p-4 md:p-6"}`}
        >
          {children}
        </div>
      </div>
    );
  return (
    <div
      data-well={well ? "" : undefined}
      className={`flex h-full min-h-0 flex-col ${well ? "bg-paper" : "bg-card"}`}
    >
      <header className="flex min-h-[64px] shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-card px-4 py-3 md:px-6">
        <nav
          aria-label="Breadcrumb"
          className="flex min-w-0 flex-wrap items-center gap-1"
        >
          {look ? (
            <HueTile hue={look.hue} size={30} className="anim-pop mr-1.5">
              {icon ?? look.icon}
            </HueTile>
          ) : null}
          {path.map((p, i) => (
            <span key={`${i}:${p.label}`} className="contents">
              <button
                type="button"
                onClick={p.onClick}
                className="min-w-0 rounded-sm px-1 py-0.5 text-[14px] font-medium break-words text-muted transition-colors duration-[120ms] hover:bg-hover hover:text-ink"
              >
                {p.label}
              </button>
              <span className="text-faint">/</span>
            </span>
          ))}
          <span className="flex min-w-0 items-center gap-2 px-1">
            {icon && !look ? (
              <span className="flex shrink-0 items-center text-muted [&_svg]:size-4">
                {icon}
              </span>
            ) : null}
            {onRename ? (
              <TitleInput value={heading} onChange={onRename} />
            ) : (
              <h1
                aria-current="page"
                className="text-[22px] leading-[1.2] font-bold tracking-[-0.028em] break-words text-ink"
              >
                {heading}
              </h1>
            )}
            {count != null ? (
              <span className="text-[16px] font-medium text-muted tabular-nums">
                {count}
              </span>
            ) : null}
            {badge ? (
              <span className="ml-1 flex shrink-0 items-center">{badge}</span>
            ) : null}
          </span>
        </nav>
        {tabs && tabs.tabs.length ? (
          <Tabs
            value={tabs.current}
            tabs={tabs.tabs}
            onChange={tabs.onPick}
            bare
            inline
          />
        ) : null}
        {actions ? (
          <div className="ml-auto flex max-w-full min-w-0 flex-wrap items-center justify-end gap-2">
            {actions}
          </div>
        ) : null}
      </header>
      {tabs?.banner ?? null}
      {aside ? (
        <div className="flex min-h-0 flex-1">
          {aside}
          <div
            data-page-body
            className={`anim-fade min-h-0 min-w-0 flex-1 overflow-auto ${flush ? "" : "p-4 md:p-6"}`}
          >
            {children}
          </div>
        </div>
      ) : (
        <div
          data-page-body
          className={`anim-fade min-h-0 flex-1 overflow-auto ${flush ? "" : "p-4 md:p-6"}`}
        >
          {children}
        </div>
      )}
    </div>
  );
}

/** A page title you can click and type in. Enter or clicking away saves; Escape puts the old name back. */
function TitleInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const [text, setText] = useState(value);
  const [was, setWas] = useState(value);
  if (value !== was) {
    setWas(value);
    setText(value);
  }
  const done = () => {
    const t = text.trim();
    if (t && t !== value) onChange(t);
    else setText(value);
  };
  return (
    <input
      aria-label="Name"
      value={text}
      maxLength={120}
      onChange={(e) => setText(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          setText(value);
          requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
        }
      }}
      size={Math.max(6, text.length)}
      className="[field-sizing:content] h-[34px] max-w-[60vw] min-w-0 rounded-sm border border-transparent bg-transparent px-1 text-[22px] font-bold tracking-[-0.028em] text-ink outline-none hover:bg-hover focus:bg-card"
    />
  );
}

/** A card on a soft ring shadow. `frame` gives the one frame a screen is about a deeper shadow. */
export function Panel({
  children,
  className = "",
  frame = false,
  id,
}: {
  children: React.ReactNode;
  className?: string;
  frame?: boolean;
  id?: string;
}) {
  return (
    <div
      id={id}
      className={`rounded-xl bg-card ${frame ? "shadow-hover" : "shadow-rest"} ${className}`}
    >
      {children}
    </div>
  );
}

/** A card's header bar: a label, with room for actions on the right. */
export function CardHead({
  label,
  count,
  children,
}: {
  label: string;
  count?: number | string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-[52px] flex-wrap items-center gap-2 border-b border-line px-5 py-2">
      <h2 className="min-w-0 text-[16px] font-bold tracking-[-0.018em] break-words text-ink">
        {label}
      </h2>
      {count != null ? (
        <span className="text-[13px] text-muted tabular-nums">{count}</span>
      ) : null}
      {children ? (
        <div className="ml-auto flex items-center gap-1.5">{children}</div>
      ) : null}
    </div>
  );
}

/**
 * An empty list: a small line drawing (`drawing`) or an older sketch or icon, a
 * title, one line, and what to do (`action`). "No matches" under a filter uses `drawing="nomatch"`.
 */
export function Empty({
  icon,
  sketch,
  drawing,
  title,
  children,
  action,
}: {
  icon?: React.ReactNode;
  sketch?: React.ReactNode;
  drawing?: DrawingKind;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="anim-rise-sm flex flex-col items-center gap-1 px-6 py-12 text-center">
      {drawing ? (
        <div className="mb-5">
          <Drawing kind={drawing} size={200} />
        </div>
      ) : sketch || icon ? (
        <div className="mb-4">
          {sketch ?? (
            <span className="flex size-12 items-center justify-center rounded-xl bg-paper-deep text-ink shadow-chip">
              {icon}
            </span>
          )}
        </div>
      ) : null}
      <p className="text-[16px] font-bold tracking-[-0.018em] break-words text-ink">
        {title}
      </p>
      {children ? (
        <div className="max-w-sm text-[14px] break-words text-muted">
          {children}
        </div>
      ) : null}
      {action ? (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {action}
        </div>
      ) : null}
    </div>
  );
}

/**
 * An error, calm (docs/brand.md, Errors): a white card on the rest shadow, a small amber "!", the words, and the ref on
 * its own line when there is one (a click copies it for support). `onRetry` adds Try again when the work can run
 * again; `onClose` adds Close. Red stays for warnings before deleting something.
 */
export function ErrorNote({
  message,
  onRetry,
  onClose,
  className = "",
}: {
  message: string;
  onRetry?: () => void;
  onClose?: () => void;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  if (!message) return null;
  const { words, ref } = splitRef(message);
  return (
    <div
      role="alert"
      className={`anim-rise-sm flex min-w-0 items-start gap-2.5 rounded-[10px] bg-card px-3 py-2.5 text-[13px] leading-5 text-body shadow-rest ${className}`}
    >
      <span
        aria-hidden="true"
        className="mt-px grid size-[18px] shrink-0 place-items-center rounded-full bg-warning-soft text-warning"
      >
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
        >
          <path d="M12 7v6M12 17h.01" />
        </svg>
      </span>
      <span className="min-w-0 flex-1 wrap-break-word">
        {words}
        {ref ? (
          <button
            type="button"
            title="Copy the reference ID for support"
            onClick={() => {
              void navigator.clipboard?.writeText(`Ref ${ref}`).catch(() => {});
              setCopied(true);
            }}
            className="block rounded-sm text-[12px] text-faint tabular-nums hover:text-ink hover:underline"
          >
            {copied ? "Copied" : `Ref ${ref}`}
          </button>
        ) : null}
      </span>
      {onRetry || onClose ? (
        <span className="flex shrink-0 flex-wrap items-center gap-1.5 self-center">
          {onRetry ? (
            <Button variant="ghost" size="sm" onClick={onRetry}>
              Try again
            </Button>
          ) : null}
          {onClose ? (
            <Button variant="ghost" size="sm" onClick={onClose}>
              Close
            </Button>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}

/** A crash inside one panel shows the error box in its place, so the rest of the page keeps working. */
export class ErrorBoundary extends Component<
  { children: React.ReactNode; className?: string },
  { error: string }
> {
  state = { error: "" };
  static getDerivedStateFromError(e: unknown) {
    return { error: errorText(e) };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className={this.props.className ?? "p-4"}>
        <ErrorNote
          message={this.state.error}
          onRetry={() => this.setState({ error: "" })}
        />
      </div>
    );
  }
}

/** A small spinner that takes the text color, for a button or a row that's working. Still under reduced motion. */
export function Spinner({
  size = 14,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`anim-spin inline-block shrink-0 rounded-full border-2 border-current border-r-transparent opacity-70 ${className}`}
      style={{ width: size, height: size }}
    />
  );
}

/** Loading: the throbber (the mark's slots, booked in turn) over soft rows that shimmer. */
export function Loading() {
  return (
    <div className="space-y-2.5 p-5">
      <Throbber className="mb-1.5 ml-1" />
      {[0, 1, 2, 3, 4].map((i) => (
        <div
          key={i}
          className="anim-shimmer h-10 rounded-md bg-paper-deep"
          style={{ opacity: 1 - i * 0.16, animationDelay: `${i * 0.1}s` }}
        />
      ))}
    </div>
  );
}

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  busy = false,
  icon,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "plain" | "danger";
  size?: "sm" | "md";
  /** Working: a spinner in place of the icon, and no second click. */
  busy?: boolean;
  /** The icon before the label. Left out, a label made only of words gets its action's icon (actionIcons.tsx); false for none. */
  icon?: React.ReactNode | false;
}) {
  const iconSize = size === "sm" ? 13 : 14;
  const lead =
    icon === undefined
      ? actionGlyph(plainText(children), iconSize)
      : icon || null;
  const look =
    variant === "primary"
      ? "bg-brand text-on-brand shadow-primary hover:bg-brand-hover"
      : variant === "ghost"
        ? "bg-card text-ink shadow-outline hover:bg-paper"
        : variant === "danger"
          ? "bg-card text-rose shadow-outline hover:bg-rose-wash"
          : "text-body hover:bg-hover hover:text-ink";
  return (
    <button
      {...props}
      disabled={props.disabled || busy}
      aria-busy={busy || undefined}
      className={`press inline-flex max-w-full min-w-0 items-center justify-center gap-1.5 rounded-sm font-medium whitespace-nowrap transition-[background-color,box-shadow,transform] duration-[150ms] disabled:pointer-events-none ${busy ? "cursor-progress" : "disabled:opacity-45"} ${size === "sm" ? "h-[30px] px-3 text-[13px]" : "h-[34px] px-3.5 text-[14px]"} ${look} ${className}`}
    >
      {busy ? <Spinner size={size === "sm" ? 12 : 14} /> : lead}
      {children}
    </button>
  );
}

/** A round icon button with a tooltip. */
export function IconButton({
  label,
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...props}
      className={`press inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-hover hover:text-ink disabled:opacity-45 ${className}`}
    />
  );
}

export function Input({
  className = "",
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`h-[36px] w-full rounded-md bg-card px-3 text-[14px] text-ink shadow-input outline-none transition-shadow duration-[150ms] placeholder:text-faint focus-visible:outline-none ${className}`}
    />
  );
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <FieldName>{label}</FieldName>
      {children}
    </label>
  );
}

/** An on/off switch: a pill with a thumb that springs across. */
export function Toggle({
  on,
  onChange,
  label,
  disabled = false,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-[320ms] disabled:opacity-45 ${on ? "bg-brand" : "bg-line-strong"}`}
    >
      <span
        className={`absolute left-0.5 size-4 rounded-full bg-white shadow-xs transition-transform duration-[320ms] ease-spring ${on ? "translate-x-4" : ""}`}
      />
    </button>
  );
}

/**
 * A checkbox in the app's own look (a rounded square, black when on), never the browser's. With `children` it's a row
 * that wraps its label; alone it needs `label` for screen readers.
 */
export function Checkbox({
  on,
  onChange,
  label,
  children,
  disabled = false,
  className = "",
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label?: string;
  children?: React.ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-label={children ? undefined : label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`group inline-flex min-w-0 items-start gap-2.5 text-left text-[13px] text-ink disabled:opacity-45 ${className}`}
    >
      <span
        aria-hidden="true"
        className={`mt-px flex size-[18px] shrink-0 items-center justify-center rounded-[5px] transition-[background-color,box-shadow] duration-[140ms] ${on ? "bg-brand text-on-brand" : "bg-card shadow-input group-hover:shadow-input-hover"}`}
      >
        {on ? <Check size={12} /> : null}
      </span>
      {children ? (
        <span className="min-w-0 break-words">{children}</span>
      ) : null}
    </button>
  );
}

/** A whole number with − and + buttons (no browser spinners); typing works too, kept between min and max. */
export function NumberField({
  value,
  onChange,
  min = 0,
  max = 9999,
  label,
  disabled = false,
  className = "",
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  label: string;
  disabled?: boolean;
  className?: string;
}) {
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n)));
  const [text, setText] = useState<string | null>(null);
  return (
    <div
      role="group"
      aria-label={label}
      className={`flex h-9 items-center overflow-hidden rounded-md bg-card shadow-input ${disabled ? "opacity-60" : ""} ${className}`}
    >
      <button
        type="button"
        aria-label={`Less ${label.toLowerCase()}`}
        disabled={disabled || value <= min}
        onClick={() => onChange(clamp(value - 1))}
        className="flex h-full w-8 shrink-0 items-center justify-center text-muted hover:bg-hover hover:text-ink disabled:opacity-40"
      >
        <Minus size={13} />
      </button>
      <input
        inputMode="numeric"
        aria-label={label}
        disabled={disabled}
        value={text ?? String(value)}
        onChange={(e) => {
          const t = e.target.value.replace(/[^0-9]/g, "").slice(0, 6);
          // Over the top shows the top at once; under the bottom waits for the next key (typing "1" then "5").
          setText(t !== "" && Number(t) > max ? String(max) : t);
          if (t !== "") onChange(clamp(Number(t)));
        }}
        onBlur={() => setText(null)}
        className="h-full min-w-0 flex-1 bg-transparent text-center text-[14px] font-medium text-ink tabular-nums outline-none focus:shadow-none focus-visible:shadow-none focus-visible:outline-none"
      />
      <button
        type="button"
        aria-label={`More ${label.toLowerCase()}`}
        disabled={disabled || value >= max}
        onClick={() => onChange(clamp(value + 1))}
        className="flex h-full w-8 shrink-0 items-center justify-center text-muted hover:bg-hover hover:text-ink disabled:opacity-40"
      >
        <Plus size={13} />
      </button>
    </div>
  );
}

/** A big number with a label under it. */
export function Stat({
  value,
  label,
}: {
  value: React.ReactNode;
  label: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[34px] leading-none font-bold tracking-[-0.04em] text-ink tabular-nums">
        {value}
      </span>
      <span className="label-mono">{label}</span>
    </div>
  );
}

export type Tone =
  | "gray"
  | "brand"
  | "violet"
  | "green"
  | "amber"
  | "red"
  | "sky";
const TONES: Record<Tone, { tag: string; dot: string }> = {
  gray: { tag: "bg-chip text-text", dot: "bg-muted" },
  brand: { tag: "bg-clay-wash text-clay", dot: "bg-clay" },
  violet: { tag: "bg-lilac-wash text-lilac", dot: "bg-lilac" },
  green: { tag: "bg-sage-wash text-sage", dot: "bg-sage" },
  amber: { tag: "bg-butter-wash text-butter", dot: "bg-butter" },
  red: { tag: "bg-rose-wash text-rose", dot: "bg-rose" },
  sky: { tag: "bg-sky-wash text-sky", dot: "bg-sky" },
};

/** A record's state: a 6px tag, soft fill and deep text, with an optional dot. */
export function Badge({
  children,
  tone = "gray",
  dot = false,
}: {
  children: React.ReactNode;
  tone?: Tone;
  dot?: boolean;
}) {
  return (
    <span
      className={`inline-flex h-[22px] w-fit items-center gap-1.5 rounded-sm px-2 text-[12px] font-[500] whitespace-nowrap ${TONES[tone].tag}`}
    >
      {dot ? (
        <span className={`size-1.5 rounded-full ${TONES[tone].dot}`} />
      ) : null}
      {children}
    </span>
  );
}

// Avatars are plain gray with dark initials, like Omniscient. Color is kept for status.
const AVATAR = ["bg-paper-deep text-body"];

/** A round avatar with initials, for people. */
export function Avatar({ label, size = 24 }: { label: string; size?: number }) {
  const initials =
    label
      .replace(/@.*/, "")
      .split(/[\s._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?";
  let h = 0;
  for (const c of label) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ring-2 ring-card ${AVATAR[h % AVATAR.length]}`}
      style={{ width: size, height: size, fontSize: Math.max(9, size * 0.38) }}
    >
      {initials}
    </span>
  );
}

export function Th({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <th
      className={`sticky top-0 z-[1] h-[40px] border-b border-line-strong bg-card px-3 text-left text-[13px] font-medium whitespace-nowrap text-muted first:pl-4 md:first:pl-6 ${className}`}
    >
      {children}
    </th>
  );
}

export function Td({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <td
      className={`h-[52px] border-b border-line-light px-3 text-[14px] whitespace-nowrap text-text first:pl-4 md:first:pl-6 [&_.font-medium]:font-semibold [&>*]:align-middle ${className}`}
    >
      {children}
    </td>
  );
}

/** The host of a URL, for showing it short. */
export function hostOf(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** Accepts "staging.acme.com" or a full URL, and returns a clean https URL or null. */
export function cleanUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    if (!u.hostname.includes(".") && u.hostname !== "localhost") return null;
    return u.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

/** Where the picked child sits, so a thumb or underline can slide to it. */
function useSlide(index: number, deps: unknown[]) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const el =
      box.current?.querySelectorAll<HTMLElement>("[data-slide]")[index];
    setAt(el ? { left: el.offsetLeft, width: el.offsetWidth } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, ...deps]);
  return { box, at };
}

/** A row of choices where one is picked: a gray track with a white thumb that slides to it. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  size = "md",
}: {
  value: T;
  options: { value: T; label: string; disabled?: boolean; icon?: React.ReactNode }[];
  onChange: (v: T) => void;
  label?: string;
  size?: "sm" | "md";
}) {
  const { box, at } = useSlide(
    options.findIndex((o) => o.value === value),
    [options.map((o) => o.label).join(), size],
  );
  const sm = size === "sm";
  return (
    <div
      ref={box}
      role="radiogroup"
      aria-label={label}
      className={`relative inline-flex max-w-full shrink-0 items-center gap-0.5 rounded-sm bg-paper-deep shadow-[inset_0_0_0_1px_var(--color-line)] ${sm ? "h-8 p-[3px]" : "h-9 p-1"}`}
    >
      {at ? (
        <span
          aria-hidden="true"
          className={`absolute rounded-sm bg-tile shadow-tile transition-[transform,width] duration-[320ms] ease-out ${sm ? "top-[3px] bottom-[3px]" : "top-1 bottom-1"}`}
          style={{
            left: 0,
            width: at.width,
            transform: `translateX(${at.left}px)`,
          }}
        />
      ) : null}
      {options.map((o) => (
        <button
          key={o.value}
          data-slide=""
          type="button"
          role="radio"
          aria-checked={value === o.value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={`relative inline-flex items-center gap-1.5 rounded-sm px-3 text-[13px] whitespace-nowrap transition-colors duration-[320ms] disabled:cursor-default disabled:opacity-45 ${sm ? "h-[26px]" : "h-7"} ${value === o.value ? "font-semibold text-ink" : "font-medium text-muted hover:text-ink"} ${at ? "" : value === o.value ? "bg-tile shadow-tile" : ""}`}
        >
          {o.icon ? <span className="flex shrink-0 items-center [&_svg]:size-3.5">{o.icon}</span> : null}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Tabs: a row of words, the open one in ink over a 2px line (docs/brand.md). Inside a section they sit beside the page title (`inline`);
 * a record's own tabs (a form's Build, Submissions...) use them as a row under its header. `dense` is the tighter row,
 * and a tab's `dot` is an amber point when something there needs a look.
 */
export function Tabs<T extends string>({
  value,
  tabs,
  onChange,
  bare = false,
  dense = false,
  inline = false,
}: {
  value: T;
  tabs: {
    value: T;
    label: string;
    count?: number;
    icon?: React.ReactNode;
    dot?: string;
    badge?: number;
  }[];
  onChange: (v: T) => void;
  bare?: boolean;
  dense?: boolean;
  inline?: boolean;
}) {
  return (
    <div
      role="tablist"
      className={`flex max-w-full min-w-0 shrink overflow-x-auto [scrollbar-width:none] ${inline ? "items-center gap-1" : `shrink-0 items-stretch gap-1 ${dense ? "h-[42px]" : "h-12"} ${bare ? "px-[2px]" : `border-b border-line bg-card ${dense ? "px-[10px]" : "px-3"}`}`}`}
    >
      {tabs.map((t) => {
        const on = value === t.value;
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(t.value)}
            className={`flex shrink-0 items-center gap-1.5 px-2.5 text-[14px] whitespace-nowrap transition-[box-shadow,color] duration-[150ms] ${inline ? "h-[34px]" : ""} ${on ? "font-semibold text-ink shadow-[inset_0_-2px_0_var(--color-ink)]" : "font-medium text-muted hover:text-ink hover:shadow-[inset_0_-2px_0_var(--color-line-strong)]"}`}
          >
            {t.icon ? (
              <span
                className={`flex shrink-0 items-center [&_svg]:size-3.5 ${on ? "text-ink" : "text-muted"}`}
              >
                {t.icon}
              </span>
            ) : null}
            {t.label}
            {t.count != null ? (
              <span
                className="text-[13px] font-medium text-faint tabular-nums"
              >
                {t.count.toLocaleString("en-US")}
              </span>
            ) : null}
            {t.dot ? (
              <span
                title={t.dot}
                aria-label={t.dot}
                className="size-1.5 rounded-full bg-butter"
              />
            ) : null}
            {t.badge ? (
              <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-butter-wash px-1.5 text-[11px] font-medium text-butter tabular-nums">
                {t.badge}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** Priority as three small bars, filled up to the level. */
export function PriorityBars({ value }: { value: "low" | "medium" | "high" }) {
  const level = value === "high" ? 3 : value === "medium" ? 2 : 1;
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] text-muted">
      <span aria-hidden="true" className="inline-flex h-2.5 items-end gap-px">
        {[4, 7, 10].map((h, i) => (
          <span
            key={h}
            className={`w-[3px] rounded-full ${i < level ? "bg-ink" : "bg-line-strong"}`}
            style={{ height: h }}
          />
        ))}
      </span>
      {value[0]!.toUpperCase() + value.slice(1)}
    </span>
  );
}

export type RunStatus =
  | "queued"
  | "running"
  | "passed"
  | "failed"
  | "error"
  | "canceled";
export type StepStatus =
  | "pending"
  | "running"
  | "passed"
  | "failed"
  | "skipped";
const RUN_TONE: Record<RunStatus | StepStatus, Tone> = {
  queued: "gray",
  pending: "gray",
  running: "brand",
  passed: "green",
  failed: "red",
  error: "amber",
  canceled: "gray",
  skipped: "gray",
};
const RUN_LABEL: Record<RunStatus | StepStatus, string> = {
  queued: "Waiting",
  pending: "Waiting",
  running: "Running",
  passed: "Passed",
  failed: "Failed",
  error: "Error",
  canceled: "Canceled",
  skipped: "Skipped",
};

/** A run's or a step's state as a tag. */
export function StatusTag({ status }: { status: RunStatus | StepStatus }) {
  return (
    <Badge tone={RUN_TONE[status] ?? "gray"}>
      {RUN_LABEL[status] ?? status}
    </Badge>
  );
}

/** 1.2s, 45s, 2m 05s */
export function duration(ms: number | null | undefined) {
  if (ms == null) return "—";
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)}s`;
  const m = Math.floor(ms / 60_000);
  return `${m}m ${String(Math.round((ms % 60_000) / 1000)).padStart(2, "0")}s`;
}

export type Verdict = "app_bug" | "flaky" | "setup";
const VERDICT: Record<Verdict, { label: string; tone: Tone }> = {
  app_bug: { label: "App bug", tone: "red" },
  flaky: { label: "Flaky", tone: "amber" },
  setup: { label: "Setup", tone: "gray" },
};

/** The Judge's call on a failed run. */
export function VerdictTag({
  verdict,
}: {
  verdict: Verdict | null | undefined;
}) {
  if (!verdict || !VERDICT[verdict]) return null;
  return <Badge tone={VERDICT[verdict].tone}>{VERDICT[verdict].label}</Badge>;
}
