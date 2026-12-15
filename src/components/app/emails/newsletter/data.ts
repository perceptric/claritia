// What the newsletter's screens share (docs/newsletter-v3-plan.md): types of what the RPCs return, query keys, words.

import type { ReaderStatus } from "@/lib/newsletters/readers";
import type { NewsletterTab } from "@/lib/nav";

export type PostState = "draft" | "scheduled" | "published";
export type Audience = "everyone" | "paid" | "web";
export type PostRow = {
  id: string;
  name: string;
  subject: string;
  preheader: string;
  updated_at: string;
  state: PostState;
  at: string | null;
  audience: Audience;
  web_read: "everyone" | "subscribers" | "paid";
  comments: "everyone" | "paid" | "off";
  hidden: boolean;
  views: number;
  sent: number;
  opened: number;
  likes: number;
  comments_n: number;
  joined: number;
};
export type HomeNumbers = {
  subscribers: number;
  gained_30: number;
  lost_30: number;
  views_30: number;
  views_prev: number;
  sent_90: number;
  opened_90: number;
  paid: number;
  monthly_cents: number;
  currency: string;
  steps: { domain: boolean; signup: boolean; welcome: boolean; recommend: boolean; paid: boolean };
};
export type CommentRow = {
  id: string;
  email_id: string;
  post: string;
  body: string;
  at: string;
  hidden: boolean;
  team: boolean;
  parent_id: string | null;
  contact_id: string | null;
  who: string;
  email: string | null;
  replied: boolean;
};

export const postsKey = (topic: string) => `publication_posts:${topic}`;
export const homeKey = (topic: string) => `publication_home:${topic}`;
export const commentsKey = (topic: string) => `publication_comments:${topic}`;

export const TAB_LABEL: Partial<Record<NewsletterTab, string>> = {
  home: "Home",
  posts: "Posts",
  subscribers: "Subscribers",
  stats: "Stats",
  grow: "Grow",
  website: "Website",
  settings: "Settings",
};
export const MENU: NewsletterTab[] = ["home", "posts", "subscribers", "stats", "grow", "website", "settings"];

const CENTS = 100;
const CENT_DIGITS = 2;
export const money = (cents: number, currency = "usd") =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
    maximumFractionDigits: cents % CENTS ? CENT_DIGITS : 0,
  }).format(cents / CENTS);

/** The change from one period to the one before, as "+12%" or "-3%", or null when there's nothing to compare. */
export function change(now: number, before: number): string | null {
  if (!before) return null;
  const PERCENT = 100;
  const d = Math.round(((now - before) / before) * PERCENT);
  return `${d > 0 ? "+" : ""}${d}%`;
}

export const postTitle = (p: { subject: string; name: string }) => p.subject.trim() || "Untitled";

export function dayWords(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function whenWords(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}, ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
}

const NOON = 12;
const EVENING = 18;
const MIDNIGHT = 24;
const GREETINGS: { before: number; words: string }[] = [
  { before: NOON, words: "Good morning" },
  { before: EVENING, words: "Good afternoon" },
  { before: MIDNIGHT, words: "Good evening" },
];
export const greeting = (now = new Date()) =>
  (GREETINGS.find((g) => now.getHours() < g.before) ?? GREETINGS[GREETINGS.length - 1]).words;

/** Where a subscriber came from, in words. */
export const SOURCE_WORDS: Record<string, string> = {
  archive: "Website",
  embed: "Signup form",
  api: "API",
  form: "Forms",
  import: "Import",
  manual: "Added by hand",
  earlier: "Before tracking",
  preferences: "Preference page",
  post: "A post",
  referral: "Referral",
  recommendation: "Recommendation",
};
export const sourceWords = (s: string | null | undefined) => (s ? (SOURCE_WORDS[s] ?? s) : "");

export type CameFrom = { source: string; at: string; post: string | null; referrer: string | null; via: string | null } | null;
export type SubscriberRow = { contact_id: string; email: string; name: string | null; joined: string; engagement: number | null; paid: boolean; plan: string | null; came_from: CameFrom };
export type SubscriberFilter = "all" | "paid" | "engaged" | "quiet";
export const subscribersKey = (topic: string, q: string, filter: string, limit: number) => `publication_subscribers:${topic}:${filter}:${limit}:${q}`;

// v4 readers (K7, K8): status, stars and the cold readers card (publication_readers, publication_cold, 201).
export type ReaderRow = { contact_id: string; email: string; name: string | null; joined: string; status: ReaderStatus; stars: number | null; paid: boolean; plan: string | null; came_from: CameFrom };
export type ReaderSort = "joined" | "stars_desc" | "stars_asc";
export type ColdInfo = { cold_days: number; skip_cold: boolean; cold: number; waiting: number; winning_back: number; workflow: string | null; workflow_status: string | null };
export const readersKey = (topic: string, parts: (string | number)[]) => `publication_readers:${topic}:${parts.join(":")}`;
export const coldKey = (topic: string) => `publication_cold:${topic}`;
export const starCountsKey = (topic: string) => `publication_star_counts:${topic}`;
export type TagRow = { id: string; name: string; count?: number };
export const tagsKey = (ws: string) => `audience_tags:${ws}`;
export const segmentsKey = (ws: string) => `audience_segments:${ws}`;

/** "Referral from Ana", "A post: Why we moved", "Recommendation from Field Notes" or the source alone. */
export function cameFromWords(c: CameFrom): string {
  if (!c) return "";
  const base = sourceWords(c.source);
  const more = c.referrer ?? c.via ?? c.post;
  const joiner = c.post && !c.referrer && !c.via ? ": " : " from ";
  return more ? `${base}${joiner}${more}` : base;
}
