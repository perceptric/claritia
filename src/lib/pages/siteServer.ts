import "server-only";
import { safeFetch } from "../safeFetch.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import { appBase } from "../billing.ts";
import { dbError, UserError } from "../errors.ts";
import { fail } from "../http.ts";
import { hostIsPrivate } from "../privateNet.ts";
import { seal, unseal } from "../seal.ts";
import { requireUser, roleIn, type Auth } from "../serverAuth.ts";
import { serviceClient } from "../serviceClient.ts";
import { isUuid } from "../uuid.ts";
import { checkPlace } from "./check.ts";
import { pageTitle } from "./plain.ts";
import { plainBodyFor } from "./plainCopy.tsx";
import { loadPublicPage } from "./public.ts";
import {
  MESSAGES,
  SiteError,
  shopifyCheck,
  shopifyPublish,
  wordpressCheck,
  wordpressPublish,
  type Published,
} from "./sites.ts";
import {
  embedSnippet,
  pathOf,
  pathSnippets,
  type PathSnippets,
} from "./snippets.ts";

// Publishing a landing page to its place, Check now, and the workspace's WordPress and Shopify connections, on the
// server (docs/landing-sites-plan.md section 3). The member's own client publishes and sets the place (197 and 213
// check membership); the server's client reads the sealed keys and saves Check's answer, which members can't write.

export const TARGETS = [
  "claritia",
  "domain",
  "path",
  "wordpress",
  "shopify",
  "embed",
] as const;
export type Target = (typeof TARGETS)[number];
export const isTarget = (v: unknown): v is Target =>
  typeof v === "string" && (TARGETS as readonly string[]).includes(v);
export type SiteKind = "wordpress" | "shopify";

const NOT_FOUND = 404;
const SERVER = 500;
/** landing_pages.target_error's limit (213). */
const ERROR_MAX = 300;
const PAGE_COLS =
  "id, workspace_id, slug, name, status, target, target_url, remote_id, target_checked_at, target_ok, target_error";

export type PageRow = {
  id: string;
  workspace_id: string;
  slug: string;
  name: string;
  status: string;
  target: Target;
  target_url: string | null;
  remote_id: string | null;
  target_checked_at: string | null;
  target_ok: boolean | null;
  target_error: string | null;
};
type Db = SupabaseClient;
export type PageCtx = { auth: Auth; db: Db; page: PageRow };
export type Denied = { denied: Response };

const deny = (error: string, status: number): Denied => ({
  denied: Response.json({ error }, { status }),
});

/** The signed-in member, the server's client and the page (read as the member, so another workspace's is "not found"). */
export async function pageContext(
  request: Request,
  id: string,
  workspaceId: unknown,
): Promise<PageCtx | Denied> {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth;
  if (!isUuid(id)) return deny("Page not found.", NOT_FOUND);
  const db = serviceClient();
  if (!db) return deny("The server is not set up for this.", SERVER);
  const { data, error } = await auth.sb
    .from("landing_pages")
    .select(PAGE_COLS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw dbError(error);
  const page = data as PageRow | null;
  if (!page || (workspaceId !== undefined && workspaceId !== page.workspace_id))
    return deny("Page not found.", NOT_FOUND);
  if (!(await roleIn(auth, page.workspace_id)))
    return deny("Page not found.", NOT_FOUND);
  return { auth, db, page };
}

/** The signed-in member and the server's client for a workspace. */
export async function workspaceContext(
  request: Request,
  workspaceId: unknown,
): Promise<{ auth: Auth; db: Db; ws: string } | Denied> {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth;
  if (
    typeof workspaceId !== "string" ||
    !isUuid(workspaceId) ||
    !(await roleIn(auth, workspaceId))
  )
    return deny("Workspace not found.", NOT_FOUND);
  const db = serviceClient();
  if (!db) return deny("The server is not set up for this.", SERVER);
  return { auth, db, ws: workspaceId };
}

// Site connections ------------------------------------------------------------------------------------------------

export type SiteRow = {
  kind: SiteKind;
  site: string;
  username: string | null;
  created_at: string;
};
type Sealed = SiteRow & { secret: string };
const SITE_COLS = "kind, site, username, created_at";

export async function listSites(db: Db, ws: string): Promise<SiteRow[]> {
  const { data, error } = await db
    .from("site_connections")
    .select(SITE_COLS)
    .eq("workspace_id", ws)
    .order("kind");
  if (error) throw dbError(error);
  return (data ?? []) as SiteRow[];
}

async function sealedSite(
  db: Db,
  ws: string,
  kind: SiteKind,
): Promise<Sealed | null> {
  const { data, error } = await db
    .from("site_connections")
    .select(`${SITE_COLS}, secret`)
    .eq("workspace_id", ws)
    .eq("kind", kind)
    .maybeSingle();
  if (error) throw dbError(error);
  return (data as Sealed | null) ?? null;
}

// A WordPress site address: "acme.com" and "acme.com/blog" match; "localhost" and "acme.com/a b" don't.
// https://regex101.com/?regex=%5E(%5Ba-z0-9%5D(%5Ba-z0-9-%5D%7B0%2C61%7D%5Ba-z0-9%5D)%3F%5C.)%2B%5Ba-z%5D%7B2%2C63%7D(%5C%2F%5B%5E%5Cs%3F%23%3C%3E%22%5D*)%3F%24&testString=acme.com%2Fblog
const WP_SITE =
  /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(\/[^\s?#<>"]*)?$/;
// A Shopify store's own address: "acme.myshopify.com" matches; "acme.com" and "a.b.myshopify.com" don't.
// https://regex101.com/?regex=%5E%5Ba-z0-9%5D%5Ba-z0-9-%5D*%5C.myshopify%5C.com%24&testString=acme.myshopify.com
const SHOP = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;
// A scheme at the start: "https://" in "https://acme.com" matches; "acme.com" has none.
// https://regex101.com/?regex=%5Ehttps%3F%3A%5C%2F%5C%2F&flags=i&testString=https%3A%2F%2Facme.com
const SCHEME = /^https?:\/\//i;
// The REST or admin path a team may paste with the address: "/wp-admin/x" and "/wp-json" match; "/blog" doesn't.
// https://regex101.com/?regex=%5C%2F(wp-admin%7Cwp-json%7Cwp-login%5C.php%7Cadmin)(%5C%2F.*)%3F%24&testString=acme.com%2Fwp-admin%2Fx
const ADMIN_PATH = /\/(wp-admin|wp-json|wp-login\.php|admin)(\/.*)?$/;
// Slashes at the end: "//" in "acme.com/blog//" matches; "acme.com/blog" has none.
// https://regex101.com/?regex=%5C%2F%2B%24&testString=acme.com%2Fblog%2F%2F
const TRAILING = /\/+$/;

/** A site address as kept: no scheme, no admin path, no trailing slash, the host lower-case. */
export function cleanSite(raw: string): string {
  const s = raw
    .trim()
    .replace(SCHEME, "")
    .split("?")[0]!
    .split("#")[0]!
    .replace(ADMIN_PATH, "")
    .replace(TRAILING, "");
  const slash = s.indexOf("/");
  return slash < 0
    ? s.toLowerCase()
    : `${s.slice(0, slash).toLowerCase()}${s.slice(slash)}`;
}

const hostOf = (site: string) => site.split("/")[0]!;

async function save(
  db: Db,
  ws: string,
  kind: SiteKind,
  site: string,
  username: string | null,
  secret: string,
): Promise<SiteRow> {
  // `config` is Blog's (the store's blog and address), and belongs to the site it was read from.
  const had = await sealedSite(db, ws, kind);
  const { data, error } = await db
    .from("site_connections")
    .upsert(
      {
        workspace_id: ws,
        kind,
        site,
        username,
        secret: seal(secret),
        ...(had && had.site !== site ? { config: {} } : {}),
        created_at: new Date().toISOString(),
      },
      { onConflict: "workspace_id,kind" },
    )
    .select(SITE_COLS)
    .single();
  if (error) throw dbError(error);
  return data as SiteRow;
}

/** The workspace's Shopify app connection (Apps), as a store and token, or null. */
async function shopifyApp(
  db: Db,
  ws: string,
): Promise<{ shop: string; token: string } | null> {
  const { data, error } = await db
    .from("sources")
    .select("id, status")
    .eq("workspace_id", ws)
    .eq("kind", "shopify")
    .maybeSingle();
  if (error) throw dbError(error);
  const src = data as { id: string; status: string } | null;
  if (!src || src.status === "disconnected") return null;
  const sec = await db
    .from("source_secrets")
    .select("sealed")
    .eq("source_id", src.id)
    .maybeSingle();
  if (sec.error) throw dbError(sec.error);
  const sealed = (sec.data as { sealed: string } | null)?.sealed;
  if (!sealed) return null;
  const creds = JSON.parse(unseal(sealed)) as {
    type?: string;
    values?: Record<string, string>;
  };
  const shop = cleanSite(creds.values?.shop ?? "");
  const token = creds.values?.token ?? "";
  return SHOP.test(shop) && token ? { shop, token } : null;
}

export type SiteInput = {
  kind?: unknown;
  site?: unknown;
  username?: unknown;
  secret?: unknown;
  useApp?: unknown;
};
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Check the keys with the site, then keep them sealed. Throws a plain line. */
export async function connectSite(
  db: Db,
  ws: string,
  b: SiteInput,
  o: { fetcher?: typeof fetch } = {},
): Promise<SiteRow> {
  if (b.kind === "wordpress") {
    const site = cleanSite(str(b.site));
    const username = str(b.username);
    const secret = str(b.secret);
    if (!WP_SITE.test(site))
      throw new UserError("Enter your site's address, such as acme.com.");
    if (!username || !secret)
      throw new UserError("Enter the username and an Application Password.");
    if (await hostIsPrivate(hostOf(site)))
      throw new UserError("This URL isn't publicly accessible.");
    await wordpressCheck({ site, username, password: secret }, o.fetcher ?? safeFetch);
    return save(db, ws, "wordpress", site, username, secret);
  }
  if (b.kind === "shopify") {
    const app = b.useApp === true ? await shopifyApp(db, ws) : null;
    if (b.useApp === true && !app)
      throw new UserError("Connect Shopify in Apps first.");
    const shop = app?.shop ?? cleanSite(str(b.site));
    const token = app?.token ?? str(b.secret);
    if (!SHOP.test(shop))
      throw new UserError(
        "Enter the store's address, such as acme.myshopify.com.",
      );
    if (!token) throw new UserError("Enter the Admin API access token.");
    await shopifyCheck({ shop, token }, o.fetcher ?? safeFetch);
    return save(db, ws, "shopify", shop, null, token);
  }
  throw new UserError("Select WordPress or Shopify.");
}

export async function removeSite(
  db: Db,
  ws: string,
  kind: unknown,
): Promise<void> {
  if (kind !== "wordpress" && kind !== "shopify")
    throw new UserError("Select WordPress or Shopify.");
  const { error } = await db
    .from("site_connections")
    .delete()
    .eq("workspace_id", ws)
    .eq("kind", kind);
  if (error) throw dbError(error);
}

// Publishing ------------------------------------------------------------------------------------------------------

export type PublishAnswer = {
  id: string;
  status: "live";
  target: Target;
  target_url: string | null;
  remote_id: string | null;
  /** Where the page lives, as a link: https://<target_url>, or the /l/ address. */
  link: string;
  snippets?: PathSnippets;
  snippet?: string;
};

const appHost = () => new URL(appBase()).host;

async function setTarget(
  ctx: PageCtx,
  target: Target,
  url: string | null,
  remote: string | null,
): Promise<{ target_url: string | null; remote_id: string | null }> {
  const { data, error } = await ctx.auth.sb.rpc("landing_page_set_target", {
    p_id: ctx.page.id,
    p_target: target,
    p_url: url,
    p_remote: remote,
  });
  if (error) throw dbError(error);
  return data as { target_url: string | null; remote_id: string | null };
}

async function activeDomain(db: Db, ws: string): Promise<string | null> {
  const { data, error } = await db
    .from("link_domains")
    .select("hostname, status")
    .eq("workspace_id", ws)
    .maybeSingle();
  if (error) throw dbError(error);
  const d = data as { hostname: string; status: string } | null;
  return d?.status === "active" ? d.hostname : null;
}

async function builderKeys(
  db: Db,
  ws: string,
  kind: SiteKind,
): Promise<Sealed & { plain: string }> {
  const s = await sealedSite(db, ws, kind);
  if (!s)
    throw new UserError(
      kind === "wordpress"
        ? "Connect WordPress first."
        : "Connect Shopify first.",
    );
  return { ...s, plain: unseal(s.secret) };
}

/** A site connection's keys, unsealed, for other server code (Visitors' install, docs/visitors-plan.md Part 3b). */
export async function siteKeys(
  db: Db,
  ws: string,
  kind: SiteKind,
): Promise<{ site: string; username: string | null; secret: string } | null> {
  const s = await sealedSite(db, ws, kind);
  return s
    ? { site: s.site, username: s.username, secret: unseal(s.secret) }
    : null;
}

/** Make or update the page in WordPress or Shopify from its live plain copy. */
async function pushToBuilder(
  ctx: PageCtx,
  kind: SiteKind,
  o: { fetcher?: typeof fetch },
): Promise<Published> {
  const live = await loadPublicPage(ctx.page.slug);
  const html = await plainBodyFor(ctx.page.slug);
  if (!live || html === null) throw new UserError("Publish the page first.");
  const keys = await builderKeys(ctx.db, ctx.page.workspace_id, kind);
  const { title } = pageTitle(live.doc, live.name, "");
  const remoteId = ctx.page.target === kind ? ctx.page.remote_id : null;
  if (kind === "wordpress")
    return wordpressPublish(
      { site: keys.site, username: keys.username ?? "", password: keys.plain },
      { id: ctx.page.id, title, slug: ctx.page.slug, html, remoteId },
      o.fetcher ?? safeFetch,
    );
  return shopifyPublish(
    { shop: keys.site, token: keys.plain },
    { title, handle: ctx.page.slug, html, remoteId },
    o.fetcher ?? safeFetch,
  );
}

/** Check what the place needs before the page goes live, so a refused publish changes nothing. */
async function ready(
  ctx: PageCtx,
  target: Target,
  url: string,
): Promise<string | null> {
  if (target === "domain")
    return (await activeDomain(ctx.db, ctx.page.workspace_id))
      ? null
      : "Connect a domain first. It needs to be live.";
  if (target === "path" && !url)
    return "Enter the page's address on your site, such as acme.com/spring.";
  if (target === "wordpress" || target === "shopify") {
    const s = await sealedSite(ctx.db, ctx.page.workspace_id, target);
    return s
      ? null
      : `Connect ${target === "wordpress" ? "WordPress" : "Shopify"} first.`;
  }
  return null;
}

/**
 * Publish the page (landing_page_publish) and put it in its place. With no target, the place it has. Throws a plain
 * line (UserError or SiteError) when the place refuses; the page stays live at /l/<slug> then.
 */
export async function publishTo(
  ctx: PageCtx,
  input: { target?: unknown; url?: unknown },
  o: { fetcher?: typeof fetch } = {},
): Promise<PublishAnswer> {
  if (input.target !== undefined && !isTarget(input.target))
    throw new UserError("Select where the page lives.");
  const target: Target = isTarget(input.target)
    ? input.target
    : ctx.page.target;
  const typed = str(input.url);
  const url =
    typed || (target === ctx.page.target ? (ctx.page.target_url ?? "") : "");
  const problem = await ready(ctx, target, url);
  if (problem) throw new UserError(problem);
  const pub = await ctx.auth.sb.rpc("landing_page_publish", {
    p_id: ctx.page.id,
    p_live: true,
  });
  if (pub.error) throw dbError(pub.error);
  const base = appBase();
  const slug = ctx.page.slug;
  let saved: { target_url: string | null; remote_id: string | null };
  if (target === "claritia")
    saved = await setTarget(ctx, target, `${appHost()}/l/${slug}`, null);
  else if (target === "domain")
    saved = await setTarget(
      ctx,
      target,
      `${await activeDomain(ctx.db, ctx.page.workspace_id)}/${slug}`,
      null,
    );
  else if (target === "wordpress" || target === "shopify") {
    const done = await pushToBuilder(ctx, target, o);
    saved = await setTarget(ctx, target, done.link, done.id);
  } else saved = await setTarget(ctx, target, url || null, null);
  const link =
    saved.target_url && target !== "embed"
      ? `https://${saved.target_url}`
      : `${base}/l/${slug}`;
  const answer: PublishAnswer = {
    id: ctx.page.id,
    status: "live",
    target,
    target_url: saved.target_url,
    remote_id: saved.remote_id,
    link,
  };
  if (target === "path" && saved.target_url)
    answer.snippets = pathSnippets({
      base,
      slug,
      path: pathOf(saved.target_url),
    });
  if (target === "embed") answer.snippet = embedSnippet({ base, slug });
  return answer;
}

const NO_ANSWER: Record<SiteKind, string> = {
  wordpress: MESSAGES.wpNoAnswer,
  shopify: MESSAGES.shopNoAnswer,
};

/** After the editor's own Publish: the WordPress or Shopify page gets the new copy too. Null when there's nothing to do. */
export async function republishBuilder(
  ctx: PageCtx,
  o: { fetcher?: typeof fetch } = {},
): Promise<{ error: string | null } | null> {
  const kind = ctx.page.target;
  if (kind !== "wordpress" && kind !== "shopify") return null;
  try {
    const done = await pushToBuilder(ctx, kind, o);
    await setTarget(ctx, kind, done.link, done.id);
    return { error: null };
  } catch (e) {
    return { error: e instanceof UserError ? e.message : NO_ANSWER[kind] };
  }
}

// Check now -------------------------------------------------------------------------------------------------------

export type CheckAnswer = {
  ok: boolean;
  error: string | null;
  checked_at: string;
  target: Target;
  target_url: string | null;
};

/** Fetch the place and look for the page; the answer is saved with the server's client. */
export async function checkTarget(
  ctx: PageCtx,
  o: { fetcher?: typeof fetch } = {},
): Promise<CheckAnswer> {
  const p = ctx.page;
  const r =
    p.status === "live"
      ? await checkPlace(
          p.target_url,
          { id: p.id, slug: p.slug, embed: p.target === "embed" },
          { fetcher: o.fetcher ?? safeFetch, isPrivate: (h) => hostIsPrivate(h) },
        )
      : { ok: false, error: "Publish the page first." };
  const checked_at = new Date().toISOString();
  const { error } = await ctx.db
    .from("landing_pages")
    .update({
      target_ok: r.ok,
      target_error: r.error?.slice(0, ERROR_MAX) ?? null,
      target_checked_at: checked_at,
    })
    .eq("id", p.id);
  if (error) throw dbError(error);
  return {
    ok: r.ok,
    error: r.error,
    checked_at,
    target: p.target,
    target_url: p.target_url,
  };
}

// Answers ---------------------------------------------------------------------------------------------------------

/** A request's JSON body, or {} when it has none. */
export async function bodyOf<T extends object>(
  request: Request,
): Promise<Partial<T>> {
  try {
    const b = (await request.json()) as unknown;
    return b && typeof b === "object" ? (b as Partial<T>) : {};
  } catch {
    return {};
  }
}

/** fail(), plus WordPress and Shopify's refusal `code` (src/lib/pages/sites.ts) for the screens. */
export async function failWithCode(e: unknown): Promise<Response> {
  const res = fail(e);
  if (!(e instanceof SiteError) || res.status >= SERVER) return res;
  return Response.json(
    { ...((await res.json()) as object), code: e.code },
    { status: res.status },
  );
}
