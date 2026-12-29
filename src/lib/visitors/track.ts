// Visit tracking, the pure parts (docs/visitors-plan.md, Part 2; ported from Omniscient's src/lib/visitors.ts). The
// tag on the team's site sends each page view to /api/visits/<key>; these decide what counts and how it's read. No
// network here, so the tests cover them.

/** MoltSets lookups one workspace may use each month. Repeat visitors come from the 30-day cache free. */
export const MONTHLY_LOOKUPS = 3000;
/** How long one network's answer is kept, by a salted hash of the address. */
export const CACHE_DAYS = 30;
/** Page views one site key and one address may send each minute; more are dropped. */
export const PER_KEY_MINUTE = 600;
export const PER_IP_MINUTE = 60;
/** A network that names several companies counts only when one holds at least this share. */
export const MIN_SHARE = 0.5;
/** The days of visits the Visitors page reads. */
export const SHOWN_DAYS = 30;

export type Source =
  | "Search"
  | "AI"
  | "LinkedIn"
  | "Direct"
  | "Email"
  | "Ads"
  | "Social"
  | "Referral";

/** A site key: 32 lowercase hex characters. */
export const isSiteKey = (k: unknown): k is string =>
  typeof k === "string" && /^[0-9a-f]{32}$/.test(k);

// A part of a path only one person has: a reset or invite code, a signed token, an id. 'eyJhbGciOiJIUzI1NiJ9.eyJz.x',
// '9f86d081884c7d659a2f' and 'kT9xQ2mZ7pLr4WvB8nYc' match; 'how-to-choose-a-crm-in-2026' and 'v2' don't.
const isSecret = (part: string) =>
  part.length >= 16 &&
  (/^ey[\w-]+\.[\w-]+(\.[\w-]*)?$/i.test(part) ||
    /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(part) ||
    part.split(/[-_.~+=:]+/).some((w) => w.length >= 16 && ((/\d/.test(w) && /[a-z]/i.test(w)) || (/[a-z][A-Z]/.test(w) && /[A-Z]{2}/.test(w)) || /^\d+$/.test(w))));

/** Percent codes read as text, twice over ('%2540' is '@'); codes that aren't text stay as they are. */
function readable(path: string): string {
  let p = path;
  for (let i = 0; i < 3 && p.includes("%"); i++) p = p.replace(/(%[0-9a-f]{2})+/gi, (x) => {
    try {
      return decodeURIComponent(x);
    } catch {
      return x;
    }
  });
  return p;
}

/**
 * The page's path with no query or hash (they can carry emails and tokens), at most 200 characters, starting with
 * "/". A full address is cut to its path; a path with an email in it, however it's encoded, is never kept, and a
 * token in one reads as "…". Anything else is null.
 */
export function cleanPath(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let p = raw.trim();
  if (!p) return null;
  if (/^https?:\/\//i.test(p)) {
    try {
      p = new URL(p).pathname;
    } catch {
      return null;
    }
  }
  p = p.split(/[?#]/)[0] ?? "";
  if (!p.startsWith("/")) return null;
  p = readable(p).split(/[?#]/)[0] ?? "";
  // Control characters and repeated slashes: '/a//b' becomes '/a/b'.
  p = p.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\/{2,}/g, "/");
  if (p.length > 1) p = p.replace(/\/+$/, "") || "/";
  // An email in a path: '/u/jane@acme.com' matches; '/pricing' doesn't.
  if (/[^/\s]+@[^/\s]+\.[a-z]{2,}/i.test(p)) return null;
  return p.split("/").map((part) => (isSecret(part) ? "…" : part)).join("/").slice(0, 200);
}

// Crawlers, link previews, uptime checks and scripts: 'Googlebot/2.1' and 'curl/8.4' match; a Chrome user agent doesn't.
const BOTS =
  /bot|crawl|spider|slurp|fetch|scrape|preview|monitor|uptime|pingdom|headless|phantom|lighthouse|pagespeed|gtmetrix|curl|wget|python|java\/|go-http|okhttp|axios|node-fetch|httpclient|facebookexternalhit|embedly|quora link|whatsapp|telegram|discord|slack|bingpreview|semrush|ahrefs|mj12|dotbot|petal|yandex|baidu|bytespider|gptbot|claude|perplexity|ccbot|applebot/i;
/** True for crawlers, link previews, uptime checks, scripts and no user agent at all. */
export const isBot = (ua: string | null | undefined) =>
  !ua || ua.length < 20 || BOTS.test(ua);

/** An address MoltSets can name: public IPv4 only (private, shared, loopback and multicast ranges are null). */
export function publicIp(ip: string | null | undefined): string | null {
  const v = (ip ?? "").trim();
  const m = v.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const [a, b, c, d] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  if ([a, b, c, d].some((n) => n > 255)) return null;
  if (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224
  )
    return null;
  return v;
}

// Networks that aren't a visiting company: clouds, hosting and home or mobile internet. 'comcast.net' matches;
// 'northwind.io' doesn't.
const NOT_COMPANIES =
  /(^|\.)(amazonaws|googleusercontent|azure|cloudflare|akamai|fastly|digitalocean|linode|ovh|hetzner|vultr|comcast|xfinity|verizon|att|spectrum|charter|cox|centurylink|lumen|tmobile|t-mobile|vodafone|orange|bt|virginmedia|sky|telefonica|movistar|deutsche-telekom|telekom|rogers|bell|shaw|telus|telstra|optus|airtel|jio|starlink|frontier|windstream|mediacom|altice|optimum|free|sfr|bouygues|kpn|ziggo|swisscom|proximus|telenor|telia|singtel|viettel|vnpt|fpt)\.[a-z.]+$/i;

/** True when a domain can be a visiting company: not a cloud, host or internet provider, and not the site's own. */
export function isCompanyDomain(
  domain: string | null | undefined,
  own?: string | null,
): domain is string {
  const d = (domain ?? "").trim().toLowerCase();
  if (!d || !d.includes(".") || NOT_COMPANIES.test(d)) return false;
  const mine = (own ?? "").trim().toLowerCase().replace(/^www\./, "");
  return !mine || (d !== mine && !d.endsWith(`.${mine}`));
}

/** A company's name from its domain when nothing better is known: 'northwind-labs.io' is 'Northwind Labs'. */
export function nameFromDomain(domain: string): string {
  const base = domain.toLowerCase().replace(/^www\./, "").split(".")[0] ?? domain;
  return base
    .split(/[-_]/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/** A host as people read it: 'https://www.Google.com/search?q=x' is 'google.com'. Null for anything else. */
export function hostOf(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const h = new URL(raw).hostname.toLowerCase().replace(/^www\./, "");
    return h.includes(".") ? h.slice(0, 253) : null;
  } catch {
    return null;
  }
}

// Where a visit came from, by the referring host. 'google.com' and 'google.co.uk' match Search.
const SEARCH =
  /(^|\.)(google|bing|duckduckgo|yahoo|ecosia|brave|yandex|baidu|naver|qwant|startpage)\.[a-z.]+$/;
const AI =
  /(^|\.)(chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com|you\.com|phind\.com|poe\.com|deepseek\.com|meta\.ai|grok\.com|mistral\.ai)$/;
const SOCIAL =
  /(^|\.)(facebook\.com|fb\.com|instagram\.com|t\.co|x\.com|twitter\.com|reddit\.com|youtube\.com|tiktok\.com|threads\.net|bsky\.app|pinterest\.com|news\.ycombinator\.com)$/;
const MAIL =
  /(^|\.)(mail\.google\.com|outlook\.live\.com|outlook\.office\.com|outlook\.office365\.com|mail\.yahoo\.com|mail\.proton\.me)$/;

/**
 * Where a visit came from: paid clicks and utm_medium first (cpc, email, social), then the referring site, then
 * Direct. A referrer on the site itself is Direct.
 */
export function sourceOf(o: {
  referrer: string | null;
  site: string;
  utmSource?: string | null;
  utmMedium?: string | null;
  paid?: boolean;
}): Source {
  const medium = (o.utmMedium ?? "").toLowerCase();
  const tag = (o.utmSource ?? "").toLowerCase();
  if (o.paid || /^(cpc|ppc|paid|display|cpm|paid[_-]?social)$/.test(medium))
    return "Ads";
  if (/e-?mail|newsletter/.test(medium) || /e-?mail|newsletter/.test(tag))
    return "Email";
  if (tag.includes("linkedin")) return "LinkedIn";
  if (/chatgpt|openai|perplexity|claude|gemini|copilot/.test(tag)) return "AI";
  const host = o.referrer;
  const site = o.site.toLowerCase().replace(/^www\./, "");
  if (!host || host === site || host.endsWith(`.${site}`)) {
    if (medium === "social") return "Social";
    return "Direct";
  }
  if (/(^|\.)(linkedin\.com|lnkd\.in)$/.test(host)) return "LinkedIn";
  if (AI.test(host)) return "AI";
  if (SEARCH.test(host)) return "Search";
  if (MAIL.test(host)) return "Email";
  if (SOCIAL.test(host)) return "Social";
  return "Referral";
}

/**
 * Counts in fixed one-minute windows per id, in this server's memory. `take` says whether one more is allowed. Old
 * windows are dropped once the map grows, so it never holds more than about `max` ids.
 */
export class Limiter {
  private hits = new Map<string, { start: number; n: number }>();
  private limit: number;
  private windowMs: number;
  private max: number;
  constructor(limit: number, windowMs = 60_000, max = 20_000) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.max = max;
  }
  take(id: string, now = Date.now()): boolean {
    const w = this.hits.get(id);
    if (!w || now - w.start >= this.windowMs) {
      if (this.hits.size >= this.max) this.prune(now);
      this.hits.set(id, { start: now, n: 1 });
      return true;
    }
    if (w.n >= this.limit) return false;
    w.n += 1;
    return true;
  }
  private prune(now: number) {
    for (const [k, w] of this.hits)
      if (now - w.start >= this.windowMs) this.hits.delete(k);
    if (this.hits.size >= this.max) this.hits.clear();
  }
}
