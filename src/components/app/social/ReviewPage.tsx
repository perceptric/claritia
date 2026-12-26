"use client";

// Social › Approve posts (docs/social-plan.md): drafts one at a time as people will see them, soonest first, with
// Approve, Edit, Skip and Delete on the buttons and on A, E, S and the arrow keys. Approve all takes the rest.

import { useState } from "react";
import { approvable, type Post } from "@/lib/social/shape";
import { CalendarIcon, Check } from "../../Icons";
import { AiTag } from "../Ai";
import { Badge, Button, Empty, ErrorNote, Loading, Page, type ViewProps } from "../ui";
import { clock, dayName, Logos, NoAccounts, noAccounts, PostPreview, useAccounts, useAhead, useKeys, usePostActions } from "./parts";

export function ReviewPage(props: ViewProps) {
  const { navigate } = props;
  const accounts = useAccounts(props);
  const q = useAhead(props);
  const act = usePostActions(props);
  // Skipped posts go to the back; approved and deleted ones leave before the posts are read again.
  const [skipped, setSkipped] = useState<string[]>([]);
  const [gone, setGone] = useState<string[]>([]);

  const waiting = approvable(q.data?.posts ?? []).sort((a, b) => a.publish_at!.localeCompare(b.publish_at!));
  const left = waiting.filter((p) => !gone.includes(p.id));
  const order = [...left.filter((p) => !skipped.includes(p.id)), ...skipped.map((id) => left.find((p) => p.id === id)).filter((p): p is Post => !!p)];
  const post = order[0];
  const busy = !!act.busy;

  const leave = (ids: string[]) => setGone((g) => [...g, ...ids]);
  const approve = async (posts: Post[]) => leave(await act.approve(posts));
  const skip = () => post && setSkipped((s) => [...s.filter((id) => id !== post.id), post.id]);
  const edit = () => post && navigate("social", `post/${post.id}`);
  useKeys((key, e) => {
    if (!post || busy) return;
    const run = { a: () => void approve([post]), e: edit, s: skip, ArrowRight: skip }[key];
    if (!run) return;
    e.preventDefault();
    run();
  });

  const body = () => {
    if (noAccounts(accounts)) return <NoAccounts q={accounts} navigate={navigate} drawing="posts" title="No posts to approve" />;
    if (q.error) return <ErrorNote message={q.error} onRetry={q.reload} />;
    if (!q.data) return <Loading />;
    if (!post) return <Empty drawing="posts" title="All posts approved" action={<Button onClick={() => navigate("social")} icon={<CalendarIcon size={14} />}>Calendar</Button>} />;
    const chans = new Map(q.data.channels.map((c) => [c.id, c]));
    const channel = post.channels.map((c) => chans.get(c.channel_id)).find(Boolean);
    const piece = q.data.pieces[post.id];
    const at = `${dayName(new Date(post.publish_at!))}, ${clock(post.publish_at)}`;
    return (
      <div className="mx-auto flex w-full max-w-[420px] min-w-0 flex-col gap-4 pb-6">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-[14px]">
          <span className="font-semibold text-ink tabular-nums">{at}</span>
          <Logos post={post} channels={chans} size={18} />
          {piece ? <Badge>{piece.plan_name}</Badge> : null}
          {piece?.made_by === "tia" ? <AiTag /> : null}
          <span className="flex-1" />
          <span className="text-[13px] text-muted tabular-nums">{`${order.length} left`}</span>
        </div>
        <div key={post.id} className="anim-rise-sm">
          <PostPreview channel={channel} text={post.channels[0]?.text || post.text} media={post.media_ids.map((id) => q.data!.media[id]).filter((m) => !!m)} at={at} thread={post.thread.map((t) => t.text)} />
        </div>
        <ErrorNote message={act.error} onClose={act.clearError} />
        <div data-foot="" className="sticky bottom-4 flex min-w-0 flex-wrap items-center justify-center gap-2 rounded-xl bg-card p-2 shadow-float">
          <Button variant="plain" disabled={busy} onClick={() => void act.remove([post]).then(leave)}>
            Delete
          </Button>
          <Button variant="ghost" disabled={busy} onClick={edit}>
            Edit
          </Button>
          <Button variant="ghost" disabled={busy || order.length < 2} onClick={skip}>
            Skip
          </Button>
          <Button busy={act.busy === `approve:${post.id}`} disabled={busy} icon={<Check size={14} />} onClick={() => void approve([post])}>
            Approve
          </Button>
        </div>
      </div>
    );
  };

  return (
    <Page
      title="Approve posts"
      trail={[{ label: "Calendar", onClick: () => navigate("social") }]}
      well={!!post}
      actions={
        order.length > 1 ? (
          <Button size="sm" variant="ghost" busy={act.busy === "approve"} disabled={busy} onClick={() => void approve(order)}>
            {`Approve all ${order.length}`}
          </Button>
        ) : null
      }
    >
      {body()}
    </Page>
  );
}
