"use client";

// Social › Calendar (docs/social-plan.md): the week's posts by day, Tia's drafts waiting for an OK with one button to
// approve them all, and the next free slot to fill. The week is in the address (?week=2026-12-21).

import { useEffect, useState } from "react";
import { addDays, approvable, dayKey, parseDay, postTitle, weekDays, weekStart, type Post, type PostsView } from "@/lib/social/shape";
import { ArrowLeft, ArrowRight, CalendarIcon, Plus } from "../../Icons";
import { AiMark, AiTag } from "../Ai";
import { toast } from "../Toaster";
import { Button, ErrorNote, errorText, IconButton, invalidate, Loading, Page, postJson, type ViewProps } from "../ui";
import { Account, clock, isPostsKey, NoAccounts, noAccounts, pickDay, PostStatusTag, useAccounts, usePosts } from "./parts";

const WEEK = 7;
const MONTH_DAY: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };

const weekFromAddress = () => weekStart(parseDay(new URLSearchParams(window.location.search).get("week")) ?? new Date());

export function CalendarPage(props: ViewProps) {
  const { session, ws, navigate } = props;
  const [start, setStart] = useState(weekFromAddress);
  const end = addDays(start, WEEK);
  const q = usePosts(props, start, end);
  const accounts = useAccounts(props);
  const none = noAccounts(accounts);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // The week in the address, so a reload or a shared link opens the same week.
  useEffect(() => {
    const here = dayKey(weekStart(new Date())) === dayKey(start);
    window.history.replaceState(null, "", here ? window.location.pathname : `${window.location.pathname}?week=${dayKey(start)}`);
  }, [start]);

  const newPost = (at: string | null) => {
    pickDay(at);
    navigate("social", "post/new");
  };
  const approve = async (posts: Post[]) => {
    setBusy(true);
    setError("");
    try {
      const r = await postJson<{ done: string[]; failed: { id: string; error: string }[] }>(session, "/api/social/posts", { workspaceId: ws.id, action: "approve", ids: posts.map((p) => p.id) });
      if (r.done.length) toast(`Approved ${r.done.length}`);
      if (r.failed.length) setError(r.failed[0]!.error);
      invalidate(isPostsKey(ws.id));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const waiting = q.data ? approvable(q.data.posts) : [];
  const range = `${start.toLocaleDateString([], MONTH_DAY)} to ${addDays(start, WEEK - 1).toLocaleDateString([], MONTH_DAY)}`;
  return (
    <Page
      title="Calendar"
      actions={
        none ? null : (
          <Button size="sm" variant={waiting.length ? "ghost" : "primary"} onClick={() => newPost(null)}>
            <Plus size={14} />
            New post
          </Button>
        )
      }
    >
      {none ? (
        <NoAccounts q={accounts} navigate={navigate} icon={<CalendarIcon size={20} />} title="Nothing on the calendar yet" />
      ) : (
        <div className="flex min-w-0 flex-col gap-4 pb-16">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <IconButton label="Last week" onClick={() => setStart(addDays(start, -WEEK))}>
              <ArrowLeft size={15} />
            </IconButton>
            <IconButton label="Next week" onClick={() => setStart(addDays(start, WEEK))}>
              <ArrowRight size={15} />
            </IconButton>
            <h2 className="text-[15px] font-semibold text-ink tabular-nums">{range}</h2>
            <Button size="sm" variant="ghost" onClick={() => setStart(weekStart(new Date()))}>
              Today
            </Button>
          </div>
          <ErrorNote message={error || (q.error ? errorText(q.error) : "")} onClose={() => setError("")} onRetry={q.error ? q.reload : undefined} />
          {waiting.length ? (
            <div className="flex min-w-0 flex-wrap items-center gap-3 rounded-xl bg-card px-4 py-3 shadow-rest">
              <AiMark size={16} />
              <span className="min-w-0 flex-1 text-[13px] text-ink">{waiting.length === 1 ? "1 draft waits for your OK." : `${waiting.length} drafts wait for your OK.`}</span>
              <Button size="sm" variant="ghost" onClick={() => navigate("social", `post/${waiting[0]!.id}`)}>
                Review one by one
              </Button>
              <Button size="sm" busy={busy} onClick={() => void approve(waiting)}>
                {waiting.length === 1 ? "Approve" : `Approve all ${waiting.length}`}
              </Button>
            </div>
          ) : null}
          {q.data ? <Week start={start} view={q.data} open={(p) => navigate("social", `post/${p.id}`)} add={newPost} /> : null}
          {!q.data && !q.error ? <Loading /> : null}
        </div>
      )}
    </Page>
  );
}

function Week({ start, view, open, add }: { start: Date; view: PostsView; open: (p: Post) => void; add: ((at: string | null) => void) | null }) {
  const chans = new Map(view.channels.map((c) => [c.id, c]));
  const today = dayKey(new Date());
  const byDay = view.posts.reduce<Record<string, Post[]>>((acc, p) => {
    if (!p.publish_at || p.status === "deleted") return acc;
    const k = dayKey(new Date(p.publish_at));
    return { ...acc, [k]: [...(acc[k] ?? []), p] };
  }, {});
  const slotDay = view.slot ? dayKey(new Date(view.slot)) : "";
  return (
    <div className="@container min-w-0">
      <div className="grid min-w-0 grid-cols-1 gap-2 @[480px]:grid-cols-2 @[720px]:grid-cols-7">
        {weekDays(start).map((d) => {
          const k = dayKey(d);
          const posts = (byDay[k] ?? []).sort((a, b) => a.publish_at!.localeCompare(b.publish_at!));
          const past = k < today;
          return (
            <section key={k} aria-label={d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })} className="flex min-h-[160px] min-w-0 flex-col gap-1.5 rounded-xl bg-paper p-1.5">
              <h3 className={`flex items-baseline gap-1.5 px-1.5 pt-1 text-[12px] ${past ? "text-faint" : "text-muted"}`}>
                {d.toLocaleDateString([], { weekday: "short" })}
                <span className={`text-[14px] font-semibold tabular-nums ${k === today ? "text-ink" : ""}`}>{d.getDate()}</span>
              </h3>
              {posts.map((p) => (
                <PostCard key={p.id} post={p} account={p.channels.map((c) => chans.get(c.channel_id)).find(Boolean)} more={p.channels.length - 1} piece={view.pieces[p.id]} open={() => open(p)} />
              ))}
              {add && slotDay === k ? (
                <button type="button" onClick={() => add(view.slot)} className="press flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-[12px] text-muted shadow-[inset_0_0_0_1px_var(--color-line)] hover:bg-hover hover:text-ink focus-visible:shadow-focus">
                  <Plus size={12} className="shrink-0" />
                  <span className="min-w-0 break-words">Free {clock(view.slot)}</span>
                </button>
              ) : null}
              {past || !add ? null : (
                <button type="button" aria-label={`New post on ${d.toLocaleDateString([], { weekday: "long" })}`} onClick={() => add(`${k}T09:00`)} className="press mt-auto flex h-7 items-center justify-center rounded-md text-faint hover:bg-hover hover:text-ink focus-visible:shadow-focus">
                  <Plus size={13} />
                </button>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function PostCard({ post, account, more, piece, open }: { post: Post; account: PostsView["channels"][number] | undefined; more: number; piece: PostsView["pieces"][string] | undefined; open: () => void }) {
  return (
    <button type="button" onClick={open} className="press flex min-w-0 flex-col gap-1.5 rounded-[10px] bg-card p-2.5 text-left shadow-rest hover:shadow-hover focus-visible:shadow-focus">
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-[12px]">
        <span className="font-medium text-ink tabular-nums">{clock(post.publish_at)}</span>
        <Account c={account} />
        {more > 0 ? <span className="text-muted">{`and ${more} more`}</span> : null}
      </span>
      <span className="line-clamp-4 text-[12.5px] leading-[18px] break-words text-body" title={post.text}>
        {post.text.trim() || postTitle(post.text)}
      </span>
      <span className="flex min-w-0 flex-wrap items-center gap-1">
        <PostStatusTag status={post.status} />
        {piece?.made_by === "tia" ? <AiTag /> : null}
      </span>
      {piece ? <span className="text-[11.5px] break-words text-muted">{piece.plan_name}</span> : null}
    </button>
  );
}
