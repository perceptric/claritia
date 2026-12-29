// The calls Visitors' setup wizard makes (src/app/api/visitors/install), read with care: a field that's missing or of
// the wrong kind reads as empty, so the wizard never breaks on a short answer.

import type { Session } from "@supabase/supabase-js";
import { postJson } from "../ui";
import {
  PLATFORMS,
  ROUTES,
  type Platform,
  type Route,
} from "@/lib/visitors/install";
import { visitsFrom, type Visit } from "@/lib/visitors/feed";
import { talliesFrom, type Show, type Tally } from "@/lib/visitors/summary";

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {};
const text = (v: unknown) => (typeof v === "string" ? v : "");
const ROUTE_KEYS = Object.keys(ROUTES) as Route[];
const routeOf = (v: unknown) => ROUTE_KEYS.find((r) => r === v);

export type Look = {
  platform: Platform;
  gtm: string | null;
  routes: Route[];
  found: boolean;
  connected: Partial<Record<Route, boolean>>;
  /** The site's own name and icon (https only). */
  name: string;
  icon: string;
};
export type Plan =
  | {
      kind: "change";
      target: string;
      steps: string[];
      file?: { path: string; added: string };
    }
  | { kind: "pick"; repos: string[]; matched: string[] }
  | { kind: "already"; target: string }
  | { kind: "missing"; message: string };
export type Done = { link: string; label: string; live: boolean };

const PATH = "/api/visitors/install";
const send = (session: Session, ws: string, body: Rec) =>
  postJson<Rec>(session, PATH, { workspaceId: ws, ...body });

export async function look(
  session: Session,
  ws: string,
  site: string,
): Promise<Look> {
  const r = await send(session, ws, { action: "look", site });
  const c = rec(r.connected);
  return {
    platform:
      (Object.keys(PLATFORMS) as Platform[]).find((p) => p === r.platform) ??
      "html",
    gtm: text(r.gtm) || null,
    routes: (Array.isArray(r.routes) ? r.routes : [])
      .map(routeOf)
      .filter((x): x is Route => !!x),
    found: r.found === true,
    name: text(r.name).slice(0, 80),
    icon: /^https:\/\//.test(text(r.icon)) ? text(r.icon) : "",
    connected: Object.fromEntries(ROUTE_KEYS.map((k) => [k, c[k] === true])),
  };
}

export async function connect(
  session: Session,
  ws: string,
  route: Route,
): Promise<string> {
  const url = text((await send(session, ws, { action: "connect", route })).url);
  if (!/^https:\/\//.test(url)) throw new Error("The sign-in page couldn't be opened.");
  return url;
}

export async function plan(
  session: Session,
  ws: string,
  route: Route,
  site: string,
  repo: string | null,
): Promise<Plan> {
  const p = rec(
    (
      await send(session, ws, {
        action: "plan",
        route,
        site,
        ...(repo ? { repo } : {}),
      })
    ).plan,
  );
  if (p.kind === "pick")
    return {
      kind: "pick",
      repos: (Array.isArray(p.repos) ? p.repos : []).map(text).filter(Boolean),
      matched: (Array.isArray(p.matched) ? p.matched : [])
        .map(text)
        .filter(Boolean),
    };
  if (p.kind === "already") return { kind: "already", target: text(p.target) };
  if (p.kind === "change") {
    const f = rec(p.file);
    return {
      kind: "change",
      target: text(p.target),
      steps: (Array.isArray(p.steps) ? p.steps : []).map(text).filter(Boolean),
      ...(text(f.path)
        ? { file: { path: text(f.path), added: text(f.added) } }
        : {}),
    };
  }
  return {
    kind: "missing",
    message: text(p.message) || "Tia couldn't find where to install the tag.",
  };
}

export async function run(
  session: Session,
  ws: string,
  route: Route,
  site: string,
  repo: string | null,
): Promise<Done> {
  const d = rec(
    (
      await send(session, ws, {
        action: "run",
        route,
        site,
        ...(repo ? { repo } : {}),
      })
    ).done,
  );
  const link = text(d.link);
  return {
    link: /^https:\/\//.test(link) ? link : "",
    label: text(d.label),
    live: d.live === true,
  };
}

export const check = async (session: Session, ws: string, site: string) =>
  (await send(session, ws, { action: "check", site })).found === true;

export const toDeveloper = (
  session: Session,
  ws: string,
  site: string,
  email: string,
  platform: Platform,
) => send(session, ws, { action: "developer", site, email, platform });

export type Site = { domain: string; key: string; seen: boolean };

/** The workspace's sites, their newest visits and every named one, and how many visits there are of each kind. */
export async function feed(
  session: Session,
  ws: string,
): Promise<{ sites: Site[]; visits: Visit[]; counts: Tally[] }> {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const r = await send(session, ws, { action: "feed", zone });
  const sites = (Array.isArray(r.sites) ? r.sites : [])
    .map(rec)
    .map((s) => ({
      domain: text(s.domain),
      key: text(s.key),
      seen: s.seen === true,
    }))
    .filter((s) => s.domain && /^[0-9a-f]{32}$/.test(s.key));
  return { sites, visits: visitsFrom(r.visits), counts: talliesFrom(r.counts) };
}

/** The next older visits one filter shows, from a moment back. Fewer than PAGE means there are no more. */
export const PAGE = 1000;
/** The feed brings this many of the newest visits, then older named ones (site_visits_feed). */
export const NEWEST = 2000;
export const older = async (session: Session, ws: string, f: { before: number; show: Show; country: string; source: string }) =>
  visitsFrom((await send(session, ws, { action: "more", ...f })).visits);

/** The site's key, made the first time it's asked for. */
export async function siteKey(session: Session, ws: string, site: string) {
  const k = text((await send(session, ws, { action: "site", site })).key);
  if (!/^[0-9a-f]{32}$/.test(k))
    throw new Error("The site key couldn't be created. Try again.");
  return k;
}
