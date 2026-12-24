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
/** One number over the table: its label, the number, the line under it, and whether that line is good news. */
export type StatLine = { label: string; value: string; note: string; up: boolean };

const PERCENT = 100;
const count = (x: number) => x.toLocaleString("en-US");
const share = (part: number, whole: number) => Math.round((part / whole) * PERCENT);

/** The change in new people against the 30 days before, or nothing when there were none then or none now. */
function newNote(now: number, before: number): { note: string; up: boolean } {
  if (!before || !now) return { note: "", up: false };
  const change = share(now - before, before);
  if (change === 0) return { note: "No change from the previous 30 days", up: false };
  if (change > 0) return { note: `+${count(change)}% vs. the previous 30 days`, up: true };
  return { note: `${count(change)}% vs. the previous 30 days`, up: false };
}

/** People, Subscribed, New in 30 days and Unsubscribed, as the strip over the table shows them. */
export function statLines(s: AudienceStats): StatLine[] {
  const fresh = newNote(s.new_30, s.new_before);
  return [
    { label: "Contacts", value: count(s.people), note: s.new_30 ? `+${count(s.new_30)} in 30 days` : "", up: s.new_30 > 0 },
    { label: "Subscribed", value: count(s.subscribed), note: s.people ? `${share(s.subscribed, s.people)}% of contacts` : "", up: false },
    { label: "New in 30 days", value: count(s.new_30), note: fresh.note, up: fresh.up },
    { label: "Unsubscribed", value: count(s.unsubscribed), note: s.unsubscribed_30 ? `${count(s.unsubscribed_30)} in 30 days` : "", up: false },
  ];
}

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
