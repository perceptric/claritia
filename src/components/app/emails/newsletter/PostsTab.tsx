"use client";

// A newsletter's Posts (docs/newsletter-v3-plan.md, Screens): every post, drafts and scheduled ones too, with a filter,
// a search and each post's numbers. A draft opens in the writer, a scheduled post on its publish page, a published one
// on its report.

import { useState } from "react";
import { Search } from "../../../Icons";
import { Badge, Input, must, Segmented, useQuery } from "../../ui";
import { n, pct } from "../newsletterParts";
import { dayWords, postsKey, postTitle, whenWords, type PostRow, type PostState } from "./data";
import type { ShellProps } from "./Shell";

type Filter = "all" | PostState;

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "published", label: "Published" },
  { value: "draft", label: "Drafts" },
  { value: "scheduled", label: "Scheduled" },
];
const OPEN_TAB: Record<PostState, string> = { draft: "write", scheduled: "publish", published: "issues" };

export function openPost(props: ShellProps, p: PostRow) {
  const base = `newsletters/${props.pub.topic_id}`;
  props.navigate("emails", p.state === "published" ? `${base}/issues/${p.id}` : `${base}/${OPEN_TAB[p.state]}/${p.id}`);
}

function Facts({ p }: { p: PostRow }) {
  if (p.state === "draft") return <span>Edited {dayWords(p.updated_at)}</span>;
  if (p.state === "scheduled") return <span>{whenWords(p.at)}</span>;
  const parts = [dayWords(p.at), `${n(p.views)} views`];
  if (p.sent) parts.push(`${pct(p.opened, p.sent)} opened`);
  if (p.likes) parts.push(`${n(p.likes)} ${p.likes === 1 ? "like" : "likes"}`);
  if (p.comments_n) parts.push(`${n(p.comments_n)} ${p.comments_n === 1 ? "comment" : "comments"}`);
  if (p.joined) parts.push(`${n(p.joined)} joined`);
  return <span className="tabular-nums">{parts.join(" · ")}</span>;
}

/** Posts as rows: the title and subtitle, who it's for, and its numbers. */
export function PostList(props: ShellProps & { rows: PostRow[]; empty: string }) {
  if (!props.rows.length) return <p className="py-2 text-[13.5px] text-muted">{props.empty}</p>;
  return (
    <ul className="flex flex-col divide-y divide-line">
      {props.rows.map((p) => (
        <li key={p.id}>
          <button type="button" onClick={() => openPost(props, p)} className="flex w-full min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-1 py-3 text-left hover:bg-paper">
            <span className="flex min-w-[200px] flex-1 flex-col gap-0.5">
              <span className={`text-[14px] font-medium break-words ${p.subject.trim() ? "text-ink" : "text-muted"}`}>{postTitle(p)}</span>
              {p.preheader ? <span className="text-[13px] break-words text-muted">{p.preheader}</span> : null}
              <span className="text-[12.5px] text-muted">
                <Facts p={p} />
              </span>
            </span>
            <span className="flex flex-wrap items-center gap-1.5">
              {p.audience === "paid" ? <Badge tone="violet">Paid</Badge> : null}
              {p.audience === "web" ? <Badge>Web only</Badge> : null}
              {p.state === "scheduled" ? <Badge tone="amber">Scheduled</Badge> : null}
              {p.state === "draft" ? <Badge>Draft</Badge> : null}
              {p.hidden ? <Badge>Hidden</Badge> : null}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function PostsTab(props: ShellProps) {
  const { sb, pub } = props;
  const posts = useQuery(postsKey(pub.topic_id), async () => (must(await sb.rpc("publication_posts", { p_topic: pub.topic_id })) ?? []) as PostRow[]);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const all = posts.data ?? [];
  const words = q.trim().toLowerCase();
  const rows = all.filter((p) => (filter === "all" || p.state === filter) && (!words || `${p.subject} ${p.preheader}`.toLowerCase().includes(words)));
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented label="Show" size="sm" value={filter} onChange={setFilter} options={FILTERS.map((f) => ({ ...f, label: f.value === "all" ? f.label : `${f.label} ${n(all.filter((p) => p.state === f.value).length)}` }))} />
        <label className="relative flex w-full min-w-0 items-center sm:w-[240px]">
          <span className="pointer-events-none absolute left-3 text-faint">
            <Search size={14} />
          </span>
          <Input aria-label="Search posts" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} className="pl-8" />
        </label>
      </div>
      <div className="rounded-xl bg-card px-4 py-1 shadow-rest">{posts.loaded ? <PostList {...props} rows={rows} empty={words ? "No posts match." : "No posts yet."} /> : <p className="py-3 text-[13.5px] text-muted">Loading</p>}</div>
    </section>
  );
}
