// Where a newsletter reader came from (docs/transactional-newsletter-v4-plan.md K19): the signup form's page address
// (the form's `page` field, else the browser's Referer) gives the site and the five UTM tags. Stored once per reader
// by newsletter_came_from (205); Stats reads it.

export type CameFrom = { site: string | null; utm: Partial<Record<UtmKey, string>> };
export type UtmKey = "source" | "medium" | "campaign" | "term" | "content";

const UTM_KEYS: UtmKey[] = ["source", "medium", "campaign", "term", "content"];
const VALUE_CHARS = 100;
const SITE_CHARS = 255;

/** The site (without www.) and UTM tags of a page address; nothing for an address that isn't http or https. */
export function cameFrom(page: string | null | undefined): CameFrom {
  let u: URL;
  try {
    u = new URL(String(page ?? ""));
  } catch {
    return { site: null, utm: {} };
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return { site: null, utm: {} };
  const pairs = UTM_KEYS.map((k) => [k, (u.searchParams.get(`utm_${k}`) ?? "").trim().toLowerCase().slice(0, VALUE_CHARS)] as const).filter(([, v]) => v);
  const host = u.hostname.toLowerCase();
  return { site: (host.startsWith("www.") ? host.slice("www.".length) : host).slice(0, SITE_CHARS) || null, utm: Object.fromEntries(pairs) };
}
