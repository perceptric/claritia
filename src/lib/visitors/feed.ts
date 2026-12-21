// The Visitors page's visits (227): the rows site_visits_feed sends, read into one shape for the feed and the
// accounts. Pure, so the tests cover it. A visit is one visitor on one site on one day; its person is set only by
// their own form fill on the site.

import type { Source } from "./track.ts";

export type Visit = {
  id: string;
  /** When the visit started, ms since the epoch. */
  at: number;
  /** The last page view, ms since the epoch. */
  last: number;
  site: string;
  company: { name: string; domain: string } | null;
  country: string;
  city: string;
  source: Source;
  /** The site the visitor came from, like google.com; empty for none. */
  referrer: string;
  pages: { path: string; at: number }[];
  /** Seconds the page was in front. */
  active: number;
  /** Set once the visitor fills in one of the team's forms on the site. */
  contact: {
    name: string;
    title: string;
    email: string;
    form: string;
    at: number;
  } | null;
};

const SOURCES: Source[] = ["Search", "AI", "LinkedIn", "Direct", "Email", "Ads", "Social", "Referral"];
const MS = 1000;

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const str = (v: unknown) => (typeof v === "string" ? v : "");
const time = (v: unknown) => {
  const t = typeof v === "string" ? Date.parse(v) : NaN;
  return Number.isFinite(t) ? t : 0;
};

/** A person's name as shown: their name, else the part of their email before the @. */
export function personName(name: string, email: string): string {
  return name.trim() || email.split("@")[0] || "Someone";
}

/** The feed's rows as visits, newest first. Rows that aren't visits are left out. */
export function visitsFrom(rows: unknown): Visit[] {
  if (!Array.isArray(rows)) return [];
  const out: Visit[] = [];
  for (const raw of rows) {
    const r = obj(raw);
    const id = str(r.id);
    const at = time(r.first_seen);
    if (!id || !at) continue;
    const pages = (Array.isArray(r.pages) ? r.pages : [])
      .map((p) => obj(p))
      .filter((p) => typeof p.p === "string" && Number.isFinite(Number(p.t)))
      .map((p) => ({ path: str(p.p), at: Number(p.t) }));
    const c = r.contact ? obj(r.contact) : null;
    const email = c ? str(c.email) : "";
    const domain = str(r.company_domain);
    const source = SOURCES.find((s) => s === r.source) ?? "Direct";
    out.push({
      id,
      at,
      last: time(r.last_seen) || at,
      site: str(r.site),
      company: domain ? { domain, name: str(r.company_name) || domain } : null,
      country: str(r.country),
      city: str(r.city),
      source,
      referrer: str(r.referrer),
      pages: pages.length ? pages : [{ path: "/", at }],
      active: Math.round((Number(r.active_ms) || 0) / MS),
      contact: c
        ? {
            name: personName(str(c.name), email),
            title: str(c.title),
            email,
            form: str(c.form) || "A form",
            at: time(c.at) || at,
          }
        : null,
    });
  }
  return out.sort((a, b) => b.last - a.last);
}
