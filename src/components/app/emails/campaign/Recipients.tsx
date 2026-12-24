"use client";

// A campaign's Recipients tab (docs/campaign-page-plan.md Part 4): each person it went to, with their status, when it
// was sent and when they first opened and clicked, and their clicks (email_campaign_people), 50 a page. Tabs by status
// with their counts, a search by name or address, and Save as list, which makes a list (list_save) of everyone in the
// tab and search and adds them 200 at a time as it reads them (list_add). A draft shows one line and the way back to
// Overview.

import { useState } from "react";
import { ListIcon } from "../../../Icons";
import { askText } from "../../Dialogs";
import { toast } from "../../Toaster";
import { dayWords, ListBar, SearchBox } from "../ListBar";
import { Badge, Button, Empty, ErrorNote, errorText, invalidate, Loading, must, Tabs, Td, Th, useDebounced, useQuery } from "../../ui";
import { NotSent } from "./Performance";
import { contactIds, PEOPLE_PAGE, PEOPLE_PAGE_MAX, pageOffsets, statusTag } from "./results";
import type { CampaignProps } from "./types";

type Status = "all" | "opened" | "clicked" | "bounced" | "unsubscribed" | "waiting";
type PersonRow = { id: string; contact: string | null; email: string; name: string | null; status: string; sent_at: string | null; opened_at: string | null; clicked_at: string | null; clicks: number };
type PeopleData = { counts: Record<Status, number>; total: number; rows: PersonRow[] };

const STATUSES: { value: Status; label: string }[] = [
  { value: "all", label: "All" },
  { value: "opened", label: "Opened" },
  { value: "clicked", label: "Clicked" },
  { value: "bounced", label: "Bounced" },
  { value: "unsubscribed", label: "Unsubscribed" },
  { value: "waiting", label: "Waiting" },
];
const num = (x: number) => x.toLocaleString("en-US");
const people = (x: number) => `${num(x)} ${x === 1 ? "contact" : "contacts"}`;

/** The campaign's Recipients tab. */
export function Recipients(props: CampaignProps) {
  if (props.draft) return <NotSent openTab={props.openTab} />;
  return <PeopleList {...props} />;
}

function PeopleList({ sb, ws, row, navigate }: CampaignProps) {
  const [status, setStatus] = useState<Status>("all");
  const [q, setQ] = useState("");
  const query = useDebounced(q.trim());
  const [offset, setOffset] = useState(0);
  // A new search starts on the first page.
  const [searched, setSearched] = useState(query);
  if (query !== searched) {
    setSearched(query);
    setOffset(0);
  }
  const read = async (s: Status, words: string, limit: number, from: number) =>
    must(await sb.rpc("email_campaign_people", { p_ws: ws.id, p_email: row.id, p_status: s, p_q: words || null, p_limit: limit, p_offset: from })) as PeopleData;
  const r = useQuery(`email_campaign_people:${row.id}:${status}:${query}:${offset}`, () => read(status, query, PEOPLE_PAGE, offset));
  const [saving, setSaving] = useState(false);

  const d = r.data;
  const total = d?.total ?? 0;
  const counts = d?.counts;
  const tabs = STATUSES.filter((t) => t.value !== "waiting" || status === "waiting" || !!counts?.waiting).map((t) => ({ ...t, count: counts?.[t.value] }));
  const label = STATUSES.find((t) => t.value === status)!.label;

  /** Everyone in the tab and search, as a new list: read 200 at a time, each page added as it comes. */
  const saveAsList = async () => {
    const [s, words, all] = [status, query, total];
    const name = (await askText("List name", { picture: "list", initial: s === "all" ? row.name : `${row.name}: ${label}`, ok: "Create" }))?.trim();
    if (!name) return;
    setSaving(true);
    try {
      const list = must(await sb.rpc("list_save", { p_ws: ws.id, p_id: null, p_name: name })) as string;
      const added = await pageOffsets(all).reduce(async (before, from) => {
        const sum = await before;
        const ids = contactIds((await read(s, words, PEOPLE_PAGE_MAX, from)).rows);
        if (!ids.length) return sum;
        return sum + (must(await sb.rpc("list_add", { p_ws: ws.id, p_list: list, p_contacts: ids })) as number);
      }, Promise.resolve(0));
      invalidate(`lists:${ws.id}`);
      invalidate(`audience_count:${ws.id}`);
      invalidate((k) => k.startsWith(`audience_stats:${ws.id}:`) || k.startsWith(`audience_people:${ws.id}:`));
      toast({ text: `Saved ${people(added)} to ${name}`, action: { label: "Open Audiences", run: () => navigate("emails", `audiences/list/${list}`) } });
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    } finally {
      setSaving(false);
    }
  };

  const pick = (s: Status) => {
    setStatus(s);
    setOffset(0);
  };
  const body = () => {
    if (r.error && !d) return <ErrorNote message={r.error} onRetry={r.reload} className="m-4" />;
    if (!d) return <Loading />;
    if (!d.rows.length && query)
      return (
        <Empty
          drawing="nomatch"
          title="No matches"
          action={
            <Button variant="ghost" onClick={() => setQ("")}>
              Clear search
            </Button>
          }
        />
      );
    if (!d.rows.length) return <p className="px-4 py-6 text-[13px] text-muted">No contacts</p>;
    return (
      <>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse">
            <thead>
              <tr>
                <Th>Contact</Th>
                <Th>Status</Th>
                <Th>Sent</Th>
                <Th>Opened</Th>
                <Th>Clicked</Th>
                <Th className="pr-4 text-right">Clicks</Th>
              </tr>
            </thead>
            <tbody>
              {d.rows.map((p) => {
                const tag = statusTag(p.status);
                return (
                  <tr key={p.id}>
                    <Td className="py-1.5">
                      <span className="flex max-w-[320px] min-w-0 flex-col">
                        <span className="truncate text-ink" title={p.name ?? p.email}>
                          {p.name ?? p.email}
                        </span>
                        {p.name ? (
                          <span className="truncate text-[12px] text-muted" title={p.email}>
                            {p.email}
                          </span>
                        ) : null}
                      </span>
                    </Td>
                    <Td>
                      <Badge tone={tag.tone}>{tag.label}</Badge>
                    </Td>
                    <When iso={p.sent_at} />
                    <When iso={p.opened_at} />
                    <When iso={p.clicked_at} />
                    <Td className="pr-4 text-right tabular-nums">{num(p.clicks)}</Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {total > PEOPLE_PAGE ? (
          <div className="flex flex-wrap items-center justify-end gap-2 px-4 py-3">
            <span className="mr-auto text-[12px] text-muted tabular-nums">
              {num(offset + 1)}–{num(Math.min(offset + PEOPLE_PAGE, total))} of {num(total)}
            </span>
            <Button variant="ghost" size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PEOPLE_PAGE))}>
              Previous
            </Button>
            <Button variant="ghost" size="sm" disabled={offset + PEOPLE_PAGE >= total} onClick={() => setOffset(offset + PEOPLE_PAGE)}>
              Next
            </Button>
          </div>
        ) : null}
      </>
    );
  };

  return (
    <div className="flex min-h-full flex-col">
      <ListBar>
        <Tabs<Status> inline value={status} onChange={pick} tabs={tabs} />
        <span className="flex-1" />
        <SearchBox value={q} onChange={setQ} placeholder="Search contacts" />
        <Button variant="ghost" size="sm" busy={saving} disabled={!total} onClick={() => void saveAsList()}>
          <ListIcon size={14} />
          Save as list
        </Button>
      </ListBar>
      {body()}
    </div>
  );
}

/** A time in a table cell: the day and time, or a dash. */
function When({ iso }: { iso: string | null }) {
  return <Td className="text-muted tabular-nums">{iso ? dayWords(iso, true) : "—"}</Td>;
}
