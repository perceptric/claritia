"use client";

// A newsletter's Stats (docs/newsletter-v3-plan.md, Screens): the last 7, 30 or 90 days against the same span before;
// new subscribers by day, free and paid; each post's numbers; where people came from; and a short note from Tia.

import { useId, useState } from "react";
import { AiAvatar } from "../../Ai";
import { ErrorNote, Loading, must, postJson, Segmented, Td, Th, useQuery } from "../../ui";
import { n, pct, rate } from "../newsletterParts";
import { change, dayWords, money, sourceWords } from "./data";
import type { ShellProps } from "./Shell";

type Span = "7" | "30" | "90";
type Stats = {
  days: number;
  subscribers: number;
  joined: number;
  joined_prev: number;
  left: number;
  views: number;
  views_prev: number;
  sent: number;
  opened: number;
  sent_prev: number;
  opened_prev: number;
  revenue_cents: number;
  revenue_prev: number;
  currency: string;
  series: { d: string; free: number; paid: number }[];
  posts: { id: string; subject: string; at: string; views: number; sent: number; opened: number; likes: number; joined: number }[];
  sources: { source: string; n: number }[];
};

const SPANS: { value: Span; label: string }[] = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
];
const NOTE_STALE_MS = 3_600_000;
const PERCENT = 100;
const POINTS = 10;

/** The change in a rate, in points: "+2.5 pts". */
function pointsChange(now: number, before: number): string | null {
  if (!before) return null;
  const d = Math.round((now - before) * PERCENT * POINTS) / POINTS;
  return `${d > 0 ? "+" : ""}${d} pts`;
}

export function StatsTab(props: ShellProps) {
  const { sb, pub, session } = props;
  const [span, setSpan] = useState<Span>("30");
  const days = Number(span);
  const stats = useQuery(`publication_stats:${pub.topic_id}:${span}`, async () => must(await sb.rpc("publication_stats", { p_topic: pub.topic_id, p_days: days })) as Stats);
  const note = useQuery(`newsletter_stats_note:${pub.topic_id}:${span}`, async () => (await postJson<{ note: string }>(session, "/api/newsletters/stats-note", { topicId: pub.topic_id, days })).note, { staleMs: NOTE_STALE_MS });
  const s = stats.data;
  const vs = `vs the ${days} days before`;
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Stats</h2>
        <span className="flex-1" />
        <Segmented<Span> value={span} options={SPANS} onChange={setSpan} label="Period" size="sm" />
      </div>
      {stats.error ? <ErrorNote message={stats.error} onRetry={stats.reload} /> : null}
      {!s ? (
        <Loading />
      ) : (
        <>
          {note.data ? (
            <div className="flex min-w-0 items-start gap-3 rounded-xl bg-card p-4 shadow-rest">
              <AiAvatar size={24} />
              <p className="min-w-0 flex-1 text-[13.5px] leading-relaxed text-ink">{note.data}</p>
            </div>
          ) : null}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3">
            <Stat label="New subscribers" value={n(s.joined)} note={change(s.joined, s.joined_prev) ? `${change(s.joined, s.joined_prev)} ${vs}` : `${n(s.left)} left`} />
            <Stat label="Subscribers" value={n(s.subscribers)} note={`${s.joined - s.left >= 0 ? "+" : ""}${n(s.joined - s.left)} in ${days} days`} />
            <Stat label="Post views" value={n(s.views)} note={change(s.views, s.views_prev) ? `${change(s.views, s.views_prev)} ${vs}` : null} />
            <Stat label="Open rate" value={pct(s.opened, s.sent)} note={pointsChange(rate(s.opened, s.sent), rate(s.opened_prev, s.sent_prev)) ? `${pointsChange(rate(s.opened, s.sent), rate(s.opened_prev, s.sent_prev))} ${vs}` : null} />
            {s.revenue_cents || s.revenue_prev ? <Stat label="Revenue" value={money(s.revenue_cents, s.currency)} note={change(s.revenue_cents, s.revenue_prev) ? `${change(s.revenue_cents, s.revenue_prev)} ${vs}` : null} /> : null}
          </div>
          <section className="flex min-w-0 flex-col gap-3 rounded-xl bg-card p-5 shadow-rest">
            <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
              <h3 className="text-[14px] font-semibold text-ink">New subscribers</h3>
              <span className="flex-1" />
              <Key className="bg-signal" label="Free" />
              <Key className="bg-ink" label="Paid" />
            </div>
            <Bars series={s.series} days={days} />
          </section>
          <section className="flex min-w-0 flex-col overflow-hidden rounded-xl bg-card shadow-rest">
            <h3 className="px-5 pt-4 pb-2 text-[14px] font-semibold text-ink">Posts</h3>
            {s.posts.length ? (
              <div className="min-w-0 overflow-x-auto">
                <table className="w-full min-w-[600px] border-collapse [&_tbody_tr:last-child_td]:border-b-0">
                  <thead>
                    <tr>
                      <Th className="pl-5">Post</Th>
                      <Th>Views</Th>
                      <Th>Opens</Th>
                      <Th>Likes</Th>
                      <Th className="pr-5">New subscribers</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.posts.map((p) => (
                      <tr key={p.id}>
                        <Td className="pl-5">
                          <span className="flex min-w-0 flex-col">
                            <span className="text-[13.5px] font-medium break-words text-ink">{p.subject || "Untitled"}</span>
                            <span className="text-[12.5px] text-muted">{dayWords(p.at)}</span>
                          </span>
                        </Td>
                        <Td className="text-[13px] text-ink tabular-nums">{n(p.views)}</Td>
                        <Td className="text-[13px] text-ink tabular-nums">{p.sent ? pct(p.opened, p.sent) : "–"}</Td>
                        <Td className="text-[13px] text-ink tabular-nums">{n(p.likes)}</Td>
                        <Td className="pr-5 text-[13px] text-ink tabular-nums">{n(p.joined)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="px-5 pb-5 text-[13.5px] text-muted">Nothing published in these {days} days.</p>
            )}
          </section>
          <Sources sources={s.sources} />
        </>
      )}
    </>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string | null }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-xl bg-card p-4 shadow-rest">
      <span className="text-[12.5px] text-muted">{label}</span>
      <span className="text-[24px] leading-tight font-semibold tracking-[-0.02em] text-ink tabular-nums">{value}</span>
      {note ? <span className="text-[12.5px] text-muted tabular-nums">{note}</span> : null}
    </div>
  );
}

function Key({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5 text-[12.5px] text-muted">
      <span className={`size-2 rounded-full ${className}`} />
      {label}
    </span>
  );
}

const BAR_H = 140;
const BAR_GAP = 0.25;
const HALF = 2;
const MIN_BAR_PX = 2;

/** New subscribers by day: free in green, paid in ink on top. Hover or the arrow keys show one day's numbers. */
function Bars({ series, days }: { series: Stats["series"]; days: number }) {
  const [at, setAt] = useState<number | null>(null);
  const id = useId();
  const max = Math.max(1, ...series.map((p) => p.free + p.paid));
  const total = series.reduce((sum, p) => sum + p.free + p.paid, 0);
  const last = series.length - 1;
  const move = (i: number) => setAt(Math.max(0, Math.min(last, i)));
  const STEPS: Record<string, (i: number) => number> = { ArrowLeft: (i) => i - 1, ArrowRight: (i) => i + 1, Home: () => 0, End: () => last };
  const onKey = (e: React.KeyboardEvent) => {
    const step = STEPS[e.key];
    if (!step) return;
    e.preventDefault();
    move(step(at ?? last));
  };
  const shown = at === null ? null : series[at];
  const width = 1 / Math.max(1, series.length);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p id={`${id}-sum`} className="sr-only">
        {n(total)} new subscribers in the last {days} days.
      </p>
      <p className="h-5 text-[12.5px] text-muted tabular-nums" aria-live="polite">
        {shown ? `${dayWords(shown.d)}: ${n(shown.free)} free${shown.paid ? `, ${n(shown.paid)} paid` : ""}` : `${n(total)} in ${days} days`}
      </p>
      <div
        role="img"
        aria-describedby={`${id}-sum`}
        tabIndex={0}
        onKeyDown={onKey}
        onMouseLeave={() => setAt(null)}
        onBlur={() => setAt(null)}
        className="relative flex items-end rounded-md outline-none focus-visible:shadow-focus"
        style={{ height: BAR_H }}
      >
        {series.map((p, i) => {
          const freeH = (p.free / max) * BAR_H;
          const paidH = (p.paid / max) * BAR_H;
          return (
            <div key={p.d} onMouseEnter={() => setAt(i)} className="flex h-full flex-col justify-end" style={{ width: `${width * PERCENT}%`, padding: `0 ${(width * BAR_GAP * PERCENT) / HALF}%` }}>
              <div className={`flex flex-col justify-end overflow-hidden rounded-t-[3px] ${at === null || at === i ? "opacity-100" : "opacity-60"}`}>
                {paidH ? <span className="block bg-ink" style={{ height: paidH }} /> : null}
                <span className="block bg-signal" style={{ height: Math.max(freeH, p.free ? MIN_BAR_PX : 0) }} />
              </div>
            </div>
          );
        })}
        <span className="absolute inset-x-0 bottom-0 h-px bg-line" />
      </div>
      <div className="flex justify-between text-[12px] text-faint">
        <span>{series[0] ? dayWords(series[0].d) : ""}</span>
        <span>{series[last] ? dayWords(series[last].d) : ""}</span>
      </div>
    </div>
  );
}

function Sources({ sources }: { sources: Stats["sources"] }) {
  const top = Math.max(1, ...sources.map((s) => s.n));
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-xl bg-card p-5 shadow-rest">
      <h3 className="text-[14px] font-semibold text-ink">Where they came from</h3>
      {sources.length ? (
        <ul className="flex flex-col gap-2.5">
          {sources.map((s) => (
            <li key={s.source} className="flex min-w-0 flex-col gap-1">
              <span className="flex min-w-0 items-center gap-2 text-[13px]">
                <span className="min-w-0 flex-1 break-words text-ink">{sourceWords(s.source)}</span>
                <span className="text-muted tabular-nums">{n(s.n)}</span>
              </span>
              <span className="h-1.5 overflow-hidden rounded-full bg-paper">
                <span className="block h-full rounded-full bg-signal" style={{ width: `${(s.n / top) * PERCENT}%` }} />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13.5px] text-muted">No new subscribers in this period.</p>
      )}
    </section>
  );
}
