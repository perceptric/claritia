import { readEmailDoc } from "@/lib/design/email/doc";
import { buildForSend } from "@/lib/emails/server";
import { knownSendError } from "@/lib/emails/sendErrors";
import { notReady, sendReady } from "@/lib/email/ready";
import { linkBase } from "@/lib/email/render";
import { addWebLink, issueUrl } from "@/lib/newsletters/archive";
import { readPublish, sendList } from "@/lib/newsletters/publish";
import { knownPostError, readLocalTime, readPostTest } from "@/lib/newsletters/postTest";
import { readReaderFilter } from "@/lib/newsletters/readers";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { bad, fail } from "@/lib/http";

// Publish a post (docs/newsletter-v3-plan.md, Publish): POST { topicId, emailId, audience, webRead, comments, sendAt,
// fromName, fromEmail } answers { at, url, queued? }. Any member of the newsletter's workspace. The post's settings
// save first (post_settings_save, as the member). A web-only post is built and goes live now without a send
// (post_publish_web). An emailed one goes through email_campaign_send to the newsletter's list, or to its paid
// readers' list, with the newsletter's topic so people who left it are skipped; it shows on the site from its send time.
// K4 and K6 (docs/v4-kc.md): `test` ({ kind, minutes, subjects | contentEmail }) and `localTime` ("2026-12-20T09:00")
// go to post_send, which wraps email_campaign_send; a content test's version B is built from its copy (emails.ab_of).
// An optional filter { tags, segments, stars_min, stars_max } narrows who gets it (v4 K9): newsletter_post_send drops
// the rest in the same transaction, and skips cold readers when the newsletter is set to.

const NOT_FOUND = 404;
const SERVER = 500;
const FILTER_ERRORS = ["Check who gets it", "A tag or segment was deleted. Pick again.", "Check the stars", "Nobody matches who you picked"];
const filterError = (msg: string) => FILTER_ERRORS.find((e) => msg.includes(e));

type Pub = { workspace_id: string; slug: string; list_id: string | null; archive_on: boolean };

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const ask = readPublish(body);
  if ("error" in ask) return bad(ask.error);
  const test = readPostTest(body.test);
  if (test && "error" in test) return bad(test.error);
  const localTime = readLocalTime(body.localTime);
  if (body.localTime && !localTime) return bad("Pick a day and a time.");
  const filter = readReaderFilter(body.filter);
  if ("error" in filter) return bad(filter.error);
  // Read through the person's own client: no row means not their newsletter.
  const pub = await auth.sb.from("publications").select("workspace_id, slug, list_id, archive_on").eq("topic_id", ask.topic).maybeSingle();
  if (pub.error || !pub.data) return bad("Newsletter not found.", NOT_FOUND);
  const p = pub.data as Pub;
  const ws = p.workspace_id;
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", SERVER);
  const row = await db.from("emails").select("id, subject, preheader, doc, status, topic_id").eq("id", ask.email).eq("workspace_id", ws).eq("kind", "broadcast").maybeSingle();
  if (row.error) return fail(row.error, SERVER);
  if (!row.data || row.data.topic_id !== ask.topic) return bad("Post not found.", NOT_FOUND);
  if (row.data.status !== "draft") return bad("This post is already out.");
  const subject = String(row.data.subject ?? "").trim();
  if (!subject) return bad("Add a title.");
  const saved = await auth.sb.rpc("post_settings_save", { p_email: ask.email, p_values: { audience: ask.audience, web_read: ask.webRead, comments: ask.comments } });
  if (saved.error) return fail(saved.error);

  const built = await buildForSend(db, ws, readEmailDoc(row.data.doc ?? {}, { allowHtml: true }), { subject });
  if ("error" in built) return bad(built.error);
  const url = issueUrl(linkBase(), p.slug, subject, ask.email);

  if (ask.audience === "web") {
    const { data, error } = await db.rpc("post_publish_web", { p_ws: ws, p_email: ask.email, p_values: { subject, preheader: built.preheader, html: built.html, text: built.text } });
    if (error) return fail(error);
    return Response.json({ at: data, url });
  }

  const no = notReady(await sendReady(db, ws));
  if (no) return no;
  const paid = ask.audience === "paid" ? await db.rpc("paid_list_refresh", { p_topic: ask.topic }) : null;
  if (paid?.error) return fail(paid.error, SERVER);
  // An RSS post whose feed matches tags goes to the readers tagged with its categories (K18, rss_match_list).
  const matched = ask.audience === "everyone" ? await db.rpc("rss_match_list", { p_email: ask.email }) : null;
  if (matched?.error) return fail(matched.error, SERVER);
  const list = (matched?.data as string | null) ?? sendList(ask.audience, { free: p.list_id, paid: (paid?.data as string | null) ?? null });
  if (!list) return bad("This newsletter has no subscriber list.");
  const withLink = (h: string) => (p.archive_on ? addWebLink(h, url, { comments: ask.comments !== "off" }) : h);
  const html = withLink(built.html);
  let versions: Record<string, unknown>[] = [];
  if (test?.kind === "subject") versions = test.subjects.map((s) => ({ subject: s, preheader: built.preheader, html, text: built.text, links: built.links }));
  if (test?.kind === "content") {
    const b = await db.from("emails").select("id, subject, doc, ab_of").eq("id", test.contentEmail).eq("workspace_id", ws).maybeSingle();
    if (b.error) return fail(b.error, SERVER);
    if (!b.data || b.data.ab_of !== ask.email) return bad("Write version B first.");
    const bBuilt = await buildForSend(db, ws, readEmailDoc(b.data.doc ?? {}, { allowHtml: true }), { subject });
    if ("error" in bBuilt) return bad(bBuilt.error);
    versions = [{ subject, preheader: bBuilt.preheader, html: withLink(bBuilt.html), text: bBuilt.text, links: bBuilt.links, source_email: b.data.id }];
  }
  const sent = await db.rpc("post_send", {
    p_ws: ws,
    p_user: auth.user.id,
    p_email: ask.email,
    p_values: {
      subject, preheader: built.preheader, html, text: built.text, links: built.links, lists: [list], everyone: false, topic_id: ask.topic,
      send_at: localTime ? null : ask.at, from_name: ask.fromName, from_email: ask.fromEmail, reply_to: "", spread_hours: null, smart: false,
      test: test ? { kind: test.kind, minutes: test.minutes, versions } : null,
      local_time: localTime,
    },
    p_filter: filter,
  });
  if (sent.error) {
    const known = knownPostError(sent.error.message) ?? knownSendError(sent.error.message) ?? filterError(sent.error.message);
    return known ? bad(known) : fail(sent.error, SERVER);
  }
  const at = (sent.data as { send_at?: string | null } | null)?.send_at ?? ask.at ?? new Date().toISOString();
  const marked = await db.rpc("post_mark_published", { p_email: ask.email, p_at: at });
  if (marked.error) return fail(marked.error, SERVER);
  return Response.json({ at, url, queued: sent.data });
}
