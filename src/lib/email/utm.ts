import psl from "psl";

// UTM tags on tracked email links (docs/optimize-plan.md O1). Added when the reader clicks, in /c/<token>, so the stored
// email never changes and turning tags off works on emails already sent.

export type UtmTags = { source: string; medium: string; campaign: string; content?: string | null };

/** The tags the database gives for one message (`email_link_tags`), or null when tags are off. */
export type LinkTags = UtmTags & { scope: "all" | "own"; own: string[] };

/** The longest tag value Claritia sends. */
export const TAG_MAX = 80;

// Accent marks left after NFKD splits a letter from them: matches "́" in "é" split; rejects "e".
// https://regex101.com/?regex=%5B%5Cu0300-%5Cu036f%5D&testString=e%CC%81
const ACCENTS = /[̀-ͯ]/g;
// Runs of anything that isn't a lowercase letter or digit: matches " & " in "spring & sale"; rejects "spring".
// https://regex101.com/?regex=%5B%5Ea-z0-9%5D%2B&testString=spring%20%26%20sale
const NOT_WORD = /[^a-z0-9]+/g;
// Dashes at either end: matches "-" in "-sale-"; rejects "sale".
// https://regex101.com/?regex=%5E-%2B%7C-%2B%24&testString=-sale-
const EDGE_DASHES = /^-+|-+$/g;
// Line breaks and tabs inside a typed value: matches "\n" in "news\nletter"; rejects "newsletter".
// https://regex101.com/?regex=%5B%5Cr%5Cn%5Ct%5D%2B&testString=news%0Aletter
const BREAKS = /[\r\n\t]+/g;
// A leading "*." or "." on a domain the person typed: matches "*." in "*.acme.com"; rejects "acme.com".
// https://regex101.com/?regex=%5E%5C*%3F%5C.&testString=*.acme.com
const LEAD_WILDCARD = /^\*?\./;
// A trailing dot on a fully qualified host: matches "." at the end of "acme.com."; rejects "acme.com".
// https://regex101.com/?regex=%5C.%24&testString=acme.com.
const TRAIL_DOT = /\.$/;

/** A name as a tag value: lowercase words joined by dashes, at most TAG_MAX characters. */
export function utmSlug(name: string): string {
  const words = name.normalize("NFKD").replace(ACCENTS, "").toLowerCase().replace(NOT_WORD, "-").replace(EDGE_DASHES, "");
  return words.slice(0, TAG_MAX).replace(EDGE_DASHES, "");
}

/** A tag value as the person typed it in Settings: trimmed, at most TAG_MAX characters, no line breaks. */
export function cleanTag(v: unknown, fallback: string): string {
  const s = typeof v === "string" ? v.replace(BREAKS, " ").trim().slice(0, TAG_MAX) : "";
  return s || fallback;
}

const bareDomain = (d: string) => d.toLowerCase().replace(LEAD_WILDCARD, "").replace(TRAIL_DOT, "");

/** The site a domain belongs to: "mail.acme.co.uk" is "acme.co.uk". A name the suffix list doesn't know stays as is. */
const siteOf = (d: string): string => psl.get(d) ?? d;

/**
 * Whether a host belongs to one of the given domains' sites: a sending domain like mail.acme.com makes acme.com and
 * www.acme.com the workspace's own.
 */
export function hostIn(host: string, domains: string[]): boolean {
  const h = bareDomain(host);
  return domains
    .map(bareDomain)
    .filter((x) => !!x)
    .map(siteOf)
    .some((x) => h === x || h.endsWith(`.${x}`));
}

const parse = (url: string): URL | null => {
  try {
    return new URL(url);
  } catch {
    return null;
  }
};

const hasUtm = (u: URL) => [...u.searchParams.keys()].some((k) => k.toLowerCase().startsWith("utm_"));

/** What goes between the address and our tags: "?" with no query yet, "&" after one, nothing after a dangling ? or &. */
const joiner = (base: string): string => {
  if (!base.includes("?")) return "?";
  return base.endsWith("?") || base.endsWith("&") ? "" : "&";
};

/**
 * The link with UTM tags added. Only http and https links get them; a link that already has any `utm_*` tag keeps its
 * own and gets none of ours (the sender chose them). The fragment and every other parameter stay as they were. An
 * address that doesn't parse comes back unchanged.
 */
export function withUtm(url: string, tags: UtmTags | null): string {
  const u = tags ? parse(url) : null;
  if (!tags || !u || (u.protocol !== "http:" && u.protocol !== "https:") || hasUtm(u)) return url;
  const pairs = (
    [
      ["utm_source", tags.source],
      ["utm_medium", tags.medium],
      ["utm_campaign", tags.campaign],
      ["utm_content", tags.content ?? ""],
    ] as const
  )
    .filter(([, v]) => !!v)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`);
  if (!pairs.length) return url;
  // Appended to the query as written, so parameters the site reads in their own encoding stay byte for byte.
  const hashAt = url.indexOf("#");
  const base = hashAt >= 0 ? url.slice(0, hashAt) : url;
  const hash = hashAt >= 0 ? url.slice(hashAt) : "";
  return `${base}${joiner(base)}${pairs.join("&")}${hash}`;
}

/** The link tagged for a click, by the message's tags: Only my domains leaves other sites' links alone. */
export function tagLink(url: string, tags: LinkTags | null): string {
  if (!tags) return url;
  const host = parse(url)?.hostname ?? "";
  if (tags.scope === "own" && !hostIn(host, tags.own)) return url;
  return withUtm(url, tags);
}

/** Reads `email_link_tags`' answer; anything unexpected is "no tags". */
export function readLinkTags(v: unknown): LinkTags | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const str = (k: string) => (typeof o[k] === "string" ? (o[k] as string) : "");
  const source = str("source");
  const medium = str("medium");
  if (!source || !medium) return null;
  const own = Array.isArray(o.own) ? o.own.filter((d): d is string => typeof d === "string" && !!d) : [];
  return { source, medium, campaign: utmSlug(str("campaign")) || "email", content: str("content") || null, scope: o.scope === "own" ? "own" : "all", own };
}
