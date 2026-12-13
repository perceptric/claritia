import { test } from "node:test";
import assert from "node:assert/strict";
import { addWebLink, publicIssueHtml } from "../src/lib/newsletters/archive.ts";
import { joinedPage, lockedHtml, postFoot, postHead, teaserOf, type PostContext, type PostIssue } from "../src/lib/newsletters/postPage.ts";
import { cleanCode, withNote } from "../src/lib/newsletters/readerRoutes.ts";
import { makeToken, readToken } from "../src/lib/email/track.ts";
import { READER_COMMENT, READER_LIKE, renderMessage, type Claimed } from "../src/lib/email/render.ts";

// A post's web page (docs/newsletter-v3-plan.md, Public pages): what a reader sees depends on who they are, a paid post
// never shows past its opening to anyone not paying, and the email's Like, Comment and Share links are each reader's own.

const SECRET_LENGTH = 40;
const KEYED_FORMS = 3;
const SECRET = "s".repeat(SECRET_LENGTH);
const BASE = "https://app.example.com";
const PUB = { slug: "field", name: "Field Notes", description: "Notes from the field.", logo_url: null };
const ID = "1a2b3c4d-0000-4000-8000-000000000001";
const LIKES = 3;
const has = (html: string, text: string, why?: string) => assert.ok(html.includes(text), why ?? `missing: ${text}`);
const lacks = (html: string, text: string, why?: string) => assert.ok(!html.includes(text), why ?? `should not have: ${text}`);
const count = (html: string, text: string) => html.split(text).length - 1;
/** The token in the link whose words are `label`: href="<base><path><token>" ...>label */
const tokenOf = (html: string, path: string, label: string) => {
  const before = html.split(`>${label}</a>`)[0] ?? "";
  const href = before.slice(before.lastIndexOf(`href="${BASE}${path}`) + `href="${BASE}${path}`.length);
  return href.slice(0, href.indexOf('"'));
};

const issue = (over: Partial<PostIssue> = {}): PostIssue => ({
  id: ID,
  at: "2026-12-01T10:00:00Z",
  subject: "Why we moved",
  preheader: "And what it cost",
  html: "<html><body><p>Hello</p></body></html>",
  address: null,
  web_read: "everyone",
  comments_mode: "everyone",
  likes: LIKES,
  comments: [{ id: "c1", who: "Ana R.", team: false, body: "Great <post>", at: "2026-12-02T10:00:00Z", replies: [{ id: "c2", who: "Field Notes", team: true, body: "Thanks", at: "2026-12-02T11:00:00Z" }] }],
  ...over,
});

const ctx = (over: Partial<PostContext> = {}): PostContext => ({ reader: null, liked: false, key: "", locked: false, more: [], ref: "", paidOn: false, ...over });
const READER = { contact_id: "c", first_name: "Ana", subscribed: true, paid: false };

test("a visitor sees counts, a sign-in link for Like and comments, and the subscribe box", () => {
  const html = postFoot(BASE, PUB, issue(), ctx());
  has(html, `href="${BASE}/n/field/signin?next=%2Fn%2Ffield%2Fwhy-we-moved-1a2b3c4d%23like"`);
  has(html, "Sign in</a> to comment");
  has(html, 'name="email"', "subscribe box");
  has(html, "#comments\">", "comments link");
  has(html, `<span>${count(html, 'class="clr-who"')}</span>`, "one comment and one reply");
  lacks(html, '<textarea name="body"');
  has(html, "Great &lt;post&gt;", "comment text is escaped");
});

test("a signed-in subscriber can like and comment, with the session's key on every form", () => {
  const html = postFoot(BASE, PUB, issue(), ctx({ reader: READER, key: "KEY", liked: true }));
  has(html, 'action="/n/field/why-we-moved-1a2b3c4d/like"');
  has(html, 'name="on" value="0"', "a liked post's button unlikes");
  has(html, 'aria-pressed="true"');
  assert.ok(count(html, 'name="k" value="KEY"') >= KEYED_FORMS, "like, comment, reply and sign out");
  has(html, '<textarea name="body"');
  lacks(html, 'name="email"', "no subscribe box for a subscriber");
  has(html, "Signed in as Ana");
});

test("comments off hides the comments; paid-only comments ask a free reader to upgrade", () => {
  lacks(postFoot(BASE, PUB, issue({ comments_mode: "off" }), ctx({ reader: READER, key: "K" })), 'id="comments"');
  const paid = postFoot(BASE, PUB, issue({ comments_mode: "paid" }), ctx({ reader: READER, key: "K" }));
  has(paid, "Comments are for paid subscribers");
  lacks(paid, 'class="clr-write"');
});

test("a locked post shows the cut and the upgrade link only when paid is on", () => {
  has(postFoot(BASE, PUB, issue({ web_read: "paid" }), ctx({ locked: true, paidOn: true })), "/n/field/upgrade?next=");
  lacks(postFoot(BASE, PUB, issue({ web_read: "paid" }), ctx({ locked: true, paidOn: false })), "upgrade");
});

test("the subscribe box carries the post and the referral code", () => {
  const html = postFoot(BASE, PUB, issue(), ctx({ ref: "3f2a9b1c" }));
  has(html, `name="post" value="${ID}"`);
  has(html, 'name="ref" value="3f2a9b1c"');
});

test("the teaser is the opening only, as plain words", () => {
  const doc = {
    sections: [{ id: "s", columns: [{ id: "c", blocks: [
      { id: "a", type: "heading", text: "Part one", level: 2 },
      { id: "b", type: "text", html: "<p>First <b>bold</b> &amp; more</p><p>Second</p>" },
      { id: "d", type: "text", html: "<p>The secret ending</p>" },
    ] }] }],
  };
  const t = teaserOf(doc);
  assert.deepEqual(t, ["Part one", "First bold & more", "Second"]);
  const page = lockedHtml(t);
  lacks(page, "secret ending");
  has(page, "First bold &amp; more");
});

test("the Like, Comment and Share line goes in the email and never on the web page", () => {
  const sent = addWebLink("<html><body><p>Hi</p></body></html>", `${BASE}/n/field/why-1a2b3c4d`, { comments: false });
  has(sent, "{{like_url}}");
  has(sent, "{{share_url}}");
  lacks(sent, "{{comment_url}}", "comments off");
  assert.equal(count(addWebLink(sent, "x", { comments: true }), "{{like_url}}"), 1, "once, however often it's sent");
  lacks(publicIssueHtml(sent, `${BASE}/n/field`, null), "like_url");
  lacks(publicIssueHtml(sent, `${BASE}/n/field`, null), "Like</a>");
});

test("the send fills each reader's own Like, Comment and Share links", () => {
  const html = addWebLink("<html><body><p>Hi</p></body></html>", `${BASE}/n/field/why-1a2b3c4d`, { comments: true });
  const m = { id: "aaaaaaaa-0000-4000-8000-000000000002", html, text: "Hi", subject: "S", preheader: null, kind: "broadcast", marketing: true } as unknown as Claimed;
  const out = renderMessage(m, { base: BASE, secret: SECRET });
  assert.deepEqual(readToken(tokenOf(out.html, "/r/", "Like"), SECRET), { kind: "reader", message: m.id, link: READER_LIKE });
  assert.deepEqual(readToken(tokenOf(out.html, "/r/", "Comment"), SECRET), { kind: "reader", message: m.id, link: READER_COMMENT });
  assert.deepEqual(readToken(tokenOf(out.html, "/s/", "Share"), SECRET), { kind: "share", message: m.id, link: 0 });
});

test("old click and unsubscribe tokens still read the same", () => {
  const t = makeToken({ kind: "unsub", message: ID, link: 0 }, SECRET);
  assert.equal(readToken(t, SECRET)?.kind, "unsub");
});

test("notes go before the #part, and referral codes must look like ours", () => {
  assert.equal(withNote("/n/field/post#like", "in"), "/n/field/post?n=in#like");
  assert.equal(withNote("/n/field?x=1", "out"), "/n/field?x=1&n=out");
  assert.equal(cleanCode("3F2A9B1C"), "3f2a9b1c");
  assert.equal(cleanCode("../evil"), "");
});

test("the page after signup ticks each recommendation, and asks its question once there are none", () => {
  const rec = { topic_id: "t2", slug: "other", name: "Other <News>", description: null, logo_url: null, readers: LIKES };
  const q = { q: "What brings you here?", options: ["Work", "Fun"] };
  const withRecs = joinedPage(BASE, { ...PUB, signup_question: q }, { token: "tok", pending: true, recs: [rec], answered: false });
  has(withRecs, "Check your inbox");
  has(withRecs, 'value="t2" checked');
  has(withRecs, "Other &lt;News&gt;");
  has(withRecs, "Not now");
  lacks(withRecs, "What brings you here");
  const ask = joinedPage(BASE, { ...PUB, signup_question: q }, { token: "tok", pending: false, recs: [], answered: false });
  has(ask, 'name="answer" value="Work"');
  lacks(joinedPage(BASE, { ...PUB, signup_question: q }, { token: "tok", pending: false, recs: [], answered: true }), 'name="answer"');
});

test("the post page opens with its title, subtitle and byline, escaped, with the like and comment counts", () => {
  const head = postHead({ ...PUB, byline: "Maya <b>" }, issue({ subject: "Tulips & more", preheader: "Plant deep" }));
  has(head, "<h1>Tulips &amp; more</h1>");
  has(head, "Plant deep");
  has(head, "By Maya &lt;b&gt;");
  lacks(head, "Maya <b>");
  has(head, `aria-label="${LIKES} likes"`);
  has(postHead({ ...PUB, byline: "By the team" }, issue()), ">By the team<", "no By By");
  has(postHead({ ...PUB, byline: null }, issue()), "By Field Notes", "the name when there's no byline");
  lacks(postHead(PUB, issue({ comments_mode: "off" })), "#comments", "no comment count when comments are off");
});
