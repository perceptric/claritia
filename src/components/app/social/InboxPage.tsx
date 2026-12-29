"use client";

// Social › Inbox (docs/social-plan.md): comments, messages, mentions and reviews, one conversation each. The list on
// the left and the open conversation on the right with the post it's about, and a reply Tia can write or a form can go
// in. J and K move between conversations and E marks one done.

import { useRef, useState } from "react";
import type { InboxItem, InboxThread, InboxThreadView, InboxView, Post, PostChannel, PostsView } from "@/lib/social/shape";
import { ArrowLeft, AtSign, Check, ExternalLink, FormIcon, Heart, Inbox, Mail, Message, Send, Star } from "../../Icons";
import { AiMark } from "../Ai";
import { openTia, type TiaHandle } from "../campaigns/TiaPanel";
import { Popover } from "../FilterBar";
import { NetworkLogo } from "../NetworkLogo";
import { Select } from "../Select";
import { toast } from "../Toaster";
import { Avatar, Button, Empty, ErrorNote, errorText, getJson, IconButton, invalidate, Loading, must, Page, postJson, Segmented, timeAgo, useQuery, type ViewProps } from "../ui";
import { mediaOfPost, NoAccounts, noAccounts, PostPicture, useAccounts, useKeys, usePosts, useWidth } from "./parts";

type Status = "open" | "done";
const DAY_MS = 86_400_000;
/** How far back the posts behind conversations are read for their pictures. */
const POSTS_DAYS = 60;
const NARROW = 700;
const inboxKey = (ws: string) => (k: string) => k.startsWith(`social-inbox:${ws}`);
const KIND: Record<string, { label: string; icon: (p: { size?: number }) => React.ReactNode }> = {
  comment: { label: "Comment", icon: Message },
  message: { label: "Message", icon: Mail },
  dm: { label: "Message", icon: Mail },
  mention: { label: "Mention", icon: AtSign },
  review: { label: "Review", icon: Star },
};
const kindOf = (k: string) => KIND[k] ?? KIND.comment!;
const nameOf = (i: Pick<InboxItem, "author_name" | "author_handle">) => i.author_name ?? i.author_handle ?? "Unknown user";

export function InboxPage({ tia, ...props }: ViewProps & { tia: TiaHandle }) {
  const { session, ws, navigate } = props;
  const accounts = useAccounts({ session, ws });
  const none = noAccounts(accounts);
  const [status, setStatus] = useState<Status>("open");
  const [kind, setKind] = useState("");
  const q = useQuery(`social-inbox:${ws.id}:${status}`, () => getJson<InboxView>(session, `/api/social/inbox?workspaceId=${ws.id}&status=${status}`));
  const [range] = useState(() => ({ from: new Date(Date.now() - POSTS_DAYS * DAY_MS), to: new Date() }));
  const posts = usePosts(props, range.from, range.to).data;
  const [open, setOpen] = useState("");
  const [box, width] = useWidth();
  const narrow = width > 0 && width < NARROW;

  const threads = (q.data?.threads ?? []).filter((t) => !kind || kindOf(t.last.kind).label === kind);
  // On a phone the list and a conversation take turns, so nothing is open until it's tapped.
  const shown = threads.find((t) => t.key === open) ?? (narrow ? null : (threads[0] ?? null));
  // The first conversation counts as opened, so it stays when Tia's chat opens beside it and the list steps aside.
  if (width > 0 && !narrow && shown && shown.key !== open) setOpen(shown.key);
  const chans = new Map((q.data?.channels ?? []).map((c) => [c.id, c]));
  const kinds = [...new Set((q.data?.threads ?? []).map((t) => kindOf(t.last.kind).label))];
  const at = threads.findIndex((t) => t.key === shown?.key);

  useKeys((key, e) => {
    const n = { j: at + 1, ArrowDown: at + 1, k: at - 1, ArrowUp: at - 1 }[key];
    const next = n === undefined ? undefined : threads[n];
    if (!next) return;
    e.preventDefault();
    setOpen(next.key);
    document.querySelector(`[data-thread="${CSS.escape(next.key)}"]`)?.scrollIntoView({ block: "nearest" });
  });

  const list = (
    <div className={`flex min-h-0 min-w-0 flex-col ${narrow ? "flex-1" : "w-[340px] shrink-0 border-r border-line"}`}>
      <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
        <Segmented
          size="sm"
          label="Status"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setOpen("");
          }}
          options={[
            { value: "open", label: q.data?.open_count ? `Needs reply ${q.data.open_count}` : "Needs reply", icon: <Inbox /> },
            { value: "done", label: "Done", icon: <Check /> },
          ]}
        />
        {kinds.length > 1 || kind ? <Select ariaLabel="Type" value={kind} onChange={setKind} options={[{ value: "", label: "All types" }, ...kinds.map((k) => ({ value: k, label: `${k}s` }))]} down /> : null}
      </div>
      {threads.length ? (
        <ul aria-label="Conversations" className="flex min-h-0 min-w-0 flex-1 flex-col gap-0.5 overflow-y-auto p-1.5 pb-6">
          {threads.map((t) => (
            <li key={t.key} className="min-w-0">
              <ThreadRow t={t} channel={chans.get(t.channel_id)} on={shown?.key === t.key} open={() => setOpen(t.key)} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-5 text-[13px] text-muted">{status === "open" ? "No replies needed." : "No items yet."}</p>
      )}
    </div>
  );

  const body = () => {
    if (q.error)
      return (
        <div className="p-5">
          <ErrorNote message={q.error} onRetry={q.reload} />
        </div>
      );
    if (!q.data)
      return (
        <div className="p-5">
          <Loading />
        </div>
      );
    if (!q.data.on) return <p className="p-5 text-[13px] text-muted">The inbox isn&apos;t enabled yet.</p>;
    const talk = shown ? <Conversation key={shown.key} {...props} thread={shown} channel={chans.get(shown.channel_id)} posts={posts} back={narrow ? () => setOpen("") : undefined} /> : null;
    // One tree at every width, so a reply half written stays when the list steps aside.
    return (
      <>
        {narrow && talk ? null : list}
        {talk ?? (narrow ? null : (
          <div className="grid min-w-0 flex-1 place-content-center pb-6">
            <Empty drawing="inbox" title={status === "open" ? "No replies needed" : "No items yet"} />
          </div>
        ))}
      </>
    );
  };

  return (
    <Page
      title="Inbox"
      flush={!none}
      actions={
        shown && !tia.open ? (
          <Button size="sm" variant="ghost" onClick={() => openTia(tia)}>
            Ask Tia
          </Button>
        ) : null
      }
    >
      {none ? (
        <NoAccounts q={accounts} navigate={navigate} drawing="inbox" title="No comments or messages yet" />
      ) : (
        <div ref={box} className="flex h-full min-h-0 min-w-0">
          {body()}
        </div>
      )}
    </Page>
  );
}

function Face({ name, channel, size }: { name: string; channel?: PostChannel; size: number }) {
  return (
    <span className="relative h-fit shrink-0">
      <Avatar label={name} size={size} />
      {channel ? (
        <span className="absolute -right-1 -bottom-1 inline-flex rounded-[5px] ring-2 ring-card">
          <NetworkLogo id={channel.network} name={channel.network_name} size={16} />
        </span>
      ) : null}
    </span>
  );
}

function Kind({ kind }: { kind: string }) {
  const { label, icon: Icon } = kindOf(kind);
  return (
    <span className="inline-flex items-center gap-1 text-[12px] text-muted">
      <Icon size={12} />
      {label}
    </span>
  );
}

function ThreadRow({ t, channel, on, open }: { t: InboxThread; channel: PostChannel | undefined; on: boolean; open: () => void }) {
  return (
    <button type="button" data-thread={t.key} aria-current={on ? "true" : undefined} onClick={open} className={`flex w-full min-w-0 items-start gap-3 rounded-lg px-3 py-3 text-left outline-none focus-visible:shadow-focus ${on ? "bg-paper-deep" : "hover:bg-hover"}`}>
      <Face name={nameOf(t.last)} channel={channel} size={36} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-baseline gap-2">
          <span className={`min-w-0 flex-1 text-[14px] break-words text-ink ${t.open_count ? "font-semibold" : "font-medium"}`}>{nameOf(t.last)}</span>
          <span className="shrink-0 text-[12px] text-faint tabular-nums">{timeAgo(t.last.created_at)}</span>
        </span>
        <span className="line-clamp-2 text-[13px] leading-[19px] break-words text-body">{t.last.text}</span>
        <Kind kind={t.last.kind} />
      </span>
    </button>
  );
}

/** The post a conversation is under, from the posts already read: by its link, else by its words. */
function postBehind(posts: PostsView | null, about: InboxThreadView["post"] | undefined): Post | undefined {
  const text = about?.text?.trim();
  return posts?.posts.find((p) => (about?.url && p.channels.some((c) => c.url === about.url) && (!text || p.text.trim() === text)) || (!!text && p.text.trim() === text));
}

function Conversation({ session, ws, sb, navigate, thread, channel, posts, back }: ViewProps & { thread: InboxThread; channel: PostChannel | undefined; posts: PostsView | null; back?: () => void }) {
  const q = useQuery(`social-inbox:${ws.id}:thread:${thread.key}`, () => getJson<InboxThreadView>(session, `/api/social/inbox?workspaceId=${ws.id}&channel=${encodeURIComponent(thread.channel_id)}&thread=${encodeURIComponent(thread.thread_id)}`));
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  /** This reply's own id, the same on every try, so one whose answer was lost isn't sent twice. */
  const request = useRef(crypto.randomUUID());
  const items = q.data?.items ?? [];
  const answerTo = [...items].reverse().find((i) => !i.from_us) ?? null;
  const about = q.data?.post;
  const post = postBehind(posts, about);
  const picture = post && posts ? mediaOfPost(post, posts.media) : undefined;

  const act = async (what: string, body: Record<string, unknown>) => {
    setBusy(what);
    setError("");
    try {
      return await postJson<Record<string, unknown>>(session, "/api/social/inbox", { workspaceId: ws.id, ...body });
    } catch (e) {
      setError(errorText(e));
      return null;
    } finally {
      setBusy("");
    }
  };
  const send = async () => {
    if (!answerTo || !reply.trim() || busy || !(await act("reply", { action: "reply", item: answerTo.id, text: reply, channel_id: thread.channel_id, thread_id: thread.thread_id, request_id: request.current }))) return;
    request.current = crypto.randomUUID();
    setReply("");
    toast("Reply sent");
    invalidate(inboxKey(ws.id));
  };
  const suggest = async () => {
    if (!answerTo) return;
    const r = await act("suggest", { action: "suggest", item: answerTo.id });
    if (r && typeof r.text === "string") setReply(r.text);
    field.current?.focus();
  };
  const like = async (i: InboxItem) => {
    if (await act(`like:${i.id}`, { action: "like", item: i.id, on: !i.liked })) q.reload();
  };
  const setTo = (status: Status) => act("status", { action: "status", channel_id: thread.channel_id, thread_id: thread.thread_id, status });
  const mark = async () => {
    const done = thread.open_count > 0;
    if (!(await setTo(done ? "done" : "open"))) return;
    invalidate(inboxKey(ws.id));
    if (done) toast({ text: "Marked done", action: { label: "Undo", run: async () => void ((await setTo("open")) && invalidate(inboxKey(ws.id))) } });
  };
  useKeys((key, e) => {
    if (key === "e" && !busy) void mark();
    else if (key === "r") {
      e.preventDefault();
      field.current?.focus();
    }
  });

  const name = nameOf(thread.last);
  return (
    <section aria-label="Conversation" data-reply="" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex min-w-0 shrink-0 flex-wrap items-center gap-3 border-b border-line px-4 py-2.5">
        {back ? (
          <IconButton label="Back" onClick={back}>
            <ArrowLeft size={16} />
          </IconButton>
        ) : null}
        <Face name={name} channel={channel} size={34} />
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold break-words text-ink">{name}</span>
          <span className="block text-[12px] break-words text-muted">{channel ? `${kindOf(thread.last.kind).label}, ${channel.name} ${channel.network_name}` : kindOf(thread.last.kind).label}</span>
        </span>
        <Button size="sm" variant="ghost" busy={busy === "status"} icon={<Check size={13} />} onClick={() => void mark()}>
          {thread.open_count ? "Done" : "Reopen"}
        </Button>
      </header>
      {/* Upside down, so it opens on the newest message and keeps it in view as the reply box grows. */}
      <div className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto">
        <div className="mx-auto mb-auto flex w-full max-w-[680px] min-w-0 flex-col gap-5 px-4 py-5">
          {about?.text ? (
            <div className="flex min-w-0 items-center gap-3 rounded-xl bg-paper p-2.5">
              {picture ? <PostPicture media={picture} small className="size-[60px] shrink-0 rounded-md" /> : null}
              <span className="line-clamp-3 min-w-0 flex-1 text-[13px] leading-[19px] break-words text-body" title={about.text}>
                {about.text}
              </span>
              {post ? (
                <IconButton label="Open post" onClick={() => navigate("social", `post/${post.id}`)}>
                  <ExternalLink size={14} />
                </IconButton>
              ) : about.url ? (
                <a href={about.url} target="_blank" rel="noreferrer" aria-label="Open post" title="Open post" className="press inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus">
                  <ExternalLink size={14} />
                </a>
              ) : null}
            </div>
          ) : null}
          {q.error ? <ErrorNote message={q.error} onRetry={q.reload} /> : null}
          {!q.data && !q.error ? <Loading /> : null}
          <ol className="flex min-w-0 flex-col gap-4">
            {items.map((i) => (
              <li key={i.id} className={`flex min-w-0 gap-2.5 ${i.from_us ? "flex-row-reverse" : ""}`}>
                {i.from_us ? null : <Avatar label={nameOf(i)} size={28} />}
                <div className={`flex max-w-[82%] min-w-0 flex-col gap-1 ${i.from_us ? "items-end" : "items-start"}`}>
                  <p className={`max-w-full rounded-xl px-3.5 py-2.5 text-[14px] leading-[21px] break-words whitespace-pre-wrap text-ink ${i.from_us ? "bg-card shadow-rest" : "bg-paper-deep"}`}>{i.text}</p>
                  <span className="flex flex-wrap items-center gap-x-3 px-1 text-[12px] text-faint">
                    {i.from_us ? "You, " : ""}
                    {timeAgo(i.created_at)}
                    {i.from_us ? null : (
                      <button type="button" aria-pressed={i.liked} disabled={busy === `like:${i.id}`} onClick={() => void like(i)} className={`press inline-flex items-center gap-1 rounded-sm outline-none hover:text-ink focus-visible:shadow-focus ${i.liked ? "text-rose [&_path]:fill-current" : "text-muted"}`}>
                        <Heart size={13} />
                        {i.liked ? "Liked" : "Like"}
                      </button>
                    )}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
      {answerTo ? (
        <div data-foot="" className="shrink-0 border-t border-line px-4 pt-3 pb-4">
          <div className="mx-auto flex w-full max-w-[680px] min-w-0 flex-col gap-2">
            <ErrorNote message={error} onClose={() => setError("")} />
            <div className="flex min-w-0 flex-col rounded-xl bg-card shadow-input">
              <textarea
                ref={field}
                aria-label="Reply"
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send();
                }}
                rows={2}
                placeholder={`Reply to ${nameOf(answerTo)}`}
                className="max-h-[min(240px,30dvh)] min-h-[66px] min-w-0 resize-none rounded-xl bg-transparent px-3.5 py-3 [field-sizing:content] text-[14px] leading-[21px] text-ink outline-none"
              />
              <div className="flex min-w-0 flex-wrap items-center gap-1 px-2 pb-2">
                <Button size="sm" variant="plain" busy={busy === "suggest"} onClick={() => void suggest()} icon={<AiMark size={13} />}>
                  Write with Tia
                </Button>
                <AddForm sb={sb} ws={ws.id} network={channel?.network ?? ""} add={(url) => setReply((r) => `${r}${r && !/\s$/.test(r) ? " " : ""}${url}`)} />
                <span className="flex-1" />
                <Button size="sm" busy={busy === "reply"} disabled={!reply.trim()} onClick={() => void send()} icon={<Send size={13} />}>
                  Send reply
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

/** Puts a live form's link in the reply, tagged with its network so Analytics counts the sign-up. */
function AddForm({ sb, ws, network, add }: Pick<ViewProps, "sb"> & { ws: string; network: string; add: (url: string) => void }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const q = useQuery(anchor ? `social-forms:${ws}` : null, async () => (must(await sb.from("forms").select("id, name").eq("workspace_id", ws).gt("version", 0).neq("status", "paused").order("name")) ?? []) as { id: string; name: string }[]);
  return (
    <>
      <Button size="sm" variant="plain" icon={<FormIcon size={13} />} aria-haspopup="menu" aria-expanded={!!anchor} onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}>
        Add form
      </Button>
      {anchor ? (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={260}>
          <div role="menu" className="flex flex-col p-1">
            {q.error ? <p className="px-2.5 py-2 text-rose">{q.error}</p> : null}
            {q.data?.length === 0 ? <p className="px-2.5 py-2 text-muted">No live forms.</p> : null}
            {q.data?.map((f) => (
              <button
                key={f.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  add(`${window.location.origin}/f/${f.id}?utm_source=${encodeURIComponent(network || "social")}&utm_medium=social`);
                  setAnchor(null);
                }}
                className="flex min-h-8 items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] text-ink outline-none hover:bg-hover focus-visible:bg-hover"
              >
                <FormIcon size={14} className="text-muted" />
                <span className="min-w-0 break-words">{f.name}</span>
              </button>
            ))}
          </div>
        </Popover>
      ) : null}
    </>
  );
}
