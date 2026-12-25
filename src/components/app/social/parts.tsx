"use client";

// Parts every Social page shares (docs/social-plan.md): the posts query and what can be done to a post, times shown on
// this computer's clock, an account's name with its network, a post's status, picture and preview, and Tia's chat.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { addDays, dayKey, POST_STATUS_LABEL, postTitle, timeOn, type Post, type PostChannel, type PostMedia, type PostStatus, type PostsView, type SocialView } from "@/lib/social/shape";
import { AlignLeft, Bookmark, Check, Clock, Heart, ImageIcon, Message, Pencil, Play, Send, Trash, Warn } from "../../Icons";
import { useTiaChat } from "../AgentBar";
import { askConfirm } from "../Dialogs";
import { NetworkLogo } from "../NetworkLogo";
import type { DrawingKind } from "../Drawing";
import { toast } from "../Toaster";
import { ToolIntro } from "../ToolIntro";
import { Avatar, Badge, Button, errorText, getJson, invalidate, postJson, useQuery, type ViewProps } from "../ui";
import { socialKey } from "./AccountsPage";

export const postsKey = (ws: string, from: string, to: string) => `social-posts:${ws}:${from}:${to}`;
export const isPostsKey = (ws: string) => (k: string) => k.startsWith(`social-posts:${ws}:`);
/** The posts and every open post, after Tia or a person changed one. */
export const isPostKey = (ws: string) => (k: string) => k.startsWith(`social-posts:${ws}:`) || k.startsWith(`social-post:${ws}:`);

/** The posts between two times, with the accounts, each post's campaign piece and the next free slot. `on` false reads nothing. */
export function usePosts({ session, ws }: Pick<ViewProps, "session" | "ws">, from: Date, to: Date, on = true) {
  const f = from.toISOString();
  const t = to.toISOString();
  return useQuery(on ? postsKey(ws.id, f, t) : null, () => getJson<PostsView>(session, `/api/social/posts?workspaceId=${ws.id}&from=${encodeURIComponent(f)}&to=${encodeURIComponent(t)}`));
}

/** How far ahead Approve looks, from the start of today, so every page asks for the same days and shares one answer. */
const AHEAD_DAYS = 90;
/** The posts still to come, for Approve's count on every page and the approval page itself. */
export function useAhead(props: Pick<ViewProps, "session" | "ws">) {
  const [from] = useState(() => new Date(new Date().setHours(0, 0, 0, 0)));
  return usePosts(props, from, addDays(from, AHEAD_DAYS));
}

/** The workspace's accounts, the same query Accounts uses. */
export function useAccounts({ session, ws }: Pick<ViewProps, "session" | "ws">) {
  return useQuery(socialKey(ws.id), () => getJson<SocialView>(session, `/api/social?workspaceId=${ws.id}`));
}
/** True once the accounts are loaded and there are none. */
export const noAccounts = (q: ReturnType<typeof useAccounts>) => !!q.data && q.data.channels.length === 0;

/** A Social page while no account is connected: its drawing, what will show here, and the way to connect one. */
export function NoAccounts({ q, navigate, drawing, title }: { q: ReturnType<typeof useAccounts>; navigate: ViewProps["navigate"]; drawing: DrawingKind; title: string }) {
  const on = q.data?.on ?? true;
  return (
    <ToolIntro
      drawing={drawing}
      title={title}
      lead={on ? "Connect an account to get started." : "Social isn't available on this server yet."}
      action={
        on ? (
          <Button onClick={() => navigate("social", "accounts")}>
            Connect an account
          </Button>
        ) : null
      }
    />
  );
}

type Tone = "gray" | "green" | "amber" | "red" | "sky";
const STATUS_TONE: Record<PostStatus, Tone> = { draft: "gray", review: "amber", scheduled: "sky", publishing: "sky", published: "green", partial: "amber", failed: "red", deleted: "gray" };

export function PostStatusTag({ status }: { status: PostStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{POST_STATUS_LABEL[status]}</Badge>;
}

/** "09:30", on this computer's clock. */
export const clock = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : "");
/** "Mon, Dec 21". */
export const dayName = (d: Date) => d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
/** "Dec 21, 09:30". */
export const when = (iso: string | null) => (iso ? `${new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" })}, ${clock(iso)}` : "");

/** An account as people know it: its name, then its network in gray. */
export function Account({ c }: { c: PostChannel | undefined }) {
  if (!c) return <span className="text-muted">Removed account</span>;
  return (
    <span className="inline-flex min-w-0 items-start gap-1.5 break-words">
      <span className="mt-px">
        <NetworkLogo id={c.network} name={c.network_name} size={16} />
      </span>
      <span className="min-w-0">
        <span className="font-medium text-ink">{c.name}</span> <span className="text-muted">{c.network_name}</span>
      </span>
    </span>
  );
}

/** Where a new post starts: the day picked on a calendar and the campaign it's for, read once by the editor. */
let picked = { day: null as string | null, plan: "" };
export const pickDay = (day: string | null, plan = "") => {
  picked = { day, plan };
};
export const takeDay = () => {
  const p = picked;
  picked = { day: null, plan: "" };
  return p;
};

/** Tia's chat on a Social page, calling onChanged after each reply so the page shows what she did. */
export function useSocialTia({ session, ws }: Pick<ViewProps, "session" | "ws">, id: string, title: string, onChanged?: () => void) {
  const t = useTiaChat({ session, ws, on: true, page: { route: "social", id, title } });
  const [seen, setSeen] = useState(0);
  if (t.messages.length !== seen) {
    setSeen(t.messages.length);
    if (seen && t.messages.at(-1)?.role === "assistant") onChanged?.();
  }
  return t;
}

const HALF_HOURS = 48;
const MINUTES_PER_STEP = 30;
const MINUTES_PER_HOUR = 60;
const PAD = 2;
const pad = (n: number) => String(n).padStart(PAD, "0");
/** Every half hour of the day, "09:30". */
export const TIMES = Array.from({ length: HALF_HOURS }, (_, n) => {
  const m = n * MINUTES_PER_STEP;
  const hhmm = `${pad(Math.floor(m / MINUTES_PER_HOUR))}:${pad(m % MINUTES_PER_HOUR)}`;
  return { value: hhmm, label: hhmm };
});
/** An ISO time → this computer's day and half hour. */
export function localParts(iso: string | null): { day: string; time: string } {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return { day: "", time: "09:00" };
  const m = d.getMinutes() < MINUTES_PER_STEP ? "00" : "30";
  return { day: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${m}` };
}
/** A day and a time on this computer's clock → an ISO time, or null. */
export function isoOf(day: string, time: string): string | null {
  if (!day) return null;
  const d = new Date(`${day}T${time}`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

const STATUS_ICON: Record<PostStatus, (p: { size?: number; className?: string }) => React.ReactNode> = { draft: Pencil, review: Pencil, scheduled: Clock, publishing: Send, published: Check, partial: Warn, failed: Warn, deleted: Trash };
const STATUS_INK: Record<PostStatus, string> = { draft: "text-butter", review: "text-butter", scheduled: "text-sky", publishing: "text-sky", published: "text-faint", partial: "text-butter", failed: "text-rose", deleted: "text-faint" };
/** A post's status as one small icon, named on hover, for a chip too small for the tag. */
export function PostStatusIcon({ status, size = 13 }: { status: PostStatus; size?: number }) {
  const Icon = STATUS_ICON[status];
  return (
    <span role="img" aria-label={POST_STATUS_LABEL[status]} title={POST_STATUS_LABEL[status]} className={`inline-flex shrink-0 ${STATUS_INK[status]}`}>
      <Icon size={size} />
    </span>
  );
}

/** The networks a post goes to, a logo each. */
export function Logos({ post, channels, size = 14 }: { post: Pick<Post, "channels">; channels: Map<string, PostChannel>; size?: number }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-[3px]">
      {post.channels.map((c) => {
        const a = channels.get(c.channel_id);
        return a ? (
          <span key={c.channel_id} title={`${a.name} ${a.network_name}`} className="inline-flex">
            <NetworkLogo id={a.network} name={a.network_name} size={size} />
          </span>
        ) : null;
      })}
    </span>
  );
}

/** The post's first picture or video, or undefined while it has none (or the library didn't answer). */
export const mediaOfPost = (p: Pick<Post, "media_ids">, media: Record<string, PostMedia>) => p.media_ids.map((id) => media[id]).find(Boolean);

/**
 * A post's picture filling its box. A video shows its first frame under a play mark; a post with no picture, or one
 * whose link ran out, shows its own first words, or a text mark where words don't fit (`small`).
 */
export function PostPicture({ media, text = "", small = false, className = "" }: { media: PostMedia | null | undefined; text?: string; small?: boolean; className?: string }) {
  const [broken, setBroken] = useState("");
  const url = media?.url && media.url !== broken ? media.url : "";
  if (url && media!.mime.startsWith("video/"))
    return (
      <span className={`relative block overflow-hidden bg-paper-deep ${className}`}>
        <video src={`${url}#t=0.1`} muted playsInline preload="metadata" aria-label={media!.alt ?? "Video"} onError={() => setBroken(url)} className="size-full object-cover" />
        <span aria-hidden="true" className="absolute inset-0 grid place-content-center">
          <span className={`grid place-content-center rounded-full bg-ink/70 text-paper ${small ? "size-5" : "size-9"}`}>
            <Play size={small ? 10 : 16} />
          </span>
        </span>
      </span>
    );
  if (url)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt={media!.alt ?? ""} loading="lazy" decoding="async" draggable={false} onError={() => setBroken(url)} className={`block bg-paper-deep object-cover ${className}`} />;
  if (small)
    return (
      <span aria-hidden="true" className={`grid place-content-center bg-sky-wash text-sky ${className}`}>
        <AlignLeft size={12} />
      </span>
    );
  return (
    <span className={`flex items-center overflow-hidden bg-sky-wash p-3 text-sky ${className}`}>
      <span className="line-clamp-3 text-[13px] leading-[18px] font-semibold break-words">{text.trim() || postTitle(text)}</span>
    </span>
  );
}

/** One round of logos that turn each account's posts on and off. Off is faded; hover names the account. */
export function AccountToggles({ channels, off, onChange }: { channels: PostChannel[]; off: string[]; onChange: (off: string[]) => void }) {
  if (channels.length < 2) return null;
  return (
    <div role="group" aria-label="Accounts" className="flex min-w-0 flex-wrap items-center gap-0.5">
      {channels.map((c) => {
        const on = !off.includes(c.id);
        return (
          <button
            key={c.id}
            type="button"
            aria-pressed={on}
            aria-label={`${c.name} ${c.network_name}`}
            title={`${c.name} ${c.network_name}`}
            onClick={() => onChange(on ? [...off, c.id] : off.filter((x) => x !== c.id))}
            className="press grid size-8 place-content-center rounded-sm outline-none hover:bg-hover focus-visible:shadow-focus"
          >
            <span className={`inline-flex transition-[opacity,filter] duration-[150ms] ${on ? "" : "opacity-35 grayscale"}`}>
              <NetworkLogo id={c.network} name={c.network_name} size={20} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
/** False when every account the post goes to is turned off. A post with no account left always shows. */
export const accountOn = (p: Pick<Post, "channels">, off: string[]) => !off.length || !p.channels.length || p.channels.some((c) => !off.includes(c.channel_id));

type Many = { done: string[]; failed: { id: string; error: string }[] };
const TWO = 2;
const howMany = (n: number) => (n < TWO ? "post" : `${n} posts`);

/** What a person can do to posts from any Social page, each said in a toast, with Undo where it can be taken back. */
export function usePostActions({ session, ws }: Pick<ViewProps, "session" | "ws">) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const send = async <T,>(name: string, body: Record<string, unknown>): Promise<T | null> => {
    setBusy(name);
    setError("");
    try {
      return await postJson<T>(session, "/api/social/posts", { workspaceId: ws.id, ...body });
    } catch (e) {
      setError(errorText(e));
      return null;
    } finally {
      setBusy("");
      invalidate(isPostKey(ws.id));
    }
  };
  /** Runs on several posts: says how many went through, and the first reason one didn't. */
  const many = async (name: string, action: string, posts: Pick<Post, "id">[]) => {
    const r = await send<Many>(name, { action, ids: posts.map((p) => p.id) });
    if (r?.failed.length) setError(r.failed[0]!.error);
    return r?.done ?? [];
  };
  return {
    busy,
    error,
    clearError: () => setError(""),
    approve: async (posts: Post[]) => {
      const done = await many(posts.length === 1 ? `approve:${posts[0]!.id}` : "approve", "approve", posts);
      if (done.length) toast({ text: `Approved ${howMany(done.length)}`, action: { label: "Undo", run: async () => void (await many("undo", "draft", done.map((id) => ({ id })))) } });
      return done;
    },
    /** Moves a post to a time. Undo puts it back while its old time is still ahead. */
    move: async (post: Post, at: string) => {
      const r = await send<{ post: Post }>(`move:${post.id}`, { action: "move", id: post.id, at });
      if (!r) return false;
      const was = post.publish_at;
      const undo = was && new Date(was).getTime() > Date.now() ? { label: "Undo", run: async () => void (await send("undo", { action: "move", id: post.id, at: was })) } : undefined;
      toast({ text: `Moved to ${dayName(new Date(at))}, ${clock(at)}`, action: undo });
      return true;
    },
    remove: async (posts: Post[]) => {
      const out = posts.some((p) => p.status === "published" || p.status === "partial");
      if (!(await askConfirm(posts.length === 1 ? "Delete this post" : `Delete ${posts.length} posts`, { body: out ? "Published posts are also removed from their networks." : undefined, ok: "Delete", danger: true }))) return [];
      const done = await many(posts.length === 1 ? `delete:${posts[0]!.id}` : "delete", "deleteMany", posts);
      if (done.length) toast(`Deleted ${howMany(done.length)}`);
      return done;
    },
    retry: async (post: Post) => {
      if (await send(`retry:${post.id}`, { action: "retry", id: post.id })) toast("Retrying");
    },
    /** A draft with the same words, accounts and pictures, a week after this one, or after now when that has passed. */
    duplicate: async (post: Post) => {
      const at = addDays(new Date(Math.max(Date.now(), post.publish_at ? new Date(post.publish_at).getTime() : 0)), DUPLICATE_DAYS);
      const time = post.publish_at ? timeOn(post.publish_at, dayKey(at)) : at.toISOString();
      const own = Object.fromEntries(post.channels.filter((c) => c.text && c.text !== post.text).map((c) => [c.channel_id, c.text!]));
      const r = await send<{ post: Post }>(`copy:${post.id}`, { action: "create", post: { text: post.text, channel_ids: post.channels.map((c) => c.channel_id), channel_text: own, thread: post.thread.map((t) => t.text), media_ids: post.media_ids, publish_at: time, mode: "draft", plan_id: null } });
      if (r) toast(`Duplicated to ${dayName(new Date(r.post.publish_at ?? time!))}`);
      return r?.post ?? null;
    },
  };
}
const DUPLICATE_DAYS = 7;
export type PostActions = ReturnType<typeof usePostActions>;

/** True while the pointer's keys belong to a box being typed in, a menu or a pop-up, so page shortcuts stay quiet. */
export const typing = (e: KeyboardEvent) => {
  const el = e.target as HTMLElement | null;
  return e.metaKey || e.ctrlKey || e.altKey || !!el?.closest('input, textarea, [contenteditable="true"], [role="listbox"], [role="menu"], [role="dialog"]');
};
/** Runs `fn` on a page shortcut: single keys, ignored while typing. */
export function useKeys(fn: (key: string, e: KeyboardEvent) => void) {
  const latest = useRef(fn);
  useEffect(() => {
    latest.current = fn;
  });
  useEffect(() => {
    const on = (e: KeyboardEvent) => (typing(e) ? undefined : latest.current(e.key, e));
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
}

/** The width of a box, kept as it changes: Tia's column narrows a page without changing the window. */
export function useWidth(): [(el: HTMLElement | null) => void, number] {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!el) return;
    const read = () => setWidth(el.clientWidth);
    read();
    const seen = new ResizeObserver(read);
    seen.observe(el);
    return () => seen.disconnect();
  }, [el]);
  return [setEl, width];
}

/** An account's post as people will see it: its picture first on Instagram, Pinterest and TikTok, its words first elsewhere. */
const PICTURE_FIRST = new Set(["instagram", "pinterest", "tiktok", "youtube"]);
export function PostPreview({ channel, text, media, at, thread = [], onAddPicture }: { channel: PostChannel | undefined; text: string; media: PostMedia[]; at?: string; thread?: string[]; onAddPicture?: (anchor: HTMLElement) => void }) {
  const first = PICTURE_FIRST.has(channel?.network ?? "");
  const picture = media.length ? (
    <div className="relative">
      <PostPicture key={media[0]!.id} media={media[0]} text={text} className={`w-full ${first ? "aspect-square" : "aspect-[4/3]"}`} />
      {media.length > 1 ? <span className="absolute top-2.5 right-2.5 rounded-full bg-ink/70 px-2 py-0.5 text-[12px] font-medium text-paper tabular-nums">{`1/${media.length}`}</span> : null}
    </div>
  ) : first && onAddPicture ? (
    <button type="button" onClick={(e) => onAddPicture(e.currentTarget)} className="flex aspect-square w-full flex-col items-center justify-center gap-2 bg-paper text-[13px] text-muted outline-none hover:bg-paper-deep hover:text-ink focus-visible:shadow-focus">
      <ImageIcon size={22} />
      Add picture
    </button>
  ) : null;
  const words = text.trim() ? (
    <p className="px-3.5 py-2.5 text-[14px] leading-[21px] break-words whitespace-pre-wrap text-body">
      {first ? <span className="font-semibold text-ink">{(channel?.name ?? "").replace(/^@/, "")} </span> : null}
      {text}
    </p>
  ) : null;
  const doing = (
    <div aria-hidden="true" className="flex items-center gap-4 px-3.5 pt-3 pb-1 text-ink">
      <Heart size={20} />
      <Message size={20} />
      <Send size={20} />
      <span className="flex-1" />
      {first ? <Bookmark size={20} /> : null}
    </div>
  );
  return (
    <div className="min-w-0 overflow-hidden rounded-xl bg-card pb-2 shadow-rest">
      <div className="flex min-w-0 items-center gap-2.5 px-3.5 py-3">
        <Avatar label={channel?.name.replace(/^@/, "") ?? "?"} size={34} />
        <span className="min-w-0 flex-1 text-[14px] break-words">
          <span className="block font-semibold text-ink">{channel?.name ?? "Select an account"}</span>
          {at ? <span className="block text-[12px] text-muted tabular-nums">{at}</span> : null}
        </span>
        {channel ? <NetworkLogo id={channel.network} name={channel.network_name} size={20} /> : null}
      </div>
      {first ? picture : words}
      {first ? doing : picture}
      {first ? words : doing}
      {thread
        .filter((t) => t.trim())
        .map((t, n) => (
          <p key={n} className="mx-3.5 border-t border-line-light py-2.5 text-[14px] leading-[21px] break-words whitespace-pre-wrap text-body">
            {t}
          </p>
        ))}
    </div>
  );
}
