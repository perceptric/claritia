// Readers of a newsletter (docs/transactional-newsletter-v4-plan.md K7, K8; supabase/migrations/201): their status in
// words and tones, their stars by the same rules as reader_stars in the database, and the narrowing a post can carry
// (tags, segments, stars) as the publish route reads it.

import { isUuid } from "../uuid.ts";
import type { ReaderStatus } from "../emails/segmentSql.ts";

export type { ReaderStatus };
export type StatusFilter = "active" | ReaderStatus | "paid" | "all";
export type Tone = "gray" | "green" | "amber" | "red" | "sky";

export const STATUS_WORDS: Record<ReaderStatus, string> = {
  subscribed: "Subscribed",
  cold: "Cold",
  pending: "Waiting to confirm",
  unsubscribed: "Unsubscribed",
  bounced: "Bounced",
  complained: "Complained",
  blocked: "Blocked",
};

export const STATUS_TONE: Record<ReaderStatus, Tone> = {
  subscribed: "green",
  cold: "sky",
  pending: "amber",
  unsubscribed: "gray",
  bounced: "red",
  complained: "red",
  blocked: "red",
};

export const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "active", label: "Subscribed and cold" },
  { value: "subscribed", label: "Subscribed" },
  { value: "cold", label: "Cold" },
  { value: "pending", label: "Waiting to confirm" },
  { value: "paid", label: "Paid" },
  { value: "unsubscribed", label: "Unsubscribed" },
  { value: "bounced", label: "Bounced" },
  { value: "complained", label: "Complained" },
  { value: "blocked", label: "Blocked" },
  { value: "all", label: "Everyone" },
];

const DAY_MS = 86_400_000;
const MONTH_DAYS = 30;
const QUARTER_DAYS = 90;
const HALF_YEAR_DAYS = 182;
const NINE_MONTH_DAYS = 273;
const FIVE_STARS = 5;
const FOUR_STARS = 4;
const THREE_STARS = 3;
const TWO_STARS = 2;
/** Within this many days of the last open or click, this many stars. */
const STAR_DAYS: { days: number; stars: number }[] = [
  { days: MONTH_DAYS, stars: FIVE_STARS },
  { days: QUARTER_DAYS, stars: FOUR_STARS },
  { days: HALF_YEAR_DAYS, stars: THREE_STARS },
  { days: NINE_MONTH_DAYS, stars: TWO_STARS },
];
const NEW_READER_DAYS = 60;
const NEW_READER_STARS = 3;
const PAID_STARS = 5;
const LOW_STARS = 1;

/**
 * Stars from the last open or click, when they joined and whether they pay (K8): 5 within 30 days or paid, 4 within
 * 90, 3 within 6 months, 2 within 9, else 1. Someone who joined under 60 days ago and hasn't opened yet gets 3.
 */
export function starsOf(last: string | null, joined: string, paid: boolean, now = Date.now()): number {
  if (paid) return PAID_STARS;
  const ago = (iso: string) => (now - Date.parse(iso)) / DAY_MS;
  if (last) return STAR_DAYS.find((s) => ago(last) <= s.days)?.stars ?? LOW_STARS;
  return ago(joined) < NEW_READER_DAYS ? NEW_READER_STARS : LOW_STARS;
}

export const MAX_STARS = 5;

export type ReaderFilter = { tags: string[]; segments: string[]; stars_min: number; stars_max: number };
export const noFilter = (): ReaderFilter => ({ tags: [], segments: [], stars_min: 1, stars_max: MAX_STARS });
const MAX_PICKS = 20;

const ids = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && isUuid(x)))].slice(0, MAX_PICKS) : []);
const star = (v: unknown, d: number) => (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= MAX_STARS ? v : d);

/** A post's narrowing from a request body, or the words to show when it can't go. */
export function readReaderFilter(v: unknown): ReaderFilter | { error: string } {
  if (v === undefined || v === null) return noFilter();
  if (typeof v !== "object") return { error: "Check who gets it." };
  const f = v as Record<string, unknown>;
  const r = { tags: ids(f.tags), segments: ids(f.segments), stars_min: star(f.stars_min, 1), stars_max: star(f.stars_max, MAX_STARS) };
  if (r.stars_min > r.stars_max) return { error: "Check the stars." };
  return r;
}

export const narrows = (f: ReaderFilter) => f.tags.length > 0 || f.segments.length > 0 || f.stars_min > 1 || f.stars_max < MAX_STARS;
