"use client";

// Email › Performance (docs/audienceful-gaps-plan.md G8, laid out as docs/redesign-plan.md R2): one report on the gray
// well that answers "is my email working?" for the period picked. One strip of five numbers with what changed, people
// on your lists against the period before, the best emails beside where people came from, then workflows and forms.
// Every number comes from workspace_analytics (189); opens from bots and scanners don't count. Unsubscribed is the
// share of the period's sends whose person left through that email.

import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { entryOf } from "@/lib/sources/catalog";
import { CalendarIcon, Code, Download, FormIcon, Layers, Plug, Plus, Upload, User } from "../../Icons";
import { ToolIntro } from "../ToolIntro";
import { Badge, Button, ErrorNote, IconButton, Loading, must, Page, Panel, Segmented, Td, Th, useQuery, type ViewProps } from "../ui";
import { SubscriberChart, type Point } from "./SubscriberChart";

type Counts = { sent: number; opened: number; clicked: number };
export type Analytics = {
  days: number;
  since?: string;
  people: number;
  people_before: number;
  now: Counts;
  before: Counts;
  growth: { series: Point[]; joined: number; left: number };
  emails: { id: string; name: string; subject: string; kind: string; group_id: string | null; sent: number; opened: number; clicked: number }[];
  workflows: { id: string; name: string; finished: number; started: number }[];
  sources: { source: string; n: number }[];
  forms: { id: string; name: string; fills: number; bookings: number }[];
  week: { meetings: number; fills: number; people: number; sent: number };
};
type Report = { a: Analytics; unsub: { now: number; before: number } | null };

const PERIODS = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "365", label: "12 months" },
] as const;
type Period = (typeof PERIODS)[number]["value"];
const WORDS: Record<Period, string> = { "7": "the last 7 days", "30": "the last 30 days", "90": "the last 90 days", "365": "the last 12 months" };
const PER_MILLE = 1000;
const TENTHS = 10;
const HUNDRED = 100;
const DAY_MS = 86_400_000;
/** The dashed line asks for this many periods, and keeps the first. */
const BOTH_PERIODS = 2;
const OWN: Record<string, string> = { form: "Forms", manual: "Added by hand", import: "Imports", api: "API", newsletter: "Newsletters", list: "Lists", meeting: "Meetings", booking: "Meetings", page: "Landing pages" };
const SOURCE_ICON: Record<string, React.ReactNode> = {
  form: <FormIcon size={15} />,
  import: <Upload size={15} />,
  manual: <User size={15} />,
  api: <Code size={15} />,
  meeting: <CalendarIcon size={15} />,
  booking: <CalendarIcon size={15} />,
  page: <Layers size={15} />,
};

const num = (x: number) => x.toLocaleString("en-US");
const rate = (part: number, whole: number) => (whole ? Math.round((part / whole) * PER_MILLE) / TENTHS : 0);
const pctWords = (x: number) => `${x}%`;
const sourceName = (s: string) => OWN[s] ?? entryOf(s)?.label ?? s;
const shortDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const signed = (d: number, unit = "") => `${d > 0 ? "+" : "−"}${num(Math.abs(d))}${unit}`;

export const analyticsKey = (ws: string, days: string) => `workspace_analytics:${ws}:${days}`;

/** The period's numbers, and how many people left through an email sent in it and in the period before. */
async function loadReport(sb: SupabaseClient, ws: string, days: number): Promise<Report> {
  const a = must(await sb.rpc("workspace_analytics", { p_ws: ws, p_days: days })) as Analytics;
  const since = a.since ? new Date(a.since) : new Date(Date.now() - a.days * DAY_MS);
  const before = new Date(since.getTime() - a.days * DAY_MS);
  const left = (from: Date, to: Date | null) => {
    const q = sb.from("email_messages").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("test", false).not("unsubscribed_at", "is", null).gte("sent_at", from.toISOString());
    return to ? q.lt("sent_at", to.toISOString()) : q;
  };
  const [now, prev] = await Promise.all([left(since, null), left(before, since)]);
  const unsub = now.error || prev.error ? null : { now: now.count ?? 0, before: prev.count ?? 0 };
  return { a, unsub };
}

export function AnalyticsPage(props: ViewProps) {
  const { sb, ws, navigate } = props;
  const [period, setPeriod] = useState<Period>("30");
  const r = useQuery(analyticsKey(ws.id, period), () => loadReport(sb, ws.id, Number(period)));
  const d = r.data?.a ?? null;
  const empty = d && !d.people && !d.now.sent && !d.before.sent && !d.forms.length;
  // The period before, for the dashed line: the same function over twice the days, first half.
  const twice = useQuery(d && !empty ? `workspace_analytics_prev:${ws.id}:${period}` : null, async () => {
    const x = must(await sb.rpc("workspace_analytics", { p_ws: ws.id, p_days: Number(period) * BOTH_PERIODS })) as Analytics;
    return x.growth.series.slice(0, Math.max(0, x.growth.series.length - Number(period)));
  });
  const label = PERIODS.find((p) => p.value === period)!.label;

  const actions =
    d && !empty ? (
      <>
        <Segmented label="Period" size="sm" value={period} onChange={setPeriod} options={[...PERIODS]} />
        <IconButton label="Export" onClick={() => exportCsv(r.data!, label)}>
          <Download size={15} />
        </IconButton>
      </>
    ) : null;

  if (r.error && !d)
    return (
      <Page title="Performance">
        <ErrorNote message={r.error} onRetry={r.reload} />
      </Page>
    );
  if (!d)
    return (
      <Page title="Performance">
        <Loading />
      </Page>
    );
  if (empty)
    return (
      <Page title="Performance">
        <ToolIntro
          drawing="dashboards"
          title="No numbers yet"
          lead="They show up after your first email goes out."
          action={
            <Button variant="ghost" onClick={() => navigate("emails", "campaigns")}>
              <Plus size={14} /> New campaign
            </Button>
          }
        />
      </Page>
    );

  return (
    <Page title="Performance" well actions={actions}>
      <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-4">
        <ErrorNote message={r.error} onRetry={r.reload} />
        <Strip report={r.data!} label={label} />
        <Panel>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line-light px-4 py-3">
            <h2 className="flex-1 text-[13px] font-semibold text-ink">People on your lists</h2>
            <span className="flex items-center gap-1.5 text-[12px] text-muted">
              <span aria-hidden="true" className="h-0.5 w-3 bg-ink" />
              This period
            </span>
            {twice.data?.length ? (
              <span className="flex items-center gap-1.5 text-[12px] text-muted">
                <span aria-hidden="true" className="w-3 border-t-2 border-dashed border-faint" />
                Last period
              </span>
            ) : null}
          </div>
          <div className="px-4 pt-2 pb-3">
            <SubscriberChart series={d.growth.series} before={twice.data ?? []} period={WORDS[period]} />
          </div>
        </Panel>
        <div className="flex flex-wrap gap-4">
          <Panel className="min-w-0 flex-[3_1_480px] overflow-hidden">
            <Head title="Best emails">
              <button type="button" onClick={() => navigate("emails", "campaigns")} className="rounded-sm text-[13px] text-muted hover:text-ink focus-visible:shadow-focus">
                All campaigns
              </button>
            </Head>
            {d.emails.length ? (
              <Table heads={["Email", "Opened", "Clicked"]}>
                {d.emails.map((e) => {
                  const open = openEmail(e, navigate);
                  return (
                    <Row key={e.id} onOpen={open}>
                      <Td className="whitespace-normal">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="break-words text-ink">{e.name || e.subject}</span>
                          {e.kind === "journey" ? <Badge>Workflow</Badge> : null}
                        </span>
                      </Td>
                      <Td className="text-right tabular-nums">{pctWords(rate(e.opened, e.sent))}</Td>
                      <Td className="text-right tabular-nums">{pctWords(rate(e.clicked, e.sent))}</Td>
                    </Row>
                  );
                })}
              </Table>
            ) : (
              <p className="px-4 py-4 text-[13px] text-muted">No emails sent in {WORDS[period]}.</p>
            )}
          </Panel>
          <Panel className="min-w-0 flex-[2_1_340px]">
            <Head title="Where people came from" />
            {d.sources.length ? <Bars rows={d.sources.map((s) => ({ key: s.source, name: sourceName(s.source), icon: SOURCE_ICON[s.source] ?? <Plug size={15} />, n: s.n }))} /> : <p className="px-4 py-4 text-[13px] text-muted">No one new in {WORDS[period]}.</p>}
          </Panel>
        </div>
        {d.workflows.length || d.forms.some((f) => f.fills) ? (
          <div className="flex flex-wrap gap-4">
            {d.workflows.length ? (
              <Panel className="min-w-0 flex-[1_1_400px] overflow-hidden">
                <Head title="Workflows" />
                <Table heads={["Workflow", "Started", "Finished"]}>
                  {d.workflows.map((w) => (
                    <Row key={w.id} onOpen={() => navigate("workflows", w.id)}>
                      <Td className="break-words whitespace-normal text-ink">{w.name}</Td>
                      <Td className="text-right tabular-nums">{num(w.started)}</Td>
                      <Td className="text-right tabular-nums">{num(w.finished)}</Td>
                    </Row>
                  ))}
                </Table>
              </Panel>
            ) : null}
            {d.forms.some((f) => f.fills) ? (
              <Panel className="min-w-0 flex-[1_1_400px] overflow-hidden">
                <Head title="Forms" />
                <Table heads={["Form", "Fills", "Booked"]}>
                  {d.forms
                    .filter((f) => f.fills)
                    .map((f) => (
                      <Row key={f.id} onOpen={() => navigate("forms", f.id)}>
                        <Td className="break-words whitespace-normal text-ink">{f.name}</Td>
                        <Td className="text-right tabular-nums">{num(f.fills)}</Td>
                        <Td className="text-right tabular-nums">{num(f.bookings)}</Td>
                      </Row>
                    ))}
                </Table>
              </Panel>
            ) : null}
          </div>
        ) : null}
      </div>
    </Page>
  );
}

type Tone = "up" | "down" | "same";
const TONE_CLASS: Record<Tone, string> = { up: "text-sage", down: "text-rose", same: "text-muted" };
type Cell = { label: string; value: string; note: string; tone: Tone };

/** Which way a change reads: more is good, except for people leaving. */
const toneOf = (d: number, goodWhenUp = true): Tone => {
  if (!d) return "same";
  return d > 0 === goodWhenUp ? "up" : "down";
};

/** The change in points between two rates, or "Same as before". */
function pts(now: number, before: number, goodWhenUp = true): { note: string; tone: Tone } {
  const d = Math.round((now - before) * TENTHS) / TENTHS;
  return { note: d ? signed(d, " pts") : "Same as before", tone: toneOf(d, goodWhenUp) };
}

/** Emails sent against the period before, in percent: nothing when there was none before. */
function sentNote(change: number | null, label: string) {
  if (change === null) return "";
  return change ? `${signed(change, "%")} on last ${label}` : "Same as before";
}

/** A campaign opens on its results; a workflow's email on its group's canvas. */
function openEmail(e: Analytics["emails"][number], navigate: ViewProps["navigate"]) {
  if (e.kind === "broadcast") return () => navigate("emails", `campaigns/${e.id}`);
  if (e.group_id) return () => navigate("emails", `campaigns/group/${e.group_id}`);
  return undefined;
}

function cellsOf({ a, unsub }: Report, label: string): Cell[] {
  const grew = a.people - a.people_before;
  const sentChange = a.before.sent ? Math.round(((a.now.sent - a.before.sent) / a.before.sent) * HUNDRED) : null;
  const open = rate(a.now.opened, a.now.sent);
  const click = rate(a.now.clicked, a.now.sent);
  const both = a.now.sent > 0 && a.before.sent > 0;
  const none = { note: "", tone: "same" as Tone };
  const openNote = both ? pts(open, rate(a.before.opened, a.before.sent)) : none;
  const clickNote = both ? pts(click, rate(a.before.clicked, a.before.sent)) : none;
  const unsubNow = unsub ? rate(unsub.now, a.now.sent) : 0;
  const unsubNote = unsub && both ? pts(unsubNow, rate(unsub.before, a.before.sent), false) : none;
  return [
    { label: "People on your lists", value: num(a.people), note: grew ? `${signed(grew)} since ${a.since ? shortDay(a.since) : "the start"}` : "Same as before", tone: toneOf(grew) },
    { label: "Emails sent", value: num(a.now.sent), note: sentNote(sentChange, label), tone: toneOf(sentChange ?? 0) },
    { label: "Open rate", value: a.now.sent ? pctWords(open) : "–", ...openNote },
    { label: "Click rate", value: a.now.sent ? pctWords(click) : "–", ...clickNote },
    { label: "Unsubscribed", value: unsub && a.now.sent ? pctWords(unsubNow) : "–", ...unsubNote },
  ];
}

/** The five numbers in one card, split by hairlines. */
function Strip({ report, label }: { report: Report; label: string }) {
  return (
    <Panel className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] overflow-hidden">
      {cellsOf(report, label).map((c) => (
        <div key={c.label} className="-mr-px -mb-px flex min-w-0 flex-col gap-1 border-r border-b border-line-light p-4">
          <span className="text-[12px] font-medium text-muted">{c.label}</span>
          <span className="text-[24px] leading-[30px] font-semibold tracking-[-0.02em] text-ink tabular-nums">{c.value}</span>
          <span className={`min-h-[18px] text-[12px] font-medium ${TONE_CLASS[c.tone]}`}>{c.note}</span>
        </div>
      ))}
    </Panel>
  );
}

function Head({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line-light px-4 py-3">
      <h2 className="flex-1 text-[13px] font-semibold text-ink">{title}</h2>
      {children}
    </div>
  );
}

function Table({ heads, children }: { heads: [string, ...string[]]; children: React.ReactNode }) {
  const [first, ...rest] = heads;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse [&_tbody_tr:last-child_td]:border-b-0">
        <thead>
          <tr>
            <Th>{first}</Th>
            {rest.map((h) => (
              <Th key={h} className="text-right last:pr-4">
                {h}
              </Th>
            ))}
          </tr>
        </thead>
        <tbody className="[&_td:last-child]:pr-4">{children}</tbody>
      </table>
    </div>
  );
}

function Row({ onOpen, children }: { onOpen?: () => void; children: React.ReactNode }) {
  return (
    <tr
      onClick={onOpen}
      tabIndex={onOpen ? 0 : undefined}
      onKeyDown={onOpen ? (e) => e.key === "Enter" && onOpen() : undefined}
      className={onOpen ? "cursor-pointer outline-none hover:[&>td]:bg-paper focus-visible:[&>td]:bg-paper" : ""}
    >
      {children}
    </tr>
  );
}

function Bars({ rows }: { rows: { key: string; name: string; icon: React.ReactNode; n: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <ul className="flex min-w-0 flex-col px-4 py-2">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(0,140px)_minmax(40px,1fr)_auto] items-center gap-3 py-1.5 text-[13px]">
          <span className="flex min-w-0 items-center gap-2 text-ink">
            <span className="flex shrink-0 text-muted">{r.icon}</span>
            <span className="min-w-0 break-words">{r.name}</span>
          </span>
          <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-paper-deep">
            <span className="block h-full rounded-full bg-ink" style={{ width: `${(r.n / max) * HUNDRED}%` }} />
          </span>
          <span className="min-w-10 text-right text-ink tabular-nums">{num(r.n)}</span>
        </li>
      ))}
    </ul>
  );
}

/** The report as a CSV file: the five numbers, people by day, best emails and where people came from. */
function exportCsv({ a, unsub }: Report, label: string) {
  // Doubles every quote, as CSV wants: 'say "hi"' becomes 'say ""hi""'; text without quotes stays as it is.
  const cell = (v: string | number) => (typeof v === "number" ? String(v) : `"${v.replace(/"/g, '""')}"`);
  const line = (...vs: (string | number)[]) => vs.map(cell).join(",");
  const rows = [
    line("Period", label),
    line("Number", "This period", "Period before"),
    line("People on your lists", a.people, a.people_before),
    line("Emails sent", a.now.sent, a.before.sent),
    line("Opened", a.now.opened, a.before.opened),
    line("Clicked", a.now.clicked, a.before.clicked),
    ...(unsub ? [line("Unsubscribed", unsub.now, unsub.before)] : []),
    "",
    line("Day", "People on your lists"),
    ...a.growth.series.map((p) => line(p.d.slice(0, "yyyy-mm-dd".length), p.n)),
    "",
    line("Email", "Sent", "Opened", "Clicked"),
    ...a.emails.map((e) => line(e.name || e.subject, e.sent, e.opened, e.clicked)),
    "",
    line("Came from", "People"),
    ...a.sources.map((s) => line(sourceName(s.source), s.n)),
  ];
  const url = URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv" }));
  const link = document.createElement("a");
  link.href = url;
  // Each run of spaces becomes one dash: "30 days" gives "30-days"; "7days" stays as it is.
  link.download = `performance-${label.replace(/\s+/g, "-")}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
