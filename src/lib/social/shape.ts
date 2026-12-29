// Social (docs/social-plan.md; accounts from docs/tia-campaigns-plan.md Part 6): the shapes Capybaroar's partner and
// v1 APIs answer, and what the network's return to Social › Accounts says. Data only, so the browser can load it.

import type { Item, ItemStatus } from "../campaigns/shape.ts";

export type Network = { id: string; name: string; kind: "profile" | "page" };
export type Channel = { id: string; network: string; name: string; status: "active" | "reconnect" };
export type PickOption = { id: string; name: string; picture?: string };
export type SocialView = { on: boolean; networks: Network[]; channels: Channel[] };

/** Where the network sends the person back: Social › Accounts, which finishes a pick. */
export const returnUrl = (appUrl: string) => `${appUrl}/social/accounts`;

/** The cookie that remembers which workspace began a sign-in: the network's return names none, and the sign-in's accounts go to that one. */
const BEGAN = "social_ws";
export const beganCookie = (ws: string) => `${BEGAN}=${ws}; Path=/api/social; Max-Age=3600; HttpOnly; Secure; SameSite=Lax`;
/** Whether a sign-in began in another workspace than this one. */
export function beganElsewhere(cookies: string | null, ws: string): boolean {
  const c = (cookies ?? "").split(";").map((x) => x.trim()).find((x) => x.startsWith(`${BEGAN}=`));
  return !!c && c !== `${BEGAN}=${ws}`;
}

/** What the network's return says: connected, a pick to make, or an error with Capybaroar's short reason. */
export function returnOf(q: URLSearchParams): { status: "connected" | "pick" | "error" | "none"; network: string; pick: string; reason: string } {
  const s = q.get("cb_status") ?? "";
  const status = s === "connected" || s === "pick" || s === "error" ? s : "none";
  return { status, network: q.get("network") ?? "", pick: q.get("pick") ?? "", reason: q.get("reason") ?? "" };
}

/** Capybaroar's reason codes, in words. */
export const REASON_TEXT: Record<string, string> = {
  cancelled: "The sign-in was canceled.",
  failed: "The sign-in wasn't completed. Try again.",
  expired: "The sign-in took too long. Try again.",
  used: "That sign-in was already used. Try again.",
  no_accounts: "The network shared no accounts to connect.",
  taken: "That account is already connected to another workspace.",
  plan_limit: "There's no room for more accounts on this plan.",
};

// Posts, from Capybaroar's v1 API with the workspace's brand key ------------------------------------------------------

/** A connected account as the post editor needs it. */
export type PostChannel = {
  id: string;
  network: string;
  network_name: string;
  name: string;
  username: string | null;
  status: "active" | "reconnect";
  character_limit: number;
  needs_media: boolean;
  thread: boolean;
};
export type PostStatus = "draft" | "review" | "scheduled" | "publishing" | "published" | "partial" | "failed" | "deleted";
export type Post = {
  id: string;
  status: PostStatus;
  text: string;
  publish_at: string | null;
  media_ids: string[];
  thread: { text: string; media_ids: string[] }[];
  channels: { channel_id: string; status: string; text: string | null; url: string | null; error: string | null }[];
};
/** What Claritia knows about a post: the campaign it's on and who wrote it (campaign_items, app capybaroar). */
export type PostPiece = { item: string; plan: string; plan_name: string; made_by: "tia" | "person" };
/** A picture or video in the brand's library. `url` is a link that works for about an hour, so it's never kept. */
export type PostMedia = { id: string; name: string; mime: string; alt: string | null; url: string | null };
/** A campaign's piece on a calendar before it's a post: a social idea on Social's, and emails and forms on the campaign's. */
export type Planned = Pick<Item, "id" | "plan_id" | "kind" | "app" | "title" | "channel" | "goes_out" | "status" | "ref" | "made_by"> & { plan_name: string };
/** `media` holds the files these posts use, by id. A post whose file isn't there shows its words. `planned` holds the campaigns' social pieces nobody has written yet. */
export type PostsView = { channels: PostChannel[]; posts: Post[]; planned: Planned[]; pieces: Record<string, PostPiece>; slot: string | null; media: Record<string, PostMedia> };

/** The fields the editor sends. mode: draft keeps it a draft, schedule sends it at publish_at, queue takes the next free slot. */
export type PostInput = {
  text: string;
  channel_ids: string[];
  channel_text: Record<string, string>;
  thread: string[];
  /** The post's pictures and videos. Left out, the post keeps the ones it has. */
  media_ids?: string[];
  publish_at: string | null;
  mode: "draft" | "schedule" | "queue";
  plan_id: string | null;
};

/** The words for each status, as the screens show them. */
export const POST_STATUS_LABEL: Record<PostStatus, string> = {
  draft: "Draft",
  review: "Awaiting approval",
  scheduled: "Scheduled",
  publishing: "Going out",
  published: "Posted",
  partial: "Partly posted",
  failed: "Failed",
  deleted: "Deleted",
};
/** The tabs on Social › Posts, and the statuses each one holds. */
export const POST_TABS = { all: null, drafts: ["draft", "review"], scheduled: ["scheduled", "publishing"], posted: ["published", "partial"], failed: ["failed"] } as const;
export type PostTab = keyof typeof POST_TABS;
export const inTab = (p: Pick<Post, "status">, tab: PostTab) => tab === "all" ? p.status !== "deleted" : (POST_TABS[tab] as readonly string[]).includes(p.status);

/** A campaign piece's status for a post's. `was`: what the piece says now; one already approved stays Ready while its post is a draft. */
export function pieceStatus(s: PostStatus, was = ""): "draft" | "ready" | "scheduled" | "live" | "failed" | "done" {
  if (s === "review") return "ready";
  if (s === "scheduled" || s === "publishing") return "scheduled";
  if (s === "published" || s === "partial") return "live";
  if (s === "failed") return "failed";
  if (s === "deleted") return "done";
  return was === "ready" ? "ready" : "draft";
}

const TITLE_MAX = 120;
/** A post's title in lists: its first line. */
export const postTitle = (text: string) => (text.split("\n").find((l) => l.trim()) ?? "").trim().slice(0, TITLE_MAX) || "Untitled post";

const WEEK_DAYS = 7;
/** Monday 00:00 (this computer's time) of the week holding `d`. */
export function weekStart(d: Date): Date {
  const out = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const back = (out.getDay() + WEEK_DAYS - 1) % WEEK_DAYS;
  out.setDate(out.getDate() - back);
  return out;
}
/** The seven days of the week starting at `start`. */
export const weekDays = (start: Date) => Array.from({ length: WEEK_DAYS }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
/** "2026-12-21" for a local date. */
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** A "YYYY-MM-DD" from the address, or null. */
export function parseDay(v: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v ?? "");
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}
/** The same clock time `n` days on, counted by the calendar, so the day a clock changes is still one day. */
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());

/** The first day of the month `n` months from the one holding `d`. */
export const monthOf = (d: Date, n = 0) => new Date(d.getFullYear(), d.getMonth() + n, 1);
/** Every day a month's page shows: whole weeks from Monday, with the ends of the months around it. */
export function monthDays(d: Date): Date[] {
  const start = weekStart(monthOf(d));
  const after = monthOf(d, 1);
  const weeks = Math.ceil(Math.round((Date.UTC(after.getFullYear(), after.getMonth(), after.getDate()) - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / 86_400_000) / WEEK_DAYS);
  return Array.from({ length: weeks * WEEK_DAYS }, (_, i) => addDays(start, i));
}

/** Posts a person can drag to another time: not out yet, and not going out this minute. */
export const movable = (p: Pick<Post, "status">) => p.status === "draft" || p.status === "review" || p.status === "scheduled";
/** A planned piece as the grids place it. One already set to go out counts as going out, so it can't be dragged: it has its own page for that. */
const AS_POST: Record<ItemStatus, PostStatus> = { idea: "draft", draft: "draft", ready: "review", scheduled: "publishing", live: "published", done: "published", failed: "failed" };
export const asPost = (p: Planned): Post => ({ id: p.id, status: AS_POST[p.status], text: p.title, publish_at: p.goes_out, media_ids: [], thread: [], channels: [] });
/** A post's time on another day, at the same time of day, or at `time` ("18:30"). */
export function timeOn(iso: string | null, day: string, time?: string): string | null {
  const d = parseDay(day);
  if (!d) return null;
  const at = iso ? new Date(iso) : null;
  const [h, m] = time ? time.split(":").map(Number) : [at?.getHours() ?? NOON, at?.getMinutes() ?? 0];
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).toISOString();
}
const NOON = 12;

/** "Tue" → 2, as Date counts days. */
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** A best time ("Tue", 9) on the day `d`, or null when it's another weekday. */
export const bestOn = (d: Date, times: Insights["best_times"]) => times.filter((t) => DAY_NAMES.indexOf(t.weekday.slice(0, 3)) === d.getDay()).map((t) => t.hour);
/** The next time a best time comes round. */
export function nextBest(t: Insights["best_times"][number], now = new Date()): Date | null {
  const w = DAY_NAMES.indexOf(t.weekday.slice(0, 3));
  if (w < 0) return null;
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ((w - now.getDay() + WEEK_DAYS) % WEEK_DAYS), t.hour);
  return at.getTime() > now.getTime() ? at : addDays(at, WEEK_DAYS);
}

/** True for a time still ahead. */
export const isoAhead = (iso: string | null) => !!iso && new Date(iso).getTime() > Date.now();

/** Posts a team can approve in one go: drafts with a time still ahead. */
export const approvable = (posts: Post[], now = Date.now()) => posts.filter((p) => p.status === "draft" && !!p.publish_at && new Date(p.publish_at).getTime() > now);

// Analytics -------------------------------------------------------------------------------------------------------

/** The periods Analytics shows, in days. */
export const INSIGHT_DAYS = [7, 30, 90] as const;
export type Totals = { posts: number; reach: number; engagements: number; engagement_rate: number | null; posts_with_results: number };
export type Insights = {
  days: (typeof INSIGHT_DAYS)[number];
  current: Totals;
  previous: Totals;
  best_times: { weekday: string; hour: number }[];
  top_posts: { id: string; channel_id: string; published_at: string; text: string; url: string | null; engagements: number; engagement_rate: number | null; media: PostMedia | null }[];
  /** Each account's own results over the period. An account the social service couldn't answer for is left out. */
  accounts: { id: string; network: string; network_name: string; name: string; totals: Totals }[];
  /** The posts that went out in the period, oldest first. */
  posted: { id: string; at: string; text: string; media: PostMedia | null }[];
  signups: { total: number; previous: number; by_day: { day: string; n: number }[]; by_source: { source: string; n: number }[] };
};

/** utm_source values that mean a social network, lower case. */
export const SOCIAL_SOURCES: Record<string, string> = {
  linkedin: "LinkedIn",
  "linkedin.com": "LinkedIn",
  lnkd: "LinkedIn",
  x: "X",
  twitter: "X",
  "t.co": "X",
  instagram: "Instagram",
  ig: "Instagram",
  facebook: "Facebook",
  fb: "Facebook",
  threads: "Threads",
  tiktok: "TikTok",
  youtube: "YouTube",
  pinterest: "Pinterest",
};

// Inbox, from Capybaroar's v1 inbox (docs/social-plan.md) ----------------------------------------------------------

export type InboxItem = {
  id: string;
  channel_id: string;
  thread_id: string;
  kind: string;
  author_name: string | null;
  author_handle: string | null;
  author_avatar_url: string | null;
  url: string | null;
  text: string;
  created_at: string;
  from_us: boolean;
  liked: boolean;
};
/** One conversation; `key` is Claritia's own (channel and thread together). */
export type InboxThread = { key: string; channel_id: string; thread_id: string; count: number; open_count: number; last: InboxItem };
export type InboxView = { on: boolean; threads: InboxThread[]; open_count: number; channels: PostChannel[] };
export type InboxThreadView = { post: { text: string | null; url: string | null }; items: InboxItem[] };

// A day and a time as the forms hold them ------------------------------------------------------------------------------

const HALF_HOURS = 48;
const MINUTES_PER_STEP = 30;
const MINUTES_PER_HOUR = 60;
const pad = (n: number) => String(n).padStart(2, "0");
/** Every half hour of the day, "09:30". */
const TIMES = Array.from({ length: HALF_HOURS }, (_, n) => {
  const m = n * MINUTES_PER_STEP;
  const hhmm = `${pad(Math.floor(m / MINUTES_PER_HOUR))}:${pad(m % MINUTES_PER_HOUR)}`;
  return { value: hhmm, label: hhmm };
});
/** The half hours, and this time among them when it isn't one, so a post at 10:47 stays at 10:47. */
export const timesWith = (time: string) => (TIMES.some((t) => t.value === time) ? TIMES : [...TIMES, { value: time, label: time }].sort((a, b) => a.value.localeCompare(b.value)));
/** An ISO time → this computer's day and time. */
export function localParts(iso: string | null): { day: string; time: string } {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return { day: "", time: "09:00" };
  return { day: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}
/** A day and a time on this computer's clock → an ISO time, or null. */
export function isoOf(day: string, time: string): string | null {
  if (!day) return null;
  const d = new Date(`${day}T${time}`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
