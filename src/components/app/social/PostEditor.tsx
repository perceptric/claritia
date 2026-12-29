"use client";

// One social post (docs/social-plan.md): who it posts as, its words (the same for every account or changed for one), a
// thread where a network has them, its pictures, when it goes out (the next free slot, a best time or a picked time)
// and its campaign, beside a preview of it on each account. What would stop it from going out is said before
// Schedule, with the way to fix it. Save draft keeps it waiting for an OK. Tia sits on the right.

import { useEffect, useRef, useState } from "react";
import { isoOf, localParts, nextBest, postTitle, timesWith, type Insights, type Post, type PostChannel, type PostMedia, type PostPiece, type PostsView } from "@/lib/social/shape";
import { postIssues } from "@/lib/social/issues";
import { Clock, ExternalLink, Plus, Trash, Warn } from "../../Icons";
import { AiMark, AiTag } from "../Ai";
import { handTia, type TiaHandle } from "../campaigns/TiaPanel";
import { askConfirm } from "../Dialogs";
import { DatePick } from "../DatePick";
import { FieldName } from "../fieldIcons";
import { NetworkLogo } from "../NetworkLogo";
import { Select } from "../Select";
import { toast } from "../Toaster";
import { Button, ErrorNote, errorText, getJson, IconButton, invalidate, Loading, must, Page, postJson, setLeaveGuard, Tabs, useQuery, type ViewProps } from "../ui";
import { MediaPicker, MediaRow } from "./MediaPicker";
import { clock, dayName, NoAccounts, noAccounts, isPostsKey, PostPreview, PostStatusTag, takeDay, useAccounts } from "./parts";

type Loaded = { post: Post | null; channels: PostChannel[]; piece: PostPiece | null; media: Record<string, PostMedia>; slot: string | null; plans: { id: string; name: string }[] };
const DAY_MS = 86_400_000;
const TIMES_STALE_MS = 3_600_000;
/** The thread's second post is "Post 2": its place in the list plus this. */
const AFTER_FIRST = 2;
const SAME = "same";

export function PostEditor(props: ViewProps & { postId: string; tia: TiaHandle }) {
  const { session, ws, sb, postId } = props;
  const isNew = postId === "new";
  const q = useQuery(`social-post:${ws.id}:${postId}`, async (): Promise<Loaded> => {
    const plans = sb.from("campaign_plans").select("id, name").eq("workspace_id", ws.id).neq("status", "done").order("updated_at", { ascending: false });
    if (isNew) {
      const now = new Date();
      const [v, p] = await Promise.all([getJson<PostsView>(session, `/api/social/posts?workspaceId=${ws.id}&from=${encodeURIComponent(now.toISOString())}&to=${encodeURIComponent(new Date(now.getTime() + DAY_MS).toISOString())}`), plans]);
      return { post: null, channels: v.channels, piece: null, media: {}, slot: v.slot, plans: must(p) as Loaded["plans"] };
    }
    const [one, p] = await Promise.all([getJson<{ post: Post; channels: PostChannel[]; piece: PostPiece | null; media: Record<string, PostMedia> }>(session, `/api/social/posts?workspaceId=${ws.id}&id=${postId}`), plans]);
    return { ...one, slot: null, plans: must(p) as Loaded["plans"] };
  });
  const accounts = useAccounts(props);
  const back = { label: "Social", onClick: () => props.navigate("social") };
  if (isNew && noAccounts(accounts))
    return (
      <Page title="New post" trail={[back]}>
        <NoAccounts q={accounts} navigate={props.navigate} drawing="plug" title="No account available" />
      </Page>
    );
  if (q.error) return <Page title="Post" trail={[back]}><ErrorNote message={q.error} onRetry={q.reload} /></Page>;
  // The last post stays in hand while another one loads, so wait for this one.
  if (!q.data || (q.data.post?.id ?? "new") !== postId) return <Page title="Post" trail={[back]}><Loading /></Page>;
  const p = q.data.post;
  return <Editor key={`${postId}:${p ? JSON.stringify([p.text, p.publish_at, p.status, p.media_ids, p.thread, p.channels]) : ""}`} {...props} data={q.data} back={back} reload={q.reload} />;
}

function Editor({ session, ws, navigate, tia, data, back, reload }: ViewProps & { tia: TiaHandle; data: Loaded; back: { label: string; onClick: () => void }; reload: () => void }) {
  const { post, channels, piece, slot, plans } = data;
  const [picked] = useState(() => (post ? { day: null, plan: "" } : takeDay()));
  const start = post?.publish_at ?? picked.day ?? null;
  const [ids, setIds] = useState<string[]>(post ? post.channels.map((c) => c.channel_id) : channels.filter((c) => c.status === "active").slice(0, 1).map((c) => c.id));
  const [text, setText] = useState(post?.text ?? "");
  const [own, setOwn] = useState<Record<string, string>>(post ? Object.fromEntries(post.channels.filter((c) => c.text && c.text !== post.text).map((c) => [c.channel_id, c.text!])) : {});
  const [tab, setTab] = useState(SAME);
  const [seenAs, setSeenAs] = useState("");
  const [thread, setThread] = useState<string[]>(post?.thread.map((t) => t.text) ?? []);
  const [media, setMedia] = useState<PostMedia[]>(() => (post?.media_ids ?? []).map((id) => data.media[id] ?? { id, name: "", mime: "image/*", alt: null, url: null }));
  const [library, setLibrary] = useState<HTMLElement | null>(null);
  const [whenKind, setWhenKind] = useState<"slot" | "pick">(slot && !start ? "slot" : "pick");
  const [day, setDay] = useState(localParts(start).day);
  const [time, setTime] = useState(localParts(start).time);
  const [plan, setPlan] = useState(piece?.plan ?? picked.plan);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  /** This new post's own id, the same on every try, so one whose answer was lost isn't made twice. */
  const request = useRef(crypto.randomUUID());
  const best = useQuery(`social-times:${ws.id}`, () => getJson<{ best_times: Insights["best_times"] }>(session, `/api/social/insights?workspaceId=${ws.id}&days=90&only=times`), { staleMs: TIMES_STALE_MS });

  const editable = !post || ["draft", "review", "scheduled", "failed"].includes(post.status);
  const now = JSON.stringify([ids, text, own, thread, media.map((m) => m.id), whenKind, day, time, plan]);
  const [saved] = useState(now);
  const dirty = editable && now !== saved && !busy;
  useEffect(() => {
    if (!dirty) return;
    setLeaveGuard(() => askConfirm("Leave without saving", { body: "Changes to this post will be lost.", ok: "Leave", danger: true }));
    return () => setLeaveGuard(null);
  }, [dirty]);

  const chosen = channels.filter((c) => ids.includes(c.id));
  const tabChannel = chosen.find((c) => c.id === tab);
  const limit = tabChannel ? tabChannel.character_limit : Math.min(...chosen.map((c) => c.character_limit).filter((n) => n > 0), Infinity);
  const shown = tabChannel ? (own[tabChannel.id] ?? text) : text;
  const threads = chosen.some((c) => c.thread);
  const preview = tabChannel ?? chosen.find((c) => c.id === seenAs) ?? chosen[0];
  const issues = editable ? postIssues({ channels: chosen, text, own, pictures: media.length }) : [];

  const flip = (id: string) => {
    const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
    setIds(next);
    if (!next.includes(tab)) setTab(SAME);
  };
  const write = (v: string) => (tabChannel ? setOwn({ ...own, [tabChannel.id]: v }) : setText(v));
  const at = () => (whenKind === "slot" ? slot : isoOf(day, time));
  const goes = at();

  const save = async (mode: "draft" | "schedule") => {
    setBusy(mode);
    setError("");
    const queued = mode === "schedule" && whenKind === "slot";
    const body = { text, channel_ids: ids, channel_text: own, thread, media_ids: media.map((m) => m.id), publish_at: at(), mode: queued ? "queue" : mode, plan_id: plan || null, ...(post ? {} : { request_id: request.current }) };
    try {
      const r = await postJson<{ post: Post & { note?: string } }>(session, "/api/social/posts", post ? { workspaceId: ws.id, action: "update", id: post.id, post: body } : { workspaceId: ws.id, action: "create", post: body });
      toast(mode === "draft" ? "Draft saved" : r.post.publish_at ? `Scheduled for ${dayName(new Date(r.post.publish_at))}, ${clock(r.post.publish_at)}` : "Scheduled");
      if (r.post.note) toast({ text: r.post.note, tone: "error" });
      request.current = crypto.randomUUID();
      invalidate(isPostsKey(ws.id));
      setLeaveGuard(null);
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
      toast("Retrying");
      invalidate(isPostsKey(ws.id));
      reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };
  const remove = async () => {
    if (!post || !(await askConfirm("Delete this post", { body: post.status === "published" ? "The post is also removed from its networks." : undefined, ok: "Delete", danger: true }))) return;
    try {
      await postJson(session, "/api/social/posts", { workspaceId: ws.id, action: "delete", id: post.id });
      invalidate(isPostsKey(ws.id));
      setLeaveGuard(null);
      navigate("social");
    } catch (e) {
      setError(errorText(e));
    }
  };

  const planOptions = [{ value: "", label: "No campaign" }, ...plans.map((p) => ({ value: p.id, label: p.name }))];
  if (piece && !plans.some((p) => p.id === piece.plan)) planOptions.push({ value: piece.plan, label: piece.plan_name });
  const whenOptions = [...(slot ? [{ value: "slot" as const, label: `Next available slot, ${dayName(new Date(slot))} ${clock(slot)}` }] : []), { value: "pick" as const, label: "Select a time" }];

  const lost = chosen.find((c) => c.status === "reconnect");
  return (
    <Page
      title={post ? postTitle(post.text) : "New post"}
      trail={[back]}
      flush
      badge={post ? <PostStatusTag status={post.status} /> : null}
      actions={
        <>
          {post ? (
            <Button size="sm" variant="plain" onClick={() => void remove()}>
              Delete
            </Button>
          ) : null}
          {editable ? (
            <>
              <Button size="sm" variant="ghost" busy={busy === "draft"} disabled={!!busy} onClick={() => void save("draft")}>
                Save draft
              </Button>
              <Button size="sm" busy={busy === "schedule"} disabled={!!busy || !!issues.length} icon={<Clock size={13} />} onClick={() => void save("schedule")}>
                {goes ? `Schedule for ${dayName(new Date(goes))}, ${clock(goes)}` : "Schedule"}
              </Button>
            </>
          ) : null}
        </>
      }
    >
      <div className="@container min-h-full min-w-0">
        <div className="flex min-h-full min-w-0 flex-col @[820px]:flex-row">
          <div className="min-w-0 flex-1 px-4 py-6 md:px-6 @[820px]:pb-6">
            <div className="mx-auto flex max-w-[640px] min-w-0 flex-col gap-7">
              {post?.status === "failed" || post?.status === "partial" ? (
                <div className="flex min-w-0 flex-wrap items-center gap-3 rounded-xl bg-rose-wash px-4 py-3 text-[13px] text-rose">
                  <Warn size={15} />
                  <span className="min-w-0 flex-1 break-words">{post.channels.map((c) => c.error).find(Boolean) ?? "Publishing failed."}</span>
                  {post.status === "failed" && !lost ? (
                    <Button size="sm" variant="ghost" busy={busy === "retry"} onClick={() => void retry()}>
                      Try again
                    </Button>
                  ) : null}
                </div>
              ) : null}
              <section aria-label="Accounts" className="flex min-w-0 flex-col gap-2.5">
                <FieldName>Accounts</FieldName>
                <div className="flex min-w-0 flex-wrap gap-2">
                  {channels.map((c) => {
                    const on = ids.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        aria-pressed={on}
                        disabled={!editable || (c.status !== "active" && !on)}
                        title={c.status === "active" ? undefined : "Reconnection required"}
                        onClick={() => flip(c.id)}
                        className={`press flex min-w-0 items-center gap-2 rounded-sm px-2.5 py-2 text-[13px] outline-none focus-visible:shadow-focus disabled:cursor-default ${on ? "bg-tile text-ink shadow-picked" : "bg-card text-muted shadow-chip enabled:hover:bg-hover enabled:hover:text-ink disabled:opacity-50"}`}
                      >
                        <span className={`inline-flex ${on ? "" : "opacity-60"}`}>
                          <NetworkLogo id={c.network} name={c.network_name} size={18} />
                        </span>
                        <span className="min-w-0 font-medium break-words">{c.name}</span>
                      </button>
                    );
                  })}
                  {editable ? (
                    <Button size="sm" variant="plain" className="h-[34px]" onClick={() => navigate("social", "accounts")}>
                      <Plus size={13} />
                      Add
                    </Button>
                  ) : null}
                </div>
                {issues.length ? (
                  <ul aria-label="Issues" className="flex min-w-0 flex-col gap-1.5">
                    {issues.map((i) => (
                      <li key={`${i.kind}:${i.channel.id}`} className="anim-rise-sm flex min-w-0 flex-wrap items-center gap-2.5 rounded-lg bg-butter-wash py-1.5 pr-1.5 pl-3 text-[13px] text-butter">
                        <Warn size={14} />
                        <span className="min-w-0 flex-1 py-1 break-words">{i.text}</span>
                        {i.kind === "picture" ? (
                          <Button size="sm" variant="ghost" onClick={(e) => setLibrary(e.currentTarget)}>
                            Add picture
                          </Button>
                        ) : i.kind === "reconnect" ? (
                          <Button size="sm" variant="ghost" onClick={() => navigate("social", "accounts")}>
                            Reconnect
                          </Button>
                        ) : tab === i.channel.id || chosen.length < 2 ? null : (
                          <Button size="sm" variant="ghost" onClick={() => setTab(i.channel.id)}>
                            Edit
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
              <section aria-label="Post text" className="flex min-w-0 flex-col gap-2.5">
                <span className="flex items-center gap-2">
                  <FieldName>Text</FieldName>
                  {piece?.made_by === "tia" ? <AiTag /> : null}
                </span>
                <div className="flex min-w-0 flex-col rounded-xl bg-card shadow-input">
                  {chosen.length > 1 ? (
                    <div className="border-b border-line px-1.5">
                      <Tabs inline value={tab} onChange={setTab} tabs={[{ value: SAME, label: "All accounts" }, ...chosen.map((c) => ({ value: c.id, label: c.network_name, icon: <NetworkLogo id={c.network} name={c.network_name} size={14} />, dot: own[c.id] ? "Customized for this account" : undefined }))]} />
                    </div>
                  ) : null}
                  <textarea
                    aria-label="Post"
                    value={shown}
                    readOnly={!editable}
                    onChange={(e) => write(e.target.value)}
                    rows={8}
                    placeholder="Write a post or ask Tia"
                    className="min-w-0 resize-y rounded-xl bg-transparent px-3.5 py-3 text-[14px] leading-[22px] text-ink outline-none"
                  />
                  <div className="flex min-w-0 flex-wrap items-center gap-1 px-2 pb-2">
                    {editable ? (
                      <Button size="sm" variant="plain" icon={<AiMark size={13} />} onClick={() => handTia(tia, post ? "Rewrite this post: " : "Write a post about ")}>
                        Write with Tia
                      </Button>
                    ) : null}
                    {editable && tabChannel && own[tabChannel.id] !== undefined ? (
                      <Button size="sm" variant="plain" onClick={() => setOwn(Object.fromEntries(Object.entries(own).filter(([k]) => k !== tabChannel.id)))}>
                        Reset to shared text
                      </Button>
                    ) : null}
                    <span className="flex-1" />
                    <Count n={shown.length} limit={limit} />
                  </div>
                </div>
              </section>
              {editable || media.length ? (
                <section aria-label="Pictures" className="flex min-w-0 flex-col gap-2.5">
                  <FieldName>Pictures</FieldName>
                  <MediaRow media={media} editable={editable} add={setLibrary} remove={(id) => setMedia(media.filter((m) => m.id !== id))} first={(id) => setMedia([...media.filter((m) => m.id === id), ...media.filter((m) => m.id !== id)])} />
                </section>
              ) : null}
              {threads && (editable || thread.length) ? (
                <section aria-label="Thread" className="flex min-w-0 flex-col gap-2.5">
                  <FieldName>Thread</FieldName>
                  {thread.map((t, n) => (
                    <div key={n} className="flex min-w-0 items-start gap-2">
                      <textarea aria-label={`Post ${n + AFTER_FIRST}`} value={t} readOnly={!editable} onChange={(e) => setThread(thread.map((x, k) => (k === n ? e.target.value : x)))} rows={3} className="min-w-0 flex-1 resize-y rounded-lg bg-card px-3 py-2 text-[14px] leading-[22px] text-ink shadow-input outline-none" />
                      {editable ? (
                        <IconButton label={`Remove post ${n + AFTER_FIRST}`} onClick={() => setThread(thread.filter((_, k) => k !== n))}>
                          <Trash size={14} />
                        </IconButton>
                      ) : null}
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
              <section aria-label="Send date" className="flex min-w-0 flex-col gap-2.5">
                <FieldName>Send date</FieldName>
                {editable ? (
                  <>
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      {slot ? <Select ariaLabel="Publish time" value={whenKind} onChange={setWhenKind} options={whenOptions} down /> : null}
                      {whenKind === "pick" ? (
                        <>
                          <DatePick label="Day" value={day} min={localParts(new Date().toISOString()).day} onChange={setDay} placeholder={day ? undefined : "Select a date"} />
                          <Select ariaLabel="Time" value={time} onChange={setTime} options={timesWith(time)} down />
                        </>
                      ) : null}
                    </div>
                    {best.data?.best_times.length ? (
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[13px] text-muted">
                        Best times
                        {best.data.best_times.map((t) => {
                          const next = nextBest(t);
                          if (!next) return null;
                          const parts = localParts(next.toISOString());
                          const on = whenKind === "pick" && day === parts.day && time === parts.time;
                          return (
                            <button key={`${t.weekday}${t.hour}`} type="button" aria-pressed={on} onClick={() => { setWhenKind("pick"); setDay(parts.day); setTime(parts.time); }} className={`press rounded-sm px-2 py-1 text-[13px] font-medium text-ink tabular-nums outline-none focus-visible:shadow-focus ${on ? "bg-tile shadow-picked" : "bg-card shadow-chip hover:bg-hover"}`}>
                              {`${dayName(next)}, ${clock(next.toISOString())}`}
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </>
                ) : (
                  <span className="text-[14px] text-ink tabular-nums">{post?.publish_at ? `${dayName(new Date(post.publish_at))}, ${clock(post.publish_at)}` : ""}</span>
                )}
              </section>
              <section aria-label="Campaign" className="flex min-w-0 flex-col items-start gap-2.5">
                <FieldName>Campaign</FieldName>
                <Select ariaLabel="Campaign" value={plan} onChange={setPlan} options={planOptions} disabled={!!piece || !editable} down />
              </section>
              <ErrorNote message={error} onClose={() => setError("")} />
            </div>
          </div>
          <aside aria-label="Preview" className="min-w-0 border-t border-line bg-paper px-4 pt-5 pb-6 @[820px]:w-[380px] @[820px]:shrink-0 @[820px]:border-t-0 @[820px]:border-l">
            <div className="mx-auto flex max-w-[360px] min-w-0 flex-col gap-4 @[820px]:sticky @[820px]:top-5">
              {chosen.length > 1 ? (
                <Tabs
                  inline
                  value={preview?.id ?? ""}
                  onChange={(id) => {
                    setSeenAs(id);
                    if (tab !== SAME) setTab(id);
                  }}
                  tabs={chosen.map((c) => ({ value: c.id, label: c.network_name, icon: <NetworkLogo id={c.network} name={c.network_name} size={14} /> }))}
                />
              ) : null}
              <PostPreview channel={preview} text={preview ? (own[preview.id] ?? text) : text} media={media} at={goes ? `${dayName(new Date(goes))}, ${clock(goes)}` : undefined} thread={preview?.thread ? thread : []} onAddPicture={editable ? setLibrary : undefined} />
              {post?.channels.some((c) => c.url) ? (
                <div className="flex min-w-0 flex-wrap gap-2">
                  {post.channels
                    .filter((c) => c.url)
                    .map((c) => (
                      <a key={c.channel_id} href={c.url!} target="_blank" rel="noreferrer" className="press inline-flex h-[30px] items-center gap-1.5 rounded-sm bg-card px-3 text-[13px] font-medium text-ink shadow-outline outline-none hover:bg-paper focus-visible:shadow-focus">
                        <ExternalLink size={13} />
                        {`Open on ${channels.find((x) => x.id === c.channel_id)?.network_name ?? "the network"}`}
                      </a>
                    ))}
                </div>
              ) : null}
            </div>
          </aside>
        </div>
      </div>
      {library ? <MediaPicker session={session} ws={ws} anchor={library} picked={media.map((m) => m.id)} onPick={(m) => setMedia((all) => (all.some((x) => x.id === m.id) ? all.filter((x) => x.id !== m.id) : [...all, m]))} onClose={() => setLibrary(null)} /> : null}
    </Page>
  );
}

function Count({ n, limit }: { n: number; limit: number }) {
  if (!Number.isFinite(limit)) return <span className="text-[12px] text-muted tabular-nums">{n}</span>;
  return <span className={`text-[12px] tabular-nums ${n > limit ? "font-medium text-rose" : "text-muted"}`}>{`${n.toLocaleString()} / ${limit.toLocaleString()}`}</span>;
}
