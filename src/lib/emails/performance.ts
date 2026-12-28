// What Performance shows at each size (docs/performance.md): pure, so every rule is tested on its own. A few sends are
// listed one by one, more become a table of emails, and percentages wait until there's enough behind them.

export type Counts = { sent: number; delivered: number; tracked: number; opened: number; clickable: number; clicked: number; unsubscribed: number };
export type Period = "7" | "30" | "90" | "365";

/** From this many sends, a table of emails takes over from the list of sends. */
export const LISTED = 10;
/** From this many, a share says more than a count ("44.4%", not "12 of 27"), and a change means something. */
export const RATES_FROM = 50;
/** Emails on one page; the search and tabs come with the second page. */
export const EMAILS_PAGE = 10;
/** The latest sends kept under the table while there are few. */
export const LATEST = 5;

const MILLION = 1_000_000;
const HUNDRED = 100;
const TENTHS = 10;
const DAY_MS = 86_400_000;
/** The smallest share the page writes out, in percent. */
const LEAST = 0.1;
const ORDER: Period[] = ["7", "30", "90", "365"];

export const num = (x: number) => x.toLocaleString("en-US");
/** 1,240,000 is "1.24M"; anything under a million is written out. The full number goes on hover. */
export const big = (x: number) => (x < MILLION ? num(x) : `${(Math.floor(x / (MILLION / HUNDRED)) / HUNDRED).toLocaleString("en-US")}M`);

const rate = (part: number, whole: number) => (whole ? Math.round((part / whole) * HUNDRED * TENTHS) / TENTHS : 0);
/** 2 of 9,000 is "<0.1%", never "0%"; nothing to share is "–". */
export function pct(part: number, whole: number): string {
  if (!whole) return "–";
  const r = rate(part, whole);
  return part > 0 && r < LEAST ? `<${LEAST}%` : `${r}%`;
}
/** A table's cell: "12 of 27" under 50, then "44.4%". With nothing tracked it's "–", never a zero. */
export const shareCell = (part: number, whole: number) => (whole > 0 && whole < RATES_FROM ? `${num(part)} of ${num(whole)}` : pct(part, whole));

export type Tone = "up" | "down" | "same";
export type Cell = { label: string; value: string; full?: string; note: string; tone: Tone };

/** Which way a change reads: more is good, except for people leaving. */
const toneOf = (d: number, goodWhenUp = true): Tone => (d ? (d > 0 === goodWhenUp ? "up" : "down") : "same");
const signed = (d: number, unit = "") => `${d > 0 ? "+" : "−"}${num(Math.abs(d))}${unit}`;
const enough = (now: number, before: number) => now >= RATES_FROM && before >= RATES_FROM;

/** A share as a number card, or none when nothing could be counted: a count under 50, a rate from 50, its change once both periods have 50. */
function shareCard(count: string, share: string, [part, whole]: [number, number], before: [number, number], goodWhenUp = true): Cell | null {
  if (!whole) return null;
  if (whole < RATES_FROM) return { label: count, value: num(part), note: `of ${num(whole)}`, tone: "same" };
  const card = { label: share, value: pct(part, whole), full: `${num(part)} of ${num(whole)}` };
  if (!enough(whole, before[1])) return { ...card, note: `${big(part)} of ${big(whole)}`, tone: "same" };
  const d = Math.round((rate(part, whole) - rate(...before)) * TENTHS) / TENTHS;
  return { ...card, note: d ? signed(d, " pts") : "No change", tone: toneOf(d, goodWhenUp) };
}

type Totals = { people: number; people_before: number; now: Counts; before: Counts };
/** The strip of numbers over the report, without the ones nothing sent could show. `label` is the period ("30 days"), `since` the day it started ("Nov 27"). */
export function cardsOf({ people, people_before, now, before }: Totals, label: string, since: string): Cell[] {
  const grew = people - people_before;
  const change = enough(now.sent, before.sent) ? Math.round(((now.sent - before.sent) / before.sent) * HUNDRED) : null;
  return [
    { label: "Contacts", value: big(people), full: num(people), note: grew ? `${signed(grew)} since ${since}` : people ? "No change" : "", tone: toneOf(grew) },
    { label: "Emails sent", value: big(now.sent), full: num(now.sent), note: change === null ? "" : change ? `${signed(change, "%")} on last ${label}` : "No change", tone: toneOf(change ?? 0) },
    shareCard("Delivered", "Delivery rate", [now.delivered, now.sent], [before.delivered, before.sent]),
    shareCard("Opened", "Open rate", [now.opened, now.tracked], [before.opened, before.tracked]),
    shareCard("Clicked", "Click rate", [now.clicked, now.clickable], [before.clicked, before.clickable]),
    shareCard("Unsubscribed", "Unsubscribe rate", [now.unsubscribed, now.tracked], [before.unsubscribed, before.tracked], false),
  ].filter((c) => c !== null);
}

export type Start = "domain" | "first" | null;
/** The first screen, while there's nothing at all to report: add a domain, then send. Contacts or fills open the report. */
export function startOf(d: { people: number; last_at: string | null; domain: boolean; forms: unknown[] }): Start {
  if (d.last_at || d.people || d.forms.length) return null;
  return d.domain ? "first" : "domain";
}

/** What the emails part shows for this many sends in the period. */
export const viewOf = (sent: number): "none" | "sends" | "both" | "emails" => (!sent ? "none" : sent < LISTED ? "sends" : sent < RATES_FROM ? "both" : "emails");

/** The shortest longer period the last email is in, for a period with none; null when no longer one reaches it. */
export function reaches(lastAt: string | null, now: number, period: Period): Period | null {
  if (!lastAt) return null;
  const days = Math.floor(now / DAY_MS) - Math.floor(Date.parse(lastAt) / DAY_MS);
  return ORDER.find((p) => Number(p) > Number(period) && days < Number(p)) ?? null;
}
