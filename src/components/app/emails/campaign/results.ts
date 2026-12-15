// A sent campaign's numbers (docs/campaign-page-plan.md Part 4), for the Performance and Recipients tabs: the strip of
// rates over email_campaign_results' counts, the 48-hour timeline cut at the present hour, each person's status as a
// tag, and the pages Save as list reads from email_campaign_people. Pure.

import type { Tone } from "../../ui";

const PER_MILLE = 1000;
const TENTHS = 10;
const HOUR_MS = 3_600_000;
/** The timeline's last hour (email_campaign_timeline answers hours 0 to 48). */
export const TIMELINE_HOURS = 48;
/** email_campaign_people answers at most this many rows a call. */
export const PEOPLE_PAGE_MAX = 200;
/** Rows a page of the Recipients table. */
export const PEOPLE_PAGE = 50;

export type Counts = { sent: number; delivered: number; opened: number; clicked: number; unsubscribed: number; meetings: number; forms: number; waiting: number };
export type Hour = { h: number; opened: number; clicked: number };
export type StatCell = { label: string; value: string; note: string };

const num = (x: number) => x.toLocaleString("en-US");

/** A share as a percent with one decimal: 48.1. Nothing out of nothing is 0. */
export const rate = (part: number, whole: number) => (whole ? Math.round((part / whole) * PER_MILLE) / TENTHS : 0);

const people = (x: number) => `${num(x)} ${x === 1 ? "person" : "people"}`;

/** The strip: Sent as a count, the rest as rates beside their counts. Opens, clicks and unsubscribes are out of what
 *  was delivered (or sent, before any delivery is known). */
export function statCells(c: Counts): StatCell[] {
  const base = c.delivered || c.sent;
  const cells: StatCell[] = [
    { label: "Sent", value: num(c.sent), note: c.waiting ? `${num(c.waiting)} still to send` : "" },
    { label: "Delivered", value: `${rate(c.delivered, c.sent)}%`, note: num(c.delivered) },
    { label: "Opened", value: `${rate(c.opened, base)}%`, note: people(c.opened) },
    { label: "Clicked", value: `${rate(c.clicked, base)}%`, note: people(c.clicked) },
    { label: "Unsubscribed", value: `${rate(c.unsubscribed, base)}%`, note: people(c.unsubscribed) },
    { label: "Booked", value: num(c.meetings), note: bookedNote(c) },
  ];
  return cells;
}

/** Under Booked: the forms filled when there are any, else the word for the meetings. */
function bookedNote(c: Counts) {
  if (c.forms) return `${num(c.forms)} ${c.forms === 1 ? "form" : "forms"} filled`;
  return c.meetings === 1 ? "meeting" : "meetings";
}

/** The hours that have happened: from the send to the present hour (at least the first hour), never past 48. */
export function hoursSoFar(hours: Hour[], start: string, now: number): Hour[] {
  const elapsed = (now - new Date(start).getTime()) / HOUR_MS;
  const last = Math.min(TIMELINE_HOURS, Math.max(1, Math.ceil(elapsed)));
  return hours.filter((p) => p.h <= last);
}

/** A person's status as email_campaign_people names it, as a tag. */
const STATUS: Record<string, { label: string; tone: Tone }> = {
  clicked: { label: "Clicked", tone: "green" },
  opened: { label: "Opened", tone: "brand" },
  delivered: { label: "Delivered", tone: "gray" },
  sent: { label: "Sent", tone: "gray" },
  waiting: { label: "Waiting", tone: "gray" },
  skipped: { label: "Skipped", tone: "gray" },
  unsubscribed: { label: "Unsubscribed", tone: "amber" },
  bounced: { label: "Bounced", tone: "red" },
  complained: { label: "Marked as spam", tone: "red" },
  failed: { label: "Failed", tone: "red" },
};
export const statusTag = (s: string) => STATUS[s] ?? { label: s, tone: "gray" as Tone };

/** The offsets that read every row of `total` in pages of `size`: 0, 200, 400... */
export const pageOffsets = (total: number, size = PEOPLE_PAGE_MAX) => Array.from({ length: Math.ceil(Math.max(0, total) / size) }, (_, i) => i * size);

/** Each contact once, in the order met, leaving out rows with no contact. */
export const contactIds = (rows: { contact: string | null }[]) => [...new Set(rows.map((r) => r.contact).filter((c): c is string => !!c))];
