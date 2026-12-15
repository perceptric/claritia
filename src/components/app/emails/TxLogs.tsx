"use client";

// Email › Transactional › Logs (docs/transactional-newsletter-v4-plan.md T7): every send with filters for the email,
// status, time and address. A row opens the send: the email as it went (the stored HTML filled with the send's data,
// in a sandboxed frame), the data, every change with its time, Resend and Copy as curl.

import { useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { fillData } from "@/lib/workflows/merge";
import { sendSnippet } from "@/lib/api/snippets";
import { Check, Copy, Refresh } from "../../Icons";
import { Select } from "../Select";
import { Sheet } from "../Sheet";
import { CodeBox } from "../SharePieces";
import { toast } from "../Toaster";
import { Badge, Button, ErrorNote, errorText, Input, Loading, must, postJson, Td, Th, timeAgo, useQuery, type Tone, type ViewProps } from "../ui";
import { origin } from "./newsletterParts";

export type TxEmailRef = { id: string; name: string; slug: string; subject: string };
type Log = { id: string; to_email: string; status: string; skip_reason: string | null; error: string | null; created_at: string; sent_at: string | null; first_open_at: string | null; first_click_at: string | null; email_id: string; vars: Record<string, string> | null };
type Send = Log & { delivered_at: string | null; complained_at: string | null; bounced: string | null; provider_id: string | null };
type Ev = { id: number; kind: string; data: Record<string, unknown>; at: string };
type Mail = { id: string; name: string; slug: string | null; subject: string; preheader: string | null; html: string };

export const STATUS_TONE: Record<string, Tone> = { delivered: "green", sent: "green", queued: "gray", sending: "amber", bounced: "red", complained: "red", rejected: "red", failed: "red", skipped: "amber", suppressed: "amber", unknown: "amber" };
export const STATUS_LABEL: Record<string, string> = { delivered: "Delivered", sent: "Sent", queued: "Queued", sending: "Sending", bounced: "Bounced", complained: "Spam", rejected: "Rejected", failed: "Failed", skipped: "Not sent", suppressed: "Blocked", unknown: "Unknown" };
const LOG_LIMIT = 200;
const ALL = "";
const HOUR_MS = 3_600_000;
const DAY_H = 24;
const WEEK_DAYS = 7;
const MONTH_DAYS = 30;
const QUARTER_DAYS = 90;
const JSON_INDENT = 2;
const SINCE: { value: string; label: string; hours: number }[] = [
  { value: "1d", label: "Last 24 hours", hours: DAY_H },
  { value: "7d", label: "Last 7 days", hours: DAY_H * WEEK_DAYS },
  { value: "30d", label: "Last 30 days", hours: DAY_H * MONTH_DAYS },
  { value: "90d", label: "Last 90 days", hours: DAY_H * QUARTER_DAYS },
];
const STATUSES = ["queued", "sent", "delivered", "bounced", "complained", "failed", "skipped"];
const FRAME_HEIGHT = 440;

const subjectOf = (subject: string, vars: Record<string, string> | null) => fillData(subject, vars ?? {});

export function Logs({ sb, session, wsId, emails, open, navigate }: { sb: ViewProps["sb"]; session: Session; wsId: string; emails: TxEmailRef[]; open?: string; navigate: ViewProps["navigate"] }) {
  const [only, setOnly] = useState(ALL);
  const [status, setStatus] = useState(ALL);
  const [since, setSince] = useState("30d");
  const [search, setSearch] = useState("");
  const ids = only ? [only] : emails.map((e) => e.id);
  const hours = SINCE.find((s) => s.value === since)?.hours ?? DAY_H * MONTH_DAYS;
  const q = search.trim().toLowerCase();
  const logs = useQuery(`tx_logs:${wsId}:${only}:${status}:${since}:${q}`, async () => {
    if (!ids.length) return [] as Log[];
    let r = sb
      .from("email_messages")
      .select("id, to_email, status, skip_reason, error, created_at, sent_at, first_open_at, first_click_at, email_id, vars")
      .eq("workspace_id", wsId)
      .in("email_id", ids)
      .gte("created_at", new Date(Date.now() - hours * HOUR_MS).toISOString());
    if (status) r = r.eq("status", status);
    // The address as typed, its % _ and \ taken literally: "ana_1" finds "ana_1@x.com", never "anaX1@x.com".
    if (q) r = r.ilike("to_email", `${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);
    return (must(await r.order("created_at", { ascending: false }).limit(LOG_LIMIT)) ?? []) as Log[];
  });
  const byId = new Map(emails.map((e) => [e.id, e]));
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Select<string> value={only} ariaLabel="Email" className="h-9 rounded-sm px-3 shadow-outline" options={[{ value: ALL, label: "Every email" }, ...emails.map((e) => ({ value: e.id, label: e.name }))]} onChange={setOnly} />
        <Select<string> value={status} ariaLabel="Status" className="h-9 rounded-sm px-3 shadow-outline" options={[{ value: ALL, label: "Any status" }, ...STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] ?? s }))]} onChange={setStatus} />
        <Select<string> value={since} ariaLabel="Time" className="h-9 rounded-sm px-3 shadow-outline" options={SINCE.map((s) => ({ value: s.value, label: s.label }))} onChange={setSince} />
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by address" aria-label="Search by address" className="h-9 w-56 min-w-0" />
      </div>
      <ErrorNote message={logs.error} onRetry={logs.reload} />
      {!logs.data && !logs.error ? <Loading /> : null}
      {logs.data && !logs.data.length ? <p className="text-[13px] text-muted">No sends match.</p> : null}
      {!logs.data?.length ? null : (
        <div className="overflow-x-auto rounded-xl bg-card shadow-rest">
          <table className="w-full min-w-[860px] border-collapse [&_tbody_tr:last-child_td]:border-b-0">
            <thead>
              <tr>
                <Th className="pl-5">To</Th>
                <Th>Email</Th>
                <Th>Subject</Th>
                <Th>Status</Th>
                <Th>Sent</Th>
                <Th className="text-center">Opened</Th>
                <Th className="pr-5 text-center">Clicked</Th>
              </tr>
            </thead>
            <tbody>
              {logs.data.map((m) => {
                const e = byId.get(m.email_id);
                return (
                  <tr key={m.id} onClick={() => navigate("emails", `transactional/logs/${m.id}`)} className="cursor-pointer hover:bg-hover">
                    <Td className="max-w-[240px] truncate pl-5">
                      <span title={m.to_email}>{m.to_email}</span>
                    </Td>
                    <Td className="wrap-break-word">{e?.name ?? ""}</Td>
                    <Td className="max-w-[240px] truncate text-body">
                      <span title={e ? subjectOf(e.subject, m.vars) : undefined}>{e ? subjectOf(e.subject, m.vars) : ""}</span>
                    </Td>
                    <Td>
                      <span title={m.skip_reason ?? m.error ?? undefined}>
                        <Badge tone={STATUS_TONE[m.status] ?? "gray"}>{STATUS_LABEL[m.status] ?? m.status}</Badge>
                      </span>
                    </Td>
                    <Td className="text-muted">{timeAgo(m.sent_at ?? m.created_at)}</Td>
                    <Td className="text-center">{m.first_open_at ? <Check size={13} className="inline text-signal" aria-label="Opened" /> : null}</Td>
                    <Td className="pr-5 text-center">{m.first_click_at ? <Check size={13} className="inline text-signal" aria-label="Clicked" /> : null}</Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {open ? <SendSheet sb={sb} session={session} wsId={wsId} id={open} onClose={() => navigate("emails", "transactional/logs")} onSent={(id) => navigate("emails", `transactional/logs/${id}`)} /> : null}
    </div>
  );
}

const EVENT_LABEL: Record<string, string> = { delivered: "Delivered", bounced: "Bounced", complained: "Marked as spam", rejected: "Rejected", delayed: "Delayed", clicked: "Clicked", unsubscribed: "Unsubscribed", opened: "Opened" };

/** Every change of one send with its time: from its own row, then each provider event that adds something. */
export function timeline(m: Send, events: Ev[]): { key: string; label: string; at: string; note?: string }[] {
  const own = [
    { key: "queued", label: "Queued", at: m.created_at },
    ...(m.sent_at ? [{ key: "sent", label: "Sent", at: m.sent_at, ...(m.provider_id ? { note: m.provider_id } : {}) }] : []),
    ...(m.delivered_at ? [{ key: "delivered", label: "Delivered", at: m.delivered_at }] : []),
    ...(m.first_open_at ? [{ key: "opened", label: "Opened", at: m.first_open_at }] : []),
    ...(m.first_click_at ? [{ key: "clicked", label: "Clicked", at: m.first_click_at }] : []),
    ...(m.complained_at ? [{ key: "complained", label: "Marked as spam", at: m.complained_at }] : []),
  ];
  const seen = new Set(own.map((x) => x.key));
  const more = events
    .filter((e) => e.kind === "clicked" || e.kind === "delayed" || !seen.has(e.kind))
    .filter((e) => !(e.kind === "clicked" && !e.data?.url && seen.has("clicked")))
    .map((e) => {
      const note = [e.data?.url, e.data?.reason].find((x): x is string => typeof x === "string");
      return { key: `ev:${e.id}`, label: EVENT_LABEL[e.kind] ?? e.kind, at: e.at, ...(note ? { note } : {}) };
    });
  return [...own, ...more].sort((a, b) => a.at.localeCompare(b.at));
}

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" });

/** One send, opened from Logs. */
function SendSheet({ sb, session, wsId, id, onClose, onSent }: { sb: ViewProps["sb"]; session: Session; wsId: string; id: string; onClose: () => void; onSent: (id: string) => void }) {
  const data = useQuery(`tx_send:${wsId}:${id}`, async () => {
    const m = must(
      await sb
        .from("email_messages")
        .select("id, to_email, status, skip_reason, error, created_at, sent_at, delivered_at, first_open_at, first_click_at, complained_at, bounced, provider_id, email_id, vars")
        .eq("workspace_id", wsId)
        .eq("id", id)
        .maybeSingle(),
    ) as Send | null;
    if (!m) return null;
    const [mail, events] = await Promise.all([
      sb.from("emails").select("id, name, slug, subject, preheader, html").eq("workspace_id", wsId).eq("id", m.email_id).maybeSingle(),
      sb.from("email_events").select("id, kind, data, at").eq("workspace_id", wsId).eq("message_id", id).order("at"),
    ]);
    return { m, mail: must(mail) as Mail | null, events: (must(events) ?? []) as Ev[] };
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const d = data.data;
  const vars = d?.m.vars ?? {};
  const curl = d?.mail?.slug ? sendSnippet("curl", { base: origin(), email: d.mail.slug, data: vars, to: d.m.to_email }) : "";
  const copyCurl = async () => {
    try {
      await navigator.clipboard.writeText(curl);
      toast("Copied");
    } catch {
      setError("Couldn't copy.");
    }
  };
  const resend = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await postJson<{ id: string }>(session, "/api/emails/transactional", { workspaceId: wsId, action: "resend", id });
      toast("Sent again");
      onSent(r.id);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      title={d?.m.to_email ?? "Send"}
      onClose={onClose}
      wide
      actions={
        d?.mail?.slug ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" size="sm" onClick={() => void copyCurl()}>
              <Copy size={13} /> Copy as curl
            </Button>
            <Button size="sm" busy={busy} onClick={() => void resend()}>
              <Refresh size={13} /> Resend
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className="flex min-w-0 flex-col gap-5 p-5">
        <ErrorNote message={error || data.error} onRetry={!error && data.error ? data.reload : undefined} />
        {!d && !data.error ? <Loading /> : null}
        {data.data === null ? <p className="text-[13px] text-muted">Send not found.</p> : null}
        {!d ? null : (
          <>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Badge tone={STATUS_TONE[d.m.status] ?? "gray"}>{STATUS_LABEL[d.m.status] ?? d.m.status}</Badge>
              <span className="text-[13px] text-muted">{d.mail?.name}</span>
              <code className="font-mono text-[12px] text-faint">{d.m.id}</code>
            </div>
            {d.m.error || d.m.skip_reason ? <p className="rounded-lg bg-butter-wash px-3 py-2 text-[12.5px] text-butter [overflow-wrap:anywhere]">{d.m.error ?? d.m.skip_reason}</p> : null}
            {d.mail ? (
              <section className="flex min-w-0 flex-col gap-2">
                <div className="flex min-w-0 flex-col">
                  <span className="text-[14px] font-medium text-ink wrap-break-word">{subjectOf(d.mail.subject, vars)}</span>
                  {d.mail.preheader ? <span className="text-[12.5px] text-muted wrap-break-word">{subjectOf(d.mail.preheader, vars)}</span> : null}
                </div>
                <div className="overflow-hidden rounded-xl bg-white shadow-rest">
                  <iframe title="The email as sent" sandbox="" srcDoc={fillData(d.mail.html, vars)} className="block w-full border-0 bg-white" style={{ height: FRAME_HEIGHT }} />
                </div>
              </section>
            ) : null}
            <section className="flex min-w-0 flex-col gap-2">
              <h3 className="m-0 text-[13px] font-medium text-ink">Data</h3>
              <CodeBox code={JSON.stringify(vars, null, JSON_INDENT)} label="JSON" />
            </section>
            <section className="flex min-w-0 flex-col gap-2">
              <h3 className="m-0 text-[13px] font-medium text-ink">Timeline</h3>
              <ol className="m-0 flex list-none flex-col divide-y divide-line rounded-xl bg-card p-0 shadow-rest">
                {timeline(d.m, d.events).map((t) => (
                  <li key={t.key} className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-2.5 text-[13px]">
                    <span className="w-32 shrink-0 font-medium text-ink">{t.label}</span>
                    <span className="shrink-0 text-muted tabular-nums">{when(t.at)}</span>
                    {t.note ? <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-faint" title={t.note}>{t.note}</span> : null}
                  </li>
                ))}
              </ol>
            </section>
          </>
        )}
      </div>
    </Sheet>
  );
}
