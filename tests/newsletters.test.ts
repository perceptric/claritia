// Newsletters (docs/newsletter-plan.md, src/lib/newsletters): issue addresses survive a changed subject; the "View in
// browser" link goes in once and never moves a tracked link; the public copy of an issue holds no reader's values; the
// pages escape what owners type; the Welcome workflow starts on the newsletter's list.
import assert from "node:assert/strict";
import { test } from "node:test";
import { extractLinks, looksLikeBotOpen } from "../src/lib/email/track.ts";
import { renderMessage, type Claimed } from "../src/lib/email/render.ts";
import { addWebLink, homePage, issuePage, notePage, publicIssueHtml, rssFeed, sitemap, stripWebLink } from "../src/lib/newsletters/archive.ts";
import { confirmEmail } from "../src/lib/newsletters/confirm.ts";
import { preferencesPage } from "../src/lib/newsletters/preferences.ts";
import { embedSnippet, issueKey, issuePath, wordsOf } from "../src/lib/newsletters/paths.ts";
import { welcomeBody } from "../src/lib/newsletters/welcome.ts";

const ID = "3f2a9c1d-0000-4000-8000-000000000001";
const BASE = "https://app.test";
const HTML = `<html><head><title>x</title></head><body><p>Hi {{first_name|reader}}</p><!--clr-if:first_name-->Only for named people<!--clr-end--><a href="https://shop.test/a">Shop</a><a href="{{unsubscribe_url}}">Unsubscribe</a><p>{{company_address}}</p></body></html>`;

test("an issue's address ends with its id, so a new subject still finds it", () => {
  assert.equal(wordsOf("Spring is here! Café edition"), "spring-is-here-cafe-edition");
  const path = issuePath("field-notes", "Spring is here!", ID);
  assert.equal(path, "/n/field-notes/spring-is-here-3f2a9c1d");
  assert.equal(issueKey(path.split("/").at(-1)!), "3f2a9c1d");
  assert.equal(issueKey("a-totally-new-subject-3f2a9c1d"), "3f2a9c1d");
  assert.equal(issueKey("3f2a9c1d"), "3f2a9c1d");
  assert.equal(issueKey(issuePath("x", "!!!", ID).split("/").at(-1)!), "3f2a9c1d", "a subject with no words");
  ["subscribe", "spring-xyz", "spring3f2a9c1d", "'; drop-table-3f2a9c1"].forEach((bad) => assert.equal(issueKey(bad), null, bad));
});

test("the web link goes in once, first in the body, and the tracked links keep their places", () => {
  const url = `${BASE}/n/field-notes/spring-3f2a9c1d`;
  const once = addWebLink(HTML, url);
  const twice = addWebLink(once, url);
  assert.equal(once, twice);
  assert.ok(once.indexOf("View in browser") > once.indexOf("<body>"));
  assert.ok(once.indexOf("View in browser") < once.indexOf("Hi {{first_name"));
  assert.deepEqual(extractLinks(once), extractLinks(HTML), "click tracking counts the same links in the same order");
  assert.equal(stripWebLink(once), HTML);
  // At send, the link becomes the issue's address for everyone, untracked.
  const m: Claimed = { id: "m1", to_email: "ana@x.test", contact_id: "c1", email_id: "e1", vars: { first_name: "Ana" }, from_name: "Juniper", reply_to: null, sender_user: null, kind: "broadcast", variant: null, from_addr: "news@x.test", subject: "Spring", preheader: "", html: once, text: "", links: extractLinks(once), marketing: true, address: "14 Elm St", topic: "Field Notes" } as unknown as Claimed;
  const out = renderMessage(m, { base: BASE, secret: "s".repeat(40) });
  assert.ok(out.html.includes(`href="${url}"`), "the web link points at the issue");
  assert.ok(out.html.includes(`${BASE}/c/`), "the shop link is still tracked");
  assert.ok(once.indexOf("Manage what you get") > once.indexOf("Unsubscribe"), "Manage what you get comes last");
  assert.match(out.html, /href="https:\/\/app\.test\/p\/[^"]+"[^>]*>Manage what you get/, "it opens the reader's preference page, untracked");
  assert.ok(!out.html.includes("{{preferences_url}}"));
});

test("the public copy is the issue as written: no reader's values, no web link, unsubscribe goes home", () => {
  const home = `${BASE}/n/field-notes`;
  const html = publicIssueHtml(addWebLink(HTML, `${BASE}/n/field-notes/x-3f2a9c1d`), home, "14 Elm St\nSpringfield");
  assert.ok(html.includes("Hi reader"));
  assert.ok(!html.includes("Only for named people"), "a condition on a reader's value is left out");
  assert.ok(!html.includes("View in browser"));
  assert.ok(!html.includes("{{"));
  assert.ok(html.includes(`href="${home}"`));
  assert.ok(html.includes("14 Elm St Springfield"));
});

test("the pages carry search tags and escape what owners type", () => {
  const pub = { slug: "field-notes", name: `Notes <script>alert(1)</script>`, description: `"Fresh" & weekly`, logo_url: "https://img.test/l.png" };
  const page = issuePage(BASE, pub, { id: ID, at: "2026-12-01T10:00:00Z", subject: "Spring <b>", preheader: "", html: HTML, address: null });
  assert.ok(!page.includes("<script>alert"));
  assert.ok(page.includes(`<link rel="canonical" href="${BASE}/n/field-notes/spring-b-3f2a9c1d">`));
  assert.ok(page.includes(`<meta property="og:title" content="Spring &lt;b&gt; · Notes &lt;script&gt;`));
  assert.ok(page.includes(`action="${BASE}/n/field-notes/subscribe"`));
  assert.ok(page.includes("&quot;Fresh&quot; &amp; weekly"), "the description fills in when there's no preheader");
  const home = homePage(BASE, pub, [{ id: ID, subject: "Spring", preheader: "", at: "2026-12-01T10:00:00Z" }]);
  assert.ok(home.includes(`href="${BASE}/n/field-notes/spring-3f2a9c1d"`));
  assert.ok(!home.includes("<script>alert"));
  assert.ok(!embedSnippet(BASE, "field-notes", pub.name).includes("<script>alert"));
  assert.ok(embedSnippet(BASE, "field-notes", "x").includes(`name="website"`), "the hidden field bots fill");
});

test("the Welcome workflow starts when someone joins the newsletter's list, once each, as a draft to read", () => {
  const body = welcomeBody("list-1", "Field Notes", `${BASE}/n/field-notes`);
  assert.deepEqual(body.trigger, { kind: "list", lists: ["list-1"] });
  assert.equal(body.entry.mode, "once");
  const step = body.steps[0]!;
  assert.equal(step.kind, "email");
  assert.ok(step.kind === "email" && !step.approved && step.email.subject === "Welcome to Field Notes");
});

const PUB = { slug: "field-notes", name: "Field Notes", description: "Weekly", logo_url: null };
const ISSUES = [{ id: ID, subject: `Spring & "more"`, preheader: "This week <b>", at: "2026-12-01T10:00:00Z" }];

test("hidden from search engines: every page says noindex and the sitemap is empty; RSS escapes and holds no reader", () => {
  const off = { ...PUB, noindex: true };
  assert.ok(homePage(BASE, off, ISSUES).includes(`<meta name="robots" content="noindex">`));
  assert.ok(issuePage(BASE, off, { ...ISSUES[0]!, html: HTML, address: null }).includes(`<meta name="robots" content="noindex">`));
  assert.ok(!homePage(BASE, PUB, ISSUES).includes(`content="noindex"`), "shown by default");
  assert.ok(!sitemap(BASE, off, ISSUES).includes("<url>"));
  assert.ok(sitemap(BASE, PUB, ISSUES).includes(`<loc>${BASE}/n/field-notes/spring-more-3f2a9c1d</loc>`));
  const rss = rssFeed(BASE, PUB, ISSUES);
  assert.ok(rss.includes("<title>Spring &amp; &quot;more&quot;</title>"));
  assert.ok(rss.includes("<description>This week &lt;b&gt;</description>"));
  assert.ok(!rss.includes("{{"));
  assert.ok(homePage(BASE, PUB, ISSUES).includes(`type="application/rss+xml"`));
  assert.ok(!homePage(BASE, { ...PUB, rss_on: false }, ISSUES).includes("rss+xml"));
});

test("message pages name the newsletter; the confirm email uses the owner's words, escaped", () => {
  const page = notePage("You're subscribed", "Thanks.", "", { name: "Field <Notes>", logo_url: null, home: `${BASE}/n/field-notes` });
  assert.ok(page.includes("Field &lt;Notes&gt;"));
  assert.ok(page.includes(`href="${BASE}/n/field-notes"`));
  const plain = confirmEmail("Field Notes", `${BASE}/n/confirm/abc`);
  assert.equal(plain.subject, "Confirm your subscription to Field Notes");
  const own = confirmEmail("Field Notes", `${BASE}/n/confirm/abc`, { subject: "Say yes to {{name}}", text: "Hi there <b>\n\nOne click." });
  assert.equal(own.subject, "Say yes to Field Notes");
  assert.ok(own.html.includes("Hi there &lt;b&gt;"));
  assert.equal((own.html.match(/<p style="margin:0 0 16px/g) ?? []).length, 2, "a blank line starts a paragraph");
  assert.ok(own.html.includes(`href="${BASE}/n/confirm/abc"`));
  assert.ok(own.text.endsWith(`Confirm: ${BASE}/n/confirm/abc`));
});

test("the preference page shows each newsletter's state, escapes names and posts back to itself", () => {
  const base = { workspace: "Juniper", headline: null, intro: null, logo_url: null, email: "an•••@x.io", all_off: false };
  const page = preferencesPage({ ...base, newsletters: [{ id: "a", name: "Notes <x>", description: "", on: true }, { id: "b", name: "Deals", description: "Monthly", on: false }] }, "/p/tok");
  assert.ok(page.includes(`action="/p/tok"`));
  assert.ok(page.includes("Notes &lt;x&gt;"));
  assert.match(page, /value="a" checked/);
  assert.doesNotMatch(page, /value="b" checked/);
  assert.ok(page.includes("Unsubscribe from everything"));
  const off = preferencesPage({ ...base, all_off: true, newsletters: [{ id: "a", name: "Notes", description: "", on: true }] }, "/p/tok");
  assert.doesNotMatch(off, /" checked/, "after unsubscribing from everything, nothing shows as on");
  assert.ok(!page.includes("<script"));
});

test("an open by Apple's privacy proxy or a scanner is a bot open; a mail app's is a person's", () => {
  assert.equal(looksLikeBotOpen("Mozilla/5.0"), true);
  assert.equal(looksLikeBotOpen(null), true);
  assert.equal(looksLikeBotOpen("Mozilla/5.0 (compatible; Barracuda)"), true);
  assert.equal(looksLikeBotOpen("Mozilla/5.0 (Windows NT 5.1; rv:11.0) Gecko Firefox/11.0 (via ggpht.com GoogleImageProxy)"), false);
  assert.equal(looksLikeBotOpen("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148"), false);
});

test("the link checker flags no address, http, placeholders and broken links; merge fields pass", async () => {
  const { checkLink, testAddresses } = await import("../src/lib/newsletters/links.ts");
  assert.equal(checkLink("https://shop.acme.com/a").ok, true);
  assert.equal(checkLink("{{web_url|https://x.io}}").ok, true);
  assert.deepEqual(checkLink("http://shop.acme.com"), { url: "http://shop.acme.com", ok: false, why: "Not https" });
  assert.equal(checkLink("https://www.example.com/x").why, "A placeholder address");
  assert.equal(checkLink("#").why, "No address");
  assert.equal(checkLink("https://nohost").ok, false);
  assert.deepEqual(testAddresses("a@x.io, B@x.io\nc@x.io a@x.io"), { ok: ["a@x.io", "b@x.io", "c@x.io"] });
  assert.deepEqual(testAddresses("a@x.io nope"), { bad: "Check nope" });
  assert.deepEqual(testAddresses("a@x.io b@x.io c@x.io d@x.io e@x.io f@x.io"), { bad: "Up to 5 addresses" });
});
