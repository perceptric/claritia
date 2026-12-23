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

/** Visits on each of the last `days` days on this computer's clock, oldest first, with quiet days at 0. */
export function visitsByDay(visits: Pick<Visit, "at">[], now: number, days = DAYS): Day[] {
  const seen = new Map<string, number>();
  for (const v of visits) {
    const k = dayKey(new Date(v.at));
    seen.set(k, (seen.get(k) ?? 0) + 1);
  }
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
export function topCounts(values: string[], keep = "", max = TOP): Count[] {
  const seen = new Map<string, number>(keep ? [[keep, 0]] : []);
  for (const v of values) if (v) seen.set(v, (seen.get(v) ?? 0) + 1);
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
