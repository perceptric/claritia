// The public archive (docs/newsletter-plan.md N2): an issue's "View in browser" link, added at send, and the issue as
// a web page. The page shows the issue as written, never one reader's copy: conditions see no values and merge fields
// show their fallbacks, so no reader's name or address can ever be on it.

import { applyConditions } from "../design/email/compile.ts";
import { fillMerge } from "../workflows/merge.ts";
import { homePath, issuePath, subscribePath } from "./paths.ts";

const WEB_START = "<!--clr-web-->";
const WEB_END = "<!--/clr-web-->";
// The link block between its markers, whatever is inside: "<!--clr-web--><div>..</div><!--/clr-web-->".
const WEB_BLOCK = /<!--clr-web-->[\s\S]*?<!--\/clr-web-->/g;
// An opening body tag with any attributes: "<body style='margin:0'>" but not "<bodyx>".
const BODY_OPEN = /<body(\s[^>]*)?>/i;
const HEAD_CLOSE = /<\/head>/i;
const BODY_CLOSE = /<\/body>/i;

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The small "View in browser" line at the top of an issue. Its address is a merge field's fallback, so the send
 * fills it in for everyone and click tracking leaves it alone: the issue's own links keep their places and counts. */
export const webLinkBlock = (url: string) =>
  `${WEB_START}<div style="padding:10px 16px;text-align:center;font:12px/1.5 -apple-system,Segoe UI,Arial,sans-serif;color:#6b7280"><a href="{{web_url|${esc(url).replace(/[{}|]/g, "")}}}" style="color:#6b7280;text-decoration:underline">View in browser</a></div>${WEB_END}`;

export const stripWebLink = (html: string) => html.replace(WEB_BLOCK, "");

/** The issue with its "View in browser" link first in the body (once, however often it's sent). */
export function addWebLink(html: string, url: string): string {
  const clean = stripWebLink(html);
  const block = webLinkBlock(url);
  return BODY_OPEN.test(clean) ? clean.replace(BODY_OPEN, (b) => `${b}${block}`) : `${block}${clean}`;
}

/** The web address of an issue sent to a newsletter. */
export const issueUrl = (base: string, slug: string, subject: string, id: string) => `${base}${issuePath(slug, subject, id)}`;

export type PublicPub = { slug: string; name: string; description: string | null; logo_url: string | null; double_opt_in?: boolean };
export type PublicIssue = { id: string; at: string; subject: string; preheader: string; html: string; address: string | null };

/** The issue's own html as anyone may see it: no link to the web copy, no condition met, fallbacks for every merge
 * field, and the unsubscribe link pointed at the newsletter's home. */
export function publicIssueHtml(html: string, home: string, address: string | null): string {
  let out = stripWebLink(html);
  out = applyConditions(out, {});
  out = out.replace(/\{\{unsubscribe_url\}\}/g, esc(home)).replace(/\{\{company_address\}\}/g, esc((address ?? "").replace(/\s+/g, " ").trim()));
  return fillMerge(out, {});
}

export const dateWords = (iso: string) => new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

const FONT = "Inter,ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";

/** The subscribe box shown under an issue and on the archive's home. */
export function subscribeBox(base: string, pub: PublicPub): string {
  return `<form action="${esc(base)}${subscribePath(pub.slug)}" method="post" style="display:flex;flex-wrap:wrap;gap:8px;margin:0">
<input type="hidden" name="source" value="archive"><input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px">
<input type="email" name="email" required placeholder="you@example.com" aria-label="Email address" style="flex:1 1 220px;min-width:0;height:40px;padding:0 12px;border:0;border-radius:8px;box-shadow:0 0 0 1px rgb(10 10 10/.14);font:14px ${FONT};background:#fff;color:#0a0a0a">
<button type="submit" style="height:40px;padding:0 18px;border:0;border-radius:999px;background:#0a0a0a;color:#fff;font:500 14px ${FONT};cursor:pointer">Subscribe</button></form>`;
}

function logoTag(pub: PublicPub, size: number): string {
  return pub.logo_url ? `<img src="${esc(pub.logo_url)}" alt="" width="${size}" height="${size}" style="width:${size}px;height:${size}px;border-radius:8px;object-fit:cover">` : "";
}

/** Head tags for search and link previews. */
export function metaTags(o: { title: string; description: string; url: string; image?: string | null; type: "website" | "article" }): string {
  return [
    `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`,
    `<title>${esc(o.title)}</title>`,
    `<meta name="description" content="${esc(o.description)}">`,
    `<link rel="canonical" href="${esc(o.url)}">`,
    `<meta property="og:type" content="${o.type}"><meta property="og:title" content="${esc(o.title)}"><meta property="og:description" content="${esc(o.description)}"><meta property="og:url" content="${esc(o.url)}">`,
    o.image ? `<meta property="og:image" content="${esc(o.image)}">` : "",
    `<meta name="twitter:card" content="${o.image ? "summary" : "summary"}">`,
  ].join("");
}

/** One issue as a web page: the newsletter's bar on top, the issue, then the subscribe box. */
export function issuePage(base: string, pub: PublicPub, issue: PublicIssue): string {
  const home = `${base}${homePath(pub.slug)}`;
  const url = issueUrl(base, pub.slug, issue.subject, issue.id);
  const body = publicIssueHtml(issue.html, home, issue.address);
  const description = (issue.preheader || pub.description || `${issue.subject}, from ${pub.name}`).slice(0, 300);
  const head = metaTags({ title: `${issue.subject} · ${pub.name}`, description, url, image: pub.logo_url, type: "article" }) + `<meta property="article:published_time" content="${esc(issue.at)}"><style>body{margin:0}</style>`;
  const bar = `<div style="background:#f7f7f5;padding:14px 16px;font:14px/1.4 ${FONT};color:#0a0a0a"><div style="max-width:640px;margin:0 auto;display:flex;flex-wrap:wrap;align-items:center;gap:10px"><a href="${esc(home)}" style="display:inline-flex;align-items:center;gap:10px;color:#0a0a0a;text-decoration:none;font-weight:500">${logoTag(pub, 28)}<span>${esc(pub.name)}</span></a><span style="color:#6b6b6b">${esc(dateWords(issue.at))}</span></div></div>`;
  const foot = `<div style="background:#f7f7f5;padding:28px 16px 40px;font:14px/1.5 ${FONT};color:#0a0a0a"><div style="max-width:640px;margin:0 auto"><p style="margin:0 0 12px;font-weight:500">Get the next issue of ${esc(pub.name)}</p>${subscribeBox(base, pub)}<p style="margin:14px 0 0"><a href="${esc(home)}" style="color:#6b6b6b">More issues</a></p></div></div>`;
  const withHead = HEAD_CLOSE.test(body) ? body.replace(HEAD_CLOSE, `${head}</head>`) : `<!doctype html><html lang="en"><head>${head}</head><body>${body}</body></html>`;
  const withBar = BODY_OPEN.test(withHead) ? withHead.replace(BODY_OPEN, (b) => `${b}${bar}`) : `${bar}${withHead}`;
  return BODY_CLOSE.test(withBar) ? withBar.replace(BODY_CLOSE, `${foot}</body>`) : `${withBar}${foot}`;
}

/** The archive's home: the newsletter, the subscribe box and every issue, newest first. */
export function homePage(base: string, pub: PublicPub, issues: { id: string; subject: string; preheader: string; at: string }[]): string {
  const url = `${base}${homePath(pub.slug)}`;
  const description = (pub.description || `Every issue of ${pub.name}.`).slice(0, 300);
  const list = issues.length
    ? issues
        .map((i) => `<li><a href="${esc(issueUrl(base, pub.slug, i.subject, i.id))}"><span class="t">${esc(i.subject)}</span>${i.preheader ? `<span class="p">${esc(i.preheader)}</span>` : ""}<span class="d">${esc(dateWords(i.at))}</span></a></li>`)
        .join("")
    : `<li class="none">The first issue is on its way.</li>`;
  return shell(
    metaTags({ title: pub.name, description, url, image: pub.logo_url, type: "website" }),
    `<header>${logoTag(pub, 48)}<h1>${esc(pub.name)}</h1>${pub.description ? `<p class="lead">${esc(pub.description)}</p>` : ""}<div class="sub">${subscribeBox(base, pub)}</div></header><ul>${list}</ul>`,
  );
}

/** A short message page (subscribed, check your inbox, link not valid). */
export function notePage(title: string, words: string, extra = ""): string {
  return shell(`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title>`, `<section class="note"><h1>${esc(title)}</h1><p class="lead">${esc(words)}</p>${extra}</section>`);
}

function shell(head: string, body: string): string {
  return `<!doctype html><html lang="en"><head>${head}<style>
:root{color-scheme:light dark;--paper:#f7f7f5;--card:#fff;--ink:#0a0a0a;--muted:#6b6b6b;--line:#e7e7e4}
@media (prefers-color-scheme:dark){:root{--paper:#0a0a0a;--card:#161616;--ink:#fafafa;--muted:#a3a3a3;--line:rgb(242 241 237/.1)}}
body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.55 ${FONT};-webkit-font-smoothing:antialiased}
main{max-width:640px;margin:0 auto;padding:56px 16px 64px}
header img{display:block;margin:0 0 16px}
h1{font-size:30px;line-height:1.15;font-weight:600;letter-spacing:-.03em;margin:0 0 8px;overflow-wrap:anywhere}
.lead{margin:0 0 20px;color:var(--muted);overflow-wrap:anywhere}
.sub{margin:0 0 36px}
ul{list-style:none;margin:0;padding:0;background:var(--card);border-radius:12px;box-shadow:0 0 0 1px var(--line)}
li+li{border-top:1px solid var(--line)}
li a{display:flex;flex-direction:column;gap:2px;padding:16px 18px;color:inherit;text-decoration:none}
li a:hover{background:rgb(10 10 10/.03)}
.t{font-weight:500;overflow-wrap:anywhere}.p{color:var(--muted);font-size:14px;overflow-wrap:anywhere}.d{color:var(--muted);font-size:13px}
.none{padding:18px;color:var(--muted)}
.note{background:var(--card);border-radius:16px;box-shadow:0 0 0 1px var(--line);padding:28px;margin-top:8vh}
.note .lead{margin-bottom:16px}
a{color:inherit}
form button{font:500 14px ${FONT};height:40px;padding:0 18px;border:0;border-radius:999px;background:var(--ink);color:var(--paper);cursor:pointer}
</style></head><body><main>${body}</main></body></html>`;
}

/** Headers for archive pages: they sit on the app's own address, so they run no scripts and can't reach the app. */
export const PAGE_HEADERS: Record<string, string> = {
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy": "sandbox allow-forms allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation; script-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
};

/** The confirm email for double opt-in: one button, no tracking. */
export function confirmEmail(name: string, url: string): { subject: string; html: string; text: string } {
  const subject = `Confirm your subscription to ${name}`.slice(0, 200);
  const html = `<!doctype html><html><body style="margin:0;background:#f7f7f5"><div style="max-width:520px;margin:0 auto;padding:40px 20px;font:15px/1.55 -apple-system,Segoe UI,Arial,sans-serif;color:#0a0a0a"><p style="margin:0 0 12px;font-size:20px;font-weight:600">Confirm your subscription</p><p style="margin:0 0 24px;color:#4b4b4b">Click below to get ${esc(name)} by email. If you didn't sign up, ignore this email.</p><a href="${esc(url)}" style="display:inline-block;background:#0a0a0a;color:#ffffff;text-decoration:none;font-weight:500;padding:12px 22px;border-radius:999px">Confirm</a></div></body></html>`;
  const text = `Confirm your subscription to ${name}:\n${url}\n\nIf you didn't sign up, ignore this email.`;
  return { subject, html, text };
}
