"use client";

// Social › Inbox (docs/social-plan.md): comments on the team's posts, one conversation per post and account. The
// list on the left, the open conversation on the right with the post it's under, a like on each comment, a reply
// box Tia can fill in, and Done to clear it.

import { NetworkLogo } from "../NetworkLogo";
import { useState } from "react";
import type { InboxItem, InboxThread, InboxThreadView, InboxView } from "@/lib/social/shape";
import { Check, Send } from "../../Icons";
import { AiMark } from "../Ai";
import { toast } from "../Toaster";
import { Avatar, Button, Empty, ErrorNote, errorText, getJson, invalidate, Loading, Page, postJson, Tabs, timeAgo, useQuery, type ViewProps } from "../ui";
import { Account, NoAccounts, noAccounts, useAccounts } from "./parts";

type Status = "open" | "done";
const inboxKey = (ws: string) => (k: string) => k.startsWith(`social-inbox:${ws}`);

export function InboxPage({ session, ws, navigate }: ViewProps) {
  const accounts = useAccounts({ session, ws });
  const [status, setStatus] = useState<Status>("open");
  const q = useQuery(`social-inbox:${ws.id}:${status}`, () => getJson<InboxView>(session, `/api/social/inbox?workspaceId=${ws.id}&status=${status}`));
  const [open, setOpen] = useState<InboxThread | null>(null);

  const body = () => {
    if (q.error) return <ErrorNote message={errorText(q.error)} onRetry={q.reload} />;
    if (!q.data) return <Loading />;
    if (!q.data.on) return <p className="text-[13px] text-muted">The inbox isn&apos;t on yet.</p>;
    const chans = new Map(q.data.channels.map((c) => [c.id, c]));
    const shown = open && q.data.threads.some((t) => t.key === open.key) ? open : (q.data.threads[0] ?? null);
    return (
      <>
        <Tabs inline value={status} onChange={(v) => setStatus(v)} tabs={[{ value: "open", label: "To answer", count: q.data.open_count }, { value: "done", label: "Done" }]} />
        {q.data.threads.length ? (
          <div className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl bg-card shadow-rest md:flex-row">
            <ul aria-label="Conversations" className="flex max-h-[640px] min-w-0 flex-col overflow-y-auto border-b border-line md:w-[300px] md:shrink-0 md:border-r md:border-b-0">
              {q.data.threads.map((t) => {
                const on = shown?.key === t.key;
                return (
                  <li key={t.key} className="min-w-0 border-b border-line-light last:border-b-0">
                    <button type="button" aria-current={on ? "true" : undefined} onClick={() => setOpen(t)} className={`flex w-full min-w-0 items-start gap-2.5 px-3.5 py-3 text-left focus-visible:shadow-focus ${on ? "bg-hover" : "hover:bg-hover"}`}>
                      <span aria-hidden="true" className={`mt-1.5 size-1.5 shrink-0 rounded-full ${t.open_count ? "bg-ink" : "bg-transparent"}`} />
                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-[12.5px]">
                          <span className="font-medium break-words text-ink">{t.last.author_name ?? t.last.author_handle ?? "Someone"}</span>
                          {chans.get(t.channel_id) ? <span className="self-center"><NetworkLogo id={chans.get(t.channel_id)?.network} name={chans.get(t.channel_id)?.network_name} size={14} /></span> : null}
                          <span className="text-muted">{chans.get(t.channel_id)?.network_name ?? ""}</span>
                          <span className="ml-auto text-[12px] text-faint">{timeAgo(t.last.created_at)}</span>
                        </span>
                        <span className="line-clamp-2 text-[12.5px] leading-[18px] break-words text-body">{t.last.text}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {shown ? <Conversation key={shown.key} session={session} ws={ws.id} thread={shown} account={<Account c={chans.get(shown.channel_id)} />} /> : null}
          </div>
        ) : (
          <Empty drawing="inbox" title={status === "open" ? "Nothing to answer" : "Nothing here yet"} />
        )}
      </>
    );
  };

  return (
    <Page title="Inbox">
      {noAccounts(accounts) ? <NoAccounts q={accounts} navigate={navigate} drawing="inbox" title="No comments or messages yet" /> : <div className="flex min-w-0 flex-col gap-4 pb-16">{body()}</div>}
    </Page>
  );
}

function Conversation({ session, ws, thread, account }: { session: ViewProps["session"]; ws: string; thread: InboxThread; account: React.ReactNode }) {
  const q = useQuery(`social-inbox:${ws}:thread:${thread.key}`, () => getJson<InboxThreadView>(session, `/api/social/inbox?workspaceId=${ws}&channel=${encodeURIComponent(thread.channel_id)}&thread=${encodeURIComponent(thread.thread_id)}`));
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const items = q.data?.items ?? [];
  const answerTo = [...items].reverse().find((i) => !i.from_us) ?? null;

  const act = async (what: string, body: Record<string, unknown>) => {
    setBusy(what);
    setError("");
    try {
      return await postJson<Record<string, unknown>>(session, "/api/social/inbox", { workspaceId: ws, ...body });
    } catch (e) {
      setError(errorText(e));
      return null;
    } finally {
      setBusy("");
    }
  };
  const send = async () => {
    if (!answerTo || !(await act("reply", { action: "reply", item: answerTo.id, text: reply }))) return;
    setReply("");
    toast("Reply sent");
    invalidate(inboxKey(ws));
  };
  const suggest = async () => {
    if (!answerTo) return;
    const r = await act("suggest", { action: "suggest", item: answerTo.id });
    if (r && typeof r.text === "string") setReply(r.text);
  };
  const like = async (i: InboxItem) => {
    if (await act(`like:${i.id}`, { action: "like", item: i.id, on: !i.liked })) q.reload();
  };
  const mark = async () => {
    if (await act("status", { action: "status", channel_id: thread.channel_id, thread_id: thread.thread_id, status: thread.open_count ? "done" : "open" })) invalidate(inboxKey(ws));
  };

  return (
    <section aria-label="Conversation" className="flex min-w-0 flex-1 flex-col gap-4 p-4">
      <div className="flex min-w-0 flex-wrap items-start gap-3 rounded-[10px] bg-paper px-3 py-2.5">
        <span className="min-w-0 flex-1 text-[12.5px] break-words">
          <span className="block">{account}</span>
          <span className="line-clamp-2 text-muted">{q.data?.post.text ?? ""}</span>
        </span>
        {q.data?.post.url ? (
          <a href={q.data.post.url} target="_blank" rel="noreferrer" className="rounded-sm text-[12.5px] text-ink underline underline-offset-2 focus-visible:shadow-focus">
            Open post
          </a>
        ) : null}
        <Button size="sm" variant="ghost" busy={busy === "status"} onClick={() => void mark()}>
          <Check size={13} />
          {thread.open_count ? "Done" : "Open again"}
        </Button>
      </div>
      {q.error ? <ErrorNote message={errorText(q.error)} onRetry={q.reload} /> : null}
      {!q.data && !q.error ? <Loading /> : null}
      <ol className="flex min-w-0 flex-col gap-3">
        {items.map((i) => (
          <li key={i.id} className={`flex min-w-0 gap-2.5 ${i.from_us ? "pl-8" : ""}`}>
            <Avatar label={i.author_name ?? i.author_handle ?? "?"} size={28} />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-[12.5px]">
                <span className="font-medium break-words text-ink">{i.author_name ?? i.author_handle ?? "Someone"}</span>
                <span className="text-faint">{timeAgo(i.created_at)}</span>
              </span>
              <p className="w-fit max-w-full rounded-[10px] bg-paper px-3 py-2 text-[13px] leading-[19px] break-words whitespace-pre-wrap text-ink">{i.text}</p>
              {i.from_us ? null : (
                <Button size="sm" variant="plain" className="w-fit" busy={busy === `like:${i.id}`} onClick={() => void like(i)}>
                  {i.liked ? "Liked" : "Like"}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ol>
      {answerTo ? (
        <div className="flex min-w-0 flex-col gap-2 border-t border-line pt-3">
          <textarea aria-label="Reply" value={reply} onChange={(e) => setReply(e.target.value)} rows={3} placeholder={`Reply to ${answerTo.author_name ?? answerTo.author_handle ?? "them"}`} className="min-w-0 resize-y rounded-lg bg-paper px-3 py-2 text-[13.5px] leading-relaxed text-ink shadow-input outline-none" />
          <ErrorNote message={error} onClose={() => setError("")} />
          <div className="flex min-w-0 flex-wrap gap-2">
            <Button size="sm" variant="ghost" busy={busy === "suggest"} onClick={() => void suggest()}>
              <AiMark size={13} />
              Write with Tia
            </Button>
            <span className="flex-1" />
            <Button size="sm" busy={busy === "reply"} disabled={!reply.trim()} onClick={() => void send()}>
              <Send size={13} />
              Send reply
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
