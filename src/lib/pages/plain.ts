// A landing page's plain copy (docs/landing-sites-plan.md section 2): the page as plain HTML with absolute addresses
// only, so it works wherever it's put. /l/<slug>/html is a whole document (a team's path rewrite serves it, and the
// workspace's link domain serves it at /<slug>); ?part=body is what goes inside a WordPress or Shopify page. Both
// carry the stylesheet, the page's blocks, the forms script from the app's host, the visit picture, and the page's
// id (<meta name="claritia-page">, which Check looks for). Pure: the server hands it the blocks as HTML.

import { escapeAttr, escapeText } from "./markup.ts";
import type { PageDoc } from "./blocks.ts";

/** The plain copy's root element: site.css scopes every rule under it (scripts/build-pages-css.mts). */
export const PAGE_CLASS = "claritia-page";
/** The look of /l/<slug>'s <main>, on the element inside the root. */
const INNER_CLASS = "bg-card text-text font-sans antialiased";
export const SITE_CSS_PATH = "/pages/site.css";
export const PAGE_META = "claritia-page";
const DESCRIPTION_MAX = 200;

/** The visit picture's path (src/app/api/pages/v/[slug]/route.ts). */
export const pixelPath = (slug: string) => `/api/pages/v/${encodeURIComponent(slug)}`;

export type PlainParts = {
  /** The app's address, like https://app.tryclaritia.com (no trailing slash). */
  base: string;
  id: string;
  slug: string;
  /** The blocks as HTML (src/lib/pages/markup.ts of render.tsx's PageBody). */
  blocks: string;
  /** The stylesheet's path on the app, like /pages/site.css?v=abc. */
  css: string;
  /** The forms script's path on the app, or null when the page has no form. */
  script: string | null;
};

export type PlainDoc = PlainParts & { title: string; description: string; canonical: string | null };

const abs = (base: string, path: string) => `${base}${path}`;

function tail(p: PlainParts): string {
  const script = p.script ? `<script src="${escapeAttr(abs(p.base, p.script))}" async></script>` : "";
  const pixel = `<img src="${escapeAttr(abs(p.base, pixelPath(p.slug)))}" alt="" width="1" height="1" style="position:absolute;width:1px;height:1px;opacity:0;pointer-events:none" referrerpolicy="no-referrer-when-downgrade">`;
  return `${script}${pixel}`;
}

const meta = (id: string) => `<meta name="${PAGE_META}" content="${escapeAttr(id)}">`;
const sheet = (p: PlainParts) => `<link rel="stylesheet" href="${escapeAttr(abs(p.base, p.css))}">`;
const root = (p: PlainParts, inner: string) => `<div class="${PAGE_CLASS}" data-claritia-page-id="${escapeAttr(p.id)}"><div class="${inner}">${absolutize(p.blocks, p.base)}</div></div>`;

/** What goes inside a WordPress or Shopify page: the stylesheet, the page's id, the blocks, the script, the picture. */
export function plainBody(p: PlainParts): string {
  return `${sheet(p)}${meta(p.id)}${root(p, INNER_CLASS)}${tail(p)}`;
}

/** The whole page as its own document. */
export function plainDocument(p: PlainDoc): string {
  const description = p.description ? `<meta name="description" content="${escapeAttr(p.description)}">` : "";
  const canonical = p.canonical ? `<link rel="canonical" href="${escapeAttr(p.canonical)}">` : "";
  const head = `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeText(p.title)}</title>${description}${canonical}${meta(p.id)}${sheet(p)}<style>body{margin:0}</style>`;
  return `<!doctype html><html lang="en"><head>${head}</head><body>${root(p, `${INNER_CLASS} min-h-screen`)}${tail(p)}</body></html>`;
}

/** The page's title and description, as /l/<slug> gives them: the hero's heading and line, and the team. */
export function pageTitle(doc: PageDoc, name: string, team: string): { title: string; description: string } {
  const hero = doc.blocks.find((b) => b.type === "hero");
  const heading = hero?.type === "hero" && hero.heading.trim() ? hero.heading.trim() : name;
  const description = hero?.type === "hero" ? hero.line.trim().slice(0, DESCRIPTION_MAX) : "";
  return { title: team ? `${heading} | ${team}` : heading, description };
}

// An address in href or src that starts at the site's root: ' href="/book/a"' matches; ' href="https://a.com"',
// ' href="#form"' and ' src="//cdn.com/x"' don't. https://regex101.com/?regex=%20(href%7Csrc)%3D%22%5C%2F(%3F!%5C%2F)&testString=%3Ca%20href%3D%22%2Fbook%2Fa%22%3E
const ROOT_PATH = / (href|src)="\/(?!\/)/g;

/** Root-relative addresses made absolute on the app, so the copy works on any site. */
export const absolutize = (html: string, base: string) => html.replace(ROOT_PATH, (_m, attr: string) => ` ${attr}="${base}/`);

// Every href and src value: ' href="https://a.com/x"' matches (https://a.com/x).
// https://regex101.com/?regex=%20(%3F%3Ahref%7Csrc)%3D%22(%5B%5E%22%5D*)%22&testString=%3Ca%20href%3D%22https%3A%2F%2Fa.com%2Fx%22%3E
const ADDRESS = / (?:href|src)="([^"]*)"/g;

/** Every address in a piece of HTML (for the tests and for Check). */
export const addressesOf = (html: string) => [...html.matchAll(ADDRESS)].map((m) => m[1]!);
