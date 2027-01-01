import { alertsFrom } from "@/lib/alertSender";
import { systemSend } from "@/lib/email/senders";
import { dbError } from "@/lib/errors";
import { allowed } from "@/lib/forms/server";
import { bad, fail } from "@/lib/http";
import { developerMail } from "@/lib/visitors/developerMail";
import { devAddress } from "@/lib/pages/developerEmail";
import { bodyOf, workspaceContext } from "@/lib/pages/siteServer";
import { signState } from "@/lib/sources/oauth";
import { tieTo } from "@/lib/sources/oauthTie";
import {
  hasTag,
  PLATFORMS,
  ROUTES,
  type Platform,
  type Route,
} from "@/lib/visitors/install";
import {
  cleanDomain,
  connections,
  connectUrl,
  knownSite,
  lookAt,
  plan,
  readSite,
  run,
  siteKey,
} from "@/lib/visitors/installServer";
import { SHOWN_DAYS } from "@/lib/visitors/track";

// Visitors' setup wizard on the server (docs/visitors-plan.md, Part 3b). Any member of the workspace.
//   POST { workspaceId, action: "feed", zone }                      → { sites, visits, counts }  the workspace's sites, its newest
//                                                                     visits and every named one, and how many there are of each kind
//   POST { workspaceId, action: "more", before, show, country, source } → { visits }  the next 1,000 older visits
//   POST { workspaceId, action: "look", site }                      → { platform, gtm, routes, found, connected }
//   POST { workspaceId, action: "site", site }                      → { key }  the site's key, made the first time
//   POST { workspaceId, action: "connect", route }                  → { url }  Composio's sign-in page
//   POST { workspaceId, action: "plan", route, site, repo? }        → { plan }  what Tia will change
//   POST { workspaceId, action: "run", route, site, repo? }         → { done }  Tia's change (the plan worked out again)
//   POST { workspaceId, action: "check", site }                     → { found }  a visit came in, or the tag is on the home page
//   POST { workspaceId, action: "developer", site, email, platform } → { ok }  the email with the tag
// Errors are { error } with a 4xx. Changes are kept in audit_log ('visitors.install', 'visitors.developer').

const ROUTE_KEYS = Object.keys(ROUTES) as Route[];
const readRoute = (v: unknown): Route | null =>
  ROUTE_KEYS.find((r) => r === v) ?? null;
const readBuilt = (v: unknown): Platform =>
  (Object.keys(PLATFORMS) as Platform[]).find((p) => p === v) ?? "html";
/** Looks, plans and changes one member may ask for in a minute; changes are a few, each reaching the team's site. */
const LOOKS_A_MINUTE = 20;
const RUNS_A_MINUTE = 4;
const SENDS_A_MINUTE = 3;
const TOO_MANY = 429;

/** The last moment a date can hold, ms. */
const MAX_TIME = 8.64e15;
const words = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

type Body = {
  workspaceId: unknown;
  action: unknown;
  site: unknown;
  route: unknown;
  repo: unknown;
  email: unknown;
  platform: unknown;
  zone: unknown;
  before: unknown;
  show: unknown;
  country: unknown;
  source: unknown;
};

export async function POST(request: Request) {
  const b = await bodyOf<Body>(request);
  try {
    const c = await workspaceContext(request, b.workspaceId);
    if ("denied" in c) return c.denied;
    const who = c.auth.user.id;
    const slow = (kind: string, max: number) =>
      !allowed(`visitors-install:${kind}:${who}`, max);
    const audit = async (action: string, data: Record<string, unknown>) => {
      const saved = await c.db
        .from("audit_log")
        .insert({
          workspace_id: c.ws,
          actor: who,
          action,
          target: String(data.site ?? ""),
          data,
        });
      if (saved.error)
        console.error("[visitors/install] not recorded:", saved.error.message);
    };

    if (b.action === "connect") {
      const route = readRoute(b.route);
      if (!route) return bad("Select how Tia adds it.");
      const { tied, headers } = tieTo(request);
      const state = signState({ ws: c.ws, user: who, kind: route, tied });
      return Response.json({ url: await connectUrl(route, c.ws, state) }, { headers });
    }

    if (b.action === "feed") {
      const [sites, visits, counts] = await Promise.all([
        c.db
          .from("visitor_sites")
          .select("domain, key, seen_at")
          .eq("workspace_id", c.ws)
          .order("created_at"),
        c.db.rpc("site_visits_feed", { p_ws: c.ws, p_days: SHOWN_DAYS }),
        c.db.rpc("site_visits_counts", { p_ws: c.ws, p_days: SHOWN_DAYS, p_zone: words(b.zone, 64) }),
      ]);
      if (sites.error) throw dbError(sites.error);
      if (visits.error) throw dbError(visits.error);
      if (counts.error) throw dbError(counts.error);
      const list = (sites.data ?? []) as { domain: string; key: string; seen_at: string | null }[];
      return Response.json({
        sites: list.map((x) => ({ domain: x.domain, key: x.key, seen: !!x.seen_at })),
        visits: visits.data ?? [],
        counts: counts.data ?? [],
      });
    }
    if (b.action === "more") {
      const before = Number(b.before);
      if (!Number.isFinite(before) || before <= 0 || before > MAX_TIME) return bad("Refresh the page and try again.");
      const more = await c.db.rpc("site_visits_more", {
        p_ws: c.ws,
        p_days: SHOWN_DAYS,
        p_before: new Date(before).toISOString(),
        p_show: words(b.show, 20),
        p_country: words(b.country, 2),
        p_source: words(b.source, 253),
      });
      if (more.error) throw dbError(more.error);
      return Response.json({ visits: more.data ?? [] });
    }

    const site = cleanDomain(b.site);
    if (b.action === "look") {
      if (slow("look", LOOKS_A_MINUTE))
        return bad("Too many attempts. Wait a minute.", TOO_MANY);
      const [known, connected] = await Promise.all([
        knownSite(c.db, c.ws, site),
        connections(c.db, c.ws),
      ]);
      const look = await lookAt(site, known?.key ?? null);
      return Response.json({ ...look, found: look.found || !!known?.seen, connected });
    }
    if (b.action === "site")
      return Response.json({ key: await siteKey(c.db, c.ws, site) });
    if (b.action === "check") {
      if (slow("look", LOOKS_A_MINUTE))
        return bad("Too many attempts. Wait a minute.", TOO_MANY);
      const known = await knownSite(c.db, c.ws, site);
      if (!known) return Response.json({ found: false });
      if (known.seen) return Response.json({ found: true });
      return Response.json({ found: hasTag(await readSite(site), known.key) });
    }
    const key = await siteKey(c.db, c.ws, site);
    if (b.action === "developer") {
      const to = devAddress(b.email);
      if (!to) return bad("Enter a valid email.");
      if (slow("send", SENDS_A_MINUTE))
        return bad("Too many attempts. Wait a minute.", TOO_MANY);
      const ws = await c.db
        .from("workspaces")
        .select("name")
        .eq("id", c.ws)
        .maybeSingle();
      if (ws.error) throw dbError(ws.error);
      const team =
        (ws.data as { name: string | null } | null)?.name?.trim() ||
        "Your team";
      const mail = developerMail({
        team,
        from: c.auth.user.email ?? "A team member",
        site,
        key,
        platform: readBuilt(b.platform),
      });
      const err = await systemSend({
        from: alertsFrom(),
        to: [to],
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
      });
      if (err) {
        console.error("[visitors/install] email not sent:", err);
        return bad("The email couldn't be sent. Try again in a moment.", 503);
      }
      await audit("visitors.developer", {
        site,
        to,
        platform: readBuilt(b.platform),
      });
      return Response.json({ ok: true });
    }

    const route = readRoute(b.route);
    if (!route) return bad("Select how Tia adds it.");
    const repo = typeof b.repo === "string" ? b.repo : null;
    if (b.action === "plan") {
      if (slow("look", LOOKS_A_MINUTE))
        return bad("Too many attempts. Wait a minute.", TOO_MANY);
      return Response.json({ plan: await plan(c.db, c.ws, route, site, key, repo) });
    }
    if (b.action === "run") {
      if (slow("run", RUNS_A_MINUTE))
        return bad("Too many attempts. Wait a minute.", TOO_MANY);
      const done = await run(c.db, c.ws, route, site, key, repo);
      await audit("visitors.install", {
        site,
        route,
        repo,
        link: done.link ?? null,
      });
      return Response.json({ done });
    }
    return bad("Unknown action.");
  } catch (e) {
    return fail(e);
  }
}
