import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dayOf, visitorHash } from "../pages/visit.ts";
import {
  CACHE_DAYS,
  isCompanyDomain,
  isSiteKey,
  MIN_SHARE,
  MONTHLY_LOOKUPS,
  nameFromDomain,
  publicIp,
  sourceOf,
} from "./track.ts";

// Visit tracking on the server (227, docs/visitors-plan.md Part 2). One message from the tag on the team's site
// becomes at most one page view on the visitor's row for the day. A key that isn't one, a page from another site, or
// a database that's down drops the view without a word: the site never waits and never sees an error. The company is
// MoltSets' IP to company (the same account as Omniscient's, MOLTSETS_API_KEY), read from the 30-day cache first and
// capped each month per workspace; without the key, or past the cap, visits are kept with no company. The address is
// only ever kept as a salted hash in that cache.

type Company = { domain: string; name: string | null; share: number };
export type Fetch = typeof fetch;
export type TrackDeps = {
  /** MoltSets' IP to company; the real one by default. */
  lookup?: (ip: string, key: string) => Promise<Company[]>;
  /** The MoltSets key; MOLTSETS_API_KEY by default. */
  moltsetsKey?: string | null;
  now?: number;
  secret?: string;
};
export type Seen = {
  key: string;
  /** The host of the page, from the request's Origin (or Referer). */
  host: string | null;
  ip: string;
  ua: string;
};
export type PageView = Seen & {
  path: string;
  referrer: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  paid: boolean;
  country: string | null;
  city: string | null;
};
export type Outcome = "no_key" | "wrong_host" | "recorded";

const MOLTSETS_API = "https://api.moltsets.com/api/v1/tools";
const TRIES = 3;
const BASE_WAIT_MS = 400;
const TIMEOUT_MS = 8_000;
const SITE_TTL_MS = 5 * 60_000;
const MAX_SITES = 5_000;
/** How long a visit stays open past midnight UTC (the same half hour as site_visit_time and site_visit_link, 267). */
const VISIT_MS = 30 * 60_000;

const secret = () =>
  process.env.SECRETS_KEY?.trim() || process.env.CRON_SECRET?.trim() || "claritia";

/** A salted hash of an address: the same network gives the same hash, and the address can't be read back. */
export const ipHash = (ip: string, salt = secret()) =>
  createHash("sha256").update(`visitors:${salt}:${ip}`).digest("hex").slice(0, 40);

class Hiccup extends Error {}
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/**
 * MoltSets' ip_to_company: the companies on an address, biggest share first. Timeouts, network errors and 5xx are
 * tried again with growing waits; a 429 (the plan's fair use) and anything else are thrown at once.
 */
export async function ipToCompany(
  ip: string,
  key: string,
  f: Fetch = fetch,
  wait: (ms: number) => Promise<void> = sleep,
): Promise<Company[]> {
  for (let i = 0; ; i++) {
    try {
      let res: Response;
      try {
        res = await f(`${MOLTSETS_API}/ip_to_company`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${key.trim()}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ ip_address: ip }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch (e) {
        throw new Hiccup(e instanceof Error ? e.message : "network");
      }
      if (res.status >= 500) throw new Hiccup(`MoltSets ${res.status}`);
      const body = obj(await res.json().catch(() => ({})));
      if (!res.ok)
        throw new Error(
          `MoltSets ${res.status}: ${String(obj(body.error).code ?? "error")}`,
        );
      if (body.status !== "ok") return [];
      const list = obj(body.results).companies;
      return (Array.isArray(list) ? list : [])
        .map((c) => {
          const o = obj(c);
          const domain = String(o.domain ?? "")
            .toLowerCase()
            .replace(/^[a-z]+:\/\//, "")
            .replace(/^www\./, "")
            .replace(/[/?#:].*$/, "");
          const name = typeof o.name === "string" && o.name.trim() ? o.name.trim().slice(0, 200) : null;
          return { domain, name, share: Number(o.percentage) || 0 };
        })
        .filter((c) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(c.domain))
        .sort((a, b) => b.share - a.share);
    } catch (e) {
      if (!(e instanceof Hiccup) || i >= TRIES - 1) throw e;
      await wait(BASE_WAIT_MS * 2 ** i);
    }
  }
}

type Site = { id: string; workspace_id: string; domain: string };
const sites = new Map<string, { site: Site | null; until: number }>();
/** After a lookup fails, no more until then: a service that's down isn't asked for every visitor. */
const LOOKUP_PAUSE_MS = 60_000;
let lookupsPausedUntil = 0;
/** Only for tests: forget the sites read for keys, and a pause in lookups. */
export const forgetSites = () => {
  sites.clear();
  lookupsPausedUntil = 0;
};

async function siteOf(db: SupabaseClient, key: string, now: number): Promise<Site | null> {
  const hit = sites.get(key);
  if (hit && hit.until > now) return hit.site;
  const { data, error } = await db.rpc("visitor_site_of", { p_key: key });
  if (error) throw new Error(error.message);
  const s = obj(data);
  const site =
    typeof s.id === "string" && typeof s.workspace_id === "string" && typeof s.domain === "string"
      ? { id: s.id, workspace_id: s.workspace_id, domain: s.domain }
      : null;
  if (sites.size > MAX_SITES) sites.clear();
  sites.set(key, { site, until: now + SITE_TTL_MS });
  return site;
}

const onSite = (host: string | null, domain: string) => {
  const h = (host ?? "").toLowerCase().split(":")[0] ?? "";
  return h === domain || h.endsWith(`.${domain}`);
};

/** The company behind an address: the cache first (free), then one lookup from the workspace's month. */
async function companyOf(
  db: SupabaseClient,
  site: Site,
  ip: string,
  deps: TrackDeps,
  now: number,
): Promise<{ domain: string; name: string } | null> {
  const key = deps.moltsetsKey === undefined ? process.env.MOLTSETS_API_KEY?.trim() : deps.moltsetsKey;
  const addr = publicIp(ip);
  if (!key || !addr) return null;
  const hash = ipHash(addr, deps.secret);
  const cached = await db
    .from("site_ip_cache")
    .select("domain, name, checked_at")
    .eq("ip_hash", hash)
    .maybeSingle();
  const c = cached.data as { domain: string | null; name: string | null; checked_at: string } | null;
  let found: { domain: string; name: string | null } | null;
  if (c && now - Date.parse(c.checked_at) < CACHE_DAYS * 86_400_000) {
    found = c.domain ? { domain: c.domain, name: c.name } : null;
  } else {
    if (now < lookupsPausedUntil) return null;
    const took = await db.rpc("site_lookup_take", { p_ws: site.workspace_id, p_max: MONTHLY_LOOKUPS });
    if (took.error || took.data !== true) return null;
    let list: Company[];
    try {
      list = await (deps.lookup ?? ((i, k) => ipToCompany(i, k)))(addr, key);
    } catch (e) {
      // Already retried: this view is kept with no company, its lookup goes back to the month, and the next one from
      // that network after the pause asks again.
      lookupsPausedUntil = now + LOOKUP_PAUSE_MS;
      console.error("[visits] lookup:", e instanceof Error ? e.message : e);
      await db.rpc("site_lookup_give", { p_ws: site.workspace_id });
      return null;
    }
    const top = list[0];
    found = top && top.share >= MIN_SHARE ? top : null;
    await db.rpc("site_ip_remember", {
      p_hash: hash,
      p_domain: found?.domain ?? null,
      p_name: found?.name ?? null,
    });
  }
  if (!found || !isCompanyDomain(found.domain, site.domain)) return null;
  return { domain: found.domain, name: found.name ?? nameFromDomain(found.domain) };
}

async function where(db: SupabaseClient, v: Seen, deps: TrackDeps, now: number) {
  if (!isSiteKey(v.key)) return null;
  const site = await siteOf(db, v.key, now);
  if (!site || !onSite(v.host, site.domain)) return { site, visitor: "", before: null };
  const today = dayOf(new Date(now));
  const earlier = dayOf(new Date(now - VISIT_MS));
  const hashOf = (day: string) => visitorHash(v.ip, v.ua, site.id, day, deps.secret);
  return { site, visitor: hashOf(today), before: earlier === today ? null : hashOf(earlier) };
}

/** Whose visit a page's time or fill belongs to: today's, or the one begun before midnight UTC while today has none. */
async function visitorOf(db: SupabaseClient, w: { site: Site | null; visitor: string; before: string | null }, now: number) {
  if (!w.before) return w.visitor;
  const { data } = await db.from("site_visits").select("id").eq("site_id", w.site!.id).eq("day", dayOf(new Date(now))).eq("visitor", w.visitor).maybeSingle();
  return data ? w.visitor : w.before;
}

/** One page view. Returns what happened, for tests and logs; the tag always gets the same empty answer. */
export async function recordView(db: SupabaseClient, v: PageView, deps: TrackDeps = {}): Promise<Outcome> {
  const now = deps.now ?? Date.now();
  const w = await where(db, v, deps, now);
  if (!w?.site) return "no_key";
  if (!w.visitor) return "wrong_host";
  const company = await companyOf(db, w.site, v.ip, deps, now);
  const { error } = await db.rpc("site_visit_add", {
    p_site: w.site.id,
    p_host: (v.host ?? "").split(":")[0],
    p_visitor: w.visitor,
    p_path: v.path,
    p_source: sourceOf({
      referrer: v.referrer,
      site: w.site.domain,
      utmSource: v.utmSource,
      utmMedium: v.utmMedium,
      paid: v.paid,
    }),
    p_referrer: v.referrer && !onSite(v.referrer, w.site.domain) ? v.referrer : null,
    p_country: v.country,
    p_city: v.city,
    p_company_domain: company?.domain ?? null,
    p_company_name: company?.name ?? null,
  });
  if (error) throw new Error(error.message);
  return "recorded";
}

/** Time the page was in front, added when the visitor leaves it. */
export async function recordTime(db: SupabaseClient, v: Seen & { ms: number }, deps: TrackDeps = {}) {
  const now = deps.now ?? Date.now();
  const w = await where(db, v, deps, now);
  if (!w?.visitor || !Number.isFinite(v.ms) || v.ms <= 0) return false;
  const { error } = await db.rpc("site_visit_time", {
    p_site: w.site!.id,
    p_visitor: await visitorOf(db, w, now),
    p_ms: Math.round(v.ms),
  });
  if (error) throw new Error(error.message);
  return true;
}

/** A form filled on the site: today's visit is the person behind the fill (the database checks the fill is fresh). */
export async function recordFill(db: SupabaseClient, v: Seen & { submission: string }, deps: TrackDeps = {}) {
  const now = deps.now ?? Date.now();
  const w = await where(db, v, deps, now);
  if (!w?.visitor || !/^[0-9a-f-]{36}$/.test(v.submission)) return false;
  const { data, error } = await db.rpc("site_visit_link", {
    p_site: w.site!.id,
    p_visitor: await visitorOf(db, w, now),
    p_submission: v.submission,
  });
  if (error) throw new Error(error.message);
  return data === true;
}
