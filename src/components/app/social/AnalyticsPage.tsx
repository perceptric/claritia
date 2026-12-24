"use client";

// Social › Analytics (docs/social-plan.md): the period's one finding on top, then reach, engagement and posts against
// the period before, sign-ups from social by day with the posts that went out under them, the top posts, each account's
// results and the best times to post, each a click from a new post at that time.

import { useState } from "react";
import { INSIGHT_DAYS, nextBest, type Insights } from "@/lib/social/shape";
import { takeaway } from "@/lib/social/takeaway";
import { Clock, FileText, Heart, Percent, Plus, Radar, Star, TrendDown, TrendUp, UserPlus, Users } from "../../Icons";
import { SubscriberChart } from "../emails/SubscriberChart";
import { NetworkLogo } from "../NetworkLogo";
import { Empty, ErrorNote, getJson, Loading, Page, Segmented, Td, Th, useQuery, type ViewProps } from "../ui";
import { NoAccounts, noAccounts, pickDay, PostPicture, useAccounts, when } from "./parts";

type Days = Insights["days"];
const DAY_MS = 86_400_000;
const DEFAULT_DAYS: Days = 30;
const DAY_CHARS = 10;
const PCT = 100;
const RATE_DIGITS = 1;
/** Pictures under the chart before they'd run into each other. */
const MARKS = 24;
const nf = (n: number) => n.toLocaleString();
const rate = (r: number | null) => (r === null ? "" : `${(r * PCT).toFixed(RATE_DIGITS)}%`);

/** The change against the period before in whole percent, or null when there's no before. */
const change = (now: number, before: number) => (before ? Math.round(((now - before) / before) * PCT) : null);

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

function Head({ icon, children }: { icon: React.ReactNode; children: string }) {
  return (
    <h2 className="flex items-center gap-2 text-[16px] font-bold tracking-[-0.018em] text-ink">
      <span className="text-muted">{icon}</span>
      {children}
    </h2>
  );
}

export function AnalyticsPage({ session, ws, navigate }: ViewProps) {
  const accounts = useAccounts({ session, ws });
  const [days, setDays] = useState<Days>(DEFAULT_DAYS);
  const q = useQuery(`social-insights:${ws.id}:${days}`, () => getJson<Insights>(session, `/api/social/insights?workspaceId=${ws.id}&days=${days}`));

  const d = q.data;
  const empty = !!d && !d.current.posts && !d.previous.posts && !d.signups.total && !d.signups.previous;
  const none = noAccounts(accounts);

  const body = () => {
    if (q.error) return <ErrorNote message={q.error} onRetry={q.reload} />;
    if (!d) return <Loading />;
    if (empty) return <Empty drawing="dashboards" title="No data yet" />;
    const { current: c, previous: p, signups, best_times, top_posts } = d;
    const kpis = [
      { label: "Social sign-ups", icon: <UserPlus size={13} />, value: nf(signups.total), delta: change(signups.total, signups.previous) },
      { label: "Reach", icon: <Radar size={13} />, value: nf(c.reach), delta: change(c.reach, p.reach) },
      { label: "Engagements", icon: <Heart size={13} />, value: nf(c.engagements), delta: change(c.engagements, p.engagements) },
      { label: "Engagement rate", icon: <Percent size={13} />, value: rate(c.engagement_rate) || "None yet", delta: null },
      { label: "Posts", icon: <FileText size={13} />, value: nf(c.posts), delta: change(c.posts, p.posts) },
    ];
    const finding = takeaway(d);
    return (
      <>
        {finding ? <p className="max-w-[720px] text-[22px] leading-[29px] font-bold tracking-[-0.02em] break-words text-ink">{finding}</p> : null}
        <dl className="grid min-w-0 grid-cols-2 overflow-hidden rounded-xl bg-card shadow-rest sm:grid-cols-3 xl:grid-cols-5">
          {kpis.map((k) => (
            <div key={k.label} className="-mr-px -mb-px flex min-w-0 flex-col gap-1 border-r border-b border-line-light px-4 py-3.5">
              <dt className="flex min-w-0 items-center gap-1.5 text-[13px] break-words text-muted">
                {k.icon}
                {k.label}
              </dt>
              <dd className="text-[28px] leading-[34px] font-bold tracking-[-0.02em] text-ink tabular-nums">{k.value}</dd>
              <dd className="flex min-h-[18px] items-center gap-1 text-[12px] text-muted tabular-nums" title={k.delta === null ? undefined : `vs. previous ${days} days`}>
                {k.delta === null ? null : k.delta === 0 ? (
                  "No change"
                ) : (
                  <>
                    {k.delta > 0 ? <TrendUp size={13} /> : <TrendDown size={13} />}
                    {`${Math.abs(k.delta)}% ${k.delta > 0 ? "up" : "down"}`}
                  </>
                )}
              </dd>
            </div>
          ))}
        </dl>
        <section aria-label="Social sign-ups" className="flex min-w-0 flex-col gap-2 rounded-xl bg-card p-4 shadow-rest">
          <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2">
            <Head icon={<UserPlus size={16} />}>Social sign-ups</Head>
            <span className="flex-1" />
            <ul className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-[13px]">
              {signups.by_source.map((s) => (
                <li key={s.source} className="flex items-center gap-1.5">
                  <NetworkLogo id={s.source.toLowerCase()} name={s.source} size={16} />
                  <span className="text-muted">{s.source}</span>
                  <span className="font-semibold text-ink tabular-nums">{nf(s.n)}</span>
                </li>
              ))}
            </ul>
          </div>
          <SubscriberChart series={daily(days, signups.by_day)} period={`the last ${days} days`} summary={`${nf(signups.total)} sign-ups from social in the last ${days} days.`} />
          <PostedRow d={d} open={(id) => navigate("social", `post/${id}`)} />
        </section>
        <section aria-label="Top posts" className="flex min-w-0 flex-col gap-3">
          <Head icon={<Star size={16} />}>Top posts</Head>
          {top_posts.length ? (
            <ol className="grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(190px,100%),1fr))] gap-3.5">
              {top_posts.map((t) => (
                <li key={t.id} className="flex min-w-0">
                  <button type="button" title={t.text} onClick={() => navigate("social", `post/${t.id}`)} className="lift flex w-full min-w-0 flex-col overflow-hidden rounded-xl bg-card text-left shadow-rest outline-none focus-visible:shadow-focus">
                    <PostPicture media={t.media} text={t.text} className="h-[130px] w-full" />
                    <span className="flex min-w-0 flex-1 flex-col gap-1.5 p-3">
                      <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
                        <span className="text-[18px] font-bold text-ink tabular-nums">{nf(t.engagements)}</span>
                        <span className="text-[12px] text-muted">engagements</span>
                        <span className="flex-1" />
                        <span className="text-[12px] text-muted tabular-nums">{rate(t.engagement_rate)}</span>
                      </span>
                      <span className="line-clamp-2 text-[13px] leading-[19px] break-words text-body">{t.text}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-[13px] text-muted">No posts published in this period.</p>
          )}
        </section>
        <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-3">
          <section aria-label="Accounts" className="min-w-0 overflow-hidden rounded-xl bg-card shadow-rest lg:col-span-2">
            <div className="px-4 pt-4 pb-1">
              <Head icon={<Users size={16} />}>Accounts</Head>
            </div>
            {d.accounts.length ? <AccountsTable rows={d.accounts} /> : <p className="px-4 pt-1 pb-4 text-[13px] text-muted">No results yet.</p>}
          </section>
          <section aria-label="Best times to post" className="flex min-w-0 flex-col gap-2 rounded-xl bg-card p-4 shadow-rest">
            <Head icon={<Clock size={16} />}>Best times to post</Head>
            {best_times.length ? (
              <ol className="-mx-2 flex min-w-0 flex-col">
                {best_times.map((t) => (
                  <li key={slotWords(t)}>
                    <button
                      type="button"
                      onClick={() => {
                        pickDay(nextBest(t)?.toISOString() ?? null);
                        navigate("social", "post/new");
                      }}
                      className="group flex min-h-9 w-full min-w-0 items-center gap-2 rounded-md px-2 text-left text-[14px] text-ink outline-none hover:bg-hover focus-visible:shadow-focus"
                    >
                      <span className="flex-1 font-medium tabular-nums">{slotWords(t)}</span>
                      <span className="flex items-center gap-1 text-[13px] text-muted group-hover:text-ink">
                        <Plus size={13} />
                        New post
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-[13px] text-muted">Available once enough posts have results.</p>
            )}
          </section>
        </div>
      </>
    );
  };

  return (
    <Page title="Analytics" well={!!d && !empty && !none} actions={none ? null : <Segmented size="sm" label="Period" value={String(days)} onChange={(v) => setDays(Number(v) as Days)} options={INSIGHT_DAYS.map((n) => ({ value: String(n), label: `${n} days` }))} />}>
      {none ? <NoAccounts q={accounts} navigate={navigate} drawing="dashboards" title="No data yet" /> : <div className="mx-auto flex max-w-[1180px] min-w-0 flex-col gap-5 pb-6">{body()}</div>}
    </Page>
  );
}

/** Under the chart: the posts of the period, each picture below the day it went out. */
function PostedRow({ d, open }: { d: Insights; open: (id: string) => void }) {
  const last = d.days - 1;
  const [end] = useState(() => Math.floor(Date.now() / DAY_MS));
  const byDay = new Map(d.posted.map((p) => [Math.floor(new Date(p.at).getTime() / DAY_MS), p]));
  const marks = [...byDay].map(([day, p]) => ({ p, x: ((last - (end - day)) / last) * PCT })).filter((m) => m.x >= 0 && m.x <= PCT);
  if (!marks.length) return null;
  const small = marks.length > MARKS;
  return (
    <div className="mt-1 border-t border-line-light pt-3">
      <ul aria-label="Posts by day" className={`relative mx-3 ${small ? "h-4" : "h-7"}`}>
        {marks.map(({ p, x }) => (
          <li key={p.id} className="absolute top-0 -translate-x-1/2" style={{ left: `${x}%` }}>
            <button type="button" aria-label={`${when(p.at)}: ${p.text}`} title={`${when(p.at)}: ${p.text}`} onClick={() => open(p.id)} className="press block rounded-sm outline-none hover:shadow-picked focus-visible:shadow-focus">
              <PostPicture media={p.media} small className={`${small ? "size-4" : "size-7"} rounded-sm`} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AccountsTable({ rows }: { rows: Insights["accounts"] }) {
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="w-full min-w-[480px] border-collapse">
        <thead>
          <tr>
            <Th>Account</Th>
            <Th className="text-right">Posts</Th>
            <Th className="text-right">Reach</Th>
            <Th className="text-right">Engagements</Th>
            <Th className="text-right">Rate</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id}>
              <Td>
                <span className="flex items-center gap-2.5">
                  <NetworkLogo id={a.network} name={a.network_name} size={20} />
                  <span className="font-medium text-ink">{a.name}</span>
                  <span className="text-[13px] text-muted">{a.network_name}</span>
                </span>
              </Td>
              <Td className="text-right tabular-nums">{nf(a.totals.posts)}</Td>
              <Td className="text-right tabular-nums">{nf(a.totals.reach)}</Td>
              <Td className="text-right tabular-nums">{nf(a.totals.engagements)}</Td>
              <Td className="text-right text-muted tabular-nums">{rate(a.totals.engagement_rate) || "None yet"}</Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
