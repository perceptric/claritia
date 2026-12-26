// Every call the "Landing pages on your own site" screens make (docs/landing-sites-plan.md section 3), in one place:
// publishing a page to its place, the WordPress and Shopify connections, the link domain (/api/link-domain, Settings ›
// Link domain's route) and whether the workspace has a Shopify app. Answers are read with care: a field that's missing
// or of the wrong kind reads as empty, so a screen never breaks on a short answer.

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { getJson, must, postJson } from "../ui";
import { getLinkDomain, type LinkDomainState } from "../views/LinkDomainSettings";
import { GENERIC, newRef, UserError } from "@/lib/errors";
import type { DevPlatform, DevTopic } from "@/lib/pages/developerEmail";
import { BUILDERS, KNOWN_HOSTS, PATH_HOSTS, readTarget, type Builder, type PathHost, type Registrar, type Target } from "@/lib/pages/siteWords";

export type { LinkDomainState };
export const linkDomainKey = (ws: string) => `link_domain:${ws}`;
export const sitesKey = (ws: string) => `landing_sites:${ws}`;
export const shopifyAppKey = (ws: string) => `landing_shopify_app:${ws}`;

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
const text = (v: unknown): string => (typeof v === "string" ? v : "");

// The link domain ---------------------------------------------------------------------------------------------------

export const fetchLinkDomain = getLinkDomain;

/** Add (owners, paid plans), check again, or remove (owners) the workspace's domain. Answers its new state. */
export const linkDomainAct = (session: Session, ws: string, action: "add" | "check" | "remove", hostname?: string) =>
  postJson<LinkDomainState>(session, "/api/link-domain", { workspaceId: ws, action, ...(hostname ? { hostname } : {}) });

// WordPress and Shopify ---------------------------------------------------------------------------------------------

/** A connected WordPress site or Shopify store (`site_connections`, never its secret). */
export type SiteConnection = { kind: Builder; site: string; username: string | null; created_at: string };

const readConnection = (v: unknown): SiteConnection | null => {
  const r = rec(v);
  const kind = BUILDERS.find((b) => b === r.kind);
  if (!kind) return null;
  return { kind, site: text(r.site), username: text(r.username) || null, created_at: text(r.created_at) };
};

/** GET /api/pages/sites: the workspace's connections, read from `sites` (or `connections`) in the answer. */
export async function fetchSites(session: Session, ws: string): Promise<SiteConnection[]> {
  const r = await getJson<Rec>(session, `/api/pages/sites?workspaceId=${ws}`);
  const list = [r.sites, r.connections].find(Array.isArray) ?? [];
  return (list as unknown[]).map(readConnection).filter((c): c is SiteConnection => c !== null);
}

export type ConnectBody = { kind: "wordpress"; site: string; username: string; secret: string } | { kind: "shopify"; site: string; secret: string } | { kind: "shopify"; useApp: true };

/** POST /api/pages/sites: the server checks the keys, then saves them. */
export const connectSite = (session: Session, ws: string, body: ConnectBody) => postJson(session, "/api/pages/sites", { workspaceId: ws, ...body });

async function readBody(res: Response): Promise<Rec> {
  try {
    return rec(await res.json());
  } catch {
    return {};
  }
}

/** DELETE /api/pages/sites?kind=: the connection goes. Pages already made there stay. */
export async function removeSite(session: Session, ws: string, kind: Builder): Promise<void> {
  const path = `/api/pages/sites?workspaceId=${ws}&kind=${kind}`;
  const res = await fetch(path, { method: "DELETE", headers: { Authorization: `Bearer ${session.access_token}` } });
  if (res.ok) return;
  const data = await readBody(res);
  const said = text(data.error).trim();
  if (said) throw new UserError(said);
  const ref = newRef();
  console.error(`[error ${ref}]`, "DELETE", path, res.status);
  throw new UserError(`${GENERIC} (Ref ${ref})`);
}

/** Whether the workspace connected Shopify in Apps, so its store and token can be used for pages too. */
export async function fetchShopifyApp(sb: SupabaseClient, ws: string): Promise<{ account: string } | null> {
  const rows = must(await sb.from("sources").select("account").eq("workspace_id", ws).eq("kind", "shopify").neq("status", "disconnected").limit(1)) as { account: string | null }[] | null;
  const first = rows?.[0];
  return first ? { account: first.account ?? "" } : null;
}

// Publishing --------------------------------------------------------------------------------------------------------

export type Published = {
  target: Target;
  /** Where it lives now, without https (go.acme.com/spring), or "" for Claritia's link. */
  targetUrl: string;
  /** The full link to open. */
  link: string;
  /** For a path on your site: the code for each host (any missing one is built on the screen). */
  snippets: Partial<Record<PathHost, string>>;
  /** For an embed: the snippet. */
  snippet: string;
};

function readPublished(raw: Rec, asked: Target): Published {
  const targetUrl = text(raw.target_url) || text(raw.targetUrl);
  const link = text(raw.link) || text(raw.url) || (targetUrl ? `https://${targetUrl}` : "");
  const codes = rec(raw.snippets);
  const snippets = Object.fromEntries(PATH_HOSTS.map((h) => [h.value, text(codes[h.value])]).filter(([, v]) => v)) as Partial<Record<PathHost, string>>;
  return { target: raw.target ? readTarget(raw.target) : asked, targetUrl, link, snippets, snippet: text(raw.snippet) };
}

/** POST /api/pages/<id>/publish { target, url? }: the page goes live at its place. */
export async function publishTo(session: Session, ws: string, id: string, target: Target, url: string): Promise<Published> {
  const raw = await postJson<Rec>(session, `/api/pages/${id}/publish`, { workspaceId: ws, target, ...(url ? { url } : {}) });
  return readPublished(rec(raw), target);
}

// Publishing's helpers -------------------------------------------------------------------------------------------------

/** GET /api/pages/registrar: who the domain is registered with, or null (the lookup fails quietly). */
export async function fetchRegistrar(session: Session, ws: string, domain: string): Promise<Registrar | null> {
  try {
    const r = rec(await getJson<Rec>(session, `/api/pages/registrar?workspaceId=${ws}&domain=${encodeURIComponent(domain)}`));
    const g = rec(r.registrar);
    const name = text(g.name);
    if (!name) return null;
    const known = (v: unknown) => KNOWN_HOSTS.find((k) => k === v) ?? null;
    return { name, zone: text(g.zone), key: known(g.key), dnsKey: known(g.dnsKey), dnsUrl: text(g.dnsUrl) || null };
  } catch {
    return null;
  }
}

export type InstructionsBody = { email: string; topic: DevTopic; platform?: DevPlatform; pageId?: string; hostname?: string };

/** POST /api/pages/developer: emails the setup steps to the team's developer. */
export const sendInstructions = (session: Session, ws: string, body: InstructionsBody) => postJson(session, "/api/pages/developer", { workspaceId: ws, ...body });
