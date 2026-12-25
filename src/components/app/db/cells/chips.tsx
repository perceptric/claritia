"use client";

// How a value looks when it isn't being edited: option chips, a person with their avatar (Tia with her face), dates,
// numbers. Shared by the table's cells, the board's cards and the pickers' menus.

import { Check } from "../../../Icons";
import { AiAvatar } from "../../Ai";
import { PersonAvatar } from "../../people";
import { Badge } from "../../ui";
import { dayLabel, spanOf } from "@/lib/db/viewQuery";
import type { Column, Option, Person } from "../types";

const AVATAR = 20;

export function OptionChip({ option }: { option: Option }) {
  return (
    <Badge tone={option.tone ?? "gray"}>
      {option.icon}
      {option.label}
    </Badge>
  );
}

/** A person's avatar, or Tia's face. */
export function PersonFace({ person, size = AVATAR }: { person: Person; size?: number }) {
  return person.tia ? <AiAvatar size={size} /> : <PersonAvatar photo={person.photo} label={person.label} size={size} />;
}

export function PersonChip({ person, size = AVATAR }: { person: Person; size?: number }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-[13px] text-ink">
      <PersonFace person={person} size={size} />
      <span className="min-w-0 truncate" title={person.label}>
        {person.label}
      </span>
    </span>
  );
}

const yearOf = (d: string) => d.slice(0, "yyyy".length);
const shortDay = (d: string, thisYear: string) => (yearOf(d) === thisYear ? dayLabel(d) : dayLabel(d, { month: "short", day: "numeric", year: "numeric" }));

/** A date, or a span as "Dec 14 → Dec 18". */
export function DateText<R>({ col, row }: { col: Column<R>; row: R }) {
  const span = spanOf(col, row);
  if (!span) return null;
  const thisYear = String(new Date().getFullYear());
  return (
    <span className="whitespace-nowrap tabular-nums">
      {shortDay(span.start, thisYear)}
      {span.end !== span.start ? ` → ${shortDay(span.end, thisYear)}` : ""}
    </span>
  );
}

const asList = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.map(String);
  return v === null || v === undefined || v === "" ? [] : [String(v)];
};

/** A value as it reads, by its column's kind. Nothing for an empty value. */
export function ValueView<R>({ col, row }: { col: Column<R>; row: R }) {
  if (col.render) return <>{col.render(row)}</>;
  const v = col.get(row);
  if (col.kind === "date" || col.kind === "dates") return <DateText col={col} row={row} />;
  if (col.kind === "checkbox") return v ? <Check size={14} className="text-ink" /> : null;
  if (col.options) {
    const picked = asList(v)
      .map((x) => col.options!.find((o) => o.value === x))
      .filter((o): o is Option => !!o);
    return (
      <span className="inline-flex min-w-0 flex-wrap gap-1">
        {picked.map((o) => (
          <OptionChip key={o.value} option={o} />
        ))}
      </span>
    );
  }
  if (col.kind === "person") {
    const p = col.people?.find((x) => x.id === v);
    return p ? <PersonChip person={p} /> : null;
  }
  if (col.kind === "number") return <span className="tabular-nums">{typeof v === "number" ? v.toLocaleString("en-US") : null}</span>;
  const text = asList(v).join(", ");
  return text ? (
    <span className="block min-w-0 truncate" title={text}>
      {text}
    </span>
  ) : null;
}

/** A group's heading: its option chip, its person, or its words. */
export function GroupLabel<R>({ col, groupKey, label }: { col: Column<R> | undefined; groupKey: string | null; label: string }) {
  const option = col?.options?.find((o) => o.value === groupKey);
  if (option) return <OptionChip option={option} />;
  const person = col?.kind === "person" ? col.people?.find((p) => p.id === groupKey) : undefined;
  if (person) return <PersonChip person={person} />;
  return <span className="text-[13px] font-medium break-words text-ink">{label}</span>;
}
