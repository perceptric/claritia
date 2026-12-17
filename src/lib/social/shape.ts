// Social (docs/social-plan.md; accounts from docs/tia-campaigns-plan.md Part 6): the shapes Capybaroar's partner and
// v1 APIs answer, and what the network's return to Social › Accounts says. Data only, so the browser can load it.

export type Network = { id: string; name: string; kind: "profile" | "page" };
export type Channel = { id: string; network: string; name: string; status: "active" | "reconnect" };
export type PickOption = { id: string; name: string; picture?: string };
export type SocialView = { on: boolean; networks: Network[]; channels: Channel[] };

/** Where the network sends the person back: Social › Accounts, which finishes a pick. */
export const returnUrl = (appUrl: string) => `${appUrl}/social/accounts`;

/** What the network's return says: connected, a pick to make, or an error with Capybaroar's short reason. */
export function returnOf(q: URLSearchParams): { status: "connected" | "pick" | "error" | "none"; network: string; pick: string; reason: string } {
  const s = q.get("cb_status") ?? "";
  const status = s === "connected" || s === "pick" || s === "error" ? s : "none";
  return { status, network: q.get("network") ?? "", pick: q.get("pick") ?? "", reason: q.get("reason") ?? "" };
}

/** Capybaroar's reason codes, in words. */
export const REASON_TEXT: Record<string, string> = {
  cancelled: "The sign-in was canceled.",
  failed: "The network didn't finish the sign-in. Try again.",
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
export type PostsView = { channels: PostChannel[]; posts: Post[]; pieces: Record<string, PostPiece>; slot: string | null };

/** The fields the editor sends. mode: draft keeps it a draft, schedule sends it at publish_at, queue takes the next free slot. */
export type PostInput = {
  text: string;
  channel_ids: string[];
  channel_text: Record<string, string>;
  thread: string[];
  publish_at: string | null;
  mode: "draft" | "schedule" | "queue";
  plan_id: string | null;
};

/** The words for each status, as the screens show them. */
export const POST_STATUS_LABEL: Record<PostStatus, string> = {
  draft: "Draft",
  review: "Waiting for OK",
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

/** A campaign piece's status for a post's. */
export function pieceStatus(s: PostStatus): "draft" | "ready" | "scheduled" | "live" | "failed" | "done" {
  if (s === "review") return "ready";
  if (s === "scheduled" || s === "publishing") return "scheduled";
  if (s === "published" || s === "partial") return "live";
  if (s === "failed") return "failed";
  if (s === "deleted") return "done";
  return "draft";
}

const TITLE_MAX = 120;
/** A post's title in lists: its first line. */
export const postTitle = (text: string) => (text.split("\n").find((l) => l.trim()) ?? "").trim().slice(0, TITLE_MAX) || "Untitled post";

const DAY_MS = 86_400_000;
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
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY_MS);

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
  top_posts: { id: string; channel_id: string; published_at: string; text: string; url: string | null; engagements: number; engagement_rate: number | null }[];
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
