"use client";

// Emails › Workflows › Logs (docs/transactional-build.md): every transactional send, newest first, with filters for the email,
// its state and the address. A row opens the send: what happened and when, the email as that person got it, its data,
// and Send again, or Cancel while it's scheduled. An email that hides its data shows dots in its place and can't go again from here.

import { useState } from "react";
import { asWords, DATA_DAYS, dataState, LOG_STATES, resentLine, sendState, subjectOf, timeline, whyNot, type TxEvent, type TxLog, type TxSend } from "@/lib/emails/txWords";
import { Check } from "../../../Icons";
import { useNow } from "../../people";
import { askConfirm } from "../../Dialogs";
import { Select } from "../../Select";
import { Sheet } from "../../Sheet";
import { CodeBox } from "../../SharePieces";
import { toast } from "../../Toaster";
import { Badge, Button, Empty, ErrorNote, errorText, Input, invalidate, Loading, must, postJson, Td, Th, timeAgo, useDebounced, usePoll, useQuery, type ViewProps } from "../../ui";
import { Group, Mail, ROW_COLS, useKits, type TxEmail, type TxRow } from "./shared";

const COLS = "id, to_email, status, skip_reason, error, created_at, send_after, sent_at, first_open_at, first_click_at, bot_open, test, email_id, vars, tx_extra, emails!inner(name, subject)";
type Row = TxLog & { emails: { name: string; subject: string } };
const PAGE = 100;
const ALL = "";
/** The email filter's prefix for a transactional workflow: all of its emails, in every version. */
const WF = "wf:";
const STATES = [{ value: ALL, label: "Any status" }, ...LOG_STATES.map(({ value, label }) => ({ value, label }))];
const PICK = "h-9 rounded-sm px-3 shadow-outline";

const soon = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const Tick = ({ on, label }: { on: boolean; label: string }) => (on ? <Check size={14} className="text-ink" aria-label={label} /> : null);

export function Logs({ sb, session, ws, navigate, emails, open }: Pick<ViewProps, "sb" | "session" | "ws" | "navigate"> & { emails: TxEmail[]; open?: string }) {
  const now = useNow();
  const [only, setOnly] = useState(ALL);
  const [status, setStatus] = useState(ALL);
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const q = useDebounced(search.trim().toLowerCase());
  const flows = useQuery(`tx_flows:${ws.id}`, async () => (must(await sb.from("workflows").select("id, name").eq("workspace_id", ws.id).not("draft->tx", "is", null).order("name")) ?? []) as { id: string; name: string }[]);
  const logs = useQuery(`tx_logs:${ws.id}:${only}:${status}:${limit}:${q}`, async () => {
    let r = sb.from("email_messages").select(COLS).eq("workspace_id", ws.id).eq("tx", true);
    if (only.startsWith(WF)) {
      const sent = (must(await sb.from("workflow_emails").select("email_id").eq("workflow_id", only.slice(WF.length)).order("version", { ascending: false }).limit(PAGE)) ?? []) as { email_id: string }[];
      r = r.in("email_id", sent.map((x) => x.email_id));
    } else if (only) r = r.eq("email_id", only);
    const state = LOG_STATES.find((s) => s.value === status);
    if (state) r = r.or(state.where);
    // The address as typed, its % _ and \ taken literally: "ana_1" finds "ana_1@x.com", never "anaX1@x.com".
    if (q) r = r.ilike("to_email", `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);
    return (must(await r.order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit + 1)) ?? []) as unknown as Row[];
  });
  const rows = (logs.data ?? []).slice(0, limit);
  usePoll(logs.reload, rows.some((m) => m.status === "queued" || m.status === "sending"), { every: 5000, backoff: 1.4, max: 30_000, stopAfter: 10 * 60_000 });
  // Opens are only counted for emails that apply marketing preferences, so without one the column would always be empty.
  const opens = emails.some((e) => e.marketing) || rows.some((m) => m.first_open_at);
  const filtered = !!(only || status || q);
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        <Select<string> value={only} ariaLabel="Email" className={PICK} options={[{ value: ALL, label: "Every email" }, ...(flows.data ?? []).map((w) => ({ value: `${WF}${w.id}`, label: w.name })), ...emails.map((e) => ({ value: e.id, label: e.name }))]} onChange={setOnly} />
        <Select<string> value={status} ariaLabel="Status" className={PICK} options={STATES} onChange={setStatus} />
        <div className="w-60 max-w-full">
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by address" aria-label="Search by address" autoCapitalize="none" spellCheck={false} />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <ErrorNote message={logs.error} onRetry={logs.reload} className="m-4" />
        {!logs.data && !logs.error ? <Loading /> : null}
        {logs.data && !rows.length ? filtered ? <Empty drawing="nomatch" title="No sends match" /> : <p className="px-4 py-6 text-[13px] text-muted">No sends yet.</p> : null}
        {rows.length ? (
          <table className="w-full min-w-[820px] border-collapse">
            <thead>
              <tr>
                <Th>To</Th>
                <Th>Status</Th>
                <Th>Email</Th>
                <Th>Subject</Th>
                <Th>Sent</Th>
                {opens ? <Th>Opened</Th> : null}
                <Th>Clicked</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => {
                const st = sendState(m, now);
                const subject = subjectOf(m, m.emails.subject);
                return (
                  <tr key={m.id} onClick={() => navigate("emails", `transactional/logs/${m.id}`)} className={`cursor-pointer hover:bg-hover ${open === m.id ? "bg-hover" : ""}`}>
                    <Td>
                      <span className="flex min-w-0 items-center gap-2">
                        <button type="button" title={m.to_email} className="max-w-[260px] truncate text-left font-medium text-ink">
                          {m.to_email}
                        </button>
                        {m.test ? <Badge>Test</Badge> : null}
                      </span>
                    </Td>
                    <Td>
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </Td>
                    <Td>{m.emails.name}</Td>
                    <Td className="max-w-[300px] truncate text-body">
                      <span title={subject}>{subject}</span>
                    </Td>
                    <Td className="text-muted">{st.label === "Scheduled" ? soon(m.send_after!) : timeAgo(m.sent_at ?? m.created_at)}</Td>
                    {opens ? (
                      <Td>
                        <Tick on={!!m.first_open_at && !m.bot_open} label="Opened" />
                      </Td>
                    ) : null}
                    <Td>
                      <Tick on={!!m.first_click_at} label="Clicked" />
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : null}
        {(logs.data?.length ?? 0) > limit ? (
          <div className="p-4">
            <Button variant="ghost" size="sm" busy={logs.fetching} onClick={() => setLimit(limit + PAGE)}>
              Show more
            </Button>
          </div>
        ) : null}
      </div>
      {open ? <SendSheet key={open} sb={sb} session={session} ws={ws} id={open} onClose={() => navigate("emails", "transactional/logs")} onSent={(id) => navigate("emails", `transactional/logs/${id}`)} /> : null}
    </div>
  );
}

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" });
const JSON_INDENT = 2;
const MOVING = new Set(["queued", "sending", "sent"]);

/** One send, opened from Logs. */
function SendSheet({ sb, session, ws, id, onClose, onSent }: Pick<ViewProps, "sb" | "session" | "ws"> & { id: string; onClose: () => void; onSent: (id: string) => void }) {
  const now = useNow();
  const kits = useKits(sb, ws.id);
  const send = useQuery(`tx_send:${ws.id}:${id}`, async () => {
    const m = must(await sb.from("email_messages").select("id, to_email, status, skip_reason, error, created_at, send_after, sent_at, delivered_at, first_open_at, first_click_at, bot_open, complained_at, bounced, test, email_id, vars, tx_extra").eq("workspace_id", ws.id).eq("id", id).eq("tx", true).maybeSingle()) as unknown as TxSend | null;
    if (!m) return null;
    const [mail, events] = await Promise.all([
      sb.from("emails").select(ROW_COLS).eq("workspace_id", ws.id).eq("id", m.email_id).maybeSingle(),
      sb.from("email_events").select("id, kind, data, at").eq("workspace_id", ws.id).eq("message_id", id).order("at"),
    ]);
    return { m, mail: must(mail) as unknown as TxRow | null, events: (must(events) ?? []) as TxEvent[] };
  });
  usePoll(send.reload, !!send.data && MOVING.has(send.data.m.status), { every: 4000, backoff: 1.4, max: 30_000, stopAfter: 5 * 60_000 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const d = send.data;
  const st = d ? sendState(d.m, now) : null;
  const data = d ? dataState(d.m, now) : "deleted";
  const again = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await postJson<{ id: string; status: string; left: string[] }>(session, "/api/emails/transactional", { workspaceId: ws.id, action: "resend", id });
      toast(resentLine(r));
      invalidate(`tx_logs:${ws.id}`);
      invalidate(`tx_usage:${ws.id}`);
      onSent(r.id);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const cancel = async () => {
    if (!(await askConfirm("Cancel scheduled email", { ok: "Cancel email", cancel: "Keep", danger: true }))) return;
    setBusy(true);
    setError("");
    try {
      const r = await postJson<{ canceled: boolean }>(session, "/api/emails/transactional", { workspaceId: ws.id, action: "cancel", id });
      if (!r.canceled) setError("This email was already sent.");
      invalidate(`tx_logs:${ws.id}`);
      invalidate(`tx_usage:${ws.id}`);
      send.reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const x = d?.m.tx_extra ?? {};
  const chips = [...(x.attachments ?? []).map((a) => a.filename ?? "Attachment"), ...(x.cc ?? []).map((a) => `cc ${a}`), ...(x.bcc ?? []).map((a) => `bcc ${a}`), ...(x.tags ?? []).map((t) => `${t.name}: ${t.value}`)];
  const why = d ? whyNot(d.m) : "";
  return (
    <Sheet
      title={d?.m.to_email ?? "Send"}
      onClose={onClose}
      width={560}
      footer={
        st?.label === "Scheduled" ? (
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" busy={busy} onClick={() => void cancel()}>
              Cancel email
            </Button>
          </div>
        ) : d && data === "here" ? (
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" busy={busy} onClick={() => void again()}>
              Resend
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className="flex min-w-0 flex-col gap-6 p-5">
        <ErrorNote message={error || send.error} onRetry={!error && send.error ? send.reload : undefined} />
        {!send.loaded && !send.error ? <Loading /> : null}
        {send.loaded && !d ? <p className="text-[13px] text-muted">Send not found.</p> : null}
        {d && st ? (
          <>
            <Group
              title={d.mail?.name ?? "Email"}
              side={
                <span className="flex flex-wrap items-center gap-1.5">
                  {d.m.test ? <Badge>Test</Badge> : null}
                  <Badge tone={st.tone}>{st.label}</Badge>
                </span>
              }
            >
              {why ? <p className="m-0 text-[13px] text-body">{why}</p> : null}
              <ol className="m-0 flex list-none flex-col divide-y divide-line rounded-xl bg-card p-0 shadow-rest">
                {timeline(d.m, d.events, now).map((t) => (
                  <li key={t.key} className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-4 py-2.5 text-[13px]">
                    <span className={`flex items-center gap-2 ${t.bad ? "text-rose" : "text-ink"}`}>
                      <span aria-hidden="true" className={`size-1.5 rounded-full ${t.bad ? "bg-rose" : "bg-ink"}`} />
                      {t.label}
                    </span>
                    <time className="text-muted tabular-nums">{when(t.at)}</time>
                    {t.note ? <span className="w-full pl-3.5 text-[12px] text-muted [overflow-wrap:anywhere]">{t.note}</span> : null}
                  </li>
                ))}
              </ol>
              {chips.length ? (
                <div className="flex min-w-0 flex-wrap gap-1.5 text-[12px]">
                  {chips.map((c) => (
                    <span key={c} className="min-w-0 rounded-sm bg-chip px-2 py-0.5 text-text [overflow-wrap:anywhere]">
                      {c}
                    </span>
                  ))}
                </div>
              ) : null}
            </Group>
            {d.mail && kits.data && data !== "deleted" && data !== "finished" ? (
              <Group title={subjectOf(d.m, d.mail.subject)} side={d.mail.updated_at > d.m.created_at ? <Badge>Edited since</Badge> : undefined}>
                <Mail row={d.mail} kits={kits.data} data={d.m.vars} title="The email" />
              </Group>
            ) : null}
            {data === "finished" ? (
              <Group title={d.m.tx_extra?.subject ?? "Subject"} side={<Badge>Content deleted after sending</Badge>}>
                {null}
              </Group>
            ) : (
              <Group title="Data" side={data === "here" ? undefined : <Badge>{data === "hidden" ? "Hidden" : `Deleted after ${DATA_DAYS} days`}</Badge>}>
                {data === "here" ? <CodeBox code={JSON.stringify(asWords(d.m.vars), null, JSON_INDENT)} label="JSON" /> : null}
              </Group>
            )}
          </>
        ) : null}
      </div>
    </Sheet>
  );
}
