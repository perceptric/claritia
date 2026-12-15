"use client";

// Audiences' small parts (docs/audiences-clean-plan.md): the numbers over the table for the view on screen
// (audience_stats), a person's stars (1 to 5, black for theirs and gray for the rest) and their activity (emails
// opened, then forms filled and meetings booked when there are any).

import { statLines, STARS_MAX, type AudienceStats } from "@/lib/emails/audienceWords";
import { CalendarIcon, FileText, MailOpen, Star } from "../../Icons";
import type { Tone } from "../ui";

/** A person's email status, as a tag. */
export const STATUS_TONE: Record<string, Tone> = { subscribed: "green", unsubscribed: "gray", bounced: "amber", complained: "red", "no consent": "gray" };
export const STATUS_LABEL: Record<string, string> = { subscribed: "Subscribed", unsubscribed: "Unsubscribed", bounced: "Bounced", complained: "Marked as spam", "no consent": "No consent" };

const STAR_SLOTS = Array.from({ length: STARS_MAX }, (_, i) => i);
const count = (x: number) => x.toLocaleString("en-US");
/** A star's size in the table, in px. */
const STAR_SIZE = 13;
/** The labels while the numbers load. */
const LOADING = statLines({ people: 0, subscribed: 0, new_30: 0, new_before: 0, unsubscribed: 0, unsubscribed_30: 0 });

/** People, Subscribed, New in 30 days and Unsubscribed, each a label, a number and one line; gray until they load. */
export function NumbersStrip({ stats }: { stats: AudienceStats | null }) {
  const lines = stats ? statLines(stats) : null;
  return (
    <dl aria-label="Numbers" className="grid grid-cols-2 gap-px border-b border-line bg-line-light lg:grid-cols-4">
      {(lines ?? LOADING).map((l) => (
        <div key={l.label} className="flex min-w-0 flex-col gap-0.5 bg-card px-4 py-3">
          <dt className="text-[12px] text-muted">{l.label}</dt>
          <dd className="text-[20px] leading-7 font-semibold tracking-[-0.02em] text-ink tabular-nums">{lines ? l.value : <span className="anim-shimmer inline-block h-5 w-14 rounded-full bg-paper-deep align-middle" />}</dd>
          <dd className={`min-h-[18px] text-[12.5px] break-words tabular-nums ${l.up ? "text-sage" : "text-muted"}`}>{lines ? l.note : ""}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 1 to 5 stars; a dash when they got no email lately. */
export function Stars({ stars, size = STAR_SIZE }: { stars: number | null | undefined; size?: number }) {
  if (stars == null)
    return (
      <span className="text-faint" aria-label="No emails lately">
        –
      </span>
    );
  return (
    <span role="img" aria-label={`${stars} of ${STARS_MAX}`} className="inline-flex gap-px">
      {STAR_SLOTS.map((i) => (
        <Star key={i} size={size} className={i < stars ? "fill-current text-ink" : "text-line-strong"} />
      ))}
    </span>
  );
}

/** Emails opened, then forms filled and meetings booked when there are any. */
export function ActivityCounts({ opened, forms, meetings }: { opened: number; forms: number; meetings: number }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 text-body tabular-nums">
      <span title="Emails opened" className="inline-flex items-center gap-1">
        <MailOpen size={14} className="text-muted" />
        {count(opened)}
      </span>
      {forms > 0 ? (
        <span title="Forms filled" className="inline-flex items-center gap-1">
          <FileText size={14} className="text-muted" />
          {count(forms)}
        </span>
      ) : null}
      {meetings > 0 ? (
        <span title="Meetings booked" className="inline-flex items-center gap-1">
          <CalendarIcon size={14} className="text-muted" />
          {count(meetings)}
        </span>
      ) : null}
    </span>
  );
}
