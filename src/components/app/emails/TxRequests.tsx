"use client";

// Email › Transactional › API requests (docs/transactional-newsletter-v4-plan.md T7): every /api/v1 call of the last
// 30 days (api_requests, 206), newest first, with filters for the status and the key. Bodies are never kept; a 4xx or
// 5xx shows its error's code and message.

import { useState } from "react";
import { Select } from "../Select";
import { Badge, Button, ErrorNote, Loading, must, Td, Th, useQuery, type Tone, type ViewProps } from "../ui";

type Req = { id: number; method: string; route: string; status: number; ms: number; request_id: string | null; error_code: string | null; error_message: string | null; created_at: string; key_id: string | null; key_name: string | null; key_prefix: string | null };
type Key = { id: string; name: string; prefix: string };

const PAGE = 100;
const ALL = "";
const CLASSES = [
  { value: ALL, label: "Any status" },
  { value: "2xx", label: "2xx" },
  { value: "4xx", label: "4xx" },
  { value: "5xx", label: "5xx" },
];
const OK_MAX = 299;
const CLIENT_MAX = 499;

const toneOf = (status: number): Tone => [{ max: OK_MAX, tone: "green" as Tone }, { max: CLIENT_MAX, tone: "amber" as Tone }].find((x) => status <= x.max)?.tone ?? "red";
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" });

export function Requests({ sb, wsId }: { sb: ViewProps["sb"]; wsId: string }) {
  const [cls, setCls] = useState(ALL);
  const [key, setKey] = useState(ALL);
  const [more, setMore] = useState<Req[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState("");
  const keys = useQuery(`api_keys_names:${wsId}`, async () => (must(await sb.from("api_keys").select("id, name, prefix").eq("workspace_id", wsId).order("created_at")) ?? []) as Key[]);
  const page = (before: string | null) => sb.rpc("api_requests_page", { p_ws: wsId, p_class: cls || null, p_key: key || null, p_before: before, p_limit: PAGE });
  const rows = useQuery(`api_requests:${wsId}:${cls}:${key}`, async () => (must(await page(null)) ?? []) as Req[]);
  const all = [...(rows.data ?? []), ...more];
  const last = all[all.length - 1];
  const loadMore = async () => {
    if (!last) return;
    setLoadingMore(true);
    setMoreError("");
    try {
      const next = (must(await page(last.created_at)) ?? []) as Req[];
      setMore((m) => [...m, ...next]);
    } catch {
      setMoreError("Couldn't load more. Try again.");
    } finally {
      setLoadingMore(false);
    }
  };
  const hasMore = all.length > 0 && all.length % PAGE === 0;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Select<string> value={cls} ariaLabel="Status" className="h-9 rounded-sm px-3 shadow-outline" options={CLASSES} onChange={(v) => {
            setMore([]);
            setCls(v);
          }} />
        <Select<string> value={key} ariaLabel="Key" className="h-9 rounded-sm px-3 shadow-outline" options={[{ value: ALL, label: "Every key" }, ...(keys.data ?? []).map((k) => ({ value: k.id, label: `${k.name} · ${k.prefix}` }))]}
          onChange={(v) => {
            setMore([]);
            setKey(v);
          }}
        />
      </div>
      <ErrorNote message={rows.error} onRetry={rows.reload} />
      {!rows.data && !rows.error ? <Loading /> : null}
      {rows.data && !all.length ? <p className="text-[13px] text-muted">No calls in the last 30 days.</p> : null}
      {all.length ? (
        <div className="overflow-x-auto rounded-xl bg-card shadow-rest">
          <table className="w-full min-w-[900px] border-collapse [&_tbody_tr:last-child_td]:border-b-0">
            <thead>
              <tr>
                <Th className="pl-5">Time</Th>
                <Th>Call</Th>
                <Th>Status</Th>
                <Th className="text-right">Time taken</Th>
                <Th>Key</Th>
                <Th className="pr-5">Request ID</Th>
              </tr>
            </thead>
            <tbody>
              {all.map((r) => (
                <tr key={r.id}>
                  <Td className="pl-5 whitespace-nowrap text-muted tabular-nums">{when(r.created_at)}</Td>
                  <Td className="min-w-0">
                    <div className="flex min-w-0 flex-col">
                      <span className="font-mono text-[12px] text-ink [overflow-wrap:anywhere]">
                        {r.method} {r.route}
                      </span>
                      {r.status > OK_MAX && (r.error_code || r.error_message) ? (
                        <span className="text-[12px] text-muted [overflow-wrap:anywhere]">{[r.error_code, r.error_message].filter(Boolean).join(": ")}</span>
                      ) : null}
                    </div>
                  </Td>
                  <Td>
                    <Badge tone={toneOf(r.status)}>{String(r.status)}</Badge>
                  </Td>
                  <Td className="text-right text-muted tabular-nums">{r.ms} ms</Td>
                  <Td className="text-body">{r.key_name ? `${r.key_name} · ${r.key_prefix ?? ""}` : "Removed key"}</Td>
                  <Td className="max-w-[200px] truncate pr-5">
                    <code className="font-mono text-[11.5px] text-faint" title={r.request_id ?? undefined}>
                      {r.request_id ?? ""}
                    </code>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <ErrorNote message={moreError} />
      {hasMore ? (
        <Button variant="ghost" size="sm" className="self-start" busy={loadingMore} onClick={() => void loadMore()}>
          Load more
        </Button>
      ) : null}
    </div>
  );
}
