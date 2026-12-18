"use client";

// The database kit's calendar: a month of days, each row on its date (a span on every day it covers), Previous and
// Next month, and chips dragged to another day to move the date (a span keeps its length).

import { DndContext, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { useState } from "react";
import { ChevronRight } from "../../Icons";
import { monthCells } from "../DatePick";
import { Button, IconButton } from "../ui";
import { addDays, dayLabel, daysBetween, spanOf, todayIso } from "@/lib/db/viewQuery";
import type { Column } from "./types";

const MONTH_CHARS = 7;
/** Where the day of the month starts in YYYY-MM-DD. */
const DAY_AT = 8;
const WEEK_DAYS = 7;
const DRAG_PX = 4;
const ICON = 14;
/** Chips a day shows before "+ more". */
const PER_DAY = 3;
const MID_MONTH = "-15";
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY = "day:";
const SPLIT = "::";

/** A month moved by n months, as YYYY-MM. */
function shiftMonth(ym: string, n: number): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1 + n, 1)).toISOString().slice(0, MONTH_CHARS);
}

function Chip<R extends { id: string }>({ id, row, title, movable, onOpen }: { id: string; row: R; title: string; movable: boolean; onOpen: (row: R) => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id, disabled: !movable });
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      onClick={() => onOpen(row)}
      title={title}
      style={{ transform: CSS.Translate.toString(transform) }}
      className={`block w-full min-w-0 truncate rounded-sm bg-paper-deep px-1.5 py-0.5 text-left text-[12px] font-medium text-ink shadow-chip hover:bg-hover ${movable ? "touch-none" : ""} ${isDragging ? "relative z-10 opacity-80 shadow-float" : ""}`}
    >
      {title}
    </button>
  );
}

function Day({ day, inMonth, today, children }: { day: string; inMonth: boolean; today: boolean; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `${DAY}${day}` });
  return (
    <div ref={setNodeRef} className={`flex min-h-28 min-w-0 flex-col gap-1 border-t border-l border-line-light p-1.5 ${isOver ? "bg-hover" : ""} ${inMonth ? "" : "bg-paper"}`}>
      <span className={`inline-flex size-6 items-center justify-center self-end rounded-full text-[12px] tabular-nums ${today ? "bg-ink font-semibold text-paper" : "text-muted"}`}>{Number(day.slice(DAY_AT))}</span>
      {children}
    </div>
  );
}

export type DbCalendarProps<R extends { id: string }> = {
  rows: R[];
  dateCol: Column<R>;
  titleCol: Column<R> | undefined;
  onOpen: (row: R) => void;
};

export function DbCalendar<R extends { id: string }>({ rows, dateCol, titleCol, onOpen }: DbCalendarProps<R>) {
  const today = todayIso();
  const [month, setMonth] = useState(today.slice(0, MONTH_CHARS));
  const [open, setOpen] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: DRAG_PX } }), useSensor(KeyboardSensor));
  const movable = !!dateCol.set;
  const lead = monthCells(month);
  const days = lead.map((d, i) => d ?? addDays(lead.find(Boolean)!, i - lead.findIndex(Boolean)));
  const tail = (WEEK_DAYS - (days.length % WEEK_DAYS)) % WEEK_DAYS;
  const grid = [...days, ...Array.from({ length: tail }, (_, i) => addDays(days.at(-1)!, i + 1))];
  const spans = rows.map((r) => ({ row: r, span: spanOf(dateCol, r) })).filter((x) => x.span);
  const on = (d: string) => spans.filter((x) => x.span!.start <= d && d <= x.span!.end);
  const titleOf = (r: R) => (titleCol ? String(titleCol.get(r) ?? "") : r.id);

  const onEnd = ({ active, over }: DragEndEvent) => {
    if (!over || !dateCol.set) return;
    const [from, rowId] = String(active.id).split(SPLIT);
    const to = String(over.id).slice(DAY.length);
    const hit = spans.find((x) => x.row.id === rowId);
    if (!hit || !from || from === to) return;
    const shift = daysBetween(from, to);
    dateCol.set(hit.row, addDays(hit.span!.start, shift));
    if (dateCol.setEnd && hit.span!.end !== hit.span!.start) dateCol.setEnd(hit.row, addDays(hit.span!.end, shift));
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="text-[15px] font-medium text-ink">{dayLabel(`${month}${MID_MONTH}`, { month: "long", year: "numeric" })}</span>
        <span className="flex items-center gap-0.5">
          <IconButton label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))} className="size-7">
            <ChevronRight size={ICON} className="rotate-180" />
          </IconButton>
          <IconButton label="Next month" onClick={() => setMonth(shiftMonth(month, 1))} className="size-7">
            <ChevronRight size={ICON} />
          </IconButton>
        </span>
        <Button variant="ghost" size="sm" icon={false} onClick={() => setMonth(today.slice(0, MONTH_CHARS))}>
          Today
        </Button>
      </div>
      <DndContext sensors={sensors} onDragEnd={onEnd}>
        <div className="overflow-hidden rounded-xl bg-card shadow-rest">
          <div className="grid grid-cols-7">
            {WEEKDAYS.map((w) => (
              <span key={w} className="px-2 py-1.5 text-right text-[12px] text-muted">
                {w}
              </span>
            ))}
            {grid.map((d) => {
              const here = on(d);
              const all = open === d;
              const shown = all ? here : here.slice(0, PER_DAY);
              return (
                <Day key={d} day={d} inMonth={d.slice(0, MONTH_CHARS) === month} today={d === today}>
                  {shown.map((x) => (
                    <Chip key={x.row.id} id={`${d}${SPLIT}${x.row.id}`} row={x.row} title={titleOf(x.row)} movable={movable} onOpen={onOpen} />
                  ))}
                  {here.length > PER_DAY ? (
                    <button type="button" onClick={() => setOpen(all ? null : d)} className="rounded-sm px-1.5 text-left text-[12px] text-muted hover:bg-hover hover:text-ink">
                      {all ? "Less" : `${here.length - PER_DAY} more`}
                    </button>
                  ) : null}
                </Day>
              );
            })}
          </div>
        </div>
      </DndContext>
    </div>
  );
}
