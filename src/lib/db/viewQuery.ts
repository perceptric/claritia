// The database kit's view model (docs/campaigns-notion-plan.md N2): one set of rows through a view's filters, sorts and
// group, in the browser. Pure, so the tests and the screens share it. Columns are the kit's (src/components/app/db/types.ts).

import type { Column } from "../../components/app/db/types";
import type { Filter, Sort, ViewConfig } from "../campaigns/shape";

export type Value = string | number | boolean | string[] | null;
export type Group<R> = { key: string | null; label: string; rows: R[] };
export type Shaped<R> = { groups: Group<R>[] };
export type ViewOpts = { search?: string; today?: string };

/** The word a filter's value takes for the person viewing. */
export const ME = "me";
export const WITHIN = ["week", "month", "overdue"] as const;
export type Within = (typeof WITHIN)[number];

const DAY_CHARS = 10;
const MONTH_CHARS = 7;
const DAY_MS = 86_400_000;
const WEEK_DAYS = 7;
const MONDAY_SHIFT = 6;
const PAD = 2;
const FIRST = -1;
const LAST = 1;

const pad = (n: number) => String(n).padStart(PAD, "0");
const utc = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y!, (m ?? 1) - 1, d ?? 1);
};
const isoOf = (ms: number) => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
/** Today in the viewer's zone, as YYYY-MM-DD. */
export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const addDays = (day: string, n: number) => isoOf(utc(day) + n * DAY_MS);
export const daysBetween = (from: string, to: string) => Math.round((utc(to) - utc(from)) / DAY_MS);
/** The Monday of a day's week. */
export const weekOf = (day: string) => addDays(day, -((new Date(utc(day)).getUTCDay() + MONDAY_SHIFT) % WEEK_DAYS));
export const dayLabel = (day: string, o: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) => new Date(utc(day)).toLocaleDateString("en-US", { ...o, timeZone: "UTC" });

const dayOfValue = (v: Value): string | null => (typeof v === "string" && v.length >= DAY_CHARS ? v.slice(0, DAY_CHARS) : null);
const isEmpty = (v: Value) => v === null || v === "" || (Array.isArray(v) && v.length === 0);
const asList = (v: Value): string[] => {
  if (Array.isArray(v)) return v;
  return isEmpty(v) ? [] : [String(v)];
};
const isDateKind = (c: Column<never>) => c.kind === "date" || c.kind === "dates";

/** A row's date span on a date column: start from get, end from getEnd (or the start). */
export function spanOf<R>(col: Column<R>, row: R): { start: string; end: string } | null {
  const start = dayOfValue(col.get(row));
  const endRaw = col.getEnd?.(row) ?? null;
  const end = endRaw ? endRaw.slice(0, DAY_CHARS) : null;
  const from = start ?? end;
  if (!from) return null;
  const to = end && end >= from ? end : from;
  return { start: from, end: to };
}

function within(day: string | null, when: string, today: string): boolean {
  if (!day) return false;
  if (when === "overdue") return day < today;
  if (when === "month") return day.slice(0, MONTH_CHARS) === today.slice(0, MONTH_CHARS);
  const monday = weekOf(today);
  return day >= monday && day < addDays(monday, WEEK_DAYS);
}

const compareTo = (v: Value, target: string): number | null => {
  if (typeof v === "number") return v - Number(target);
  const day = dayOfValue(v);
  if (day) return day < target ? FIRST : Number(day > target);
  return null;
};

/** Does one row pass one filter? Unknown columns pass. */
export function passes<R>(row: R, f: Filter, col: Column<R> | undefined, me: string | undefined, today: string): boolean {
  if (!col) return true;
  const v = col.get(row);
  const want = f.value === ME && me ? me : (f.value ?? "");
  // For a span, the date filters read its end, so a task running into this week counts.
  const day = isDateKind(col as Column<never>) ? (spanOf(col, row)?.end ?? null) : dayOfValue(v);
  const target = f.value === "today" ? today : want;
  const rules: Record<Filter["op"], () => boolean> = {
    is: () => asList(v).includes(want),
    not: () => !asList(v).includes(want),
    contains: () => asList(v).some((x) => x.toLowerCase().includes(want.toLowerCase())),
    // value "false" reads as "is not empty".
    empty: () => (f.value === "false" ? !isEmpty(v) : isEmpty(v)),
    within: () => within(day, want, today),
    before: () => (compareTo(day ?? v, target) ?? 0) < 0,
    after: () => (compareTo(day ?? v, target) ?? 0) > 0,
  };
  return rules[f.op]?.() ?? true;
}

/** Where a value sits on its column: an option's place for status and select, a person's for person. */
function orderOf<R>(col: Column<R>, v: Value): number | string | boolean | null {
  if (isEmpty(v)) return null;
  if (col.options && (col.kind === "status" || col.kind === "select")) {
    const at = col.options.findIndex((o) => o.value === v);
    return at === FIRST ? col.options.length : at;
  }
  if (Array.isArray(v)) return v.join(",").toLowerCase();
  if (col.kind === "person" && col.people) return col.people.find((p) => p.id === v)?.label.toLowerCase() ?? String(v);
  return typeof v === "string" ? v.toLowerCase() : v;
}

function compareValues(a: number | string | boolean | null, b: number | string | boolean | null): number {
  // Empty values go last whichever way the sort runs; the caller flips only the rest.
  if (a === null || b === null) return 0;
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" || typeof b === "boolean") return Number(a) - Number(b);
  return String(a).localeCompare(String(b));
}

/** Rows in the order of the sorts, the given order breaking ties. */
export function sortRows<R>(rows: R[], sorts: Sort[], columns: Column<R>[]): R[] {
  const keyed = sorts.map((s) => ({ s, col: columns.find((c) => c.key === s.field) })).filter((x): x is { s: Sort; col: Column<R> } => !!x.col);
  if (!keyed.length) return rows;
  return rows
    .map((row, i) => ({ row, i, vals: keyed.map(({ col }) => orderOf(col, col.get(row))) }))
    .sort((x, y) => {
      const diff = keyed.reduce((acc, { s }, k) => {
        if (acc !== 0) return acc;
        const a = x.vals[k]!;
        const b = y.vals[k]!;
        if (a === null && b === null) return 0;
        if (a === null) return LAST;
        if (b === null) return FIRST;
        return s.dir === "desc" ? -compareValues(a, b) : compareValues(a, b);
      }, 0);
      return diff || x.i - y.i;
    })
    .map((x) => x.row);
}

/** Text a search looks through: titles, text and the labels of picked options and people. */
function searchText<R>(row: R, columns: Column<R>[]): string {
  return columns
    .flatMap((c) => {
      const v = asList(c.get(row));
      if (c.options) return v.map((x) => c.options!.find((o) => o.value === x)?.label ?? x);
      if (c.people) return v.map((x) => c.people!.find((p) => p.id === x)?.label ?? x);
      return c.kind === "title" || c.kind === "text" || c.kind === "link" ? v : [];
    })
    .join(" ")
    .toLowerCase();
}

const noneLabel = (col: Column<never>) => `No ${col.label.toLowerCase()}`;

/** Rows into groups by one column. Status and select follow the column's options (each shown, even empty); dates by week. */
export function groupRows<R>(rows: R[], col: Column<R> | undefined): Group<R>[] {
  if (!col) return [{ key: null, label: "", rows }];
  const keysOf = (row: R): string[] => {
    if (isDateKind(col as Column<never>)) {
      const span = spanOf(col, row);
      return span ? [weekOf(span.start)] : [];
    }
    const v = col.get(row);
    if (typeof v === "boolean") return [String(v)];
    return asList(v);
  };
  const buckets = rows.reduce((m, row) => {
    const keys = keysOf(row);
    (keys.length ? keys : [""]).forEach((k) => m.set(k, [...(m.get(k) ?? []), row]));
    return m;
  }, new Map<string, R[]>());
  const none: Group<R>[] = buckets.has("") ? [{ key: null, label: noneLabel(col as Column<never>), rows: buckets.get("")! }] : [];
  const fixed = col.options && (col.kind === "status" || col.kind === "select" || col.kind === "multi") ? col.options.map((o) => ({ key: o.value, label: o.label })) : [];
  const people = col.kind === "person" && col.people ? col.people.map((p) => ({ key: p.id, label: p.label })) : [];
  const known = [...fixed, ...people];
  const knownKeys = new Set(known.map((k) => k.key));
  const labelOf = (k: string) => {
    if (isDateKind(col as Column<never>)) return `Week of ${dayLabel(k)}`;
    if (col.kind === "checkbox") return k === "true" ? col.label : `Not ${col.label.toLowerCase()}`;
    return k;
  };
  const rest = [...buckets.keys()]
    .filter((k) => k !== "" && !knownKeys.has(k))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .map((k) => ({ key: k, label: labelOf(k) }));
  // People with no rows are left out; options always show, so a board has every column.
  const shownPeople = people.filter((p) => buckets.has(p.key));
  const named: Group<R>[] = [...fixed, ...shownPeople, ...rest].map((k) => ({ key: k.key, label: k.label, rows: buckets.get(k.key) ?? [] }));
  return [...named, ...none];
}

/** A view of rows: filters (all must pass), the search, the sorts, then the group. */
export function applyView<R>(rows: R[], columns: Column<R>[], config: ViewConfig, me?: string, opts: ViewOpts = {}): Shaped<R> {
  const today = opts.today ?? todayIso();
  const byKey = new Map(columns.map((c) => [c.key, c]));
  const words = (opts.search ?? "").trim().toLowerCase();
  const kept = rows.filter((row) => (config.filters ?? []).every((f) => passes(row, f, byKey.get(f.field), me, today))).filter((row) => !words || searchText(row, columns).includes(words));
  const sorted = sortRows(kept, config.sort ?? [], columns);
  return { groups: groupRows(sorted, config.group ? byKey.get(config.group) : undefined) };
}

const CHOICE_OPS: Filter["op"][] = ["is", "not", "empty"];
const DATE_OPS: Filter["op"][] = ["within", "before", "after", "empty"];
const OPS: Partial<Record<Column<never>["kind"], Filter["op"][]>> = {
  status: CHOICE_OPS,
  select: CHOICE_OPS,
  person: CHOICE_OPS,
  multi: CHOICE_OPS,
  date: DATE_OPS,
  dates: DATE_OPS,
  number: ["is", "not", "before", "after", "empty"],
  checkbox: ["is"],
};
/** The filter rules a column offers, by its kind. */
export const opsFor = (kind: Column<never>["kind"]): Filter["op"][] => OPS[kind] ?? ["contains", "is", "not", "empty"];

/** Columns a view can group by. */
export const groupable = (kind: Column<never>["kind"]) => ["status", "select", "multi", "person", "date", "dates", "checkbox"].includes(kind);
