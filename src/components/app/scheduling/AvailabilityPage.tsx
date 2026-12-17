"use client";

// Scheduling › Availability (docs/redesign-plan.md R2): the hours as cards on the gray well. Tabs: Hours, Calendars,
// Team and Away. Hours has the Weekly hours card (the schedule picked from your working hours, the default, and named
// schedules a meeting type can pick, like "Demo hours"; each day a row with its switch, its times, add and copy to
// the other days; the time zone; exact times or the time grid) and the Days off and changes card (days away and dates
// with other hours, each with delete, and + to add either). Calendars has the connected accounts, which count as busy
// and where new bookings go. Team shows everyone's calendar and hours. Away is the list of days off: one list for
// booking and routing, those days leave every booking page and Routing skips you. Changes to a week save themselves
// a moment after the last one, and the header says Saving or Saved.

import { useEffect, useRef, useState } from "react";
import { DAYS, DEFAULT_AVAILABILITY, type Availability, type Day, type Range } from "@/lib/meetings/types";
import { availabilityPage } from "@/lib/nav";
import { Check, Copy, Plus, Trash, X } from "../../Icons";
import { BrandLogo } from "../BrandLogo";
import { askConfirm, askText } from "../Dialogs";
import { Select } from "../Select";
import { MoreMenu } from "../StatCards";
import { Badge, Button, ErrorNote, errorText, IconButton, invalidate, Loading, must, Page, Panel, postJson, Segmented, Tabs, Toggle, useQuery, type ViewProps } from "../ui";
import { DatePick } from "../DatePick";
import { PaintWeek } from "./PaintWeek";
import { TeamPeople } from "./TeamPeople";
import { CLOCK_OPTIONS, ClockPick, FROM_OPTIONS, Overrides, ZonePicker } from "../meetings/HoursEditor";
import { CLOCKS, copyToAll, nextRange } from "../meetings/model";
import { PROVIDERS, providerOf, useMyCalendars, type Account, type CalList } from "../meetings/MyCalendar";
import { meetingsApi, Modal, ownZone } from "../meetings/parts";
import { routingApi } from "../routing/api";
import { toast } from "../Toaster";

type ScheduleRow = Availability & { id: string; name: string };
type Tab = "hours" | "calendars" | "team" | "away";
type SaveState = "" | "saving" | "saved" | "failed";
type Away = { from: string; to: string };

/** Each tab and the address part it opens at. */
const TAB_PATH: Record<Tab, string> = { hours: "availability", calendars: "availability/calendars", team: "availability/team", away: "availability/days-off" };
const TAB_OF: Record<string, Tab> = { schedules: "hours", calendars: "calendars", team: "team", "days-off": "away" };
const SAVE_WORDS: Record<SaveState, string> = { "": "", saving: "Saving", saved: "Saved", failed: "Not saved" };
const DAY_NAME: Record<Day, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };
/** A week's changes save this long after the last one. */
const SAVE_AFTER_MS = 800;
/** A new range's end when its start moves past it: an hour on (four 15-minute steps). */
const HOUR_STEPS = 4;
const NEW_SCHEDULE = "__new";
const WELL = "flex flex-wrap items-start gap-4 p-4";

/** Your working hours and named schedules, shared by the page and Days off (`availability:<workspace>:me:<you>`). */
function useMyHours(sb: ViewProps["sb"], ws: string, me: string) {
  return useQuery(`availability:${ws}:me:${me}`, async () => {
    const [hours, named] = await Promise.all([
      sb.from("availability").select("tz, weekly, overrides").eq("workspace_id", ws).eq("user_id", me).maybeSingle(),
      sb.from("availability_schedules").select("id, name, tz, weekly, overrides").eq("workspace_id", ws).eq("user_id", me).order("name"),
    ]);
    return { hours: must(hours) as Availability | null, named: (named.data ?? []) as ScheduleRow[] };
  });
}

export function AvailabilityPage(props: ViewProps & { tab: string; back?: { label: string; onClick: () => void } }) {
  const { sb, session, ws, navigate } = props;
  const me = session.user.id;
  const tab = TAB_OF[availabilityPage(props.tab)] ?? "hours";
  const data = useMyHours(sb, ws.id, me);
  const [sel, setSel] = useState<string>("default");
  const [daysOff, setDaysOff] = useState(false);
  const [state, setState] = useState<SaveState>("");
  const [error, setError] = useState("");

  const named = data.data?.named ?? [];
  const open = sel === "default" ? null : (named.find((n) => n.id === sel) ?? null);
  const saved = open ? { tz: open.tz, weekly: open.weekly, overrides: open.overrides } : (data.data?.hours ?? null);
  const save = async (a: Availability) => {
    if (open) await meetingsApi(session, ws.id, "availability", { action: "schedule_save", id: open.id, name: open.name, availability: a });
    else await meetingsApi(session, ws.id, "availability", { availability: a });
    // Keep the shared copy in step, so Days off and the other screens start from what was saved.
    data.set((d) => (open ? { ...d, named: d.named.map((n) => (n.id === open.id ? { ...n, ...a } : n)) } : { ...d, hours: a }));
    invalidate("meeting_types");
  };
  const add = async () => {
    setError("");
    const name = (await askText("New schedule", { placeholder: "Demo hours", ok: "Create" }))?.trim();
    if (!name) return;
    try {
      const r = await meetingsApi<{ id?: string }>(session, ws.id, "availability", { action: "schedule_save", id: null, name, availability: data.data?.hours ?? DEFAULT_AVAILABILITY(ownZone()) });
      data.reload();
      if (r.id) setSel(r.id);
    } catch (e) {
      setError(errorText(e));
    }
  };
  const rename = async (s: ScheduleRow, a: Availability) => {
    setError("");
    const name = (await askText("Rename schedule", { initial: s.name, ok: "Rename" }))?.trim();
    if (!name || name === s.name) return;
    try {
      await data.mutate(
        (d) => ({ ...d, named: d.named.map((n) => (n.id === s.id ? { ...n, name } : n)) }),
        () => meetingsApi(session, ws.id, "availability", { action: "schedule_save", id: s.id, name, availability: a }),
      );
    } catch (e) {
      setError(errorText(e));
    }
  };
  const remove = async (s: ScheduleRow) => {
    setError("");
    try {
      if (!(await askConfirm(`Delete ${s.name}?`, { body: "Meeting types that use it go back to your working hours.", ok: "Delete", danger: true }))) return;
      setSel("default");
      await data.mutate((d) => ({ ...d, named: d.named.filter((n) => n.id !== s.id) }), () => meetingsApi(session, ws.id, "availability", { action: "schedule_delete", id: s.id }));
      invalidate("meeting_types");
    } catch (e) {
      setError(errorText(e));
    }
  };
  const pick = (id: string) => (id === NEW_SCHEDULE ? void add() : (setSel(id), setState("")));
  const schedules = [{ value: "default", label: "Working hours" }, ...named.map((n) => ({ value: n.id, label: n.name })), { value: NEW_SCHEDULE, label: "New schedule" }];

  const status =
    tab === "hours" && state ? (
      <span role="status" className={`inline-flex items-center gap-1.5 text-[13px] ${state === "failed" ? "text-warning" : "text-muted"}`}>
        {state === "saved" ? <Check size={14} /> : null}
        {SAVE_WORDS[state]}
      </span>
    ) : null;

  const body = () => {
    if (tab === "team")
      return (
        <div className="p-4">
          <TeamPeople {...props} onFix={() => navigate("scheduling", TAB_PATH.hours)} />
        </div>
      );
    if (tab === "calendars")
      return (
        <div className={WELL}>
          <Panel className="min-w-0 flex-[1_1_420px] md:max-w-[640px]">
            <Calendars {...props} />
          </Panel>
        </div>
      );
    if (tab === "away")
      return (
        <div className={WELL}>
          <Panel className="min-w-0 flex-[1_1_420px] md:max-w-[640px]">
            <CardTitle title="Days off" />
            <div className="p-4">
              <DaysOff {...props} />
            </div>
          </Panel>
        </div>
      );
    if (!data.data) return <Loading />;
    return (
      <WeekColumn
        key={sel}
        {...props}
        isDefault={!open}
        saved={saved}
        onSave={save}
        onState={setState}
        picker={
          <span className="flex min-w-0 flex-wrap items-center gap-1">
            <Select<string> value={sel} options={schedules} onChange={pick} ariaLabel="Schedule" className="h-8 min-w-0 rounded-md bg-card px-2.5 text-[13px] font-semibold text-ink hover:bg-hover" />
            {open ? <MoreMenu items={[{ label: "Rename", run: () => void rename(open, saved ?? DEFAULT_AVAILABILITY(ownZone())) }, { label: "Delete", danger: true, run: () => void remove(open) }]} /> : null}
          </span>
        }
        onDaysOff={() => setDaysOff(true)}
      />
    );
  };

  return (
    <Page title="Availability" back={props.back} actions={status} flush>
      <div className="flex h-full min-h-0 flex-col overflow-y-auto">
        <div className="flex min-h-12 shrink-0 flex-wrap items-center gap-2 border-b border-line px-5 py-2">
          <Tabs<Tab>
            bare
            inline
            value={tab}
            onChange={(t) => navigate("scheduling", TAB_PATH[t])}
            tabs={[
              { value: "hours", label: "Hours" },
              { value: "calendars", label: "Calendars" },
              { value: "team", label: "Team" },
              { value: "away", label: "Away" },
            ]}
          />
          <span className="flex-1" />
          {tab === "hours" && sel === "default" && data.data ? <HealthLine session={session} ws={ws.id} version={JSON.stringify(data.data.hours)} /> : null}
        </div>
        {error || data.error ? (
          <div className="px-5 pt-3">
            <ErrorNote message={error || data.error} onRetry={!error && data.error ? data.reload : undefined} />
          </div>
        ) : null}
        <div className="min-h-0 flex-1 bg-paper">{body()}</div>
      </div>
      {daysOff ? (
        <Modal title="Days off" onClose={() => setDaysOff(false)}>
          <DaysOff {...props} />
        </Modal>
      ) : null}
    </Page>
  );
}

/** A card's title row, with room for its actions. */
function CardTitle({ title, children }: { title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-12 flex-wrap items-center gap-2 border-b border-line-light px-4 py-2">
      {typeof title === "string" ? <h2 className="text-[13px] font-semibold text-ink">{title}</h2> : title}
      <span className="flex-1" />
      {children}
    </div>
  );
}

/** "Dec 24" or "Dec 24 to Jan 1". */
const words = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const spanWords = (a: Away) => (a.from === a.to ? words(a.from) : `${words(a.from)} to ${words(a.to)}`);
const clock12 = (c: string) => new Date(`2000-01-01T${c === "24:00" ? "23:59" : c}:00`).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const rangesWords = (ranges: Range[]) => ranges.map((r) => `${clock12(r[0])} to ${clock12(r[1])}`).join(", ");

/**
 * The open schedule: the Weekly hours card (a row a day with its switch, times, add and copy) and the Days off and
 * changes card (days away and dates with other hours). Saves itself a moment after the last change.
 */
function WeekColumn({
  sb,
  session,
  ws,
  isDefault,
  saved,
  onSave,
  onState,
  picker,
  onDaysOff,
}: Pick<ViewProps, "sb" | "session" | "ws"> & {
  isDefault: boolean;
  saved: Availability | null;
  onSave: (a: Availability) => Promise<void>;
  onState: (s: SaveState) => void;
  picker: React.ReactNode;
  onDaysOff: () => void;
}) {
  const [draft, setDraft] = useState<Availability>(() => saved ?? DEFAULT_AVAILABILITY(ownZone()));
  // No hours saved yet: the starting hours on screen save themselves, so what you see is what bookings use.
  const [base, setBase] = useState(() => (saved ? JSON.stringify(saved) : ""));
  const [was, setWas] = useState(saved);
  // What this column last sent: the shared copy coming back with it isn't a change from outside.
  const [sending, setSending] = useState("");
  // Read again from outside (Days off changed the hours): start from the new hours.
  if (saved !== was) {
    setWas(saved);
    const next = saved ?? DEFAULT_AVAILABILITY(ownZone());
    if (JSON.stringify(next) !== JSON.stringify(draft) && JSON.stringify(next) !== sending) {
      setDraft(next);
      setBase(JSON.stringify(next));
    }
  }
  const [error, setError] = useState("");
  const [failed, setFailed] = useState("");
  const [dates, setDates] = useState(false);
  const away = useDaysOff({ sb, session, ws });
  const latest = useRef({ onSave, onState });
  useEffect(() => {
    latest.current = { onSave, onState };
  });
  useEffect(() => {
    const sent = JSON.stringify(draft);
    if (sent === base || sent === failed) return;
    const t = setTimeout(async () => {
      latest.current.onState("saving");
      setError("");
      setSending(sent);
      try {
        await latest.current.onSave(draft);
        setBase(sent);
        latest.current.onState("saved");
      } catch (e) {
        setFailed(sent);
        setError(errorText(e));
        latest.current.onState("failed");
      }
    }, SAVE_AFTER_MS);
    return () => clearTimeout(t);
  }, [draft, base, failed]);

  const setDay = (d: Day, ranges: Range[]) => setDraft((a) => ({ ...a, weekly: { ...a.weekly, [d]: ranges } }));
  const copyDay = (d: Day) => {
    setDraft((a) => ({ ...a, weekly: copyToAll(a.weekly, d) }));
    toast(`${DAY_NAME[d]}'s hours copied`);
  };
  const [mode, setModeRaw] = useState<"paint" | "times">(() => {
    try {
      return localStorage.getItem("claritia:hours-mode") === "paint" ? "paint" : "times";
    } catch {
      return "times";
    }
  });
  const setMode = (m: "paint" | "times") => {
    setModeRaw(m);
    try {
      localStorage.setItem("claritia:hours-mode", m);
    } catch {}
  };
  const today = new Date().toLocaleDateString("en-CA");
  // Days away (default hours only) and the dates with their own hours, or a day off set by hand, not inside one.
  const awayList = isDefault ? (away.out ?? []).filter((d) => d.to >= today).sort((a, b) => a.from.localeCompare(b.from)) : [];
  const inAway = (date: string) => awayList.some((a) => date >= a.from && date <= a.to);
  const changes = draft.overrides.filter((o) => o.date >= today && !inAway(o.date));
  const dropDate = (date: string) => setDraft((a) => ({ ...a, overrides: a.overrides.filter((o) => o.date !== date) }));
  const rows = [
    ...awayList.map((a) => ({ key: `a-${a.from}-${a.to}`, at: a.from, title: spanWords(a), line: "Away", drop: () => void away.remove(a) })),
    ...changes.map((o) => ({ key: `o-${o.date}`, at: o.date, title: words(o.date), line: o.ranges.length ? rangesWords(o.ranges) : "Away", drop: () => dropDate(o.date) })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  return (
    <div className={WELL}>
      <Panel className="min-w-0 flex-[3_1_520px]">
        <CardTitle title={picker}>
          <Segmented<"paint" | "times">
            size="sm"
            label="Edit hours"
            value={mode}
            options={[
              { value: "times", label: "Exact times" },
              { value: "paint", label: "Time grid" },
            ]}
            onChange={setMode}
          />
          <ZonePicker value={draft.tz} onChange={(tz) => setDraft((a) => ({ ...a, tz }))} />
        </CardTitle>
        {error ? (
          <div className="px-4 pt-3">
            <ErrorNote message={error} onRetry={() => setFailed("")} />
          </div>
        ) : null}
        {mode === "paint" ? (
          <div className="p-4">
            <PaintWeek weekly={draft.weekly} onChange={(weekly) => setDraft((a) => ({ ...a, weekly }))} />
          </div>
        ) : (
          <ul className="flex flex-col">
            {DAYS.map((d) => (
              <DayRow key={d} day={d} ranges={draft.weekly[d] ?? []} onChange={(r) => setDay(d, r)} onCopy={() => copyDay(d)} />
            ))}
          </ul>
        )}
      </Panel>
      <Panel className="min-w-0 flex-[2_1_300px]">
        <CardTitle title="Days off and changes">
          <MoreMenu
            label="Add a day"
            icon={<Plus size={15} />}
            items={[isDefault ? { label: "Days off", run: onDaysOff } : null, { label: "Other hours on a date", run: () => setDates(true) }]}
          />
        </CardTitle>
        {away.error ? (
          <div className="px-4 pt-3">
            <ErrorNote message={away.error} />
          </div>
        ) : null}
        {rows.length ? (
          <ul className="flex flex-col">
            {rows.map((r) => (
              <li key={r.key} className="flex items-center gap-3 border-b border-line-light px-4 py-2.5 last:border-b-0">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-[13px] font-medium text-ink">{r.title}</span>
                  <span className="text-[12.5px] text-muted">{r.line}</span>
                </span>
                <IconButton label="Delete" onClick={r.drop}>
                  <Trash size={14} />
                </IconButton>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-4 text-[13px] text-muted">No days off ahead</p>
        )}
      </Panel>
      {dates ? <DatesDialog value={draft} onClose={() => setDates(false)} onDone={(overrides) => (setDraft((a) => ({ ...a, overrides })), setDates(false))} /> : null}
    </div>
  );
}

/** One day of the week: its switch and name, its times (from and to, each removable), add hours and copy. */
function DayRow({ day, ranges, onChange, onCopy }: { day: Day; ranges: Range[]; onChange: (r: Range[]) => void; onCopy: () => void }) {
  const next = nextRange(ranges);
  const name = DAY_NAME[day];
  const on = ranges.length > 0;
  const moveFrom = (i: number, v: string) => onChange(ranges.map((x, j) => (j === i ? [v, x[1] <= v ? (CLOCKS[CLOCKS.indexOf(v) + HOUR_STEPS] ?? "24:00") : x[1]] : x)));
  return (
    <li className="flex flex-wrap items-center gap-3 border-b border-line-light px-4 py-2.5 last:border-b-0">
      <span className="flex w-[132px] shrink-0 items-center gap-2.5">
        <Toggle label={name} on={on} onChange={(v) => onChange(v ? [["09:00", "17:00"]] : [])} />
        <span className={`text-[13px] font-medium ${on ? "text-ink" : "text-faint"}`}>{name}</span>
      </span>
      <span className="flex min-w-0 flex-[1_1_300px] flex-wrap items-center gap-2">
        {on ? (
          ranges.map((r, i) => (
            <span key={i} className="inline-flex items-center gap-1">
              <ClockPick label={`${name} from`} value={r[0]} options={FROM_OPTIONS} onChange={(v) => moveFrom(i, v)} />
              <span className="text-[12px] text-faint">to</span>
              <ClockPick label={`${name} to`} value={r[1]} options={CLOCK_OPTIONS.filter((c) => c.value > r[0])} onChange={(v) => onChange(ranges.map((x, j) => (j === i ? [x[0], v] : x)))} />
              <IconButton label="Remove" className="size-7" onClick={() => onChange(ranges.filter((_, j) => j !== i))}>
                <X size={13} />
              </IconButton>
            </span>
          ))
        ) : (
          <span className="text-[13px] text-faint">Not taking meetings</span>
        )}
      </span>
      <span className="ml-auto flex items-center">
        <IconButton label="Add hours" disabled={!!on && !next} onClick={() => onChange(on ? [...ranges, next!] : [["09:00", "17:00"]])}>
          <Plus size={15} />
        </IconButton>
        <IconButton label="Copy to other days" disabled={!on} onClick={onCopy}>
          <Copy size={14} />
        </IconButton>
      </span>
    </li>
  );
}

/** Date-specific hours: other hours, or a day off, on one date. */
function DatesDialog({ value, onClose, onDone }: { value: Availability; onClose: () => void; onDone: (o: Availability["overrides"]) => void }) {
  const [draft, setDraft] = useState(value);
  return (
    <Modal
      title="Date-specific hours"
      onClose={onClose}
      wide
      footer={
        <>
          <Button variant="plain" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => onDone(draft.overrides)}>Save</Button>
        </>
      }
    >
      <Overrides value={draft} onChange={setDraft} bare />
    </Modal>
  );
}

/** Overrides kept on the hours, newest last. */
const KEEP_OVERRIDES = 200;

const dayList = (from: string, to: string) => {
  const out: string[] = [];
  const end = new Date(`${to}T12:00:00Z`).getTime();
  for (let t = new Date(`${from}T12:00:00Z`).getTime(); t <= end && out.length < 62; t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
};

/**
 * Days off: one list for booking and routing. Adding dates turns those days off in your working hours (no times on
 * any booking page) and marks you away in Routing, so new leads go to someone else.
 */
function useDaysOff({ sb, session, ws }: Pick<ViewProps, "sb" | "session" | "ws">) {
  const me = session.user.id;
  // Hours from the page's own data; only your away dates are read here.
  const mine = useMyHours(sb, ws.id, me);
  const rep = useQuery(`routing_reps:${ws.id}:me:${me}:out`, async () => ((must(await sb.from("router_reps").select("out_dates").eq("workspace_id", ws.id).eq("user_id", me).maybeSingle()) as { out_dates: Away[] } | null)?.out_dates ?? []) as Away[]);
  const ready = !!mine.data && !!rep.data;
  const today = new Date().toLocaleDateString("en-CA");

  const write = async (out: Away[], add: string[], drop: string[]) => {
    const hours = mine.data?.hours ?? DEFAULT_AVAILABILITY(ownZone());
    const keep = hours.overrides.filter((o) => !drop.includes(o.date) && !add.includes(o.date));
    const overrides = [...keep, ...add.map((date) => ({ date, ranges: [] as [string, string][] }))].sort((a, b) => a.date.localeCompare(b.date)).slice(-KEEP_OVERRIDES);
    const next = { ...hours, overrides };
    // Both lists change on screen at once, both saves go out together, and both go back if either fails.
    const was = { out: rep.data, mine: mine.data };
    rep.set(out);
    if (mine.data) mine.set({ ...mine.data, hours: next });
    try {
      await Promise.all([meetingsApi(session, ws.id, "availability", { availability: next }), routingApi(session, ws.id, "rep", { user: me, patch: { out_dates: out } })]);
    } catch (e) {
      if (was.out) rep.set(was.out);
      if (was.mine) mine.set(was.mine);
      throw e;
    }
    invalidate(`routing_reps:${ws.id}`);
  };
  const add = (from: string, to: string) => {
    const [a, b] = from <= to ? [from, to] : [to, from];
    return write([...(rep.data ?? []).filter((d) => d.to >= today), { from: a, to: b }], dayList(a, b), []);
  };
  // Only days this entry turned off come back; a day off set by hand on the hours stays.
  const remove = (d: Away) => {
    const days = dayList(d.from, d.to).filter((x) => mine.data?.hours?.overrides.some((o) => o.date === x && !o.ranges.length));
    return write((rep.data ?? []).filter((x) => x.from !== d.from || x.to !== d.to), [], days);
  };
  return { ready, out: rep.data, error: mine.error || rep.error, reload: () => (mine.reload(), rep.reload()), add, remove };
}

/** The Away tab and the Days off dialog: pick a span, add it, and the days ahead with delete. */
function DaysOff(props: Pick<ViewProps, "sb" | "session" | "ws">) {
  const days = useDaysOff(props);
  const today = new Date().toLocaleDateString("en-CA");
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (fn: () => Promise<void>) => {
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const add = async () => {
    setBusy(true);
    await run(() => days.add(from, to));
    setBusy(false);
  };
  const list = (days.out ?? []).filter((d) => d.to >= today).sort((a, b) => a.from.localeCompare(b.from));
  const listed = () => {
    if (!days.ready) return <Loading />;
    if (!list.length) return <p className="text-[13px] text-muted">No days off ahead</p>;
    return (
      <ul className="flex flex-col rounded-[10px] shadow-rest">
        {list.map((d) => (
          <li key={`${d.from}-${d.to}`} className="flex items-center gap-3 border-b border-line-light py-1.5 pr-1.5 pl-3.5 text-[13px] last:border-b-0">
            <span className="flex-1 text-ink">{spanWords(d)}</span>
            <IconButton label="Delete" onClick={() => void run(() => days.remove(d))}>
              <Trash size={14} />
            </IconButton>
          </li>
        ))}
      </ul>
    );
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-2.5">
        <span className="flex flex-col gap-1">
          <span className="text-[12px] text-muted">From</span>
          <DatePick label="From" value={from} min={today} onChange={(d) => (setFrom(d), d > to && setTo(d))} />
        </span>
        <span className="flex flex-col gap-1">
          <span className="text-[12px] text-muted">To</span>
          <DatePick label="To" value={to} min={from} onChange={setTo} />
        </span>
        <Button onClick={() => void add()} busy={busy} disabled={!from || !to}>
          Add
        </Button>
      </div>
      <ErrorNote message={error || days.error} onRetry={!error && days.error ? days.reload : undefined} />
      {listed()}
    </div>
  );
}

/** Your calendars: each account, which of its calendars count as busy, and where new bookings go. */
function Calendars({ sb, session, ws }: ViewProps) {
  // Shared with the Reconnect line and Connect a calendar, in one query with the calendars.
  const data = useMyCalendars({ sb, session, ws });
  // Back from a provider's sign-in: /scheduling/availability/calendars?connected=google or ?error=... The address's
  // own words aren't shown (a provider's text, or anything typed into the link): one plain line instead.
  const [back] = useState(() => new URLSearchParams(typeof window === "undefined" ? "" : window.location.search));
  const [error, setError] = useState(() => (back.get("error") ? "Your calendar didn't connect. Try again." : ""));
  const [going, setGoing] = useState("");
  const note = back.get("connected") ? `${providerOf(back.get("connected") as Account["provider"]).name} connected` : "";
  useEffect(() => {
    if (back.has("error") || back.has("connected")) history.replaceState(null, "", window.location.pathname);
  }, [back]);
  const act = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const connect = async (provider: string) => {
    setGoing(provider);
    let leaving = false;
    await act(async () => {
      const r = await postJson<{ url?: string }>(session, "/api/calendar/connect", { workspaceId: ws.id, provider });
      if (r.url) {
        leaving = true;
        window.location.assign(r.url);
      } else data.reload();
    });
    // On the way to the provider's sign-in, the spinner stays until the page goes.
    if (!leaving) setGoing("");
  };
  // A box or the calendar for new bookings changes on click; it goes back, with the error, if the save fails.
  const saveLists = (a: Account, lists: CalList[], id: string, patch: { busy?: boolean; write?: boolean }) =>
    act(async () => {
      const calendars = lists.map((l) => ({ id: l.calendar_id, busy: l.calendar_id === id && patch.busy !== undefined ? patch.busy : l.busy, write: patch.write ? l.calendar_id === id : l.write }));
      const next = new Map(calendars.map((c) => [c.id, c]));
      await data.mutate(
        (d) => ({ ...d, lists: d.lists.map((l) => (l.account_id === a.id && next.has(l.calendar_id) ? { ...l, busy: next.get(l.calendar_id)!.busy, write: next.get(l.calendar_id)!.write } : l)) }),
        () => postJson(session, "/api/calendar/lists", { workspaceId: ws.id, accountId: a.id, calendars }),
      );
    });

  const accounts = data.data?.accounts ?? [];
  const calendars = accounts.filter((a) => a.provider !== "zoom");
  const missing = PROVIDERS.filter((p) => !accounts.some((a) => a.provider === p.id));
  return (
    <>
      <CardTitle title="Calendars">
        {note ? (
          <Badge tone="green" dot>
            {note}
          </Badge>
        ) : null}
      </CardTitle>
      <div className="flex flex-col gap-3 p-4">
      <ErrorNote message={error || data.error} onRetry={!error && data.error ? data.reload : undefined} />
      {!data.data ? (
        <Loading />
      ) : (
        <div className="flex flex-col gap-5">
          {!calendars.length ? <p className="text-[13px] text-muted">None connected</p> : null}
          {accounts.map((a) => {
            const p = providerOf(a.provider);
            const lists = data.data!.lists.filter((l) => l.account_id === a.id);
            const writing = lists.find((l) => l.write)?.calendar_id ?? "";
            return (
              <section key={a.id} className="flex flex-col gap-2.5">
                <div className="flex items-center gap-2.5">
                  <BrandLogo domain={p.domain} name={p.name} size={16} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[13px] font-medium text-ink">{a.account_email}</span>
                    <span className="text-[12px] text-muted">{p.name}</span>
                  </span>
                  {a.status === "reconnect" ? (
                    <Button size="sm" busy={going === a.provider} disabled={!!going} onClick={() => void connect(a.provider)}>
                      Reconnect
                    </Button>
                  ) : null}
                  <MoreMenu
                    items={[
                      a.provider !== "zoom" ? { label: "Read now", run: () => void act(async () => (await postJson(session, "/api/calendar/refresh", { workspaceId: ws.id, accountId: a.id }), data.reload(), toast("Calendar read"))) } : null,
                      {
                        label: "Disconnect",
                        danger: true,
                        run: () =>
                          void act(async () => {
                            if (!(await askConfirm(`Disconnect ${a.account_email}?`, { ok: "Disconnect", danger: true }))) return;
                            await data.mutate(
                              (d) => ({ accounts: d.accounts.filter((x) => x.id !== a.id), lists: d.lists.filter((l) => l.account_id !== a.id) }),
                              () => postJson(session, "/api/calendar/disconnect", { workspaceId: ws.id, accountId: a.id }),
                            );
                            invalidate("app_counts");
                          }),
                      },
                    ]}
                  />
                </div>
                {a.provider !== "zoom" && lists.length ? (
                  <>
                    <span className="text-[12px] text-muted">Check for conflicts</span>
                    <ul className="-mt-1 flex flex-col">
                      {lists.map((l) => (
                        <li key={l.calendar_id}>
                          <button type="button" role="checkbox" aria-checked={l.busy} onClick={() => void saveLists(a, lists, l.calendar_id, { busy: !l.busy })} className="flex h-[30px] w-full min-w-0 items-center gap-2.5 text-left text-[13px] text-ink">
                            <span className={`flex size-4 shrink-0 items-center justify-center rounded-[4px] border-[1.5px] transition-colors duration-[120ms] ${l.busy ? "border-ink bg-ink text-paper" : "border-line-strong"}`}>{l.busy ? <Check size={11} /> : null}</span>
                            <span className="truncate">{l.name}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    <span className="text-[12px] text-muted">Add new bookings to</span>
                    {lists.length <= 3 && lists.every((l) => l.name.length <= 14) ? (
                      <Segmented<string> size="sm" label="Add new bookings to" value={writing} options={lists.map((l) => ({ value: l.calendar_id, label: l.name }))} onChange={(id) => void saveLists(a, lists, id, { write: true })} />
                    ) : (
                      <Select<string>
                        value={writing}
                        options={lists.map((l) => ({ value: l.calendar_id, label: l.name }))}
                        onChange={(id) => void saveLists(a, lists, id, { write: true })}
                        ariaLabel="Add new bookings to"
                        className="h-[34px] w-full rounded-md bg-card shadow-input px-2.5 text-[13px] text-ink"
                      />
                    )}
                  </>
                ) : null}
              </section>
            );
          })}
          {missing.length ? (
            <div className="flex flex-col items-start gap-2">
              {missing.map((p) => (
                <Button key={p.id} variant="ghost" size="sm" className="!border-line" busy={going === p.id} disabled={!!going} onClick={() => void connect(p.id)}>
                  <BrandLogo domain={p.domain} name={p.name} size={15} />
                  {p.id === "google" ? "Google Calendar" : p.id === "microsoft" ? "Outlook" : "Zoom"}
                </Button>
              ))}
            </div>
          ) : null}
        </div>
      )}
      </div>
    </>
  );
}

/**
 * The health line over your hours: how many 30-minute times your booking page shows in the next 7 days, read from the
 * same engine the page uses. Amber under 5, or with what's missing (a calendar to connect, hours to set), so a broken
 * calendar shows here before leads find it.
 */
function HealthLine({ session, ws, version }: { session: ViewProps["session"]; ws: string; version: string }) {
  const q = useQuery(`availability:${ws}:health:${version}`, async () => {
    try {
      const r = await postJson<{ starts: number[] }>(session, "/api/meetings/times", { workspaceId: ws, pick: true, length: 30 });
      const end = Date.now() + 7 * 86_400_000;
      return { n: r.starts.filter((t) => t < end).length, why: "" };
    } catch (e) {
      return { n: 0, why: errorText(e) };
    }
  });
  if (!q.data) return <span className="anim-shimmer mb-3 h-8 w-64 rounded-full bg-paper-deep" />;
  const low = q.data.why || q.data.n < 5;
  return (
    <div role="status" className={`mb-3 flex min-h-8 items-center gap-2 self-start rounded-sm px-3 text-[12.5px] font-medium ${low ? "bg-butter-wash text-butter" : "bg-signal-soft text-signal-text"}`}>
      <span aria-hidden="true" className={`size-1.5 rounded-full ${low ? "bg-butter" : "bg-signal"}`} />
      {q.data.why || `Your page shows ${q.data.n} open ${q.data.n === 1 ? "time" : "times"} next week`}
    </div>
  );
}
