// Publishing a blog post on a real database, against stand-ins for the CMSes (docs/blog-plan.md): one post there
// however often the answer is lost, never a post on another site, live on the day that was picked, and never over a
// teammate's words.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, test } from "node:test";
import pg from "pg";
import { createPost, getPost, publishPost, savePost } from "../../src/lib/blog/server.ts";
import type { CmsKind } from "../../src/lib/blog/cms.ts";
import { seal } from "../../src/lib/seal.ts";
import { sb } from "./sb.ts";

// Connecting a site draws no page, so the module that does (a .tsx, which Node can't read) stays out.
registerHooks({
  load: (u, c, next) => (u.endsWith("/plainCopy.tsx") ? { format: "module", source: "export const plainBodyFor = async () => null;", shortCircuit: true } : next(u, c)),
});
const { connectSite } = await import("../../src/lib/pages/siteServer.ts");

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
process.env.SECRETS_KEY ||= "test-secret-key-0123456789-abcdefghijklmnop";
const pool = new pg.Pool({ connectionString: url, max: 4 });
const db = sb(pool);
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());

type Any = Record<string, unknown>;
const says = (words: string) => (e: unknown) => e instanceof Error && e.message.includes(words);
const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const lost = () => new DOMException("timeout", "TimeoutError");

async function team() {
  const ws = randomUUID();
  const user = randomUUID();
  await q(`insert into workspaces (id, name) values ($1, 'Acme')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [user, `${user}@t.io`]);
  return { ws, user };
}
const connect = (ws: string, kind: CmsKind, site: string, config = {}) =>
  q(`insert into site_connections (workspace_id, kind, site, username, secret, config) values ($1, $2, $3, 'ed', $4, $5)
     on conflict (workspace_id, kind) do update set site = excluded.site, config = excluded.config, created_at = now()`, [ws, kind, site, seal("abc:abcd"), config]);
const write = (t: { ws: string; user: string }, more = {}) => createPost(db, t.ws, t.user, { title: "Hello", slug: "hello", body: doc("First words"), ...more });
/** The wait after a lost answer is over. */
const aMinuteOn = (id: string) => q(`update blog_posts set publish_until = '-infinity' where id = $1`, [id]);

/** WordPress sites by host, each with its posts. `lose`: the next write is done but not answered; `ignore`: it never arrives. */
function wordpress() {
  const sites: Record<string, Map<string, Any>> = {};
  const s = { lose: 0, ignore: 0, wait: 0, html: false, next: 100 };
  const fetcher = (async (input: string, init: RequestInit = {}) => {
    const u = new URL(input);
    const posts = (sites[u.host] ??= new Map());
    if (s.html) return new Response("<html>Back soon</html>", { status: 200 });
    if (!init.method || init.method === "GET") {
      const slugs = (u.searchParams.get("slug") ?? "").split(",");
      return Response.json([...posts.values()].filter((p) => slugs.includes(p.slug as string)).map((p) => ({ ...p, title: { rendered: p.title } })));
    }
    if (s.wait) await new Promise((r) => setTimeout(r, s.wait));
    if (s.ignore-- > 0) throw lost();
    const id = u.pathname.split("/posts/")[1];
    if (id && !posts.has(id)) return Response.json({ code: "rest_post_invalid_id" }, { status: 404 });
    const key = id ?? String(s.next++);
    posts.set(key, { ...posts.get(key), id: Number(key), ...JSON.parse(String(init.body)) });
    if (s.lose-- > 0) throw lost();
    return Response.json({ id: Number(key), link: `https://${u.host}/hello/` });
  }) as typeof fetch;
  return { sites, s, fetcher, on: (host: string) => [...(sites[host] ?? new Map()).values()] as Any[] };
}

test("an update after connecting another site makes the post there and leaves that site's own posts alone", async () => {
  const t = await team();
  const wp = wordpress();
  const p = await write(t);
  await connect(t.ws, "wordpress", "old.com");
  await publishPost(db, t.ws, p.id, "wordpress", true, wp.fetcher);
  wp.sites["new.com"] = new Map([["100", { id: 100, title: "Pricing", slug: "pricing", content: "years of work" }]]);
  await connect(t.ws, "wordpress", "new.com");
  await publishPost(db, t.ws, p.id, "wordpress", true, wp.fetcher);
  assert.equal(wp.on("new.com")[0]!.content, "years of work");
  assert.equal(wp.on("new.com").length, 2);

  // Published before the site was kept beside the id: updated only when that id is this post there.
  await q(`update blog_posts set remote_site = null where id = $1`, [p.id]);
  await publishPost(db, t.ws, p.id, "wordpress", true, wp.fetcher);
  assert.equal(wp.on("new.com").length, 2);
  await q(`update blog_posts set remote_site = null, remote_id = '100' where id = $1`, [p.id]);
  await publishPost(db, t.ws, p.id, "wordpress", true, wp.fetcher);
  assert.equal(wp.on("new.com")[0]!.content, "years of work");
});

test("a publish whose answer is lost is found by the next one, not made again", async () => {
  const t = await team();
  const wp = wordpress();
  // The site has an older post with the same name; it isn't this one.
  wp.sites["a.com"] = new Map([["7", { id: 7, title: "Hello", slug: "hello", content: "older" }]]);
  await connect(t.ws, "wordpress", "a.com");
  const p = await write(t);
  wp.s.lose = 1;
  await assert.rejects(publishPost(db, t.ws, p.id, "wordpress", true, wp.fetcher), says("didn't respond"));
  await assert.rejects(publishPost(db, t.ws, p.id, "wordpress", true, wp.fetcher), says("still being published"));
  await aMinuteOn(p.id);
  // WordPress gave the second one its own ending.
  wp.sites["a.com"]!.get("100")!.slug = "hello-2";
  assert.equal((await publishPost(db, t.ws, p.id, "wordpress", true, wp.fetcher)).remote_id, "100");
  assert.deepEqual(wp.on("a.com").map((x) => x.id), [7, 100]);
  assert.equal(wp.on("a.com")[0]!.content, "older");

  // One that never arrived is made by the next try.
  const other = await write(t, { slug: "other", title: "Other" });
  wp.s.ignore = 1;
  await assert.rejects(publishPost(db, t.ws, other.id, "wordpress", true, wp.fetcher));
  await aMinuteOn(other.id);
  await publishPost(db, t.ws, other.id, "wordpress", true, wp.fetcher);
  assert.equal(wp.on("a.com").length, 3);
});

test("two people publishing at once make one post", async () => {
  const t = await team();
  const wp = wordpress();
  wp.s.wait = 50;
  await connect(t.ws, "wordpress", "a.com");
  const p = await write(t);
  const r = await Promise.allSettled([1, 2].map(() => publishPost(db, t.ws, p.id, "wordpress", true, wp.fetcher)));
  assert.deepEqual(r.map((x) => x.status).sort(), ["fulfilled", "rejected"]);
  assert.equal(wp.on("a.com").length, 1);
});

test("a post HubSpot made but wouldn't schedule is kept, and the next try goes on with it", async () => {
  const t = await team();
  await connect(t.ws, "hubspot", "api.hubapi.com", { blogId: "9" });
  const p = await write(t);
  let made = 0;
  let allowed = false;
  const calls: string[] = [];
  const hs = (async (input: string, init: RequestInit = {}) => {
    const path = new URL(input).pathname.replace("/cms/v3/blogs/posts", "");
    calls.push(`${init.method ?? "GET"} ${path}`);
    if (path === "/schedule") return allowed ? new Response(null, { status: 204 }) : Response.json({ message: "missing scope" }, { status: 403 });
    if (!init.method || init.method === "GET") return Response.json({ results: [], state: "PUBLISHED" });
    if (init.method === "POST") made += 1;
    return Response.json({ id: "701", url: "https://acme.com/blog/hello" });
  }) as typeof fetch;
  for (let i = 0; i < 2; i++) await assert.rejects(publishPost(db, t.ws, p.id, "hubspot", true, hs), says("permission"));
  assert.equal(made, 1);
  assert.equal((await getPost(db, t.ws, p.id)).live, false);
  allowed = true;
  assert.equal((await publishPost(db, t.ws, p.id, "hubspot", true, hs)).live, true);
  assert.equal(calls.at(-1), "POST /schedule");
  // Live now: Claritia can't take it down there, so it doesn't say it did.
  await assert.rejects(publishPost(db, t.ws, p.id, "hubspot", false, hs), says("Unpublish it in HubSpot"));
  assert.equal((await getPost(db, t.ws, p.id)).live, true);
});

test("a post for a later day is scheduled there, not published", async () => {
  const t = await team();
  const wp = wordpress();
  await connect(t.ws, "wordpress", "a.com");
  const p = await write(t, { publish_date: "2999-03-01" });
  const out = await publishPost(db, t.ws, p.id, "wordpress", true, wp.fetcher, true);
  assert.deepEqual([wp.on("a.com")[0]!.status, wp.on("a.com")[0]!.date_gmt], ["future", "2999-03-01T09:00:00"]);
  assert.equal(Date.parse(out.live_at!), Date.parse("2999-03-01T09:00:00Z"));
  // Live now after all: the date there moves too, or WordPress would keep waiting.
  await publishPost(db, t.ws, p.id, "wordpress", true, wp.fetcher, false);
  const now = wp.on("a.com")[0]!;
  assert.equal(now.status, "publish");
  assert.ok(Date.parse(`${now.date_gmt}Z`) <= Date.now());
  // An update to a live post keeps it live, whatever the date says.
  await publishPost(db, t.ws, p.id, "wordpress", true, wp.fetcher, true);
  assert.equal(wp.on("a.com")[0]!.status, "publish");

  await connect(t.ws, "webflow", "a.com", { collectionId: "a".repeat(24) });
  await assert.rejects(publishPost(db, t.ws, p.id, "webflow", true, (() => assert.fail()) as never, true), says("can't schedule"));
});

test("publishing never lets a save made before a teammate's go over theirs", async () => {
  const t = await team();
  const wp = wordpress();
  wp.s.wait = 200;
  await connect(t.ws, "wordpress", "a.com");
  const p = await write(t);
  const publishing = publishPost(db, t.ws, p.id, "wordpress", true, wp.fetcher);
  await new Promise((r) => setTimeout(r, 60));
  const ann = await savePost(db, t.ws, p.id, { body: doc("Ann") }, 0);
  const bob = await savePost(db, t.ws, p.id, { body: doc("Bob") }, ann.rev);
  assert.ok((await publishing).rev >= bob.rev);
  await assert.rejects(savePost(db, t.ws, p.id, { body: doc("Ann again") }, ann.rev), says("Another user updated"));
});

test("a page instead of an answer isn't a published post", async () => {
  const t = await team();
  const wp = wordpress();
  await connect(t.ws, "wordpress", "a.com");
  const p = await write(t);
  wp.s.html = true;
  await assert.rejects(publishPost(db, t.ws, p.id, "wordpress", true, wp.fetcher), says("didn't confirm"));
  const now = await getPost(db, t.ws, p.id);
  assert.deepEqual([now.live, now.cms, now.published_at], [false, null, null]);
});

test("a long post under the limit is saved", async () => {
  const t = await team();
  const words = Array.from({ length: 4350 }, (_, i) => doc("word ".repeat(5) + i).content[0]);
  const body = { type: "doc", content: words };
  assert.ok(JSON.stringify(body).length < 400_000);
  await write(t, { body });
  await assert.rejects(write(t, { slug: "b", body: { type: "doc", content: [...words, ...words] } }), says("too long to save"));
});

test("a second store connected from Landing pages gets its own blog", async () => {
  const t = await team();
  await connect(t.ws, "shopify", "one.myshopify.com", { blogId: "gid://shopify/Blog/1", host: "one.com" });
  const sent: Any[] = [];
  const shop = (async (input: string, init: RequestInit) => {
    const { query, variables } = JSON.parse(String(init.body)) as { query: string; variables: { article?: Any } };
    if (query.includes("articleCreate")) sent.push(variables.article!);
    return Response.json({ data: {
      shop: { name: "Two", primaryDomain: { host: "two.com" } },
      currentAppInstallation: { accessScopes: [{ handle: "write_online_store_pages" }] },
      blogs: { nodes: [{ id: "gid://shopify/Blog/2", title: "News" }] },
      articles: { nodes: [] },
      articleCreate: { article: { id: "gid://shopify/Article/5", handle: "hello", blog: { handle: "news" } }, userErrors: [] },
    } });
  }) as typeof fetch;
  // The same store again keeps what it has.
  const again = () => q(`select config->>'blogId' b from site_connections where workspace_id = $1`, [t.ws]);
  await connectSite(db, t.ws, { kind: "shopify", site: "one.myshopify.com", secret: "t" }, { fetcher: shop });
  assert.equal((await again())[0].b, "gid://shopify/Blog/1");
  await connectSite(db, t.ws, { kind: "shopify", site: "two.myshopify.com", secret: "t" }, { fetcher: shop });
  const p = await write(t);
  const out = await publishPost(db, t.ws, p.id, "shopify", true, shop);
  assert.equal(sent[0]!.blogId, "gid://shopify/Blog/2");
  assert.equal(out.url, "https://two.com/blogs/news/hello");
});
