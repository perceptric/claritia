"use client";

// A newsletter's Subscribers (docs/newsletter-v3-plan.md, Screens; v4 K7 to K10): every reader with their status
// and stars, filters by status and stars, search, sort by stars, Add (pasted or a CSV file) and Export (at once up
// to 5,000, else by email). The Cold readers card offers Win them back, Unsubscribe them and Leave them. Rows can be
// picked for Add tag, Resend confirm and Unsubscribe. A row opens the reader's drawer: numbers, status, stars, tags.

import { useState } from "react";
import { EXPORT_NOW_MAX, exportCsv, type ExportField, type ExportRow } from "@/lib/emails/exportCsv";
import { STATUS_FILTERS, STATUS_TONE, STATUS_WORDS, type ReaderStatus, type StatusFilter } from "@/lib/newsletters/readers";
import { ArrowDown, ArrowUp, Download, Plus, Star, X } from "../../../Icons";
import { askConfirm, askText } from "../../Dialogs";
import { Select } from "../../Select";
import { Sheet } from "../../Sheet";
import { toast } from "../../Toaster";
import { Avatar, Badge, Button, Checkbox, ErrorNote, errorText, Input, invalidate, Loading, must, postJson, Td, Th, timeAgo, useQuery } from "../../ui";
import { ImportSheet } from "../ImportSheet";
import { n, pct } from "../newsletterParts";
import { cameFromWords, coldKey, dayWords, homeKey, money, readersKey, tagsKey, type CameFrom, type ColdInfo, type ReaderRow, type ReaderSort, type TagRow } from "./data";
import type { ShellProps } from "./Shell";
import { Stars } from "./Stars";

const PAGE = 50;
const GIFT_DAYS = 30;
const NEW_TAG = "__new";
type StarPick = "any" | "5" | "4up" | "3up" | "2down" | "1";
const STAR_PICKS: { value: StarPick; label: string }[] = [
  { value: "any", label: "Any stars" },
  { value: "5", label: "5 stars" },
  { value: "4up", label: "4 stars and up" },
  { value: "3up", label: "3 stars and up" },
  { value: "2down", label: "2 stars or fewer" },
  { value: "1", label: "1 star" },
];
const ONE_STAR = 1;
const TWO_STARS = 2;
const THREE_STARS = 3;
const FOUR_STARS = 4;
const FIVE_STARS = 5;
const STAR_RANGE: Record<StarPick, [number, number]> = {
  any: [ONE_STAR, FIVE_STARS],
  "5": [FIVE_STARS, FIVE_STARS],
  "4up": [FOUR_STARS, FIVE_STARS],
  "3up": [THREE_STARS, FIVE_STARS],
  "2down": [ONE_STAR, TWO_STARS],
  "1": [ONE_STAR, ONE_STAR],
};
const NEXT_SORT: Record<ReaderSort, ReaderSort> = { joined: "stars_desc", stars_desc: "stars_asc", stars_asc: "joined" };
const SORT_ICON: Record<ReaderSort, React.ReactNode> = { joined: null, stars_desc: <ArrowDown size={12} />, stars_asc: <ArrowUp size={12} /> };
const EMPTY: Partial<Record<StatusFilter, string>> = { active: "No subscribers yet.", cold: "No cold readers.", pending: "Nobody is waiting to confirm.", paid: "No paid subscribers." };

type Page = { total: number; rows: ReaderRow[] };
type Act = (what: string, run: () => Promise<unknown>, done: string) => Promise<void>;

/** Runs one action with a busy mark and a toast. */
function useAct(after: () => void): [string, Act] {
  const [busy, setBusy] = useState("");
  const act: Act = async (what, run, done) => {
    setBusy(what);
    try {
      await run();
      if (done) toast(done);
      after();
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    } finally {
      setBusy("");
    }
  };
  return [busy, act];
}

const download = (csv: string, name: string) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
};

export function SubscribersTab(props: ShellProps) {
  const { sb, pub, session, ws } = props;
  const [status, setStatus] = useState<StatusFilter>("active");
  const [stars, setStars] = useState<StarPick>("any");
  const [sort, setSort] = useState<ReaderSort>("joined");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const query = q.trim();
  const [lo, hi] = STAR_RANGE[stars];
  const list = useQuery(readersKey(pub.topic_id, [status, stars, sort, limit, query]), async () =>
    must(await sb.rpc("publication_readers", { p_topic: pub.topic_id, p_q: query, p_status: status, p_stars_min: lo, p_stars_max: hi, p_sort: sort, p_limit: limit, p_offset: 0 })) as Page,
  );
  // Readers whose last payment failed (204): a red tag in place of Paid until Stripe's retries go through.
  const failed = useQuery(`publication_failed_payments:${pub.topic_id}`, async () => new Set(must(await sb.rpc("publication_failed_payments", { p_topic: pub.topic_id })) as string[]));
  const reload = () => (invalidate(`publication_readers:${pub.topic_id}`), invalidate(coldKey(pub.topic_id)), invalidate(`publication_failed_payments:${pub.topic_id}`), invalidate(homeKey(pub.topic_id)), props.reload());
  const [busy, act] = useAct(reload);
  const reset = () => (setLimit(PAGE), setPicked([]));

  const exportAll = () =>
    act(
      "export",
      async () => {
        const out = must(await sb.rpc("reader_export_rows", { p_ws: ws.id, p_topic: pub.topic_id, p_segment: null, p_status: status, p_limit: EXPORT_NOW_MAX + 1 })) as { rows: ExportRow[]; fields: ExportField[] };
        if (out.rows.length <= EXPORT_NOW_MAX) return download(exportCsv(out.rows, out.fields), `${pub.slug}-subscribers.csv`);
        must(await sb.rpc("reader_export_start", { p_ws: ws.id, p_topic: pub.topic_id, p_segment: null, p_status: status }));
        toast("Export started. We'll email you the link.");
      },
      "",
    );

  const rows = list.data?.rows ?? [];
  const total = list.data?.total ?? 0;
  const allPicked = rows.length > 0 && rows.every((r) => picked.includes(r.contact_id));
  const toggle = (id: string, on: boolean) => setPicked(on ? [...picked, id] : picked.filter((x) => x !== id));
  const emptyWords = EMPTY[status] ?? "Nobody here.";
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Subscribers</h2>
        <span className="text-[15px] text-muted tabular-nums">{list.data ? n(total) : ""}</span>
        <span className="flex-1" />
        <Button variant="ghost" size="sm" onClick={() => void exportAll()} busy={busy === "export"} disabled={!total}>
          <Download size={14} /> Export
        </Button>
        <Button size="sm" onClick={() => setAdding(true)} disabled={!pub.list_id}>
          <Plus size={14} /> Add
        </Button>
      </div>
      <ColdCard {...props} onChanged={reload} />
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Select<StatusFilter> value={status} options={STATUS_FILTERS} onChange={(v) => (setStatus(v), reset())} ariaLabel="Status" className="w-[210px]" />
        <Select<StarPick> value={stars} options={STAR_PICKS} onChange={(v) => (setStars(v), reset())} ariaLabel="Stars" className="w-[180px]" />
        <Input value={q} onChange={(e) => (setQ(e.target.value), reset())} placeholder="Search by email or name" aria-label="Search subscribers" className="h-9 min-w-0 flex-1 basis-[220px]" />
      </div>
      {picked.length ? <BulkBar {...props} picked={picked} rows={rows} onDone={() => (setPicked([]), reload())} /> : null}
      {list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : null}
      {!list.loaded ? <Loading /> : null}
      {list.loaded && !rows.length ? <p className="rounded-xl bg-card px-5 py-6 text-[13.5px] text-muted shadow-rest">{query ? "Nobody matches that." : emptyWords}</p> : null}
      {rows.length ? (
        <div className="min-w-0 overflow-x-auto rounded-xl bg-card shadow-rest">
          <table className="w-full min-w-[720px] border-collapse [&_tbody_tr:last-child_td]:border-b-0">
            <thead>
              <tr>
                <Th className="w-10 pl-5">
                  <Checkbox on={allPicked} onChange={(on) => setPicked(on ? rows.map((r) => r.contact_id) : [])} label="Pick all on this page" />
                </Th>
                <Th>Subscriber</Th>
                <Th>Status</Th>
                <Th>
                  <button type="button" onClick={() => (setSort(NEXT_SORT[sort]), reset())} className="flex items-center gap-1 rounded-sm hover:text-ink">
                    Stars {SORT_ICON[sort]}
                  </button>
                </Th>
                <Th>Joined</Th>
                <Th className="pr-5">Came from</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.contact_id} onClick={() => setOpen(r.contact_id)} className="cursor-pointer hover:bg-paper">
                  <Td className="pl-5">
                    <span onClick={(e) => e.stopPropagation()} className="flex">
                      <Checkbox on={picked.includes(r.contact_id)} onChange={(on) => toggle(r.contact_id, on)} label={`Pick ${r.email}`} />
                    </span>
                  </Td>
                  <Td>
                    <button type="button" onClick={() => setOpen(r.contact_id)} className="flex min-w-0 flex-col text-left">
                      <span className="text-[13.5px] font-medium break-words text-ink">{r.name || r.email}</span>
                      {r.name ? <span className="max-w-[260px] truncate text-[12.5px] text-muted" title={r.email}>{r.email}</span> : null}
                    </button>
                  </Td>
                  <Td>
                    <span className="flex flex-wrap items-center gap-1">
                      <Badge tone={STATUS_TONE[r.status]}>{STATUS_WORDS[r.status]}</Badge>
                      {failed.data?.has(r.contact_id) ? <Badge tone="red">Payment failed</Badge> : r.paid ? <Badge tone="green">{r.plan === "gift" ? "Gift" : "Paid"}</Badge> : null}
                    </span>
                  </Td>
                  <Td>
                    <Stars value={r.stars} />
                  </Td>
                  <Td className="text-[13px] whitespace-nowrap text-muted">{dayWords(r.joined)}</Td>
                  <Td className="max-w-[240px] pr-5 text-[13px] text-muted">
                    <span className="block truncate" title={cameFromWords(r.came_from)}>{cameFromWords(r.came_from)}</span>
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

const leftKey = (topic: string) => `claritia:cold-left:${topic}`;
const leftAt = (topic: string) => Number(typeof window === "undefined" ? 0 : (window.localStorage.getItem(leftKey(topic)) ?? 0));

/** Cold readers: Win them back (a ready-made workflow Tia writes), Unsubscribe them, or Leave them. */
function ColdCard({ sb, pub, session, navigate, onChanged }: ShellProps & { onChanged: () => void }) {
  const cold = useQuery(coldKey(pub.topic_id), async () => must(await sb.rpc("publication_cold", { p_topic: pub.topic_id })) as ColdInfo);
  const [left, setLeft] = useState(() => leftAt(pub.topic_id));
  const [busy, act] = useAct(onChanged);
  const c = cold.data;
  if (!c || (!c.waiting && !c.winning_back)) return null;
  const hidden = c.waiting <= left && !c.winning_back;
  if (hidden) return null;
  const live = c.workflow_status === "live";
  const winBack = () =>
    act(
      "win",
      async () => {
        const id = live ? c.workflow : (await postJson<{ workflowId: string }>(session, "/api/newsletters/winback", { topicId: pub.topic_id })).workflowId;
        if (!live) await postJson(session, "/api/workflows/publish", { workflowId: id, note: "Win back" });
        const started = must(await sb.rpc("newsletter_winback_start", { p_topic: pub.topic_id })) as number;
        toast(`Win-back started for ${n(started)} ${started === 1 ? "reader" : "readers"}`);
      },
      "",
    );
  const unsubscribe = async () => {
    if (!(await askConfirm(`Unsubscribe ${n(c.waiting)} cold ${c.waiting === 1 ? "reader" : "readers"}?`, { body: `They stop getting ${pub.name}.`, ok: "Unsubscribe", danger: true }))) return;
    await act("unsub", async () => must(await sb.rpc("newsletter_cold_unsubscribe", { p_topic: pub.topic_id })), "Unsubscribed");
  };
  const leave = () => (window.localStorage.setItem(leftKey(pub.topic_id), String(c.waiting)), setLeft(c.waiting));
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-xl bg-card p-5 shadow-rest">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-[15px] font-semibold text-ink">Cold readers</h3>
        <span className="text-[13px] text-muted">
          {n(c.waiting)} haven&apos;t opened in {c.cold_days} days{c.winning_back ? `, ${n(c.winning_back)} in a win-back` : ""}
        </span>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {c.waiting ? (
          <Button size="sm" onClick={() => void winBack()} busy={busy === "win"}>
            <Star size={14} /> Win them back
          </Button>
        ) : null}
        {c.waiting ? (
          <Button variant="ghost" size="sm" onClick={() => void unsubscribe()} busy={busy === "unsub"}>
            Unsubscribe them
          </Button>
        ) : null}
        {c.workflow ? (
          <Button variant="plain" size="sm" onClick={() => navigate("workflows", c.workflow!)}>
            Edit the emails
          </Button>
        ) : null}
        <span className="flex-1" />
        {c.waiting ? (
          <Button variant="plain" size="sm" onClick={leave}>
            Leave them
          </Button>
        ) : null}
      </div>
    </section>
  );
}

/** What picked rows can do: Add tag, Resend confirm (to the ones waiting) and Unsubscribe. */
function BulkBar({ sb, pub, session, ws, picked, rows, onDone }: ShellProps & { picked: string[]; rows: ReaderRow[]; onDone: () => void }) {
  const tags = useQuery(tagsKey(ws.id), async () => must(await sb.rpc("audience_tags", { p_ws: ws.id })) as TagRow[]);
  const [busy, act] = useAct(onDone);
  const pending = rows.filter((r) => picked.includes(r.contact_id) && r.status === "pending").map((r) => r.contact_id);
  const many = `${n(picked.length)} ${picked.length === 1 ? "reader" : "readers"}`;
  const addTag = async (id: string) => {
    const name = id === NEW_TAG ? await askText("New tag", { placeholder: "Tag name", ok: "Add" }) : null;
    if (id === NEW_TAG && !name) return;
    await act(
      "tag",
      async () => {
        const tag = name ? (must(await sb.rpc("audience_tag_save", { p_ws: ws.id, p_id: null, p_name: name })) as string) : id;
        must(await sb.rpc("contacts_tag", { p_ws: ws.id, p_contacts: picked, p_tag: tag, p_on: true }));
        invalidate(tagsKey(ws.id));
      },
      `Tagged ${many}`,
    );
  };
  const resend = async () => {
    if (!(await askConfirm(`Send the confirm email again to ${n(pending.length)}?`, { body: "Each person gets it at most once a day.", ok: "Send" }))) return;
    await act("resend", async () => postJson(session, "/api/newsletters/resend", { topicId: pub.topic_id, contactIds: pending }), "Sent");
  };
  const unsubscribe = async () => {
    if (!(await askConfirm(`Unsubscribe ${many}?`, { body: `They stop getting ${pub.name}.`, ok: "Unsubscribe", danger: true }))) return;
    await act("unsub", async () => Promise.all(picked.map(async (c) => must(await sb.rpc("publication_remove", { p_topic: pub.topic_id, p_contact: c })))), "Unsubscribed");
  };
  const options = [...(tags.data ?? []).map((t) => ({ value: t.id, label: t.name })), { value: NEW_TAG, label: "New tag…" }];
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl bg-card px-4 py-2.5 shadow-rest">
      <span className="text-[13px] font-medium text-ink">{many} picked</span>
      <span className="flex-1" />
      <Select<string> value="" options={options} onChange={(v) => void addTag(v)} placeholder="Add tag" plainPlaceholder ariaLabel="Add tag" disabled={busy === "tag"} className="w-[150px]" />
      {pending.length ? (
        <Button variant="ghost" size="sm" onClick={() => void resend()} busy={busy === "resend"}>
          Resend confirm
        </Button>
      ) : null}
      <Button variant="ghost" size="sm" onClick={() => void unsubscribe()} busy={busy === "unsub"}>
        Unsubscribe
      </Button>
    </div>
  );
}

type Event = { kind: string; at: string; source?: string; post?: string | null; body?: string; who?: string; plan?: string };
type Reader = {
  contact_id: string;
  email: string;
  name: string | null;
  place: string | null;
  status: ReaderStatus | null;
  stars: number | null;
  last_engaged_at: string | null;
  came_from: CameFrom;
  answer: string | null;
  paid: { plan: string; status: string; now: boolean; amount_cents: number; until: string | null; since: string } | null;
  sent: number;
  opened: number;
  clicked: number;
  referred: number;
  tags: TagRow[];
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

function Drawer(props: ShellProps & { contact: string; onClose: () => void; onChanged: () => void }) {
  const { sb, pub, session, ws, contact, onClose, onChanged } = props;
  const key = `publication_reader:${pub.topic_id}:${contact}`;
  const r = useQuery(key, async () => must(await sb.rpc("publication_reader", { p_topic: pub.topic_id, p_contact: contact })) as Reader);
  const [busy, act] = useAct(() => (invalidate(key), onChanged()));
  const d = r.data;
  const gift = () => act("gift", async () => must(await sb.rpc("paid_gift", { p_topic: pub.topic_id, p_contact: contact, p_days: GIFT_DAYS })), "Gave a free month");
  const remove = async () => {
    if (!d || !(await askConfirm(`Remove ${d.email}?`, { body: `They stop getting ${pub.name}.`, ok: "Remove", danger: true }))) return;
    await act("remove", async () => must(await sb.rpc("publication_remove", { p_topic: pub.topic_id, p_contact: contact })), "Removed");
    onClose();
  };
  const resend = async () => {
    if (!d || !(await askConfirm(`Send the confirm email again to ${d.email}?`, { body: "They get it at most once a day.", ok: "Send" }))) return;
    await act("resend", async () => postJson(session, "/api/newsletters/resend", { topicId: pub.topic_id, contactIds: [contact] }), "Sent");
  };
  const paying = d?.paid?.now && d.paid.plan !== "gift";
  const status = d?.status ?? null;
  const subscribed = status === "subscribed" || status === "cold";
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
        d && (subscribed || status === "pending") ? (
          <div className="flex flex-wrap items-center gap-2">
            {subscribed ? (
              <Button variant="danger" size="sm" onClick={() => void remove()} busy={busy === "remove"}>
                Remove
              </Button>
            ) : null}
            <span className="flex-1" />
            {status === "pending" ? (
              <Button variant="ghost" size="sm" onClick={() => void resend()} busy={busy === "resend"}>
                Resend confirm
              </Button>
            ) : null}
            {subscribed && !paying ? (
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
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            {status ? <Badge tone={STATUS_TONE[status]}>{STATUS_WORDS[status]}</Badge> : null}
            <Stars value={d.stars} size={15} />
            {d.last_engaged_at ? <span className="text-[12.5px] text-muted">Last opened {timeAgo(d.last_engaged_at)}</span> : null}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Fact label="Open rate" value={pct(d.opened, d.sent)} />
            <Fact label="Posts sent" value={n(d.sent)} />
            <Fact label="Clicked" value={n(d.clicked)} />
            <Fact label="Referred" value={n(d.referred)} />
          </div>
          <TagsRow sb={sb} ws={ws.id} contact={contact} tags={d.tags ?? []} act={act} busy={busy} />
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[13px]">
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

/** A reader's tags, each with an x, and Add tag. */
function TagsRow({ sb, ws, contact, tags, act, busy }: { sb: ShellProps["sb"]; ws: string; contact: string; tags: TagRow[]; act: Act; busy: string }) {
  const all = useQuery(tagsKey(ws), async () => must(await sb.rpc("audience_tags", { p_ws: ws })) as TagRow[]);
  const has = new Set(tags.map((t) => t.id));
  const set = (tag: string, on: boolean) => act("tag", async () => (must(await sb.rpc("contacts_tag", { p_ws: ws, p_contacts: [contact], p_tag: tag, p_on: on })), invalidate(tagsKey(ws))), "");
  const add = async (id: string) => {
    if (id !== NEW_TAG) return set(id, true);
    const name = await askText("New tag", { placeholder: "Tag name", ok: "Add" });
    if (!name) return;
    await act("tag", async () => {
      const tag = must(await sb.rpc("audience_tag_save", { p_ws: ws, p_id: null, p_name: name })) as string;
      must(await sb.rpc("contacts_tag", { p_ws: ws, p_contacts: [contact], p_tag: tag, p_on: true }));
      invalidate(tagsKey(ws));
    }, "");
  };
  const options = [...(all.data ?? []).filter((t) => !has.has(t.id)).map((t) => ({ value: t.id, label: t.name })), { value: NEW_TAG, label: "New tag…" }];
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h3 className="text-[12.5px] font-medium text-muted">Tags</h3>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {tags.map((t) => (
          <span key={t.id} className="inline-flex h-6 max-w-full items-center gap-1 rounded-sm bg-paper pr-1 pl-2 text-[12.5px] text-ink shadow-chip">
            <span className="break-words">{t.name}</span>
            <button type="button" onClick={() => void set(t.id, false)} aria-label={`Take off ${t.name}`} className="grid size-4 place-items-center rounded-full text-muted hover:text-ink">
              <X size={11} />
            </button>
          </span>
        ))}
        <Select<string> value="" options={options} onChange={(v) => void add(v)} placeholder="Add tag" plainPlaceholder ariaLabel="Add tag" disabled={busy === "tag"} className="w-[130px]" />
      </div>
    </section>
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
