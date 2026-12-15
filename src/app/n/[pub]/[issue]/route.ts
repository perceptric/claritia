import { serviceClient } from "@/lib/serviceClient";
import { linkBase } from "@/lib/email/render";
import { looksLikeScanner } from "@/lib/email/track";
import { issuePage, issueUrl, notePage, PAGE_HEADERS, type PublicPub } from "@/lib/newsletters/archive";
import { issueKey } from "@/lib/newsletters/paths";
import { lockedHtml, postFoot, postHead, POST_STYLE, teaserOf, type MorePost, type PostIssue } from "@/lib/newsletters/postPage";
import { formKey } from "@/lib/newsletters/reader";
import { cleanCode, currentReader, MOVED, NOT_FOUND, noteFor, paidOn } from "@/lib/newsletters/readerRoutes";
import { postWebFor } from "@/lib/newsletters/postWeb";
import { needsWebPass, playsVideo, VIDEO_CSP, WEB_STYLE } from "@/lib/newsletters/webBlocks";

// One post as a web page (docs/newsletter-plan.md N2, docs/newsletter-v3-plan.md Public pages). A draft, a hidden or
// scheduled post, or a newsletter with its site off is a 404. An old address (the title changed) moves to the current
// one. Under the post: Like, Share and comments for signed-in readers; a paid post shows its opening and the cut to
// anyone not paying. The page differs per reader, so nothing caches it.

const notFound = () => new Response(notePage("Not found", "This post isn't here."), { status: NOT_FOUND, headers: { ...PAGE_HEADERS, "Cache-Control": "no-store" } });
type Found = { publication: PublicPub & { topic_id: string; byline?: string | null }; issue: PostIssue; more: MorePost[] };

export async function GET(request: Request, { params }: { params: Promise<{ pub: string; issue: string }> }) {
  const { pub, issue } = await params;
  const key = issueKey(issue);
  const db = serviceClient();
  if (!key || !db) return notFound();
  const { data } = await db.rpc("newsletter_issue_public", { p_slug: pub, p_issue: key });
  const found = data as Found | null;
  if (!found) return notFound();
  const base = linkBase();
  const { publication: p, issue: post } = found;
  const url = issueUrl(base, p.slug, post.subject, post.id);
  const asked = new URL(request.url);
  if (new URL(url).pathname !== asked.pathname) return Response.redirect(`${url}${asked.search}`, MOVED);

  const signed = await currentReader(db, p.slug, request);
  const reader = signed?.reader ?? null;
  const [liked, paid] = await Promise.all([
    reader ? db.from("post_likes").select("email_id").eq("email_id", post.id).eq("contact_id", reader.contact_id).maybeSingle().then((r) => !!r.data) : false,
    paidOn(db, p.topic_id),
  ]);
  if (!looksLikeScanner(request.method, request.headers.get("user-agent"))) await db.rpc("post_view", { p_email: post.id });

  const locked = post.web_read === "paid" && !reader?.paid;
  const doc = locked ? (await db.from("emails").select("doc").eq("id", post.id).maybeSingle()).data : null;
  const foot = postFoot(base, p, post, {
    reader,
    liked,
    key: signed ? formKey(signed.session) : "",
    locked,
    more: found.more,
    ref: cleanCode(asked.searchParams.get("ref")),
    note: noteFor(asked.searchParams.get("n")),
    paidOn: paid,
  });
  // Blocks that differ on the web (a poll, a video, a countdown) and Show to for this reader (docs/v4-kb.md).
  const web = !locked && needsWebPass(post.html) ? await postWebFor(db, { base, slug: p.slug, topic: p.topic_id, postUrl: url, formKey: signed ? formKey(signed.session) : "", contact: reader?.contact_id ?? null }, post) : undefined;
  const html = locked ? lockedHtml(teaserOf((doc as { doc: unknown } | null)?.doc)) : web;
  const robots: Record<string, string> = p.noindex ? { "X-Robots-Tag": "noindex" } : {};
  const video: Record<string, string> = web && playsVideo(web) ? { "Content-Security-Policy": VIDEO_CSP } : {};
  return new Response(issuePage(base, p, post, { foot, head: `${POST_STYLE}${web ? WEB_STYLE : ""}`, html, top: postHead(p, post) }), { headers: { ...PAGE_HEADERS, ...robots, ...video, "Cache-Control": "private, no-store" } });
}
