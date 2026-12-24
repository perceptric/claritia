"use client";

// A post's card on the Calendar (docs/social-plan.md): its picture, when and where it goes out, its words and what can
// be done to it, beside the chip that opened it. Move sets a new day and time, for a keyboard or a phone.

import { useState } from "react";
import { approvable, isoAhead, movable, type Post, type PostsView } from "@/lib/social/shape";
import { Check, Clock, ExternalLink, Pencil, Warn } from "../../Icons";
import { AiTag } from "../Ai";
import { DatePick } from "../DatePick";
import { Popover } from "../FilterBar";
import { Select } from "../Select";
import { MoreMenu } from "../StatCards";
import { Badge, Button, type ViewProps } from "../ui";
import { clock, dayName, isoOf, localParts, Logos, mediaOfPost, PostPicture, PostStatusTag, TIMES, type PostActions } from "./parts";

const WIDTH = 340;

export function PostPeek({ post, view, anchor, act, navigate, onClose }: { post: Post; view: PostsView; anchor: HTMLElement; act: PostActions; navigate: ViewProps["navigate"]; onClose: () => void }) {
  const chans = new Map(view.channels.map((c) => [c.id, c]));
  const piece = view.pieces[post.id];
  const media = mediaOfPost(post, view.media);
  const [moving, setMoving] = useState(false);
  const [day, setDay] = useState(localParts(post.publish_at).day);
  const [time, setTime] = useState(localParts(post.publish_at).time);
  const ready = approvable([post]).length > 0;
  const signedOut = post.channels.map((c) => chans.get(c.channel_id)).find((c) => c?.status === "reconnect");
  const links = post.channels.filter((c) => c.url);
  const to = isoOf(day, time);
  const edit = () => navigate("social", `post/${post.id}`);
  const move = async () => {
    if (to && (await act.move(post, to))) onClose();
  };
  return (
    <Popover anchor={anchor} onClose={onClose} width={WIDTH}>
      <div role="group" aria-label="Post" className="flex min-w-0 flex-col">
        {media ? <PostPicture media={media} text={post.text} className="h-[190px] w-full" /> : null}
        <div className="flex min-w-0 flex-col gap-2.5 p-3.5">
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-[14px]">
            <span className="font-semibold text-ink tabular-nums">{post.publish_at ? `${dayName(new Date(post.publish_at))}, ${clock(post.publish_at)}` : "No date"}</span>
            <span className="flex-1" />
            <Logos post={post} channels={chans} size={18} />
          </div>
          <p className="line-clamp-6 text-[14px] leading-[21px] break-words whitespace-pre-wrap text-body" title={post.text}>
            {post.text}
          </p>
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <PostStatusTag status={post.status} />
            {piece ? <Badge>{piece.plan_name}</Badge> : null}
            {piece?.made_by === "tia" ? <AiTag /> : null}
          </div>
          {post.status === "failed" || post.status === "partial" ? (
            <p className="flex min-w-0 items-start gap-2 text-[13px] leading-[19px] text-rose">
              <Warn size={14} className="mt-[3px]" />
              <span className="min-w-0 break-words">{post.channels.map((c) => c.error).find(Boolean) ?? "Publishing failed."}</span>
            </p>
          ) : null}
        </div>
        {moving ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-line p-3">
            <DatePick label="Day" value={day} min={localParts(new Date().toISOString()).day} onChange={setDay} />
            <Select ariaLabel="Time" value={time} onChange={setTime} options={TIMES} down />
            <span className="basis-full" />
            <Button size="sm" variant="ghost" onClick={() => setMoving(false)}>
              Cancel
            </Button>
            <Button size="sm" busy={act.busy === `move:${post.id}`} disabled={!isoAhead(to)} icon={<Clock size={13} />} onClick={() => void move()}>
              Move
            </Button>
          </div>
        ) : (
          <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-line p-3">
            {ready ? (
              <Button size="sm" busy={act.busy === `approve:${post.id}`} icon={<Check size={13} />} onClick={() => void act.approve([post]).then((d) => d.length && onClose())}>
                Approve
              </Button>
            ) : null}
            {post.status === "failed" && signedOut ? (
              <Button size="sm" onClick={() => navigate("social", "accounts")}>{`Reconnect ${signedOut.network_name}`}</Button>
            ) : post.status === "failed" ? (
              <Button size="sm" busy={act.busy === `retry:${post.id}`} onClick={() => void act.retry(post).then(onClose)}>
                Try again
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" icon={<Pencil size={13} />} onClick={edit}>
              {movable(post) || post.status === "failed" ? "Edit" : "Open"}
            </Button>
            {movable(post) ? (
              <Button size="sm" variant="ghost" icon={<Clock size={13} />} onClick={() => setMoving(true)}>
                Move
              </Button>
            ) : null}
            {links[0] ? (
              <a href={links[0].url!} target="_blank" rel="noreferrer" className="press inline-flex h-[30px] items-center gap-1.5 rounded-sm bg-card px-3 text-[13px] font-medium text-ink shadow-outline outline-none hover:bg-paper focus-visible:shadow-focus">
                <ExternalLink size={13} />
                {chans.get(links[0].channel_id)?.network_name ?? "View post"}
              </a>
            ) : null}
            <span className="flex-1" />
            <MoreMenu
              items={[
                { label: "Duplicate", run: () => void act.duplicate(post).then((p) => p && onClose()) },
                { label: "Delete", danger: true, run: () => void act.remove([post]).then((d) => d.length && onClose()) },
              ]}
            />
          </div>
        )}
      </div>
    </Popover>
  );
}
