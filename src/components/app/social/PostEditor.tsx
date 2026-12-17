"use client";

// One social post (docs/social-plan.md): who it posts as, the words (the same for every account or changed for one),
// a thread where a network has them, a preview, when it goes out (the next free slot or a picked time) and its
// campaign. Save draft keeps it waiting for an OK; Schedule sends it out at its time. Tia sits on the right.

import { NetworkLogo } from "../NetworkLogo";
import { useState } from "react";
import { postTitle, type Post, type PostChannel, type PostPiece, type PostsView } from "@/lib/social/shape";
import { Plus, Trash } from "../../Icons";
import { AiTag } from "../Ai";
import { askConfirm } from "../Dialogs";
import { DatePick } from "../DatePick";
import { Select } from "../Select";
import { toast } from "../Toaster";
import { Avatar, Button, ErrorNote, errorText, getJson, IconButton, invalidate, Loading, must, Page, postJson, Tabs, useQuery, type ViewProps } from "../ui";
import { clock, dayName, NoAccounts, noAccounts, isoOf, isPostsKey, localParts, PostStatusTag, takeDay, TIMES, useAccounts } from "./parts";

type Loaded = { post: Post | null; channels: PostChannel[]; piece: PostPiece | null; slot: string | null; plans: { id: string; name: string }[] };
const DAY_MS = 86_400_000;
/** The thread's second post is "Post 2": its place in the list plus this. */
const AFTER_FIRST = 2;
const SAME = "same";

export function PostEditor(props: ViewProps & { postId: string }) {
  const { session, ws, sb, postId } = props;
  const isNew = postId === "new";
  const q = useQuery(`social-post:${ws.id}:${postId}`, async (): Promise<Loaded> => {
    const plans = sb.from("campaign_plans").select("id, name").eq("workspace_id", ws.id).neq("status", "done").order("updated_at", { ascending: false });
    if (isNew) {
      const now = new Date();
      const [v, p] = await Promise.all([getJson<PostsView>(session, `/api/social/posts?workspaceId=${ws.id}&from=${encodeURIComponent(now.toISOString())}&to=${encodeURIComponent(new Date(now.getTime() + DAY_MS).toISOString())}`), plans]);
      return { post: null, channels: v.channels, piece: null, slot: v.slot, plans: must(p) as Loaded["plans"] };
    }
    const [one, p] = await Promise.all([getJson<{ post: Post; channels: PostChannel[]; piece: PostPiece | null }>(session, `/api/social/posts?workspaceId=${ws.id}&id=${postId}`), plans]);
    return { ...one, slot: null, plans: must(p) as Loaded["plans"] };
  });
  const accounts = useAccounts(props);
  const back = { label: "Social", onClick: () => props.navigate("social") };
  if (isNew && noAccounts(accounts))
    return (
      <Page title="New post" trail={[back]}>
        <NoAccounts q={accounts} navigate={props.navigate} drawing="write" title="No account to post as" />
      </Page>
    );
  if (q.error) return <Page title="Post" trail={[back]}><ErrorNote message={errorText(q.error)} onRetry={q.reload} /></Page>;
  if (!q.data) return <Page title="Post" trail={[back]}><Loading /></Page>;
  return <Editor key={`${postId}:${q.data.post?.text ?? ""}:${q.data.post?.publish_at ?? ""}`} {...props} data={q.data} back={back} reload={q.reload} />;
}

function Editor({ session, ws, navigate, data, back, reload }: ViewProps & { data: Loaded; back: { label: string; onClick: () => void }; reload: () => void }) {
  const { post, channels, piece, slot, plans } = data;
  const [picked] = useState(() => (post ? null : takeDay()));
  const start = post?.publish_at ?? picked ?? null;
  const [ids, setIds] = useState<string[]>(post ? post.channels.map((c) => c.channel_id) : channels.filter((c) => c.status === "active").slice(0, 1).map((c) => c.id));
  const [text, setText] = useState(post?.text ?? "");
  const [own, setOwn] = useState<Record<string, string>>(post ? Object.fromEntries(post.channels.filter((c) => c.text && c.text !== post.text).map((c) => [c.channel_id, c.text!])) : {});
  const [tab, setTab] = useState(SAME);
  const [thread, setThread] = useState<string[]>(post?.thread.map((t) => t.text) ?? []);
  const [whenKind, setWhenKind] = useState<"slot" | "pick">(slot && !start ? "slot" : "pick");
  const [day, setDay] = useState(localParts(start).day);
  const [time, setTime] = useState(localParts(start).time);
  const [plan, setPlan] = useState(piece?.plan ?? "");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const chosen = channels.filter((c) => ids.includes(c.id));
  const tabChannel = chosen.find((c) => c.id === tab);
  const limit = tabChannel ? tabChannel.character_limit : Math.min(...chosen.map((c) => c.character_limit).filter((n) => n > 0), Infinity);
  const shown = tabChannel ? (own[tabChannel.id] ?? text) : text;
  const threads = chosen.some((c) => c.thread);
  const preview = tabChannel ?? chosen[0];
  const editable = !post || ["draft", "review", "scheduled", "failed"].includes(post.status);

  const flip = (id: string) => {
    const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
    setIds(next);
    if (!next.includes(tab)) setTab(SAME);
  };
  const write = (v: string) => (tabChannel ? setOwn({ ...own, [tabChannel.id]: v }) : setText(v));
  const at = () => (whenKind === "slot" ? slot : isoOf(day, time));

  const save = async (mode: "draft" | "schedule") => {
    setBusy(mode);
    setError("");
    const queued = mode === "schedule" && whenKind === "slot";
    const body = { text, channel_ids: ids, channel_text: own, thread, publish_at: at(), mode: queued ? "queue" : mode, plan_id: plan || null };
    try {
      const r = await postJson<{ post: Post }>(session, "/api/social/posts", post ? { workspaceId: ws.id, action: "update", id: post.id, post: body } : { workspaceId: ws.id, action: "create", post: body });
      toast(mode === "draft" ? "Draft saved" : "Scheduled");
      invalidate(isPostsKey(ws.id));
      if (!post) navigate("social", `post/${r.post.id}`);
      else reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };
  const retry = async () => {
    if (!post) return;
    setBusy("retry");
    try {
      await postJson(session, "/api/social/posts", { workspaceId: ws.id, action: "retry", id: post.id });
      toast("Sending again");
      invalidate(isPostsKey(ws.id));
      reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };
  const remove = async () => {
    if (!post || !(await askConfirm("Delete this post?", { body: post.status === "published" ? "It comes down from the networks too." : undefined, ok: "Delete", danger: true }))) return;
    try {
      await postJson(session, "/api/social/posts", { workspaceId: ws.id, action: "delete", id: post.id });
      invalidate(isPostsKey(ws.id));
      navigate("social");
    } catch (e) {
      setError(errorText(e));
    }
  };

  const planOptions = [{ value: "", label: "No campaign" }, ...plans.map((p) => ({ value: p.id, label: p.name }))];
  if (piece && !plans.some((p) => p.id === piece.plan)) planOptions.push({ value: piece.plan, label: piece.plan_name });
  const whenOptions = [...(slot ? [{ value: "slot" as const, label: `Next free slot, ${dayName(new Date(slot))} ${clock(slot)}` }] : []), { value: "pick" as const, label: "Pick a time" }];

  return (
    <Page
      title={post ? postTitle(post.text) : "New post"}
      trail={[back]}
      badge={post ? <PostStatusTag status={post.status} /> : null}
      actions={
        post ? (
          <Button size="sm" variant="ghost" onClick={() => void remove()}>
            Delete
          </Button>
        ) : null
      }
    >
      <div className="mx-auto flex max-w-[960px] min-w-0 flex-col gap-6 pb-16">
        {post?.status === "failed" ? (
          <div className="flex min-w-0 flex-wrap items-center gap-3 rounded-xl bg-rose-wash px-4 py-3 text-[13px] text-rose">
            <span className="min-w-0 flex-1 break-words">{post.channels.map((c) => c.error).find(Boolean) ?? "It didn't go out."}</span>
            <Button size="sm" variant="ghost" busy={busy === "retry"} onClick={() => void retry()}>
              Try again
            </Button>
          </div>
        ) : null}
        <div className="flex min-w-0 flex-col gap-6 lg:flex-row">
          <div className="flex min-w-0 flex-1 flex-col gap-5">
            <section aria-label="Post as" className="flex min-w-0 flex-col gap-2">
              <h2 className="text-[12.5px] font-medium text-muted">Post as</h2>
              <div className="flex min-w-0 flex-wrap gap-1.5">
                {channels.map((c) => {
                  const on = ids.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={on}
                      disabled={!editable || (c.status !== "active" && !on)}
                      onClick={() => flip(c.id)}
                      className={`press flex min-w-0 items-center gap-1.5 rounded-sm px-2.5 py-1.5 text-[12.5px] focus-visible:shadow-focus disabled:opacity-50 ${on ? "bg-brand text-on-brand" : "bg-card text-ink shadow-chip hover:bg-hover"}`}
                    >
                      <NetworkLogo id={c.network} name={c.network_name} size={16} />
                      <span className="font-medium break-words">{c.name}</span>
                      <span className={on ? "text-on-brand/70" : "text-muted"}>{c.network_name}</span>
                    </button>
                  );
                })}
                <Button size="sm" variant="plain" onClick={() => navigate("social", "accounts")}>
                  <Plus size={13} />
                  Add
                </Button>
              </div>
            </section>
            <section aria-label="Words" className="flex min-w-0 flex-col gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                {chosen.length > 1 ? <Tabs inline value={tab} onChange={setTab} tabs={[{ value: SAME, label: "Same text" }, ...chosen.map((c) => ({ value: c.id, label: `${c.name} ${c.network_name}`, dot: own[c.id] ? "Changed for this account" : undefined }))]} /> : null}
                <span className="flex-1" />
                {piece?.made_by === "tia" ? <AiTag /> : null}
                <Count n={shown.length} limit={limit} />
              </div>
              <textarea
                aria-label="Post"
                value={shown}
                readOnly={!editable}
                onChange={(e) => write(e.target.value)}
                rows={9}
                placeholder="Write the post, or ask Tia"
                className="min-w-0 resize-y rounded-lg bg-paper px-3 py-2.5 text-[14px] leading-relaxed text-ink shadow-input outline-none"
              />
              {tabChannel && own[tabChannel.id] !== undefined ? (
                <Button size="sm" variant="plain" className="w-fit" onClick={() => setOwn(Object.fromEntries(Object.entries(own).filter(([k]) => k !== tabChannel.id)))}>
                  Use the same text
                </Button>
              ) : null}
            </section>
            {threads ? (
              <section aria-label="Thread" className="flex min-w-0 flex-col gap-2">
                <h2 className="text-[12.5px] font-medium text-muted">Thread</h2>
                {thread.map((t, n) => (
                  <div key={n} className="flex min-w-0 items-start gap-2">
                    <textarea aria-label={`Post ${n + AFTER_FIRST}`} value={t} readOnly={!editable} onChange={(e) => setThread(thread.map((x, k) => (k === n ? e.target.value : x)))} rows={3} className="min-w-0 flex-1 resize-y rounded-lg bg-paper px-3 py-2 text-[13.5px] leading-relaxed text-ink shadow-input outline-none" />
                    <IconButton label={`Remove post ${n + AFTER_FIRST}`} onClick={() => setThread(thread.filter((_, k) => k !== n))}>
                      <Trash size={14} />
                    </IconButton>
                  </div>
                ))}
                {editable ? (
                  <Button size="sm" variant="ghost" className="w-fit" onClick={() => setThread([...thread, ""])}>
                    <Plus size={14} />
                    Add to thread
                  </Button>
                ) : null}
              </section>
            ) : null}
          </div>
          <aside aria-label="Preview" className="flex min-w-0 flex-col gap-2 lg:w-[280px] lg:shrink-0">
            <h2 className="text-[12.5px] font-medium text-muted">Preview</h2>
            <div className="flex min-w-0 flex-col gap-2 rounded-xl bg-card p-3.5 shadow-rest">
              <div className="flex min-w-0 items-center gap-2">
                <span className="relative shrink-0">
                  <Avatar label={preview?.name ?? "?"} size={32} />
                  {preview ? (
                    <span className="absolute -right-1 -bottom-1 rounded-[5px] ring-2 ring-card">
                      <NetworkLogo id={preview.network} name={preview.network_name} size={14} />
                    </span>
                  ) : null}
                </span>
                <span className="min-w-0 text-[13px] break-words">
                  <span className="block font-semibold text-ink">{preview?.name ?? "Pick an account"}</span>
                  <span className="block text-[12px] text-muted">{preview?.network_name ?? ""}</span>
                </span>
              </div>
              <p className="text-[13px] leading-[19px] break-words whitespace-pre-wrap text-body">{shown || " "}</p>
              {thread.filter((t) => t.trim()).map((t, n) => (
                <p key={n} className="border-t border-line-light pt-2 text-[12.5px] leading-[18px] break-words whitespace-pre-wrap text-body">
                  {t}
                </p>
              ))}
            </div>
          </aside>
        </div>
        <ErrorNote message={error} onClose={() => setError("")} />
        {editable ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-line pt-4">
            <Select ariaLabel="When it goes out" value={whenKind} onChange={setWhenKind} options={whenOptions} down />
            {whenKind === "pick" ? (
              <>
                <DatePick label="Day" value={day} onChange={setDay} placeholder={day ? undefined : "Pick a day"} />
                <Select ariaLabel="Time" value={time} onChange={setTime} options={TIMES} down />
              </>
            ) : null}
            <Select ariaLabel="Campaign" value={plan} onChange={setPlan} options={planOptions} disabled={!!piece} down />
            <span className="flex-1" />
            <Button variant="ghost" busy={busy === "draft"} disabled={!!busy} onClick={() => void save("draft")}>
              Save draft
            </Button>
            <Button busy={busy === "schedule"} disabled={!!busy} onClick={() => void save("schedule")}>
              Schedule
            </Button>
          </div>
        ) : (
          <p className="text-[13px] text-muted">{post?.publish_at ? `Went out ${dayName(new Date(post.publish_at))} at ${clock(post.publish_at)}.` : ""}</p>
        )}
        {post?.channels.some((c) => c.url) ? (
          <div className="flex min-w-0 flex-wrap gap-2">
            {post.channels.filter((c) => c.url).map((c) => (
              <a key={c.channel_id} href={c.url!} target="_blank" rel="noreferrer" className="rounded-sm text-[13px] text-ink underline underline-offset-2 focus-visible:shadow-focus">
                {`Open on ${channels.find((x) => x.id === c.channel_id)?.network_name ?? "the network"}`}
              </a>
            ))}
          </div>
        ) : null}
      </div>
    </Page>
  );
}

function Count({ n, limit }: { n: number; limit: number }) {
  if (!Number.isFinite(limit)) return <span className="text-[12px] text-muted tabular-nums">{n}</span>;
  return <span className={`text-[12px] tabular-nums ${n > limit ? "font-medium text-rose" : "text-muted"}`}>{`${n.toLocaleString()} / ${limit.toLocaleString()}`}</span>;
}
