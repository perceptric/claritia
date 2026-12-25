"use client";

// The row over a calendar, the same on Social › Calendar and on a campaign: back and forward, the days shown, Today,
// what the page adds, and the view.

import { addDays, monthDays, monthOf, weekDays, weekStart } from "@/lib/social/shape";
import { AlignLeft, CalendarIcon, ChevronLeft, ChevronRight, Columns } from "../../Icons";
import { Button, IconButton, Segmented } from "../ui";

export type View = "month" | "week" | "list";
export const VIEWS = [
  { value: "month" as const, label: "Month", icon: <CalendarIcon /> },
  { value: "week" as const, label: "Week", icon: <Columns /> },
  { value: "list" as const, label: "List", icon: <AlignLeft /> },
];
/** Below this the month is dots and the picked day, as on a phone. */
export const NARROW = 640;
const WEEK = 7;

/** The days a view shows around a date. */
export function daysOf(view: View, date: Date): Date[] {
  if (view === "week") return weekDays(weekStart(date));
  return view === "list" ? monthDays(date).filter((d) => d.getMonth() === date.getMonth()) : monthDays(date);
}
/** The date a step back or forward lands on: a week on, or the month's first day (today in this month). */
export function stepTo(view: View, date: Date, n: number): Date {
  if (view === "week") return addDays(date, n * WEEK);
  const first = monthOf(date, n);
  const now = new Date();
  return first.getMonth() === now.getMonth() && first.getFullYear() === now.getFullYear() ? now : first;
}
/** "Dec 28 to Jan 10". */
export const spanTitle = (days: Date[]) => [days[0]!, days.at(-1)!].map((d) => d.toLocaleDateString([], { month: "short", day: "numeric" })).join(" to ");
export const titleOf = (view: View, date: Date, days: Date[]) => (view === "week" ? spanTitle(days) : date.toLocaleDateString([], { month: "long", year: "numeric" }));

export function CalendarBar<V extends string>({ title, unit, step, today, view, views, setView, tight = false, children }: { title: string; /** What a step moves by; left out, the days don't move. */ unit?: "week" | "month"; step: (n: number) => void; today: () => void; view: V; views: { value: V; label: string; icon: React.ReactNode }[]; setView: (v: V) => void; tight?: boolean; children?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-line px-3 py-2 md:px-5">
      {unit ? (
        <>
          <IconButton label={`Previous ${unit}`} onClick={() => step(-1)}>
            <ChevronLeft size={16} />
          </IconButton>
          <IconButton label={`Next ${unit}`} onClick={() => step(1)}>
            <ChevronRight size={16} />
          </IconButton>
        </>
      ) : null}
      <h2 aria-live="polite" className="mr-1 text-[16px] font-bold tracking-[-0.018em] text-ink tabular-nums">
        {title}
      </h2>
      {unit ? (
        <Button size="sm" variant="ghost" icon={tight ? false : <CalendarIcon size={13} />} onClick={today}>
          Today
        </Button>
      ) : null}
      <span className="flex-1" />
      {children}
      <Segmented size="sm" label="View" value={view} onChange={setView} options={views} />
    </div>
  );
}
