// The pictures over the visits table (docs/visitors-plan.md, Part 9): visits by day, the countries and the sources
// people come from, and a visit's pages folded so a repeat or a long visit still fits its row. Pure, so the tests
// cover it.

import type { Visit } from "./feed.ts";

export type Count = { key: string; n: number };
export type Day = { key: string; date: Date; n: number };

const DAYS = 14;
const TOP = 4;
const PAGES_SHOWN = 4;

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

/** Some visits of one kind, or how many there are of it. */
export type Tally = { day: string; country: string; source: string; named: boolean; company: boolean; ai: boolean; n: number };
export type Show = "all" | "forms" | "companies" | "ai" | "unknown";

/** One visit as a count of one, on this computer's clock. */
export const tallyOf = (v: Visit): Tally => ({ day: dayKey(new Date(v.at)), country: v.country, source: sourceKey(v), named: !!v.contact, company: !!v.company, ai: v.source === "AI", n: 1 });

/** What site_visits_counts sends (267), read with care. */
export function talliesFrom(rows: unknown): Tally[] {
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  return (Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [])
    .filter((r) => r && Number(r.n) > 0)
    .map((r) => ({ day: text(r.day), country: text(r.country), source: text(r.source), named: r.named === true, company: r.company === true, ai: r.ai === true, n: Number(r.n) }));
}

export const inShow = (s: Show, t: Tally) => (s === "forms" ? t.named : s === "companies" ? t.company : s === "ai" ? t.ai : s === "unknown" ? !t.company : true);
export const sum = (counts: { n: number }[]) => counts.reduce((n, c) => n + c.n, 0);

/**
 * The loaded visits one filter shows, and whether the server has older ones. Named visits are loaded from further back
 * than the rest, so while some are missing the list stops at `edge`, where every visit after it is loaded: it never
 * skips one. `total` is how many the filter has in all.
 */
export function upTo(visits: Visit[], total: number, edge: number): { rows: Visit[]; older: boolean } {
  if (visits.length >= total || !edge) return { rows: visits, older: false };
  return { rows: visits.filter((v) => v.last >= edge), older: true };
}

/** Visits on each of the last `days` days on this computer's clock, oldest first, with quiet days at 0. */
export function visitsByDay(visits: Pick<Tally, "day" | "n">[], now: number, days = DAYS): Day[] {
  const seen = new Map<string, number>();
  for (const v of visits) seen.set(v.day, (seen.get(v.day) ?? 0) + v.n);
  const today = new Date(now);
  return Array.from({ length: days }, (_, i) => {
    // Noon, so a clock change never skips or repeats a day.
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1 - i), 12);
    return { key: dayKey(date), date, n: seen.get(dayKey(date)) ?? 0 };
  });
}

/**
 * The most common values, biggest first and then by name; empty ones are left out. `keep` (the one picked as a
 * filter) always stays on the list, so it can be turned off again.
 */
export function topCounts(values: Count[], keep = "", max = TOP): Count[] {
  const seen = new Map<string, number>(keep ? [[keep, 0]] : []);
  for (const v of values) if (v.key) seen.set(v.key, (seen.get(v.key) ?? 0) + v.n);
  const all = [...seen].map(([key, n]) => ({ key, n })).sort((a, b) => b.n - a.n || a.key.localeCompare(b.key));
  const top = all.slice(0, max);
  const kept = all.find((c) => c.key === keep);
  return !kept || top.includes(kept) ? top : [...top.slice(0, max - 1), kept];
}

/** Where a visit came from, as one name to count and show: the site that sent it, else the kind of source. */
export const sourceKey = (v: Pick<Visit, "source" | "referrer">) => v.referrer.replace(/^www\./, "") || v.source;

/**
 * A visit's pages for one table row: the same page in a row counts once with how many times, and past `max` the rest
 * is a number. Pages that show buying (`matters`) keep their place before the others do.
 */
export function foldPages(paths: string[], matters: (path: string) => boolean, max = PAGES_SHOWN): { shown: { path: string; times: number }[]; more: number } {
  const runs: { path: string; times: number }[] = [];
  for (const path of paths) {
    const last = runs.at(-1);
    if (last?.path === path) last.times++;
    else runs.push({ path, times: 1 });
  }
  const order = runs.map((_, i) => i).sort((a, b) => Number(matters(runs[b]!.path)) - Number(matters(runs[a]!.path)) || a - b);
  const keep = new Set(order.slice(0, max));
  return { shown: runs.filter((_, i) => keep.has(i)), more: runs.length - keep.size };
}
