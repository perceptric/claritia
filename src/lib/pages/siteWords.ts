// Landing pages on the team's own site (docs/landing-sites-plan.md): the pure parts the screens share. Where a page
// lives (its target), what the list's "Live on" column says and which icon it shows, long addresses cut short, an
// address cleaned to host and path, the link domain's words, and the code a path on your site or an embed uses.

export const TARGETS = ["claritia", "domain", "path", "wordpress", "shopify", "embed"] as const;
/** Where a page lives: Claritia's own link, the workspace's domain, a path on the team's site, a builder, or an embed. */
export type Target = (typeof TARGETS)[number];
export type Builder = "wordpress" | "shopify";
export const BUILDERS: Builder[] = ["wordpress", "shopify"];
export const BUILDER_NAME: Record<Builder, string> = { wordpress: "WordPress", shopify: "Shopify" };
/** The domain each builder's logo is read from (BrandLogo). */
export const BUILDER_DOMAIN: Record<Builder, string> = { wordpress: "wordpress.org", shopify: "shopify.com" };

/** The four ways a page goes live, on the first screen and in Publish. A builder is WordPress or Shopify. */
export type Way = "domain" | "path" | "builder" | "embed";

export type PathHost = "cloudflare" | "vercel" | "netlify" | "nextjs";
export const PATH_HOSTS: { value: PathHost; label: string }[] = [
  { value: "cloudflare", label: "Cloudflare" },
  { value: "vercel", label: "Vercel" },
  { value: "netlify", label: "Netlify" },
  { value: "nextjs", label: "Next.js" },
];

/** Longest address the list shows in full; longer ones keep the host and the end. */
export const ADDRESS_MAX = 44;
const ELLIPSIS = "…";
const SCHEME_MARK = "://";

export const readTarget = (v: unknown): Target => (TARGETS.includes(v as Target) ? (v as Target) : "claritia");

const WAY_OF: Record<Target, Way> = { claritia: "domain", domain: "domain", path: "path", wordpress: "builder", shopify: "builder", embed: "embed" };
/** The Publish choice a saved target opens on. */
export const wayOf = (t: Target): Way => WAY_OF[t];

export const isBuilder = (t: Target): t is Builder => t === "wordpress" || t === "shopify";

/** "https://acme.com/spring/" as "acme.com/spring". */
export function bareAddress(raw: string): string {
  const s = raw.trim();
  const at = s.indexOf(SCHEME_MARK);
  const rest = at >= 0 ? s.slice(at + SCHEME_MARK.length) : s;
  return rest.endsWith("/") ? rest.slice(0, -1) : rest;
}

/**
 * An address typed by the team, cleaned to host and path the way landing_page_set_target saves it: lower-case host,
 * no scheme, query or trailing slash. "" when it isn't a web address.
 */
export function cleanAddress(raw: string): string {
  const s = raw.trim();
  if (!s) return "";
  try {
    const u = new URL(s.includes(SCHEME_MARK) ? s : `https://${s}`);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "";
    if (!u.hostname.includes(".")) return "";
    const path = u.pathname === "/" ? "" : u.pathname.replace(TRAILING_SLASHES, "");
    return `${u.hostname.toLowerCase()}${path}`;
  } catch {
    return "";
  }
}
// Slashes at the end of a path. Matches the "/" in "/spring/" and "//" in "/a//"; nothing in "/spring".
// https://regex101.com/?flavor=javascript&regex=%5C%2F%2B%24&testString=%2Fspring%2F%0A%2Fspring
const TRAILING_SLASHES = /\/+$/;

/** The path part of a cleaned address: "/spring" from "acme.com/spring", "" when there is none. */
export function pathOf(address: string): string {
  const at = address.indexOf("/");
  return at >= 0 ? address.slice(at) : "";
}

/** The host part of a cleaned address. */
export const hostPart = (address: string): string => address.split("/")[0] ?? "";

/** Why an address for a path on your site won't do, or "". It needs a host and a path. */
export function pathProblem(raw: string): string {
  const clean = cleanAddress(raw);
  if (!clean) return "Type an address like acme.com/spring.";
  if (!pathOf(clean)) return "Add a path, like acme.com/spring.";
  return "";
}

/** An address cut short for a list, with the host kept: "acme.com/…/spring-sale". Short ones stay whole. */
export function shortAddress(raw: string, max = ADDRESS_MAX): string {
  const s = bareAddress(raw);
  if (s.length <= max) return s;
  const host = hostPart(s);
  const room = max - host.length - ELLIPSIS.length;
  if (room <= 1) return `${s.slice(0, max - ELLIPSIS.length)}${ELLIPSIS}`;
  return `${host}/${ELLIPSIS}${s.slice(s.length - room + 1)}`;
}

/** The icon beside a page's place in the list. */
export type WhereIcon = "claritia" | "globe" | "link" | "wordpress" | "shopify" | "code" | "none";
const ICON_OF: Record<Target, WhereIcon> = { claritia: "claritia", domain: "globe", path: "link", wordpress: "wordpress", shopify: "shopify", embed: "code" };

export type Where = { icon: WhereIcon; text: string; full: string; href: string };
export type WherePage = { status: string; slug: string; target?: unknown; target_url?: string | null };

/** The page's own Claritia address, without https: "app.tryclaritia.com/l/spring-sale". */
export const claritiaAddress = (appHost: string, slug: string) => `${appHost}/l/${slug}`;

/** The address a live page opens at (with https), or "" for a draft. */
export function liveAddress(p: WherePage, appHost: string): string {
  const w = liveOn(p, appHost);
  return w.href;
}

/**
 * The list's "Live on" cell: an icon, the address cut short (with the full words for hover) and the link it opens.
 * A draft is "Not published". A target without its address yet shows the page's Claritia link.
 */
export function liveOn(p: WherePage, appHost: string): Where {
  if (p.status !== "live") return { icon: "none", text: "Not published", full: "", href: "" };
  const target = readTarget(p.target);
  const own = claritiaAddress(appHost, p.slug);
  const url = bareAddress(p.target_url ?? "");
  if (target === "embed") {
    const text = url ? `Embedded on ${shortAddress(url)}` : "Embedded";
    return { icon: "code", text, full: url ? `Embedded on ${url}` : own, href: `https://${url || own}` };
  }
  if (target === "claritia" || !url) return { icon: "claritia", text: shortAddress(own), full: own, href: `https://${own}` };
  const suffix = isBuilder(target) ? ` on ${BUILDER_NAME[target]}` : "";
  return { icon: ICON_OF[target], text: `${shortAddress(url)}${suffix}`, full: `${url}${suffix}`, href: `https://${url}` };
}

// The link domain (Settings › Link domain, /api/link-domain) -----------------------------------------------------

export type DomainStatus = "pending" | "active" | "failed";
export type DomainTone = "green" | "amber" | "red";
const DOMAIN_WORDS: Record<DomainStatus, { label: string; tone: DomainTone }> = {
  active: { label: "Connected", tone: "green" },
  pending: { label: "Waiting", tone: "amber" },
  failed: { label: "Not pointing", tone: "red" },
};
export const domainWords = (status: string) => DOMAIN_WORDS[status as DomainStatus] ?? DOMAIN_WORDS.pending;

/** The CNAME's name: "go" for go.acme.com. */
export const dnsName = (hostname: string) => hostname.split(".")[0] ?? "";
/** Where the record is added: "acme.com" for go.acme.com. */
export const apexOf = (hostname: string) => hostname.split(".").slice(1).join(".");

export type DomainCheck = { hostname: string; status: string; dns_ok: boolean; cert_ok: boolean };
/** The three steps a domain goes through, each done or not. */
export function domainSteps(d: DomainCheck): { label: string; done: boolean }[] {
  return [
    { label: "DNS record found", done: d.dns_ok },
    { label: "Secure link ready", done: d.cert_ok },
    { label: `Pages live at ${d.hostname}`, done: d.status === "active" },
  ];
}

// Code to copy -------------------------------------------------------------------------------------------------------

/** The page's plain copy, which a path on your site fetches. */
export const htmlSource = (origin: string, slug: string) => `${origin}/l/${slug}/html`;

/** The code that puts the page at `address` (host and path) on the team's own site. */
export function pathSnippet(host: PathHost, address: string, source: string): string {
  const path = pathOf(address) || "/";
  const code: Record<PathHost, string> = {
    cloudflare: [`// A Cloudflare Worker on the route ${address}*`, "export default {", "  fetch() {", `    return fetch("${source}");`, "  },", "};"].join("\n"),
    vercel: ["// vercel.json", "{", `  "rewrites": [{ "source": "${path}", "destination": "${source}" }]`, "}"].join("\n"),
    netlify: ["# _redirects", `${path}  ${source}  200!`].join("\n"),
    nextjs: ["// next.config.js", "module.exports = {", "  async rewrites() {", `    return [{ source: "${path}", destination: "${source}" }];`, "  },", "};"].join("\n"),
  };
  return code[host];
}

/** The snippet that embeds the page on any site. */
export const embedSnippet = (origin: string, slug: string) => [`<div data-claritia-page="${slug}"></div>`, `<script src="${origin}/pages/embed.js" async></script>`].join("\n");
