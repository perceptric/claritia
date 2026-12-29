import "server-only";

// Social's pages (docs/social-plan.md) read and change posts in Capybaroar's v1 API with the workspace's brand key,
// on the server only: the key never reaches the browser. Which posts Tia wrote and which campaign each is on comes
// from Claritia's own campaign_items (app capybaroar, ref = the post's id).

import type { SupabaseClient } from "@supabase/supabase-js";
import { suiteBase } from "../agent/suite.ts";
import { movable, postTitle, pieceStatus, SOCIAL_SOURCES, type Insights, type InboxThread, type InboxThreadView, type InboxView, type Planned, type Post, type PostChannel, type PostInput, type PostMedia, type PostPiece, type PostsView } from "./shape.ts";
import { dbError, UserError } from "../errors.ts";
import { approvalOf, mustBeApproved } from "./approval.ts";
import { forget, once } from "./once.ts";
import { brandOf } from "./partner.ts";

type Fetcher = typeof fetch;
const TIMEOUT_MS = 20_000;
const HTTP_NO_CONTENT = 204;
const HTTP_NOT_FOUND = 404;
const MAX_TEXT = 20_000;
const MAX_CHANNELS = 20;
const MAX_THREAD = 20;
const DAY_MS = 86_400_000;
/** The next free slot is looked for this far ahead. */
const SLOTS_MS = 180 * DAY_MS;
/** Pieces one campaign holds (campaign_limits in 216). */
const MAX_PIECES = 300;
/** Capybaroar lists at most 92 days of posts in one call, so a longer time is read in parts of 90. */
const SPAN_MS = 90 * DAY_MS;
/** Fills read for sign-ups from social; more than this in 180 days is counted up to it. */
const FILL_CAP = 50_000;
/**
 * Capybaroar's ids: letters, digits, dashes and underscores, 1 to 200 of them. Matches "post_8f2K-1", rejects "../x".
 * https://regex101.com/?regex=%5E%5BA-Za-z0-9_-%5D%7B1%2C200%7D%24&testString=post_8f2K-1%0A..%2Fx
 */
const SAFE_ID = /^[A-Za-z0-9_-]{1,200}$/;
/**
 * A Claritia campaign's id, a uuid. Matches "3f1c9a52-6b1e-4d2a-9e7f-0a1b2c3d4e5f", rejects "campaign-1".
 * https://regex101.com/?regex=%5E%5B0-9a-f-%5D%7B36%7D%24&flags=i&testString=3f1c9a52-6b1e-4d2a-9e7f-0a1b2c3d4e5f%0Acampaign-1
 */
const PLAN_ID = /^[0-9a-f-]{36}$/i;
/** Most posts one Approve, Delete or undo takes. */
const MANY_MAX = 100;
/** Pictures and videos one post holds. */
const MAX_MEDIA = 35;
/** Accounts Analytics asks about one by one. */
const ACCOUNTS_MAX = 10;
const ALT_MAX = 500;
/** Sign-ups are read for this period and the one before it. */
const PERIODS = 2;
/** "2026-12-21T…" → "2026-12-21". */
const DAY_CHARS = 10;
/** Longest thread id the inbox takes. */
const THREAD_ID_MAX = 300;
export const safeId = (v: unknown): v is string => typeof v === "string" && SAFE_ID.test(v);

export type BrandCaller = <T>(path: string, init?: { method?: string; body?: unknown }) => Promise<T>;

/** A v1 call with this key. Capybaroar's errors ({ error: { message } }) come back as a UserError with its words. */
export function v1Caller(key: string, o: { fetcher?: Fetcher; base?: string } = {}): BrandCaller {
  return async <T>(path: string, init: { method?: string; body?: unknown } = {}) => {
    const res = await (o.fetcher ?? fetch)(`${o.base ?? suiteBase("capybaroar")}/api/v1${path}`, {
      method: init.method ?? "GET",
      headers: { authorization: `Bearer ${key}`, ...(init.body === undefined ? {} : { "content-type": "application/json" }) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === HTTP_NO_CONTENT) return undefined as T;
    const json = (await res.json().catch(() => null)) as { error?: { message?: string } | string } | null;
    if (!res.ok) {
      const msg = typeof json?.error === "string" ? json.error : json?.error?.message;
      throw new SocialError(msg || `The social service answered ${res.status}.`, res.status);
    }
    return json as T;
  };
}

/** An error from the social service, with its HTTP status (404: that endpoint or record isn't there). */
export class SocialError extends UserError {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** The workspace's caller, or null when no account was ever connected (no brand yet). */
export async function brandCaller(db: SupabaseClient, ws: string, o: { fetcher?: Fetcher; base?: string } = {}): Promise<BrandCaller | null> {
  const b = await brandOf(db, ws);
  return b ? v1Caller(b.key, o) : null;
}

const CHANNEL_KEYS = ["id", "network", "network_name", "name", "username", "status", "character_limit", "needs_media", "thread"] as const;
const channelOf = (c: Record<string, unknown>): PostChannel => Object.fromEntries(CHANNEL_KEYS.map((k) => [k, c[k] ?? null])) as PostChannel;
const postOf = (p: Post & Record<string, unknown>): Post => ({
  id: p.id,
  status: p.status,
  text: p.text ?? "",
  publish_at: p.publish_at ?? null,
  media_ids: p.media_ids ?? [],
  thread: p.thread ?? [],
  channels: (p.channels ?? []).map((c) => ({ channel_id: c.channel_id, status: c.status, text: c.text ?? null, url: c.url ?? null, error: c.error ?? null })),
});

export async function channels(call: BrandCaller): Promise<PostChannel[]> {
  const r = await call<{ channels: Record<string, unknown>[] }>("/channels");
  return (r.channels ?? []).map(channelOf);
}

type PieceRow = { id: string; plan_id: string; ref: string; made_by: "tia" | "person"; goes_out: string | null; status: string; approver: string | null; approved_at: string | null; campaign_plans: { name: string } | { name: string }[] | null };
const planName = (r: Pick<PieceRow, "campaign_plans">) => (Array.isArray(r.campaign_plans) ? r.campaign_plans[0] : r.campaign_plans)?.name ?? "";
const pieceOf = (r: PieceRow): PostPiece => ({ item: r.id, plan: r.plan_id, plan_name: planName(r), made_by: r.made_by });
async function pieceRows(db: SupabaseClient, ws: string, refs: string[]): Promise<PieceRow[]> {
  if (!refs.length) return [];
  const { data, error } = await db.from("campaign_items").select("id, plan_id, ref, made_by, goes_out, status, approver, approved_at, campaign_plans(name)").eq("workspace_id", ws).eq("app", "capybaroar").in("ref", refs);
  if (error) throw dbError(error);
  return (data ?? []) as unknown as PieceRow[];
}
/** The campaign piece of each post id (campaign_items with app capybaroar). */
export const piecesOf = async (db: SupabaseClient, ws: string, refs: string[]): Promise<Record<string, PostPiece>> => Object.fromEntries((await pieceRows(db, ws, refs)).map((r) => [r.ref, pieceOf(r)]));

/** The pieces whose post moved or went out since the campaign last heard, with what to save on each. */
export function behind(rows: Pick<PieceRow, "id" | "ref" | "goes_out" | "status">[], posts: Pick<Post, "id" | "status" | "publish_at">[]): { id: string; status: string; goes_out: string | null }[] {
  const by = new Map(posts.map((p) => [p.id, p]));
  return rows.flatMap((r) => {
    const p = by.get(r.ref);
    if (!p) return [];
    const now = { id: r.id, status: pieceStatus(p.status, r.status), goes_out: p.publish_at ?? r.goes_out };
    const same = now.status === r.status && (now.goes_out ? Date.parse(now.goes_out) : 0) === (r.goes_out ? Date.parse(r.goes_out) : 0);
    return same ? [] : [now];
  });
}
/** Saves them. A post goes out on its own, so its piece catches up when the posts are read; one that can't is left for next time. */
async function catchUp(db: SupabaseClient, ws: string, rows: PieceRow[], posts: Post[]): Promise<void> {
  await Promise.all(behind(rows, posts).map(async ({ id, ...fields }) => db.from("campaign_items").update(fields).eq("id", id).eq("workspace_id", ws)));
}

/** The campaigns' social pieces with a date in this time that aren't posts yet, so Social shows what's coming. */
async function plannedIn(db: SupabaseClient, ws: string, from: Date, to: Date): Promise<Planned[]> {
  const { data, error } = await db
    .from("campaign_items")
    .select("id, plan_id, kind, app, title, channel, goes_out, status, ref, made_by, campaign_plans!inner(name, is_template)")
    .eq("workspace_id", ws)
    .eq("app", "capybaroar")
    .eq("ref", "")
    .eq("campaign_plans.is_template", false)
    .gte("goes_out", from.toISOString())
    .lt("goes_out", to.toISOString());
  if (error) throw dbError(error);
  return ((data ?? []) as unknown as (Omit<Planned, "plan_name"> & Pick<PieceRow, "campaign_plans">)[]).map(({ campaign_plans, ...i }) => ({ ...i, plan_name: planName({ campaign_plans }) }));
}

const mediaOf = (m: Record<string, unknown>): PostMedia => ({ id: String(m.id), name: String(m.name ?? ""), mime: String(m.mime ?? ""), alt: (m.alt as string | null) ?? null, url: (m.preview_url as string | null) ?? null });

/** The brand's library, newest first: its latest 200 pictures and videos. */
export async function mediaList(call: BrandCaller): Promise<PostMedia[]> {
  const r = await call<{ media: Record<string, unknown>[] }>("/media");
  return (r.media ?? []).map(mediaOf);
}

/** The files these posts use. Pictures are extra: when the library doesn't answer, the posts still show. */
async function mediaFor(call: BrandCaller, posts: Post[]): Promise<Record<string, PostMedia>> {
  const used = new Set(posts.flatMap((p) => p.media_ids));
  if (!used.size) return {};
  const all = await mediaList(call).catch(() => []);
  return Object.fromEntries(all.filter((m) => used.has(m.id)).map((m) => [m.id, m]));
}

/** Adds a picture from a public https link (Claritia's own upload) to the library. */
export async function addMedia(call: BrandCaller, raw: { url?: unknown; alt?: unknown }): Promise<PostMedia> {
  if (typeof raw.url !== "string" || !URL.canParse(raw.url) || new URL(raw.url).protocol !== "https:") throw new UserError("Select an image.");
  const alt = typeof raw.alt === "string" && raw.alt.trim() ? raw.alt.trim().slice(0, ALT_MAX) : undefined;
  return mediaOf((await call<{ media: Record<string, unknown> }>("/media", { method: "POST", body: { url: raw.url, ...(alt ? { alt } : {}) } })).media);
}

/** Every post between from and to, read in parts of at most SPAN_MS; one on the edge of two parts counts once. */
async function postsBetween(call: BrandCaller, from: Date, to: Date): Promise<Post[]> {
  const parts = Array.from({ length: Math.ceil((to.getTime() - from.getTime()) / SPAN_MS) }, (_, i) => {
    const start = from.getTime() + i * SPAN_MS;
    return { from: new Date(start).toISOString(), to: new Date(Math.min(start + SPAN_MS, to.getTime())).toISOString() };
  });
  const got = await Promise.all(parts.map((p) => call<{ posts: (Post & Record<string, unknown>)[] }>(`/posts?from=${encodeURIComponent(p.from)}&to=${encodeURIComponent(p.to)}`)));
  return [...new Map(got.flatMap((r) => (r.posts ?? []).map(postOf)).map((p) => [p.id, p])).values()];
}

/** Posts between from and to, the accounts, each post's campaign piece and the next free slot. */
export async function postsView(db: SupabaseClient, ws: string, call: BrandCaller, from: Date, to: Date): Promise<PostsView> {
  const [chs, posts, slot] = await Promise.all([channels(call), postsBetween(call, from, to), call<{ publish_at: string | null }>("/queue").catch(() => ({ publish_at: null }))]);
  const [rows, planned, media] = await Promise.all([pieceRows(db, ws, posts.map((p) => p.id)), plannedIn(db, ws, from, to), mediaFor(call, posts)]);
  await catchUp(db, ws, rows, posts);
  return { channels: chs, posts, planned, pieces: Object.fromEntries(rows.map((r) => [r.ref, pieceOf(r)])), slot: slot.publish_at ?? null, media };
}

export async function onePost(db: SupabaseClient, ws: string, call: BrandCaller, id: string): Promise<{ post: Post; channels: PostChannel[]; piece: PostPiece | null; media: Record<string, PostMedia> }> {
  if (!safeId(id)) throw new UserError("That post isn't there.");
  const [p, chs] = await Promise.all([call<{ post: Post & Record<string, unknown> }>(`/posts/${id}`), channels(call)]);
  const post = postOf(p.post);
  const [pieces, media] = await Promise.all([piecesOf(db, ws, [id]), mediaFor(call, [post])]);
  return { post, channels: chs, piece: pieces[id] ?? null, media };
}

/** The editor's fields, checked: words, accounts, a thread, a time. */
export function cleanInput(raw: unknown): PostInput {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const text = typeof b.text === "string" ? b.text.slice(0, MAX_TEXT) : "";
  const ids = Array.isArray(b.channel_ids) ? [...new Set(b.channel_ids.filter(safeId))].slice(0, MAX_CHANNELS) : [];
  const given = b.channel_text && typeof b.channel_text === "object" ? Object.entries(b.channel_text as Record<string, unknown>) : [];
  const ct = Object.fromEntries(given.filter((e): e is [string, string] => ids.includes(e[0]) && typeof e[1] === "string" && !!e[1].trim() && e[1] !== text).map(([k, v]) => [k, v.slice(0, MAX_TEXT)]));
  const thread = Array.isArray(b.thread) ? b.thread.filter((t): t is string => typeof t === "string" && !!t.trim()).map((t) => t.slice(0, MAX_TEXT)).slice(0, MAX_THREAD) : [];
  const at = typeof b.publish_at === "string" && !Number.isNaN(new Date(b.publish_at).getTime()) ? new Date(b.publish_at).toISOString() : null;
  const mode = b.mode === "schedule" || b.mode === "queue" ? b.mode : "draft";
  const plan = typeof b.plan_id === "string" && PLAN_ID.test(b.plan_id) ? b.plan_id : null;
  const media = Array.isArray(b.media_ids) ? [...new Set(b.media_ids.filter(safeId))].slice(0, MAX_MEDIA) : undefined;
  if (!text.trim() && !media?.length) throw new UserError("Write the post first.");
  if (!ids.length) throw new UserError("Select at least one account to post as.");
  if (mode !== "queue" && !at) throw new UserError("Select a publish time.");
  if (mode === "schedule" && at && new Date(at).getTime() <= Date.now()) throw new UserError("Select a time that hasn't passed.");
  return { text, channel_ids: ids, channel_text: ct, thread, ...(media ? { media_ids: media } : {}), publish_at: mode === "queue" ? null : at, mode, plan_id: plan };
}

/** The thread as the editor sends it, each post keeping the pictures it has: found by its words, or by its place when none was added or removed. */
const threadOf = (texts: string[], was: Post["thread"]) =>
  texts.map((text, n) => {
    const media = (was.find((t) => t.text === text) ?? (was.length === texts.length ? was[n] : undefined))?.media_ids ?? [];
    return media.length ? { text, media_ids: media } : { text };
  });
const bodyOf = (i: PostInput, was: Post["thread"] = []) => ({
  text: i.text,
  channel_ids: i.channel_ids,
  channel_text: i.channel_text,
  thread: threadOf(i.thread, was),
  ...(i.media_ids ? { media_ids: i.media_ids } : {}),
  mode: i.mode,
  ...(i.mode === "queue" ? {} : { publish_at: i.publish_at }),
});

/** Whether these words, accounts and pictures are the ones the post has now. */
function sameWords(i: PostInput, was: Post): boolean {
  const key = (text: string, thread: string[], channels: [string, string][], media: string[]) => JSON.stringify([text, thread, channels.sort(([a], [b]) => a.localeCompare(b)), media]);
  return key(i.text, i.thread, i.channel_ids.map((id) => [id, i.channel_text[id] ?? i.text]), i.media_ids ?? was.media_ids) === key(was.text, was.thread.map((t) => t.text), was.channels.map((c) => [c.channel_id, c.text || was.text]), was.media_ids);
}

/** The campaign must be there, with room for one more piece, before the post is made. */
async function checkPlan(db: SupabaseClient, ws: string, planId: string | null): Promise<void> {
  if (!planId) return;
  const { data, error } = await db.from("campaign_plans").select("id").eq("id", planId).eq("workspace_id", ws).maybeSingle();
  if (error) throw dbError(error);
  if (!data) throw new UserError("That campaign isn't in this workspace.");
  const { count } = await db.from("campaign_items").select("id", { count: "exact", head: true }).eq("plan_id", planId);
  if ((count ?? 0) >= MAX_PIECES) throw new UserError(`Up to ${MAX_PIECES} pieces in a campaign.`);
}

/**
 * Keeps the campaign piece in step with its post: its title, time and status. made_by stays who wrote it. An approved
 * piece keeps its title, since a new one takes the approval away; `reworded` takes it away on purpose.
 */
async function syncPiece(db: SupabaseClient, ws: string, post: Post, planId: string | null, reworded = false) {
  const piece = (await pieceRows(db, ws, [post.id]))[0];
  const fields = { goes_out: post.publish_at, status: pieceStatus(post.status), updated_at: new Date().toISOString() };
  const title = postTitle(post.text);
  if (piece) {
    const words = reworded ? { title, approved_at: null, approved_by: null } : piece.approver && piece.approved_at ? {} : { title };
    const { error } = await db.from("campaign_items").update({ ...fields, ...words }).eq("id", piece.id).eq("workspace_id", ws);
    if (error) throw dbError(error);
    return;
  }
  if (!planId) return;
  const { count } = await db.from("campaign_items").select("id", { count: "exact", head: true }).eq("plan_id", planId);
  const { error } = await db.from("campaign_items").insert({ ...fields, title, plan_id: planId, workspace_id: ws, kind: "social", app: "capybaroar", ref: post.id, channel: "", made_by: "person", position: count ?? 0 });
  if (error) throw dbError(error);
}
/** syncPiece for a post the social service has already saved: when only the campaign's side fails, the post isn't said to have failed. */
async function keepPiece(...a: Parameters<typeof syncPiece>): Promise<Saved> {
  try {
    await syncPiece(...a);
    return a[2];
  } catch (e) {
    console.error("[social] a campaign piece wasn't saved", e);
    return a[3] ? { ...a[2], note: "The post is saved, but it couldn't be added to the campaign." } : a[2];
  }
}
/** A post as saved, with a line to show when its campaign couldn't be. */
export type Saved = Post & { note?: string };

type OnePost = { post: Post & Record<string, unknown> };
const allPosts = async (call: BrandCaller, at: string | null) => {
  const day = at ? Date.parse(at) : Date.now();
  return (await postsBetween(call, new Date(day - DAY_MS), new Date(day + (at ? DAY_MS : SLOTS_MS)))).filter((p) => p.status !== "deleted");
};

/** Makes the post once: `request_id` is the editor's own, and joins a try whose answer was lost to the next one. */
export async function createPost(db: SupabaseClient, ws: string, call: BrandCaller, raw: unknown): Promise<Saved> {
  const i = cleanInput(raw);
  await checkPlan(db, ws, i.plan_id);
  let made: Post | null = null;
  const { ref } = await once(db, ws, {
    id: (raw as { request_id?: unknown }).request_id,
    text: i.text,
    at: i.publish_at,
    look: (at) => allPosts(call, at),
    make: async () => {
      made = postOf((await call<OnePost>("/posts", { method: "POST", body: bodyOf(i) })).post);
      return made.id;
    },
  });
  if (made) return keepPiece(db, ws, made, i.plan_id);
  // An earlier try made it. What changed since is saved on that post.
  const post = await readPost(call, ref);
  const same = sameWords(i, post) && (i.mode === "draft" || post.status !== "draft") && (!i.publish_at || !post.publish_at || Date.parse(i.publish_at) === Date.parse(post.publish_at));
  if (same) return keepPiece(db, ws, post, i.plan_id);
  if (!movable(post)) throw new UserError("This post already went out.");
  return updatePost(db, ws, call, ref, raw);
}

export async function updatePost(db: SupabaseClient, ws: string, call: BrandCaller, id: string, raw: unknown): Promise<Saved> {
  if (!safeId(id)) throw new UserError("That post isn't there.");
  const i = cleanInput(raw);
  const approval = await approvalOf(db, ws, id);
  if (!approval) await checkPlan(db, ws, i.plan_id);
  const was = i.thread.length || approval?.approver ? await readPost(call, id) : null;
  // The approver said yes to other words.
  const reworded = !!approval?.approver && !sameWords(i, was!);
  if (i.mode !== "draft") mustBeApproved(reworded ? { ...approval!, approved_at: null } : approval);
  const r = await call<OnePost>(`/posts/${id}`, { method: "PATCH", body: bodyOf(i, was?.thread) });
  return keepPiece(db, ws, postOf(r.post), i.plan_id, reworded);
}

export type Many = { done: string[]; failed: { id: string; error: string }[] };

/** Runs `one` on each picked post, one at a time so a long list doesn't flood the social service, and says which failed. */
async function each(ids: unknown, pick: string, fail: string, one: (id: string) => Promise<void>): Promise<Many> {
  const list = Array.isArray(ids) ? [...new Set(ids.filter(safeId))].slice(0, MANY_MAX) : [];
  if (!list.length) throw new UserError(pick);
  const done: string[] = [];
  const failed: Many["failed"] = [];
  await list.reduce(async (before, id) => {
    await before;
    try {
      await one(id);
      done.push(id);
    } catch (e) {
      failed.push({ id, error: e instanceof UserError ? e.message : fail });
    }
  }, Promise.resolve());
  return { done, failed };
}

const readPost = async (call: BrandCaller, id: string) => postOf((await call<OnePost>(`/posts/${id}`)).post);
/** Changes only these fields of a post, and keeps its campaign piece in step. */
async function patchPost(db: SupabaseClient, ws: string, call: BrandCaller, id: string, body: Record<string, unknown>): Promise<Post> {
  if (body.mode !== "draft") mustBeApproved(await approvalOf(db, ws, id));
  return keepPiece(db, ws, postOf((await call<OnePost>(`/posts/${id}`, { method: "PATCH", body })).post), null);
}

/** Approve drafts: each goes out at its own time, or at the next free slot when that time has passed. */
export async function approvePosts(db: SupabaseClient, ws: string, call: BrandCaller, ids: unknown): Promise<Many> {
  return each(ids, "Select the posts to approve.", "It couldn't be approved.", async (id) => {
    const now = await readPost(call, id);
    if (now.status !== "draft" && now.status !== "review") throw new UserError("It isn't a draft anymore.");
    const ahead = !!now.publish_at && new Date(now.publish_at).getTime() > Date.now();
    await patchPost(db, ws, call, id, ahead ? { mode: "schedule", publish_at: now.publish_at } : { mode: "queue" });
  });
}

/** Back to drafts, for Undo after Approve. A post that already went out stays out. */
export async function draftPosts(db: SupabaseClient, ws: string, call: BrandCaller, ids: unknown): Promise<Many> {
  return each(ids, "Select the posts to move to drafts.", "It couldn't be moved to drafts.", async (id) => {
    const now = await readPost(call, id);
    if (now.status !== "scheduled" && now.status !== "review") throw new UserError("It isn't scheduled anymore.");
    await patchPost(db, ws, call, id, { mode: "draft", publish_at: now.publish_at });
  });
}

/** Moves a post that hasn't gone out to another time. Only a scheduled post stays scheduled: moving a draft, or one waiting for review, never approves it. */
export async function movePost(db: SupabaseClient, ws: string, call: BrandCaller, id: string, atRaw: unknown): Promise<Post> {
  if (!safeId(id)) throw new UserError("That post isn't there.");
  const at = typeof atRaw === "string" ? new Date(atRaw) : null;
  if (!at || Number.isNaN(at.getTime())) throw new UserError("Select a publish time.");
  if (at.getTime() <= Date.now()) throw new UserError("Select a time that hasn't passed.");
  const now = await readPost(call, id);
  if (!movable(now)) throw new UserError("This post already went out.");
  return patchPost(db, ws, call, id, { mode: now.status === "scheduled" ? "schedule" : "draft", publish_at: at.toISOString() });
}

export async function removePost(db: SupabaseClient, ws: string, call: BrandCaller, id: string): Promise<void> {
  if (!safeId(id)) throw new UserError("That post isn't there.");
  await call(`/posts/${id}`, { method: "DELETE" });
  const { error } = await db.from("campaign_items").delete().eq("workspace_id", ws).eq("app", "capybaroar").eq("ref", id);
  if (error) throw dbError(error);
}
export const removePosts = (db: SupabaseClient, ws: string, call: BrandCaller, ids: unknown): Promise<Many> => each(ids, "Select the posts to delete.", "It couldn't be deleted.", (id) => removePost(db, ws, call, id));

export async function retryPost(db: SupabaseClient, ws: string, call: BrandCaller, id: string): Promise<Post> {
  if (!safeId(id)) throw new UserError("That post isn't there.");
  // Read first: a retry whose answer was lost may be going out already.
  const now = await readPost(call, id);
  if (now.status !== "failed" && now.status !== "partial") throw new UserError("This post didn't fail, or it's going out again already.");
  mustBeApproved(await approvalOf(db, ws, id));
  return keepPiece(db, ws, postOf((await call<OnePost>(`/posts/${id}/retry`, { method: "POST", body: {} })).post), null);
}

// Analytics -------------------------------------------------------------------------------------------------------

type ApiAnalytics = Pick<Insights, "current" | "previous" | "best_times"> & { top_posts: Omit<Insights["top_posts"][number], "media">[] };
const analyticsOf = (call: BrandCaller, q: string) => call<{ analytics: ApiAnalytics }>(`/analytics?${q}`).then((r) => r.analytics);
/** Only the best times to post, for the Calendar. */
export const bestTimes = async (call: BrandCaller | null, days: Insights["days"]): Promise<Insights["best_times"]> => (call ? ((await analyticsOf(call, `days=${days}`)).best_times ?? []) : []);
/** Statuses of a post that went out. */
const OUT: Post["status"][] = ["published", "partial"];

/** Sign-ups from social: form fills whose utm_source names a social network, this period and the one before. */
export async function socialSignups(db: SupabaseClient, ws: string, days: number, now = Date.now()): Promise<Insights["signups"]> {
  const since = new Date(now - PERIODS * days * DAY_MS);
  const cut = now - days * DAY_MS;
  const { data, error } = await db
    .from("submissions")
    .select("created_at, src:hidden->>utm_source")
    .eq("workspace_id", ws)
    .eq("spam", false)
    .eq("test", false)
    .gte("created_at", since.toISOString())
    .not("hidden->>utm_source", "is", null)
    .limit(FILL_CAP);
  if (error) throw dbError(error);
  return countSignups((data ?? []) as { created_at: string; src: string | null }[], cut);
}

/** The counting behind socialSignups, apart so it can be tested: by day (UTC) and by network, this period only. */
export function countSignups(rows: { created_at: string; src: string | null }[], cut: number): Insights["signups"] {
  const social = rows.map((r) => ({ net: SOCIAL_SOURCES[(r.src ?? "").trim().toLowerCase()], t: new Date(r.created_at).getTime() })).filter((r): r is { net: string; t: number } => !!r.net && !Number.isNaN(r.t));
  const now = social.filter((r) => r.t >= cut);
  const tally = (keys: string[]) => keys.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<string, number>());
  const byDay = tally(now.map((r) => new Date(r.t).toISOString().slice(0, DAY_CHARS)));
  const bySource = tally(now.map((r) => r.net));
  return {
    total: now.length,
    previous: social.length - now.length,
    by_day: [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([day, n]) => ({ day, n })),
    by_source: [...bySource].sort((a, b) => b[1] - a[1]).map(([source, n]) => ({ source, n })),
  };
}

/** Each account's own results. One the social service can't answer for is left out, not shown as zero. */
async function accountResults(call: BrandCaller, days: number): Promise<Insights["accounts"]> {
  const list = (await channels(call)).slice(0, ACCOUNTS_MAX);
  const got = await Promise.all(list.map((c) => analyticsOf(call, `days=${days}&channel_id=${encodeURIComponent(c.id)}`).then((a) => ({ id: c.id, network: c.network, network_name: c.network_name, name: c.name, totals: a.current })).catch(() => null)));
  return got.filter((a) => a !== null).sort((a, b) => b.totals.reach - a.totals.reach);
}

export async function insights(db: SupabaseClient, ws: string, call: BrandCaller | null, days: Insights["days"], now = Date.now()): Promise<Insights> {
  const empty = { posts: 0, reach: 0, engagements: 0, engagement_rate: null, posts_with_results: 0 };
  // The numbers are the page; accounts and posts beside them may be missing without taking it down.
  const [a, signups, accounts, posts] = await Promise.all([
    call ? analyticsOf(call, `days=${days}`) : null,
    socialSignups(db, ws, days, now),
    call ? accountResults(call, days).catch(() => []) : [],
    call ? postsBetween(call, new Date(now - days * DAY_MS), new Date(now)).catch(() => []) : [],
  ]);
  const out = posts.filter((p) => OUT.includes(p.status) && p.publish_at).sort((x, y) => x.publish_at!.localeCompare(y.publish_at!));
  const media = call ? await mediaFor(call, out) : {};
  const picture = new Map(out.map((p) => [p.id, p.media_ids.map((m) => media[m]).find(Boolean) ?? null]));
  return {
    days,
    current: a?.current ?? empty,
    previous: a?.previous ?? empty,
    best_times: a?.best_times ?? [],
    top_posts: (a?.top_posts ?? []).map((t) => ({ ...t, media: picture.get(t.id) ?? null })),
    accounts,
    posted: out.map((p) => ({ id: p.id, at: p.publish_at!, text: p.text, media: picture.get(p.id) ?? null })),
    signups,
  };
}

// Inbox (new in Capybaroar's v1, docs/social-plan.md) -------------------------------------------------------------

/** The inbox, or on: false while the social service doesn't have it yet. */
export async function inboxView(call: BrandCaller, status: "open" | "done"): Promise<InboxView> {
  try {
    const [r, chs] = await Promise.all([call<{ threads: Omit<InboxThread, "key">[]; open_count: number }>(`/inbox?status=${status}`), channels(call)]);
    const threads = (r.threads ?? []).map((t) => ({ ...t, key: `${t.channel_id}:${t.thread_id}` }));
    return { on: true, threads, open_count: r.open_count ?? 0, channels: chs };
  } catch (e) {
    if (e instanceof SocialError && e.status === HTTP_NOT_FOUND) return { on: false, threads: [], open_count: 0, channels: [] };
    throw e;
  }
}

export async function inboxThread(call: BrandCaller, channelId: string, threadId: string): Promise<InboxThreadView> {
  if (!safeId(channelId) || typeof threadId !== "string" || !threadId || threadId.length > THREAD_ID_MAX) throw new UserError("That conversation isn't there.");
  return call<InboxThreadView>(`/inbox/thread?channel_id=${encodeURIComponent(channelId)}&thread_id=${encodeURIComponent(threadId)}`);
}

/** Sends a public reply once. `request_id` stays the same until the browser hears it went out. */
async function reply(db: SupabaseClient, ws: string, call: BrandCaller, a: Record<string, unknown>, text: string): Promise<unknown> {
  let out: unknown = { ok: true };
  const { earlier } = await once(db, ws, {
    id: a.request_id,
    text,
    at: null,
    look: async () => {
      if (!a.channel_id) return [];
      const { items } = await inboxThread(call, a.channel_id as string, a.thread_id as string);
      return items.filter((i) => i.from_us);
    },
    make: async () => {
      out = await call(`/inbox/items/${a.item}/reply`, { method: "POST", body: { text } });
      // A page instead of an answer (a proxy's, say) doesn't mean it was sent.
      if (out === null) throw new Error("The social service sent no answer.");
      return "sent";
    },
  });
  if (earlier !== null && earlier !== text) {
    await forget(db, ws, a.request_id);
    throw new UserError("Your earlier reply was already sent. Send again to add this one.");
  }
  return out;
}

export async function inboxAct(db: SupabaseClient, ws: string, call: BrandCaller, a: Record<string, unknown>): Promise<unknown> {
  const item = a.item;
  if (a.action === "reply") {
    const text = typeof a.text === "string" ? a.text.trim() : "";
    if (!safeId(item)) throw new UserError("That comment isn't there.");
    if (!text) throw new UserError("Write the reply first.");
    return reply(db, ws, call, a, text.slice(0, MAX_TEXT));
  }
  if (a.action === "suggest") {
    if (!safeId(item)) throw new UserError("That comment isn't there.");
    return call(`/inbox/items/${item}/suggest`, { method: "POST", body: {} });
  }
  if (a.action === "like") {
    if (!safeId(item)) throw new UserError("That comment isn't there.");
    return call(`/inbox/items/${item}/like`, { method: "POST", body: { on: a.on !== false } });
  }
  if (a.action === "status") {
    if (!safeId(a.channel_id) || typeof a.thread_id !== "string" || !a.thread_id) throw new UserError("That conversation isn't there.");
    return call("/inbox/status", { method: "POST", body: { channel_id: a.channel_id, thread_id: a.thread_id, status: a.status === "open" ? "open" : "done" } });
  }
  throw new UserError("Unknown action.");
}
