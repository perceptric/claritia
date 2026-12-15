// The newsletter's website and signup forms (docs/v4-kd.md): the cleaners the app and the public pages share, the
// pages' escaping of every word the owner or a reader typed, the signed form tokens, the custom domain's paths, the
// sticky bar embed and the landing page's Newsletter signup block.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanFormSettings, defaultSettings, formSnippet, redirectTo, DOWNLOAD_DAYS, FIELDS_MAX, LINE_MAX, SECONDS_MAX, TEXT_MAX } from "../src/lib/newsletters/forms.ts";
import { makeDownload, makeStamp, readDownload, stampOk } from "../src/lib/newsletters/formSign.ts";
import { newsletterPath, newsletterSlug } from "../src/lib/newsletters/domainResolve.ts";
import { cleanColors, cleanCss, cleanMenu, CSS_MAX, firstPicture, fontFaces, fontPair, FONT_PAIRS, inkOn, MENU_MAX, seoFor, SLUG_MAX, toSlug } from "../src/lib/newsletters/site.ts";
import { docWeb, postSiteParts, postsList, readSite, siteCategory, siteHome, sitePage } from "../src/lib/newsletters/siteRender.ts";
import { formEmbedCode } from "../src/lib/share/embed.ts";
import { checkDoc, newBlock, readDoc } from "../src/lib/pages/blocks.ts";
import { readAnswer } from "../src/lib/pages/tia.ts";

const KEY_LEN = 40;
const SECRET = "x".repeat(KEY_LEN);
const OTHER_SECRET = "y".repeat(KEY_LEN);
const BASE = "https://app.tryclaritia.com";
const EVIL = `"><script>alert(1)</script><img src=x onerror=alert(2)>`;
const pub = { slug: "acme", name: EVIL, description: EVIL, logo_url: "javascript:alert(1)", rss_on: true };
const ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const SECOND = 1000;
const DAY = 86_400_000;
const NOW = 1_800_000_000_000;
const PAIRS = 12;
const LONG = 500;
const TOO_MANY_FIELDS = 9;
const WAY_TOO_LONG = 99_999;

/** No live script, handler or javascript: address anywhere in a page. */
function safePage(html: string) {
  const low = html.toLowerCase();
  assert.ok(!low.includes("<script"), "no script tag");
  assert.ok(!low.includes("<img src=x"), "no raw tag from a name");
  assert.ok(!low.includes("javascript:"), "no javascript: address");
}

test("colors: only the four, only hex; button words pick black or white", () => {
  assert.deepEqual(cleanColors({ bg: "#FFF", text: "red", link: "#12345", button: "#1f8a5b", extra: "#000" }), { bg: "#fff", button: "#1f8a5b" });
  assert.deepEqual(cleanColors(["#fff"]), {});
  assert.equal(inkOn("#ffffff"), "#000000");
  assert.equal(inkOn("#111111"), "#ffffff");
  assert.equal(inkOn("#fff"), "#000000");
});

test("Custom CSS: imports, tags, scripts, expressions, bindings and every < go, even put back together", () => {
  const out = cleanCss(`@im@import url(x);port url(y); a{color:red} </style><script>x</script> b{background:url(javascript:alert(1))} c{width:expression(alert(1))} d{-moz-binding:url(x);behavior:url(y)} e<f`).toLowerCase();
  ["@import", "</style", "<script", "javascript:", "expression(", "-moz-binding", "behavior:", "<"].forEach((bad) => assert.ok(!out.includes(bad), bad));
  assert.ok(out.includes("a{color:red}"));
  assert.equal(cleanCss("a".repeat(CSS_MAX + KEY_LEN)).length, CSS_MAX);
  assert.equal(cleanCss(PAIRS), "");
});

test("menu: up to 5 links, each to a page that exists or a web address", () => {
  const extra = Array.from({ length: MENU_MAX + 1 }, (_, i) => ({ label: `L${i}`, url: "https://a.com" }));
  const raw = [{ label: "About", page: "about" }, { label: "Gone", page: "gone" }, { label: "Shop", url: "https://acme.com/shop" }, { label: "Bad", url: "javascript:alert(1)" }, { label: "", url: "https://a.com" }, ...extra];
  const m = cleanMenu(raw, ["about"]);
  assert.equal(m.length, MENU_MAX);
  assert.deepEqual(m[0], { label: "About", page: "about" });
  assert.deepEqual(m[1], { label: "Shop", url: "https://acme.com/shop" });
  assert.ok(m.every((x) => x.label && (x.page || x.url?.startsWith("https://"))));
});

test("addresses and SEO: slugs from any words, SEO filled from the post", () => {
  assert.equal(toSlug("Start here!"), "start-here");
  assert.equal(toSlug("Café  déjà vu"), "cafe-deja-vu");
  assert.equal(toSlug("---"), "");
  assert.equal(toSlug("a".repeat(LONG)).length, SLUG_MAX);
  assert.deepEqual(seoFor({}, { subject: "Hello World", preheader: "A line", image: null }), { title: "Hello World", slug: "hello-world", description: "A line", image: null });
  assert.equal(seoFor({ slug: "custom", title: "T" }, { subject: "x", preheader: "" }).slug, "custom");
  assert.equal(firstPicture({ sections: [{ columns: [{ blocks: [{ type: "text" }, { type: "image", src: "http://a/x.png" }, { type: "image", src: "https://a/y.png" }] }] }] }), "https://a/y.png");
  assert.equal(firstPicture(null), null);
});

test("fonts: twelve pairs, files from Claritia's own address", () => {
  assert.equal(FONT_PAIRS.length, PAIRS);
  assert.equal(new Set(FONT_PAIRS.map((p) => p.id)).size, PAIRS);
  assert.equal(fontPair("nope").id, "clean");
  const css = fontFaces(fontPair("editorial"), BASE);
  assert.ok(css.includes(`${BASE}/newsletter-fonts/playfair-display.woff2`) && css.includes("source-sans-3.woff2"));
  assert.ok(!css.includes("fonts.googleapis") && !css.includes("fonts.gstatic"));
});

test("site pages escape every word and drop bad addresses", () => {
  const site = readSite({
    theme: "magazine",
    colors: { bg: "</style><script>", button: "#1f8a5b" },
    fonts: "warm",
    css: "</style><script>alert(1)</script>a{color:red}",
    menu: [{ label: EVIL, url: "https://acme.com" }, { label: "x", url: "javascript:alert(1)" }],
    cover_url: "javascript:alert(1)",
    pages: [{ slug: "about", title: EVIL }],
    categories: [{ id: "c1", slug: "news", name: EVIL }],
    posts: { p1: { image: "javascript:alert(1)", categories: ["c1"], seo: { slug: "my-post" } } },
  });
  assert.equal(site.css.includes("<"), false);
  assert.deepEqual(site.colors, { button: "#1f8a5b" });
  assert.equal(site.cover_url, null);
  assert.equal(site.menu.length, 1);
  const issues = [{ id: "p1", subject: EVIL, preheader: EVIL, at: "2026-12-01T00:00:00Z" }];
  const home = siteHome(BASE, pub, site, issues);
  safePage(home);
  assert.ok(home.includes("&lt;script&gt;"));
  assert.ok(home.includes("my-post"), "the post's SEO address");
  const cat = siteCategory(BASE, pub, site, site.categories[0]!, issues);
  safePage(cat);
  assert.ok(cat.includes("my-post"));
  const doc = { sections: [{ columns: [{ blocks: [{ type: "text", html: `<p onclick="x">Hi</p><script>alert(1)</script>` }, { type: "image", src: "javascript:alert(1)" }, { type: "button", label: "Go", url: "javascript:alert(1)" }] }] }] };
  const pg = sitePage(BASE, pub, site, { slug: "about", title: EVIL, doc, seo: {}, updated_at: "" });
  safePage(pg);
  assert.ok(pg.includes("Hi") && !pg.includes("onclick"));
  const parts = postSiteParts(BASE, pub, site, [{ slug: "news", name: EVIL }]);
  safePage(parts.head + parts.top);
});

test("docWeb draws the writer's blocks and leaves out the rest", () => {
  const html = docWeb({ sections: [{ columns: [{ blocks: [{ type: "heading", text: "<b>Hi</b>", level: 1 }, { type: "list", items: ["a", "<i>b</i>"] }, { type: "divider" }, { type: "image", src: "https://a.com/x.png", alt: `"x` }, { type: "meeting" }] }] }] });
  assert.ok(html.includes("<h2>&lt;b&gt;Hi&lt;/b&gt;</h2>") && html.includes("<li>&lt;i&gt;b&lt;/i&gt;</li>") && html.includes("<hr>"));
  assert.ok(html.includes(`alt="&quot;x"`));
  assert.equal(docWeb(null), "");
});

test("each theme lists posts its own way; no posts says so", () => {
  const issues = [{ id: "a", subject: "One", preheader: "", at: "2026-11-02T00:00:00Z" }, { id: "b", subject: "Two", preheader: "", at: "2026-12-03T00:00:00Z" }];
  assert.ok(postsList(BASE, pub, readSite({ theme: "magazine" }), issues).includes(`class="s-grid"`));
  const nb = postsList(BASE, pub, readSite({ theme: "notebook" }), issues);
  assert.ok(nb.includes("November 2026") && nb.includes("December 2026"));
  assert.ok(postsList(BASE, pub, readSite({ theme: "letter" }), []).includes("on its way"));
  assert.equal(readSite({ theme: "unknown" }).theme, "letter");
});

test("form settings: cleaned to their limits; bad redirects fall back; email and name passed only when asked", () => {
  const fields = [...Array.from({ length: TOO_MANY_FIELDS }, (_, i) => ({ key: `f${i}`, label: "F" })), { key: "Bad Key" }, { key: "f0" }];
  const s = cleanFormSettings({ heading: "x".repeat(LONG), line: "y".repeat(LONG), fields, after: { kind: "redirect", url: "javascript:alert(1)" }, trigger: { seconds: WAY_TOO_LONG, scroll: -1 } }, "modal", "Acme");
  assert.equal(s.heading.length, TEXT_MAX);
  assert.equal(s.line.length, LINE_MAX);
  assert.equal(s.fields.length, FIELDS_MAX);
  assert.equal(s.after.kind, "message");
  assert.equal(s.trigger.seconds, SECONDS_MAX);
  assert.equal(s.trigger.scroll, null);
  assert.equal(defaultSettings("sticky", "Acme").trigger.seconds, null);
  assert.equal(redirectTo({ kind: "redirect", url: "https://a.com/t", pass: false }, { email: "a@b.co", first_name: "Al" }), "https://a.com/t");
  assert.equal(redirectTo({ kind: "redirect", url: "https://a.com/t?x=1", pass: true }, { email: "a@b.co", first_name: "Al" }), "https://a.com/t?x=1&email=a%40b.co&first_name=Al");
  assert.equal(redirectTo({ kind: "message", text: "" }, { email: "a@b.co", first_name: "" }), null);
  assert.ok(formSnippet(BASE, ID).includes(`<claritia-newsletter form="${ID}">`));
});

test("stamps: a fill under 2 seconds, a day late, another form's or a forged one is refused", () => {
  const st = makeStamp(ID, NOW, SECRET);
  const fine = NOW + PAIRS * SECOND;
  assert.equal(stampOk(st, ID, NOW + SECOND, SECRET), false, "too fast");
  assert.equal(stampOk(st, ID, fine, SECRET), true);
  assert.equal(stampOk(st, ID, NOW + DAY + SECOND, SECRET), false, "a day old");
  assert.equal(stampOk(st, "other", fine, SECRET), false);
  assert.equal(stampOk(st, ID, fine, OTHER_SECRET), false, "another key");
  assert.equal(stampOk(`${st}x`, ID, fine, SECRET), false);
  assert.equal(stampOk(null, ID, NOW, SECRET), false);
  assert.throws(() => makeStamp(ID, NOW, "short"));
});

test("downloads: good for 7 days, then refused", () => {
  const t = makeDownload({ form: ID, topic: "t", contact: "c" }, NOW, SECRET);
  const week = DOWNLOAD_DAYS * DAY;
  assert.deepEqual(readDownload(t, NOW + week - SECOND, SECRET), { form: ID, topic: "t", contact: "c" });
  assert.equal(readDownload(t, NOW + week + SECOND, SECRET), null);
  assert.equal(readDownload(t, NOW, OTHER_SECRET), null);
  assert.equal(readDownload(makeStamp(ID, NOW, SECRET), NOW, SECRET), null, "a stamp is no download");
});

test("custom domain: paths map onto the site; a failed lookup is never kept", async () => {
  assert.equal(newsletterPath("acme", "/"), "/n/acme");
  assert.equal(newsletterPath("acme", "/hello-1234abcd"), "/n/acme/hello-1234abcd");
  assert.equal(newsletterPath("acme", "/p/about"), "/p/about", "the preference page stays");
  assert.equal(newsletterPath("acme", "/n/acme/c/news"), "/n/acme/c/news");
  assert.equal(newsletterPath("acme", "/n/confirm/x"), "/n/confirm/x");
  const calls: string[] = [];
  const failing = async (h: string) => {
    calls.push(h);
    return { error: true as const };
  };
  assert.equal(await newsletterSlug("fail.example.com", { now: SECOND, look: failing }), null);
  assert.equal(await newsletterSlug("fail.example.com", { now: SECOND + 1, look: failing }), null);
  assert.equal(calls.length, ["first", "second"].length, "a failed lookup is asked again");
  const ok = async (h: string) => {
    calls.push(h);
    return { slug: "acme" };
  };
  assert.equal(await newsletterSlug("news.example.com", { now: SECOND, look: ok }), "acme");
  assert.equal(await newsletterSlug("news.example.com", { now: SECOND * PAIRS, look: ok }), "acme");
  assert.equal(calls.filter((h) => h === "news.example.com").length, 1, "kept for a minute");
});

test("embed: the sticky bar shows at once along its edge and keeps its size on phones", () => {
  const tag = formEmbedCode(BASE, ID, { mode: "sticky", place: "top", once: true }).split("\n")[1];
  assert.equal(tag, `<claritia-form form-id="${ID}" sticky="top" popup="delay:0" once></claritia-form>`);
  assert.ok(formEmbedCode(BASE, ID, { mode: "sticky", opens: "exit" }).includes(`sticky="bottom" popup="exit"`));
  assert.ok(!formEmbedCode(BASE, ID, { mode: "sticky", phoneFull: false }).includes("mobile"));
});

test("landing pages: the Newsletter signup block needs a form; Tia keeps it and never adds one", () => {
  const b = newBlock("newsletter");
  assert.equal(checkDoc({ v: 1, blocks: [b] })[0]?.text, "Pick a signup form for this block.");
  const doc = readDoc({ blocks: [{ ...b, formId: ID.toUpperCase(), heading: "x".repeat(LONG) }] });
  assert.equal(doc.blocks[0]?.type, "newsletter");
  assert.equal(checkDoc(doc).length, 0);
  const bad = readDoc({ blocks: [{ type: "newsletter", formId: "not-a-uuid" }] }).blocks[0];
  assert.equal(bad?.type === "newsletter" ? bad.formId : "missing", "");
  const ctx = { team: "", forms: [], meetings: [] };
  const kept = readAnswer({ blocks: [{ id: doc.blocks[0]!.id, type: "newsletter", heading: "New", line: "", formId: OTHER_ID }] }, doc, ctx).doc.blocks[0];
  assert.equal(kept?.type === "newsletter" ? kept.formId : "", ID, "its own form stays");
  assert.equal(kept?.type === "newsletter" ? kept.heading : "", "New");
  const added = readAnswer({ blocks: [{ id: "", type: "newsletter", heading: "x", line: "", formId: ID }] }, doc, ctx);
  assert.equal(added.doc.blocks.length, 0, "Tia can't add one");
});
