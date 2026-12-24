"use client";

// Audiences' small parts (docs/audiences-calm-ui.md): Everyone's numbers on one line (audience_stats) and a person's
// email status as a dot and a word, so only a status that needs a look has a color of its own.

import { statLines, type AudienceStats } from "@/lib/emails/audienceWords";
import { InfoBar } from "./AudienceRow";

const STATUS_DOT: Record<string, string> = { subscribed: "bg-sage", unsubscribed: "bg-muted", bounced: "bg-butter", complained: "bg-rose", "no consent": "bg-muted" };
const STATUS_LABEL: Record<string, string> = { subscribed: "Subscribed", unsubscribed: "Unsubscribed", bounced: "Bounced", complained: "Marked as spam", "no consent": "No consent" };

/** The labels while the numbers load. */
const LOADING = statLines({ people: 0, subscribed: 0, new_30: 0, new_before: 0, unsubscribed: 0, unsubscribed_30: 0 });

/** Contacts, Subscribed, New in 30 days and Unsubscribed on one line; gray until they load. */
export function NumbersStrip({ stats }: { stats: AudienceStats | null }) {
  const lines = stats ? statLines(stats) : null;
  return (
    <InfoBar label="Metrics">
      <dl className="flex min-w-0 flex-wrap items-baseline gap-x-7 gap-y-1.5">
        {(lines ?? LOADING).map((l) => (
          <div key={l.label} className="flex items-baseline gap-2 text-[13px]">
            <dt className="text-muted">{l.label}</dt>
            <dd className="font-semibold text-ink tabular-nums">
              {lines ? l.value : <span className="anim-shimmer inline-block h-3 w-8 rounded-full bg-paper-deep align-middle" />}
              {lines && l.note ? <span className="ml-1.5 font-normal text-muted">{l.note}</span> : null}
            </dd>
          </div>
        ))}
      </dl>
    </InfoBar>
  );
}

/** A person's email status: a dot and a word. */
export function StatusWord({ status }: { status: string }) {
  return (
    <>
      <span aria-hidden="true" className={`mr-2 inline-block size-1.5 rounded-full align-middle ${STATUS_DOT[status] ?? "bg-muted"}`} />
      {STATUS_LABEL[status] ?? status}
    </>
  );
}
