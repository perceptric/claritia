// Audiences' words (docs/audiences-clean-plan.md): the ready-made views, the numbers over the table, a person's stars
// as a word, and the lines of their activity. Pure, so tests/audienceWords.test.ts can read them.

/**
 * The ready-made views under Segments, in the column's order (`p_ready` on audience_people, 212; the last two 223).
 * "Booked a meeting" went with Scheduling; the database still counts it.
 */
export const READY_VIEWS = ["opened_30", "never_opened", "filled", "duplicates", "stale"] as const;
export type ReadyKey = (typeof READY_VIEWS)[number];
export const READY_LABEL: Record<ReadyKey, string> = {
  opened_30: "Opened in 30 days",
  never_opened: "Never opened",
  filled: "Submitted a form",
  duplicates: "Possible duplicates",
  stale: "Not engaged in 12 months",
};
export const isReady = (v: string): v is ReadyKey => (READY_VIEWS as readonly string[]).includes(v);

/** What audience_stats gives for the view on screen. */
export type AudienceStats = { people: number; subscribed: number; new_30: number; new_before: number; unsubscribed: number; unsubscribed_30: number };
/** One number over the table: its label, the number, and a short note beside it. */
export type StatLine = { label: string; value: string; note: string };

const PERCENT = 100;
const count = (x: number) => x.toLocaleString("en-US");
const share = (part: number, whole: number) => Math.round((part / whole) * PERCENT);

/** People, Subscribed, New in 30 days and Unsubscribed, as the line over the table shows them. */
export function statLines(s: AudienceStats): StatLine[] {
  return [
    { label: "Contacts", value: count(s.people), note: "" },
    { label: "Subscribed", value: count(s.subscribed), note: s.people ? `${share(s.subscribed, s.people)}%` : "" },
    { label: "New in 30 days", value: count(s.new_30), note: "" },
    { label: "Unsubscribed", value: count(s.unsubscribed), note: "" },
  ];
}

const plural = (x: number, one: string) => `${count(x)} ${x === 1 ? one : `${one}s`}`;
/** What a person did, for the Activity column: "3 opens, 1 form", or nothing. */
export const activityWords = (opened: number, forms: number): string => [opened ? plural(opened, "open") : "", forms ? plural(forms, "form") : ""].filter(Boolean).join(", ");

/** Stars run from 1 to 5 (contact_stars, 212). */
export const STARS_MAX = 5;
/** The word for each number of stars, from 1 up (the first slot is no stars). */
const STARS_WORD = ["", "Not active", "Rarely", "Sometimes", "Active", "Very active"];
/** A person's stars as a word; nothing when they got no email lately. */
export const starsWord = (stars: number | null | undefined): string => (stars == null ? "" : (STARS_WORD[stars] ?? ""));

/** One thing a person did, as audience_person gives it. */
export type ActivityKind = "added" | "joined" | "opened" | "clicked" | "form" | "meeting" | "unsubscribed";
export type Activity = { kind: ActivityKind | string; text: string; at: string };

/** How a person came in, from their source. */
const ADDED_FROM: Record<string, string> = {
  import: "Added by import",
  form: "Added from a form",
  manual: "Added manually",
  api: "Added through the API",
  booking: "Added from a booking",
  page: "Added from a page",
  hubspot: "Added from HubSpot",
  salesforce: "Added from Salesforce",
  omniscient: "Added from Omniscient",
  shopify: "Added from Shopify",
  stripe: "Added from Stripe",
};

const ACTIVITY_LINE: Record<string, (text: string) => string> = {
  added: (text) => ADDED_FROM[text] ?? "Added",
  joined: (text) => `Joined ${text}`,
  opened: (text) => `Opened ${text}`,
  clicked: (text) => `Clicked ${text}`,
  form: (text) => `Submitted ${text}`,
  meeting: (text) => `Booked ${text}`,
  unsubscribed: () => "Unsubscribed",
  stopped: () => "Follow-ups stopped",
};

/** One line of a person's activity, in words. */
export const activityLine = (a: Pick<Activity, "kind" | "text">): string => ACTIVITY_LINE[a.kind]?.(a.text) ?? a.text;

/** A short date: "Dec 14" this year, "Dec 14, 2025" before. */
export function shortDate(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString("en-US", sameYear ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
/** How long a time reads as "5d ago" before it turns into its date. */
const RECENT_DAYS = 7;

/** When something happened, in a table: "5m ago" for a week, then its date. */
export function whenWords(iso: string, now = new Date()): string {
  const ms = Math.max(0, now.getTime() - new Date(iso).getTime());
  if (Number.isNaN(ms)) return "";
  if (ms < MINUTE_MS) return "Just now";
  if (ms < HOUR_MS) return `${Math.floor(ms / MINUTE_MS)}m ago`;
  if (ms < DAY_MS) return `${Math.floor(ms / HOUR_MS)}h ago`;
  if (ms < RECENT_DAYS * DAY_MS) return `${Math.floor(ms / DAY_MS)}d ago`;
  return shortDate(iso, now);
}
