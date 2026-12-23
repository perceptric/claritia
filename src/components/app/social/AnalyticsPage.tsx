"use client";

// Social › Analytics (docs/social-plan.md): reach, engagement and posts from Capybaroar against the period before,
// sign-ups from social out of Claritia's own form fills (by day and by network), the best times to post and the top
// posts.

import { useState } from "react";
import { INSIGHT_DAYS, type Insights } from "@/lib/social/shape";
import { SubscriberChart } from "../emails/SubscriberChart";
import { Empty, ErrorNote, getJson, Loading, Page, Segmented, Td, Th, useQuery, type ViewProps } from "../ui";
import { NoAccounts, noAccounts, useAccounts } from "./parts";

type Days = Insights["days"];
const DAY_MS = 86_400_000;
const DEFAULT_DAYS: Days = 30;
const DAY_CHARS = 10;
const PCT = 100;
const RATE_DIGITS = 1;
const nf = (n: number) => n.toLocaleString();
const rate = (r: number | null) => (r === null ? "" : `${(r * PCT).toFixed(RATE_DIGITS)}%`);

/** "+12%" against the period before, or nothing when there's no before. */
function change(now: number, before: number): string {
  if (!before) return "";
  const d = Math.round(((now - before) / before) * PCT);
  return `${d >= 0 ? "+" : ""}${d}%`;
}

/** Every day of the period, with the days nobody signed up at 0. */
function daily(days: number, byDay: { day: string; n: number }[]) {
  const seen = new Map(byDay.map((d) => [d.day, d.n]));
  const end = Date.now();
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(end - (days - 1 - i) * DAY_MS).toISOString().slice(0, DAY_CHARS);
    return { d, n: seen.get(d) ?? 0 };
  });
}

/** "Tue 9:00". */
const slotWords = (t: { weekday: string; hour: number }) => `${t.weekday} ${t.hour}:00`;

export function AnalyticsPage({ session, ws, navigate }: ViewProps) {
  const accounts = useAccounts({ session, ws });
  const [days, setDays] = useState<Days>(DEFAULT_DAYS);
  const q = useQuery(`social-insights:${ws.id}:${days}`, () => getJson<Insights>(session, `/api/social/insights?workspaceId=${ws.id}&days=${days}`));

  const d = q.data;
  const empty = !!d && !d.current.posts && !d.previous.posts && !d.signups.total && !d.signups.previous;

  const body = () => {
    if (q.error) return <ErrorNote message={q.error} onRetry={q.reload} />;
    if (!q.data) return <Loading />;
    const { current: c, previous: p, signups, best_times, top_posts } = q.data;
    if (empty) return <Empty drawing="dashboards" title="No numbers yet" />;
    const kpis = [
      { label: "Reach", value: nf(c.reach), delta: change(c.reach, p.reach) },
      { label: "Engagements", value: nf(c.engagements), delta: change(c.engagements, p.engagements) },
      { label: "Engagement rate", value: rate(c.engagement_rate) || "None yet", delta: "" },
      { label: "Posts", value: nf(c.posts), delta: change(c.posts, p.posts) },
      { label: "Sign-ups from social", value: nf(signups.total), delta: change(signups.total, signups.previous) },
    ];
    const series = daily(days, signups.by_day);
    return (
      <>
        <div className="grid min-w-0 grid-cols-2 overflow-hidden rounded-xl bg-card shadow-rest sm:grid-cols-3 xl:grid-cols-5">
          {kpis.map((k) => (
            <div key={k.label} className="flex min-w-0 flex-col gap-1 border-r border-b border-line-light px-4 py-3.5">
              <span className="text-[12px] break-words text-muted">{k.label}</span>
              <span className="text-[22px] font-semibold tracking-[-0.01em] text-ink tabular-nums">{k.value}</span>
              {k.delta ? <span className="text-[12px] text-muted tabular-nums">{`${k.delta} vs the ${days} days before`}</span> : null}
            </div>
          ))}
        </div>
        <section aria-label="Sign-ups from social" className="flex min-w-0 flex-col gap-2 rounded-xl bg-card p-4 shadow-rest">
          <h2 className="text-[16px] font-bold tracking-[-0.018em] text-ink">Sign-ups from social</h2>
          <SubscriberChart series={series} period={`the last ${days} days`} summary={`${nf(signups.total)} sign-ups from social in the last ${days} days.`} />
          {signups.by_source.length ? (
            <ul className="flex min-w-0 flex-wrap gap-x-5 gap-y-1 pt-2 text-[13px]">
              {signups.by_source.map((s) => (
                <li key={s.source} className="flex items-baseline gap-1.5">
                  <span className="text-muted">{s.source}</span>
                  <span className="font-medium text-ink tabular-nums">{nf(s.n)}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-3">
          <section aria-label="Best times to post" className="flex min-w-0 flex-col gap-2 rounded-xl bg-card p-4 shadow-rest">
            <h2 className="text-[16px] font-bold tracking-[-0.018em] text-ink">Best times to post</h2>
            {best_times.length ? (
              <ol className="flex min-w-0 flex-col gap-1.5 text-[13px]">
                {best_times.map((t) => (
                  <li key={slotWords(t)} className="text-ink tabular-nums">
                    {slotWords(t)}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-[13px] text-muted">Shows once a few posts have results.</p>
            )}
          </section>
          <section aria-label="Top posts" className="flex min-w-0 flex-col gap-2 overflow-hidden rounded-xl bg-card shadow-rest lg:col-span-2">
            <h2 className="px-4 pt-4 text-[16px] font-bold tracking-[-0.018em] text-ink">Top posts</h2>
            {top_posts.length ? (
              <div className="min-w-0 overflow-x-auto">
                <table className="w-full min-w-[420px] border-collapse">
                  <thead>
                    <tr>
                      <Th>Post</Th>
                      <Th className="text-right">Engagements</Th>
                      <Th className="text-right">Rate</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {top_posts.map((t) => (
                      <tr key={t.id}>
                        <Td className="max-w-[320px]">
                          {t.url ? (
                            <a href={t.url} target="_blank" rel="noreferrer" title={t.text} className="block truncate rounded-sm text-ink hover:underline focus-visible:shadow-focus">
                              {t.text}
                            </a>
                          ) : (
                            <span className="block truncate text-ink" title={t.text}>
                              {t.text}
                            </span>
                          )}
                        </Td>
                        <Td className="text-right tabular-nums">{nf(t.engagements)}</Td>
                        <Td className="text-right text-muted tabular-nums">{rate(t.engagement_rate)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="px-4 pb-4 text-[13px] text-muted">No posted posts in this time.</p>
            )}
          </section>
        </div>
      </>
    );
  };

  return (
    <Page title="Analytics" well={!!d && !empty && !noAccounts(accounts)} actions={noAccounts(accounts) ? null : <Segmented size="sm" label="Period" value={String(days)} onChange={(v) => setDays(Number(v) as Days)} options={INSIGHT_DAYS.map((d) => ({ value: String(d), label: `${d} days` }))} />}>
      {noAccounts(accounts) ? <NoAccounts q={accounts} navigate={navigate} drawing="dashboards" title="No numbers yet" /> : <div className="flex min-w-0 flex-col gap-4 pb-16">{body()}</div>}
    </Page>
  );
}
