"use client";

// Analytics (docs/audienceful-gaps-plan.md G8): one page that answers "is my email working?" for the period picked.
// Four numbers with their change, list growth, then the best emails, workflows, where people came from and forms.
// Every number comes from workspace_analytics (189); opens from bots and scanners don't count.

import { useState } from "react";
import { entryOf } from "@/lib/sources/catalog";
import { StatCards, type StatCard } from "../StatCards";
import { ToolIntro } from "../ToolIntro";
import { Button, ErrorNote, Loading, must, Page, Segmented, useQuery, type ViewProps } from "../ui";
import { SubscriberChart } from "./SubscriberChart";

type Counts = { sent: number; opened: number; clicked: number };
export type Analytics = {
  days: number;
  people: number;
  people_before: number;
  now: Counts;
  before: Counts;
  growth: { series: { d: string; n: number }[]; joined: number; left: number };
  emails: { id: string; name: string; subject: string; kind: string; group_id: string | null; sent: number; opened: number; clicked: number }[];
  workflows: { id: string; name: string; finished: number; started: number }[];
  sources: { source: string; n: number }[];
  forms: { id: string; name: string; fills: number; bookings: number }[];
  week: { meetings: number; fills: number; people: number; sent: number };
};

const PERIODS = [
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "365", label: "12 months" },
] as const;
type Period = (typeof PERIODS)[number]["value"];
const WORDS: Record<Period, string> = { "30": "the last 30 days", "90": "the last 90 days", "365": "the last 12 months" };
const PER_MILLE = 1000;
const TENTHS = 10;
const OWN: Record<string, string> = { form: "Forms", manual: "Added by hand", import: "Imports", api: "API", newsletter: "Newsletters", list: "Lists" };

const num = (x: number) => x.toLocaleString("en-US");
const rate = (part: number, whole: number) => (whole ? Math.round((part / whole) * PER_MILLE) / TENTHS : 0);
const pctWords = (x: number) => `${x}%`;
const sourceName = (s: string) => OWN[s] ?? entryOf(s)?.label ?? s;

/** The change from the period before: in people, or in points for a rate. */
function change(now: number, before: number, unit: "" | " pts"): string {
  const d = Math.round((now - before) * TENTHS) / TENTHS;
  if (!d) return "No change";
  return `${d > 0 ? "+" : "−"}${num(Math.abs(d))}${unit} vs before`;
}

export const analyticsKey = (ws: string, days: string) => `workspace_analytics:${ws}:${days}`;

export function AnalyticsPage(props: ViewProps) {
  const { sb, ws, navigate } = props;
  const [period, setPeriod] = useState<Period>("30");
  const a = useQuery(analyticsKey(ws.id, period), async () => must(await sb.rpc("workspace_analytics", { p_ws: ws.id, p_days: Number(period) })) as Analytics);
  const d = a.data;
  const empty = d && !d.people && !d.now.sent && !d.before.sent && !d.forms.length;

  return (
    <Page title="Analytics" actions={d && !empty ? <Segmented label="Period" size="sm" value={period} onChange={setPeriod} options={[...PERIODS]} /> : null}>
      {a.error ? <ErrorNote message={a.error} onRetry={a.reload} /> : null}
      {!a.loaded ? (
        <Loading />
      ) : !d ? null : empty ? (
        <ToolIntro
          title={"See if your email is working.\nOpens, clicks and list growth show here once you send."}
          sketch="cards"
          action={
            <Button onClick={() => navigate("emails", "campaigns")}>Start a campaign</Button>
          }
        />
      ) : (
        <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-4">
          <StatCards cards={cards(d)} />
          <Card
            title="People on your lists"
            aside={
              <span className="text-[12.5px] text-muted tabular-nums">
                {num(d.growth.joined)} joined, {num(d.growth.left)} left
              </span>
            }
          >
            <SubscriberChart series={d.growth.series} period={WORDS[period]} />
          </Card>
          <div className={`grid min-w-0 items-start gap-4 ${[d.emails.length, d.workflows.length, d.sources.length, d.forms.some((f) => f.fills)].filter(Boolean).length > 1 ? "lg:grid-cols-2" : ""}`}>
            {d.emails.length ? (
              <Card title="Best emails">
                <Rows
                  rows={d.emails.map((e) => ({
                    key: e.id,
                    name: e.name,
                    value: `${pctWords(rate(e.clicked, e.sent))} clicked`,
                    sub: `${num(e.sent)} sent, ${pctWords(rate(e.opened, e.sent))} opened`,
                    open: e.group_id ? () => navigate("emails", `campaigns/group/${e.group_id}`) : undefined,
                  }))}
                />
              </Card>
            ) : null}
            {d.workflows.length ? (
              <Card title="Workflows">
                <Rows rows={d.workflows.map((w) => ({ key: w.id, name: w.name, value: `${num(w.finished)} finished`, sub: `${num(w.started)} started`, open: () => navigate("emails", `automations/${w.id}`) }))} />
              </Card>
            ) : null}
            {d.sources.length ? (
              <Card title="Where people came from">
                <Bars rows={d.sources.map((s) => ({ key: s.source, name: sourceName(s.source), n: s.n }))} />
              </Card>
            ) : null}
            {d.forms.some((f) => f.fills) ? (
              <Card title="Forms">
                <Rows rows={d.forms.filter((f) => f.fills).map((f) => ({ key: f.id, name: f.name, value: `${num(f.fills)} ${f.fills === 1 ? "fill" : "fills"}`, sub: `${num(f.bookings)} booked`, open: () => navigate("forms", f.id) }))} />
              </Card>
            ) : null}
          </div>
        </div>
      )}
    </Page>
  );
}

function cards(d: Analytics): StatCard[] {
  const open = rate(d.now.opened, d.now.sent);
  const click = rate(d.now.clicked, d.now.sent);
  return [
    { label: "People on your lists", value: d.people, note: change(d.people, d.people_before, "") },
    { label: "Emails sent", value: d.now.sent, note: change(d.now.sent, d.before.sent, "") },
    { label: "Open rate", value: d.now.sent ? open : "–", format: pctWords, note: d.now.sent && d.before.sent ? change(open, rate(d.before.opened, d.before.sent), " pts") : undefined },
    { label: "Click rate", value: d.now.sent ? click : "–", format: pctWords, note: d.now.sent && d.before.sent ? change(click, rate(d.before.clicked, d.before.sent), " pts") : undefined },
  ];
}

type Row = { key: string; name: string; value: string; sub: string; open?: () => void };

function Rows({ rows }: { rows: Row[] }) {
  return (
    <ul className="-mx-2 flex min-w-0 flex-col">
      {rows.map((r) => {
        const body = (
          <>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="min-w-0 text-[13.5px] text-ink">{r.name}</span>
              <span className="text-[12px] text-muted tabular-nums">{r.sub}</span>
            </span>
            <span className="shrink-0 text-[13px] text-ink tabular-nums">{r.value}</span>
          </>
        );
        return (
          <li key={r.key} className="border-b border-line last:border-b-0">
            {r.open ? (
              <button type="button" onClick={r.open} className="press flex w-full min-w-0 items-center gap-3 rounded-md px-2 py-2.5 text-left hover:bg-hover focus-visible:shadow-focus">
                {body}
              </button>
            ) : (
              <div className="flex min-w-0 items-center gap-3 px-2 py-2.5">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Bars({ rows }: { rows: { key: string; name: string; n: number }[] }) {
  const max = Math.max(...rows.map((r) => r.n));
  return (
    <ul className="flex min-w-0 flex-col gap-2.5">
      {rows.map((r) => (
        <li key={r.key} className="flex min-w-0 flex-col gap-1">
          <span className="flex min-w-0 flex-wrap justify-between gap-2 text-[13px]">
            <span className="min-w-0 text-ink">{r.name}</span>
            <span className="text-muted tabular-nums">{num(r.n)}</span>
          </span>
          <span aria-hidden="true" className="h-1.5 rounded-full bg-paper-deep">
            <span className="block h-full rounded-full bg-ink/70" style={{ width: `${(r.n / max) * 100}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}

function Card({ title, aside, children }: { title: React.ReactNode; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-xl bg-card p-5 shadow-rest">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[13.5px] font-medium text-ink">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}
