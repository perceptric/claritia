import "server-only";
import { safeFetch } from "../safeFetch.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dbError, UserError } from "../errors.ts";
import { hostIsPrivate } from "../privateNet.ts";
import { seal, unseal } from "../seal.ts";
import { requireUser, roleIn, type Auth } from "../serverAuth.ts";
import { serviceClient } from "../serviceClient.ts";
import { isUuid } from "../uuid.ts";
import { kitsBrandFirst } from "../brand/workspaceKit.ts";
import {
  CMS,
  CMS_KINDS,
  Gone,
  Unsure,
  type CmsKind,
  type Conn,
  type PostOut,
  type Published,
} from "./cms.ts";
import { docToHtml } from "./html.ts";
import { docWords, SLUG_MAX } from "./post.ts";
import type { Voice } from "./tia.ts";

// Blog on the server (docs/blog-plan.md, 228): a member's posts, the workspace's CMS connections and publishing.
// Every call checks the member first; the server's client then writes, since members only read these tables.

type Db = SupabaseClient;
export type Ctx = { auth: Auth; db: Db; ws: string };
export type Denied = { denied: Response };

const NOT_FOUND = 404;
const SERVER = 503;
const CONFLICT = 409;
const deny = (error: string, status: number): Denied => ({
  denied: Response.json({ error }, { status }),
});

/** The signed-in member and the server's client for a workspace they belong to. */
export async function blogContext(
  request: Request,
  workspaceId: unknown,
): Promise<Ctx | Denied> {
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

// Posts -----------------------------------------------------------------------------------------------------------

export type PostRow = {
  id: string;
  title: string;
  description: string;
  slug: string;
  tags: string[];
  authors: string[];
  publish_date: string | null;
  body?: unknown;
  words: number;
  rev: number;
  cms: CmsKind | null;
  remote_id: string | null;
  url: string | null;
  live: boolean;
  /** When it goes live there; null for as soon as it was published. */
  live_at: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};
const LIST_COLS =
  "id, title, description, slug, tags, authors, publish_date, words, rev, cms, remote_id, url, live, live_at, published_at, created_at, updated_at";

export async function listPosts(db: Db, ws: string): Promise<PostRow[]> {
  const { data, error } = await db
    .from("blog_posts")
    .select(LIST_COLS)
    .eq("workspace_id", ws)
    .order("updated_at", { ascending: false })
    .limit(500);
  if (error) throw dbError(error);
  return (data ?? []) as PostRow[];
}

export async function getPost(
  db: Db,
  ws: string,
  id: string,
): Promise<PostRow> {
  if (!isUuid(id)) throw new UserError("Post not found.");
  const { data, error } = await db
    .from("blog_posts")
    .select(`${LIST_COLS}, body`)
    .eq("workspace_id", ws)
    .eq("id", id)
    .maybeSingle();
  if (error) throw dbError(error);
  if (!data) throw new UserError("Post not found.");
  return data as PostRow;
}

export type PostPatch = Partial<{
  title: unknown;
  description: unknown;
  slug: unknown;
  tags: unknown;
  authors: unknown;
  publish_date: unknown;
  body: unknown;
}>;
// A slug as kept: lower-case letters, digits and single dashes, no dash at either end ("" is none yet).
// https://regex101.com/?regex=%5E%5Ba-z0-9%5D(%5Ba-z0-9-%5D*%5Ba-z0-9%5D)%3F%24&testString=the-3-question-audit
const SLUG = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;
// A date as yyyy-mm-dd: "2026-12-21" matches; "21/12/2026" doesn't.
// https://regex101.com/?regex=%5E%5Cd%7B4%7D-%5Cd%7B2%7D-%5Cd%7B2%7D%24&testString=2026-12-21
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Characters of JSON. blog_posts_body_check (266) leaves room for the spaces the database adds. */
const BODY_MAX = 400_000;

/** A patch, checked field by field: what a member may change, in the shape the table keeps. Throws a plain line. */
export function cleanPatch(p: PostPatch): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const str = (v: unknown, max: number, what: string) => {
    if (typeof v !== "string") throw new UserError(`${what} must be words.`);
    if (v.length > max)
      throw new UserError(`${what} can be up to ${max} characters.`);
    return v;
  };
  if (p.title !== undefined)
    out.title = str(p.title, 200, "The title").replace(/\s+/g, " ").trim();
  if (p.description !== undefined)
    out.description = str(p.description, 400, "The description")
      .replace(/\s+/g, " ")
      .trim();
  if (p.slug !== undefined) {
    const s = str(p.slug, SLUG_MAX, "The slug");
    if (s && !SLUG.test(s))
      throw new UserError(
        "The slug can have lower-case letters, numbers and dashes.",
      );
    out.slug = s;
  }
  if (p.tags !== undefined) {
    if (!Array.isArray(p.tags) || p.tags.length > 10)
      throw new UserError("A post can have up to 10 tags.");
    out.tags = [
      ...new Set(p.tags.map((t) => str(t, 40, "A tag").trim()).filter(Boolean)),
    ];
  }
  if (p.authors !== undefined) {
    if (
      !Array.isArray(p.authors) ||
      p.authors.length > 10 ||
      !p.authors.every((a) => typeof a === "string" && isUuid(a))
    )
      throw new UserError("Select up to 10 authors from the team.");
    out.authors = [...new Set(p.authors)];
  }
  if (p.publish_date !== undefined) {
    if (
      p.publish_date !== null &&
      (typeof p.publish_date !== "string" || !DAY.test(p.publish_date))
    )
      throw new UserError("Select a date.");
    out.publish_date = p.publish_date;
  }
  if (p.body !== undefined) {
    const b = p.body as { type?: unknown; content?: unknown } | null;
    if (
      !b ||
      typeof b !== "object" ||
      b.type !== "doc" ||
      !Array.isArray(b.content)
    )
      throw new UserError("The post's body can't be read.");
    if (JSON.stringify(b).length > BODY_MAX)
      throw new UserError("This post is too long to save.");
    out.body = b;
    out.words = docWords(b as never);
  }
  return out;
}

const slugTaken = (e: { code?: string } | null) => e?.code === "23505";

export async function createPost(
  db: Db,
  ws: string,
  user: string,
  p: PostPatch = {},
): Promise<PostRow> {
  const fields = cleanPatch(p);
  const { data, error } = await db
    .from("blog_posts")
    .insert({ workspace_id: ws, created_by: user, authors: [user], ...fields })
    .select(`${LIST_COLS}, body`)
    .single();
  if (slugTaken(error))
    throw new UserError("Another post already uses that slug.");
  if (error) throw dbError(error);
  return data as PostRow;
}

/** Save only if nobody saved since `rev`: the new row, or a 409 the editor answers by loading the post again. */
export async function savePost(
  db: Db,
  ws: string,
  id: string,
  p: PostPatch,
  rev: unknown,
): Promise<PostRow> {
  if (!isUuid(id)) throw new UserError("Post not found.");
  if (typeof rev !== "number" || !Number.isInteger(rev))
    throw new UserError("Load the post again.");
  const fields = cleanPatch(p);
  const { data, error } = await db
    .from("blog_posts")
    .update({ ...fields, rev: rev + 1, updated_at: new Date().toISOString() })
    .eq("workspace_id", ws)
    .eq("id", id)
    .eq("rev", rev)
    .select(`${LIST_COLS}, body`)
    .maybeSingle();
  if (slugTaken(error))
    throw new UserError("Another post already uses that slug.");
  if (error) throw dbError(error);
  if (!data)
    throw Object.assign(
      new UserError(
        "Another user updated this post. Showing the latest version.",
      ),
      { status: CONFLICT },
    );
  return data as PostRow;
}

export async function deletePost(
  db: Db,
  ws: string,
  id: string,
): Promise<void> {
  if (!isUuid(id)) throw new UserError("Post not found.");
  const { error } = await db
    .from("blog_posts")
    .delete()
    .eq("workspace_id", ws)
    .eq("id", id);
  if (error) throw dbError(error);
}

// CMS connections -------------------------------------------------------------------------------------------------

export type ConnRow = {
  kind: CmsKind;
  site: string;
  username: string | null;
  config: Record<string, string>;
  created_at: string;
};
const CONN_COLS = "kind, site, username, config, created_at";

export async function listConns(db: Db, ws: string): Promise<ConnRow[]> {
  const { data, error } = await db
    .from("site_connections")
    .select(CONN_COLS)
    .eq("workspace_id", ws)
    .in("kind", CMS_KINDS)
    .order("created_at");
  if (error) throw dbError(error);
  return (data ?? []) as ConnRow[];
}

async function sealedConn(
  db: Db,
  ws: string,
  kind: CmsKind,
): Promise<Conn | null> {
  const { data, error } = await db
    .from("site_connections")
    .select(`${CONN_COLS}, secret`)
    .eq("workspace_id", ws)
    .eq("kind", kind)
    .maybeSingle();
  if (error) throw dbError(error);
  const r = data as (ConnRow & { secret: string }) | null;
  return r
    ? {
        kind,
        site: r.site,
        username: r.username,
        secret: unseal(r.secret),
        config: r.config ?? {},
      }
    : null;
}

// A site address as kept: no scheme, no trailing slash, the host lower-case ("acme.com" or "acme.com/blog").
export function cleanSite(raw: string): string {
  const s = raw
    .trim()
    .replace(/^https?:\/\//i, "")
    .split(/[?#]/)[0]!
    .replace(/\/(wp-admin|wp-json|ghost)(\/.*)?$/, "")
    .replace(/\/+$/, "");
  const cut = s.indexOf("/");
  return cut < 0
    ? s.toLowerCase()
    : `${s.slice(0, cut).toLowerCase()}${s.slice(cut)}`;
}
// A public address: a host with a dot and letters at the end, then an optional path.
// https://regex101.com/?regex=%5E(%5Ba-z0-9%5D(%5Ba-z0-9-%5D%7B0%2C61%7D%5Ba-z0-9%5D)%3F%5C.)%2B%5Ba-z%5D%7B2%2C63%7D(%5C%2F%5B%5E%5Cs%3F%23%3C%3E%22%5D*)%3F%24&testString=acme.com%2Fblog
const SITE =
  /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(\/[^\s?#<>"]*)?$/;
// A Shopify store's own address. https://regex101.com/?regex=%5E%5Ba-z0-9%5D%5Ba-z0-9-%5D*%5C.myshopify%5C.com%24&testString=acme.myshopify.com
const SHOP = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;

export type ConnInput = {
  kind?: unknown;
  site?: unknown;
  username?: unknown;
  secret?: unknown;
  collectionId?: unknown;
  blogId?: unknown;
};
const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Check the keys with the CMS, then keep them sealed. Throws a plain line. */
export async function connect(
  db: Db,
  ws: string,
  b: ConnInput,
  f: typeof fetch = safeFetch,
): Promise<ConnRow> {
  const kind = b.kind as CmsKind;
  if (!CMS_KINDS.includes(kind)) throw new UserError("Select a CMS.");
  const site = cleanSite(s(b.site));
  const secret = s(b.secret);
  if (!secret) throw new UserError("Enter the key.");
  if (
    kind === "shopify"
      ? !SHOP.test(site)
      : (site || kind !== "hubspot") && !SITE.test(site)
  )
    throw new UserError(
      kind === "shopify"
        ? "Enter the store's address, such as acme.myshopify.com."
        : "Enter the site's address, such as acme.com.",
    );
  if (site && (await hostIsPrivate(site.split("/")[0]!)))
    throw new UserError("This URL isn't publicly accessible.");
  const username = kind === "wordpress" ? s(b.username) : null;
  if (kind === "wordpress" && !username)
    throw new UserError("Enter the WordPress username.");
  const conn: Conn = {
    kind,
    site,
    username,
    secret,
    config: { collectionId: s(b.collectionId), blogId: s(b.blogId) },
  };
  const config = await CMS[kind].check(conn, f);
  const { data, error } = await db
    .from("site_connections")
    .upsert(
      {
        workspace_id: ws,
        kind,
        site: site || "api.hubapi.com",
        username,
        secret: seal(secret),
        config,
        created_at: new Date().toISOString(),
      },
      { onConflict: "workspace_id,kind" },
    )
    .select(CONN_COLS)
    .single();
  if (error) throw dbError(error);
  return data as ConnRow;
}

export async function disconnect(
  db: Db,
  ws: string,
  kind: unknown,
): Promise<void> {
  if (!CMS_KINDS.includes(kind as CmsKind)) throw new UserError("Select a CMS.");
  const { error } = await db
    .from("site_connections")
    .delete()
    .eq("workspace_id", ws)
    .eq("kind", kind);
  if (error) throw dbError(error);
}

// Publishing ------------------------------------------------------------------------------------------------------

/** Where a post's id lives, so it's never used on another site. 266_social_blog_ads_fixes.sql names the same ones. */
const placeOf = (c: Conn) =>
  (c.kind === "webflow"
    ? c.config.collectionId
    : c.kind === "hubspot"
      ? c.config.blogId
      : c.site) ?? "";
/** A first publish whose answer isn't known: where, and the posts with its slug that were there before. */
type Try = {
  cms: CmsKind;
  site: string;
  slug: string;
  live: boolean;
  before: string[];
};
/** Longer than a publish takes. */
const CLAIM_MS = 5 * 60_000;
/** After a lost answer: the CMS may still be making the post. */
const SETTLE_MS = 60_000;
/** A later day's post goes live at this hour (UTC), which is on that day from Hawaii to New Zealand. */
const LIVE_HOUR = "09:00:00";
const FREE = "-infinity";
const soon = (ms: number) => new Date(Date.now() + ms).toISOString();

/**
 * Send the post to a connected CMS, live or as a draft there, and keep where it went. With `later`, one that isn't live
 * yet goes live on its publish date; left out, a date after today means later. When an earlier publish lost its
 * answer, its post is looked for there before another is made.
 */
export async function publishPost(
  db: Db,
  ws: string,
  id: string,
  kind: unknown,
  live: unknown,
  f: typeof fetch = safeFetch,
  later?: unknown,
): Promise<PostRow> {
  if (!CMS_KINDS.includes(kind as CmsKind))
    throw new UserError("Select where to publish.");
  const first = await getPost(db, ws, id);
  if (!first.title.trim()) throw new UserError("Add a title first.");
  if (!first.slug) throw new UserError("Add a slug first.");
  if (!first.words) throw new UserError("Write the post first.");
  const conn = await sealedConn(db, ws, kind as CmsKind);
  if (!conn) throw new UserError("Connect that CMS first.");
  const cms = CMS[conn.kind];
  const row = () => db.from("blog_posts");
  const save = async (fields: Record<string, unknown>) => {
    const { error } = await row()
      .update(fields)
      .eq("id", id)
      .eq("workspace_id", ws);
    if (error) throw dbError(error);
  };

  const claim = await row()
    .update({ publish_until: soon(CLAIM_MS) })
    .eq("id", id)
    .eq("workspace_id", ws)
    .lt("publish_until", new Date().toISOString())
    .select(`${LIST_COLS}, body, remote_site, publish_try`)
    .maybeSingle();
  if (claim.error) throw dbError(claim.error);
  if (!claim.data)
    throw new UserError(
      "This post is still being published. Try again in a minute.",
    );
  const post = claim.data as unknown as PostRow & {
    remote_site: string | null;
    publish_try: Try | null;
  };
  let until = FREE;
  try {
    // A Shopify store connected from Landing pages has no blog picked yet.
    if (kind === "shopify" && !conn.config.blogId) {
      conn.config = await cms.check(conn, f);
      const { error } = await db
        .from("site_connections")
        .update({ config: conn.config })
        .eq("workspace_id", ws)
        .eq("kind", kind);
      if (error) throw dbError(error);
    }
    const site = placeOf(conn);
    // The post's id counts only on the site it was made on. One from before that was kept (266) counts when the site
    // has it under this post's slug.
    const here =
      post.cms === kind &&
      !!post.remote_id &&
      (post.remote_site === site ||
        (post.remote_site === null &&
          (await cms.find(conn, post.slug, f)).includes(post.remote_id)));
    let remoteId = here ? post.remote_id : null;
    let was: PostOut["was"] = null;
    if (here && post.live)
      was =
        post.live_at && Date.parse(post.live_at) > Date.now() ? "set" : "live";
    const t = post.publish_try;
    if (!remoteId && t && t.cms === kind && t.site === site) {
      const { before, slug, live: asked } = t;
      const hit = (await cms.find(conn, slug, f)).find(
        (x) => !before.includes(x),
      );
      remoteId = hit ?? null;
      if (hit && asked && !live) was = "live";
    }

    const day = post.publish_date;
    const on = day ? `${day}T${LIVE_HOUR}Z` : "";
    const at =
      live === true &&
      was !== "live" &&
      on &&
      (later === undefined
        ? day! > new Date().toISOString().slice(0, 10)
        : later === true) &&
      Date.parse(on) > Date.now()
        ? on
        : null;
    if (at && kind === "webflow")
      throw new UserError(
        "Webflow can't schedule posts from here. Change the date to today, or save a draft there.",
      );

    const send = (to: string | null) =>
      cms.publish(
        conn,
        {
          title: post.title,
          description: post.description,
          slug: post.slug,
          tags: post.tags,
          html: docToHtml(post.body as never),
          live: live === true,
          remoteId: to,
          was: to ? was : null,
          at,
        },
        f,
        async (made) => {
          until = FREE;
          await save({
            cms: kind,
            remote_id: made,
            remote_site: site,
            url: null,
            live: false,
            live_at: null,
            publish_try: null,
          });
        },
      );
    let out: Published | null = null;
    if (remoteId)
      out = await send(remoteId).catch((e) => {
        if (e instanceof Gone) return null;
        throw e;
      });
    if (!out) {
      // Made for the first time, or again when it was deleted there.
      const before = await cms.find(conn, post.slug, f);
      await save({
        publish_try: {
          cms: conn.kind,
          site,
          slug: post.slug,
          live: live === true,
          before,
        } satisfies Try,
      });
      until = soon(SETTLE_MS);
      try {
        out = await send(null);
      } catch (e) {
        if (e instanceof UserError && !(e instanceof Unsure)) {
          until = FREE;
          await save({ publish_try: null });
        }
        throw e;
      }
    }
    until = FREE;
    const now = new Date().toISOString();
    if (!day) {
      // Only while it's still empty: a teammate may have picked one since.
      const { error } = await row()
        .update({ publish_date: now.slice(0, 10) })
        .eq("id", id)
        .eq("workspace_id", ws)
        .is("publish_date", null);
      if (error) throw dbError(error);
    }
    // `rev` stays: a publish changes no words, and moving it would let a save made before a teammate's go over theirs.
    const { data, error } = await row()
      .update({
        cms: kind,
        remote_id: out.id,
        remote_site: site,
        url: out.url ?? (here ? post.url : null),
        live: live === true,
        live_at: at,
        published_at: now,
        publish_try: null,
        updated_at: now,
      })
      .eq("id", id)
      .eq("workspace_id", ws)
      .select(`${LIST_COLS}, body`)
      .single();
    if (error) throw dbError(error);
    return data as unknown as PostRow;
  } finally {
    await save({ publish_until: until }).catch((e) =>
      console.error("[blog] a publish wasn't let go", e),
    );
  }
}

// Tia's context ---------------------------------------------------------------------------------------------------

type Kit = {
  name?: string | null;
  voice_line?: string | null;
  brief?: string | null;
  book?: {
    voice?: { tone?: string; words?: string[]; avoid?: string[] };
  } | null;
};

/** The brand's voice for Tia, from the workspace's brand kit (Settings › Brand), with the workspace's name. */
export async function loadVoice(db: Db, ws: string): Promise<Voice> {
  const [w, kits] = await Promise.all([
    db.from("workspaces").select("name").eq("id", ws).maybeSingle(),
    kitsBrandFirst<Kit>(db, ws, "name, voice_line, brief, book"),
  ]);
  const kit = kits.data?.[0];
  const v = kit?.book?.voice;
  return {
    brand: String(
      kit?.name || (w.data as { name?: string } | null)?.name || "",
    ),
    line: kit?.voice_line ?? "",
    brief: kit?.brief ?? "",
    tone: v?.tone ?? "",
    words: Array.isArray(v?.words) ? v!.words!.slice(0, 8) : [],
    avoid: Array.isArray(v?.avoid) ? v!.avoid!.slice(0, 6) : [],
  };
}
