// A campaign's pieces as the screens show them: which network each is for, its name without that said twice, and its
// real date and status from the post or email it became. Social's calendar shows the same pieces (docs/social-plan.md).
// Data only, so the browser, the server and the tests can load it.

import { addDays, dayKey, parseDay, pieceStatus, weekStart, type Post } from "../social/shape.ts";
import { KIND_LABEL, type Item, type ItemKind, type ItemStatus, type Plan } from "./shape.ts";

/** The networks a title or a channel can name, as people write them. */
const NETWORKS: Record<string, string> = { linkedin: "LinkedIn", x: "X", twitter: "X", instagram: "Instagram", facebook: "Facebook", threads: "Threads", tiktok: "TikTok", youtube: "YouTube", pinterest: "Pinterest", bluesky: "Bluesky", mastodon: "Mastodon", reddit: "Reddit" };
/** What a campaign can go out on: email, then the networks. */
export const CHANNELS = ["email", ...Object.keys(NETWORKS).filter((n) => n !== "twitter")];
export const channelName = (id: string) => (id === "email" ? "Email" : (NETWORKS[id] ?? id));
const idOf = (word: string) => {
  const w = word.trim().toLowerCase();
  return w === "twitter" ? "x" : w in NETWORKS ? w : "";
};
// "LinkedIn: A title", "X thread: A title" → the network, what kind of post, then the title.
// https://regex101.com/?regex=%5E(%5Ba-z%5D%2B)(%3F%3A%20(post%7Cthread%7Creel%7Cstory%7Cvideo%7Ccarousel))%3F%3A%5Cs%2B(%3F%3D%5CS)&flags=i&testString=X%20thread%3A%20Why%20now
const PREFIX = /^([a-z]+)(?: (post|thread|reel|story|video|carousel))?:\s+(?=\S)/i;

type Named = Pick<Item, "kind" | "title" | "channel">;
const prefixOf = (i: Named) => {
  const m = i.kind === "social" ? PREFIX.exec(i.title) : null;
  const network = m ? idOf(m[1]!) : "";
  return m && network ? { network, what: m[2]?.toLowerCase() ?? "", length: m[0].length } : null;
};
/** "LinkedIn" or "email", as people typed it, as one of CHANNELS; anything else stays as it is. */
export const channelId = (word: string) => (word.trim().toLowerCase() === "email" ? "email" : idOf(word) || word.trim());
/** The network a social piece is for, or "" when nothing says. */
export const networkOf = (i: Named) => (i.kind === "social" ? idOf(i.channel) || (prefixOf(i)?.network ?? "") : "");
/** Its name, without the network its logo already shows. */
export const pieceName = (i: Named) => i.title.slice(prefixOf(i)?.length ?? 0);
/** What it is: "X thread", "LinkedIn post", "Email". */
export function pieceKind(i: Named): string {
  const network = networkOf(i);
  return network ? `${NETWORKS[network]} ${prefixOf(i)?.what || "post"}` : KIND_LABEL[i.kind];
}

/** A piece that is a post in Social by now. */
export const isSocialPost = (i: Pick<Item, "app" | "ref">) => i.app === "capybaroar" && !!i.ref;
/** Pieces whose date is only a plan: nothing goes out by itself on that day yet, so changing it changes nothing else. */
const PLANNED: ItemStatus[] = ["idea", "draft", "ready"];
export const planned = (i: Pick<Item, "status">) => PLANNED.includes(i.status);

/** Made here, so nothing is written until the piece has its draft. */
const MADE_HERE: ItemKind[] = ["email", "form", "page"];
/** A piece nobody has written yet: an idea, or one on the plan as a draft with no draft behind it. */
export const unwritten = (i: Pick<Item, "kind" | "app" | "ref" | "status">) => i.status === "idea" || (i.status === "draft" && !i.ref && i.app === "claritia" && MADE_HERE.includes(i.kind));

export type EmailTime = { id: string; status: string; send_at: string | null };
const EMAIL_STATUS: Record<string, ItemStatus> = { scheduled: "scheduled", sending: "live", sent: "done" };
/** The pieces with the date and status of the real post or email behind each: what goes out is never shown wrong. `networks` is
 * each account's network, for a post whose piece doesn't name one. */
export function livePieces<T extends Pick<Item, "kind" | "app" | "ref" | "status" | "goes_out" | "title" | "channel">>(items: T[], posts: Pick<Post, "id" | "status" | "publish_at" | "channels">[], emails: EmailTime[], networks = new Map<string, string>()): T[] {
  const post = new Map(posts.map((p) => [p.id, p]));
  const email = new Map(emails.map((e) => [e.id, e]));
  return items.map((i) => {
    const p = isSocialPost(i) ? post.get(i.ref) : undefined;
    if (p) return { ...i, status: pieceStatus(p.status, i.status), goes_out: p.publish_at ?? i.goes_out, channel: networkOf(i) ? i.channel : (networks.get(p.channels[0]?.channel_id ?? "") ?? "") };
    const e = i.kind === "email" && i.app === "claritia" ? email.get(i.ref) : undefined;
    const status = e && EMAIL_STATUS[e.status];
    return status ? { ...i, status, goes_out: e.send_at ?? i.goes_out } : i;
  });
}

/** Soonest first, and what has no date last. */
export const byDate = (a: Pick<Item, "goes_out" | "position">, b: Pick<Item, "goes_out" | "position">) => (a.goes_out ? Date.parse(a.goes_out) : Number.MAX_VALUE) - (b.goes_out ? Date.parse(b.goes_out) : Number.MAX_VALUE) || a.position - b.position;

/** The most weeks the calendar shows at once as one campaign. */
const MAX_WEEKS = 6;
const WEEK_DAYS = 7;
const DAY_MS = 86_400_000;
/** The first and last day of the campaign or its pieces, whichever reaches further. */
function planDays(plan: Pick<Plan, "starts_on" | "ends_on">, items: Pick<Item, "goes_out">[]): { first: Date; last: Date } | null {
  const days = [plan.starts_on, plan.ends_on, ...items.map((i) => i.goes_out && dayKey(new Date(i.goes_out)))].filter((d): d is string => !!d).sort();
  const first = parseDay(days[0]);
  const last = parseDay(days.at(-1));
  return first && last ? { first, last } : null;
}
/** The campaign's own weeks, from its first day or piece to its last; empty when that is longer than a month's page. */
export function planWeeks(plan: Pick<Plan, "starts_on" | "ends_on">, items: Pick<Item, "goes_out">[]): Date[] {
  const days = planDays(plan, items);
  if (!days) return [];
  const start = weekStart(days.first);
  const n = Array.from({ length: MAX_WEEKS }, (_, w) => w + 1).find((w) => addDays(start, w * WEEK_DAYS) > days.last);
  return n ? Array.from({ length: n * WEEK_DAYS }, (_, d) => addDays(start, d)) : [];
}
/** The day the calendar opens on: the next piece still to come, else the campaign's first day, else today. */
export function openDay(plan: Pick<Plan, "starts_on">, items: Pick<Item, "goes_out">[], now = new Date()): Date {
  const next = items.map((i) => i.goes_out).filter((t): t is string => !!t && new Date(t) >= now).sort()[0];
  return next ? new Date(next) : (parseDay(plan.starts_on) ?? now);
}
/** The most days of posts one read takes: whole weeks inside the 120 days of src/app/api/social/posts. */
const READ_DAYS = 119;
/** How far back to look for a post whose piece has no date saved yet. */
const LOOK_BACK_DAYS = 28;
/** The time to read Social's posts for, so every tab knows what each of the campaign's posts did. */
export function readSpan(plan: Pick<Plan, "starts_on" | "ends_on">, items: Pick<Item, "app" | "ref" | "goes_out">[]): { from: Date; to: Date } {
  const days = planDays(plan, items);
  if (items.some((i) => isSocialPost(i) && !i.goes_out)) {
    const back = addDays(new Date(), -LOOK_BACK_DAYS);
    const from = weekStart(days && days.first < back ? days.first : back);
    return { from, to: addDays(from, READ_DAYS) };
  }
  const from = weekStart(days?.first ?? new Date());
  // Counted in whole days, so a week with a clock change is still a week.
  const weeks = days ? Math.ceil(Math.round((addDays(days.last, 1).getTime() - from.getTime()) / DAY_MS) / WEEK_DAYS) : 1;
  return { from, to: addDays(from, Math.min(READ_DAYS, weeks * WEEK_DAYS)) };
}

/** Where a piece opens: its own page in Claritia, or its editor here for social posts and Arrowsterr. */
export function pieceTarget(i: Pick<Item, "id" | "plan_id" | "app" | "ref" | "kind">): { route: "emails" | "forms" | "pages" | "campaigns" | "social"; id: string } | null {
  // A social post opens in Social's editor (docs/social-plan.md); one not made yet keeps the piece editor.
  if (isSocialPost(i)) return { route: "social", id: `post/${i.ref}` };
  if (i.app !== "claritia") return { route: "campaigns", id: `${i.plan_id}/piece/${i.id}` };
  if (!i.ref) return null;
  if (i.kind === "email") return { route: "emails", id: `campaigns/${i.ref}` };
  if (i.kind === "form") return { route: "forms", id: i.ref };
  if (i.kind === "page") return { route: "pages", id: i.ref };
  return null;
}
