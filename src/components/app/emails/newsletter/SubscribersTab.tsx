"use client";

// A newsletter's Subscribers (docs/newsletter-v3-plan.md, Screens): everyone subscribed, with when they joined, where
// they came from and how much they read; filters, search, Add (pasted or a CSV file) and Export. A row opens the
// reader's drawer: their numbers, their answer, their plan and what they did.

import { useState } from "react";
import { toCsv } from "@/lib/contacts/csv";
import { Download, Plus } from "../../../Icons";
import { askConfirm } from "../../Dialogs";
import { Sheet } from "../../Sheet";
import { toast } from "../../Toaster";
import { Avatar, Badge, Button, ErrorNote, errorText, Input, invalidate, Loading, must, Segmented, Td, Th, timeAgo, useQuery } from "../../ui";
import { ImportSheet } from "../ImportSheet";
import { n, pct } from "../newsletterParts";
import { cameFromWords, dayWords, homeKey, money, subscribersKey, type CameFrom, type SubscriberFilter, type SubscriberRow } from "./data";
import type { ShellProps } from "./Shell";

const PAGE = 50;
const EXPORT_MAX = 5000;
const ENGAGEMENT_DOTS = 5;
const GIFT_DAYS = 30;
const FILTERS: { value: SubscriberFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "paid", label: "Paid" },
  { value: "engaged", label: "Engaged" },
  { value: "quiet", label: "Quiet" },
];
const EMPTY: Record<SubscriberFilter, string> = { all: "No subscribers yet.", paid: "No paid subscribers.", engaged: "Nobody opens most posts yet.", quiet: "Nobody has gone quiet." };

type Page = { total: number; rows: SubscriberRow[] };

export function SubscribersTab(props: ShellProps) {
  const { sb, pub, session, ws } = props;
  const [filter, setFilter] = useState<SubscriberFilter>("all");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [exporting, setExporting] = useState(false);
  const query = q.trim();
  const list = useQuery(subscribersKey(pub.topic_id, query, filter, limit), async () =>
    must(await sb.rpc("publication_subscribers", { p_topic: pub.topic_id, p_q: query, p_filter: filter, p_limit: limit, p_offset: 0 })) as Page,
  );
  // Readers whose last payment failed (204): a red tag in place of Paid until Stripe's retries go through.
  const failed = useQuery(`publication_failed_payments:${pub.topic_id}`, async () => new Set(must(await sb.rpc("publication_failed_payments", { p_topic: pub.topic_id })) as string[]));
  const reload = () => (invalidate(`publication_subscribers:${pub.topic_id}`), invalidate(homeKey(pub.topic_id)), props.reload());

  const exportAll = async () => {
    setExporting(true);
    try {
      const all = must(await sb.rpc("publication_subscribers", { p_topic: pub.topic_id, p_q: query, p_filter: filter, p_limit: EXPORT_MAX, p_offset: 0 })) as Page;
      const rows = all.rows.map((r) => [r.email, r.name ?? "", r.joined.slice(0, "yyyy-mm-dd".length), cameFromWords(r.came_from), r.engagement ?? "", r.paid ? (r.plan ?? "paid") : ""]);
      const blob = new Blob([toCsv([["email", "name", "joined", "came from", "engagement (of 5)", "paid"], ...rows])], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${pub.slug}-subscribers.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    } finally {
      setExporting(false);
    }
  };

  const rows = list.data?.rows ?? [];
  const total = list.data?.total ?? 0;
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Subscribers</h2>
        <span className="text-[15px] text-muted tabular-nums">{list.data ? n(total) : ""}</span>
        <span className="flex-1" />
        <Button variant="ghost" size="sm" onClick={() => void exportAll()} busy={exporting} disabled={!total}>
          <Download size={14} /> Export
        </Button>
        <Button size="sm" onClick={() => setAdding(true)} disabled={!pub.list_id}>
          <Plus size={14} /> Add
        </Button>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Segmented<SubscriberFilter> value={filter} options={FILTERS} onChange={(v) => (setFilter(v), setLimit(PAGE))} label="Show" size="sm" />
        <Input value={q} onChange={(e) => (setQ(e.target.value), setLimit(PAGE))} placeholder="Search by email or name" aria-label="Search subscribers" className="h-9 min-w-0 flex-1 basis-[220px]" />
      </div>
      {list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : null}
      {!list.loaded ? <Loading /> : null}
      {list.loaded && !rows.length ? <p className="rounded-xl bg-card px-5 py-6 text-[13.5px] text-muted shadow-rest">{query ? "Nobody matches that." : EMPTY[filter]}</p> : null}
      {rows.length ? (
        <div className="min-w-0 overflow-x-auto rounded-xl bg-card shadow-rest">
          <table className="w-full min-w-[640px] border-collapse [&_tbody_tr:last-child_td]:border-b-0">
            <thead>
              <tr>
                <Th className="pl-5">Subscriber</Th>
                <Th>Joined</Th>
                <Th>Came from</Th>
                <Th>Reads</Th>
                <Th className="pr-5">Plan</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.contact_id} onClick={() => setOpen(r.contact_id)} className="cursor-pointer hover:bg-paper">
                  <Td className="pl-5">
                    <button type="button" onClick={() => setOpen(r.contact_id)} className="flex min-w-0 flex-col text-left">
                      <span className="text-[13.5px] font-medium break-words text-ink">{r.name || r.email}</span>
                      {r.name ? <span className="max-w-[260px] truncate text-[12.5px] text-muted" title={r.email}>{r.email}</span> : null}
                    </button>
                  </Td>
                  <Td className="text-[13px] whitespace-nowrap text-muted">{dayWords(r.joined)}</Td>
                  <Td className="max-w-[240px] text-[13px] text-muted">
                    <span className="block truncate" title={cameFromWords(r.came_from)}>{cameFromWords(r.came_from)}</span>
                  </Td>
                  <Td>
                    <Engagement value={r.engagement} />
                  </Td>
                  <Td className="pr-5">
                    {failed.data?.has(r.contact_id) ? (
                      <Badge tone="red">Payment failed</Badge>
                    ) : r.paid ? (
                      <Badge tone="green">{r.plan === "gift" ? "Gift" : "Paid"}</Badge>
                    ) : (
                      <span className="text-[13px] text-faint">Free</span>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length < total ? (
            <div className="flex justify-center border-t border-line p-3">
              <Button variant="plain" size="sm" onClick={() => setLimit(limit + PAGE)}>
                Show more
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      {open ? <Drawer {...props} contact={open} onClose={() => setOpen(null)} onChanged={reload} /> : null}
      {adding && pub.list_id ? <ImportSheet session={session} ws={ws.id} list={{ id: pub.list_id, name: pub.name }} topic={pub.topic_id} onClose={() => setAdding(false)} onDone={() => (setAdding(false), reload())} /> : null}
    </>
  );
}

/** How much a reader opens: five dots, one for each of their last five posts opened. */
function Engagement({ value }: { value: number | null }) {
  if (value === null) return <span className="text-[12.5px] text-faint">New</span>;
  return (
    <span className="flex items-center gap-1" role="img" aria-label={`Opened ${value} of the last ${ENGAGEMENT_DOTS} posts`}>
      {Array.from({ length: ENGAGEMENT_DOTS }, (_, i) => (
        <span key={i} className={`size-2 rounded-full ${i < value ? "bg-signal" : "bg-line"}`} />
      ))}
    </span>
  );
}

type Event = { kind: string; at: string; source?: string; post?: string | null; body?: string; who?: string; plan?: string };
type Reader = {
  contact_id: string;
  email: string;
  name: string | null;
  place: string | null;
  status: string | null;
  engagement: number | null;
  came_from: CameFrom;
  answer: string | null;
  paid: { plan: string; status: string; now: boolean; amount_cents: number; until: string | null; since: string } | null;
  sent: number;
  opened: number;
  clicked: number;
  referred: number;
  events: Event[];
};

const EVENT_WORDS: Record<string, (e: Event) => string> = {
  joined: (e) => `Subscribed${e.source ? ` (${cameFromWords({ source: e.source, at: e.at, post: e.post ?? null, referrer: null, via: null })})` : ""}`,
  left: () => "Unsubscribed",
  opened: (e) => `Opened ${e.post ?? "a post"}`,
  clicked: (e) => `Clicked in ${e.post ?? "a post"}`,
  liked: (e) => `Liked ${e.post ?? "a post"}`,
  commented: (e) => `Commented on ${e.post ?? "a post"}`,
  referred: (e) => `Referred ${e.who ?? "a friend"}`,
  paid: (e) => `Started paying${e.plan ? ` (${e.plan})` : ""}`,
  gift: () => "Got free months",
  canceled: () => "Canceled paid",
};

function Drawer({ sb, pub, contact, onClose, onChanged }: ShellProps & { contact: string; onClose: () => void; onChanged: () => void }) {
  const r = useQuery(`publication_subscriber:${pub.topic_id}:${contact}`, async () => must(await sb.rpc("publication_subscriber", { p_topic: pub.topic_id, p_contact: contact })) as Reader);
  const [busy, setBusy] = useState("");
  const d = r.data;
  const act = async (what: string, run: () => Promise<void>, done: string) => {
    setBusy(what);
    try {
      await run();
      toast(done);
      invalidate(`publication_subscriber:${pub.topic_id}:${contact}`);
      onChanged();
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    } finally {
      setBusy("");
    }
  };
  const gift = () => act("gift", async () => void must(await sb.rpc("paid_gift", { p_topic: pub.topic_id, p_contact: contact, p_days: GIFT_DAYS })), "Gave a free month");
  const remove = async () => {
    if (!d || !(await askConfirm(`Remove ${d.email}?`, { body: `They stop getting ${pub.name}.`, ok: "Remove", danger: true }))) return;
    await act("remove", async () => void must(await sb.rpc("publication_remove", { p_topic: pub.topic_id, p_contact: contact })), "Removed");
    onClose();
  };
  const paying = d?.paid?.now && d.paid.plan !== "gift";
  return (
    <Sheet
      title={d?.email ?? "Subscriber"}
      onClose={onClose}
      head={
        d ? (
          <div className="flex min-w-0 items-center gap-3">
            <Avatar label={d.name || d.email} size={36} />
            <span className="flex min-w-0 flex-col">
              <span className="text-[15px] font-semibold break-words text-ink">{d.name || d.email}</span>
              {d.name ? <span className="text-[12.5px] break-all text-muted">{d.email}</span> : null}
            </span>
          </div>
        ) : undefined
      }
      footer={
        d && d.status === "subscribed" ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="danger" size="sm" onClick={() => void remove()} busy={busy === "remove"}>
              Remove
            </Button>
            <span className="flex-1" />
            {!paying ? (
              <Button variant="ghost" size="sm" onClick={() => void gift()} busy={busy === "gift"}>
                Give a free month
              </Button>
            ) : null}
          </div>
        ) : undefined
      }
    >
      {r.error ? <ErrorNote message={r.error} onRetry={r.reload} className="m-5" /> : null}
      {!d ? (
        <Loading />
      ) : (
        <div className="flex flex-col gap-5 p-5">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Fact label="Open rate" value={pct(d.opened, d.sent)} />
            <Fact label="Posts sent" value={n(d.sent)} />
            <Fact label="Clicked" value={n(d.clicked)} />
            <Fact label="Referred" value={n(d.referred)} />
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[13px]">
            <Row label="Status" value={d.status === "subscribed" ? "Subscribed" : "Unsubscribed"} />
            <Row label="Came from" value={cameFromWords(d.came_from)} />
            {d.came_from ? <Row label="Joined" value={dayWords(d.came_from.at)} /> : null}
            {d.place ? <Row label="Location" value={d.place} /> : null}
            {d.answer ? <Row label="Answer" value={d.answer} /> : null}
            {d.paid ? <Row label="Plan" value={planWords(d.paid)} /> : null}
          </dl>
          <section className="flex flex-col gap-1">
            <h3 className="text-[12.5px] font-medium text-muted">Activity</h3>
            {d.events.length ? (
              <ul className="flex flex-col">
                {d.events.map((e, i) => (
                  <li key={`${e.kind}${e.at}${i}`} className="flex min-w-0 items-start gap-3 border-t border-line py-2 first:border-t-0">
                    <span className="min-w-0 flex-1 text-[13px] break-words text-ink">
                      {(EVENT_WORDS[e.kind] ?? (() => e.kind))(e)}
                      {e.body ? <span className="mt-0.5 block text-[12.5px] text-muted">{e.body}</span> : null}
                    </span>
                    <span className="shrink-0 text-[12px] text-faint">{timeAgo(e.at)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-muted">Nothing yet.</p>
            )}
          </section>
        </div>
      )}
    </Sheet>
  );
}

function planWords(p: NonNullable<Reader["paid"]>): string {
  if (p.plan === "gift") return p.now && p.until ? `Free until ${dayWords(p.until)}` : "Free months ended";
  const price = p.amount_cents ? `${money(p.amount_cents)} ${p.plan}` : p.plan;
  return p.now ? price : `${price}, ended`;
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-[10px] bg-paper px-3 py-2.5">
      <span className="text-[12px] text-muted">{label}</span>
      <span className="text-[17px] font-semibold text-ink tabular-nums">{value}</span>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-ink">{value || "–"}</dd>
    </>
  );
}
