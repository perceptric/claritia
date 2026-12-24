"use client";

// Social › Calendar (docs/social-plan.md): a month of posts as pictures, a week by the hour or a list, with a filter by
// account, status, campaign and author. Drafts wait behind Approve, the next free slot is marked, and dragging a post
// moves it. The view and its date are in the address (?view=week&date=2026-12-21; an old ?week= link still opens).

import { useEffect, useState } from "react";
import { addDays, approvable, dayKey, isoAhead, monthDays, monthOf, parseDay, timeOn, weekDays, weekStart, type Insights, type Post } from "@/lib/social/shape";
import { AlignLeft, CalendarIcon, ChevronLeft, ChevronRight, Columns, Eye, Funnel, Plus } from "../../Icons";
import { AiMark } from "../Ai";
import { askOpens, type TiaHandle } from "../campaigns/TiaPanel";
import { FieldName } from "../fieldIcons";
import { Popover } from "../FilterBar";
import { Select } from "../Select";
import { toast } from "../Toaster";
import { Button, ErrorNote, getJson, IconButton, Loading, Page, Segmented, Toggle, useKept, useQuery, type ViewProps } from "../ui";
import { ListGrid, MonthGrid, SmallMonth, WeekGrid, type GridProps, type Show } from "./CalendarGrid";
import { accountOn, AccountToggles, NoAccounts, noAccounts, pickDay, useAccounts, useAhead, useKeys, usePostActions, usePosts, useWidth } from "./parts";
import { PostPeek } from "./PostPeek";

type View = "month" | "week" | "list";
const WEEK = 7;
/** Below this the month is dots and the picked day, as on a phone. */
const NARROW = 640;
/** Below this the toolbar's words go and its icons stay. */
const TIGHT = 900;
const TIMES_STALE_MS = 3_600_000;
const SHOW_KEY = "claritia:social-show";
const SHOW: Show = { pictures: true, dates: true, best: true };
const VIEWS = [
  { value: "month" as const, label: "Month", icon: <CalendarIcon /> },
  { value: "week" as const, label: "Week", icon: <Columns /> },
  { value: "list" as const, label: "List", icon: <AlignLeft /> },
];
const STATUSES = [
  { value: "", label: "All statuses" },
  { value: "draft", label: "Drafts" },
  { value: "scheduled", label: "Scheduled" },
  { value: "published", label: "Posted" },
  { value: "failed", label: "Failed" },
];
const AUTHORS = [
  { value: "", label: "All authors" },
  { value: "tia", label: "Tia" },
  { value: "person", label: "People" },
];
type Filters = { off: string[]; status: string; plan: string; by: string };
const NO_FILTERS: Filters = { off: [], status: "", plan: "", by: "" };
const inStatus = (p: Post, s: string) => !s || p.status === s || (s === "draft" && p.status === "review") || (s === "published" && p.status === "partial") || (s === "scheduled" && p.status === "publishing");

type At = { view: View; day: string };
/** Where the Calendar was left, so coming back from a post opens the same month. */
let left: At | null = null;
function fromAddress(): At {
  const q = new URLSearchParams(window.location.search);
  const week = parseDay(q.get("week"));
  if (week) return { view: "week", day: dayKey(week) };
  const day = parseDay(q.get("date"));
  const view = q.get("view");
  if (day || view) return { view: view === "week" || view === "list" ? view : "month", day: dayKey(day ?? new Date()) };
  return left ?? { view: "month", day: dayKey(new Date()) };
}
function savedShow(): Show {
  try {
    return { ...SHOW, ...(JSON.parse(localStorage.getItem(SHOW_KEY) ?? "{}") as Partial<Show>) };
  } catch {
    return SHOW;
  }
}

export function CalendarPage({ tia, ...props }: ViewProps & { tia: TiaHandle }) {
  const { session, ws, navigate } = props;
  const [at, setAt] = useState(fromAddress);
  const date = parseDay(at.day) ?? new Date();
  const days = at.view === "week" ? weekDays(weekStart(date)) : at.view === "list" ? monthDays(date).filter((d) => d.getMonth() === date.getMonth()) : monthDays(date);
  const q = usePosts(props, days[0]!, addDays(days.at(-1)!, 1));
  const accounts = useAccounts(props);
  const none = noAccounts(accounts);
  const best = useQuery(none ? null : `social-times:${ws.id}`, () => getJson<{ best_times: Insights["best_times"] }>(session, `/api/social/insights?workspaceId=${ws.id}&days=90&only=times`), { staleMs: TIMES_STALE_MS });
  const ahead = useAhead(props);
  const act = usePostActions(props);
  const [show, setShowing] = useState(savedShow);
  const [f, setF] = useKept<Filters>(`social-filters:${ws.id}`, NO_FILTERS);
  const [peek, setPeek] = useState<{ id: string; anchor: HTMLElement } | null>(null);
  const [box, width] = useWidth();
  // Where a dragged post was let go, until the posts are read again.
  const [moved, setMoved] = useState<Record<string, string>>({});
  const [seen, setSeen] = useState(q.data);
  if (q.data !== seen) {
    setSeen(q.data);
    setMoved({});
  }

  useEffect(() => {
    left = at;
    const today = at.day === dayKey(new Date());
    const query = new URLSearchParams({ ...(at.view === "month" ? {} : { view: at.view }), ...(today ? {} : { date: at.day }) }).toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
  }, [at]);

  const go = (day: Date) => {
    setPeek(null);
    setAt({ ...at, day: dayKey(day) });
  };
  const step = (n: number) => {
    if (at.view === "week") return go(addDays(date, n * WEEK));
    const first = monthOf(date, n);
    const now = new Date();
    go(first.getMonth() === now.getMonth() && first.getFullYear() === now.getFullYear() ? now : first);
  };
  const setView = (view: View) => {
    setPeek(null);
    setAt({ ...at, view });
  };
  const add = (time: string | null) => {
    pickDay(time);
    navigate("social", "post/new");
  };
  const setShow = (next: Show) => {
    setShowing(next);
    try {
      localStorage.setItem(SHOW_KEY, JSON.stringify(next));
    } catch {}
  };
  useKeys((key, e) => {
    if (none) return;
    const run = { ArrowLeft: () => step(-1), ArrowRight: () => step(1), t: () => go(new Date()), m: () => setView("month"), w: () => setView("week"), l: () => setView("list"), n: () => add(null) }[key];
    if (!run) return;
    e.preventDefault();
    run();
  });

  const view = q.data;
  const posts = (view?.posts ?? []).filter((p) => p.publish_at && p.status !== "deleted").map((p) => (moved[p.id] ? { ...p, publish_at: moved[p.id]! } : p));
  const shown = posts.filter((p) => accountOn(p, f.off) && inStatus(p, f.status) && (!f.plan || view!.pieces[p.id]?.plan === f.plan) && (!f.by || (view!.pieces[p.id]?.made_by ?? "person") === f.by));
  const waiting = approvable(ahead.data?.posts ?? []);
  const plans = [...new Map(Object.values(view?.pieces ?? {}).map((x) => [x.plan, x.plan_name])).entries()];
  const filters = [f.status, f.plan, f.by].filter(Boolean).length;
  const peeked = peek ? posts.find((p) => p.id === peek.id) : undefined;

  const drop = async (p: Post, day: string, time?: string) => {
    const minutes = String(new Date(p.publish_at!).getMinutes()).padStart(2, "0");
    const to = timeOn(p.publish_at, day, time ? `${time.slice(0, 2)}:${minutes}` : undefined);
    if (!to) return;
    if (!isoAhead(to)) return toast({ text: "Select a time that hasn't passed.", tone: "error" });
    setPeek(null);
    setMoved((m) => ({ ...m, [p.id]: to }));
    if (!(await act.move(p, to))) setMoved((m) => Object.fromEntries(Object.entries(m).filter(([id]) => id !== p.id)));
  };

  const title =
    at.view === "week"
      ? `${days[0]!.toLocaleDateString([], { month: "short", day: "numeric" })} to ${days.at(-1)!.toLocaleDateString([], { month: "short", day: "numeric" })}`
      : date.toLocaleDateString([], { month: "long", year: "numeric" });
  const tight = width > 0 && width < TIGHT;
  const narrow = width > 0 && width < NARROW;

  const grid = () => {
    if (!view) return null;
    const g: GridProps = {
      days,
      posts: shown,
      channels: new Map(view.channels.map((c) => [c.id, c])),
      media: view.media,
      pieces: view.pieces,
      slot: view.slot,
      best: best.data?.best_times ?? [],
      show,
      openId: peek?.id ?? "",
      open: (p, anchor) => setPeek(peek?.id === p.id ? null : { id: p.id, anchor }),
      add,
      drop: (p, day, time) => void drop(p, day, time),
    };
    if (at.view === "list" || (narrow && at.view === "week")) return <ListGrid {...g} />;
    if (at.view === "week") return <WeekGrid {...g} />;
    if (narrow) return <SmallMonth {...g} month={date} picked={at.day} pick={(day) => setAt({ ...at, day })} />;
    return <MonthGrid {...g} month={date} />;
  };

  return (
    <Page
      title="Calendar"
      flush={!none}
      actions={
        none ? null : (
          <>
            {waiting.length ? (
              <Button size="sm" variant="ghost" onClick={() => navigate("social", "review")}>
                {`Approve ${waiting.length}`}
              </Button>
            ) : null}
            <Button size="sm" onClick={() => add(null)}>
              <Plus size={14} />
              New post
            </Button>
          </>
        )
      }
    >
      {none ? (
        <NoAccounts q={accounts} navigate={navigate} drawing="calendar" title="No posts scheduled" />
      ) : (
        <div ref={box} className="flex h-full min-h-0 min-w-0 flex-col">
          <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-line px-3 py-2 md:px-5">
            <IconButton label={at.view === "week" ? "Previous week" : "Previous month"} onClick={() => step(-1)}>
              <ChevronLeft size={16} />
            </IconButton>
            <IconButton label={at.view === "week" ? "Next week" : "Next month"} onClick={() => step(1)}>
              <ChevronRight size={16} />
            </IconButton>
            <h2 aria-live="polite" className="mr-1 text-[16px] font-bold tracking-[-0.018em] text-ink tabular-nums">
              {title}
            </h2>
            <Button size="sm" variant="ghost" icon={tight ? false : <CalendarIcon size={13} />} onClick={() => go(new Date())}>
              Today
            </Button>
            <span className="flex-1" />
            {view ? <AccountToggles channels={view.channels} off={f.off} onChange={(off) => setF({ ...f, off })} /> : null}
            <PopButton label="Filter" count={filters} icon={<Funnel size={13} />} tight={tight}>
              <Pick label="Status" value={f.status} options={STATUSES} onChange={(status) => setF({ ...f, status })} />
              {plans.length ? <Pick label="Campaign" value={f.plan} options={[{ value: "", label: "All campaigns" }, ...plans.map(([value, label]) => ({ value, label }))]} onChange={(plan) => setF({ ...f, plan })} /> : null}
              <Pick label="Created by" value={f.by} options={AUTHORS} onChange={(by) => setF({ ...f, by })} />
              {filters ? (
                <Button size="sm" variant="ghost" className="w-fit" onClick={() => setF({ ...f, status: "", plan: "", by: "" })}>
                  Clear filters
                </Button>
              ) : null}
            </PopButton>
            <PopButton label="Show" icon={<Eye size={13} />} tight={tight}>
              <Switch label="Pictures" on={show.pictures} onChange={(pictures) => setShow({ ...show, pictures })} />
              <Switch label="Key dates" on={show.dates} onChange={(dates) => setShow({ ...show, dates })} />
              <Switch label="Best times" on={show.best} onChange={(v) => setShow({ ...show, best: v })} />
            </PopButton>
            {tight ? (
              <IconButton label="Fill with Tia" disabled={!!tia.t.busy} onClick={() => void askOpens(tia).ask("Fill next week's available slots with drafts for me to approve")}>
                <AiMark size={15} />
              </IconButton>
            ) : (
              <Button size="sm" variant="ghost" icon={<AiMark size={13} />} disabled={!!tia.t.busy} onClick={() => void askOpens(tia).ask("Fill next week's available slots with drafts for me to approve")}>
                Fill with Tia
              </Button>
            )}
            <Segmented size="sm" label="View" value={at.view} onChange={setView} options={VIEWS} />
          </div>
          {act.error || q.error ? (
            <div className="shrink-0 px-3 pt-3 md:px-5">
              <ErrorNote message={act.error || q.error} onClose={act.error ? act.clearError : undefined} onRetry={q.error && !act.error ? q.reload : undefined} />
            </div>
          ) : null}
          <div data-calendar="" className={`min-h-0 flex-1 overflow-auto transition-opacity duration-[150ms] ${view && q.fetching && !q.loaded ? "opacity-60" : ""}`}>
            {grid()}
            {!view && !q.error ? (
              <div className="p-5">
                <Loading />
              </div>
            ) : null}
          </div>
        </div>
      )}
      {peek && peeked && view ? <PostPeek key={`${peeked.id}:${peeked.publish_at}`} post={peeked} view={view} anchor={peek.anchor} act={act} navigate={navigate} onClose={() => setPeek(null)} /> : null}
    </Page>
  );
}

function PopButton({ label, icon, count = 0, tight, children }: { label: string; icon: React.ReactNode; count?: number; tight: boolean; children: React.ReactNode }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <Button size="sm" variant="ghost" icon={icon} aria-haspopup="dialog" aria-expanded={!!anchor} aria-label={count ? `${label}, ${count} on` : label} onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}>
        {tight ? null : label}
        {count ? <span className="text-muted tabular-nums">{count}</span> : null}
      </Button>
      {anchor ? (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={240}>
          <div className="flex min-w-0 flex-col gap-3 p-3.5">{children}</div>
        </Popover>
      ) : null}
    </>
  );
}

function Pick({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <FieldName>{label}</FieldName>
      <Select ariaLabel={label} value={value} onChange={onChange} options={options} className="w-full" />
    </div>
  );
}

function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 text-[13px] text-ink">
      {label}
      <Toggle label={label} on={on} onChange={onChange} />
    </div>
  );
}
