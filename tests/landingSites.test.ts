// Landing pages on your own site (docs/landing-sites-plan.md section 5): the four path snippets and the embed snippet,
// WordPress and Shopify calls with a fake fetch (their errors and the missing Shopify scope), the plain copy with only
// absolute addresses, the HTML drawn from the blocks, the embed script's sizing message, Check now, and the
// stylesheet's scoping. Nothing here reaches a real site.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement, Fragment } from "react";
import postcss from "postcss";
import { checkPlace, showsPage } from "../src/lib/pages/check.ts";
import { embedScript, heightScript, HEIGHT_MESSAGE, MAX_HEIGHT_PX, START_HEIGHT_PX } from "../src/lib/pages/embed.ts";
import { renderMarkup } from "../src/lib/pages/markup.ts";
import { absolutize, addressesOf, pageTitle, plainBody, plainDocument, type PlainParts } from "../src/lib/pages/plain.ts";
import { MESSAGES, SITE_TIMEOUT_MS, shopifyCheck, shopifyPublish, wordpressCheck, wordpressPublish } from "../src/lib/pages/sites.ts";
import { embedSnippet, pathOf, pathSnippets } from "../src/lib/pages/snippets.ts";
import { scopeCss, scoped } from "../scripts/build-pages-css.mts";

const BASE = "https://app.tryclaritia.com";
const PAGE_ID = "0b9e2a4c-1d2f-4a5b-9c8d-7e6f5a4b3c2d";
const FORM = "1c8f3b5d-2e3a-4b6c-8d9e-0f1a2b3c4d5e";
const OK = 200;
const CREATED = 201;
const MOVED = 301;
const UNAUTHORIZED = 401;
const NOT_FOUND = 404;
const PAGE_HEIGHT = 1234.4;
const ROUNDED_HEIGHT = 1235;
const WP_ID = 42;
const WP_NEW_ID = 43;
const SMALL = 10;
const NEGATIVE = -5;
const TWICE = 2;
const AT_LEAST_ADDRESSES = 5;
const AFTER_TWO = 2;
const MAX_WAIT_MS = 10_000;

type Call = { url: string; method: string; headers: Headers; body: unknown };
const json = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

/** A fake fetch: answers in order, and keeps what was sent. */
function fakeFetch(answers: (Response | Error | ((c: Call) => Response))[]) {
  const calls: Call[] = [];
  const f = (async (url: string, init: RequestInit = {}) => {
    const c: Call = { url: String(url), method: init.method ?? "GET", headers: new Headers(init.headers), body: init.body ? JSON.parse(String(init.body)) : null };
    calls.push(c);
    assert.ok(init.signal, "every call has a timeout");
    const a = answers.shift();
    if (!a) throw new Error(`unexpected call ${url}`);
    if (a instanceof Error) throw a;
    return typeof a === "function" ? a(c) : a;
  }) as unknown as typeof fetch;
  return { f, calls };
}

// Snippets ---------------------------------------------------------------------------------------------------------

test("the four path snippets fetch the plain copy for that path, and the embed snippet is one div and the script", async () => {
  assert.equal(pathOf("acme.com/spring"), "/spring");
  assert.equal(pathOf("acme.com"), "/");
  assert.equal(pathOf("acme.com/offers/spring"), "/offers/spring");
  const s = pathSnippets({ base: BASE, slug: "spring-sale", path: "/spring/" });
  const copy = `${BASE}/l/spring-sale/html`;
  Object.entries(s).forEach(([name, code]) => assert.ok(code.includes(copy), `${name} fetches the plain copy`));
  assert.deepEqual(JSON.parse(s.vercel), { rewrites: [{ source: "/spring", destination: copy }] });
  assert.equal(s.netlify.split("\n")[1], `/spring  ${copy}  200`, "a 200 is Netlify's rewrite");
  assert.ok(s.nextjs.includes("async rewrites()"));
  assert.ok(s.nextjs.includes(`source: "/spring"`));

  // The Worker answers the page for /spring and /spring/, passes everything else on, and keeps the visitor's IP.
  const mod = (await import(`data:text/javascript,${encodeURIComponent(s.cloudflare)}`)) as { default: { fetch: (r: Request) => Promise<Response> } };
  const sent: { url: string; ip: string | null; ua: string | null }[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: string | Request, init?: RequestInit) => {
    const url = typeof u === "string" ? u : u.url;
    const h = new Headers(typeof u === "string" ? init?.headers : u.headers);
    sent.push({ url, ip: h.get("x-forwarded-for"), ua: h.get("user-agent") });
    return new Response("<html>page</html>", { status: OK, headers: { "cache-control": "public, max-age=60" } });
  }) as typeof fetch;
  try {
    const visitor = { "cf-connecting-ip": "203.0.113.7", "user-agent": "Browser/1" };
    const r = await mod.default.fetch(new Request("https://acme.com/spring", { headers: visitor }));
    assert.equal(await r.text(), "<html>page</html>");
    assert.equal(r.headers.get("content-type"), "text/html; charset=utf-8");
    await mod.default.fetch(new Request("https://acme.com/spring/", { headers: visitor }));
    await mod.default.fetch(new Request("https://acme.com/pricing", { headers: visitor }));
  } finally {
    globalThis.fetch = real;
  }
  assert.deepEqual(sent.slice(0, 2), [{ url: copy, ip: "203.0.113.7", ua: "Browser/1" }, { url: copy, ip: "203.0.113.7", ua: "Browser/1" }]);
  assert.equal(sent[AFTER_TWO]!.url, "https://acme.com/pricing", "other paths go to the team's own site");

  assert.equal(embedSnippet({ base: BASE, slug: "spring-sale" }), `<div data-claritia-page="spring-sale"></div>\n<script src="${BASE}/pages/embed.js" async></script>`);
});

// WordPress --------------------------------------------------------------------------------------------------------

const WP = { site: "acme.com/blog", username: "ada", password: "abcd efgh ijkl mnop" };

test("WordPress: the keys are checked with users/me, signed in with the Application Password", async () => {
  const { f, calls } = fakeFetch([json(OK, { id: 1, name: "Ada" })]);
  assert.deepEqual(await wordpressCheck(WP, f), { name: "Ada" });
  assert.equal(calls[0]!.url, "https://acme.com/blog/wp-json/wp/v2/users/me");
  assert.equal(calls[0]!.headers.get("authorization"), `Basic ${Buffer.from("ada:abcd efgh ijkl mnop").toString("base64")}`);
  assert.ok(SITE_TIMEOUT_MS <= MAX_WAIT_MS);
});

test("WordPress: each refusal is a plain line", async () => {
  const say = async (a: Response | Error) => {
    const { f } = fakeFetch([a]);
    return wordpressCheck(WP, f);
  };
  await assert.rejects(say(json(UNAUTHORIZED, { code: "incorrect_password", message: "The provided password is an invalid application password." })), { message: MESSAGES.wpPassword });
  await assert.rejects(say(json(UNAUTHORIZED, { code: "invalid_username", message: "Unknown username." })), { message: MESSAGES.wpUser });
  await assert.rejects(say(json(NOT_FOUND, { code: "rest_no_route" })), { message: MESSAGES.wpNotWordPress });
  await assert.rejects(say(new Response("<html>a shop</html>", { status: OK })), { message: MESSAGES.wpNotWordPress }, "a site that isn't WordPress");
  await assert.rejects(say(new TypeError("fetch failed")), { message: MESSAGES.wpNoAnswer });
  await assert.rejects(say(new Response(null, { status: MOVED, headers: { location: "https://www.acme.com/blog/wp-json/wp/v2/users/me" } })), { message: "That address moves to www.acme.com/blog. Enter that one." });
});

test("WordPress: publishing makes the page, then updates the same one, and makes it again when it was deleted", async () => {
  const made = fakeFetch([json(CREATED, { id: WP_ID, link: "https://acme.com/blog/spring/" })]);
  const html = '<link rel="stylesheet" href="https://app.tryclaritia.com/pages/site.css"><div>Hi</div>';
  assert.deepEqual(await wordpressPublish(WP, { title: "Spring", slug: "spring", html, remoteId: null }, made.f), { id: "42", link: "https://acme.com/blog/spring/" });
  const sent = made.calls[0]!;
  assert.deepEqual([sent.method, sent.url], ["POST", "https://acme.com/blog/wp-json/wp/v2/pages"]);
  assert.deepEqual(sent.body, { title: "Spring", slug: "spring", status: "publish", content: `<!-- wp:html -->\n${html}\n<!-- /wp:html -->` });

  const updated = fakeFetch([json(OK, { id: WP_ID, link: "https://acme.com/blog/spring/" })]);
  await wordpressPublish(WP, { title: "Spring", slug: "spring", html, remoteId: "42" }, updated.f);
  assert.equal(updated.calls[0]!.url, "https://acme.com/blog/wp-json/wp/v2/pages/42");

  const again = fakeFetch([json(NOT_FOUND, { code: "rest_post_invalid_id" }), json(CREATED, { id: WP_NEW_ID, link: "https://acme.com/blog/spring-2/" })]);
  assert.equal((await wordpressPublish(WP, { title: "Spring", slug: "spring", html, remoteId: "42" }, again.f)).id, "43");
  assert.equal(again.calls[1]!.url, "https://acme.com/blog/wp-json/wp/v2/pages");

  const refused = fakeFetch([json(UNAUTHORIZED, { code: "incorrect_password" })]);
  await assert.rejects(wordpressPublish(WP, { title: "Spring", slug: "spring", html, remoteId: null }, refused.f), { message: "WordPress rejected the password." });
});

// Shopify ----------------------------------------------------------------------------------------------------------

const SHOP = { shop: "acme.myshopify.com", token: "shpat_test" };
const scopes = (...handles: string[]) => json(OK, { data: { shop: { name: "Acme", primaryDomain: { host: "shop.acme.com" } }, currentAppInstallation: { accessScopes: handles.map((handle) => ({ handle })) } } });

test("Shopify: the token is checked, and an app without the page permission says which to add", async () => {
  const ok = fakeFetch([scopes("read_customers", "write_online_store_pages")]);
  assert.deepEqual(await shopifyCheck(SHOP, ok.f), { name: "Acme", host: "shop.acme.com" });
  assert.equal(ok.calls[0]!.url, "https://acme.myshopify.com/admin/api/2025-01/graphql.json");
  assert.equal(ok.calls[0]!.headers.get("x-shopify-access-token"), "shpat_test");
  const missing = fakeFetch([scopes("read_customers")]);
  await assert.rejects(shopifyCheck(SHOP, missing.f), { message: "Your Shopify app needs the write_online_store_pages permission." });
  const wrong = fakeFetch([json(UNAUTHORIZED, { errors: "[API] Invalid API key or access token" })]);
  await assert.rejects(shopifyCheck(SHOP, wrong.f), { message: MESSAGES.shopToken });
});

test("Shopify: publishing makes the page on the store's own domain, updates it, and a missing scope is the plain line", async () => {
  const created = { data: { pageCreate: { page: { id: "gid://shopify/Page/9", handle: "spring" }, userErrors: [] } } };
  const host = { data: { shop: { primaryDomain: { host: "shop.acme.com" } } } };
  const made = fakeFetch([json(OK, created), json(OK, host)]);
  assert.deepEqual(await shopifyPublish(SHOP, { title: "Spring", handle: "spring", html: "<div>Hi</div>", remoteId: null }, made.f), { id: "gid://shopify/Page/9", link: "https://shop.acme.com/pages/spring" });
  const vars = (made.calls[0]!.body as { query: string; variables: { page: Record<string, unknown> } });
  assert.ok(vars.query.includes("pageCreate"));
  assert.deepEqual(vars.variables.page, { title: "Spring", handle: "spring", body: "<div>Hi</div>", isPublished: true });

  const updated = fakeFetch([json(OK, { data: { pageUpdate: { page: { id: "gid://shopify/Page/9", handle: "spring" }, userErrors: [] } } }), json(OK, host)]);
  await shopifyPublish(SHOP, { title: "Spring", handle: "spring", html: "<div>Hi</div>", remoteId: "gid://shopify/Page/9" }, updated.f);
  assert.ok((updated.calls[0]!.body as { query: string }).query.includes("pageUpdate"));

  const gone = fakeFetch([json(OK, { data: { pageUpdate: { page: null, userErrors: [{ field: ["id"], message: "Page does not exist" }] } } }), json(OK, created), json(OK, host)]);
  assert.equal((await shopifyPublish(SHOP, { title: "Spring", handle: "spring", html: "x", remoteId: "gid://shopify/Page/1" }, gone.f)).id, "gid://shopify/Page/9");

  const denied = { errors: [{ message: "Access denied for pageCreate field. Required access: `write_online_store_pages` access scope.", extensions: { code: "ACCESS_DENIED" } }] };
  const noScope = fakeFetch([json(OK, denied)]);
  await assert.rejects(shopifyPublish(SHOP, { title: "Spring", handle: "spring", html: "x", remoteId: null }, noScope.f), { message: "Your Shopify app needs the write_online_store_pages permission." });
  const taken = fakeFetch([json(OK, { data: { pageCreate: { page: null, userErrors: [{ field: ["handle"], message: "Handle has already been taken" }] } } })]);
  await assert.rejects(shopifyPublish(SHOP, { title: "Spring", handle: "spring", html: "x", remoteId: null }, taken.f), { message: "Shopify said: Handle has already been taken" });
});

// The plain copy ---------------------------------------------------------------------------------------------------

const PARTS: PlainParts = {
  base: BASE,
  id: PAGE_ID,
  slug: "spring-sale",
  blocks: `<section><a href="#form">Go</a><a href="/book/acme/intro">Book</a><img src="https://cdn.acme.com/a.png"><div><claritia-form form-id="${FORM}"></claritia-form></div></section>`,
  css: "/pages/site.css?v=abc123",
  script: "/forms/v1.js",
};
const absoluteOrAnchor = (a: string) => a.startsWith("https://") || a.startsWith("#");

test("the plain copy holds only absolute addresses, its id, the stylesheet, the script and the visit image", () => {
  const doc = plainDocument({ ...PARTS, title: "Spring | Acme", description: `A "sale" <now>`, canonical: "https://acme.com/spring" });
  const body = plainBody(PARTS);
  [doc, body].forEach((html) => {
    const all = addressesOf(html);
    assert.ok(all.length >= AT_LEAST_ADDRESSES);
    assert.deepEqual(all.filter((a) => !absoluteOrAnchor(a)), [], "no address that depends on the site it's on");
    assert.ok(html.includes(`<meta name="claritia-page" content="${PAGE_ID}">`));
    assert.ok(all.includes(`${BASE}/pages/site.css?v=abc123`));
    assert.ok(all.includes(`${BASE}/forms/v1.js`));
    assert.ok(all.includes(`${BASE}/api/pages/v/spring-sale`), "the visit image");
    assert.ok(all.includes(`${BASE}/book/acme/intro`), "a booking link made absolute");
    assert.ok(html.includes('class="claritia-page"'));
  });
  assert.ok(doc.startsWith("<!doctype html>"));
  assert.ok(doc.includes("<title>Spring | Acme</title>"));
  assert.ok(doc.includes('content="A &quot;sale&quot; &lt;now&gt;"'), "words are escaped");
  assert.ok(doc.includes('<link rel="canonical" href="https://acme.com/spring">'));
  assert.ok(!body.includes("<html"), "the body part is only the part");
  assert.ok(!plainBody({ ...PARTS, script: null }).includes("<script"), "no form, no script");
  assert.equal(absolutize('<a href="/x"><img src="//cdn.com/y"><a href="https://a.com">', BASE), `<a href="${BASE}/x"><img src="//cdn.com/y"><a href="https://a.com">`);
});

test("the page's title and description come from the hero, as on /l/<slug>", () => {
  const doc = { v: 1 as const, blocks: [{ id: "h", type: "hero" as const, heading: "Try a class", line: "Free this week", button: "", link: "" }] };
  assert.deepEqual(pageTitle(doc, "Spring", "Acme"), { title: "Try a class | Acme", description: "Free this week" });
  assert.deepEqual(pageTitle({ v: 1, blocks: [] }, "Spring", ""), { title: "Spring", description: "" });
});

test("the blocks are drawn as HTML: text escaped, attributes named as HTML, inner HTML kept, empty tags closed", () => {
  const Card = ({ title }: { title: string }) => createElement("div", { className: "rounded-xl p-5", id: "c1" }, createElement("h2", null, title), null, false, [createElement("span", { key: "a" }, AT_LEAST_ADDRESSES)]);
  const tree = createElement(Fragment, null, createElement(Card, { title: "Fish & <chips>" }), createElement("img", { src: "https://a.com/x.png", alt: 'say "hi"', loading: "lazy" }), createElement("div", { dangerouslySetInnerHTML: { __html: `<claritia-form form-id="${FORM}"></claritia-form>` } }), createElement("a", { href: "#form", onClick: () => undefined, style: { backgroundColor: "red" } }, "Go"));
  assert.equal(
    renderMarkup(tree),
    `<div class="rounded-xl p-5" id="c1"><h2>Fish &amp; &lt;chips&gt;</h2><span>5</span></div><img src="https://a.com/x.png" alt="say &quot;hi&quot;" loading="lazy"><div><claritia-form form-id="${FORM}"></claritia-form></div><a href="#form" style="background-color:red">Go</a>`,
  );
  assert.throws(() => renderMarkup({ not: "an element" }), { message: "renderMarkup: not a React element" });
  const UsesHook = () => {
    throw new TypeError("useState is not a function");
  };
  assert.throws(() => renderMarkup(createElement(UsesHook)), { message: "useState is not a function" }, "a block it can't draw fails loudly");
});

// The embed --------------------------------------------------------------------------------------------------------

type FakeEl = { attrs: Record<string, string>; style: Record<string, string>; children: FakeEl[]; src?: string; title?: string; contentWindow?: object; getAttribute: (n: string) => string | null; setAttribute: (n: string, v: string) => void; appendChild: (c: FakeEl) => void };
function el(attrs: Record<string, string> = {}): FakeEl {
  const e: FakeEl = {
    attrs: { ...attrs },
    style: {},
    children: [],
    getAttribute: (n) => e.attrs[n] ?? null,
    setAttribute: (n, v) => void (e.attrs[n] = v),
    appendChild: (c) => void e.children.push(c),
  };
  return e;
}

test("the embed: each div becomes an iframe of /l/<slug>?embed=1 that grows to the height its page posts", () => {
  const divs = [el({ "data-claritia-page": "spring-sale" }), el({ "data-claritia-page": "bad slug!" })];
  const listeners: Record<string, (e: unknown) => void> = {};
  const document = { readyState: "complete", querySelectorAll: () => divs, createElement: () => Object.assign(el(), { contentWindow: {} }), addEventListener: () => undefined };
  const window = { addEventListener: (t: string, fn: (e: unknown) => void) => void (listeners[t] = fn) };
  new Function("window", "document", embedScript(BASE))(window, document);
  const frame = divs[0]!.children[0]!;
  assert.equal(frame.src, `${BASE}/l/spring-sale?embed=1`);
  assert.equal(frame.style.height, `${START_HEIGHT_PX}px`);
  assert.equal(divs[1]!.children.length, 0, "an address that isn't one gets nothing");
  const post = (data: unknown, o: { origin?: string; source?: object } = {}) => listeners.message!({ origin: o.origin ?? BASE, source: o.source ?? frame.contentWindow, data });
  post({ type: HEIGHT_MESSAGE, slug: "spring-sale", height: PAGE_HEIGHT });
  assert.equal(frame.style.height, `${ROUNDED_HEIGHT}px`);
  post({ type: HEIGHT_MESSAGE, slug: "spring-sale", height: SMALL }, { origin: "https://evil.com" });
  post({ type: HEIGHT_MESSAGE, slug: "spring-sale", height: SMALL }, { source: {} });
  post({ type: HEIGHT_MESSAGE, slug: "other-page", height: SMALL });
  post({ type: "something-else", height: SMALL });
  post({ type: HEIGHT_MESSAGE, slug: "spring-sale", height: NEGATIVE });
  assert.equal(frame.style.height, `${ROUNDED_HEIGHT}px`, "only its own page, from the app, with a real height");
  post({ type: HEIGHT_MESSAGE, slug: "spring-sale", height: MAX_HEIGHT_PX * TWICE });
  assert.equal(frame.style.height, `${MAX_HEIGHT_PX}px`);
  // Run again (a site that loads the script twice): no second iframe.
  new Function("window", "document", embedScript(BASE))(window, document);
  assert.equal(divs[0]!.children.length, 1);
});

test("the embedded page posts its <main>'s height to the site around it", () => {
  const posted: unknown[] = [];
  const main = { getBoundingClientRect: () => ({ height: PAGE_HEIGHT }) };
  const document = { querySelector: () => main };
  const window = { parent: { postMessage: (m: unknown, to: string) => posted.push([m, to]) }, addEventListener: () => undefined };
  new Function("window", "document", "ResizeObserver", heightScript("spring-sale"))(window, document, undefined);
  assert.deepEqual(posted, [[{ type: HEIGHT_MESSAGE, slug: "spring-sale", height: ROUNDED_HEIGHT }, "*"]]);
});

// Check now --------------------------------------------------------------------------------------------------------

test("Check now finds the page by its id, or an embed by its div, and nothing else counts", async () => {
  const page = { id: PAGE_ID, slug: "spring-sale", embed: false };
  assert.ok(showsPage(`<head><meta content='${PAGE_ID}' name='claritia-page'></head>`, page));
  assert.ok(showsPage(`<div class="claritia-page" data-claritia-page-id="${PAGE_ID}">`, page), "a site that drops <meta> from page content");
  assert.ok(!showsPage(`<meta name="claritia-page" content="another-id">`, page));
  assert.ok(!showsPage(`<p>${PAGE_ID}</p>`, page));
  assert.ok(showsPage(`<div data-claritia-page="spring-sale"></div>`, { ...page, embed: true }));
  assert.ok(!showsPage(`<div data-claritia-page="spring"></div>`, { ...page, embed: true }));

  const pub = async () => false;
  const found = fakeFetch([new Response(null, { status: MOVED, headers: { location: "/spring/" } }), new Response(`<meta name="claritia-page" content="${PAGE_ID}">`, { status: OK })]);
  assert.deepEqual(await checkPlace("acme.com/spring", page, { fetcher: found.f, isPrivate: pub }), { ok: true, error: null });
  assert.deepEqual(found.calls.map((c) => c.url), ["https://acme.com/spring", "https://acme.com/spring/"]);
  const other = fakeFetch([new Response("<html>Their old page</html>", { status: OK })]);
  assert.deepEqual(await checkPlace("acme.com/spring", page, { fetcher: other.f, isPrivate: pub }), { ok: false, error: "That URL doesn't display this page yet." });
  const missing = fakeFetch([new Response("nope", { status: NOT_FOUND })]);
  assert.deepEqual(await checkPlace("acme.com/spring", page, { fetcher: missing.f, isPrivate: pub }), { ok: false, error: "This URL returned 404." });
  const down = fakeFetch([new TypeError("fetch failed")]);
  assert.deepEqual(await checkPlace("acme.com/spring", page, { fetcher: down.f, isPrivate: pub }), { ok: false, error: "acme.com/spring didn't respond." });
  // A redirect to a private address is never fetched.
  const inside = fakeFetch([new Response(null, { status: MOVED, headers: { location: "http://10.0.0.5/admin" } })]);
  assert.deepEqual(await checkPlace("acme.com/spring", page, { fetcher: inside.f, isPrivate: async (h) => h === "10.0.0.5" }), { ok: false, error: "This URL isn't publicly accessible." });
  assert.equal(inside.calls.length, 1);
  assert.deepEqual(await checkPlace(null, page, { fetcher: inside.f, isPrivate: pub }), { ok: false, error: "Add the URL of the page first." });
});

// The stylesheet ---------------------------------------------------------------------------------------------------

test("the stylesheet is scoped to the page, out of its layers, and in px at the app's 14px", () => {
  const ROOT = ":is(.claritia-page,#claritia-page-scope)";
  assert.equal(scoped(":root"), ROOT);
  assert.equal(scoped("html"), ROOT);
  assert.equal(scoped(".hover\\:bg-brand-hover:hover"), `${ROOT} .hover\\:bg-brand-hover:hover`);
  const css = scopeCss(postcss.parse("@layer theme, base;@layer base{h2{margin:0}}@layer utilities{.p-5{padding:calc(.25rem * 5)}}@media (width>=40rem){.sm\\:text-5xl{font-size:3rem}}@keyframes x{from{opacity:0}}:root,:host{--a:1rem}")).toString();
  assert.equal(css.includes("@layer"), false, "no cascade layers: a site's own rules can't win by being unlayered");
  assert.ok(css.includes(`${ROOT} h2{margin:0}`), "weighed as an id, so a theme's `.entry-content h2` loses");
  assert.ok(css.includes(`${ROOT} .p-5{padding:calc(3.5px * 5)}`));
  assert.ok(css.includes(`@media (width>=40rem){${ROOT} .sm\\:text-5xl{font-size:42px}}`), "breakpoints stay as the browser reads them");
  assert.ok(css.includes("@keyframes x{from{opacity:0}}"));
  assert.ok(css.includes(`${ROOT}{--a:14px}`));
});

test("a WordPress page whose answer was lost is found by the next publish, not made again", async () => {
  const pages: { id: number; slug: string; content: { raw: string } }[] = [{ id: 7, slug: "spring", content: { raw: "Their own page" } }];
  let lose = true;
  const site = (async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    if (init.method !== "POST") return Response.json(pages.filter((p) => u.searchParams.get("slug")!.split(",").includes(p.slug)));
    const { content } = JSON.parse(String(init.body)) as { content: string };
    const id = Number(u.pathname.split("/pages/")[1]);
    const page = pages.find((p) => p.id === id) ?? { id: 8, slug: "spring-2", content: { raw: "" } };
    if (!id) pages.push(page);
    page.content = { raw: content };
    if (lose) throw new DOMException("timeout", "TimeoutError");
    return Response.json({ id: page.id, link: "https://acme.com/spring-2/" });
  }) as typeof fetch;
  const publish = (words: string) => wordpressPublish(WP, { id: "lp_1", title: "Spring", slug: "spring", html: `<div data-claritia-page-id="lp_1">${words}</div>`, remoteId: null }, site);
  await assert.rejects(publish("one"));
  lose = false;
  assert.equal((await publish("two")).id, "8");
  assert.equal(pages.length, 2);
  assert.ok(pages[1]!.content.raw.includes("two"));
  assert.equal(pages[0]!.content.raw, "Their own page");
});

test("after switching WordPress sites, the page with the old one's number there is left alone", async () => {
  const pages: Record<string, { slug: string; raw: string }> = { "42": { slug: "about", raw: "<p>Someone's About page</p>" } };
  const site = (async (url: string | URL, init?: RequestInit) => {
    const u = new URL(String(url));
    const id = u.pathname.split("/pages/")[1];
    if (init?.method === "POST") {
      const at = id ?? "77";
      const b = JSON.parse(String(init.body)) as { slug: string; content: string };
      pages[at] = { slug: b.slug, raw: b.content };
      return Response.json({ id: Number(at), link: `https://acme.com/${b.slug}/` });
    }
    const show = (k: string) => ({ id: Number(k), content: { raw: pages[k]!.raw } });
    if (id) return pages[id] ? Response.json(show(id)) : Response.json({ code: "rest_post_invalid_id" }, { status: 404 });
    const slugs = u.searchParams.get("slug")!.split(",");
    return Response.json(Object.keys(pages).filter((k) => slugs.includes(pages[k]!.slug)).map(show));
  }) as typeof fetch;
  const publish = (remoteId: string) => wordpressPublish(WP, { id: "lp_1", title: "Spring", slug: "spring", html: '<div data-claritia-page-id="lp_1">Hi</div>', remoteId }, site);
  assert.equal((await publish("42")).id, "77");
  assert.equal(pages["42"]!.raw, "<p>Someone's About page</p>");
  assert.equal((await publish("77")).id, "77", "ours is updated where it is");
  assert.equal(Object.keys(pages).length, 2);
});
