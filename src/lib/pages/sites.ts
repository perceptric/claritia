// Real pages in a team's WordPress site and Shopify store (docs/landing-sites-plan.md section 3): check the keys a
// team gives, and make or update the page with the landing page's plain copy (?part=body) as its content. Every call
// takes a fetch (a fake one in the tests), waits at most 10 seconds, and fails with a plain line a person can act on.
// What we send: the page's title, address and HTML, to the team's own site only.
//
// WordPress: the REST API at https://<site>/wp-json/wp/v2 with Basic auth (a username and an Application Password,
// WordPress 5.6 and up). Shopify: the Admin GraphQL API with the store's Admin API access token; making pages needs
// the write_online_store_pages scope.

import { UserError } from "../errors.ts";
import { SHOPIFY_API } from "../sources/apps.ts";

export const SITE_TIMEOUT_MS = 10_000;
const UNAUTHORIZED = 401;
const PAYMENT_REQUIRED = 402;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const LOCKED = 423;
const TITLE_MAX = 255;
const OK_FROM = 200;
const OK_TO = 300;
const ok = (status: number) => status >= OK_FROM && status < OK_TO;

export type SiteErrorCode = "wrong_password" | "wrong_user" | "cant_publish" | "not_wordpress" | "no_answer" | "shopify_scope" | "wrong_token" | "store_closed" | "refused";

/** A WordPress or Shopify problem, with a code the screens may use. */
export class SiteError extends UserError {
  readonly code: SiteErrorCode;
  constructor(message: string, code: SiteErrorCode) {
    super(message);
    this.code = code;
  }
}

export const SHOPIFY_SCOPE = "write_online_store_pages";
export const MESSAGES = {
  wpPassword: "WordPress rejected the password.",
  wpUser: "WordPress doesn't know that username.",
  wpCantPublish: "That WordPress user can't publish pages. Use an Administrator or Editor.",
  wpNotWordPress: "WordPress wasn't detected on this site. Check the URL.",
  wpNoAnswer: "WordPress didn't respond. Check the site's address and try again.",
  shopScope: `Your Shopify app needs the ${SHOPIFY_SCOPE} permission.`,
  shopToken: "Shopify rejected the access token.",
  shopClosed: "This Shopify store is closed or locked.",
  shopNoAnswer: "Shopify didn't respond. Check the store's address and try again.",
} as const;

type Fetch = typeof fetch;
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const text = (v: unknown) => (typeof v === "string" ? v : "");

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

const REDIRECT_FROM = 300;
const REDIRECT_TO = 400;

/** One call, no redirects followed (a redirect could lead anywhere): a moved site says where to. */
async function send(f: Fetch, url: string, init: RequestInit, noAnswer: string): Promise<Response> {
  let res: Response;
  try {
    res = await f(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(SITE_TIMEOUT_MS) });
  } catch {
    throw new SiteError(noAnswer, "no_answer");
  }
  if (res.status >= REDIRECT_FROM && res.status < REDIRECT_TO) {
    const to = movedTo(res.headers.get("location"), url);
    throw new SiteError(to ? `That address moves to ${to}. Enter that one.` : noAnswer, "no_answer");
  }
  return res;
}

/** The host (and path before /wp-json or /admin) a redirect points at, or "" when it can't be read. */
function movedTo(location: string | null, from: string): string {
  if (!location) return "";
  try {
    const u = new URL(location, from);
    const cut = [u.pathname.indexOf("/wp-json"), u.pathname.indexOf("/admin/api")].filter((i) => i >= 0);
    const path = cut.length > 0 ? u.pathname.slice(0, Math.min(...cut)) : "";
    return `${u.host}${path}`;
  } catch {
    return "";
  }
}

// WordPress -------------------------------------------------------------------------------------------------------

/** site is "acme.com" or "acme.com/blog" (no scheme: always https). */
export type WordPress = { site: string; username: string; password: string };
export type Published = { id: string; link: string };

const wpUrl = (w: WordPress, path: string) => `https://${w.site}/wp-json/wp/v2/${path}`;
const basic = (w: WordPress) => `Basic ${Buffer.from(`${w.username}:${w.password}`, "utf8").toString("base64")}`;

/** WordPress's error answer as a plain line (check: the codes are WordPress core's REST error codes). */
function wpError(status: number, body: unknown): SiteError {
  const code = text(obj(body).code);
  if (code === "invalid_username" || code === "incorrect_username") return new SiteError(MESSAGES.wpUser, "wrong_user");
  if (status === UNAUTHORIZED) return new SiteError(MESSAGES.wpPassword, "wrong_password");
  if (status === FORBIDDEN) return new SiteError(MESSAGES.wpCantPublish, "cant_publish");
  if (status === NOT_FOUND || !code) return new SiteError(MESSAGES.wpNotWordPress, "not_wordpress");
  const said = text(obj(body).message).slice(0, TITLE_MAX);
  return new SiteError(said ? `WordPress returned: ${said}` : `WordPress answered ${status}.`, "refused");
}

async function wp(w: WordPress, f: Fetch, path: string, init: RequestInit = {}): Promise<{ status: number; body: unknown }> {
  const res = await send(f, wpUrl(w, path), { ...init, headers: { authorization: basic(w), accept: "application/json", ...(init.body ? { "content-type": "application/json" } : {}) } }, MESSAGES.wpNoAnswer);
  return { status: res.status, body: await readJson(res) };
}

/** Check the keys: who they sign in as. */
export async function wordpressCheck(w: WordPress, f: Fetch = fetch): Promise<{ name: string }> {
  const r = await wp(w, f, "users/me");
  if (!ok(r.status)) throw wpError(r.status, r.body);
  const name = text(obj(r.body).name);
  if (!name && !obj(r.body).id) throw new SiteError(MESSAGES.wpNotWordPress, "not_wordpress");
  return { name };
}

/**
 * The content WordPress keeps: the plain copy inside a Custom HTML block, so the block editor leaves it as it is and
 * WordPress doesn't add paragraphs to it (check: wpautop skips posts made of blocks since WordPress 5.0). A user
 * without unfiltered_html (Editors on multisite) has scripts taken out by WordPress: check.
 */
export const wordpressContent = (html: string) => `<!-- wp:html -->\n${html}\n<!-- /wp:html -->`;

/** Whether a page there is this landing page: its content names it (plain.ts). */
const wpNames = (x: unknown, id: string) => text(obj(obj(x).content).raw).includes(`data-claritia-page-id="${id}"`);

/** The page we made, when it's still ours: the same number on another site, after a switch, is someone else's page. */
async function wpOurs(w: WordPress, page: { id?: string; remoteId: string | null }, f: Fetch): Promise<string | null> {
  if (!page.remoteId || !page.id) return page.remoteId;
  const r = await wp(w, f, `pages/${encodeURIComponent(page.remoteId)}?context=edit`);
  if (r.status === NOT_FOUND && text(obj(r.body).code) === "rest_post_invalid_id") return null;
  if (!ok(r.status)) throw wpError(r.status, r.body);
  return wpNames(r.body, page.id) ? page.remoteId : null;
}

/** The names WordPress gives pages with the same one: "spring", "spring-2" and on. */
const SAME_NAME_MAX = 10;
/** The page an earlier publish made here when its answer was lost. */
async function wpMade(w: WordPress, page: { id?: string; slug: string }, f: Fetch): Promise<string | null> {
  if (!page.id) return null;
  const slugs = Array.from({ length: SAME_NAME_MAX }, (_, i) => (i ? `${page.slug}-${i + 1}` : page.slug));
  const r = await wp(w, f, `pages?slug=${slugs.join(",")}&status=any&context=edit&per_page=100`);
  if (!ok(r.status)) throw wpError(r.status, r.body);
  if (!Array.isArray(r.body)) throw new SiteError(MESSAGES.wpNotWordPress, "not_wordpress");
  const hit = r.body.find((x) => wpNames(x, page.id!));
  return hit ? String(obj(hit).id) : null;
}

/**
 * Make the page, or update the one we made (a page deleted in WordPress is made again). `id` is the landing page's
 * own, to find one made before whose answer was lost and to leave other pages alone.
 */
export async function wordpressPublish(w: WordPress, page: { id?: string; title: string; slug: string; html: string; remoteId: string | null }, f: Fetch = fetch): Promise<Published> {
  const body = JSON.stringify({ title: page.title.slice(0, TITLE_MAX), slug: page.slug, status: "publish", content: wordpressContent(page.html) });
  const make = async () => {
    const made = await wpMade(w, page, f);
    return wp(w, f, made ? `pages/${made}` : "pages", { method: "POST", body });
  };
  const ours = await wpOurs(w, page, f);
  const first = ours ? await wp(w, f, `pages/${encodeURIComponent(ours)}`, { method: "POST", body }) : await make();
  const gone = ours !== null && first.status === NOT_FOUND && text(obj(first.body).code) === "rest_post_invalid_id";
  const r = gone ? await make() : first;
  if (!ok(r.status)) throw wpError(r.status, r.body);
  const b = obj(r.body);
  const id = typeof b.id === "number" || typeof b.id === "string" ? String(b.id) : "";
  const link = text(b.link);
  if (!id || !link) throw new SiteError(MESSAGES.wpNotWordPress, "not_wordpress");
  return { id, link };
}

// Shopify ---------------------------------------------------------------------------------------------------------

/** shop is "x.myshopify.com". */
export type Shopify = { shop: string; token: string };

const shopUrl = (s: Shopify) => `https://${s.shop}/admin/api/${SHOPIFY_API}/graphql.json`;

/** Shopify's error answer as a plain line (check: a missing scope is ACCESS_DENIED naming the scope). */
function shopError(status: number, body: unknown): SiteError | null {
  if (status === UNAUTHORIZED) return new SiteError(MESSAGES.shopToken, "wrong_token");
  if (status === PAYMENT_REQUIRED || status === LOCKED) return new SiteError(MESSAGES.shopClosed, "store_closed");
  if (status === FORBIDDEN) return new SiteError(MESSAGES.shopScope, "shopify_scope");
  const errors = Array.isArray(obj(body).errors) ? (obj(body).errors as unknown[]) : [];
  const said = errors.map((e) => `${text(obj(e).message)} ${text(obj(obj(e).extensions).code)}`).join(" ");
  if (said.includes(SHOPIFY_SCOPE) || said.includes("ACCESS_DENIED")) return new SiteError(MESSAGES.shopScope, "shopify_scope");
  if (!ok(status)) return new SiteError(MESSAGES.shopNoAnswer, "no_answer");
  if (errors.length > 0) return new SiteError(`Shopify said: ${text(obj(errors[0]).message).slice(0, TITLE_MAX) || "the request was refused"}`, "refused");
  return null;
}

async function gql(s: Shopify, f: Fetch, query: string, variables: Obj = {}): Promise<Obj> {
  const res = await send(f, shopUrl(s), { method: "POST", headers: { "x-shopify-access-token": s.token, "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ query, variables }) }, MESSAGES.shopNoAnswer);
  const body = await readJson(res);
  const problem = shopError(res.status, body);
  if (problem) throw problem;
  return obj(obj(body).data);
}

const CHECK = "query { shop { name primaryDomain { host } } currentAppInstallation { accessScopes { handle } } }";

/** Check the token: the store's name and its own domain, and that the app may make pages. */
export async function shopifyCheck(s: Shopify, f: Fetch = fetch): Promise<{ name: string; host: string }> {
  const d = await gql(s, f, CHECK);
  const shop = obj(d.shop);
  const scopes = (Array.isArray(obj(obj(d.currentAppInstallation)).accessScopes) ? (obj(d.currentAppInstallation).accessScopes as unknown[]) : []).map((x) => text(obj(x).handle));
  if (!scopes.includes(SHOPIFY_SCOPE)) throw new SiteError(MESSAGES.shopScope, "shopify_scope");
  return { name: text(shop.name), host: text(obj(shop.primaryDomain).host) || s.shop };
}

const PAGE_FIELDS = "page { id handle } userErrors { field message code }";
const CREATE = `mutation($page: PageCreateInput!) { pageCreate(page: $page) { ${PAGE_FIELDS} } }`;
const UPDATE = `mutation($id: ID!, $page: PageUpdateInput!) { pageUpdate(id: $id, page: $page) { ${PAGE_FIELDS} } }`;
const HOST = "query { shop { primaryDomain { host } } }";

// Shopify saying a page is gone: "Page does not exist" and "Page not found" match; "Handle has already been taken"
// doesn't. https://regex101.com/?regex=not%20found%7Cdoes%20not%20exist&flags=i&testString=Page%20does%20not%20exist
const MISSING = /not found|does not exist/i;

type PageAnswer = { page: Obj; errors: Obj[] };
const answerOf = (d: Obj, key: string): PageAnswer => {
  const a = obj(d[key]);
  return { page: obj(a.page), errors: (Array.isArray(a.userErrors) ? a.userErrors : []).map(obj) };
};

/** Make the page, or update the one we made (a page deleted in Shopify is made again). Link on the store's domain. */
export async function shopifyPublish(s: Shopify, page: { title: string; handle: string; html: string; remoteId: string | null }, f: Fetch = fetch): Promise<Published> {
  const input = { title: page.title.slice(0, TITLE_MAX), handle: page.handle, body: page.html, isPublished: true };
  const make = async () => answerOf(await gql(s, f, CREATE, { page: input }), "pageCreate");
  const first = page.remoteId ? answerOf(await gql(s, f, UPDATE, { id: page.remoteId, page: input }), "pageUpdate") : await make();
  const gone = page.remoteId !== null && !first.page.id && first.errors.some((e) => text(e.code) === "NOT_FOUND" || MISSING.test(text(e.message)));
  const r = gone ? await make() : first;
  if (r.errors.length > 0 || !r.page.id) throw new SiteError(`Shopify said: ${text(r.errors[0]?.message) || "the page wasn't saved"}`, "refused");
  const host = text(obj(obj(obj(await gql(s, f, HOST)).shop).primaryDomain).host) || s.shop;
  return { id: text(r.page.id), link: `https://${host}/pages/${text(r.page.handle) || page.handle}` };
}
