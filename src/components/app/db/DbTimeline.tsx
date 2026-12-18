"use client";

// The database kit's timeline: a bar for each row from its start to its end (or due day), laid on weeks, with a line
// for today. The names stay on the left while the weeks scroll; it opens scrolled to today.

import { useLayoutEffect, useMemo, useRef } from "react";
import { addDays, dayLabel, daysBetween, spanOf, todayIso, weekOf, type Group } from "@/lib/db/viewQuery";
import { GroupLabel } from "./cells/chips";
import type { Column } from "./types";

const DAY_W = 18;
const WEEK_DAYS = 7;
const WEEK_W = DAY_W * WEEK_DAYS;
const LABEL_W = 220;
const ROW_H = 36;
/** Weeks shown before the first bar and after the last. */
const LEAD_WEEKS = 1;
const TAIL_WEEKS = 3;
/** Today sits a third of the way in when the timeline opens. */
const TODAY_AT = 3;
const MONTH_CHARS = 7;
const HALF = 2;

type Bar = { start: string; end: string };

export type DbTimelineProps<R extends { id: string }> = {
  groups: Group<R>[];
  grouped: boolean;
  groupCol: Column<R> | undefined;
  dateCol: Column<R>;
  titleCol: Column<R> | undefined;
  onOpen: (row: R) => void;
};

export function DbTimeline<R extends { id: string }>({ groups, grouped, groupCol, dateCol, titleCol, onOpen }: DbTimelineProps<R>) {
  const scroller = useRef<HTMLDivElement>(null);
  const today = todayIso();
  const spans = useMemo(() => new Map(groups.flatMap((g) => g.rows).map((r) => [r.id, spanOf(dateCol, r)] as const)), [groups, dateCol]);
  const known = [...spans.values()].filter((s): s is Bar => !!s);
  const first = known.reduce((m, s) => (s.start < m ? s.start : m), today);
  const last = known.reduce((m, s) => (s.end > m ? s.end : m), today);
  const from = addDays(weekOf(first), -LEAD_WEEKS * WEEK_DAYS);
  const weeks = Math.ceil((daysBetween(from, weekOf(last)) + WEEK_DAYS) / WEEK_DAYS) + TAIL_WEEKS;
  const width = weeks * WEEK_W;
  const x = (day: string) => daysBetween(from, day) * DAY_W;
  const todayX = x(today);
  const weekStarts = Array.from({ length: weeks }, (_, i) => addDays(from, i * WEEK_DAYS));

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = Math.max(0, todayX - (el.clientWidth - LABEL_W) / TODAY_AT);
    // Only on opening: later changes keep where the person scrolled to.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const titleOf = (r: R) => (titleCol ? String(titleCol.get(r) ?? "") : r.id);
  const shown = groups.filter((g) => !grouped || g.rows.length);

  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-auto rounded-xl bg-card shadow-rest">
      <div className="relative" style={{ width: LABEL_W + width }}>
        <div className="sticky top-0 z-[3] flex h-9 border-b border-line-strong bg-card">
          <div className="sticky left-0 z-[1] shrink-0 bg-card" style={{ width: LABEL_W }} />
          {weekStarts.map((w, i) => (
            <div key={w} className="flex shrink-0 items-center border-l border-line-light px-2 text-[12px] whitespace-nowrap text-muted tabular-nums" style={{ width: WEEK_W }}>
              {i === 0 || w.slice(0, MONTH_CHARS) !== weekStarts[i - 1]!.slice(0, MONTH_CHARS) ? <span className="mr-1 font-medium text-ink">{dayLabel(w, { month: "short" })}</span> : null}
              {dayLabel(w, { day: "numeric" })}
            </div>
          ))}
        </div>
        <div className="relative">
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 z-[2] w-px bg-ink" style={{ left: LABEL_W + todayX + DAY_W / HALF }} />
          {weekStarts.map((w, i) => (
            <div key={w} aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px bg-line-light" style={{ left: LABEL_W + i * WEEK_W }} />
          ))}
          {shown.map((g) => (
            <div key={g.key ?? "none"}>
              {grouped ? (
                <div className="flex h-9 items-center border-b border-line-light bg-card">
                  <span className="sticky left-0 flex min-w-0 items-center gap-2 bg-card px-3">
                    <GroupLabel col={groupCol} groupKey={g.key} label={g.label} />
                    <span className="text-[12px] text-muted tabular-nums">{g.rows.length}</span>
                  </span>
                </div>
              ) : null}
              {g.rows.map((r) => {
                const span = spans.get(r.id);
                const title = titleOf(r);
                return (
                  <div key={r.id} className="relative flex border-b border-line-light" style={{ height: ROW_H }}>
                    <button type="button" onClick={() => onOpen(r)} title={title} className="sticky left-0 z-[1] shrink-0 truncate border-r border-line-light bg-card px-3 text-left text-[13px] text-ink hover:bg-hover" style={{ width: LABEL_W }}>
                      {title}
                    </button>
                    {span ? (
                      <button
                        type="button"
                        onClick={() => onOpen(r)}
                        title={`${title}: ${dayLabel(span.start)} → ${dayLabel(span.end)}`}
                        className="press absolute top-1.5 bottom-1.5 min-w-0 truncate rounded-sm bg-paper-deep px-2 text-left text-[12.5px] font-medium text-ink shadow-chip hover:bg-hover"
                        style={{ left: LABEL_W + x(span.start), width: (daysBetween(span.start, span.end) + 1) * DAY_W }}
                      >
                        {title}
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
