"use client";

// A newsletter's Home (docs/newsletter-v3-plan.md, Screens): a greeting, Start writing with three ideas from Tia, four
// numbers, the posts card, the latest comments with Reply, and the Grow checklist until every step is done.

import { useState } from "react";
import { Check, ChevronRight, Pencil } from "../../../Icons";
import { AiMark } from "../../Ai";
import { askText } from "../../Dialogs";
import { toast } from "../../Toaster";
import { Avatar, Button, errorText, invalidate, must, postJson, Segmented, timeAgo, useQuery, type ViewProps } from "../../ui";
import { Card, n, pct } from "../newsletterParts";
import { change, commentsKey, greeting, homeKey, money, postsKey, type CommentRow, type HomeNumbers, type PostRow, type PostState } from "./data";
import { PostList } from "./PostsTab";
import { useNewPost, type ShellProps } from "./Shell";

type Idea = { title: string; why: string };
type Step = { key: keyof HomeNumbers["steps"]; label: string; go: () => void };

const COMMENTS_SHOWN = 5;
const POSTS_SHOWN = 5;
const IDEAS_STALE_MS = 3_600_000;

export function firstName(session: ViewProps["session"]): string {
  const meta = session.user.user_metadata as { full_name?: string; name?: string } | undefined;
  const full = (meta?.full_name || meta?.name || "").trim();
  return full.split(" ")[0] || "";
}

export function HomeTab(props: ShellProps) {
  const { sb, pub } = props;
  const home = useQuery(homeKey(pub.topic_id), async () => must(await sb.rpc("publication_home", { p_topic: pub.topic_id })) as HomeNumbers);
  const name = firstName(props.session);
  return (
    <>
      <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">
        {greeting()}
        {name ? `, ${name}` : ""}
      </h2>
      <StartWriting {...props} />
      {home.data ? <Numbers {...props} home={home.data} /> : null}
      <PostsCard {...props} />
      <Comments {...props} />
      {home.data ? <GrowSteps {...props} steps={home.data.steps} /> : null}
    </>
  );
}

function StartWriting(props: ShellProps) {
  const { session, pub } = props;
  const { start, busy } = useNewPost(props);
  const ideas = useQuery(`newsletter_ideas:${pub.topic_id}`, async () => (await postJson<{ ideas: Idea[] }>(session, "/api/newsletters/ideas", { topicId: pub.topic_id })).ideas, { staleMs: IDEAS_STALE_MS });
  const list = ideas.data ?? [];
  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-xl bg-card shadow-rest">
      <button type="button" onClick={() => start()} disabled={busy} className="press flex min-w-0 items-center gap-3 px-5 py-5 text-left hover:bg-paper disabled:opacity-60">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand text-on-brand">
          <Pencil size={16} />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="text-[15px] font-medium text-ink">Start writing</span>
          <span className="text-[13px] text-muted">A new post for {pub.name}</span>
        </span>
      </button>
      {!ideas.loaded || list.length ? (
        <div className="flex flex-col border-t border-line">
          <p className="flex items-center gap-1.5 px-5 pt-3.5 pb-1 text-[12px] font-medium text-muted">
            <AiMark size={13} working={!ideas.loaded} /> Ideas from Tia
          </p>
          {list.map((idea) => (
            <button key={idea.title} type="button" onClick={() => start(idea.title)} className="flex min-w-0 items-center gap-3 px-5 py-2.5 text-left hover:bg-paper">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-[13.5px] font-medium break-words text-ink">{idea.title}</span>
                {idea.why ? <span className="text-[12.5px] text-muted">{idea.why}</span> : null}
              </span>
              <ChevronRight size={14} />
            </button>
          ))}
          {!ideas.loaded ? <span className="px-5 pb-3.5 text-[12.5px] text-faint">Thinking</span> : <span className="h-2" />}
        </div>
      ) : null}
    </section>
  );
}

function Stat({ label, value, note, onClick }: { label: string; value: string; note?: string | null; onClick?: () => void }) {
  const body = (
    <>
      <span className="text-[12.5px] text-muted">{label}</span>
      <span className="text-[24px] leading-tight font-semibold tracking-[-0.02em] text-ink tabular-nums">{value}</span>
      {note ? <span className="text-[12.5px] text-muted tabular-nums">{note}</span> : null}
    </>
  );
  const box = "flex min-w-0 flex-col gap-1 rounded-xl bg-card p-4 text-left shadow-rest";
  return onClick ? (
    <button type="button" onClick={onClick} className={`press ${box} hover:shadow-hover`}>
      {body}
    </button>
  ) : (
    <div className={box}>{body}</div>
  );
}

function Numbers({ home, pub, navigate }: ShellProps & { home: HomeNumbers }) {
  const net = home.gained_30 - home.lost_30;
  const go = (tab: string) => () => navigate("emails", `newsletters/${pub.topic_id}/${tab}`);
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3">
      <Stat label="Subscribers" value={n(home.subscribers)} note={`${net >= 0 ? "+" : ""}${n(net)} in 30 days`} onClick={go("subscribers")} />
      <Stat label="Post views" value={n(home.views_30)} note={change(home.views_30, home.views_prev) ? `${change(home.views_30, home.views_prev)} vs the 30 days before` : "Last 30 days"} onClick={go("stats")} />
      <Stat label="Open rate" value={pct(home.opened_90, home.sent_90)} note="Last 90 days" onClick={go("stats")} />
      <Stat label="Paid" value={home.steps.paid ? `${money(home.monthly_cents, home.currency)}/mo` : "Off"} note={home.steps.paid ? `${n(home.paid)} paid ${home.paid === 1 ? "reader" : "readers"}` : null} onClick={go("grow")} />
    </div>
  );
}

const STATE_LABEL: Record<PostState, string> = { published: "Published", draft: "Drafts", scheduled: "Scheduled" };
const EMPTY: Record<PostState, string> = { published: "Nothing published yet.", draft: "No drafts.", scheduled: "Nothing scheduled." };

function PostsCard(props: ShellProps) {
  const { sb, pub, navigate } = props;
  const posts = useQuery(postsKey(pub.topic_id), async () => (must(await sb.rpc("publication_posts", { p_topic: pub.topic_id })) ?? []) as PostRow[]);
  const [state, setState] = useState<PostState>("published");
  const rows = (posts.data ?? []).filter((p) => p.state === state);
  return (
    <Card
      title="Posts"
      aside={
        <Segmented
          label="Posts"
          size="sm"
          value={state}
          onChange={setState}
          options={(["published", "draft", "scheduled"] as PostState[]).map((s) => ({ value: s, label: `${STATE_LABEL[s]} ${n((posts.data ?? []).filter((p) => p.state === s).length)}` }))}
        />
      }
    >
      {posts.loaded ? <PostList {...props} rows={rows.slice(0, POSTS_SHOWN)} empty={EMPTY[state]} /> : null}
      {rows.length > POSTS_SHOWN ? (
        <div>
          <Button variant="plain" size="sm" onClick={() => navigate("emails", `newsletters/${pub.topic_id}/posts`)}>
            All posts <ChevronRight size={13} />
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

function Comments({ sb, pub }: ShellProps) {
  const key = commentsKey(pub.topic_id);
  const list = useQuery(key, async () => (must(await sb.rpc("publication_comments", { p_topic: pub.topic_id, p_limit: COMMENTS_SHOWN })) ?? []) as CommentRow[]);
  const [busy, setBusy] = useState("");
  const rows = list.data ?? [];
  if (!list.loaded || !rows.length) return null;
  const act = async (id: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(id);
    try {
      await fn();
      toast(done);
      invalidate(key);
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    } finally {
      setBusy("");
    }
  };
  const reply = async (c: CommentRow) => {
    const body = (await askText(`Reply to ${c.who}`, { placeholder: "Write a reply", ok: "Reply" }))?.trim();
    if (body) await act(c.id, async () => must(await sb.rpc("post_comment_reply", { p_comment: c.id, p_body: body })), "Replied");
  };
  const hide = (c: CommentRow) => act(c.id, async () => must(await sb.rpc("post_comment_hide", { p_comment: c.id, p_hidden: !c.hidden })), c.hidden ? "Shown" : "Hidden");
  return (
    <Card title="Latest comments">
      <ul className="flex flex-col divide-y divide-line">
        {rows.map((c) => (
          <li key={c.id} className="flex min-w-0 gap-3 py-3 first:pt-0 last:pb-0">
            <span title={c.email ?? undefined}>
              <Avatar label={c.who} size={28} />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p className="text-[12.5px] text-muted">
                <span className="font-medium text-ink">{c.who}</span> on {c.post || "Untitled"} · {timeAgo(c.at)}
              </p>
              <p className={`text-[13.5px] break-words whitespace-pre-wrap ${c.hidden ? "text-faint line-through" : "text-ink"}`}>{c.body}</p>
              <div className="flex flex-wrap items-center gap-1">
                {c.replied ? (
                  <span className="inline-flex items-center gap-1 px-2 text-[12px] text-muted">
                    <Check size={12} /> Replied
                  </span>
                ) : (
                  <Button variant="ghost" size="sm" onClick={() => reply(c)} busy={busy === c.id}>
                    Reply
                  </Button>
                )}
                <Button variant="plain" size="sm" onClick={() => hide(c)} disabled={busy === c.id}>
                  {c.hidden ? "Show" : "Hide"}
                </Button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function GrowSteps({ steps, pub, navigate }: ShellProps & { steps: HomeNumbers["steps"] }) {
  const go = (path: string) => () => navigate("emails", `newsletters/${pub.topic_id}${path}`);
  const all: Step[] = [
    { key: "domain", label: "Send from your own domain", go: () => navigate("settings", "sending") },
    { key: "signup", label: "Put the signup form on your site", go: go("/grow") },
    { key: "welcome", label: "Turn on the welcome email", go: go("/welcome") },
    { key: "recommend", label: "Recommend a newsletter", go: go("/grow") },
    { key: "paid", label: "Turn on paid posts", go: go("/grow") },
  ];
  const done = all.filter((s) => steps[s.key]).length;
  if (done === all.length) return null;
  return (
    <Card title="Grow" aside={<span className="text-[12.5px] text-muted tabular-nums">{`${done} of ${all.length} done`}</span>}>
      <ul className="flex flex-col">
        {all.map((s) => (
          <li key={s.key}>
            <button type="button" onClick={s.go} className="flex w-full min-w-0 items-center gap-3 rounded-md px-1 py-2 text-left hover:bg-paper">
              <span className={`flex size-5 shrink-0 items-center justify-center rounded-full ${steps[s.key] ? "bg-signal text-on-brand" : "shadow-outline"}`}>{steps[s.key] ? <Check size={12} /> : null}</span>
              <span className={`flex-1 text-[13.5px] ${steps[s.key] ? "text-muted line-through" : "text-ink"}`}>{s.label}</span>
              {steps[s.key] ? null : <ChevronRight size={14} />}
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
