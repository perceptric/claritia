// The newsletter's website in its theme (docs/transactional-newsletter-v4-plan.md K12, docs/v4-kd.md): the home page,
// a custom page (/n/<slug>/p/<page>), a category (/n/<slug>/c/<category>) and the parts a post page adds (the menu,
// the theme's fonts, Custom CSS). Server-made HTML under PAGE_HEADERS (script-src 'none'): every word from the
// database goes through esc, a page's text through cleanHtml, every address through safeHref, and Custom CSS through
// cleanCss again. Light and dark follow the reader's system; the owner's colors set the light look.

import type { EmailDoc } from "../design/email/doc.ts";
import { cleanHtml, safeHref } from "../design/email/html.ts";
import { esc, metaTags, subscribeBox, type PublicPub } from "./archive.ts";
import { homePath, issuePath, rssPath } from "./paths.ts";
import { SEO_DESCRIPTION_MAX, bodyStack, cleanColors, cleanCss, cleanMenu, fontFaces, fontPair, headingStack, inkOn, isTheme, seoFor, type MenuItem, type Seo, type SiteColors, type Theme } from "./site.ts";

export type SitePost = { seo?: Seo; web_read?: string; image?: string | null; categories?: string[] };
export type SiteCategory = { id: string; slug: string; name: string };
/** What newsletter_site (203) returns. */
export type Site = {
  theme: Theme;
  colors: SiteColors;
  fonts: string;
  css: string;
  menu: MenuItem[];
  cover_url: string | null;
  domain: string | null;
  featured: string | null;
  pages: { slug: string; title: string }[];
  categories: SiteCategory[];
  posts: Record<string, SitePost>;
};
export type Issue = { id: string; subject: string; preheader: string; at: string; paid?: boolean };

/** Any site row, made safe to draw: an unknown theme is Letter, colors and menu are checked, CSS cleaned. */
export function readSite(raw: unknown): Site {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Site>;
  const pages = Array.isArray(r.pages) ? r.pages.filter((p) => p && typeof p.slug === "string" && typeof p.title === "string") : [];
  return {
    theme: isTheme(r.theme) ? r.theme : "letter",
    colors: cleanColors(r.colors),
    fonts: fontPair(r.fonts).id,
    css: cleanCss(r.css),
    menu: cleanMenu(r.menu, pages.map((p) => p.slug)),
    cover_url: typeof r.cover_url === "string" && r.cover_url.startsWith("https://") ? r.cover_url : null,
    domain: typeof r.domain === "string" ? r.domain : null,
    featured: typeof r.featured === "string" ? r.featured : null,
    pages,
    categories: Array.isArray(r.categories) ? r.categories.filter((c) => c && typeof c.slug === "string" && typeof c.name === "string") : [],
    posts: r.posts && typeof r.posts === "object" ? r.posts : {},
  };
}

/** A post's address on the site: its SEO slug when it has one, else words from its title. */
export const postHref = (base: string, slug: string, i: Issue, site: Site) => `${base}${issuePath(slug, site.posts[i.id]?.seo?.slug || i.subject, i.id)}`;
export const pageHref = (base: string, slug: string, page: string) => `${base}${homePath(slug)}/p/${page}`;
export const categoryHref = (base: string, slug: string, cat: string) => `${base}${homePath(slug)}/c/${cat}`;
const safeImg = (src: string | null | undefined) => (src && src.startsWith("https://") && safeHref(src) ? src : null);

// Look ---------------------------------------------------------------------------------------------------------------

const THEME_CSS: Record<Theme, string> = {
  letter: `main{max-width:640px}.s-hero{text-align:center}.s-hero .logo{margin:0 auto 20px}.s-list .t{font-family:var(--hf);font-size:19px}`,
  magazine: `main{max-width:960px}.s-feature{display:grid;gap:20px;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));align-items:center;margin:0 0 40px}.s-feature img{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:12px}.s-feature h2{font:600 30px/1.15 var(--hf);margin:0 0 8px;letter-spacing:-.02em}.s-grid{display:grid;gap:24px;grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr));list-style:none;margin:0;padding:0}.s-grid img{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:10px;margin:0 0 10px}.s-grid .t{font:600 17px/1.3 var(--hf)}`,
  minimal: `main{max-width:600px}.s-hero h1{font-size:24px}.s-list a{grid-template-columns:auto 1fr;padding:10px 0}.s-list .d{grid-column:1;grid-row:1;min-width:96px}.s-list .t{grid-column:2}.s-list .p{display:none}`,
  studio: `main{max-width:1040px}.s-cover{width:100%;aspect-ratio:21/9;object-fit:cover;border-radius:16px;margin:0 0 32px}.s-grid{display:grid;gap:28px;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));list-style:none;margin:0;padding:0}.s-grid img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:12px;margin:0 0 12px}.s-grid .t{font:600 20px/1.25 var(--hf)}.s-hero h1{font-size:44px}`,
  notebook: `main{max-width:680px}.s-month{font:600 13px/1 var(--bf);color:var(--muted);text-transform:uppercase;letter-spacing:.06em;margin:32px 0 8px}.s-list a{grid-template-columns:72px 1fr}.s-list .d{grid-column:1;grid-row:1 / span 2}.s-list .t,.s-list .p{grid-column:2}`,
};

function lookCss(base: string, site: Site): string {
  const pair = fontPair(site.fonts);
  const c = site.colors;
  const light = [c.bg ? `--paper:${c.bg};--card:${c.bg}` : "", c.text ? `--ink:${c.text}` : "", c.link ? `--link:${c.link}` : "", c.button ? `--btn:${c.button};--btn-ink:${inkOn(c.button)}` : ""].filter(Boolean).join(";");
  const dark = [c.link ? `--link:${c.link}` : "", c.button ? `--btn:${c.button};--btn-ink:${inkOn(c.button)}` : ""].filter(Boolean).join(";");
  return `${fontFaces(pair, base)}
:root{color-scheme:light dark;--paper:#fafaf9;--card:#fff;--ink:#0a0a0a;--muted:#5f5f5c;--line:#e7e7e4;--ring:rgb(10 10 10/.14);--link:#0a0a0a;--btn:#0a0a0a;--btn-ink:#fff;--focus:#1f8a5b;--chip:#f0f0ed;--hf:${headingStack(pair)};--bf:${bodyStack(pair)};${light}}
@media (prefers-color-scheme:dark){:root{--paper:#121211;--card:#1c1c1a;--ink:#f5f5f3;--muted:#a8a8a3;--line:rgb(242 241 237/.1);--ring:rgb(242 241 237/.18);--link:#f5f5f3;--btn:#f5f5f3;--btn-ink:#121211;--chip:#2a2a27;${dark}}}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.6 var(--bf);-webkit-font-smoothing:antialiased}
a{color:var(--link)}
main{margin:0 auto;padding:40px 20px 64px}
h1,h2,h3{font-family:var(--hf);overflow-wrap:anywhere;text-wrap:balance}
.s-top{border-bottom:1px solid var(--line)}
.s-top-in{max-width:1040px;margin:0 auto;padding:12px 20px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 20px}
.s-home{display:inline-flex;align-items:center;gap:10px;min-width:0;color:var(--ink);text-decoration:none;font-weight:600;overflow-wrap:anywhere}
.s-nav{display:flex;flex-wrap:wrap;gap:4px 16px;font-size:14px}.s-nav a{color:var(--muted);text-decoration:none}.s-nav a:hover{color:var(--ink)}
.logo{display:block;border-radius:8px;object-fit:cover;flex:none}
.letter{display:grid;place-items:center;background:var(--chip);color:var(--muted);font-weight:600;border-radius:8px;flex:none}
.s-hero{margin:0 0 40px}.s-hero h1{font-size:34px;line-height:1.15;letter-spacing:-.02em;margin:0 0 8px}
.lead{margin:0 0 20px;color:var(--muted);overflow-wrap:anywhere;text-wrap:pretty}
.label{font-size:13px;font-weight:500;color:var(--muted);margin:0 0 4px}
.s-list{list-style:none;margin:0;padding:0}
.s-list li{border-top:1px solid var(--line)}.s-list li:last-child{border-bottom:1px solid var(--line)}
.s-list a{display:grid;grid-template-columns:1fr auto;gap:2px 16px;padding:16px 0;color:inherit;text-decoration:none}
.s-list a:hover .t,.s-grid a:hover .t,.s-feature a:hover h2{text-decoration:underline}
.s-grid a,.s-feature a{color:inherit;text-decoration:none;display:block}
.t{font-weight:500;overflow-wrap:anywhere}.p{grid-column:1;color:var(--muted);font-size:15px;overflow-wrap:anywhere}
.d{grid-column:2;grid-row:1;color:var(--muted);font-size:13px;font-variant-numeric:tabular-nums;white-space:nowrap}
.s-tag{display:inline-block;font-size:12px;color:var(--muted);background:var(--chip);border-radius:6px;padding:1px 8px;margin:0 6px 6px 0;text-decoration:none}
.s-pin{font-size:12px;font-weight:500;color:var(--muted);margin:0 0 6px}
.none{color:var(--muted)}
.s-page{font-size:17px;line-height:1.7}.s-page img{max-width:100%;height:auto;border-radius:10px}.s-page blockquote{margin:20px 0;padding:0 0 0 16px;border-left:3px solid var(--line);color:var(--muted)}
.s-page hr{border:0;border-top:1px solid var(--line);margin:28px 0}
.btn,button{display:inline-flex;align-items:center;justify-content:center;font:500 14px var(--bf);height:40px;padding:0 18px;border:0;border-radius:6px;background:var(--btn);color:var(--btn-ink);cursor:pointer;text-decoration:none}
.sub-form{display:flex;flex-wrap:wrap;gap:8px;margin:0}
.s-hero .sub-form{justify-content:inherit}
.trap{position:absolute;left:-9999px}
input[type=email]{flex:1 1 220px;min-width:0;max-width:360px;height:40px;padding:0 12px;border:0;border-radius:8px;box-shadow:0 0 0 1px var(--ring);font:14px var(--bf);background:var(--card);color:var(--ink);outline:none}
a:focus-visible,button:focus-visible,input:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
.s-foot{max-width:1040px;margin:0 auto;padding:24px 20px 40px;font-size:13px;color:var(--muted);display:flex;flex-wrap:wrap;gap:8px 16px}.s-foot a{color:var(--muted)}
${THEME_CSS[site.theme]}`;
}

/** The style tags a site page needs: its look, then the owner's Custom CSS (cleaned again). */
export const siteStyle = (base: string, site: Site) => `<style>${lookCss(base, site)}</style>${site.css ? `<style>${cleanCss(site.css)}</style>` : ""}`;

function logoTag(pub: { name: string; logo_url: string | null }, size: number): string {
  const src = safeImg(pub.logo_url);
  if (src) return `<img class="logo" src="${esc(src)}" alt="" width="${size}" height="${size}" style="width:${size}px;height:${size}px">`;
  return `<span class="logo letter" aria-hidden="true" style="width:${size}px;height:${size}px">${esc(pub.name.slice(0, 1).toUpperCase())}</span>`;
}

const LOGO_SMALL = 28;
const LOGO_BIG = 56;

/** The bar on top of every site page: the newsletter's name and its menu. */
export function siteNav(base: string, pub: PublicPub, site: Site): string {
  const links = site.menu
    .map((m) => {
      if (m.page) return `<a href="${esc(pageHref(base, pub.slug, m.page))}">${esc(m.label)}</a>`;
      const href = m.url ? safeHref(m.url) : null;
      return href ? `<a href="${esc(href)}" rel="noopener">${esc(m.label)}</a>` : "";
    })
    .join("");
  return `<header class="s-top"><div class="s-top-in"><a class="s-home" href="${esc(`${base}${homePath(pub.slug)}`)}">${logoTag(pub, LOGO_SMALL)}<span>${esc(pub.name)}</span></a>${links ? `<nav class="s-nav" aria-label="Menu">${links}</nav>` : ""}</div></header>`;
}

function siteFoot(base: string, pub: PublicPub): string {
  const rss = pub.rss_on === false ? "" : `<a href="${esc(`${base}${rssPath(pub.slug)}`)}">RSS</a>`;
  return `<footer class="s-foot"><span>${esc(pub.name)}</span>${rss}</footer>`;
}

function page(base: string, pub: PublicPub, site: Site, head: string, body: string): string {
  return `<!doctype html><html lang="en"><head>${head}${siteStyle(base, site)}</head><body class="t-${site.theme}">${siteNav(base, pub, site)}<main>${body}</main>${siteFoot(base, pub)}</body></html>`;
}

// Lists of posts -------------------------------------------------------------------------------------------------------

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
const dayMonth = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const monthWords = (iso: string) => new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "long", timeZone: "UTC" });

function rowItem(base: string, pub: PublicPub, site: Site, i: Issue, date: string): string {
  return `<li><a href="${esc(postHref(base, pub.slug, i, site))}"><span class="t">${esc(i.subject)}</span>${i.preheader ? `<span class="p">${esc(i.preheader)}</span>` : ""}<time class="d" datetime="${esc(i.at)}">${esc(date)}</time></a></li>`;
}

function cardItem(base: string, pub: PublicPub, site: Site, i: Issue): string {
  const img = safeImg(site.posts[i.id]?.image);
  return `<li><a href="${esc(postHref(base, pub.slug, i, site))}">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : ""}<span class="t">${esc(i.subject)}</span>${i.preheader ? `<p class="p">${esc(i.preheader)}</p>` : ""}<time class="d" datetime="${esc(i.at)}">${esc(shortDate(i.at))}</time></a></li>`;
}

function notebookList(base: string, pub: PublicPub, site: Site, issues: Issue[]): string {
  const months = [...new Set(issues.map((i) => monthWords(i.at)))];
  return months
    .map((m) => `<h2 class="s-month">${esc(m)}</h2><ul class="s-list">${issues.filter((i) => monthWords(i.at) === m).map((i) => rowItem(base, pub, site, i, dayMonth(i.at))).join("")}</ul>`)
    .join("");
}

/** The posts in the theme's own layout. */
export function postsList(base: string, pub: PublicPub, site: Site, issues: Issue[]): string {
  if (!issues.length) return `<p class="none">The first post is on its way.</p>`;
  if (site.theme === "magazine" || site.theme === "studio") return `<ul class="s-grid">${issues.map((i) => cardItem(base, pub, site, i)).join("")}</ul>`;
  if (site.theme === "notebook") return notebookList(base, pub, site, issues);
  return `<ul class="s-list">${issues.map((i) => rowItem(base, pub, site, i, shortDate(i.at))).join("")}</ul>`;
}

function featureBlock(base: string, pub: PublicPub, site: Site, i: Issue): string {
  const img = safeImg(site.posts[i.id]?.image);
  if (site.theme === "magazine") {
    return `<section class="s-feature"><a href="${esc(postHref(base, pub.slug, i, site))}">${img ? `<img src="${esc(img)}" alt="">` : ""}</a><div><p class="s-pin">Featured</p><a href="${esc(postHref(base, pub.slug, i, site))}"><h2>${esc(i.subject)}</h2></a>${i.preheader ? `<p class="lead">${esc(i.preheader)}</p>` : ""}</div></section>`;
  }
  return `<p class="s-pin">Featured</p><ul class="s-list">${rowItem(base, pub, site, i, shortDate(i.at))}</ul><h2 class="label" style="margin-top:32px">More posts</h2>`;
}

// Pages ----------------------------------------------------------------------------------------------------------------

/** The site's home: the newsletter, the subscribe box, the featured post on top and the posts in the theme's layout. */
export function siteHome(base: string, pub: PublicPub, site: Site, issues: Issue[], ref = ""): string {
  const url = `${base}${homePath(pub.slug)}`;
  const description = (pub.description || `Every post of ${pub.name}.`).slice(0, SEO_DESCRIPTION_MAX);
  const rss = pub.rss_on === false ? null : `${base}${rssPath(pub.slug)}`;
  const featured = site.featured ? issues.find((i) => i.id === site.featured) : undefined;
  const rest = featured ? issues.filter((i) => i.id !== featured.id) : issues;
  const cover = site.theme === "studio" && safeImg(site.cover_url) ? `<img class="s-cover" src="${esc(site.cover_url!)}" alt="">` : "";
  const topCover = site.theme !== "studio" && safeImg(site.cover_url) ? `<img class="s-cover" src="${esc(site.cover_url!)}" alt="" style="width:100%;aspect-ratio:3/1;object-fit:cover;border-radius:14px;margin:0 0 28px">` : "";
  const hero = `${cover}${topCover}<section class="s-hero">${logoTag(pub, LOGO_BIG)}<h1>${esc(pub.name)}</h1>${pub.description ? `<p class="lead">${esc(pub.description)}</p>` : ""}${subscribeBox(base, pub, { ref })}</section>`;
  const head = metaTags({ title: pub.name, description, url, image: safeImg(site.cover_url) ?? safeImg(pub.logo_url), type: "website", noindex: pub.noindex, rss });
  return page(base, pub, site, head, `${hero}${featured ? featureBlock(base, pub, site, featured) : ""}${postsList(base, pub, site, rest)}`);
}

/** A category's page: its name and its posts. */
export function siteCategory(base: string, pub: PublicPub, site: Site, cat: SiteCategory, issues: Issue[]): string {
  const url = categoryHref(base, pub.slug, cat.slug);
  const mine = issues.filter((i) => (site.posts[i.id]?.categories ?? []).includes(cat.id));
  const head = metaTags({ title: `${cat.name} · ${pub.name}`, description: `Posts about ${cat.name} from ${pub.name}.`, url, image: safeImg(pub.logo_url), type: "website", noindex: pub.noindex });
  const others = site.categories.filter((c) => c.id !== cat.id).map((c) => `<a class="s-tag" href="${esc(categoryHref(base, pub.slug, c.slug))}">${esc(c.name)}</a>`).join("");
  return page(base, pub, site, head, `<section class="s-hero"><p class="label">Category</p><h1>${esc(cat.name)}</h1>${others ? `<p>${others}</p>` : ""}</section>${postsList(base, pub, site, mine)}`);
}

type DocBlock = { type?: string; html?: string; text?: string; level?: number; items?: string[]; ordered?: boolean; cite?: string; src?: string; alt?: string; url?: string; label?: string };
const HEADING_TOP = 2;

/** One block of a page as web HTML. Blocks the website doesn't draw (a meeting link, a product) are left out. */
function blockWeb(b: DocBlock): string {
  const text = typeof b.text === "string" ? b.text : "";
  if (b.type === "text") return cleanHtml(typeof b.html === "string" ? b.html : "", "rich");
  if (b.type === "heading") return (b.level ?? HEADING_TOP) <= HEADING_TOP ? `<h2>${esc(text)}</h2>` : `<h3>${esc(text)}</h3>`;
  if (b.type === "quote") return `<blockquote>${esc(text)}${b.cite ? `<br><cite>${esc(b.cite)}</cite>` : ""}</blockquote>`;
  if (b.type === "list") {
    const tag = b.ordered ? "ol" : "ul";
    return `<${tag}>${(b.items ?? []).filter((i) => typeof i === "string").map((i) => `<li>${esc(i)}</li>`).join("")}</${tag}>`;
  }
  if (b.type === "divider") return "<hr>";
  if (b.type === "image") {
    const src = safeImg(b.src);
    const href = b.url ? safeHref(b.url) : null;
    const img = src ? `<img src="${esc(src)}" alt="${esc(b.alt ?? "")}" loading="lazy">` : "";
    return img ? `<figure>${href ? `<a href="${esc(href)}" rel="noopener">${img}</a>` : img}</figure>` : "";
  }
  if (b.type === "button") {
    const href = b.url ? safeHref(b.url) : null;
    return href && b.label ? `<p><a class="btn" href="${esc(href)}" rel="noopener">${esc(b.label)}</a></p>` : "";
  }
  return "";
}

/** A page's writer doc as web HTML. */
export function docWeb(doc: EmailDoc | Record<string, unknown> | null | undefined): string {
  const d = doc as { sections?: { columns?: { blocks?: DocBlock[] }[] }[] } | null;
  return (d?.sections ?? []).flatMap((s) => (s.columns ?? []).flatMap((c) => c.blocks ?? [])).map(blockWeb).join("");
}

export type PublicPage = { slug: string; title: string; doc: Record<string, unknown>; seo: Seo; updated_at: string };

/** A custom page: its title, its words, and the subscribe box under them. */
export function sitePage(base: string, pub: PublicPub, site: Site, p: PublicPage): string {
  const url = pageHref(base, pub.slug, p.slug);
  const seo = seoFor(p.seo, { subject: p.title, preheader: pub.description ?? "" });
  const head = metaTags({ title: `${seo.title} · ${pub.name}`, description: seo.description || `${p.title}, from ${pub.name}.`, url, image: safeImg(seo.image) ?? safeImg(pub.logo_url), type: "website", noindex: pub.noindex });
  const sub = `<section class="s-hero" style="margin-top:48px"><p class="label">Get ${esc(pub.name)} by email</p>${subscribeBox(base, pub)}</section>`;
  return page(base, pub, site, head, `<article class="s-page"><h1>${esc(p.title)}</h1>${docWeb(p.doc)}</article>${sub}`);
}

/** The categories a post is in, as tags under its title. */
export function postTags(base: string, slug: string, cats: { slug: string; name: string }[]): string {
  if (!cats.length) return "";
  return `<p class="clr-tags">${cats.map((c) => `<a class="s-tag" href="${esc(categoryHref(base, slug, c.slug))}">${esc(c.name)}</a>`).join("")}</p>`;
}

/** What a post page adds from the site: the theme's heading font, the menu under the top bar, the post's categories,
 * and the owner's Custom CSS. The post itself keeps the look it was sent with. */
export function postSiteParts(base: string, pub: PublicPub, site: Site, cats: { slug: string; name: string }[]): { head: string; top: string } {
  const pair = fontPair(site.fonts);
  const links = site.menu
    .map((m) => {
      if (m.page) return `<a href="${esc(pageHref(base, pub.slug, m.page))}">${esc(m.label)}</a>`;
      const href = m.url ? safeHref(m.url) : null;
      return href ? `<a href="${esc(href)}" rel="noopener">${esc(m.label)}</a>` : "";
    })
    .join("");
  const nav = links ? `<nav class="clr-nav" aria-label="Menu"><div class="clr-nav-in">${links}</div></nav>` : "";
  const style = `<style>${fontFaces(pair, base)}.clr-head h1{font-family:${headingStack(pair)}}.clr-nav{background:#fff;border-bottom:1px solid #ececea;font:14px/1.4 ${bodyStack(pair)}}.clr-nav-in{max-width:600px;margin:0 auto;padding:8px 16px;display:flex;flex-wrap:wrap;gap:4px 16px}.clr-nav a{color:#5f5f5c;text-decoration:none}.clr-nav a:hover{color:#0a0a0a}.clr-tags{max-width:600px;margin:0 auto;padding:0 16px}.clr-tags .s-tag{display:inline-block;font:12px/1.6 ${bodyStack(pair)};color:#5f5f5c;background:#f0f0ed;border-radius:6px;padding:1px 8px;margin:0 6px 6px 0;text-decoration:none}</style>`;
  return { head: `${style}${site.css ? `<style>${cleanCss(site.css)}</style>` : ""}`, top: `${nav}${postTags(base, pub.slug, cats)}` };
}
