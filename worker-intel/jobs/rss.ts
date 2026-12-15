// rss_check on claritia-intel (docs/transactional-newsletter-v4-plan.md K18, docs/v4-kf.md): read one feed with
// If-None-Match and If-Modified-Since, keep its new items (rss_items_add never takes one twice), then make the posts
// rss_take says are due. A post is a draft; with Send automatically it goes 30 minutes after it's made, so the team
// can stop it. A feed that fails counts up; the 10th failure in a row pauses it and emails the owners once.
// A failed read is never retried by the queue: the next check, 15 minutes later, is the retry.

import { call, JobError, type Handler, type Rpc } from "../../src/lib/jobs.ts";
import { compileWithKit, type KitRow } from "../../src/lib/design/email/server.ts";
import { brandOf } from "../../src/lib/brand/workspaceKit.ts";
import type { EmailDoc } from "../../src/lib/design/email/doc.ts";
import { extractLinks } from "../../src/lib/email/track.ts";
import { sendCheck } from "../../src/lib/emails/sendCheck.ts";
import { knownSendError } from "../../src/lib/emails/sendErrors.ts";
import { addWebLink, issueUrl } from "../../src/lib/newsletters/archive.ts";
import { buildRssPost, fetchFeed, FeedError, parseFeed, type FeedForPost, type FetchOpts, type TakenItem } from "../../src/lib/newsletters/rss.ts";
import { mime, validAddress } from "../../src/lib/meetings/emails.ts";
import { isUuid } from "../../src/lib/uuid.ts";
import type { Mailer } from "./meetings.ts";

const MINUTE_MS = 60_000;
const AUTO_SEND_MINUTES = 30;
export const AUTO_SEND_DELAY_MS = AUTO_SEND_MINUTES * MINUTE_MS;
const ERROR_CHARS = 300;
const DUE_PER_ROUND = 500;
const CHECK_ATTEMPTS = 2;

export type RssOpts = FetchOpts & { mailer?: Mailer | null; from?: string; base: string; now?: () => number; log?: (msg: string, extra?: Record<string, unknown>) => void };
type Check = { id: string; workspace_id: string; topic_id: string; url: string; etag: string | null; modified: string | null };
type Checked = { paused_now: boolean; feed?: string; url?: string; error?: string; newsletter?: string; topic_id?: string; to?: string[] };
type TakenFeed = FeedForPost & { workspace_id: string; topic_id: string; slug: string; archive_on: boolean; auto_send: boolean };
type Taken = { feed: TakenFeed; groups: TakenItem[][] } | null;
type SendParts = { user: string | null; list: string | null; slug: string; archive_on: boolean; status: string } | null;
type Kits = { brand_kit_id: string | null; name: string | null; named: boolean | null; kits: KitRow[] } | null;

const fail = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, ERROR_CHARS);

/** The workspace's brand kits, its brand first (loadKits in src/lib/design/email/server.ts, from one rpc). */
export async function workerKits(rpc: Rpc, ws: string): Promise<KitRow[]> {
  const k = await call<Kits>(rpc, "newsletter_kits", { p_ws: ws });
  const team = k?.named === false ? null : k?.name?.trim() || null;
  const list = (k?.kits ?? []).map((x) => ({ ...x, brand_name: x.book_name?.trim() || team }));
  const head = brandOf(list, k?.brand_kit_id);
  return [...(head ? [head] : []), ...list.filter((x) => x !== head)];
}

/** Built the way the publish route builds a post (buildForSend with the subject's checks), or why it can't go. */
async function buildPost(rpc: Rpc, ws: string, doc: EmailDoc, subject: string): Promise<{ html: string; text: string; links: string[]; preheader: string } | { error: string }> {
  const stop = sendCheck(doc, subject).stops[0];
  if (stop) return { error: stop };
  const kits = await workerKits(rpc, ws);
  const built = (() => {
    try {
      return compileWithKit(doc, kits, "draft");
    } catch {
      return null;
    }
  })();
  if (!built) return { error: "This email couldn't be built." };
  const blocked = built.notes.find((n) => n.level === "block");
  if (blocked) return { error: blocked.text };
  return { html: built.html, text: built.text, links: extractLinks(built.html), preheader: doc.settings.preheader ?? "" };
}

/** Send a post made from the feed 30 minutes from now, to the newsletter (or its readers whose tags match). */
async function autoSend(rpc: Rpc, feed: TakenFeed, id: string, made: { subject: string; doc: EmailDoc }, o: RssOpts): Promise<void> {
  const parts = await call<SendParts>(rpc, "rss_send_parts", { p_email: id });
  if (!parts || parts.status !== "draft") return;
  if (!parts.user || !parts.list) return void (await call(rpc, "rss_note", { p_feed: feed.id, p_error: "The post was kept as a draft: nobody to send it as." }));
  const built = await buildPost(rpc, feed.workspace_id, made.doc, made.subject);
  if ("error" in built) return void (await call(rpc, "rss_note", { p_feed: feed.id, p_error: `The post was kept as a draft: ${built.error}` }));
  const at = new Date((o.now ?? Date.now)() + AUTO_SEND_DELAY_MS).toISOString();
  const url = issueUrl(o.base, parts.slug, made.subject, id);
  const html = parts.archive_on ? addWebLink(built.html, url, { comments: true }) : built.html;
  const values = { subject: made.subject, preheader: built.preheader, html, text: built.text, links: built.links, lists: [parts.list], everyone: false, topic_id: feed.topic_id, send_at: at, from_name: null, from_email: null, reply_to: "", spread_hours: null, smart: false, ab: null };
  const sent = await rpc("email_campaign_send", { p_ws: feed.workspace_id, p_user: parts.user, p_email: id, p_values: values });
  if (sent.error) return void (await call(rpc, "rss_note", { p_feed: feed.id, p_error: `The post was kept as a draft: ${knownSendError(sent.error.message) ?? sent.error.message}` }));
  await call(rpc, "post_mark_published", { p_email: id, p_at: at });
}

/** One post from one group of items. Items that can't be built are skipped, so they don't block the rest. */
async function postGroup(rpc: Rpc, feed: TakenFeed, items: TakenItem[], o: RssOpts): Promise<string | null> {
  const ids = items.map((i) => i.id);
  const made = (() => {
    try {
      return buildRssPost(feed, items);
    } catch {
      return null;
    }
  })();
  if (!made) {
    await call(rpc, "rss_items_skip", { p_feed: feed.id, p_items: ids });
    return null;
  }
  const id = await call<string | null>(rpc, "rss_post_make", { p_feed: feed.id, p_items: ids, p_subject: made.subject, p_doc: made.doc });
  if (id && feed.auto_send) await autoSend(rpc, feed, id, made, o);
  return id;
}

/** Make the posts that are due for a feed now. Answers the posts made. */
export async function rssPost(rpc: Rpc, feedId: string, o: RssOpts): Promise<string[]> {
  const taken = await call<Taken>(rpc, "rss_take", { p_feed: feedId });
  if (!taken?.feed) return [];
  const feed = taken.feed;
  const made = await taken.groups.reduce<Promise<(string | null)[]>>(async (acc, g) => [...(await acc), await postGroup(rpc, feed, g, o)], Promise.resolve([]));
  return made.filter((x): x is string => !!x);
}

/** The owners hear once, when the 10th failure pauses the feed. A failed email is logged, never retried. */
async function tellPaused(r: Checked, o: RssOpts): Promise<void> {
  if (!r.paused_now || !o.mailer || !o.from) return;
  const where = `${o.base.replace(/\/$/, "")}/emails/newsletters/${r.topic_id}/grow`;
  const subject = `Your RSS feed was paused`;
  const text = `We couldn't read ${r.url} 10 times in a row, so ${r.newsletter ?? "your newsletter"} stopped checking it.\n\nLast error: ${r.error ?? "unknown"}\n\nTurn it back on in Grow: ${where}`;
  const html = `<p>We couldn't read <b>${esc(r.url ?? "")}</b> 10 times in a row, so ${esc(r.newsletter ?? "your newsletter")} stopped checking it.</p><p>Last error: ${esc(r.error ?? "unknown")}</p><p><a href="${esc(where)}">Turn it back on in Grow</a></p>`;
  const to = (r.to ?? []).filter(validAddress);
  await Promise.all(
    to.map((addr) =>
      o.mailer!.send({ from: o.from!, to: addr, raw: mime({ from: { name: "Claritia", email: o.from! }, to: addr, subject, html, text }), tags: { rss: "paused" } }).catch((e: unknown) => o.log?.("rss pause email failed", { error: fail(e) })),
    ),
  );
}
// Characters HTML gives meaning to: "<b>" matches "<" and ">"; "abc" doesn't.
// https://regex101.com/?regex=%5B%26%3C%3E%22%5D&flags=g&testString=%3Cb%3E%0Aabc
const HTML_CHARS = /[&<>"]/g;
const HTML_ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const esc = (s: string) => s.replace(HTML_CHARS, (c) => HTML_ESC[c] ?? c);

export const rssCheck =
  (rpc: Rpc, o: RssOpts): Handler =>
  async (job) => {
    const feedId = String(job.payload.feed ?? job.key ?? "");
    if (!isUuid(feedId)) throw new JobError("rss_check needs a feed", { retry: false });
    const feed = await call<Check | null>(rpc, "rss_feed_for_check", { p_id: feedId });
    if (!feed) return;
    const read = await fetchFeed(feed.url, { etag: feed.etag, modified: feed.modified }, o).then(
      (r) => ({ ok: true as const, r }),
      (e: unknown) => ({ ok: false as const, error: e instanceof FeedError ? e.message : `The feed couldn't be read (${fail(e)}).` }),
    );
    const parsed = read.ok && read.r.status === "ok" ? parseFeed(read.r.body) : null;
    const notFeed = read.ok && read.r.status === "ok" && !parsed;
    const error = read.ok ? (notFeed ? "That address isn't an RSS or Atom feed." : null) : read.error;
    if (error) {
      await tellPaused(await call<Checked>(rpc, "rss_checked", { p_id: feedId, p_ok: false, p_values: { error } }), o);
      return;
    }
    if (parsed) await call(rpc, "rss_items_add", { p_feed: feedId, p_items: parsed.items });
    const fresh = read.ok && read.r.status === "ok" ? { etag: read.r.etag ?? "", modified: read.r.modified ?? "", title: parsed?.title ?? "" } : {};
    await call(rpc, "rss_checked", { p_id: feedId, p_ok: true, p_values: fresh });
    await rssPost(rpc, feedId, o);
  };

/** Every 15 minutes: an rss_check for each feed that's due (one job per feed; a queued one isn't queued twice). */
export async function queueRssChecks(rpc: Rpc): Promise<number> {
  const due = await call<{ id: string; workspace_id: string }[]>(rpc, "rss_due", { p_limit: DUE_PER_ROUND });
  await Promise.all((due ?? []).map((f) => call(rpc, "enqueue_job", { p_workspace: f.workspace_id, p_kind: "rss_check", p_key: f.id, p_payload: { feed: f.id, lane: "bulk" }, p_delay_s: 0, p_max_attempts: CHECK_ATTEMPTS })));
  return due?.length ?? 0;
}
