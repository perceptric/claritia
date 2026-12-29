// Publishing a post to the team's own CMS (docs/blog-plan.md), ported from Arrowsterr's writer (perceptric/arrowsterr
// src/lib/cms.ts): WordPress, Shopify, Webflow, HubSpot and Ghost. Each takes the keys the team gave, checks them,
// and makes the post or updates the one it made before. Every call takes a fetch (a fake one in the tests), follows no
// redirects, waits at most 10 seconds, and fails with a plain line a person can act on. What we send: the post's
// title, address, description, tags and HTML, to the team's own CMS only.

import { createHmac } from "node:crypto";
import { UserError } from "../errors.ts";

import type { CmsKind } from "./post.ts";

export { CMS_KINDS, CMS_NAME, type CmsKind } from "./post.ts";

/** A connection as the server reads it: the address, the user (WordPress), the unsealed key and the rest. */
export type Conn = {
  kind: CmsKind;
  site: string;
  username: string | null;
  secret: string;
  config: Record<string, string>;
};
export type PostOut = {
  title: string;
  description: string;
  slug: string;
  tags: string[];
  html: string;
  live: boolean;
  remoteId: string | null;
  /** How the post is there now: live, set to go live later, or neither. */
  was?: "live" | "set" | null;
  /** When it goes live there (ISO, in the future); null for now. */
  at?: string | null;
};
export type Published = { id: string; url: string | null };
/** The CMS didn't say whether it did it: no answer, its own error, or an answer without the post's id. */
export class Unsure extends UserError {}
/** The post to update isn't there any more. */
export class Gone extends UserError {
  constructor() {
    super("That post isn't in the CMS any more.");
  }
}
type Fetch = typeof fetch;
type Obj = Record<string, unknown>;

export const CMS_TIMEOUT_MS = 10_000;
const SHOPIFY_API = "2025-10";
const NOT_FOUND = 404;
const TIMED_OUT = 408;
const SERVER = 500;

const obj = (v: unknown): Obj =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {};
const text = (v: unknown) => (typeof v === "string" ? v : "");
const idOf = (v: unknown) =>
  typeof v === "number" || typeof v === "string" ? String(v) : "";

/** One call, no redirects followed, a plain line when it fails. The CMS's own words are kept short. */
async function call(
  f: Fetch,
  name: string,
  url: string,
  init: RequestInit & { json?: unknown } = {},
): Promise<{ status: number; body: Obj; raw: unknown }> {
  const { json, ...rest } = init;
  let res: Response;
  try {
    res = await f(url, {
      ...rest,
      redirect: "manual",
      signal: AbortSignal.timeout(CMS_TIMEOUT_MS),
      headers: {
        accept: "application/json",
        ...(json !== undefined ? { "content-type": "application/json" } : {}),
        ...(rest.headers ?? {}),
      },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new Unsure(
      `${name} didn't respond. Check the address and try again.`,
    );
  }
  if (res.status >= 300 && res.status < 400)
    throw new UserError(
      `That ${name} address moves somewhere else. Enter the address it moves to.`,
    );
  let raw: unknown = null;
  try {
    raw = await res.json();
  } catch {
    raw = null;
  }
  return { status: res.status, body: obj(raw), raw };
}

function refused(name: string, r: { status: number; body: Obj }): UserError {
  if (r.status === 401)
    return new UserError(
      `${name} rejected the key. Check it and connect again.`,
    );
  if (r.status === 403)
    return new UserError(
      `This key can't publish posts in ${name}. Grant it permission to write posts.`,
    );
  const said =
    text(r.body.message) ||
    text(obj((r.body.errors as unknown[] | undefined)?.[0]).message) ||
    text(r.body.error);
  return new (
    r.status >= SERVER || r.status === TIMED_OUT ? Unsure : UserError
  )(
    said
      ? `${name} returned: ${said.replace(/<[^>]+>/g, "").slice(0, 200)}`
      : `${name} answered ${r.status}.`,
  );
}
const ok = (s: number) => s >= 200 && s < 300;
/** The id a CMS answered with. Without one, a page or a cache answered in its place. */
function idFrom(name: string, v: unknown): string {
  const id = idOf(v);
  if (!id)
    throw new Unsure(
      `${name} didn't confirm the post. Check the site and try again.`,
    );
  return id;
}
/** The names a CMS gives a second post with this one: "hello", "hello-1", "hello-2" and on. */
const SAME_NAME_MAX = 10;
const slugsOf = (slug: string) => [
  slug,
  ...Array.from({ length: SAME_NAME_MAX }, (_, i) => `${slug}-${i + 1}`),
];
/** The ids in a CMS's list of posts whose slug (the last part of its path) is one of those. */
function idsOf(name: string, list: unknown, slug: string, key = "slug") {
  if (!Array.isArray(list))
    throw new Unsure(
      `${name} didn't confirm the post. Check the site and try again.`,
    );
  const names = slugsOf(slug);
  return (list as Obj[])
    .filter((x) => names.includes(text(x[key]).split("/").at(-1)!))
    .map((x) => idOf(x.id));
}

// WordPress: the REST API with a username and an Application Password ---------------------------------------------

const wpUrl = (c: Conn, path: string) =>
  `https://${c.site}/wp-json/wp/v2/${path}`;
const wpHead = (c: Conn) => ({
  authorization: `Basic ${Buffer.from(`${c.username ?? ""}:${c.secret}`, "utf8").toString("base64")}`,
});

/** A tag's name as WordPress sends it ("Q&amp;A"), as people type it, in lower case. */
const plainName = (s: string) =>
  s
    .replace(/&#0?39;|&#8217;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;|&#0?38;/g, "&")
    .toLowerCase();

async function wpTagIds(c: Conn, f: Fetch, tags: string[]): Promise<number[]> {
  const ids: number[] = [];
  for (const name of tags) {
    const found = await call(
      f,
      "WordPress",
      wpUrl(c, `tags?search=${encodeURIComponent(name)}&per_page=20`),
      { headers: wpHead(c) },
    );
    const list = Array.isArray(found.raw) ? (found.raw as Obj[]) : [];
    const hit = list.find(
      (t) => plainName(text(t.name)) === name.toLowerCase(),
    );
    if (hit) {
      ids.push(Number(hit.id));
      continue;
    }
    const made = await call(f, "WordPress", wpUrl(c, "tags"), {
      method: "POST",
      headers: wpHead(c),
      json: { name },
    });
    // One it already has under this slug ("R&D" beside "R-D") is named in the refusal.
    const id =
      made.body.code === "term_exists"
        ? obj(made.body.data).term_id
        : ok(made.status) && made.body.id;
    if (id) ids.push(Number(id));
  }
  return ids;
}

const wordpress = {
  async check(c: Conn, f: Fetch): Promise<Record<string, string>> {
    const r = await call(f, "WordPress", wpUrl(c, "users/me?context=edit"), {
      headers: wpHead(c),
    });
    if (!ok(r.status))
      throw r.status === NOT_FOUND
        ? new UserError(
            "That address isn't a WordPress site with the REST API on.",
          )
        : refused("WordPress", r);
    const caps = obj(r.body.capabilities);
    if (Object.keys(caps).length && !caps.publish_posts)
      throw new UserError(
        "That user can't publish posts. Use an Author, Editor or Administrator.",
      );
    return {};
  },
  async find(c: Conn, slug: string, f: Fetch): Promise<string[]> {
    const r = await call(
      f,
      "WordPress",
      wpUrl(
        c,
        `posts?slug=${slugsOf(slug).join(",")}&status=any&context=edit&per_page=100`,
      ),
      { headers: wpHead(c) },
    );
    if (!ok(r.status)) throw refused("WordPress", r);
    return idsOf("WordPress", r.raw, slug);
  },
  async publish(c: Conn, p: PostOut, f: Fetch): Promise<Published> {
    // WordPress keeps the date a post was set for, and waits for it again when it's published. So a post that wasn't
    // live yet gets a date just past.
    const date =
      p.live && p.was !== "live" && (p.at || p.remoteId)
        ? (p.at ?? new Date(Date.now() - 60_000).toISOString())
        : null;
    const r = await call(
      f,
      "WordPress",
      wpUrl(
        c,
        p.remoteId ? `posts/${encodeURIComponent(p.remoteId)}` : "posts",
      ),
      {
        method: "POST",
        headers: wpHead(c),
        json: {
          title: p.title,
          slug: p.slug,
          excerpt: p.description,
          content: p.html,
          status: !p.live ? "draft" : p.at ? "future" : "publish",
          ...(date ? { date_gmt: date.slice(0, 19) } : {}),
          tags: await wpTagIds(c, f, p.tags),
        },
      },
    );
    if (p.remoteId && r.status === NOT_FOUND) throw new Gone();
    if (!ok(r.status)) throw refused("WordPress", r);
    return {
      id: idFrom("WordPress", r.body.id),
      url: text(r.body.link) || null,
    };
  },
};

// Shopify: an article in the store's blog, through the Admin GraphQL API ------------------------------------------

async function gql<T>(
  c: Conn,
  f: Fetch,
  query: string,
  variables: Obj = {},
): Promise<T> {
  const r = await call(
    f,
    "Shopify",
    `https://${c.site}/admin/api/${SHOPIFY_API}/graphql.json`,
    {
      method: "POST",
      headers: { "x-shopify-access-token": c.secret },
      json: { query, variables },
    },
  );
  if (!ok(r.status)) throw refused("Shopify", r);
  const errs = r.body.errors as
    { message?: string; extensions?: { code?: string } }[] | undefined;
  if (errs?.length) {
    const m = errs.map((e) => e.message ?? "").join(" ");
    const theirs = errs.some(
      (e) => e.extensions?.code === "INTERNAL_SERVER_ERROR",
    );
    throw new (theirs ? Unsure : UserError)(
      /access|scope/i.test(m)
        ? "This token can't write blog posts. Grant the app the write_content scope."
        : `Shopify returned: ${m.slice(0, 200)}`,
    );
  }
  return obj(r.body.data) as T;
}

type ArticleOut = {
  article: {
    id: string;
    handle: string;
    blog: { handle: string } | null;
  } | null;
  userErrors: { message: string }[];
};
const shopify = {
  async check(c: Conn, f: Fetch): Promise<Record<string, string>> {
    const d = await gql<{
      shop?: { primaryDomain?: { host?: string } };
      blogs?: { nodes?: { id: string; title: string }[] };
    }>(
      c,
      f,
      "query { shop { primaryDomain { host } } blogs(first: 1) { nodes { id title } } }",
    );
    const blog = d.blogs?.nodes?.[0];
    if (!blog)
      throw new UserError(
        "That store has no blog yet. Add one in Shopify (Online Store › Blog posts), then connect again.",
      );
    return { blogId: blog.id, host: d.shop?.primaryDomain?.host ?? c.site };
  },
  async find(c: Conn, slug: string, f: Fetch): Promise<string[]> {
    const d = await gql<{ articles?: { nodes?: Obj[] } }>(
      c,
      f,
      "query { articles(first: 250, sortKey: ID, reverse: true) { nodes { id handle } } }",
    );
    return idsOf("Shopify", d.articles?.nodes, slug, "handle");
  },
  async publish(c: Conn, p: PostOut, f: Fetch): Promise<Published> {
    const article = {
      title: p.title,
      handle: p.slug,
      body: p.html,
      summary: p.description
        ? `<p>${p.description.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`)}</p>`
        : undefined,
      tags: p.tags,
      // One to go live later has a date in place of the switch.
      ...(p.at ? { publishDate: p.at } : { isPublished: p.live }),
    };
    const pick = "article { id handle blog { handle } } userErrors { message }";
    const update = async () =>
      (
        await gql<{ articleUpdate: ArticleOut }>(
          c,
          f,
          `mutation($id: ID!, $article: ArticleUpdateInput!) { articleUpdate(id: $id, article: $article) { ${pick} } }`,
          { id: p.remoteId, article },
        )
      ).articleUpdate;
    const create = async () =>
      (
        await gql<{ articleCreate: ArticleOut }>(
          c,
          f,
          `mutation($article: ArticleCreateInput!) { articleCreate(article: $article) { ${pick} } }`,
          {
            article: {
              ...article,
              blogId: c.config.blogId,
              author: { name: c.config.author || "Editorial team" },
            },
          },
        )
      ).articleCreate;
    const out = p.remoteId ? await update() : await create();
    if (
      p.remoteId &&
      !out.article &&
      out.userErrors.some((e) => /not found|does not exist/i.test(e.message))
    )
      throw new Gone();
    if (!out.article) {
      const said = out.userErrors.map((e) => e.message).join(" ");
      throw said
        ? new UserError(said)
        : new Unsure("Shopify didn't save the article.");
    }
    const host = c.config.host || c.site;
    return {
      id: out.article.id,
      url:
        p.live && out.article.blog
          ? `https://${host}/blogs/${out.article.blog.handle}/${out.article.handle}`
          : null,
    };
  },
};

// Webflow: an item in the blog collection (Data API v2), with the field slugs of Webflow's blog template ----------

const wfHead = (c: Conn) => ({ authorization: `Bearer ${c.secret}` });
const wfItems = (c: Conn) =>
  `https://api.webflow.com/v2/collections/${c.config.collectionId}/items`;
const webflow = {
  async check(c: Conn, f: Fetch): Promise<Record<string, string>> {
    if (!/^[a-f0-9]{24}$/.test(c.config.collectionId ?? ""))
      throw new UserError(
        "Enter the blog collection's ID: 24 letters and numbers, from the collection's settings in Webflow.",
      );
    const r = await call(
      f,
      "Webflow",
      `https://api.webflow.com/v2/collections/${c.config.collectionId}`,
      { headers: wfHead(c) },
    );
    if (!ok(r.status))
      throw r.status === NOT_FOUND
        ? new UserError("Webflow has no collection with that ID.")
        : refused("Webflow", r);
    const fields = (r.body.fields as { slug?: string }[] | undefined) ?? [];
    const has = (s: string) => fields.some((x) => x.slug === s);
    return {
      collectionId: c.config.collectionId!,
      path: text(r.body.slug) || "blog",
      bodyField: has("post-body") ? "post-body" : "content",
      summaryField: has("post-summary") ? "post-summary" : "",
    };
  },
  async find(c: Conn, slug: string, f: Fetch): Promise<string[]> {
    // Webflow refuses a second item with the same slug, so only the exact one is looked for.
    const r = await call(
      f,
      "Webflow",
      `${wfItems(c)}?slug=${encodeURIComponent(slug)}`,
      { headers: wfHead(c) },
    );
    if (!ok(r.status)) throw refused("Webflow", r);
    const items = r.body.items;
    return idsOf(
      "Webflow",
      Array.isArray(items)
        ? items.map((x) => ({ id: x.id, slug: obj(x.fieldData).slug }))
        : items,
      slug,
    );
  },
  async publish(c: Conn, p: PostOut, f: Fetch): Promise<Published> {
    const fieldData: Obj = {
      name: p.title,
      slug: p.slug,
      [c.config.bodyField || "post-body"]: p.html,
    };
    if (c.config.summaryField && p.description)
      fieldData[c.config.summaryField] = p.description;
    const root = wfItems(c);
    const send = (method: string, path: string, json?: Obj) =>
      call(f, "Webflow", `${root}${path}`, {
        method,
        headers: wfHead(c),
        json,
      });
    const item = { isDraft: !p.live, fieldData };
    let id = p.remoteId;
    if (id) {
      // The item itself, then its live copy: an item that was only a draft has no live copy to update.
      const r = await send("PATCH", `/${id}`, item);
      if (r.status === NOT_FOUND) throw new Gone();
      if (!ok(r.status)) throw refused("Webflow", r);
      if (p.live) {
        const live = await send("POST", "/publish", { itemIds: [id] });
        if (!ok(live.status) || (live.body.errors as [])?.length)
          throw refused("Webflow", live);
      } else if (p.was) {
        const down = await send("DELETE", `/${id}/live`);
        if (!ok(down.status) && down.status !== NOT_FOUND)
          throw new UserError(
            "Webflow keeps this post live. Unpublish it in Webflow, then save the draft here.",
          );
      }
    } else {
      const r = await send("POST", p.live ? "/live" : "", item);
      if (!ok(r.status)) throw refused("Webflow", r);
      id = idFrom("Webflow", r.body.id);
    }
    return {
      id,
      url:
        p.live && c.site
          ? `https://${c.site}/${c.config.path || "blog"}/${p.slug}`
          : null,
    };
  },
};

// HubSpot: a blog post through the CMS API, with a private app token ----------------------------------------------

const hsHead = (c: Conn) => ({ authorization: `Bearer ${c.secret}` });
const HS = "https://api.hubapi.com/cms/v3/blogs/posts";
const hubspot = {
  async check(c: Conn, f: Fetch): Promise<Record<string, string>> {
    // The account's first blog, unless the team named one (check: the blog settings API).
    const r = await call(
      f,
      "HubSpot",
      "https://api.hubapi.com/cms/v3/blog-settings/settings?limit=1",
      { headers: hsHead(c) },
    );
    if (!ok(r.status)) throw refused("HubSpot", r);
    const blog = obj((r.body.results as unknown[] | undefined)?.[0]);
    const blogId = c.config.blogId || idOf(blog.id);
    if (!blogId)
      throw new UserError(
        "That HubSpot account has no blog yet. Add one in HubSpot, then connect again.",
      );
    return { blogId };
  },
  async find(c: Conn, slug: string, f: Fetch): Promise<string[]> {
    const r = await call(f, "HubSpot", `${HS}?sort=-createdAt&limit=100`, {
      headers: hsHead(c),
    });
    if (!ok(r.status)) throw refused("HubSpot", r);
    return idsOf("HubSpot", r.body.results, slug);
  },
  async publish(
    c: Conn,
    p: PostOut,
    f: Fetch,
    onMade?: (id: string) => Promise<void>,
  ): Promise<Published> {
    // HubSpot has no call that takes a post down, and a change to its draft leaves the live one up.
    if (p.was && !p.live) {
      const now = await call(f, "HubSpot", `${HS}/${p.remoteId}`, {
        headers: hsHead(c),
      });
      if (now.status === NOT_FOUND) throw new Gone();
      if (!ok(now.status)) throw refused("HubSpot", now);
      if (now.body.state !== "DRAFT")
        throw new UserError(
          "HubSpot keeps this post live. Unpublish it in HubSpot, then save the draft here.",
        );
    }
    const body = {
      name: p.title,
      htmlTitle: p.title,
      slug: p.slug,
      postBody: p.html,
      metaDescription: p.description,
      contentGroupId: c.config.blogId,
    };
    const r = p.remoteId
      ? await call(f, "HubSpot", `${HS}/${p.remoteId}/draft`, {
          method: "PATCH",
          headers: hsHead(c),
          json: body,
        })
      : await call(f, "HubSpot", HS, {
          method: "POST",
          headers: hsHead(c),
          json: body,
        });
    if (p.remoteId && r.status === NOT_FOUND) throw new Gone();
    if (!ok(r.status)) throw refused("HubSpot", r);
    const id = p.remoteId ?? idFrom("HubSpot", r.body.id);
    if (!p.remoteId) await onMade?.(id);
    if (p.live) {
      const live =
        p.was !== "live"
          ? await call(f, "HubSpot", `${HS}/schedule`, {
              method: "POST",
              headers: hsHead(c),
              json: {
                id,
                publishDate:
                  p.at ?? new Date(Date.now() + 60_000).toISOString(),
              },
            })
          : await call(f, "HubSpot", `${HS}/${id}/draft/push-live`, {
              method: "POST",
              headers: hsHead(c),
            });
      if (!ok(live.status)) throw refused("HubSpot", live);
    }
    return { id, url: text(r.body.url) || null };
  },
};

// Ghost: the Admin API with an integration's Admin API key (id:secret), signed into a 5-minute token -------------

const b64url = (b: Buffer | string) =>
  Buffer.from(b)
    .toString("base64")
    .replace(/=+$/, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
export function ghostToken(
  adminKey: string,
  now = Math.floor(Date.now() / 1000),
): string {
  const [kid, secret] = adminKey.split(":");
  if (!kid || !secret || !/^[a-f0-9]+$/i.test(secret))
    throw new UserError(
      "The Admin API key uses the format id:secret. Copy it from Ghost › Integrations.",
    );
  const head = b64url(JSON.stringify({ alg: "HS256", typ: "JWT", kid }));
  const body = b64url(
    JSON.stringify({ iat: now, exp: now + 300, aud: "/admin/" }),
  );
  return `${head}.${body}.${b64url(createHmac("sha256", Buffer.from(secret, "hex")).update(`${head}.${body}`).digest())}`;
}
const ghHead = (c: Conn) => ({
  authorization: `Ghost ${ghostToken(c.secret)}`,
  "accept-version": "v5.0",
});
const ghost = {
  async check(c: Conn, f: Fetch): Promise<Record<string, string>> {
    const r = await call(
      f,
      "Ghost",
      `https://${c.site}/ghost/api/admin/site/`,
      { headers: ghHead(c) },
    );
    if (!ok(r.status))
      throw r.status === NOT_FOUND
        ? new UserError(
            "That address isn't a Ghost site. Use the API URL from Ghost › Integrations.",
          )
        : refused("Ghost", r);
    return {};
  },
  async find(c: Conn, slug: string, f: Fetch): Promise<string[]> {
    const r = await call(
      f,
      "Ghost",
      `https://${c.site}/ghost/api/admin/posts/?filter=${encodeURIComponent(`slug:[${slugsOf(slug).join(",")}]`)}&fields=id,slug&limit=100`,
      { headers: ghHead(c) },
    );
    if (!ok(r.status)) throw refused("Ghost", r);
    return idsOf("Ghost", r.body.posts, slug);
  },
  async publish(c: Conn, p: PostOut, f: Fetch): Promise<Published> {
    const root = `https://${c.site}/ghost/api/admin/posts`;
    const post: Obj = {
      title: p.title,
      slug: p.slug,
      html: p.html,
      status: !p.live ? "draft" : p.at ? "scheduled" : "published",
      published_at:
        p.at ??
        (p.live && p.was === "set" ? new Date().toISOString() : undefined),
      meta_description: p.description || undefined,
      custom_excerpt: p.description ? p.description.slice(0, 300) : undefined,
      tags: p.tags.map((name) => ({ name })),
    };
    const id = p.remoteId;
    if (id) {
      // Ghost wants the post's last updated_at with an update, so two editors don't overwrite each other.
      const cur = await call(f, "Ghost", `${root}/${id}/`, {
        headers: ghHead(c),
      });
      if (cur.status === NOT_FOUND) throw new Gone();
      if (!ok(cur.status)) throw refused("Ghost", cur);
      post.updated_at = text(
        obj((cur.body.posts as unknown[] | undefined)?.[0]).updated_at,
      );
    }
    const r = await call(
      f,
      "Ghost",
      `${root}/${id ? `${id}/` : ""}?source=html`,
      {
        method: id ? "PUT" : "POST",
        headers: ghHead(c),
        json: { posts: [post] },
      },
    );
    if (!ok(r.status)) throw refused("Ghost", r);
    const g = obj((r.body.posts as unknown[] | undefined)?.[0]);
    return { id: idFrom("Ghost", g.id), url: text(g.url) || null };
  },
};

export const CMS: Record<
  CmsKind,
  {
    check: (c: Conn, f: Fetch) => Promise<Record<string, string>>;
    /** The ids of the posts there with this slug, or the one the CMS gives a second post with it. */
    find: (c: Conn, slug: string, f: Fetch) => Promise<string[]>;
    /** Makes the post, or updates remoteId (Gone when it isn't there). onMade hears its id before anything else is done to it. */
    publish: (
      c: Conn,
      p: PostOut,
      f: Fetch,
      onMade?: (id: string) => Promise<void>,
    ) => Promise<Published>;
  }
> = { wordpress, shopify, webflow, hubspot, ghost };
