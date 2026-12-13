// Publishing a post (docs/newsletter-v3-plan.md, Publish): who gets it by email (everyone, paid readers or nobody, web
// only), who can read it on the site, who can comment, and when. What the publish API reads from a request, checked.

import { isUuid } from "../uuid.ts";

export type Audience = "everyone" | "paid" | "web";
export type WebRead = "everyone" | "paid";
export type CommentsMode = "everyone" | "paid" | "off";
export type PublishAsk = { topic: string; email: string; audience: Audience; webRead: WebRead; comments: CommentsMode; at: string | null; fromName: string; fromEmail: string };

const AUDIENCES: Audience[] = ["everyone", "paid", "web"];
const WEB_READS: WebRead[] = ["everyone", "paid"];
const COMMENTS: CommentsMode[] = ["everyone", "paid", "off"];
const LATE_MS = 60_000;
const DAY_MS = 86_400_000;
const YEAR_DAYS = 366;
const MAX_AHEAD_MS = YEAR_DAYS * DAY_MS;
const NAME_MAX = 80;
const ADDRESS_MAX = 254;

const one = <T extends string>(v: unknown, list: T[], d: T): T => list.find((x) => x === v) ?? d;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** The ask in a request body, or the words to show when it can't go. `now` is for tests. */
export function readPublish(b: Record<string, unknown>, now = Date.now()): PublishAsk | { error: string } {
  const topic = typeof b.topicId === "string" && isUuid(b.topicId) ? b.topicId : "";
  const email = typeof b.emailId === "string" && isUuid(b.emailId) ? b.emailId : "";
  if (!topic || !email) return { error: "Post not found." };
  const audience = one(b.audience, AUDIENCES, "everyone");
  const at = typeof b.sendAt === "string" && b.sendAt && !Number.isNaN(Date.parse(b.sendAt)) ? new Date(b.sendAt).toISOString() : null;
  if (at && Date.parse(at) < now - LATE_MS) return { error: "Pick a time in the future." };
  if (at && Date.parse(at) > now + MAX_AHEAD_MS) return { error: "Pick a time within a year." };
  if (at && audience === "web") return { error: "Web-only posts go live now." };
  return {
    topic,
    email,
    audience,
    webRead: one(b.webRead, WEB_READS, "everyone"),
    comments: one(b.comments, COMMENTS, "everyone"),
    at,
    fromName: text(b.fromName, NAME_MAX),
    fromEmail: text(b.fromEmail, ADDRESS_MAX),
  };
}

/** The list a post is emailed to: the newsletter's own, or its paid readers'. Web-only posts go to no one. */
export function sendList(audience: Audience, lists: { free: string | null; paid: string | null }): string | null {
  if (audience === "web") return null;
  return audience === "paid" ? lists.paid : lists.free;
}
