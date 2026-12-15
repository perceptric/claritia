// A/B tests and each reader's time zone on posts (docs/transactional-newsletter-v4-plan.md K4 and K6, docs/v4-kc.md):
// the rules the Publish step shows and the publish API reads, kept in step with post_send (207_post_tests_zones.sql).

import { isUuid } from "../uuid.ts";

export type TestKind = "subject" | "content";
const KINDS: TestKind[] = ["subject", "content"];
export type PostTestAsk = { kind: TestKind; minutes: number; subjects: string[]; contentEmail: string | null };

const STEP_MINUTES = 30;
const STEPS = 8;
const MINUTES_PER_HOUR = 60;
/** 30 minutes to 4 hours in 30-minute steps. */
export const TEST_MINUTES: readonly number[] = Array.from({ length: STEPS }, (_, i) => (i + 1) * STEP_MINUTES);
export const DEFAULT_TEST_MINUTES = STEPS * STEP_MINUTES;
export const MIN_VERSIONS = 2;
export const MAX_VERSIONS = 5;
const STARTER_VERSIONS = 4;
const TITLE_MAX = 300;
const SHARE_TWO = 15;
const SHARE_MORE = 10;
const PERCENT = 100;
/** Kit's suggested readers per number of versions: 2 → 500, 3 → 750, 4 → 1,000, 5 → 1,250. */
const SUGGESTED_BASE = 500;
const SUGGESTED_STEP = 250;
/** The local time must be this far ahead in the newsletter's zone, so every zone from UTC+14 to UTC−12 is ahead. */
export const LOCAL_AHEAD_HOURS = 30;
const HOUR_MS = 3_600_000;
const WALL_LENGTH = 16;

/** Each version's share of readers, in percent: 15 with 2 versions, 10 with 3 to 5. */
export const testShare = (versions: number): number => (versions <= MIN_VERSIONS ? SHARE_TWO : SHARE_MORE);

/** The audience under which the test still runs with a warning (Kit's numbers). */
export const suggestedAudience = (versions: number): number => SUGGESTED_BASE + (Math.min(MAX_VERSIONS, Math.max(MIN_VERSIONS, versions)) - MIN_VERSIONS) * SUGGESTED_STEP;

/** How many readers each version reaches, as post_send splits them. */
export const perVersion = (readers: number, versions: number): number => Math.floor((readers * testShare(versions)) / PERCENT);

/** The most titles a plan can test (post_test_max): Free 2, Starter 4, Pro and up 5. */
const PLAN_SUBJECTS: Record<string, number> = { starter: STARTER_VERSIONS, pro: MAX_VERSIONS, team: MAX_VERSIONS, business: MAX_VERSIONS };
export const maxSubjects = (plan: string | null | undefined): number => PLAN_SUBJECTS[plan ?? ""] ?? MIN_VERSIONS;

/** "30 minutes", "1 hour", "2½ hours". */
export function minutesWords(m: number): string {
  if (m < MINUTES_PER_HOUR) return `${m} minutes`;
  const h = Math.floor(m / MINUTES_PER_HOUR);
  const half = m % MINUTES_PER_HOUR ? "½" : "";
  return `${h}${half} ${h === 1 && !half ? "hour" : "hours"}`;
}

const cleanTitles = (v: unknown): string[] =>
  (Array.isArray(v) ? v : [])
    .filter((x): x is string => typeof x === "string")
    .map((x) => x.trim().slice(0, TITLE_MAX))
    .filter(Boolean);

/** The test in a publish request (body.test), or the words to show when it can't go. Null when there's no test. */
export function readPostTest(raw: unknown): PostTestAsk | null | { error: string } {
  if (raw === null || raw === undefined || raw === false) return null;
  if (typeof raw !== "object") return { error: "Check the test." };
  const b = raw as Record<string, unknown>;
  const kind = KINDS.find((k) => k === b.kind);
  if (!kind) return { error: "Test the subject or the content." };
  const minutes = typeof b.minutes === "number" && (TEST_MINUTES as readonly number[]).includes(b.minutes) ? b.minutes : null;
  if (minutes === null) return { error: "Pick a test time of 30 minutes to 4 hours." };
  if (kind === "content") {
    const contentEmail = typeof b.contentEmail === "string" && isUuid(b.contentEmail) ? b.contentEmail : null;
    if (!contentEmail) return { error: "Write version B first." };
    return { kind, minutes, subjects: [], contentEmail };
  }
  const subjects = cleanTitles(b.subjects);
  if (subjects.length + 1 < MIN_VERSIONS) return { error: "Add a second title." };
  if (subjects.length + 1 > MAX_VERSIONS) return { error: "Test up to 5 titles." };
  return { kind, minutes, subjects, contentEmail: null };
}

/** The wall time in a request ("2026-12-20T09:00"), or null. */
export function readLocalTime(v: unknown): string | null {
  if (typeof v !== "string") return null;
  // A day and a time with no zone: accepts "2026-12-20T09:00", rejects "2026-12-20T09:00Z" and "2026-12-20 9:00".
  // https://regex101.com/?regex=%5E%5Cd%7B4%7D-%5Cd%7B2%7D-%5Cd%7B2%7DT%5Cd%7B2%7D%3A%5Cd%7B2%7D%24&testString=2026-12-20T09%3A00
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const at = Date.parse(`${v}:00Z`);
  return Number.isNaN(at) || new Date(at).toISOString().slice(0, WALL_LENGTH) !== v ? null : v;
}

/** The instant a wall time is in a zone (Intl only; no library). */
export function wallToInstant(wall: string, zone: string): number {
  const guess = Date.parse(`${wall}:00Z`);
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(guess);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const shown = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  return guess - (shown - guess);
}

/** Whether a wall time is far enough ahead in the newsletter's zone for each reader's time zone. */
export const localTimeReady = (wall: string, zone: string, now = Date.now()): boolean => wallToInstant(wall, zone) >= now + LOCAL_AHEAD_HOURS * HOUR_MS;

// The hand-off from the writer (K-B's Make A/B test) ---------------------------------------------------------------------

/**
 * The Publish step with the test filled in, for `navigate("emails", path, query)`: path `newsletters/<topic>/publish/
 * <post>`, query `test=subject&titles=<JSON array>`. Version A is the post's own title; `titles` are B to E (1 to 4
 * of them). The writer's Make A/B test (K-B) opens this.
 */
export function abTestLink(topic: string, post: string, titles: string[]): { path: string; query: string } {
  const q = new URLSearchParams({ test: "subject", titles: JSON.stringify(cleanTitles(titles).slice(0, MAX_VERSIONS - 1)) });
  return { path: `newsletters/${topic}/publish/${post}`, query: q.toString() };
}

/** The titles a Publish address hands over (abTestLink), or null when it hands over none. */
export function titlesFromSearch(search: string): string[] | null {
  const q = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  if (q.get("test") !== "subject") return null;
  try {
    return cleanTitles(JSON.parse(q.get("titles") ?? "[]")).slice(0, MAX_VERSIONS - 1);
  } catch {
    return [];
  }
}

// post_send's own refusals people can act on: "Too few readers for a test" matches; "relation does not exist" doesn't.
// https://regex101.com/?regex=Too%20few%20readers%20for%20a%20test%7CYour%20plan%20tests%20up%20to%20%5Cd%2B%20titles&testString=Your%20plan%20tests%20up%20to%204%20titles
const POST_KNOWN =
  /This is version B of a test|Test the subject or the content|Add a second version|A test can't send in each reader's time zone|Test up to 5 titles|Your plan tests up to \d+ titles|A content test has versions A and B|Content tests are on Pro and up|Pick a test time of 30 minutes to 4 hours|Add a title to each version|Give each version its own title|Each reader's time zone is on Starter and up|Pick a time at least 30 hours ahead|Pick a time within a year|Too few readers for a test/;

/** A post_send refusal's words with a full stop, or null. */
export function knownPostError(message: string): string | null {
  const m = POST_KNOWN.exec(message);
  return m ? `${m[0]}.` : null;
}
