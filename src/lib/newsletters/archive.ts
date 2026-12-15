// The public archive (docs/newsletter-plan.md N2): an issue's "View in browser" link, added at send, and the issue as
// a web page. The page shows the issue as written, never one reader's copy: conditions see no values and merge fields
// show their fallbacks, so no reader's name or address can ever be on it.

import { applyConditions } from "../design/email/compile.ts";
import { fillMerge } from "../workflows/merge.ts";
import { homePath, issuePath, rssPath, subscribePath } from "./paths.ts";

const WEB_START = "<!--clr-web-->";
const WEB_END = "<!--/clr-web-->";
const PREF_START = "<!--clr-pref-->";
const PREF_END = "<!--/clr-pref-->";
// The link block between its markers, whatever is inside: "<!--clr-web--><div>..</div><!--/clr-web-->".
const WEB_BLOCK = /<!--clr-web-->[\s\S]*?<!--\/clr-web-->/g;
// The same for the "Manage what you get" line at the end: "<!--clr-pref--><div>..</div><!--/clr-pref-->".
const PREF_BLOCK = /<!--clr-pref-->[\s\S]*?<!--\/clr-pref-->/g;
const ACT_START = "<!--clr-act-->";
const ACT_END = "<!--/clr-act-->";
// The Like, Comment and Share line: "<!--clr-act--><div>..</div><!--/clr-act-->".
// https://regex101.com/?regex=%3C!--clr-act--%3E%5B%5Cs%5CS%5D*%3F%3C!--%5C%2Fclr-act--%3E&testString=%3C!--clr-act--%3E%3Cdiv%3Ex%3C%2Fdiv%3E%3C!--%2Fclr-act--%3E
const ACT_BLOCK = /<!--clr-act-->[\s\S]*?<!--\/clr-act-->/g;
// An opening body tag with any attributes: "<body style='margin:0'>" but not "<bodyx>".
const BODY_OPEN = /<body(\s[^>]*)?>/i;
const HEAD_CLOSE = /<\/head>/i;
const BODY_CLOSE = /<\/body>/i;

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The small "View in browser" line at the top of an issue. Its address is a merge field's fallback, so the send
 * fills it in for everyone and click tracking leaves it alone: the issue's own links keep their places and counts. */
export const webLinkBlock = (url: string) =>
  `${WEB_START}<div style="padding:10px 16px;text-align:center;font:12px/1.5 -apple-system,Segoe UI,Arial,sans-serif;color:#6b7280"><a href="{{web_url|${esc(url).replace(/[{}|]/g, "")}}}" style="color:#6b7280;text-decoration:underline">View in browser</a></div>${WEB_END}`;

/** The "Manage what you get" line at the end of an issue: the send fills {{preferences_url}} with the reader's own
 * preference page (184), and click tracking leaves it alone. */
export const prefLinkBlock = () =>
  `${PREF_START}<div style="padding:12px 16px 20px;text-align:center;font:12px/1.5 -apple-system,Segoe UI,Arial,sans-serif;color:#6b7280"><a href="{{preferences_url}}" style="color:#6b7280;text-decoration:underline">Manage what you get</a></div>${PREF_END}`;

/** A post's Like, Comment and Share line, above "Manage what you get": the send fills each reader's own links. */
export function postActionsBlock(comments: boolean): string {
  const pill = (href: string, label: string) =>
    `<a href="${href}" style="display:inline-block;margin:4px;padding:8px 16px;border-radius:999px;border:1px solid #e5e5e2;color:#0a0a0a;text-decoration:none;font:500 14px/1.2 -apple-system,Segoe UI,Arial,sans-serif">${label}</a>`;
  const links = [pill("{{like_url}}", "Like"), comments ? pill("{{comment_url}}", "Comment") : "", pill("{{share_url}}", "Share")].join("");
  return `${ACT_START}<div style="padding:16px 16px 4px;text-align:center">${links}</div>${ACT_END}`;
}

export const stripWebLink = (html: string) => html.replace(WEB_BLOCK, "").replace(PREF_BLOCK, "").replace(ACT_BLOCK, "");

/** The issue with its "View in browser" link first in the body and "Manage what you get" last (once, however often
 * it's sent). */
export function addWebLink(html: string, url: string, post?: { comments: boolean }): string {
  const clean = stripWebLink(html);
  const block = webLinkBlock(url);
  const top = BODY_OPEN.test(clean) ? clean.replace(BODY_OPEN, (b) => `${b}${block}`) : `${block}${clean}`;
  const end = `${post ? postActionsBlock(post.comments) : ""}${prefLinkBlock()}`;
  return BODY_CLOSE.test(top) ? top.replace(BODY_CLOSE, `${end}</body>`) : `${top}${end}`;
}

/** The web address of an issue sent to a newsletter. */
export const issueUrl = (base: string, slug: string, subject: string, id: string) => `${base}${issuePath(slug, subject, id)}`;

export type PublicPub = { slug: string; name: string; description: string | null; logo_url: string | null; double_opt_in?: boolean; noindex?: boolean; rss_on?: boolean };

const RSS_ITEMS = 50;
const ISO_DATE = 10;
export type PublicIssue = { id: string; at: string; subject: string; preheader: string; html: string; address: string | null };

/** The issue's own html as anyone may see it: no link to the web copy, no condition met, fallbacks for every merge
 * field, and the unsubscribe link pointed at the newsletter's home. */
// A Recommendations block's Join link (newsletterBlocks.ts): "{{join.0a1b…}}" with 32 hex digits matches; "{{join.x}}" doesn't.
// https://regex101.com/?regex=%5C%7B%5C%7Bjoin%5C.(%5B0-9a-f%5D%7B32%7D)%5C%7D%5C%7D&testString=%7B%7Bjoin.0123456789abcdef0123456789abcdef%7D%7D
const JOIN_TAG = /\{\{join\.([0-9a-f]{32})\}\}/g;
// A Referral block's link: "{{referral_link}}" matches; "{{referral_count}}" doesn't.
// https://regex101.com/?regex=%5C%7B%5C%7Breferral_link%5C%7D%5C%7D&testString=%7B%7Breferral_link%7D%7D
const REFERRAL_TAG = /\{\{referral_link\}\}/g;
// The newsletter's home at the end of its address: "/n/news" in "https://x.com/n/news"; nothing in "https://x.com".
// https://regex101.com/?regex=%5C%2Fn%5C%2F%5B%5E%2F%5D%2B%24&testString=https%3A%2F%2Fx.com%2Fn%2Fnews
const HOME_PART = /\/n\/[^/]+$/;

/**
 * The issue as a web page shows it. `vars` holds only `paid` ("yes" for a reader who pays for this post), so the
 * part under a Paywall line shows to them; nothing else of a reader's is ever on the page. A Join in a
 * Recommendations block opens that newsletter's page (/j/web), a Referral block's link the newsletter's home.
 */
export function publicIssueHtml(html: string, home: string, address: string | null, vars: { paid?: string } = {}): string {
  let out = stripWebLink(html);
  out = applyConditions(out, { paid: vars.paid === "yes" ? "yes" : "" });
  const base = home.replace(HOME_PART, "");
  out = out.replace(JOIN_TAG, (_, hex: string) => esc(`${base}/j/web/${hex}`)).replace(REFERRAL_TAG, esc(home));
  out = out.replace(/\{\{unsubscribe_url\}\}/g, esc(home)).replace(/\{\{company_address\}\}/g, esc((address ?? "").replace(/\s+/g, " ").trim()));
  return fillMerge(out, {});
}

export const dateWords = (iso: string) => new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

const FONT = "Inter,ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
const ROBOTS_OFF = `<meta name="robots" content="noindex">`;

/** The subscribe box shown under an issue and on the archive's home. */
export function subscribeBox(base: string, pub: PublicPub, from: { post?: string; ref?: string } = {}): string {
  const extra = `${from.post ? `<input type="hidden" name="post" value="${esc(from.post)}">` : ""}${from.ref ? `<input type="hidden" name="ref" value="${esc(from.ref)}">` : ""}`;
  return `<form class="sub-form" action="${esc(base)}${subscribePath(pub.slug)}" method="post">
<input type="hidden" name="source" value="archive">${extra}<input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="trap">
<input type="email" name="email" required placeholder="you@example.com" aria-label="Email address" autocomplete="email">
<button type="submit">Subscribe</button></form>`;
}

function logoTag(pub: { name: string; logo_url: string | null }, size: number): string {
  if (pub.logo_url) return `<img class="logo" src="${esc(pub.logo_url)}" alt="" width="${size}" height="${size}" style="width:${size}px;height:${size}px">`;
  return `<span class="logo letter" aria-hidden="true" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.42)}px">${esc(pub.name.slice(0, 1).toUpperCase())}</span>`;
}

/** Head tags for search and link previews. noindex asks search engines to skip the page. */
export function metaTags(o: { title: string; description: string; url: string; image?: string | null; type: "website" | "article"; noindex?: boolean; rss?: string | null }): string {
  return [
    `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`,
    `<title>${esc(o.title)}</title>`,
    `<meta name="description" content="${esc(o.description)}">`,
    o.noindex ? ROBOTS_OFF : "",
    `<link rel="canonical" href="${esc(o.url)}">`,
    o.rss ? `<link rel="alternate" type="application/rss+xml" title="${esc(o.title)}" href="${esc(o.rss)}">` : "",
    `<meta property="og:type" content="${o.type}"><meta property="og:title" content="${esc(o.title)}"><meta property="og:description" content="${esc(o.description)}"><meta property="og:url" content="${esc(o.url)}">`,
    o.image ? `<meta property="og:image" content="${esc(o.image)}">` : "",
    `<meta name="twitter:card" content="summary">`,
  ].join("");
}

// The issue page's own parts. The issue keeps the look it was sent with, so these sit in light colors whatever the
// reader's system is, and their class names start with clr- so the issue's own styles can't reach them.
const ISSUE_STYLE = `<style>
body{margin:0}
.clr-top{background:#fff;border-bottom:1px solid #ececea;font:14px/1.4 ${FONT};color:#0a0a0a}
.clr-top-in{max-width:600px;margin:0 auto;padding:12px 16px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 16px}
.clr-home{display:inline-flex;align-items:center;gap:10px;min-width:0;color:#0a0a0a;text-decoration:none;font-weight:500;overflow-wrap:anywhere}
.clr-home:hover span{text-decoration:underline}
.clr-date{color:#5f5f5c;font-size:13px}
.clr-top .logo{display:block;flex:none;border-radius:6px;object-fit:cover}
.clr-top .letter{display:grid;place-items:center;background:#f0f0ed;color:#5f5f5c;font-weight:500}
.clr-end{max-width:600px;margin:40px auto 56px;padding:0 16px;font:15px/1.5 ${FONT};color:#0a0a0a}
.clr-card{background:#fff;border-radius:12px;box-shadow:0 0 0 1px rgb(10 10 10/.08),0 1px 2px rgb(10 10 10/.04);padding:20px}
.clr-card h2{margin:0 0 4px;font-size:16px;font-weight:600;letter-spacing:-.01em}
.clr-card p{margin:0 0 14px;color:#5f5f5c;font-size:14px}
.clr-end .sub-form{display:flex;flex-wrap:wrap;gap:8px;margin:0}
.clr-end .trap{position:absolute;left:-9999px}
.clr-end input[type=email]{flex:1 1 220px;min-width:0;height:40px;padding:0 12px;border:0;border-radius:8px;box-shadow:0 0 0 1px rgb(10 10 10/.14);font:14px ${FONT};background:#fff;color:#0a0a0a;outline:none}
.clr-end input[type=email]:focus{box-shadow:0 0 0 1px rgb(10 10 10/.4)}
.clr-end button{height:40px;padding:0 18px;border:0;border-radius:999px;background:#0a0a0a;color:#fff;font:500 14px ${FONT};cursor:pointer}
.clr-end button:focus-visible,.clr-home:focus-visible,.clr-more:focus-visible{outline:2px solid #1f8a5b;outline-offset:2px}
.clr-more{display:inline-block;margin-top:16px;color:#5f5f5c;font-size:14px}
</style>`;

/** One issue as a web page: a slim line with the newsletter and the date, the issue as sent, then a subscribe card. */
export function issuePage(base: string, pub: PublicPub, issue: PublicIssue, custom?: { foot: string; head: string; html?: string; top?: string; paid?: boolean; seo?: { title: string; description: string; image: string | null; url: string } }): string {
  const home = `${base}${homePath(pub.slug)}`;
  const url = custom?.seo?.url ?? issueUrl(base, pub.slug, issue.subject, issue.id);
  const body = custom?.html ?? publicIssueHtml(issue.html, home, issue.address, { paid: custom?.paid ? "yes" : "" });
  const description = (custom?.seo?.description || issue.preheader || pub.description || `${issue.subject}, from ${pub.name}`).slice(0, 300);
  const rss = pub.rss_on === false ? null : `${base}${rssPath(pub.slug)}`;
  const head = metaTags({ title: `${custom?.seo?.title || issue.subject} · ${pub.name}`, description, url, image: custom?.seo?.image ?? pub.logo_url, type: "article", noindex: pub.noindex, rss }) + `<meta property="article:published_time" content="${esc(issue.at)}">${ISSUE_STYLE}${custom?.head ?? ""}`;
  const bar = `<div class="clr-top"><div class="clr-top-in"><a class="clr-home" href="${esc(home)}">${logoTag(pub, 24)}<span>${esc(pub.name)}</span></a><time class="clr-date" datetime="${esc(issue.at)}">${esc(dateWords(issue.at))}</time></div></div>`;
  const foot = custom?.foot ?? `<div class="clr-end"><div class="clr-card"><h2>Get the next issue</h2><p>${esc(pub.description || `New issues of ${pub.name} by email.`)}</p>${subscribeBox(base, pub)}</div><a class="clr-more" href="${esc(home)}">More issues</a></div>`;
  const withHead = HEAD_CLOSE.test(body) ? body.replace(HEAD_CLOSE, `${head}</head>`) : `<!doctype html><html lang="en"><head>${head}</head><body>${body}</body></html>`;
  const top = `${bar}${custom?.top ?? ""}`;
  const withBar = BODY_OPEN.test(withHead) ? withHead.replace(BODY_OPEN, (b) => `${b}${top}`) : `${top}${withHead}`;
  return BODY_CLOSE.test(withBar) ? withBar.replace(BODY_CLOSE, `${foot}</body>`) : `${withBar}${foot}`;
}

/** The archive's home: the newsletter, the subscribe box and every issue, newest first. */
export function homePage(base: string, pub: PublicPub, issues: { id: string; subject: string; preheader: string; at: string }[], ref = ""): string {
  const url = `${base}${homePath(pub.slug)}`;
  const description = (pub.description || `Every issue of ${pub.name}.`).slice(0, 300);
  const rss = pub.rss_on === false ? null : `${base}${rssPath(pub.slug)}`;
  const list = issues.length
    ? `<ul class="issues">${issues
        .map((i) => `<li><a href="${esc(issueUrl(base, pub.slug, i.subject, i.id))}"><span class="t">${esc(i.subject)}</span>${i.preheader ? `<span class="p">${esc(i.preheader)}</span>` : ""}<time class="d" datetime="${esc(i.at)}">${esc(shortDate(i.at))}</time></a></li>`)
        .join("")}</ul>`
    : `<p class="none">The first issue is on its way.</p>`;
  return shell(
    metaTags({ title: pub.name, description, url, image: pub.logo_url, type: "website", noindex: pub.noindex, rss }),
    `<header class="home">${logoTag(pub, 56)}<h1>${esc(pub.name)}</h1>${pub.description ? `<p class="lead">${esc(pub.description)}</p>` : ""}<div class="sub">${subscribeBox(base, pub, { ref })}</div></header><h2 class="label">${issues.length ? "Issues" : ""}</h2>${list}${rss ? `<p class="feed"><a href="${esc(rss)}">RSS</a></p>` : ""}`,
  );
}

/** A short message page (subscribed, check your inbox, link not valid), with the newsletter it's about on top. */
export function notePage(title: string, words: string, extra = "", pub?: { name: string; logo_url: string | null; home?: string | null } | null): string {
  const who = pub ? `<p class="who">${pub.home ? `<a href="${esc(pub.home)}">` : ""}${logoTag(pub, 28)}<span>${esc(pub.name)}</span>${pub.home ? "</a>" : ""}</p>` : "";
  return shell(`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${ROBOTS_OFF}<title>${esc(title)}</title>`, `<section class="note">${who}<h1>${esc(title)}</h1><p class="lead">${esc(words)}</p>${extra}</section>`);
}

/** Pages in the reader's own light or dark: the archive home, messages and the preference page. */
export function shell(head: string, body: string, wide = false): string {
  return `<!doctype html><html lang="en"><head>${head}<style>
:root{color-scheme:light dark;--paper:#fafaf9;--card:#fff;--ink:#0a0a0a;--muted:#5f5f5c;--line:#e7e7e4;--ring:rgb(10 10 10/.14);--hover:rgb(10 10 10/.03);--focus:#1f8a5b;--chip:#f0f0ed}
@media (prefers-color-scheme:dark){:root{--paper:#121211;--card:#1c1c1a;--ink:#f5f5f3;--muted:#a8a8a3;--line:rgb(242 241 237/.1);--ring:rgb(242 241 237/.18);--hover:rgb(242 241 237/.05);--chip:#2a2a27}}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.55 ${FONT};-webkit-font-smoothing:antialiased}
main{max-width:${wide ? 560 : 640}px;margin:0 auto;padding:56px 20px 64px}
.logo{display:block;border-radius:10px;object-fit:cover}
.letter{display:grid;place-items:center;background:var(--chip);color:var(--muted);font-weight:500;border-radius:10px}
.home .logo{margin:0 0 20px}
h1{font-size:30px;line-height:1.15;font-weight:600;letter-spacing:-.03em;margin:0 0 8px;overflow-wrap:anywhere;text-wrap:balance}
.lead{margin:0 0 20px;color:var(--muted);overflow-wrap:anywhere;text-wrap:pretty}
.sub{margin:0 0 48px}
.label{font-size:13px;font-weight:500;color:var(--muted);margin:0 0 4px}
.issues{list-style:none;margin:0;padding:0}
.issues li{border-top:1px solid var(--line)}
.issues li:last-child{border-bottom:1px solid var(--line)}
.issues a{display:grid;grid-template-columns:1fr auto;gap:2px 16px;padding:16px 0;color:inherit;text-decoration:none}
.issues a:hover .t{text-decoration:underline}
.t{font-weight:500;overflow-wrap:anywhere}.p{grid-column:1;color:var(--muted);font-size:14px;overflow-wrap:anywhere}
.d{grid-column:2;grid-row:1;color:var(--muted);font-size:13px;font-variant-numeric:tabular-nums;white-space:nowrap}
.none{color:var(--muted);margin:0}
.feed{margin:24px 0 0;font-size:13px}.feed a{color:var(--muted)}
.note{background:var(--card);border-radius:16px;box-shadow:0 0 0 1px var(--line);padding:28px;margin-top:6vh}
.note h1{font-size:24px}
.note .lead{margin-bottom:20px}
.who{margin:0 0 20px;font-weight:500}
.who,.who a{display:flex;align-items:center;gap:10px;color:inherit;text-decoration:none}
.who .logo,.who .letter{border-radius:8px}
a{color:inherit}
.sub-form{display:flex;flex-wrap:wrap;gap:8px;margin:0}
.trap{position:absolute;left:-9999px}
input[type=email]{flex:1 1 220px;min-width:0;height:40px;padding:0 12px;border:0;border-radius:8px;box-shadow:0 0 0 1px var(--ring);font:14px ${FONT};background:var(--card);color:var(--ink);outline:none}
button,.btn{display:inline-flex;align-items:center;justify-content:center;font:500 14px ${FONT};height:40px;padding:0 18px;border:0;border-radius:999px;background:var(--ink);color:var(--paper);cursor:pointer;text-decoration:none;transition:transform 140ms cubic-bezier(.2,.8,.2,1)}
button:active,.btn:active{transform:scale(.96)}
button.ghost,.btn.ghost{background:transparent;color:var(--ink);box-shadow:0 0 0 1px var(--ring)}
a:focus-visible,button:focus-visible,input:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
.row{display:flex;flex-wrap:wrap;gap:8px}
@media (prefers-reduced-motion:reduce){button,.btn{transition:none}}
</style></head><body><main>${body}</main></body></html>`;
}

/** Headers for archive pages: they sit on the app's own address, so they run no scripts and can't reach the app. */
export const PAGE_HEADERS: Record<string, string> = {
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy": "sandbox allow-forms allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation; script-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
};

const xml = (s: string) => esc(s).replace(/'/g, "&apos;");

/** The RSS feed: the newest 50 issues, each with its subject, address, date and preheader. */
export function rssFeed(base: string, pub: PublicPub, issues: { id: string; subject: string; preheader: string; at: string }[]): string {
  const home = `${base}${homePath(pub.slug)}`;
  const items = issues
    .slice(0, RSS_ITEMS)
    .map((i) => {
      const link = issueUrl(base, pub.slug, i.subject, i.id);
      return `<item><title>${xml(i.subject)}</title><link>${xml(link)}</link><guid isPermaLink="true">${xml(link)}</guid><pubDate>${new Date(i.at).toUTCString()}</pubDate>${i.preheader ? `<description>${xml(i.preheader)}</description>` : ""}</item>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${xml(pub.name)}</title><link>${xml(home)}</link><description>${xml(pub.description || `Every issue of ${pub.name}.`)}</description><atom:link href="${xml(`${base}${rssPath(pub.slug)}`)}" rel="self" type="application/rss+xml"/>${items}</channel></rss>`;
}

/** The sitemap: the home and every issue, or nothing at all when the owner hid the archive from search engines. */
export function sitemap(base: string, pub: PublicPub, issues: { id: string; subject: string; at: string }[]): string {
  const urls = pub.noindex
    ? []
    : [`<url><loc>${xml(`${base}${homePath(pub.slug)}`)}</loc></url>`, ...issues.map((i) => `<url><loc>${xml(issueUrl(base, pub.slug, i.subject, i.id))}</loc><lastmod>${i.at.slice(0, ISO_DATE)}</lastmod></url>`)];
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join("")}</urlset>`;
}
