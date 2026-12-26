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

/**
 * The three ways Publishing and the Publish dialog name (docs/landing-sites-plan.md section 9): Claritia domain
 * (/l/<slug>), Custom domain (the workspace's link domain), and Website integration (WordPress, Shopify, an embed, or
 * a path on the team's own site for "Other platform").
 */
export type Choice = "claritia" | "domain" | "site";
const CHOICE_OF: Record<Target, Choice> = { claritia: "claritia", domain: "domain", path: "site", wordpress: "site", shopify: "site", embed: "site" };
/** The Publish choice a saved target opens on. */
export const choiceOf = (t: Target): Choice => CHOICE_OF[t];
/** Website integration's ways: a connected builder, the embed code, or the path code ("Other platform"). */
export type SiteWay = Builder | "embed" | "path";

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
  if (!clean) return "Enter a URL, such as acme.com/spring.";
  if (!pathOf(clean)) return "Add a path, such as acme.com/spring.";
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

/**
 * The address Publishing's green bar shows, without https: the custom domain when it's working (every live page answers
 * there), else the address of the newest live page. "" when nothing is published. `pages` come newest first.
 */
export function liveAt(pages: WherePage[], appHost: string, activeDomain: string | null): string {
  const newest = pages.find((p) => p.status === "live");
  if (!newest) return "";
  if (activeDomain) return activeDomain;
  return bareAddress(liveAddress(newest, appHost));
}

// The link domain (Settings › Link domain, /api/link-domain) -----------------------------------------------------

export type DomainStatus = "pending" | "active" | "failed";
export type DomainTone = "green" | "amber" | "red";
const DOMAIN_WORDS: Record<DomainStatus, { label: string; tone: DomainTone }> = {
  active: { label: "Connected", tone: "green" },
  pending: { label: "Waiting", tone: "amber" },
  failed: { label: "Not configured", tone: "red" },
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
    { label: "Record found", done: d.dns_ok },
    { label: "SSL certificate active", done: d.cert_ok },
    { label: `Pages published at ${d.hostname}`, done: d.status === "active" },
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

// Registrars (src/lib/pages/registrar.ts does the lookup on the server) ------------------------------------------------

/** Registrars and DNS hosts we know by name, with a logo in NetworkLogo. */
export const KNOWN_HOSTS = ["godaddy", "namecheap", "cloudflare", "squarespace", "wix"] as const;
export type KnownHost = (typeof KNOWN_HOSTS)[number];
export const HOST_NAME: Record<KnownHost, string> = { godaddy: "GoDaddy", namecheap: "Namecheap", cloudflare: "Cloudflare", squarespace: "Squarespace", wix: "Wix" };

/** Who a domain is registered with (name, its key when we know it) and where its DNS is managed, with that page. `zone` is the registered domain. */
export type Registrar = { name: string; zone: string; key: KnownHost | null; dnsKey: KnownHost | null; dnsUrl: string | null };

// Publishing's address query (?card=, ?connect=) ----------------------------------------------------------------------

/** What Publishing opens on (?card=): a sheet, or none for "claritia". "path" and "builders" are the older cards. */
export const SITES_CARDS = ["claritia", "domain", "integration", "path", "builders"] as const;
export type SitesCard = (typeof SITES_CARDS)[number];
/** Website integration's steps: pick a platform, connect a builder, the embed code, or the email to a developer. */
export type IntegrationStep = "pick" | Builder | EmbedPlatform | "developer";
/** The site builders that take the embed code. */
export const EMBED_PLATFORMS = ["webflow", "framer", "wix", "squarespace"] as const;
export type EmbedPlatform = (typeof EMBED_PLATFORMS)[number];
export type Opening = { sheet: "domain" | "integration" | null; step: IntegrationStep };

/**
 * The sheet an address opens: ?card=domain the custom domain; ?card=integration or the older builders the platform
 * grid; the older path (the code for a developer) the developer step; ?connect=wordpress|shopify that builder's step.
 */
export function openingOf(card: string | null, connect: string | null): Opening {
  const builder = BUILDERS.find((b) => b === connect);
  if (builder) return { sheet: "integration", step: builder };
  if (card === "domain") return { sheet: "domain", step: "pick" };
  if (card === "path") return { sheet: "integration", step: "developer" };
  if (card === "integration" || card === "builders") return { sheet: "integration", step: "pick" };
  return { sheet: null, step: "pick" };
}

// A hostname typed into the Domain field: "go.acme.com" and "acme.co.uk" match; "acme", "acme." and "a b.com" don't.
// https://regex101.com/?flavor=javascript&regex=%5E(%5Ba-z0-9%5D(%5Ba-z0-9-%5D%7B0%2C61%7D%5Ba-z0-9%5D)%3F%5C.)%2B%5Ba-z%5D%7B2%2C63%7D%24&testString=go.acme.com
const HOSTNAME = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
// A scheme at the start: "https://" in "https://go.acme.com" matches; "go.acme.com" has none.
// https://regex101.com/?flavor=javascript&regex=%5E%5Ba-z%5D%2B%3A%5C%2F%5C%2F&testString=https%3A%2F%2Fgo.acme.com
const SCHEME = /^[a-z]+:\/\//;
// A path, query or port after the host: "/x" in "go.acme.com/x" and ":8080" in "acme.com:8080" match.
// https://regex101.com/?flavor=javascript&regex=%5B%2F%3F%23%3A%5D.*%24&testString=go.acme.com%2Fx
const AFTER_HOST = /[/?#:].*$/;
// A trailing dot: "." in "acme.com." matches; "acme.com" has none.
// https://regex101.com/?flavor=javascript&regex=%5C.%24&testString=acme.com.
const TRAILING_DOT = /\.$/;

/** "HTTPS://Go.Acme.com/x" as "go.acme.com"; "" when it isn't a hostname. */
export function typedHost(raw: string): string {
  const h = raw.trim().toLowerCase().replace(SCHEME, "").replace(AFTER_HOST, "").replace(TRAILING_DOT, "");
  return HOSTNAME.test(h) ? h : "";
}
