// Ad numbers as the platforms send them: money as a decimal string ("12.34") or in micros, counts as strings or
// numbers, days as YYYY-MM-DD. Safe for the browser.

import { tooMany, type StatRow, type Window } from "./types.ts";

/** Micros in one unit of money, and the digits after the point they hold. */
const MICROS = 1_000_000;
const MICRO_DIGITS = 6;
/** A seventh digit of 5 or more rounds the micros up. */
const ROUND_UP_DIGIT = 5;
/** Conversions keep four digits after the point (numeric(18, 4) in 198_ads.sql). */
const CONVERSION_SCALE = 10_000;
const DAY_MS = 86_400_000;
const DATE_CHARS = 10;

// A plain amount with an optional fraction: accepts "12.34" and "7", rejects "1e5", "-3" and "12,5".
// https://regex101.com/?regex=%5E(%5Cd%2B)(%3F%3A%5C.(%5Cd*))%3F%24&testString=12.34%0A1e5
const DECIMAL = /^(\d+)(?:\.(\d*))?$/;

// An account or campaign id of digits only: accepts "1234567890", rejects "act_123" and "".
// https://regex101.com/?regex=%5E%5Cd%7B1%2C24%7D%24&testString=1234567890%0Aact_123
const DIGITS = /^\d{1,24}$/;

export const isAccountId = (v: unknown): v is string => typeof v === "string" && DIGITS.test(v);

/** A decimal amount ("12.345678", 12.3) in micros, rounded at the seventh digit. Anything else is 0. */
export function decimalToMicros(v: unknown): number {
  const m = DECIMAL.exec(typeof v === "number" && Number.isFinite(v) ? v.toFixed(MICRO_DIGITS) : String(v ?? "").trim());
  if (!m) return 0;
  const fraction = (m[2] ?? "").padEnd(MICRO_DIGITS + 1, "0");
  const micros = Number(m[1]) * MICROS + Number(fraction.slice(0, MICRO_DIGITS));
  return Number(fraction[MICRO_DIGITS]) >= ROUND_UP_DIGIT ? micros + 1 : micros;
}

function numberOf(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "") return Number(v);
  return Number.NaN;
}

/** A whole count ("1200", 1200); anything else, or below zero, is 0. */
export function toCount(v: unknown): number {
  const n = numberOf(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** An amount with up to four digits after the point (conversions can be fractions); anything else is 0. */
export function toAmount(v: unknown): number {
  const n = numberOf(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n * CONVERSION_SCALE) / CONVERSION_SCALE : 0;
}

export const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, DATE_CHARS);

/** The last `days` days up to today (UTC), today included. */
export function windowOf(days: number, now: number = Date.now()): Window {
  return { from: isoDay(now - (days - 1) * DAY_MS), to: isoDay(now) };
}

/** The most rows ads_stats_save takes at once (198_ads.sql). */
const SAVE_MAX = 50_000;
/** An account's rows as windows of whole days that each fit in one save, together the whole window. */
export function savePieces(rows: StatRow[], w: Window): (Window & { rows: StatRow[] })[] {
  const days = [...Map.groupBy(rows, (r) => r.day)].sort(([a], [b]) => a.localeCompare(b));
  const out = [{ ...w, rows: [] as StatRow[] }];
  for (const [day, more] of days) {
    if (more.length > SAVE_MAX) throw tooMany("Too many campaigns in one day to save at once.");
    const last = out.at(-1)!;
    if (last.rows.length + more.length > SAVE_MAX) {
      last.to = isoDay(Date.parse(`${day}T00:00:00Z`) - DAY_MS);
      out.push({ from: day, to: w.to, rows: more });
    } else last.rows = last.rows.concat(more);
  }
  return out;
}

/** The window cut into pieces of at most `size` days, oldest first. */
export function windowPieces(w: Window, size: number): Window[] {
  const start = Date.parse(`${w.from}T00:00:00Z`);
  const end = Date.parse(`${w.to}T00:00:00Z`);
  const count = Math.max(0, Math.floor((end - start) / DAY_MS / size) + 1);
  return Array.from({ length: count }, (_, i) => {
    const from = start + i * size * DAY_MS;
    return { from: isoDay(from), to: isoDay(Math.min(end, from + (size - 1) * DAY_MS)) };
  });
}
