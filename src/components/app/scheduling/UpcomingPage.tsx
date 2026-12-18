"use client";

// Scheduling › Meetings (docs/scheduling-simplify-plan.md): every meeting on the calendar, grouped by day. Show picks Upcoming
// (now to 60 days ahead), Past (the last 30 days) or Cancelled, with counts; a picked day shows that day alone. One bar
// holds the tabs, a search, filters as pills (host, type, status, source, booked in Claritia) and List or Week. Each
// row is the time, the guest, the meeting, its host and place, and its state; busy times on your calendar are thin gray
// rows, and a line marks now. A meeting opens in the side panel (J and K move, Enter opens); Join shows 10 minutes
// before; Held and No-show are in a row's menu once it starts. Export saves the list shown as a CSV file.

import { memo, useCallback, useEffect, useMemo, useState } from "react";
import type { MeetingStatus } from "@/lib/meetings/types";
import { toCsv } from "@/lib/contacts/csv";
import { bookingOrigin, bookingUrl } from "@/lib/meetings/handles";
import { ChevronLeft, ChevronRight, Download, Link as LinkIcon, Plus, Search, Video, X } from "../../Icons";
import { DatePick, isoDay } from "../DatePick";
import { MoreMenu } from "../StatCards";
import { toast } from "../Toaster";
import { ToolIntro } from "../ToolIntro";
import { Avatar, Button, Empty, ErrorNote, errorText, IconButton, Input, invalidate, Loading, must, Page, Segmented, useQuery, type ViewProps } from "../ui";
import { MeetingSheet } from "../meetings/MeetingPage";
import { guestName, MEETING_COLUMNS, type Meeting } from "../meetings/MeetingsView";
import { canMark, joinOpen, joinUrl, minutesText, outsideBusy, presetSpan, SOURCES, STATUS, timeRange, weekHours } from "../meetings/model";
import { AvatarStack, copyText, meetingsApi, StatusBadge, useNow, usePeople, type Person } from "../meetings/parts";
import { PillFilters } from "../meetings/PillFilters";
import { Select } from "../Select";
import { useMeetingTypes } from "../meetings/TypesList";
import { KIND_TONE } from "./model";
import { placeIcon } from "./TypePanel";
import { TAB_X } from "./frame";

/** The Show dropdown's box. */
const SHOW_BOX = "h-8 rounded-sm bg-card px-3 text-[13px] text-ink shadow-input";
const EDGE: Record<string, string> = { sky: "bg-sky", sage: "bg-sage", clay: "bg-clay", butter: "bg-butter", rose: "bg-rose", lilac: "bg-lilac" };
const MINUTE = 60_000;
const HOUR_MS = 3_600_000;
const DAY = 86_400_000;
const WEEK_DAYS = 7;
const BACK_DAYS = 30;
const AHEAD_DAYS = 60;
const WIDE_LIMIT = 2000;
const SPAN_LIMIT = 1000;
const REVOKE_AFTER_MS = 10_000;
const PLACE_ICON = 16;
/** The week grid: pixels an hour, the smallest band and meeting, the gap between them, and when a meeting is one line. */
const HOUR_PX = 48;
const MIN_BUSY_PX = 12;
const MIN_MEETING_PX = 20;
const GAP_PX = 2;
const ONE_LINE_PX = 36;

type Busy = { start: string; end: string; ooo: boolean };
type Row = Meeting & { location?: unknown };
type Item = { kind: "meeting"; at: number; m: Row } | { kind: "busy"; at: number; b: Busy };
type View = "list" | "week";
type Tab = "upcoming" | "past" | "canceled" | "day";
type TypeInfo = { id: string; name: string; kind: string; place: Parameters<typeof placeIcon>[0] };
type Group = { key: string; date: Date; rows: Item[] };

const NEAR_DAYS: Record<string, string> = { "0": "Today", "1": "Tomorrow", "-1": "Yesterday" };
const EMPTY_WORDS: Record<Tab, string> = { upcoming: "No meetings coming up", past: "No meetings in the last 30 days", canceled: "No cancelled meetings", day: "No meetings on this day" };

const viewKey = (ws: string) => `claritia:upcoming-view:${ws}`;
const readView = (ws: string): View => {
  try {
    return localStorage.getItem(viewKey(ws)) === "list" ? "list" : "week";
  } catch {
    return "week";
  }
};

const startOfDay = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
/** Monday of the week holding a time, at midnight. */
const mondayOf = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + WEEK_DAYS - 1) % WEEK_DAYS));
};

/** "Today, Dec 15", "Tomorrow, Dec 16", "Yesterday, Dec 14", else "Wednesday, Dec 17". */
function dayTitle(d: Date, now: number): string {
  const diff = Math.round((startOfDay(d.getTime()) - startOfDay(now)) / DAY);
  const name = NEAR_DAYS[String(diff)] ?? d.toLocaleDateString("en-US", { weekday: "long" });
  return `${name}, ${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
}

const clock = (t: string) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const lengthOf = (m: Pick<Meeting, "start_at" | "end_at">) => minutesText(Math.round((Date.parse(m.end_at) - Date.parse(m.start_at)) / MINUTE));

/** The span a tab reads: the whole week in the calendar (moved `shift` weeks), else the tab's own days. */
function spanOf(view: View, tab: Tab, now: number, day: string, shift: number): { from: number; to: number } {
  if (view === "week") {
    let anchor = now + shift * WEEK_DAYS * DAY;
    if (tab === "day") anchor = presetSpan("day", now, day).from + shift * WEEK_DAYS * DAY;
    if (tab === "past") anchor = now - WEEK_DAYS * DAY;
    const mon = mondayOf(anchor);
    return { from: mon.getTime(), to: new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + WEEK_DAYS).getTime() };
  }
  if (tab === "day") return presetSpan("day", now, day);
  if (tab === "past") return { from: now - BACK_DAYS * DAY, to: now };
  return { from: now, to: now + AHEAD_DAYS * DAY };
}

function saveFile(text: string, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), REVOKE_AFTER_MS);
}

/** Items in a row by their day, in the order given. */
const byDayGroups = (items: Item[]): Group[] =>
  items.reduce<Group[]>((out, it) => {
    const date = new Date(it.at);
    const key = date.toDateString();
    const last = out[out.length - 1];
    if (last?.key === key) last.rows.push(it);
    else out.push({ key, date, rows: [it] });
    return out;
  }, []);

export function UpcomingPage(props: ViewProps) {
  const { sb, session, ws, navigate } = props;
  const me = session.user.id;
  const now = useNow();
  const people = usePeople(sb, ws.id);
  const [tab, setTab] = useState<Tab>("upcoming");
  const [day, setDay] = useState(() => isoDay(new Date()));
  const [query, setQuery] = useState("");
  // Filters: host ("" is you), type, status, source, and "claritia" for booked in Claritia only.
  const [f, setF] = useState<Record<string, string>>({});
  const [view, setViewRaw] = useState<View>(() => (typeof window === "undefined" ? "week" : readView(ws.id)));
  const setView = (v: View) => {
    setViewRaw(v);
    try {
      localStorage.setItem(viewKey(ws.id), v);
    } catch {}
  };
  const [openId, setOpenId] = useState<string | null>(null);
  const [cursor, setCursor] = useState(-1);
  const [error, setError] = useState("");
  const whose = f.host || me;
  const scope = f.claritia ? "claritia" : "all";

  // One read covers the three tabs (30 days back to 60 ahead), so each tab's count shows at once. A picked day and
  // the Week view read their own span.
  const today = new Date(now).toDateString();
  const wide = useQuery(`meetings:${ws.id}:wide:${today}`, async () => {
    const from = new Date(Date.now() - BACK_DAYS * DAY).toISOString();
    const to = new Date(Date.now() + AHEAD_DAYS * DAY).toISOString();
    return (must(await sb.from("meetings").select(`${MEETING_COLUMNS}, location`).eq("workspace_id", ws.id).gte("end_at", from).lt("start_at", to).order("start_at").limit(WIDE_LIMIT)) ?? []) as unknown as Row[];
  });
  // Weeks moved from the tab's own week in the calendar; a new tab or day starts over.
  const [shift, setShift] = useState(0);
  useEffect(() => setShift(0), [tab, day]);
  const span = useMemo(() => spanOf(view, tab, now, day, shift), [view, tab, day, now, shift]);
  const own = view === "week" || tab === "day";
  const spanKey = `${new Date(span.from).toDateString()}-${new Date(span.to).toDateString()}`;
  const narrow = useQuery(own ? `meetings:${ws.id}:span:${spanKey}` : null, async () =>
    (must(await sb.from("meetings").select(`${MEETING_COLUMNS}, location`).eq("workspace_id", ws.id).gte("end_at", new Date(span.from).toISOString()).lt("start_at", new Date(span.to).toISOString()).order("start_at").limit(SPAN_LIMIT)) ?? []) as unknown as Row[],
  );
  const list = own ? narrow : wide;
  const allTypes = useMeetingTypes(sb, ws.id);
  const types = useMemo(() => (allTypes.data ? [...allTypes.data].sort((a, b) => a.name.localeCompare(b.name)).map((t): TypeInfo => ({ id: t.id, name: t.name, kind: t.kind, place: t.settings.location.kind })) : []), [allTypes.data]);
  const typeOf = useMemo(() => new Map(types.map((t) => [t.id, t])), [types]);
  const busy = useQuery(`meetings:${ws.id}:busy:${spanKey}:${tab}:${scope}:${whose}`, async () => {
    if (scope !== "all" || whose === "everyone" || tab === "canceled") return [] as Busy[];
    const { data: rows } = await sb.rpc("meeting_calendar_busy", { p_ws: ws.id, p_user: whose, p_from: new Date(span.from).toISOString(), p_to: new Date(span.to).toISOString() });
    return ((rows ?? []) as Busy[]) ?? [];
  });
  // Your booking page's address, for Copy booking link when nothing is coming up.
  const handle = useQuery(`booking_page:${ws.id}:handle`, async () => (await meetingsApi<{ profile: { handle: string | null } | null }>(session, ws.id, "booking", { action: "load" })).profile?.handle ?? null);

  const inTab = useCallback(
    (m: Row) => {
      if (own) return tab !== "canceled" || m.status === "canceled";
      if (tab === "canceled") return m.status === "canceled";
      if (m.status === "canceled") return false;
      return tab === "past" ? Date.parse(m.end_at) <= now : Date.parse(m.end_at) > now;
    },
    [own, tab, now],
  );
  const counts = useMemo(() => {
    const rows = (wide.data ?? []).filter((m) => whose === "everyone" || m.hosts.includes(whose));
    return { upcoming: rows.filter((m) => m.status !== "canceled" && Date.parse(m.end_at) > now).length, canceled: rows.filter((m) => m.status === "canceled").length };
  }, [wide.data, whose, now]);

  const filtered = !!(f.type || f.status || f.source || query.trim());
  const items = useMemo((): Item[] => {
    const q = query.trim().toLowerCase();
    const ms = (list.data ?? []).filter(
      (m) =>
        inTab(m) &&
        (whose === "everyone" || m.hosts.includes(whose)) &&
        (!f.type || m.type_id === f.type) &&
        (!f.status || m.status === f.status) &&
        (!f.source || m.source === f.source) &&
        (!q || [guestName(m), m.guest_email, m.contact?.company?.name ?? "", m.type_id ? (typeOf.get(m.type_id)?.name ?? "") : ""].some((x) => x.toLowerCase().includes(q))),
    );
    const meetingItems: Item[] = ms.map((m) => ({ kind: "meeting", at: Date.parse(m.start_at), m }));
    const showBusy = scope === "all" && whose !== "everyone" && !filtered && tab !== "canceled";
    const busyItems: Item[] = showBusy
      ? outsideBusy(busy.data ?? [], list.data ?? [], whose)
          .filter((b) => Date.parse(b.start) >= span.from && Date.parse(b.start) < span.to)
          .map((b) => ({ kind: "busy", at: Date.parse(b.start), b }))
      : [];
    // Past reads newest first.
    const newestFirst = tab === "past" && view === "list";
    return [...meetingItems, ...busyItems].sort((a, b) => (newestFirst ? b.at - a.at : a.at - b.at));
  }, [list.data, busy.data, whose, f.type, f.status, f.source, query, scope, typeOf, filtered, inTab, tab, view, span.from, span.to]);
  const meetings = useMemo(() => items.flatMap((x) => (x.kind === "meeting" ? [x.m] : [])), [items]);
  const groups = useMemo(() => byDayGroups(items), [items]);

  // J and K move between meetings, Enter opens one; never while typing or with a dialog open.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || openId || t?.closest("input, textarea, [contenteditable=true], [role=dialog], [role=listbox]")) return;
      if (e.key === "j" || e.key === "k") {
        e.preventDefault();
        setCursor((c) => {
          const n = Math.max(0, Math.min(meetings.length - 1, c + (e.key === "j" ? 1 : -1)));
          requestAnimationFrame(() => document.querySelector(`[data-meeting="${meetings[n]?.id}"]`)?.scrollIntoView({ block: "nearest" }));
          return n;
        });
      } else if (e.key === "Enter" && cursor >= 0 && meetings[cursor]) {
        e.preventDefault();
        setOpenId(meetings[cursor]!.id);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [meetings, cursor, openId]);

  // Held and No-show change on click; the row goes back, with the error, if the save fails.
  const mutateList = list.mutate;
  const mark = useCallback(
    async (m: Meeting, action: "held" | "no_show") => {
      setError("");
      try {
        await mutateList((ms) => ms.map((x) => (x.id === m.id ? { ...x, status: action } : x)), () => meetingsApi(session, ws.id, "action", { meetingId: m.id, action }));
        invalidate(`meetings:${ws.id}`);
        invalidate("app_counts");
      } catch (e) {
        setError(errorText(e));
      }
    },
    [mutateList, session, ws.id],
  );
  const open = useCallback((id: string) => setOpenId(id), []);
  const cursorId = cursor >= 0 ? meetings[cursor]?.id : undefined;
  const ready = !!list.data && !!allTypes.data;
  const nameOf = (id: string) => people.data?.byId.get(id)?.name ?? "Former teammate";

  const exportCsv = () => {
    const rows = meetings.map((m) => [
      new Date(m.start_at).toLocaleDateString("en-CA"),
      clock(m.start_at),
      clock(m.end_at),
      guestName(m),
      m.guest_email,
      m.type_id ? (typeOf.get(m.type_id)?.name ?? "") : SOURCES[m.source],
      m.hosts.map(nameOf).join(", "),
      STATUS[m.status].label,
      SOURCES[m.source],
    ]);
    saveFile(toCsv([["Date", "Start", "End", "Guest", "Email", "Meeting", "Hosts", "Status", "Source"], ...rows]), `meetings-${tab === "day" ? day : tab}.csv`);
  };
  const copyLink = async () => {
    const h = handle.data;
    if (!h) return navigate("scheduling", "types/booking");
    if (await copyText(bookingUrl(bookingOrigin(window.location), h))) toast("Link copied");
    else toast({ text: "Couldn't copy. Try again.", tone: "error" });
  };
  const clear = () => (setQuery(""), setF({}));

  const hostOptions = [{ value: "everyone", label: "Everyone" }, ...(people.data?.list ?? []).filter((p) => p.id !== me).map((p) => ({ value: p.id, label: p.name }))];
  const nothing = ready && tab === "upcoming" && view === "list" && !filtered && !meetings.length && !f.host;
  const actions = meetings.length ? (
    <IconButton label="Export" onClick={exportCsv}>
      <Download size={15} />
    </IconButton>
  ) : null;

  /** The first screen when nothing is booked yet: make a meeting type, or share the page. */
  const intro = () => {
    if (!types.length)
      return (
        <ToolIntro
          drawing="meetings"
          mini="clock"
          title="No meetings coming up"
          lead="Make a meeting type, then share it to get booked."
          action={
            <Button onClick={() => navigate("scheduling", "types/new")}>
              <Plus size={14} />
              New meeting type
            </Button>
          }
        />
      );
    return (
      <ToolIntro
        drawing="meetings"
        mini="clock"
        title="No meetings coming up"
        lead="Share your booking page to get booked."
        action={
          <Button onClick={() => void copyLink()}>
            <LinkIcon size={14} />
            {handle.data === null ? "Set your link" : "Copy booking link"}
          </Button>
        }
      />
    );
  };

  const listBody = () => (
    <div className="overflow-x-auto">
      <div className="min-w-[820px] pb-6">
        {groups.map((g) => (
          <DayGroup key={g.key} g={g} now={now} past={tab === "past"} typeOf={typeOf} people={people.data?.byId} cursorId={cursorId} onOpen={open} onMark={mark} />
        ))}
      </div>
    </div>
  );

  const body = () => {
    if (!ready) return <Loading />;
    if (view === "week")
      return (
        <div className={`${TAB_X} py-4`}>
          <WeekGrid from={span.from} items={items} typeOf={typeOf} now={now} onOpen={open} cursorId={cursorId} />
        </div>
      );
    if (nothing) return intro();
    if (groups.length) return listBody();
    if (filtered || f.host)
      return (
        <Empty
          drawing="nomatch"
          title="No matches"
          action={
            <Button variant="ghost" onClick={clear}>
              <X size={14} />
              Clear filters
            </Button>
          }
        >
          No meeting fits these filters.
        </Empty>
      );
    return <div className={`${TAB_X} py-10 text-center text-[13px] text-muted`}>{EMPTY_WORDS[tab]}</div>;
  };

  return (
    <Page title="Meetings" actions={actions} flush>
      {openId ? <MeetingSheet {...props} id={openId} onClose={() => setOpenId(null)} /> : null}
      <div className="flex h-full min-h-0 flex-col overflow-y-auto">
        <div className={`flex min-h-12 shrink-0 flex-wrap items-center gap-2 border-b border-line ${TAB_X} py-2`}>
          <Select<Tab>
            ariaLabel="Show"
            value={tab}
            onChange={setTab}
            className={SHOW_BOX}
            options={[
              { value: "upcoming", label: "Upcoming", hint: wide.data ? String(counts.upcoming) : undefined },
              { value: "past", label: "Past" },
              { value: "canceled", label: "Cancelled", hint: wide.data && counts.canceled ? String(counts.canceled) : undefined },
              ...(tab === "day" ? [{ value: "day" as Tab, label: new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" }) }] : []),
            ]}
          />
          {view === "week" ? <WeekNav from={span.from} to={span.to} shifted={shift !== 0} onShift={(n) => setShift((x) => (n ? x + n : 0))} /> : null}
          <DatePick label="Pick a day" value={day} on={tab === "day"} onChange={(d) => (setDay(d), setTab("day"))} />
          <span className="flex-1" />
          <label className="relative flex w-full items-center sm:w-60">
            <Search size={14} className="pointer-events-none absolute left-2.5 text-faint" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search guests" aria-label="Search guests" className="h-8 pl-8 text-[13px]" />
          </label>
          <PillFilters
            values={f}
            onChange={setF}
            fields={[
              { key: "host", label: "Host", options: hostOptions },
              { key: "type", label: "Type", options: types.map((t) => ({ value: t.id, label: t.name })) },
              { key: "status", label: "Status", options: (Object.keys(STATUS) as MeetingStatus[]).map((s) => ({ value: s, label: STATUS[s].label })) },
              { key: "source", label: "Source", options: Object.entries(SOURCES).map(([v, l]) => ({ value: v, label: l })) },
              { key: "claritia", label: "Calendar", options: [{ value: "1", label: "Booked in Claritia" }] },
            ]}
          />
          <Segmented<View>
            size="sm"
            label="View"
            value={view}
            options={[
              { value: "week", label: "Calendar" },
              { value: "list", label: "List" },
            ]}
            onChange={setView}
          />
        </div>
        {error || list.error || allTypes.error ? (
          <div className={`${TAB_X} pt-3`}>
            <ErrorNote message={error || list.error || allTypes.error} onRetry={!error && (list.error || allTypes.error) ? () => (list.reload(), allTypes.reload()) : undefined} />
          </div>
        ) : null}
        {body()}
      </div>
    </Page>
  );
}

/** One day: its title and count over a strong line, then its meetings and busy times, with a line at now on today. */
function DayGroup({ g, now, past, typeOf, people, cursorId, onOpen, onMark }: { g: Group; now: number; past: boolean; typeOf: Map<string, TypeInfo>; people?: Map<string, Person>; cursorId?: string; onOpen: (id: string) => void; onMark: (m: Meeting, a: "held" | "no_show") => void }) {
  const isToday = g.key === new Date(now).toDateString();
  const nowAt = isToday && !past ? g.rows.findIndex((x) => x.at > now) : -1;
  const n = g.rows.filter((x) => x.kind === "meeting").length;
  return (
    <section>
      <h2 className={`flex items-center gap-2 border-b border-line-strong ${TAB_X} pt-4 pb-1.5 text-[13px] font-semibold text-ink`}>
        {dayTitle(g.date, now)}
        {n ? <span className="font-normal text-faint tabular-nums">{n}</span> : null}
      </h2>
      <ul className="flex flex-col">
        {g.rows.map((it, i) => (
          <li key={it.kind === "meeting" ? it.m.id : `b-${it.b.start}-${i}`} className="border-b border-line-light [contain-intrinsic-size:auto_60px] [content-visibility:auto]">
            {i === nowAt ? <NowLine /> : null}
            {it.kind === "meeting" ? (
              <MeetingRow
                m={it.m}
                live={Date.parse(it.m.start_at) <= now && Date.parse(it.m.end_at) > now && it.m.status === "booked"}
                join={joinOpen(it.m, now) ? joinUrl(it.m.location) : null}
                markable={canMark(it.m, now)}
                type={it.m.type_id ? typeOf.get(it.m.type_id) : undefined}
                people={people}
                current={cursorId === it.m.id}
                onOpen={onOpen}
                onMark={onMark}
              />
            ) : (
              <div className={`grid min-h-9 grid-cols-[120px_minmax(0,1fr)] items-center gap-3 bg-paper ${TAB_X} text-[12.5px] text-faint`}>
                <span className="whitespace-nowrap tabular-nums">{timeRange(it.b.start, it.b.end)}</span>
                <span>{it.b.ooo ? "Out of office" : "Busy on your calendar"}</span>
              </div>
            )}
          </li>
        ))}
        {nowAt === -1 && isToday && !past ? <NowLine /> : null}
      </ul>
    </section>
  );
}

function NowLine() {
  return (
    <div className="relative flex items-center" aria-label="Now">
      <span className="size-2 rounded-full bg-rose" />
      <span className="h-px flex-1 bg-rose" />
    </div>
  );
}

/** A row's fill: the keyboard's row, a meeting going on now, or plain with a hover. */
function rowFill(current: boolean, live: boolean): string {
  if (current) return "bg-hover";
  if (live) return "bg-clay-wash/30";
  return "hover:bg-hover";
}

/** One meeting's row. Memoized: the minute ticking only redraws a row whose live, Join or Held/No-show state changes. */
const MeetingRow = memo(function MeetingRow({
  m,
  live,
  join,
  markable,
  type,
  people,
  current,
  onOpen: openId,
  onMark: markIt,
}: {
  m: Row;
  live: boolean;
  join: string | null;
  markable: boolean;
  type?: TypeInfo;
  people?: Map<string, Person>;
  current: boolean;
  onOpen: (id: string) => void;
  onMark: (m: Meeting, a: "held" | "no_show") => void;
}) {
  const onOpen = () => openId(m.id);
  const name = guestName(m);
  const company = m.contact?.company?.name || "";
  const edge = current ? "bg-ink" : (EDGE[type ? KIND_TONE[type.kind as keyof typeof KIND_TONE] : "sky"] ?? "bg-sky");
  return (
    <div
      role="button"
      tabIndex={0}
      data-meeting={m.id}
      aria-current={current || undefined}
      onClick={onOpen}
      onKeyDown={(e) => (e.key === "Enter" ? onOpen() : null)}
      className={`relative grid min-h-[60px] cursor-pointer grid-cols-[120px_minmax(200px,1.4fr)_minmax(140px,1fr)_120px_130px_32px] items-center gap-3 py-2.5 ${TAB_X} transition-colors duration-[120ms] outline-none focus-visible:bg-hover ${rowFill(current, live)} ${m.status === "canceled" ? "opacity-60" : ""}`}
    >
      {current || live ? <span aria-hidden="true" className={`absolute inset-y-2 left-0 w-1 rounded-r-full ${edge}`} /> : null}
      <span className="flex flex-col">
        <span className="text-[13px] font-medium whitespace-nowrap text-ink tabular-nums">{clock(m.start_at)}</span>
        <span className="text-[12.5px] text-muted">{lengthOf(m)}</span>
      </span>
      <span className="flex min-w-0 items-center gap-2.5">
        <Avatar label={name} />
        <span className="flex min-w-0 flex-col">
          <span className="text-[13px] font-medium [overflow-wrap:anywhere] text-ink">{name}</span>
          <span className="truncate text-[12.5px] text-muted" title={company ? `${m.guest_email}, ${company}` : m.guest_email}>
            {m.guest_email}
          </span>
        </span>
      </span>
      <span className="min-w-0 text-[13px] [overflow-wrap:anywhere] text-text">{type?.name ?? SOURCES[m.source]}</span>
      <span className="flex items-center gap-2">
        <AvatarStack ids={m.hosts} people={people} max={2} />
        {type ? <span className="inline-flex text-muted">{placeIcon(type.place, PLACE_ICON)}</span> : null}
      </span>
      <span className="flex">
        {join ? (
          <a href={join} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="press inline-flex h-7 shrink-0 items-center gap-1.5 rounded-sm bg-brand px-3 text-[12.5px] font-medium text-on-brand hover:bg-brand-hover">
            <Video size={13} />
            Join
          </a>
        ) : (
          <StatusBadge status={m.status} />
        )}
      </span>
      <span onClick={(e) => e.stopPropagation()} className="flex justify-end">
        <MoreMenu
          items={[
            { label: "Open", run: onOpen },
            markable && m.status !== "held" ? { label: "Mark held", run: () => void markIt(m, "held") } : null,
            markable && m.status !== "no_show" ? { label: "Mark no-show", run: () => void markIt(m, "no_show") } : null,
            join ? { label: "Join", run: () => window.open(join, "_blank", "noopener") } : null,
          ]}
        />
      </span>
    </div>
  );
});

/** Back and on a week in the calendar, with the week's dates and Today when moved off it. */
function WeekNav({ from, to, shifted, onShift }: { from: number; to: number; shifted: boolean; onShift: (n: number) => void }) {
  const last = new Date(to - DAY);
  const first = new Date(from);
  const sameMonth = first.getMonth() === last.getMonth();
  const words = `${first.toLocaleDateString("en-US", { month: "short", day: "numeric" })} to ${last.toLocaleDateString("en-US", sameMonth ? { day: "numeric" } : { month: "short", day: "numeric" })}`;
  return (
    <span className="flex min-w-0 items-center gap-1">
      <IconButton label="Last week" onClick={() => onShift(-1)}>
        <ChevronLeft size={15} />
      </IconButton>
      <IconButton label="Next week" onClick={() => onShift(1)}>
        <ChevronRight size={15} />
      </IconButton>
      <span className="px-1 text-[13px] font-medium text-ink tabular-nums">{words}</span>
      {shifted ? (
        <Button variant="ghost" size="sm" icon={false} onClick={() => onShift(0)}>
          Today
        </Button>
      ) : null}
    </span>
  );
}

/** "9 AM" for an hour of the day. */
const hourLabel = (h: number) => new Date(new Date().setHours(h, 0, 0, 0)).toLocaleTimeString("en-US", { hour: "numeric" });

/** A week from Monday: a column a day, meetings placed by their hours, busy times as gray bands. */
function WeekGrid({ from, items, typeOf, now, onOpen, cursorId }: { from: number; items: Item[]; typeOf: Map<string, TypeInfo>; now: number; onOpen: (id: string) => void; cursorId?: string }) {
  const monday = mondayOf(from);
  const days = Array.from({ length: WEEK_DAYS }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
  const spans = items.map((it) => (it.kind === "meeting" ? { start: Date.parse(it.m.start_at), end: Date.parse(it.m.end_at) } : { start: Date.parse(it.b.start), end: Date.parse(it.b.end) }));
  const { from: h0, to: h1 } = weekHours(spans);
  const hours = Array.from({ length: h1 - h0 }, (_, i) => h0 + i);
  const top = (t: number, d: Date) => ((t - d.getTime()) / HOUR_MS - h0) * HOUR_PX;
  const height = (s: number, e: number, min: number) => Math.max(min, ((e - s) / HOUR_MS) * HOUR_PX - GAP_PX);
  return (
    <div className="overflow-x-auto rounded-xl bg-card shadow-rest">
      <div className="grid min-w-[760px] grid-cols-[52px_repeat(7,minmax(0,1fr))]">
        <span className="border-b border-line" />
        {days.map((d) => {
          const today = d.toDateString() === new Date(now).toDateString();
          return (
            <div key={d.toDateString()} className="flex h-11 items-center justify-center gap-1.5 border-b border-l border-line text-[12.5px]">
              <span className="text-muted">{d.toLocaleDateString("en-US", { weekday: "short" })}</span>
              <span className={`inline-flex size-6 items-center justify-center rounded-full font-semibold tabular-nums ${today ? "bg-brand text-on-brand" : "text-ink"}`}>{d.getDate()}</span>
            </div>
          );
        })}
        <div className="relative" style={{ height: hours.length * HOUR_PX }}>
          {hours.map((h, i) => (
            <span key={h} className="absolute right-2 -translate-y-1/2 text-[11px] text-faint tabular-nums" style={{ top: i * HOUR_PX }}>
              {i ? hourLabel(h) : ""}
            </span>
          ))}
        </div>
        {days.map((d) => {
          const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
          const mine = items.filter((it) => it.at >= d.getTime() && it.at < end);
          const today = d.toDateString() === new Date(now).toDateString();
          return (
            <div key={d.toDateString()} className="relative border-l border-line" style={{ height: hours.length * HOUR_PX }}>
              {hours.map((h, i) => (
                <span key={h} aria-hidden="true" className="absolute inset-x-0 border-t border-line/70" style={{ top: i * HOUR_PX }} />
              ))}
              {today && now >= d.getTime() && now < end ? <span aria-hidden="true" className="absolute inset-x-0 z-10 h-px bg-rose" style={{ top: top(now, d) }} /> : null}
              {mine.map((it, i) => {
                if (it.kind === "busy") {
                  const s = Date.parse(it.b.start);
                  return <span key={`b${i}`} aria-hidden="true" className="absolute inset-x-1 rounded-md bg-paper-deep/70" style={{ top: top(s, d), height: height(s, Date.parse(it.b.end), MIN_BUSY_PX) }} />;
                }
                const m = it.m;
                const s = Date.parse(m.start_at);
                const t = m.type_id ? typeOf.get(m.type_id) : undefined;
                const tone = t ? KIND_TONE[t.kind as keyof typeof KIND_TONE] : "sky";
                const h = height(s, Date.parse(m.end_at), MIN_MEETING_PX);
                const oneLine = h < ONE_LINE_PX;
                return (
                  <button
                    key={m.id}
                    type="button"
                    data-meeting={m.id}
                    onClick={() => onOpen(m.id)}
                    title={`${timeRange(m.start_at, m.end_at)}, ${t?.name ?? SOURCES[m.source]} with ${guestName(m)}`}
                    className={`absolute inset-x-1 flex overflow-hidden rounded-md border bg-card px-2 text-left text-[11.5px] leading-tight transition-colors duration-[120ms] hover:border-ink ${oneLine ? "items-center gap-1.5" : "flex-col py-1"} ${cursorId === m.id ? "border-ink" : "border-line-strong"} ${m.status === "canceled" ? "opacity-50" : ""}`}
                    style={{ top: top(s, d) + 1, height: h }}
                  >
                    <span aria-hidden="true" className={`absolute inset-y-1 left-0 w-0.5 rounded-r-full ${EDGE[tone] ?? "bg-sky"}`} />
                    <span className="truncate font-semibold text-ink">{guestName(m)}</span>
                    <span className="shrink-0 truncate text-muted tabular-nums">{oneLine ? clock(m.start_at) : timeRange(m.start_at, m.end_at)}</span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
