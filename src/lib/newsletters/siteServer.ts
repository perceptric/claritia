import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { linkBase } from "../email/render.ts";
import { looksLikeScanner } from "../email/track.ts";
import { NEWSLETTER_HOST_HEADER } from "./domainResolve.ts";
import { readSite, type Site } from "./siteRender.ts";

// The website's server parts (docs/v4-kd.md): its settings, the address its links use (the custom domain when the
// page came through it), and one visit counted with where it came from.

const FIELD_MAX = 80;
const HOST_MAX = 120;
// A leading "www.": "www.acme.com" matches; "news.acme.com" doesn't.
// https://regex101.com/?regex=%5Ewww%5C.&testString=www.acme.com
const WWW = /^www\./;

export async function loadSite(db: SupabaseClient, slug: string): Promise<Site | null> {
  const { data } = await db.rpc("newsletter_site", { p_slug: slug });
  return data ? readSite(data) : null;
}

/** Links on a page point at the custom domain when the page was asked for through it, else at the app's address. */
export function siteBase(request: Request, site: Pick<Site, "domain"> | null): string {
  const host = (request.headers.get(NEWSLETTER_HOST_HEADER) ?? "").toLowerCase();
  return site?.domain && host === site.domain ? `https://${site.domain}` : linkBase();
}

/** Where a visit came from: the referring site's host (not our own) and the UTM tags. */
export function visitFrom(request: Request): { referrer: string; utm_source: string; utm_medium: string; utm_campaign: string } {
  const q = new URL(request.url).searchParams;
  const tag = (k: string) => (q.get(k) ?? "").trim().toLowerCase().slice(0, FIELD_MAX);
  let referrer = "";
  try {
    const r = new URL(request.headers.get("referer") ?? "");
    const self = new URL(request.url).hostname;
    referrer = r.hostname === self || r.hostname === new URL(linkBase()).hostname ? "" : r.hostname.replace(WWW, "").slice(0, HOST_MAX);
  } catch {
    referrer = "";
  }
  return { referrer, utm_source: tag("utm_source"), utm_medium: tag("utm_medium"), utm_campaign: tag("utm_campaign") };
}

/** One visit, unless a link scanner or a bot asked. Never fails the page. */
export async function countVisit(db: SupabaseClient, slug: string, request: Request): Promise<void> {
  if (looksLikeScanner(request.method, request.headers.get("user-agent"))) return;
  await db.rpc("publication_visit", { p_slug: slug, p_from: visitFrom(request) }).then(
    () => undefined,
    () => undefined,
  );
}
