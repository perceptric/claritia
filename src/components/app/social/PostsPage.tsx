"use client";

// Social › Posts (docs/social-plan.md): every post from 60 days back to 60 days ahead, as pictures or as a table, with
// what needs a person first. Search, filters for account, campaign and author, and Approve or Delete on several at once.

import { useState } from "react";
import { approvable, inTab, postTitle, type Post, type PostsView, type PostTab } from "@/lib/social/shape";
import { CalendarIcon, Check, Clock, Grid, Hand, ListIcon, Pencil, Plus, Search, Warn, X } from "../../Icons";
import { AiTag } from "../Ai";
import { Select } from "../Select";
import { Button, Checkbox, Empty, ErrorNote, IconButton, Input, Loading, Page, Segmented, Tabs, Td, Th, useKept, type ViewProps } from "../ui";
import { accountOn, AccountToggles, Logos, mediaOfPost, NoAccounts, noAccounts, PostPicture, PostStatusTag, useAccounts, useAhead, usePostActions, usePosts, when, type PostActions } from "./parts";

const DAY_MS = 86_400_000;
const SPAN_DAYS = 60;
const TABS: { value: PostTab; label: string; icon: React.ReactNode }[] = [
  { value: "all", label: "All", icon: <Grid /> },
  { value: "drafts", label: "Drafts", icon: <Pencil /> },
  { value: "scheduled", label: "Scheduled", icon: <Clock /> },
  { value: "posted", label: "Posted", icon: <Check /> },
  { value: "failed", label: "Failed", icon: <Warn /> },
];
const MADE_BY = [
  { value: "", label: "All authors" },
  { value: "tia", label: "Tia" },
  { value: "person", label: "People" },
];
type Look = "grid" | "list";
const LOOKS = [
  { value: "grid" as const, label: "Grid", icon: <Grid /> },
  { value: "list" as const, label: "List", icon: <ListIcon /> },
];
const errorOf = (p: Post) => (p.status === "failed" || p.status === "partial" ? (p.channels.map((c) => c.error).find(Boolean) ?? "Publishing failed.") : "");

export function PostsPage(props: ViewProps) {
  const { ws, navigate } = props;
  const accounts = useAccounts(props);
  const [range] = useState(() => {
    const now = Date.now();
    return { from: new Date(now - SPAN_DAYS * DAY_MS), to: new Date(now + SPAN_DAYS * DAY_MS) };
  });
  const q = usePosts(props, range.from, range.to);
  const ahead = useAhead(props);
  const act = usePostActions(props);
  const [tab, setTab] = useKept<PostTab>(`social-posts-tab:${ws.id}`, "all");
  const [look, setLook] = useKept<Look>("social-posts-look", "grid");
  const [off, setOff] = useKept<string[]>(`social-posts-off:${ws.id}`, []);
  const [plan, setPlan] = useState("");
  const [madeBy, setMadeBy] = useState("");
  const [words, setWords] = useState("");
  const [picked, setPicked] = useState<string[]>([]);

  const open = (p: Post) => navigate("social", `post/${p.id}`);
  const flip = (id: string) => setPicked((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const body = () => {
    if (q.error) return <ErrorNote message={q.error} onRetry={q.reload} />;
    if (!q.data) return <Loading />;
    const view = q.data;
    const { channels, pieces } = view;
    const all = view.posts.filter((p) => p.status !== "deleted");
    if (!all.length) return <Empty drawing="posts" title="No posts yet" />;
    const find = words.trim().toLowerCase();
    const filtered = all.filter((p) => accountOn(p, off) && (!plan || pieces[p.id]?.plan === plan) && (!madeBy || (pieces[p.id]?.made_by ?? "person") === madeBy) && (!find || p.text.toLowerCase().includes(find)));
    const rows = filtered.filter((p) => inTab(p, tab)).sort((a, b) => (b.publish_at ?? "").localeCompare(a.publish_at ?? ""));
    const soonest = (list: Post[]) => [...list].sort((a, b) => (a.publish_at ?? "").localeCompare(b.publish_at ?? ""));
    const needs = (p: Post) => p.status === "draft" || p.status === "review" || p.status === "failed";
    const groups =
      tab === "all"
        ? [
            { key: "needs", label: "Needs you", icon: <Hand size={16} />, posts: soonest(rows.filter(needs)) },
            { key: "next", label: "Coming up", icon: <Clock size={16} />, posts: soonest(rows.filter((p) => p.status === "scheduled" || p.status === "publishing")) },
            { key: "posted", label: "Posted", icon: <Check size={16} />, posts: rows.filter((p) => inTab(p, "posted")) },
          ].filter((g) => g.posts.length)
        : [{ key: tab, label: "", icon: null, posts: tab === "posted" || tab === "failed" ? rows : soonest(rows) }];
    const plans = [...new Map(Object.values(pieces).map((x) => [x.plan, x.plan_name])).entries()];
    const chosen = rows.filter((p) => picked.includes(p.id));
    const cards = { view, act, picked, flip, open, navigate };
    return (
      <>
        <Tabs inline value={tab} onChange={setTab} tabs={TABS.map((t) => ({ ...t, count: filtered.filter((p) => inTab(p, t.value)).length }))} />
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="relative min-w-[180px]">
            <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted" />
            <Input aria-label="Search posts" placeholder="Search" value={words} onChange={(e) => setWords(e.target.value)} className="w-full pl-8" />
          </span>
          <AccountToggles channels={channels} off={off} onChange={setOff} />
          {plans.length ? <Select ariaLabel="Campaign" value={plan} onChange={setPlan} options={[{ value: "", label: "All campaigns" }, ...plans.map(([value, label]) => ({ value, label }))]} down /> : null}
          <Select ariaLabel="Created by" value={madeBy} onChange={setMadeBy} options={MADE_BY} down />
          <span className="flex-1" />
          <Segmented size="sm" label="Layout" value={look} onChange={setLook} options={LOOKS} />
        </div>
        <ErrorNote message={act.error} onClose={act.clearError} />
        {!rows.length ? (
          <Empty drawing="nomatch" title="No matching posts" />
        ) : look === "list" ? (
          <PostsTable rows={rows} {...cards} />
        ) : (
          groups.map((g) => (
            <section key={g.key} aria-label={g.label || undefined} className="flex min-w-0 flex-col gap-3">
              {g.label ? (
                <h2 className="flex items-center gap-2 text-[16px] font-bold tracking-[-0.018em] text-ink">
                  <span className="text-muted">{g.icon}</span>
                  {g.label}
                  <span className="text-[13px] font-medium text-faint tabular-nums">{g.posts.length}</span>
                </h2>
              ) : null}
              <ul className="grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(200px,100%),1fr))] gap-3.5">
                {g.posts.map((p) => (
                  <PostCard key={p.id} p={p} {...cards} />
                ))}
              </ul>
            </section>
          ))
        )}
        {chosen.length ? <PickedBar posts={chosen} act={act} clear={() => setPicked([])} /> : null}
      </>
    );
  };

  const waiting = approvable(ahead.data?.posts ?? []).length;
  return (
    <Page
      title="Posts"
      actions={
        noAccounts(accounts) ? null : (
          <>
            {waiting ? (
              <Button size="sm" variant="ghost" onClick={() => navigate("social", "review")}>
                {`Approve ${waiting}`}
              </Button>
            ) : null}
            <Button size="sm" onClick={() => navigate("social", "post/new")}>
              <Plus size={14} />
              New post
            </Button>
          </>
        )
      }
    >
      {noAccounts(accounts) ? <NoAccounts q={accounts} navigate={navigate} drawing="posts" title="No posts yet" /> : <div className="flex min-w-0 flex-col gap-5 pb-6">{body()}</div>}
    </Page>
  );
}

type Cards = { view: PostsView; act: PostActions; picked: string[]; flip: (id: string) => void; open: (p: Post) => void; navigate: ViewProps["navigate"] };

/** The one next step a post waits for, if any: approve it, reconnect its account or send it again. */
function NextStep({ p, view, act, navigate, className = "" }: Pick<Cards, "view" | "act" | "navigate"> & { p: Post; className?: string }) {
  if (approvable([p]).length)
    return (
      <Button size="sm" variant="ghost" className={className} busy={act.busy === `approve:${p.id}`} onClick={() => void act.approve([p])}>
        Approve
      </Button>
    );
  if (p.status !== "failed") return null;
  const out = p.channels.map((c) => view.channels.find((x) => x.id === c.channel_id)).find((c) => c?.status === "reconnect");
  return out ? (
    <Button size="sm" variant="ghost" className={className} onClick={() => navigate("social", "accounts")}>
      {`Reconnect ${out.network_name}`}
    </Button>
  ) : (
    <Button size="sm" variant="ghost" className={className} busy={act.busy === `retry:${p.id}`} onClick={() => void act.retry(p)}>
      Try again
    </Button>
  );
}

function PostCard({ p, view, act, picked, flip, open, navigate }: Cards & { p: Post }) {
  const chans = new Map(view.channels.map((c) => [c.id, c]));
  const piece = view.pieces[p.id];
  const on = picked.includes(p.id);
  const error = errorOf(p);
  return (
    <li className={`group relative flex min-w-0 flex-col overflow-hidden rounded-xl bg-card transition-shadow duration-[150ms] ${on ? "shadow-picked" : "shadow-rest hover:shadow-hover"}`}>
      <button type="button" onClick={() => open(p)} title={p.text} className="flex min-w-0 flex-1 flex-col rounded-xl text-left outline-none focus-visible:shadow-focus">
        <span className="relative block w-full">
          <PostPicture media={mediaOfPost(p, view.media)} text={p.text} className="h-[136px] w-full" />
          <span className="absolute right-2 bottom-2">
            <PostStatusTag status={p.status} />
          </span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-2 p-3">
          {error ? <span className="line-clamp-3 text-[13px] leading-[19px] break-words text-rose">{error}</span> : <span className="line-clamp-3 text-[13px] leading-[19px] break-words text-body">{p.text.trim() || postTitle(p.text)}</span>}
          <span className="mt-auto flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted">
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <CalendarIcon size={12} />
              {when(p.publish_at)}
            </span>
            <span className="flex-1" />
            {piece?.made_by === "tia" ? <AiTag /> : null}
            <Logos post={p} channels={chans} size={16} />
          </span>
        </span>
      </button>
      <span className="flex px-3 pb-3 empty:hidden">
        <NextStep p={p} view={view} act={act} navigate={navigate} className="w-full" />
      </span>
      <span className={`absolute top-2 left-2 rounded-[5px] transition-opacity duration-[150ms] ${on || picked.length ? "" : "opacity-0 group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100"}`}>
        <Checkbox label={`Select ${postTitle(p.text)}`} on={on} onChange={() => flip(p.id)} />
      </span>
    </li>
  );
}

function PostsTable({ rows, view, act, picked, flip, open, navigate }: Cards & { rows: Post[] }) {
  const chans = new Map(view.channels.map((c) => [c.id, c]));
  return (
    <div className="min-w-0 overflow-x-auto rounded-xl bg-card shadow-rest">
      <table className="w-full min-w-[820px] border-collapse">
        <thead>
          <tr>
            <Th className="w-10">
              <span className="sr-only">Selected</span>
            </Th>
            <Th>Post</Th>
            <Th>Accounts</Th>
            <Th>Status</Th>
            <Th>Send date</Th>
            <Th>Campaign</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const piece = view.pieces[p.id];
            const error = errorOf(p);
            return (
              <tr key={p.id} className="hover:bg-hover">
                <Td>
                  <Checkbox label={`Select ${postTitle(p.text)}`} on={picked.includes(p.id)} onChange={() => flip(p.id)} />
                </Td>
                <Td className="w-full max-w-0 py-2 whitespace-normal">
                  <button type="button" onClick={() => open(p)} className="flex w-full min-w-0 items-center gap-3 rounded-sm text-left outline-none focus-visible:shadow-focus">
                    <PostPicture media={mediaOfPost(p, view.media)} small className="size-10 shrink-0 rounded-md" />
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-ink" title={p.text}>
                          {postTitle(p.text)}
                        </span>
                        {piece?.made_by === "tia" ? <AiTag /> : null}
                      </span>
                      {error ? <span className="block text-[12px] break-words text-rose">{error}</span> : null}
                    </span>
                  </button>
                </Td>
                <Td>
                  <Logos post={p} channels={chans} size={18} />
                </Td>
                <Td>
                  <span className="flex items-center gap-2">
                    <PostStatusTag status={p.status} />
                    <NextStep p={p} view={view} act={act} navigate={navigate} />
                  </span>
                </Td>
                <Td className="text-muted tabular-nums">{when(p.publish_at)}</Td>
                <Td className="text-muted">{piece?.plan_name ?? ""}</Td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** What can be done to the picked posts, over the foot of the page until they're let go. */
function PickedBar({ posts, act, clear }: { posts: Post[]; act: PostActions; clear: () => void }) {
  const drafts = approvable(posts);
  return (
    <div role="toolbar" aria-label="Selected posts" data-foot="" className="anim-rise-sm sticky bottom-4 z-20 mx-auto flex max-w-full min-w-0 flex-wrap items-center gap-2 rounded-xl bg-card py-2 pr-2 pl-4 shadow-float">
      <span className="text-[13px] font-medium text-ink tabular-nums">{`${posts.length} selected`}</span>
      {drafts.length ? (
        <Button size="sm" busy={act.busy.startsWith("approve")} onClick={() => void act.approve(drafts).then((d) => d.length && clear())}>
          {`Approve ${drafts.length}`}
        </Button>
      ) : null}
      <Button size="sm" variant="ghost" busy={act.busy.startsWith("delete")} onClick={() => void act.remove(posts).then((d) => d.length && clear())}>
        Delete
      </Button>
      <IconButton label="Clear selection" onClick={clear}>
        <X size={14} />
      </IconButton>
    </div>
  );
}
