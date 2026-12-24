"use client";

// The sync's log in words (docs/salesforce-hygiene-plan.md H2, 221): when, who, what happened, the change from
// before to after, and why a row failed or was skipped. Failed rows can be picked and sent again. 50 rows a page.

import { useState } from "react";
import { changeLines } from "@/lib/sources/logWords";
import { Refresh } from "../../Icons";
import { Button, Checkbox, ErrorNote, errorText, must, Segmented, Td, Th, timeAgo, useQuery, type ViewProps } from "../ui";

type Sb = ViewProps["sb"];
type Filter = "all" | "failed" | "skipped";
type Values = Record<string, unknown> | null;
export type LogRow = {
  id: number;
  at: string;
  direction: "in" | "out";
  object: string;
  action: string;
  error: string | null;
  reason: string | null;
  before: Values;
  after: Values;
  retried_at: string | null;
  email: string | null;
  name: string | null;
};

const PAGE = 50;
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "failed", label: "Failed" },
  { value: "skipped", label: "Skipped" },
];
const REASON: Record<string, string> = {
  no_email: "No email",
  converted: "Lead converted",
  validation: "Salesforce rule",
  picklist: "Value not in picklist",
  required: "Required field empty",
  do_not_sync: "Do not sync",
  duplicate: "Duplicate in Salesforce",
  limit: "API limit",
  auth: "Authentication expired",
  merged: "Merged in Salesforce",
};
const ACTION: Record<string, string> = { create: "Created", update: "Updated", delete: "Deleted", error: "Failed", skip: "Skipped", move: "Moved", link: "Linked" };
const WAY: Record<string, string> = { in: "from Salesforce", out: "to Salesforce" };


export function SalesforceLog({ sb, sourceId, owner, start = "all" }: { sb: Sb; sourceId: string; owner: boolean; start?: Filter }) {
  const [filter, setFilter] = useState<Filter>(start);
  const [more, setMore] = useState<LogRow[]>([]);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const q = useQuery(`sf_log:${sourceId}:${filter}`, async () => must(await sb.rpc("sync_log_list", { p_source: sourceId, p_filter: filter, p_before: null })) as LogRow[]);
  const rows = [...(q.data ?? []), ...more];
  const last = rows[rows.length - 1];

  const show = (f: Filter) => {
    setFilter(f);
    setMore([]);
    setPicked(new Set());
  };
  const loadMore = async () => {
    if (!last) return;
    setBusy(true);
    try {
      const next = must(await sb.rpc("sync_log_list", { p_source: sourceId, p_filter: filter, p_before: last.id })) as LogRow[];
      setMore((m) => [...m, ...next]);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const toggle = (id: number, on: boolean) =>
    setPicked((p) => {
      const next = new Set(p);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const retry = async () => {
    setError("");
    setBusy(true);
    try {
      must(await sb.rpc("sync_log_retry", { p_ids: [...picked] }));
      setPicked(new Set());
      setMore([]);
      q.reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const canRetry = (r: LogRow) => owner && r.action === "error" && !r.retried_at;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <Segmented<Filter> label="Show" size="sm" value={filter} options={FILTERS} onChange={show} />
        {picked.size ? (
          <Button size="sm" icon={<Refresh size={13} />} disabled={busy} onClick={() => void retry()}>
            Retry {picked.size}
          </Button>
        ) : null}
      </div>
      <ErrorNote message={q.error ?? error} onRetry={q.error ? q.reload : undefined} />
      {q.data && !rows.length ? <p className="text-[13px] text-muted">No items yet</p> : null}
      {rows.length ? (
        <div className="min-w-0 overflow-x-auto">
          <table className="w-full min-w-0 text-[12px]">
            <thead>
              <tr>
                <Th className="w-8">
                  <span className="sr-only">Select</span>
                </Th>
                <Th>Date</Th>
                <Th>Contact</Th>
                <Th>Record</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <Td>{canRetry(r) ? <Checkbox label={`Select row ${r.id}`} on={picked.has(r.id)} onChange={(v) => toggle(r.id, v)} /> : null}</Td>
                  <Td className="whitespace-nowrap">{timeAgo(r.at)}</Td>
                  <Td className="min-w-0 wrap-break-word">
                    <span className="block text-ink">{r.name ?? r.email ?? r.object}</span>
                    {r.name && r.email ? <span className="block text-muted">{r.email}</span> : null}
                  </Td>
                  <Td className="min-w-0 wrap-break-word">
                    <span className="block text-ink">
                      {ACTION[r.action] ?? r.action} {WAY[r.direction] ?? ""}
                    </span>
                    {changeLines(r.before, r.after).map((l) => (
                      <span key={l} className="block text-muted">
                        {l}
                      </span>
                    ))}
                    {r.reason || r.error ? (
                      <span title={r.error ?? undefined} className={`block ${r.action === "error" ? "text-danger" : "text-muted"}`}>
                        {r.reason ? (REASON[r.reason] ?? r.reason) : r.error}
                      </span>
                    ) : null}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {(q.data?.length ?? 0) >= PAGE && last ? (
        <div className="flex">
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => void loadMore()}>
            Load more
          </Button>
        </div>
      ) : null}
    </div>
  );
}
