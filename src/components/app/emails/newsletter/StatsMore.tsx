"use client";

// More on a newsletter's Stats (docs/transactional-newsletter-v4-plan.md K19): net change by day and how long readers
// stay; on Pro, readers by how they engaged and the 12-month cohort table; the sites and UTM tags readers came from;
// each opening the readers behind it (Tag them, Add to list, Export); and every post's numbers as a CSV, on every plan.

import { useState } from "react";
import { Download, Lock } from "../../../Icons";
import { toast } from "../../Toaster";
import { Button, errorText, must, Segmented, useQuery } from "../../ui";
import { Card, n, pct } from "../newsletterParts";
import { downloadCsv, PeoplePanel, type People } from "../PeoplePanel";
import { dayWords } from "./data";
import type { ShellProps } from "./Shell";

type Item = { key: string; n: number };
type More = {
  days: number;
  net: { d: string; joined: number; left: number }[];
  avg_days: number | null;
  sites: Item[];
  utm: Record<"source" | "medium" | "campaign" | "term" | "content", Item[]>;
  pro: boolean;
  lock: string;
  engagement: Record<"new" | "regular" | "back" | "quiet", number> | null;
  cohorts: { month: string; joined: number; cells: { k: number; subscribed: number; opened: number }[] }[] | null;
};
type Open = { group: string; key: string | null; title: string };
type Where = "site" | "utm_source" | "utm_medium" | "utm_campaign" | "utm_term" | "utm_content";
type PostRow = { id: string; subject: string; at: string | null; audience: string; sent: number; delivered: number; opened: number; clicked: number; unsubscribed: number; bounced: number; complained: number; views: number; likes: number; comments: number; joined: number };

const GROUPS: { key: "new" | "regular" | "back" | "quiet"; label: string }[] = [
  { key: "new", label: "New" },
  { key: "regular", label: "Regular" },
  { key: "back", label: "Back" },
  { key: "quiet", label: "Gone quiet" },
];
const WHERE: { value: Where; label: string }[] = [
  { value: "site", label: "Site" },
  { value: "utm_source", label: "Source" },
  { value: "utm_medium", label: "Medium" },
  { value: "utm_campaign", label: "Campaign" },
  { value: "utm_term", label: "Term" },
  { value: "utm_content", label: "Content" },
];
const PERCENT = 100;
const BAR_H = 64;
const HALF = 2;
const monthWords = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" });

export function StatsMore(props: ShellProps & { days: number }) {
  const { sb, ws, pub, days } = props;
  const more = useQuery(`publication_stats_more:${pub.topic_id}:${days}`, async () => must(await sb.rpc("publication_stats_more", { p_topic: pub.topic_id, p_days: days })) as More);
  const [open, setOpen] = useState<Open | null>(null);
  const [where, setWhere] = useState<Where>("site");
  const [exporting, setExporting] = useState(false);
  const m = more.data;
  if (!m) return null;
  const items = where === "site" ? m.sites : m.utm[where.slice("utm_".length) as keyof More["utm"]];
  const exportPosts = async () => {
    setExporting(true);
    try {
      const rows = must(await sb.rpc("publication_posts_export", { p_topic: pub.topic_id })) as PostRow[];
      const head = ["Post", "Date", "Audience", "Sent", "Delivered", "Opened", "Clicked", "Unsubscribed", "Bounced", "Spam", "Views", "Likes", "Comments", "New subscribers"];
      downloadCsv(`${pub.name}-posts`, [head, ...rows.map((r) => [r.subject, r.at ?? "", r.audience, ...[r.sent, r.delivered, r.opened, r.clicked, r.unsubscribed, r.bounced, r.complained, r.views, r.likes, r.comments, r.joined].map(String)])]);
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    } finally {
      setExporting(false);
    }
  };
  const joined = m.net.reduce((a, d) => a + d.joined, 0);
  const left = m.net.reduce((a, d) => a + d.left, 0);
  const top = Math.max(1, ...m.net.map((d) => Math.max(d.joined, d.left)));
  return (
    <>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card title="Net change" aside={<span className="text-[12.5px] text-muted tabular-nums">{m.avg_days === null ? "" : `Readers stay ${n(m.avg_days)} days on average`}</span>}>
          <div className="flex items-center gap-0.5" style={{ height: BAR_H * HALF }} role="img" aria-label={`${n(joined)} joined and ${n(left)} left in ${days} days`}>
            {m.net.map((d) => (
              <button key={d.d} type="button" title={`${dayWords(d.d)}: +${d.joined} −${d.left}`} onClick={() => setOpen({ group: "joined", key: d.d, title: `Joined ${dayWords(d.d)}` })} className="flex h-full min-w-0 flex-1 flex-col items-stretch rounded-[2px] focus-visible:shadow-focus">
                <span className="flex flex-1 flex-col justify-end">
                  <span className="block rounded-t-[2px] bg-signal" style={{ height: (d.joined / top) * BAR_H }} />
                </span>
                <span className="h-px bg-line" />
                <span className="flex flex-1 flex-col justify-start">
                  <span className="block rounded-b-[2px] bg-ink" style={{ height: (d.left / top) * BAR_H }} />
                </span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" size="sm" onClick={() => setOpen({ group: "joined", key: null, title: `Joined in ${days} days` })}>
              +{n(joined)} joined
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setOpen({ group: "left", key: null, title: `Left in ${days} days` })}>
              −{n(left)} left
            </Button>
          </div>
        </Card>
        <Card title="How readers engaged">
          {m.engagement ? (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {GROUPS.map((g) => (
                <li key={g.key}>
                  <button type="button" onClick={() => setOpen({ group: "engagement", key: g.key, title: g.label })} className="press flex w-full min-w-0 flex-col items-start gap-0.5 rounded-lg bg-paper px-3 py-2.5 text-left hover:bg-hover focus-visible:shadow-focus">
                    <span className="text-[12px] text-muted">{g.label}</span>
                    <span className="text-[18px] font-semibold text-ink tabular-nums">{n(m.engagement![g.key])}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Locked line={m.lock} />
          )}
        </Card>
      </div>
      <Card title="Cohorts">
        {m.cohorts ? <Cohorts cohorts={m.cohorts} onOpen={(month) => setOpen({ group: "cohort", key: month, title: `Joined ${monthWords(month)}` })} /> : <Locked line={m.lock} />}
      </Card>
      <Card title="Where they came from" aside={<Segmented<Where> value={where} options={WHERE} onChange={setWhere} label="Where" size="sm" />}>
        {items.length ? (
          <ul className="flex flex-col gap-2">
            {items.map((x) => (
              <li key={x.key}>
                <button type="button" onClick={() => setOpen({ group: where, key: x.key, title: x.key })} className="flex w-full min-w-0 flex-col gap-1 rounded-sm text-left focus-visible:shadow-focus">
                  <span className="flex min-w-0 items-center gap-2 text-[13px]">
                    <span className="min-w-0 flex-1 break-words text-ink">{x.key}</span>
                    <span className="text-muted tabular-nums">{n(x.n)}</span>
                  </span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-paper">
                    <span className="block h-full rounded-full bg-signal" style={{ width: `${(x.n / Math.max(1, items[0]!.n)) * PERCENT}%` }} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-muted">None in this period.</p>
        )}
      </Card>
      <div className="flex justify-end">
        <Button variant="ghost" size="sm" onClick={() => void exportPosts()} busy={exporting}>
          <Download size={13} /> Export every post
        </Button>
      </div>
      {open ? (
        <PeoplePanel
          sb={sb}
          ws={ws}
          title={open.title}
          queryKey={`publication_people:${pub.topic_id}:${open.group}:${open.key ?? ""}:${days}`}
          load={async (q, limit) => must(await sb.rpc("publication_people", { p_topic: pub.topic_id, p_group: open.group, p_key: open.key, p_days: days, p_q: q || null, p_limit: limit, p_offset: 0 })) as People}
          act={async (action, value) => must(await sb.rpc("publication_people_act", { p_topic: pub.topic_id, p_group: open.group, p_key: open.key, p_days: days, p_action: action, p_value: value })) as number}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </>
  );
}

function Locked({ line }: { line: string }) {
  return (
    <p className="flex items-center gap-2 text-[13px] text-muted">
      <Lock size={13} /> {line}
    </p>
  );
}

const MONTHS = 12;
/** Readers who joined each month, and the share still subscribed (and opening) each month after. */
function Cohorts({ cohorts, onOpen }: { cohorts: NonNullable<More["cohorts"]>; onOpen: (month: string) => void }) {
  const shown = cohorts.filter((c) => c.joined > 0);
  if (!shown.length) return <p className="text-[13px] text-muted">No one joined in the last 12 months.</p>;
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="w-full min-w-[720px] border-collapse text-[12px] tabular-nums">
        <thead>
          <tr className="text-muted">
            <th className="py-1.5 pr-3 text-left font-medium">Joined</th>
            <th className="py-1.5 pr-3 text-right font-medium">Readers</th>
            {Array.from({ length: MONTHS }, (_, k) => (
              <th key={k} className="px-1 py-1.5 text-center font-medium">
                {k === 0 ? "Month 1" : k + 1}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((c) => (
            <tr key={c.month} className="border-t border-line">
              <td className="py-1.5 pr-3">
                <button type="button" onClick={() => onOpen(c.month)} className="rounded-sm text-ink hover:underline focus-visible:shadow-focus">
                  {monthWords(c.month)}
                </button>
              </td>
              <td className="py-1.5 pr-3 text-right text-ink">{n(c.joined)}</td>
              {Array.from({ length: MONTHS }, (_, k) => {
                const cell = c.cells.find((x) => x.k === k);
                const share = cell ? cell.subscribed / Math.max(1, c.joined) : null;
                return (
                  <td key={k} className="p-0.5">
                    {cell && share !== null ? (
                      <span title={`${pct(cell.subscribed, c.joined)} subscribed, ${pct(cell.opened, c.joined)} opened`} className="block rounded-[4px] px-1 py-1 text-center text-ink" style={{ backgroundColor: `color-mix(in srgb, var(--color-signal) ${Math.round(share * PERCENT * HALF) / HALF}%, transparent)` }}>
                        {pct(cell.subscribed, c.joined)}
                        <span className="block text-[10.5px] text-muted">{pct(cell.opened, c.joined)}</span>
                      </span>
                    ) : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
