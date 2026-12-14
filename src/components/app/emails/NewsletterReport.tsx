"use client";

// One sent issue's report (docs/newsletter-v2-plan.md W2.4), at newsletters/<topic>/issues/<email>. Overview: the six
// counts with their rates (by people), each opening Activity filtered to it; opens and clicks over the first 7 days;
// each link's clicks. Activity: one row per event with filters, a search and a CSV of what's shown. Opens by Apple's
// privacy proxy and scanners are counted apart (183). "Send to people who didn't open" makes one draft per issue.

import { useState } from "react";
import { X } from "../../Icons";
import { askText } from "../Dialogs";
import { Select } from "../Select";
import { Badge, Button, ErrorNote, errorText, Input, invalidate, Loading, must, Page, Segmented, Td, Th, useDebounced, useQuery, type ViewProps } from "../ui";
import { useNow } from "../meetings/parts";
import { Card, n, overviewKey, pct, shortDay, type Pub } from "./newsletterParts";

type Kind = "delivered" | "opened" | "clicked" | "unsubscribed" | "complained" | "bounced";
type Counts = Record<Kind | "sent" | "bot_opened", number>;
type Report = {
  id: string;
  at: string;
  subject: string;
  hidden: boolean;
  counts: Counts;
  series: { h: number; opens: number; clicks: number }[];
  links: { i: number; url: string; people: number; clicks: number }[];
  nonopeners: number;
  resend_after: string;
  resend: { id: string; status: string; subject: string; group_id: string } | null;
  resend_of: string | null;
};
type Row = { at: string; kind: Kind; email: string | null; name: string | null; url: string | null; link: number | null; bot: boolean };
type Activity = { total: number; rows: Row[] };
type Filter = { kind: Kind | ""; link: number | null; q: string };

const PAGE = 50;
const EXPORT_MAX = 5000;
const SERIES_W = 600;
const SERIES_H = 120;
const PAD = 6;
const HOURS_PER_DAY = 24;
const STEP_HOURS = 6;
const KINDS: { kind: Kind; label: string; verb: string }[] = [
  { kind: "delivered", label: "Delivered", verb: "Delivered" },
  { kind: "opened", label: "Opened", verb: "Opened" },
  { kind: "clicked", label: "Clicked", verb: "Clicked" },
  { kind: "unsubscribed", label: "Unsubscribed", verb: "Unsubscribed" },
  { kind: "complained", label: "Marked as spam", verb: "Marked as spam" },
  { kind: "bounced", label: "Bounced", verb: "Bounced" },
];
const VERB = Object.fromEntries(KINDS.map((k) => [k.kind, k.verb])) as Record<Kind, string>;
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export function IssueReport(props: ViewProps & { pub: Pub; issue: string }) {
  const { sb, ws, pub, issue, navigate } = props;
  const report = useQuery(`newsletter_issue_report:${issue}`, async () => must(await sb.rpc("newsletter_issue_report", { p_email: issue })) as Report);
  const [tab, setTab] = useState<"overview" | "activity">("overview");
  const [filter, setFilter] = useState<Filter>({ kind: "", link: null, q: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const now = useNow();
  const back = () => navigate("emails", `newsletters/${pub.topic_id}`);
  if (!report.loaded) return <Loading />;
  const r = report.data;
  if (report.error || !r)
    return (
      <Page title="Issue" back={{ label: pub.name, onClick: back }}>
        <ErrorNote message={report.error || "Issue not found"} onRetry={report.reload} />
      </Page>
    );
  const open = (f: Partial<Filter>) => {
    setFilter({ kind: "", link: null, q: "", ...f });
    setTab("activity");
  };
  const ready = new Date(r.resend_after).getTime() <= now;
  const resend = async () => {
    const subject = (await askText("Subject for people who didn't open", { initial: r.subject, ok: "Make draft" }))?.trim();
    if (!subject) return;
    setBusy(true);
    setError("");
    try {
      const made = must(await sb.rpc("newsletter_issue_resend", { p_email: r.id, p_subject: subject })) as { id: string; group_id: string };
      invalidate(overviewKey(ws.id));
      navigate("emails", `campaigns/group/${made.group_id}`, `pick=${made.id}`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const action = r.resend_of ? null : r.resend ? (
    <Button variant="ghost" onClick={() => navigate("emails", `campaigns/group/${r.resend!.group_id}`, `pick=${r.resend!.id}`)}>
      Open the resend
    </Button>
  ) : (
    <Button variant="ghost" onClick={() => void resend()} busy={busy} disabled={!ready || !r.nonopeners} title={!ready ? `From ${shortDay(r.resend_after)}` : undefined}>
      Send to people who didn&apos;t open{ready && r.nonopeners ? ` (${n(r.nonopeners)})` : ""}
    </Button>
  );
  return (
    <Page title={r.subject || "No subject"} back={{ label: pub.name, onClick: back }} actions={action}>
      <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
            Sent {when(r.at)}
            {r.resend_of ? <Badge tone="gray">Resend</Badge> : null}
            {!ready && !r.resend_of && !r.resend ? <span>· Resend to people who didn&apos;t open from {shortDay(r.resend_after)}</span> : null}
          </p>
          <Segmented label="Report" size="sm" value={tab} onChange={setTab} options={[{ value: "overview", label: "Overview" }, { value: "activity", label: "Activity" }]} />
        </div>
        <ErrorNote message={error} onClose={() => setError("")} />
        {tab === "overview" ? <Overview r={r} onOpen={open} /> : <ActivityView {...props} r={r} filter={filter} setFilter={setFilter} />}
      </div>
    </Page>
  );
}

function Overview({ r, onOpen }: { r: Report; onOpen: (f: Partial<Filter>) => void }) {
  const c = r.counts;
  const cto = pct(c.clicked, c.opened);
  return (
    <>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {KINDS.map((k) => (
          <li key={k.kind}>
            <button type="button" onClick={() => onOpen({ kind: k.kind })} className="press flex w-full min-w-0 flex-col items-start gap-1 rounded-xl bg-card p-4 text-left shadow-rest transition-shadow duration-[150ms] hover:shadow-hover focus-visible:shadow-focus">
              <span className="text-[12.5px] text-muted">{k.label}</span>
              <span className="text-[22px] leading-none font-semibold tracking-[-0.02em] text-ink tabular-nums">{pct(c[k.kind], c.sent)}</span>
              <span className="text-[12px] text-muted tabular-nums">{n(c[k.kind])}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="text-[13px] text-muted tabular-nums">
        {n(c.sent)} sent · {cto === "–" ? "No opens yet" : `${cto} of people who opened clicked`}
        {c.bot_opened ? ` · ${n(c.bot_opened)} ${c.bot_opened === 1 ? "open" : "opens"} by Apple Mail privacy and scanners not counted` : ""}
      </p>
      <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
        <Card title="First 7 days" aside={<Legend />}>
          <Series series={r.series} />
        </Card>
        <Card title="Links">
          {r.links.length ? (
            <ul className="flex flex-col">
              {r.links.map((l) => (
                <li key={l.i} className="border-t border-line first:border-t-0">
                  <button type="button" onClick={() => onOpen({ kind: "clicked", link: l.i })} className="flex w-full min-w-0 items-center justify-between gap-3 py-2.5 text-left hover:underline focus-visible:shadow-focus rounded-sm">
                    <span title={l.url} className="min-w-0 truncate text-[13px] text-ink">
                      {l.url.replace(/^https?:\/\//, "")}
                    </span>
                    <span className="shrink-0 text-[12.5px] text-muted tabular-nums">
                      {n(l.people)} {l.people === 1 ? "person" : "people"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-muted">No links in this issue</p>
          )}
        </Card>
      </div>
    </>
  );
}

function Legend() {
  return (
    <span className="flex flex-wrap items-center gap-3 text-[12px] text-muted">
      <span className="flex items-center gap-1.5">
        <span aria-hidden="true" className="h-0.5 w-3 rounded-full bg-signal" /> Opens
      </span>
      <span className="flex items-center gap-1.5">
        <span aria-hidden="true" className="w-3 border-t-[1.5px] border-dashed border-ink" /> Clicks
      </span>
    </span>
  );
}

function Series({ series }: { series: Report["series"] }) {
  const max = Math.max(1, ...series.map((p) => Math.max(p.opens, p.clicks)));
  const last = Math.max(1, series.length - 1);
  const pts = (key: "opens" | "clicks") => series.map((p, i) => `${((i / last) * SERIES_W).toFixed(1)},${(SERIES_H - PAD - (p[key] / max) * (SERIES_H - 2 * PAD)).toFixed(1)}`).join(" ");
  const opens = series.reduce((a, p) => a + p.opens, 0);
  const clicks = series.reduce((a, p) => a + p.clicks, 0);
  const hours = (series.at(-1)?.h ?? 0) + STEP_HOURS;
  return (
    <div className="flex flex-col gap-2">
      <svg viewBox={`0 0 ${SERIES_W} ${SERIES_H}`} preserveAspectRatio="none" className="block h-32 w-full" role="img" aria-label={`${n(opens)} people opened and ${n(clicks)} clicked in the first ${Math.ceil(hours / HOURS_PER_DAY)} days`}>
        <line x1="0" x2={SERIES_W} y1={SERIES_H - PAD} y2={SERIES_H - PAD} className="stroke-line" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        {series.length > 1 ? (
          <>
            <polyline points={pts("opens")} fill="none" className="stroke-signal" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            <polyline points={pts("clicks")} fill="none" className="stroke-ink" strokeWidth="1.5" strokeDasharray="4 3" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </>
        ) : null}
      </svg>
      <div aria-hidden="true" className="flex justify-between text-[12px] text-muted">
        <span>Sent</span>
        <span>{series.length > 1 ? `${Math.ceil(hours / HOURS_PER_DAY)} days` : "Just now"}</span>
      </div>
    </div>
  );
}

function ActivityView({ sb, r, filter, setFilter }: ViewProps & { pub: Pub; r: Report; filter: Filter; setFilter: (f: Filter) => void }) {
  const [limit, setLimit] = useState(PAGE);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const q = useDebounced(filter.q.trim());
  const args = (lim: number) => ({ p_email: r.id, p_kind: filter.kind || null, p_link: filter.link, p_q: q || null, p_limit: lim, p_offset: 0 });
  const act = useQuery(`newsletter_issue_activity:${r.id}:${filter.kind}:${filter.link ?? ""}:${q}:${limit}`, async () => must(await sb.rpc("newsletter_issue_activity", args(limit))) as Activity, { staleMs: 0 });
  const link = filter.link === null ? null : r.links.find((l) => l.i === filter.link);
  const exportCsv = async () => {
    setExporting(true);
    setError("");
    try {
      const all = must(await sb.rpc("newsletter_issue_activity", args(EXPORT_MAX))) as Activity;
      const lines = [["Time", "Email", "Name", "Event", "Link", "Bot"].join(","), ...all.rows.map((x) => [x.at, x.email ?? "Deleted contact", x.name ?? "", VERB[x.kind], x.url ?? "", x.bot ? "yes" : ""].map(csvCell).join(","))];
      const url = URL.createObjectURL(new Blob([`${lines.join("\n")}\n`], { type: "text/csv" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(r.subject || "issue").replace(/[^\w-]+/g, "-").slice(0, 60)}-activity.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setExporting(false);
    }
  };
  const chips: { label: string; clear: Partial<Filter> }[] = [
    ...(filter.kind ? [{ label: VERB[filter.kind], clear: { kind: "" as const, link: null } }] : []),
    ...(link ? [{ label: link.url.replace(/^https?:\/\//, ""), clear: { link: null } }] : []),
  ];
  const a = act.data;
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select<Kind | "">
          value={filter.kind}
          ariaLabel="Event"
          className="w-44"
          options={[{ value: "", label: "Every event" }, ...KINDS.map((k) => ({ value: k.kind, label: k.verb }))]}
          onChange={(kind) => (setLimit(PAGE), setFilter({ ...filter, kind, link: kind === "clicked" ? filter.link : null }))}
        />
        <Input value={filter.q} placeholder="Search by email" aria-label="Search by email" className="!w-56" onChange={(e) => (setLimit(PAGE), setFilter({ ...filter, q: e.target.value }))} />
        <span className="ml-auto flex flex-wrap items-center gap-3">
          <span className="text-[12.5px] text-muted tabular-nums">{a ? `${n(a.total)} ${a.total === 1 ? "event" : "events"}` : ""}</span>
          <Button variant="ghost" size="sm" onClick={() => void exportCsv()} busy={exporting} disabled={!a?.total}>
            Export CSV
          </Button>
        </span>
      </div>
      {chips.length ? (
        <div className="flex flex-wrap gap-2">
          {chips.map((c) => (
            <button key={c.label} type="button" onClick={() => setFilter({ ...filter, ...c.clear })} className="press inline-flex max-w-full items-center gap-1.5 rounded-full bg-card px-3 py-1 text-[12.5px] text-ink shadow-chip hover:bg-paper focus-visible:shadow-focus" aria-label={`Remove filter ${c.label}`}>
              <span className="truncate">{c.label}</span>
              <X size={12} />
            </button>
          ))}
        </div>
      ) : null}
      <ErrorNote message={error || act.error || ""} onClose={() => setError("")} />
      <div className="overflow-x-auto rounded-xl bg-card shadow-rest">
        <table className="w-full min-w-[640px] border-collapse [&_tbody_tr:last-child_td]:border-b-0">
          <thead>
            <tr>
              <Th className="pl-5">Person</Th>
              <Th>What happened</Th>
              <Th className="pr-5 text-right">Time</Th>
            </tr>
          </thead>
          <tbody>
            {a?.rows.map((x, i) => (
              <tr key={`${x.at}-${i}`}>
                <Td className="max-w-[280px] pl-5">
                  {x.email ? (
                    <span className="flex min-w-0 flex-col">
                      <span title={x.email} className="truncate text-ink">{x.name || x.email}</span>
                      {x.name ? <span title={x.email} className="truncate text-[12px] text-muted">{x.email}</span> : null}
                    </span>
                  ) : (
                    <span className="text-muted">Deleted contact</span>
                  )}
                </Td>
                <Td className="max-w-[360px]">
                  <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span className="text-ink">{VERB[x.kind]}</span>
                    {x.url ? <span title={x.url} className="min-w-0 truncate text-[12.5px] text-muted">{x.url.replace(/^https?:\/\//, "")}</span> : null}
                    {x.bot ? <Badge tone="gray">Bot</Badge> : null}
                  </span>
                </Td>
                <Td className="pr-5 text-right text-muted tabular-nums">{when(x.at)}</Td>
              </tr>
            ))}
            {a && !a.rows.length ? (
              <tr>
                <Td className="py-6 pl-5 text-muted">Nothing matches</Td>
                <Td>{""}</Td>
                <Td>{""}</Td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {a && a.rows.length < a.total ? (
        <Button variant="ghost" size="sm" className="self-center" onClick={() => setLimit((x) => x + PAGE)} busy={!act.loaded}>
          Show more
        </Button>
      ) : null}
    </section>
  );
}

