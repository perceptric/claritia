"use client";

// A campaign's Performance tab (docs/campaign-page-plan.md Part 4), a report on the gray well: one strip of numbers
// (sent, delivered, opened, clicked, unsubscribed, booked), opens or clicks by the hour over the first 48 hours
// (email_campaign_timeline), clicks on each link, the A/B test (176), and who booked a meeting or filled a form within a
// week of clicking (email_campaign_results). A draft, or an email with nothing sent yet, shows one line and the way back
// to Overview. While it sends, the numbers fetch again every 10 seconds.

import { useId, useState } from "react";
import type { Campaign } from "../Campaigns";
import { useNow } from "../../meetings/parts";
import { dayWords } from "../ListBar";
import { Badge, Button, ErrorNote, Loading, must, Panel, Segmented, Td, Th, timeAgo, usePoll, useQuery } from "../../ui";
import { hoursSoFar, rate, statCells, TIMELINE_HOURS, type Hour } from "./results";
import type { CampaignProps } from "./types";

type ResultPerson = { contact: string; name: string; email: string; what: string; at: string };
type ResultVersion = { key: string; subject: string; people: number; sent: number; opened: number; clicked: number; winner: boolean };
type ResultLink = { url: string; people: number; clicks?: number };
type ResultData = { counts: Campaign | null; booked: ResultPerson[]; filled: ResultPerson[]; links: ResultLink[]; versions?: ResultVersion[] | null } | null;
type Timeline = { start: string; hours: Hour[] };
type Metric = "opened" | "clicked";

const RESULTS_STALE_MS = 30_000;
const LIVE = new Set(["sending", "testing"]);
const PICKS: { value: Metric; label: string }[] = [
  { value: "opened", label: "Opens" },
  { value: "clicked", label: "Clicks" },
];
const CHART_TITLE: Record<Metric, string> = { opened: "Opens over the first 48 hours", clicked: "Clicks over the first 48 hours" };
const num = (x: number) => x.toLocaleString("en-US");
const pct = (part: number, whole: number) => (whole ? `${rate(part, whole)}%` : "–");
// Drops the scheme for showing a link short: "https://acme.com/x" gives "acme.com/x"; "acme.com/x" stays as it is.
// https://regex101.com/?flavor=javascript&regex=%5Ehttps%3F%3A%5C%2F%5C%2F&testString=https%3A%2F%2Facme.com%2Fx%0Aacme.com%2Fx
const SCHEME = /^https?:\/\//;

export const resultsKey = (email: string) => `email_results:${email}`;

/** The campaign's Performance tab. */
export function Performance(props: CampaignProps) {
  if (props.draft) return <NotSent openTab={props.openTab} />;
  return <Report {...props} />;
}

/** A draft, or an email with nothing sent yet: one line and the way to Overview. Recipients uses it too. */
export function NotSent({ openTab }: Pick<CampaignProps, "openTab">) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      <p className="text-[13px] text-muted">Shows once it&apos;s sent</p>
      <Button variant="ghost" size="sm" onClick={() => openTab("overview")}>
        Go to Overview
      </Button>
    </div>
  );
}

function Report({ sb, ws, row, openTab }: CampaignProps) {
  const r = useQuery(resultsKey(row.id), async () => must(await sb.rpc("email_campaign_results", { p_ws: ws.id, p_email: row.id })) as ResultData, { staleMs: RESULTS_STALE_MS });
  const c = r.data?.counts ?? null;
  const t = useQuery(c?.sent ? `email_campaign_timeline:${row.id}` : null, async () => must(await sb.rpc("email_campaign_timeline", { p_ws: ws.id, p_email: row.id })) as Timeline, { staleMs: RESULTS_STALE_MS });
  usePoll(
    () => {
      r.reload();
      t.reload();
    },
    !!c && LIVE.has(c.status),
  );
  const [pick, setPick] = useState<Metric>("opened");
  const now = useNow();

  if (r.error && !r.data) return <ErrorNote message={r.error} onRetry={r.reload} className="m-4" />;
  if (!r.loaded) return <Loading />;
  const d = r.data;
  if (!d || !c) return <ErrorNote message="This email is gone." className="m-4" />;
  if (!c.sent) return <NotSent openTab={openTab} />;

  const versions = d.versions ?? [];
  return (
    <div className="min-h-full bg-paper px-4 py-4 md:px-6">
      <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-4">
        {c.first_sent ? (
          <p className="text-[13px] text-muted">
            {c.status === "sent" ? "Sent" : "Started"} {dayWords(c.first_sent, true)}
          </p>
        ) : null}
        <Strip counts={c} />
        <Panel>
          <Head title={CHART_TITLE[pick]}>
            <Segmented label="Show" size="sm" value={pick} onChange={setPick} options={PICKS} />
          </Head>
          <div className="px-4 pt-2 pb-3">
            {t.error && !t.data ? <ErrorNote message={t.error} onRetry={t.reload} /> : null}
            {t.data ? <HourChart hours={hoursSoFar(t.data.hours, t.data.start, now)} pick={pick} /> : null}
            {!t.data && !t.error ? <div className="anim-shimmer h-[220px] rounded-md bg-paper-deep" /> : null}
          </div>
        </Panel>
        {d.links.length || versions.length ? (
          <div className="flex flex-wrap gap-4">
            {d.links.length ? <Links links={d.links} /> : null}
            {versions.length ? <Versions versions={versions} by={c.ab?.by === "opens" ? "opens" : "clicks"} /> : null}
          </div>
        ) : null}
        {d.booked.length || d.filled.length ? (
          <div className="flex flex-wrap gap-4">
            {d.booked.length ? <People title="Booked a meeting" list={d.booked} /> : null}
            {d.filled.length ? <People title="Filled a form" list={d.filled} /> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** The six numbers in one card, split by hairlines, as Email › Performance's strip. */
function Strip({ counts }: { counts: Campaign }) {
  return (
    <Panel className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] overflow-hidden">
      {statCells(counts).map((s) => (
        <div key={s.label} className="-mr-px -mb-px flex min-w-0 flex-col gap-1 border-r border-b border-line-light p-4">
          <span className="text-[12px] font-medium text-muted">{s.label}</span>
          <span className="text-[24px] leading-[30px] font-semibold tracking-[-0.02em] text-ink tabular-nums">{s.value}</span>
          <span className="min-h-[18px] text-[12px] text-muted tabular-nums">{s.note}</span>
        </div>
      ))}
    </Panel>
  );
}

function Head({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line-light px-4 py-3">
      <h2 className="min-w-0 flex-1 text-[13px] font-semibold text-ink">{title}</h2>
      {children}
    </div>
  );
}

// The hour chart, built like SubscriberChart: a black line over a light fill, hairline guides, the hours under it, and
// one hour's numbers above it on hover or with the arrow keys once it has focus. The axis is always 48 hours, so an
// email sent this morning draws a line that stops at the present hour.

const W = 880;
const H = 200;
const PAD = 8;
const INNER = H - PAD - PAD;
const PCT = 100;
const GUIDE_COUNT = 4;
const GUIDES = Array.from({ length: GUIDE_COUNT }, (_, i) => i / (GUIDE_COUNT - 1));
const ROOM = 1.1;
const TICK_EVERY = 12;
const TICKS = Array.from({ length: TIMELINE_HOURS / TICK_EVERY + 1 }, (_, i) => i * TICK_EVERY);
const tickWords = (h: number) => (h ? `${h} h` : "Sent");
const hourWords = (h: number) => (h ? `After ${h} h` : "At send");

function HourChart({ hours, pick }: { hours: Hour[]; pick: Metric }) {
  const [at, setAt] = useState<number | null>(null);
  const id = useId();
  const last = hours.length - 1;
  const end = hours[last];
  if (!end) return null;
  const top = Math.max(1, ...hours.map((p) => p[pick])) * ROOM;
  const x = (h: number) => (h / TIMELINE_HOURS) * W;
  const y = (v: number) => PAD + (1 - v / top) * INNER;
  const line = hours.map((p, i) => `${i ? "L" : "M"}${x(p.h).toFixed(1)} ${y(p[pick]).toFixed(1)}`).join(" ");
  const summary = `${num(end[pick])} ${end[pick] === 1 ? "person" : "people"} ${pick} within ${end.h} hours of sending.`;
  const shown = at === null ? null : (hours[at] ?? null);
  const move = (i: number) => setAt(Math.max(0, Math.min(last, i)));
  const onKey = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step) move((at ?? last) + step);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(last);
    else if (e.key === "Escape") setAt(null);
    else return;
    e.preventDefault();
  };
  const onPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    move(Math.round(((e.clientX - box.left) / Math.max(1, box.width)) * TIMELINE_HOURS));
  };
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p id={`${id}-read`} aria-live="polite" className="min-h-5 text-[12px] text-muted tabular-nums">
        {shown ? (
          <>
            <span className="text-ink">{hourWords(shown.h)}</span>: {num(shown.opened)} opened, {num(shown.clicked)} clicked
          </>
        ) : null}
      </p>
      <div
        tabIndex={0}
        role="img"
        aria-label={summary}
        aria-describedby={`${id}-read`}
        onKeyDown={onKey}
        onPointerMove={onPointer}
        onPointerLeave={() => setAt(null)}
        onBlur={() => setAt(null)}
        className="relative cursor-crosshair rounded-md outline-none focus-visible:shadow-focus"
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-[200px] w-full text-ink" aria-hidden="true">
          {GUIDES.map((g) => (
            <line key={g} x1="0" x2={W} y1={PAD + g * INNER} y2={PAD + g * INNER} className="stroke-line-light" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          ))}
          <path d={`${line} L${x(end.h)} ${H} L0 ${H}Z`} className="fill-ink/[0.04]" />
          <path d={line} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          {shown ? <line x1={x(shown.h)} x2={x(shown.h)} y1={0} y2={H} className="stroke-line-strong" strokeWidth="1" vectorEffect="non-scaling-stroke" /> : null}
        </svg>
        {shown ? (
          <span aria-hidden="true" className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink shadow-[0_0_0_2px_var(--color-card)]" style={{ left: `${(x(shown.h) / W) * PCT}%`, top: `${(y(shown[pick]) / H) * PCT}%` }} />
        ) : null}
      </div>
      <div aria-hidden="true" className="flex justify-between gap-2 pt-1 text-[12px] text-faint tabular-nums">
        {TICKS.map((h) => (
          <span key={h}>{tickWords(h)}</span>
        ))}
      </div>
    </div>
  );
}

/** Each link once, across versions, with its clicks and the people who clicked it. */
function Links({ links }: { links: ResultLink[] }) {
  return (
    <Panel className="min-w-0 flex-[3_1_420px] overflow-hidden">
      <Head title="Link clicks" />
      <div className="overflow-x-auto">
        <table className="w-full border-collapse [&_tbody_tr:last-child_td]:border-b-0">
          <thead>
            <tr>
              <Th>Link</Th>
              <Th className="text-right">Clicks</Th>
              <Th className="pr-4 text-right">People</Th>
            </tr>
          </thead>
          <tbody>
            {links.map((l) => (
              <tr key={l.url}>
                <Td className="w-full max-w-0">
                  <span className="block truncate text-text" title={l.url}>
                    {l.url.replace(SCHEME, "")}
                  </span>
                </Td>
                <Td className="text-right tabular-nums">{l.clicks === undefined ? "–" : num(l.clicks)}</Td>
                <Td className="pr-4 text-right tabular-nums">{num(l.people)}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/** An A/B test (176): each version in the test, its rates, and the winner. The rate the test is judged by is darker. */
function Versions({ versions, by }: { versions: ResultVersion[]; by: "clicks" | "opens" }) {
  const winner = versions.find((v) => v.winner);
  return (
    <Panel className="min-w-0 flex-[2_1_360px] overflow-hidden">
      <Head title="A/B test">
        {winner ? (
          <Badge tone="green" dot>
            {winner.key} won
          </Badge>
        ) : null}
      </Head>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] border-collapse [&_tbody_tr:last-child_td]:border-b-0">
          <thead>
            <tr>
              <Th>Version</Th>
              <Th>Subject</Th>
              <Th className="text-right">Sent</Th>
              <Th className="text-right">Opened</Th>
              <Th className="pr-4 text-right">Clicked</Th>
            </tr>
          </thead>
          <tbody>
            {versions.map((v) => (
              <tr key={v.key}>
                <Td className="font-semibold text-ink">{v.key}</Td>
                <Td className="break-words whitespace-normal text-ink">{v.subject}</Td>
                <Td className="text-right tabular-nums">{num(v.sent)}</Td>
                <Td className={`text-right tabular-nums ${by === "opens" ? "font-medium text-ink" : ""}`}>{pct(v.opened, v.sent)}</Td>
                <Td className={`pr-4 text-right tabular-nums ${by === "clicks" ? "font-medium text-ink" : ""}`}>{pct(v.clicked, v.sent)}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/** People who booked a meeting or filled a form within a week of clicking. */
function People({ title, list }: { title: string; list: ResultPerson[] }) {
  return (
    <Panel className="flex min-w-0 flex-1 basis-[320px] flex-col overflow-hidden">
      <Head title={title}>
        <span className="text-[12px] text-muted tabular-nums">{num(list.length)}</span>
      </Head>
      <ul className="flex flex-col">
        {list.map((p, i) => (
          <li key={`${p.contact}-${i}`} className="flex items-start gap-3 border-b border-line-light px-4 py-2.5 last:border-b-0">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[13px] break-words text-ink">{p.name || p.email}</span>
              <span className="text-[12px] break-words text-muted">{p.what}</span>
            </span>
            <span className="shrink-0 text-[12px] text-muted">{timeAgo(p.at)}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
