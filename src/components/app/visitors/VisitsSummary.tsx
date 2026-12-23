"use client";

// Over the visits table (docs/visitors-plan.md, Part 9): the filters as dropdowns in the list's bar, and visits by day.

import type { Day } from "@/lib/visitors/summary";
import { Select } from "../Select";
import { Tip } from "../Tip";

/** The busiest day's bar, in px. Bars are whole pixels, so they all stand on one line. */
const TALL = 76;
/** The shortest bar for a day with a visit, so one visit still shows beside a busy day. */
const LEAST = 6;
/** A day with no visits: its place, so the days stay easy to count. */
const EMPTY = 3;
const dayWords = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
const visitWords = (n: number) => (n === 1 ? "1 visit" : `${n.toLocaleString("en-US")} visits`);

function Days({ days }: { days: Day[] }) {
  const most = Math.max(1, ...days.map((d) => d.n));
  const total = days.reduce((n, d) => n + d.n, 0);
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div role="img" aria-label={`${visitWords(total)} in the last ${days.length} days`} className="group/days flex h-[76px] min-w-0 items-stretch">
        {days.map((d) => (
          <Tip key={d.key} text={`${dayWords(d.date)}: ${visitWords(d.n)}`} className="group flex min-w-0 flex-1 items-end justify-center px-px">
            <span
              className={`w-full max-w-[56px] rounded-t-[4px] ${d.n ? "anim-grow bg-data transition-opacity duration-[var(--duration-quick)] group-hover/days:opacity-40 group-hover:opacity-100!" : "bg-data-soft"}`}
              style={{ height: d.n ? Math.max(LEAST, Math.round((d.n / most) * TALL)) : EMPTY }}
            />
          </Tip>
        ))}
      </div>
      <div className="flex justify-between text-[12px] text-muted tabular-nums">
        <span>{days[0] ? dayWords(days[0].date) : ""}</span>
        <span>Today</span>
      </div>
    </div>
  );
}

/** The chart over the table: the visits the filters keep, by day. */
export function VisitsSummary({ days }: { days: Day[] }) {
  return (
    <section aria-label="Visits by day" className="flex min-w-0 flex-col gap-2 border-b border-line px-4 py-4">
      <h2 className="text-[13px] font-medium text-muted">Visits by day</h2>
      <Days days={days} />
    </section>
  );
}

/**
 * One filter over the list, as a dropdown: everything first, then each choice with its icon and how many it keeps. The
 * button shows what's picked.
 */
export function FilterSelect<T extends string>({ label, all, value, rows, onChange }: { label: string; all: { value: T; label: string; count?: number }; value: T; rows: { value: T; label: string; count: number; icon?: React.ReactNode }[]; onChange: (v: T) => void }) {
  const on = rows.find((r) => r.value === value);
  return (
    <Select<T>
      down
      ariaLabel={`${label}: ${on?.label ?? all.label}`}
      value={value}
      onChange={onChange}
      options={[all, ...rows]}
      shown={
        on ? (
          <span className="flex items-center gap-2 leading-5">
            {on.icon}
            {on.label}
          </span>
        ) : undefined
      }
      menuWidth={200}
      className="h-8 rounded-sm bg-card px-2.5 text-[13px] font-medium text-ink shadow-chip hover:bg-hover"
    />
  );
}
