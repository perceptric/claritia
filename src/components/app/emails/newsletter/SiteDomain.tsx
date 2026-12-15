"use client";

// Website › Domain and Report (docs/transactional-newsletter-v4-plan.md K12, docs/v4-kd.md). Domain: the owner's own
// address for the site (news.acme.com), a CNAME to Claritia, checked by DNS every 10 minutes for 48 hours or at once
// with Check now; the server makes its certificate when the first reader opens it. Report: visits and joins a day for
// 90 days, where readers came from and their UTM tags, with a CSV export.

import { useState } from "react";
import { toCsv } from "@/lib/contacts/csv";
import { NEWSLETTER_TARGET } from "@/lib/newsletters/site";
import { Copy, Download, Refresh, Trash } from "../../../Icons";
import { askConfirm } from "../../Dialogs";
import { toast } from "../../Toaster";
import { Badge, Button, ErrorNote, errorText, Input, Loading, must, postJson, Stat, timeAgo, useQuery, type Tone } from "../../ui";
import { Card, copyText } from "../newsletterParts";
import type { ShellProps } from "./Shell";
import type { SiteRead } from "./SiteDesign";

const DOMAIN_MAX = 253;
const STATUS: Record<SiteRead["domain_status"], { label: string; tone: Tone }> = {
  none: { label: "Not set", tone: "gray" },
  pending: { label: "Checking", tone: "amber" },
  verified: { label: "Live", tone: "green" },
  failed: { label: "Not found", tone: "red" },
};

export function SiteDomain(props: ShellProps & { site: SiteRead; onSaved: () => void }) {
  const { sb, session, pub, site, role } = props;
  const [value, setValue] = useState(site.domain ?? "");
  const [busy, setBusy] = useState<"" | "save" | "check" | "remove">("");
  const [error, setError] = useState("");
  const owner = role === "owner";
  const run = async (kind: "save" | "check" | "remove", fn: () => Promise<void>) => {
    setBusy(kind);
    setError("");
    try {
      await fn();
      props.onSaved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };
  const save = (d: string | null) => run(d ? "save" : "remove", async () => void must(await sb.rpc("publication_domain_save", { p_topic: pub.topic_id, p_domain: d })));
  const check = () =>
    run("check", async () => {
      const r = await postJson<{ ok: boolean }>(session, `/api/newsletters/${pub.topic_id}/domain`, {});
      toast(r.ok ? "Your domain is live" : "Not pointing here yet");
    });
  const remove = async () => {
    if (await askConfirm(`Remove ${site.domain}?`, { body: "The site stays at its Claritia address.", ok: "Remove", danger: true })) {
      await save(null);
      setValue("");
    }
  };
  const s = STATUS[site.domain_status];
  const host = (site.domain ?? "").split(".")[0] ?? "";
  return (
    <Card title="Domain" aside={site.domain ? <Badge tone={s.tone} dot>{s.label}</Badge> : null}>
      <ErrorNote message={error} onClose={() => setError("")} />
      <form
        className="flex min-w-0 flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) void save(value.trim().toLowerCase());
        }}
      >
        <Input value={value} maxLength={DOMAIN_MAX} placeholder="news.acme.com" aria-label="Domain" disabled={!owner} className="min-w-0 flex-1 font-mono" onChange={(e) => setValue(e.target.value)} />
        <Button type="submit" busy={busy === "save"} disabled={!owner || !value.trim() || value.trim().toLowerCase() === site.domain}>
          Save
        </Button>
      </form>
      {site.domain ? (
        <>
          <div className="overflow-x-auto rounded-lg bg-paper shadow-chip">
            <table className="w-full text-left text-[12.5px]">
              <thead className="text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Type</th>
                  <th className="px-3 py-2 font-medium">Name</th>
                  <th className="px-3 py-2 font-medium">Value</th>
                </tr>
              </thead>
              <tbody className="font-mono text-ink">
                <tr className="border-t border-line">
                  <td className="px-3 py-2">CNAME</td>
                  <td className="px-3 py-2 break-all">{host}</td>
                  <td className="px-3 py-2">
                    <span className="inline-flex min-w-0 items-center gap-1.5 break-all">
                      {NEWSLETTER_TARGET}
                      <button type="button" aria-label="Copy value" className="grid size-6 shrink-0 place-items-center rounded-sm text-muted hover:text-ink" onClick={() => void copyText(NEWSLETTER_TARGET)}>
                        <Copy size={12} />
                      </button>
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {site.domain_status === "verified" ? null : (
              <Button variant="ghost" size="sm" busy={busy === "check"} onClick={() => void check()}>
                <Refresh size={13} /> Check now
              </Button>
            )}
            {owner ? (
              <Button variant="plain" size="sm" busy={busy === "remove"} onClick={() => void remove()}>
                <Trash size={13} /> Remove
              </Button>
            ) : null}
            {site.domain_checked_at ? <span className="text-[12.5px] text-muted">Checked {timeAgo(site.domain_checked_at)}</span> : null}
          </div>
        </>
      ) : null}
    </Card>
  );
}

type Report = { days: { day: string; visits: number; joins: number }[]; referrers: { referrer: string; visits: number }[]; utm: { source: string; medium: string; campaign: string; visits: number }[] };
const PERCENT = 100;
const DATE_LEN = "yyyy-mm-dd".length;

export function SiteReport(props: ShellProps) {
  const { sb, pub } = props;
  const report = useQuery(`publication_site_report:${pub.topic_id}`, async () => must(await sb.rpc("publication_site_report", { p_topic: pub.topic_id })) as Report);
  const r = report.data;
  const visits = r?.days.reduce((a, d) => a + d.visits, 0) ?? 0;
  const joins = r?.days.reduce((a, d) => a + d.joins, 0) ?? 0;
  const top = Math.max(1, ...(r?.days ?? []).map((d) => d.visits));
  const csv = () => {
    if (!r) return;
    const rows = r.days.map((d) => [d.day.slice(0, DATE_LEN), d.visits, d.joins]);
    const blob = new Blob([toCsv([["day", "visits", "joins"], ...rows])], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${pub.slug}-site.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <>
      {report.error ? <ErrorNote message={report.error} onRetry={report.reload} /> : null}
      {!r && !report.error ? <Loading /> : null}
      {r ? (
        <>
          <Card
            title="Last 90 days"
            aside={
              <Button variant="ghost" size="sm" onClick={csv}>
                <Download size={13} /> CSV
              </Button>
            }
          >
            <div className="grid grid-cols-3 gap-3">
              <Stat value={visits} label="Visits" />
              <Stat value={joins} label="Joins" />
              <Stat value={visits ? `${((joins / visits) * PERCENT).toFixed(1)}%` : "–"} label="Join rate" />
            </div>
            <div className="flex h-32 items-end gap-px" role="img" aria-label={`${visits} visits and ${joins} joins in 90 days`}>
              {r.days.map((d) => (
                <div key={d.day} title={`${d.day.slice(0, DATE_LEN)}: ${d.visits} visits, ${d.joins} joins`} className="relative flex-1 rounded-t-[2px] bg-line" style={{ height: `${(d.visits / top) * PERCENT}%` }}>
                  <div className="absolute inset-x-0 bottom-0 rounded-t-[2px] bg-signal" style={{ height: d.visits ? `${Math.min(PERCENT, (d.joins / d.visits) * PERCENT)}%` : 0 }} />
                </div>
              ))}
            </div>
          </Card>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card title="Where readers came from">
              <Rows rows={r.referrers.map((x) => ({ key: x.referrer || "direct", label: x.referrer || "Direct", n: x.visits }))} />
            </Card>
            <Card title="UTM tags">
              <Rows rows={r.utm.map((x) => ({ key: `${x.source}|${x.medium}|${x.campaign}`, label: [x.source, x.medium, x.campaign].filter(Boolean).join(" / "), n: x.visits }))} />
            </Card>
          </div>
        </>
      ) : null}
    </>
  );
}

function Rows({ rows }: { rows: { key: string; label: string; n: number }[] }) {
  if (!rows.length) return <p className="text-[13px] text-muted">No visits yet.</p>;
  const top = Math.max(1, ...rows.map((x) => x.n));
  return (
    <div className="flex flex-col gap-1.5">
      {rows.map((x) => (
        <div key={x.key} className="relative flex min-w-0 items-center gap-2 overflow-hidden rounded-md px-2.5 py-1.5 text-[13px]">
          <span aria-hidden="true" className="absolute inset-y-0 left-0 rounded-md bg-signal-pale" style={{ width: `${(x.n / top) * PERCENT}%` }} />
          <span className="relative min-w-0 flex-1 truncate text-ink" title={x.label}>
            {x.label}
          </span>
          <span className="relative text-muted tabular-nums">{x.n}</span>
        </div>
      ))}
    </div>
  );
}
