// What the newsletter's screens share (docs/newsletter-v3-plan.md): types of what the RPCs return, query keys, words.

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
  web_read: "everyone" | "paid";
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
