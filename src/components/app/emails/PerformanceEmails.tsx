"use client";

// The emails on Performance (docs/performance.md), from the database a page at a time (performance_emails, 249). A few
// sends are listed one by one; from 10 it's a row an email, a workflow with its emails inside, with tabs, a search and
// pages once there are more than fit on one. It loads and fails on its own, so the rest of the report stays.

import { Fragment, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { big, EMAILS_PAGE, LATEST, num, reaches, shareCell, viewOf, type Period } from "@/lib/emails/performance";
import { sendState, type TxLog } from "@/lib/emails/txWords";
import { Check, ChevronDown } from "../../Icons";
import { useNow } from "../people";
import { Badge, Button, Empty, ErrorNote, Loading, must, Panel, Tabs, Td, Th, timeAgo, useDebounced, useQuery, type ViewProps } from "../ui";
import { SortHead } from "./AudienceRow";
import { dayWords, ListBar, SearchBox } from "./ListBar";

/** One send, for the list of a few. */
export type Sent = Pick<TxLog, "id" | "to_email" | "status" | "skip_reason" | "error" | "send_after" | "email_id"> & {
  sent_at: string;
  tx: boolean;
  kind: string;
  name: string;
  opened: boolean;
  tracked: boolean;
  clicked: boolean;
  clickable: boolean;
  workflow_id: string | null;
};
type Numbers = { id: string; name: string; sent: number; delivered: number; tracked: number; opened: number; clickable: number; clicked: number; last_at: string; attention: boolean };
type Kind = "campaign" | "workflow" | "transactional" | "other";
type Item = Numbers & { kind: Kind; flow: boolean; steps: Numbers[] };
type Tab = "all" | "campaign" | "workflow" | "transactional" | "attention";
type Sort = "last" | "sent" | "opened" | "clicked";
type EmailsPage = { total: number; counts: Record<Tab, number>; rows: Item[] };

const TABS: { value: Tab; label: string }[] = [
  { value: "all", label: "All" },
  { value: "campaign", label: "Campaigns" },
  { value: "workflow", label: "Workflows" },
  { value: "transactional", label: "Transactional" },
  { value: "attention", label: "Low delivery" },
];
const KIND: Record<Kind, string> = { campaign: "Campaign", workflow: "Workflow", transactional: "Transactional", other: "Email" };
const VIEW: Record<Period, string> = { "7": "View 7 days", "30": "View 30 days", "90": "View 90 days", "365": "View 12 months" };
/** How many the export reads at a time; performance_emails gives no more. */
const EXPORT_PAGE = 500;
/** Columns a phone leaves out: their numbers sit under the name there. */
const WIDE = "max-md:hidden";
const LINE = "px-4 py-4 text-[13px] text-muted";

type Ask = { days: number; kind?: Tab; q?: string; sort?: Sort; turned?: boolean; offset?: number; limit?: number };
const loadEmails = async (sb: SupabaseClient, ws: string, a: Ask) =>
  must(await sb.rpc("performance_emails", { p_ws: ws, p_days: a.days, p_kind: a.kind ?? "all", p_q: a.q ?? "", p_sort: a.sort ?? "last", p_turned: a.turned ?? false, p_offset: a.offset ?? 0, p_limit: a.limit ?? EMAILS_PAGE })) as EmailsPage;

/** Every email of the period, for the CSV file. */
export async function everyEmail(sb: SupabaseClient, ws: string, days: number, offset = 0): Promise<Item[]> {
  const { rows, total } = await loadEmails(sb, ws, { days, offset, limit: EXPORT_PAGE });
  return rows.length && offset + rows.length < total ? [...rows, ...(await everyEmail(sb, ws, days, offset + rows.length))] : rows;
}

/** A campaign opens on its page, a workflow in its editor, a transactional email in its own. Anything else stays shut. */
function openItem(e: Item, navigate: ViewProps["navigate"]) {
  if (e.flow) return () => navigate("workflows", e.id);
  if (e.kind === "campaign") return () => navigate("emails", `campaigns/${e.id}`);
  return e.kind === "transactional" ? () => navigate("emails", `transactional/${e.id}`) : undefined;
}
function openSend(m: Sent, navigate: ViewProps["navigate"]) {
  if (m.tx) return () => navigate("emails", `transactional/logs/${m.id}`);
  if (m.workflow_id) return () => navigate("workflows", m.workflow_id!);
  return m.kind === "broadcast" ? () => navigate("emails", `campaigns/${m.email_id}`) : undefined;
}

/** Whether any send of the period could show an open or a click. What couldn't gets no column. */
type Seen = { opened: boolean; clicked: boolean };
type Props = Pick<ViewProps, "sb" | "ws" | "navigate"> & { period: Period; onPeriod: (p: Period) => void; sent: number; recent: Sent[]; lastAt: string | null; domain: boolean; words: string; seen: Seen };

export function PerformanceEmails(props: Props) {
  const { navigate, sent, recent, seen } = props;
  const view = viewOf(sent);
  if (view === "none") return <Quiet {...props} />;
  if (view === "sends") return <Sends title="Emails sent" rows={recent} seen={seen} navigate={navigate} />;
  return (
    <>
      <EmailTable {...props} />
      {view === "both" ? <Sends title="Latest sends" rows={recent.slice(0, LATEST)} seen={seen} navigate={navigate} /> : null}
    </>
  );
}

/** No sends in the period: when the last one was, or the next step when there never was one. */
function Quiet({ navigate, period, onPeriod, lastAt, domain, words }: Props) {
  const now = useNow();
  const longer = reaches(lastAt, now, period);
  return (
    <Panel>
      <PartHead title="Emails" />
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 text-[13px] text-muted">
        <span className="min-w-0">{lastAt ? `No emails in ${words}. Last sent ${dayWords(lastAt)}.` : "No emails sent yet."}</span>
        {longer ? (
          <Button variant="ghost" size="sm" onClick={() => onPeriod(longer)}>
            {VIEW[longer]}
          </Button>
        ) : lastAt ? null : (
          <Button variant="ghost" size="sm" onClick={() => (domain ? navigate("workflows") : navigate("emails", "domains"))}>
            {domain ? "Open Workflows" : "Add domain"}
          </Button>
        )}
      </div>
    </Panel>
  );
}

const Mark = ({ on, seen, label }: { on: boolean; seen: boolean; label: string }) =>
  !seen ? <span title="Not tracked">–</span> : on ? <Check size={14} className="inline text-ink" aria-label={label} /> : null;

function Sends({ title, rows, seen, navigate }: { title: string; rows: Sent[]; seen: Seen; navigate: ViewProps["navigate"] }) {
  const now = useNow();
  return (
    <Panel className="min-w-0 overflow-hidden">
      <PartHead title={title}>
        {rows.some((m) => m.tx) ? (
          <button type="button" onClick={() => navigate("emails", "transactional/logs")} className="rounded-sm text-[13px] text-muted hover:text-ink focus-visible:shadow-focus">
            Transactional logs
          </button>
        ) : null}
      </PartHead>
      <table className="w-full border-collapse [&_tbody_tr:last-child_td]:border-b-0">
        <thead>
          <tr>
            <Th>To</Th>
            <Th className={WIDE}>Email</Th>
            <Th>Status</Th>
            {seen.opened ? <Th className={WIDE}>Opened</Th> : null}
            {seen.clicked ? <Th className={WIDE}>Clicked</Th> : null}
            <Th className="pr-4 text-right">Sent</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => {
            const st = sendState(m, now);
            return (
              <Row key={m.id} onOpen={openSend(m, navigate)}>
                <Td className="py-2 whitespace-normal!">
                  <span className="font-medium text-ink [overflow-wrap:anywhere]">{m.to_email}</span>
                  <span className="block text-[13px] break-words text-muted md:hidden">{m.name}</span>
                </Td>
                <Td className={`whitespace-normal! ${WIDE}`}>
                  <span>{m.name}</span>
                </Td>
                <Td>
                  <Badge tone={st.tone}>{st.label}</Badge>
                </Td>
                {seen.opened ? (
                  <Td className={WIDE}>
                    <Mark on={m.opened} seen={m.tracked} label="Opened" />
                  </Td>
                ) : null}
                {seen.clicked ? (
                  <Td className={WIDE}>
                    <Mark on={m.clicked} seen={m.clickable} label="Clicked" />
                  </Td>
                ) : null}
                <Td className="pr-4 text-right text-muted">
                  <span>{timeAgo(m.sent_at)}</span>
                </Td>
              </Row>
            );
          })}
        </tbody>
      </table>
    </Panel>
  );
}

function EmailTable({ sb, ws, navigate, period, words, seen }: Props) {
  const [tab, setTab] = useState<Tab>("all");
  const [search, setSearch] = useState("");
  const [order, setSort] = useState<{ by: Sort; turned: boolean }>({ by: "last", turned: false });
  // An order by a column this period doesn't have goes back to the latest first.
  const sort = (order.by === "opened" && !seen.opened) || (order.by === "clicked" && !seen.clicked) ? { by: "last" as const, turned: false } : order;
  const [open, setOpen] = useState<Set<string>>(new Set());
  const q = useDebounced(search.trim());
  // The page belongs to what it's a page of: another period, tab, search or order starts at the first.
  const of = `${period}:${tab}:${sort.by}:${sort.turned}:${q}`;
  const [page, setPage] = useState({ of, at: 0 });
  if (page.of !== of) setPage({ of, at: 0 });
  const offset = page.of === of ? page.at : 0;
  const list = useQuery(`performance_emails:${ws.id}:${of}:${offset}`, () => loadEmails(sb, ws.id, { days: Number(period), kind: tab, q, sort: sort.by, turned: sort.turned, offset }));
  const d = list.data;
  const total = d?.total ?? 0;
  const tools = !!d && (d.counts.all > EMAILS_PAGE || tab !== "all" || !!search);
  const clear = () => (setTab("all"), setSearch(""));
  const toggle = (id: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const head = (by: Sort, label: string, className = "") => (
    <Th className={`text-right ${className}`}>
      <SortHead label={label} right on={sort.by === by} desc={!(sort.by === by && sort.turned)} onSort={() => setSort({ by, turned: sort.by === by && !sort.turned })} />
    </Th>
  );
  return (
    <Panel className="min-w-0 overflow-hidden">
      <PartHead title="Emails" />
      {tools ? (
        <ListBar label="Emails">
          <Tabs<Tab> inline value={tab} onChange={setTab} tabs={TABS.filter((t) => t.value === "all" || t.value === tab || d.counts[t.value]).map((t) => ({ ...t, count: d.counts[t.value] }))} />
          <span className="flex-1" />
          <SearchBox value={search} onChange={setSearch} placeholder="Search emails" />
        </ListBar>
      ) : null}
      {list.error ? <ErrorNote message={list.error} onRetry={list.reload} className="m-4" /> : null}
      {!d && !list.error ? <Loading /> : null}
      {d && !d.rows.length ? (
        tools ? (
          <Empty drawing="nomatch" title="No emails match" action={<Button variant="ghost" onClick={clear}>Clear search</Button>} />
        ) : (
          <p className={LINE}>No emails in {words}.</p>
        )
      ) : null}
      {d?.rows.length ? (
        <table aria-busy={list.fetching} className="w-full border-collapse [&_tbody_tr:last-child_td]:border-b-0">
          <thead>
            <tr>
              <Th>Email</Th>
              {head("sent", "Sent", "max-md:pr-4")}
              <Th className={`text-right ${WIDE}`}>Delivered</Th>
              {seen.opened ? head("opened", "Opened", WIDE) : null}
              {seen.clicked ? head("clicked", "Clicked", WIDE) : null}
              {head("last", "Last sent", `pr-4 ${WIDE}`)}
            </tr>
          </thead>
          <tbody>
            {d.rows.map((e) => (
              <Fragment key={e.id}>
                <Row onOpen={openItem(e, navigate)}>
                  <Td className="py-2 whitespace-normal!">
                    <span className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="min-w-0 font-medium text-ink [overflow-wrap:anywhere]">{e.name}</span>
                      <Badge>{KIND[e.kind]}</Badge>
                      {e.attention ? <Badge tone="amber">Low delivery</Badge> : null}
                      {e.steps.length > 1 ? (
                        <button
                          type="button"
                          aria-expanded={open.has(e.id)}
                          onClick={(x) => (x.stopPropagation(), toggle(e.id))}
                          onKeyDown={(x) => x.stopPropagation()}
                          className="inline-flex h-7 items-center gap-1 rounded-sm px-1.5 text-[13px] text-muted hover:bg-hover hover:text-ink focus-visible:shadow-focus"
                        >
                          {num(e.steps.length)} emails
                          <ChevronDown size={13} className={open.has(e.id) ? "rotate-180" : ""} />
                        </button>
                      ) : null}
                    </span>
                    <Under e={e} seen={seen} />
                  </Td>
                  <Figures e={e} seen={seen} />
                </Row>
                {open.has(e.id)
                  ? e.steps.map((s) => (
                      <tr key={s.id}>
                        <Td className="py-2 pl-10! whitespace-normal!">
                          <span className="flex min-w-0 flex-wrap items-center gap-2">
                            <span className="min-w-0 [overflow-wrap:anywhere]">{s.name}</span>
                            {s.attention ? <Badge tone="amber">Low delivery</Badge> : null}
                          </span>
                          <Under e={s} seen={seen} />
                        </Td>
                        <Figures e={s} seen={seen} />
                      </tr>
                    ))
                  : null}
              </Fragment>
            ))}
          </tbody>
        </table>
      ) : null}
      {total > EMAILS_PAGE || offset ? (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line-light px-4 py-3">
          <span className="mr-auto text-[12px] text-muted tabular-nums">
            {num(Math.min(offset + 1, total))}–{num(Math.min(offset + EMAILS_PAGE, total))} of {num(total)}
          </span>
          <Button variant="ghost" size="sm" disabled={!offset} onClick={() => setPage({ of, at: Math.max(0, offset - EMAILS_PAGE) })}>
            Previous
          </Button>
          <Button variant="ghost" size="sm" disabled={offset + EMAILS_PAGE >= total} onClick={() => setPage({ of, at: offset + EMAILS_PAGE })}>
            Next
          </Button>
        </div>
      ) : null}
    </Panel>
  );
}

/** A phone's numbers, under the name. */
const Under = ({ e, seen }: { e: Numbers; seen: Seen }) => (
  <span className="mt-0.5 flex flex-wrap gap-x-3 text-[13px] whitespace-nowrap text-muted tabular-nums md:hidden">
    <span>Delivered {shareCell(e.delivered, e.sent)}</span>
    {seen.opened ? <span>Opened {shareCell(e.opened, e.tracked)}</span> : null}
    {seen.clicked ? <span>Clicked {shareCell(e.clicked, e.clickable)}</span> : null}
  </span>
);

/** Its columns. A share shows its two counts on hover, and "–" says it isn't tracked. */
function Figures({ e, seen }: { e: Numbers; seen: Seen }) {
  const share = (part: number, whole: number) => (
    <Td className={`text-right tabular-nums ${WIDE}`}>
      <span title={whole ? `${num(part)} of ${num(whole)}` : "Not tracked"}>{shareCell(part, whole)}</span>
    </Td>
  );
  return (
    <>
      <Td className="text-right tabular-nums max-md:pr-4">
        <span title={num(e.sent)}>{big(e.sent)}</span>
      </Td>
      {share(e.delivered, e.sent)}
      {seen.opened ? share(e.opened, e.tracked) : null}
      {seen.clicked ? share(e.clicked, e.clickable) : null}
      <Td className={`pr-4 text-right text-muted ${WIDE}`}>
        <span>{dayWords(e.last_at)}</span>
      </Td>
    </>
  );
}

export function PartHead({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line-light px-4 py-3">
      <h2 className="flex-1 text-[16px] font-bold tracking-[-0.018em] text-ink">{title}</h2>
      {children}
    </div>
  );
}

export function Row({ onOpen, children }: { onOpen?: () => void; children: React.ReactNode }) {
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
