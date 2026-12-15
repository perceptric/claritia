import "server-only";
import { serviceClient } from "../serviceClient.ts";

// Which newsletter a custom domain is (docs/v4-kd.md), for the proxy (src/proxy.ts): looked up once a minute per
// host, like link domains (src/lib/domains/resolve.ts). A failed lookup is never kept.

/** The header the proxy sets on a page served through a newsletter's own domain. */
export const NEWSLETTER_HOST_HEADER = "x-claritia-nl-host";
export const NEWSLETTER_DOMAIN_TTL_MS = 60_000;
const CACHE_MAX = 10_000;
type Lookup = (host: string) => Promise<{ slug: string | null } | { error: true }>;
const cache = new Map<string, { slug: string | null; at: number }>();

const lookup: Lookup = async (host) => {
  const db = serviceClient();
  if (!db) return { error: true };
  const { data, error } = await db.rpc("publication_by_domain", { p_host: host });
  if (error) return { error: true };
  return { slug: typeof data === "string" && data ? data : null };
};

export async function newsletterSlug(host: string, o: { now?: number; look?: Lookup } = {}): Promise<string | null> {
  const now = o.now ?? Date.now();
  const hit = cache.get(host);
  if (hit && now - hit.at < NEWSLETTER_DOMAIN_TTL_MS) return hit.slug;
  const r = await (o.look ?? lookup)(host).catch(() => ({ error: true as const }));
  if ("error" in r) return null;
  if (cache.size > CACHE_MAX) cache.clear();
  cache.set(host, { slug: r.slug, at: now });
  return r.slug;
}

/** The app's path for a path asked on a newsletter's domain: the site's own pages stay, anything else is the site's. */
export function newsletterPath(slug: string, pathname: string): string {
  const home = `/n/${slug}`;
  if (pathname === "/" || pathname === "") return home;
  if (pathname === home || pathname.startsWith(`${home}/`) || pathname.startsWith("/n/confirm/") || pathname.startsWith("/p/")) return pathname;
  return `${home}${pathname}`;
}
