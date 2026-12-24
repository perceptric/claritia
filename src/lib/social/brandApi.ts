import "server-only";

// Social's pages (docs/social-plan.md) read and change posts in Capybaroar's v1 API with the workspace's brand key,
// on the server only: the key never reaches the browser. Which posts Tia wrote and which campaign each is on comes
// from Claritia's own campaign_items (app capybaroar, ref = the post's id).

import type { SupabaseClient } from "@supabase/supabase-js";
import { suiteBase } from "../agent/suite.ts";
import { postTitle, pieceStatus, SOCIAL_SOURCES, type Insights, type InboxThread, type InboxThreadView, type InboxView, type Post, type PostChannel, type PostInput, type PostPiece, type PostsView } from "./shape.ts";
import { dbError, UserError } from "../errors.ts";
import { brandOf } from "./partner.ts";

type Fetcher = typeof fetch;
const TIMEOUT_MS = 20_000;
const HTTP_NO_CONTENT = 204;
const HTTP_NOT_FOUND = 404;
const MAX_TEXT = 20_000;
const MAX_CHANNELS = 20;
const MAX_THREAD = 20;
const DAY_MS = 86_400_000;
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
/** Most posts one Approve takes. */
const APPROVE_MAX = 100;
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

/** The campaign piece of each post id (campaign_items with app capybaroar). */
export async function piecesOf(db: SupabaseClient, ws: string, refs: string[]): Promise<Record<string, PostPiece>> {
  if (!refs.length) return {};
  const { data, error } = await db.from("campaign_items").select("id, plan_id, ref, made_by, campaign_plans(name)").eq("workspace_id", ws).eq("app", "capybaroar").in("ref", refs);
  if (error) throw dbError(error);
  const rows = (data ?? []) as unknown as { id: string; plan_id: string; ref: string; made_by: "tia" | "person"; campaign_plans: { name: string } | { name: string }[] | null }[];
  return Object.fromEntries(
    rows.map((r) => {
      const plan = Array.isArray(r.campaign_plans) ? r.campaign_plans[0] : r.campaign_plans;
      return [r.ref, { item: r.id, plan: r.plan_id, plan_name: plan?.name ?? "", made_by: r.made_by }];
    }),
  );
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
  return { channels: chs, posts, pieces: await piecesOf(db, ws, posts.map((p) => p.id)), slot: slot.publish_at ?? null };
}

export async function onePost(db: SupabaseClient, ws: string, call: BrandCaller, id: string): Promise<{ post: Post; channels: PostChannel[]; piece: PostPiece | null }> {
  if (!safeId(id)) throw new UserError("That post isn't there.");
  const [p, chs] = await Promise.all([call<{ post: Post & Record<string, unknown> }>(`/posts/${id}`), channels(call)]);
  const pieces = await piecesOf(db, ws, [id]);
  return { post: postOf(p.post), channels: chs, piece: pieces[id] ?? null };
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
  if (!text.trim()) throw new UserError("Write the post first.");
  if (!ids.length) throw new UserError("Select at least one account to post as.");
  if (mode !== "queue" && !at) throw new UserError("Select a publish time.");
  if (mode === "schedule" && at && new Date(at).getTime() <= Date.now()) throw new UserError("Select a time that hasn't passed.");
  return { text, channel_ids: ids, channel_text: ct, thread, publish_at: mode === "queue" ? null : at, mode, plan_id: plan };
}

const bodyOf = (i: PostInput) => ({
  text: i.text,
  channel_ids: i.channel_ids,
  channel_text: i.channel_text,
  thread: i.thread.map((t) => ({ text: t })),
  mode: i.mode,
  ...(i.mode === "queue" ? {} : { publish_at: i.publish_at }),
});

/** Keeps the campaign piece in step with its post: its title, time and status. made_by stays who wrote it. */
async function syncPiece(db: SupabaseClient, ws: string, post: Post, planId: string | null) {
  const piece = (await piecesOf(db, ws, [post.id]))[post.id];
  const fields = { title: postTitle(post.text), goes_out: post.publish_at, status: pieceStatus(post.status), updated_at: new Date().toISOString() };
  if (piece) {
    const { error } = await db.from("campaign_items").update(fields).eq("id", piece.item).eq("workspace_id", ws);
    if (error) throw dbError(error);
    return;
  }
  if (!planId) return;
  const { data: plan, error: pe } = await db.from("campaign_plans").select("id").eq("id", planId).eq("workspace_id", ws).maybeSingle();
  if (pe) throw dbError(pe);
  if (!plan) throw new UserError("That campaign isn't in this workspace.");
  const { count } = await db.from("campaign_items").select("id", { count: "exact", head: true }).eq("plan_id", planId);
  const { error } = await db.from("campaign_items").insert({ ...fields, plan_id: planId, workspace_id: ws, kind: "social", app: "capybaroar", ref: post.id, channel: "", made_by: "person", position: count ?? 0 });
  if (error) throw dbError(error);
}

/** When the free trial has ended, new posts stop until a plan is picked (plan_open in 225). Before 225 nothing stops. */
export const TRIAL_ENDED = "Your free trial has ended. Select a plan in Settings › Billing to post again.";
export async function mayPost(db: Pick<SupabaseClient, "rpc">, ws: string): Promise<void> {
  const { data, error } = await db.rpc("plan_open", { p_ws: ws });
  if (!error && data === false) throw new UserError(TRIAL_ENDED);
}

export async function createPost(db: SupabaseClient, ws: string, call: BrandCaller, raw: unknown): Promise<Post> {
  await mayPost(db, ws);
  const i = cleanInput(raw);
  const r = await call<{ post: Post & Record<string, unknown> }>("/posts", { method: "POST", body: bodyOf(i) });
  const post = postOf(r.post);
  await syncPiece(db, ws, post, i.plan_id);
  return post;
}

export async function updatePost(db: SupabaseClient, ws: string, call: BrandCaller, id: string, raw: unknown): Promise<Post> {
  if (!safeId(id)) throw new UserError("That post isn't there.");
  const i = cleanInput(raw);
  const r = await call<{ post: Post & Record<string, unknown> }>(`/posts/${id}`, { method: "PATCH", body: bodyOf(i) });
  const post = postOf(r.post);
  await syncPiece(db, ws, post, i.plan_id);
  return post;
}

/** Approve drafts: each goes out at its own time, or at the next free slot when that time has passed. */
export async function approvePosts(db: SupabaseClient, ws: string, call: BrandCaller, ids: unknown): Promise<{ done: string[]; failed: { id: string; error: string }[] }> {
  const list = Array.isArray(ids) ? [...new Set(ids.filter(safeId))].slice(0, APPROVE_MAX) : [];
  if (!list.length) throw new UserError("Select the posts to approve.");
  await mayPost(db, ws);
  const done: string[] = [];
  const failed: { id: string; error: string }[] = [];
  // One at a time, so a long list doesn't flood the social service.
  await list.reduce(async (before, id) => {
    await before;
    try {
      const now = postOf((await call<{ post: Post & Record<string, unknown> }>(`/posts/${id}`)).post);
      if (now.status !== "draft" && now.status !== "review") throw new UserError("It isn't a draft anymore.");
      const ahead = !!now.publish_at && new Date(now.publish_at).getTime() > Date.now();
      const r = await call<{ post: Post & Record<string, unknown> }>(`/posts/${id}`, { method: "PATCH", body: ahead ? { mode: "schedule", publish_at: now.publish_at } : { mode: "queue" } });
      await syncPiece(db, ws, postOf(r.post), null);
      done.push(id);
    } catch (e) {
      failed.push({ id, error: e instanceof UserError ? e.message : "It couldn't be approved." });
    }
  }, Promise.resolve());
  return { done, failed };
}

export async function removePost(db: SupabaseClient, ws: string, call: BrandCaller, id: string): Promise<void> {
  if (!safeId(id)) throw new UserError("That post isn't there.");
  await call(`/posts/${id}`, { method: "DELETE" });
  const { error } = await db.from("campaign_items").delete().eq("workspace_id", ws).eq("app", "capybaroar").eq("ref", id);
  if (error) throw dbError(error);
}

export async function retryPost(db: SupabaseClient, ws: string, call: BrandCaller, id: string): Promise<Post> {
  if (!safeId(id)) throw new UserError("That post isn't there.");
  await mayPost(db, ws);
  const r = await call<{ post: Post & Record<string, unknown> }>(`/posts/${id}/retry`, { method: "POST", body: {} });
  const post = postOf(r.post);
  await syncPiece(db, ws, post, null);
  return post;
}

// Analytics -------------------------------------------------------------------------------------------------------

type ApiAnalytics = Omit<Insights, "days" | "signups">;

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

export async function insights(db: SupabaseClient, ws: string, call: BrandCaller | null, days: Insights["days"]): Promise<Insights> {
  const empty = { posts: 0, reach: 0, engagements: 0, engagement_rate: null, posts_with_results: 0 };
  const [a, signups] = await Promise.all([
    call ? call<{ analytics: ApiAnalytics }>(`/analytics?days=${days}`).then((r) => r.analytics) : Promise.resolve(null),
    socialSignups(db, ws, days),
  ]);
  return { days, current: a?.current ?? empty, previous: a?.previous ?? empty, best_times: a?.best_times ?? [], top_posts: a?.top_posts ?? [], signups };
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

export async function inboxAct(call: BrandCaller, a: Record<string, unknown>): Promise<unknown> {
  const item = a.item;
  if (a.action === "reply") {
    const text = typeof a.text === "string" ? a.text.trim() : "";
    if (!safeId(item)) throw new UserError("That comment isn't there.");
    if (!text) throw new UserError("Write the reply first.");
    return call(`/inbox/items/${item}/reply`, { method: "POST", body: { text: text.slice(0, MAX_TEXT) } });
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
