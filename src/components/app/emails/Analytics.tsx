"use client";

// Emails › Performance (docs/performance.md): one report on the gray well that answers "is my email working?" for the
// period picked. A strip of numbers with what changed, the emails (PerformanceEmails.tsx), contacts against the period
// before, then where they came from, workflows and forms. It holds up from no emails to millions: what shows at each
// size is in src/lib/emails/performance.ts. Every number comes from workspace_analytics (249): every kind of email, no
// tests, and opens from bots and scanners don't count.

import { useState } from "react";
import { cardsOf, num, RATES_FROM, startOf, type Counts, type Period, type Tone } from "@/lib/emails/performance";
import { entryOf } from "@/lib/sources/catalog";
import { CalendarIcon, Code, Download, FormIcon, Layers, Plug, Upload, User } from "../../Icons";
import { ToolIntro } from "../ToolIntro";
import { Button, ErrorNote, errorText, IconButton, Loading, must, Page, Panel, Segmented, Td, Th, useQuery, type ViewProps } from "../ui";
import { everyEmail, PartHead, PerformanceEmails, Row, type Sent } from "./PerformanceEmails";
import { SubscriberChart, type Point } from "./SubscriberChart";
import { Notice } from "./tx/shared";

export type Analytics = {
  days: number;
  since: string;
  people: number;
  people_before: number;
  now: Counts;
  before: Counts;
  last_at: string | null;
  domain: boolean;
  paused: { campaigns: boolean; tx: boolean } | null;
  recent: Sent[];
  growth: { series: Point[]; before: Point[] };
  workflows: { id: string; name: string; finished: number; started: number }[];
  sources: { source: string; n: number }[];
  forms: { id: string; name: string; fills: number; bookings: number }[];
};

const PERIODS = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "365", label: "12 months" },
] as const satisfies { value: Period; label: string }[];
const WORDS: Record<Period, string> = { "7": "the last 7 days", "30": "the last 30 days", "90": "the last 90 days", "365": "the last 12 months" };
const OWN: Record<string, string> = { form: "Forms", manual: "Added manually", import: "Imports", api: "API", newsletter: "Newsletters", list: "Lists", meeting: "Meetings", booking: "Meetings", page: "Landing pages" };
const SOURCE_ICON: Record<string, React.ReactNode> = {
  form: <FormIcon size={15} />,
  import: <Upload size={15} />,
  manual: <User size={15} />,
  api: <Code size={15} />,
  meeting: <CalendarIcon size={15} />,
  booking: <CalendarIcon size={15} />,
  page: <Layers size={15} />,
};

const sourceName = (s: string) => OWN[s] ?? entryOf(s)?.label ?? s;
const shortDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
export const analyticsKey = (ws: string, days: string) => `workspace_analytics:${ws}:${days}`;

export function AnalyticsPage(props: ViewProps) {
  const { sb, ws, role, navigate } = props;
  const [period, setPeriod] = useState<Period>("30");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState("");
  const r = useQuery(analyticsKey(ws.id, period), async () => must(await sb.rpc("workspace_analytics", { p_ws: ws.id, p_days: Number(period) })) as Analytics);
  const d = r.data;
  const label = PERIODS.find((p) => p.value === period)!.label;

  if (!d)
    return (
      <Page title="Performance">
        <ErrorNote message={r.error} onRetry={r.reload} />
        {r.error ? null : <Loading />}
      </Page>
    );
  const start = startOf(d);
  if (start)
    return (
      <Page title="Performance">
        {start === "domain" ? (
          <ToolIntro
            drawing="domains"
            title="Send from your own domain"
            lead="Add your domain first. Results appear here after you send."
            action={role === "owner" ? <Button onClick={() => navigate("emails", "domains/new")}>Add domain</Button> : null}
          />
        ) : (
          <ToolIntro drawing="dashboards" title="No emails sent yet" lead="Results appear here after your first campaign, workflow or transactional email." action={<Button onClick={() => navigate("workflows")}>Open Workflows</Button>} />
        )}
      </Page>
    );

  const save = async () => {
    setSaving(true);
    setFailed("");
    try {
      exportCsv(d, label, await everyEmail(sb, ws.id, Number(period)));
    } catch (e) {
      setFailed(errorText(e));
    } finally {
      setSaving(false);
    }
  };
  const forms = d.forms.filter((f) => f.fills);
  const paused = d.paused?.campaigns && d.paused.tx ? "Sending is paused." : d.paused?.campaigns ? "Campaigns and workflows are paused." : d.paused?.tx ? "Transactional emails are paused." : "";
  return (
    <Page
      title="Performance"
      well
      actions={
        <>
          <Segmented label="Period" size="sm" value={period} onChange={setPeriod} options={[...PERIODS]} />
          <IconButton label="Export" disabled={saving} onClick={() => void save()}>
            <Download size={15} />
          </IconButton>
        </>
      }
    >
      <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-4">
        <ErrorNote message={r.error || failed} onRetry={r.error ? r.reload : () => void save()} />
        {paused ? (
          <Panel className="shrink-0 overflow-hidden">
            <Notice
              action={
                <Button size="sm" variant="ghost" onClick={() => navigate("emails", "transactional/logs")}>
                  View details
                </Button>
              }
            >
              <b className="font-medium">{paused}</b> New emails are held.
            </Notice>
          </Panel>
        ) : null}
        <Strip report={d} label={label} />
        <PerformanceEmails {...props} period={period} onPeriod={setPeriod} sent={d.now.sent} recent={d.recent} lastAt={d.last_at} domain={d.domain} words={WORDS[period]} />
        {d.people >= RATES_FROM || d.now.sent >= RATES_FROM ? (
          <Panel>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line-light px-4 py-3">
              <h2 className="flex-1 text-[16px] font-bold tracking-[-0.018em] text-ink">Contacts</h2>
              <span className="flex items-center gap-1.5 text-[12px] text-muted">
                <span aria-hidden="true" className="h-0.5 w-3 bg-data" />
                This period
              </span>
              <span className="flex items-center gap-1.5 text-[12px] text-muted">
                <span aria-hidden="true" className="h-0.5 w-3 bg-line-strong" />
                Last period
              </span>
            </div>
            <div className="px-4 pt-2 pb-3">
              <SubscriberChart series={d.growth.series} before={d.growth.before} period={WORDS[period]} />
            </div>
          </Panel>
        ) : null}
        <div className="flex flex-wrap gap-4">
          <Panel className="min-w-0 flex-[1_1_340px]">
            <PartHead title="Contact sources" />
            {d.sources.length ? (
              <Sources rows={d.sources.map((s) => ({ key: s.source, name: sourceName(s.source), icon: SOURCE_ICON[s.source] ?? <Plug size={15} />, n: s.n }))} />
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 text-[13px] text-muted">
                <span className="min-w-0">{d.people ? `No new contacts in ${WORDS[period]}.` : "No contacts yet."}</span>
                {d.people ? null : (
                  <Button variant="ghost" size="sm" onClick={() => navigate("emails", "audiences")}>
                    Add contacts
                  </Button>
                )}
              </div>
            )}
          </Panel>
          {d.workflows.length ? (
            <Panel className="min-w-0 flex-[1_1_340px] overflow-hidden">
              <PartHead title="Workflows" />
              <Table heads={["Workflow", "Started", "Finished"]}>
                {d.workflows.map((w) => (
                  <Row key={w.id} onOpen={() => navigate("workflows", w.id)}>
                    <Td className="font-semibold break-words whitespace-normal! text-ink">{w.name}</Td>
                    <Td className="text-right tabular-nums">{num(w.started)}</Td>
                    <Td className="text-right tabular-nums">{num(w.finished)}</Td>
                  </Row>
                ))}
              </Table>
            </Panel>
          ) : null}
          {forms.length ? (
            <Panel className="min-w-0 flex-[1_1_340px] overflow-hidden">
              <PartHead title="Forms" />
              <Table heads={["Form", "Submissions"]}>
                {forms.map((f) => (
                  <Row key={f.id} onOpen={() => navigate("forms", f.id)}>
                    <Td className="font-semibold break-words whitespace-normal! text-ink">{f.name}</Td>
                    <Td className="text-right tabular-nums">{num(f.fills)}</Td>
                  </Row>
                ))}
              </Table>
            </Panel>
          ) : null}
        </div>
      </div>
    </Page>
  );
}

const TONE_CLASS: Record<Tone, string> = { up: "text-sage", down: "text-rose", same: "text-muted" };

/** The numbers in one card, split by hairlines. A shortened one shows in full on hover. */
function Strip({ report, label }: { report: Analytics; label: string }) {
  return (
    <Panel className="grid shrink-0 grid-cols-[repeat(auto-fit,minmax(150px,1fr))] overflow-hidden">
      {cardsOf(report, label, shortDay(report.since)).map((c) => (
        <div key={c.label} className="-mr-px -mb-px flex min-w-0 flex-col gap-1 border-r border-b border-line-light p-4">
          <span className="text-[12px] font-medium text-muted">{c.label}</span>
          <span title={c.full} className="text-[34px] leading-none font-bold tracking-[-0.04em] text-ink tabular-nums">
            {c.value}
          </span>
          <span className={`min-h-[18px] text-[12px] font-medium ${TONE_CLASS[c.tone]}`}>{c.note}</span>
        </div>
      ))}
    </Panel>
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

/** Where people came from: each source and its count. */
function Sources({ rows }: { rows: { key: string; name: string; icon: React.ReactNode; n: number }[] }) {
  return (
    <ul className="flex min-w-0 flex-col px-4 py-1">
      {rows.map((r) => (
        <li key={r.key} className="flex min-h-10 min-w-0 items-center gap-2.5 border-b border-line-light text-[13px] text-ink last:border-b-0">
          <span className="flex shrink-0 text-muted">{r.icon}</span>
          <span className="min-w-0 flex-1 break-words">{r.name}</span>
          <span className="tabular-nums">{num(r.n)}</span>
        </li>
      ))}
    </ul>
  );
}

/** The report as a CSV file: the numbers, contacts by day, every email and where contacts came from. */
function exportCsv(a: Analytics, label: string, emails: Awaited<ReturnType<typeof everyEmail>>) {
  // Doubles every quote, as CSV wants: 'say "hi"' becomes 'say ""hi""'; text without quotes stays as it is.
  const cell = (v: string | number) => (typeof v === "number" ? String(v) : `"${v.replace(/"/g, '""')}"`);
  const line = (...vs: (string | number)[]) => vs.map(cell).join(",");
  const rows = [
    line("Period", label),
    line("Number", "This period", "Previous period"),
    line("Contacts", a.people, a.people_before),
    line("Emails sent", a.now.sent, a.before.sent),
    line("Delivered", a.now.delivered, a.before.delivered),
    line("Opens tracked", a.now.tracked, a.before.tracked),
    line("Opened", a.now.opened, a.before.opened),
    line("Clicks tracked", a.now.clickable, a.before.clickable),
    line("Clicked", a.now.clicked, a.before.clicked),
    line("Unsubscribed", a.now.unsubscribed, a.before.unsubscribed),
    "",
    line("Day", "Contacts"),
    ...a.growth.series.map((p) => line(p.d.slice(0, "yyyy-mm-dd".length), p.n)),
    "",
    line("Email", "Type", "Sent", "Delivered", "Opens tracked", "Opened", "Clicks tracked", "Clicked"),
    ...emails.map((e) => line(e.name, e.kind, e.sent, e.delivered, e.tracked, e.opened, e.clickable, e.clicked)),
    "",
    line("Source", "Contacts"),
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
