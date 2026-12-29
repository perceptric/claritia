import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import {
  CMS,
  Gone,
  ghostToken,
  type Conn,
  type PostOut,
} from "../src/lib/blog/cms.ts";
import { applyEdit } from "../src/lib/blog/edits.ts";
import { docToHtml, safeHref } from "../src/lib/blog/html.ts";
import { cleanPatch, cleanSite } from "../src/lib/blog/server.ts";
import {
  blocksToDoc,
  readDraft,
  readEdits,
  systemPrompt,
} from "../src/lib/blog/tia.ts";

const p = (...content: object[]) => ({ type: "paragraph", content });
const t = (text: string, marks?: object[]) => ({
  type: "text",
  text,
  ...(marks ? { marks } : {}),
});
const doc = (...content: object[]) => ({ type: "doc" as const, content });

// HTML -------------------------------------------------------------------------------------------------------------

test("turns the editor's JSON into clean HTML, escaped", () => {
  const html = docToHtml(
    doc(
      { type: "heading", attrs: { level: 1 }, content: [t("Why <this>")] },
      p(
        t("Read "),
        t("this", [{ type: "bold" }]),
        t(" and "),
        t("that", [
          { type: "link", attrs: { href: "https://acme.com/a?b=1&c=2" } },
        ]),
      ),
      {
        type: "bulletList",
        content: [{ type: "listItem", content: [p(t("One"))] }],
      },
      p(t("bad", [{ type: "link", attrs: { href: "javascript:alert(1)" } }])),
    ),
  );
  assert.equal(
    html,
    '<h2>Why &lt;this&gt;</h2>\n<p>Read <strong>this</strong> and <a href="https://acme.com/a?b=1&amp;c=2">that</a></p>\n<ul><li>One</li></ul>\n<p>bad</p>',
  );
  assert.equal(docToHtml(null), "");
});

test("only lets web and mail links through", () => {
  assert.equal(safeHref("https://acme.com"), "https://acme.com");
  assert.equal(safeHref("mailto:a@acme.com"), "mailto:a@acme.com");
  assert.equal(safeHref("javascript:alert(1)"), null);
  assert.equal(safeHref(" data:text/html,x"), null);
});

// Tia --------------------------------------------------------------------------------------------------------------

test("reads Tia's draft into a post, empty blocks left out", () => {
  const d = readDraft({
    title: "  The five-minute welcome email ",
    description: "Three fixes.",
    tags: ["Email", "Email", "Onboarding", "", "a", "b", "c", "d"],
    blocks: [
      { type: "p", text: "Most welcome emails go out late.", items: [] },
      { type: "h2", text: "", items: [] },
      { type: "ul", text: "", items: ["One", " ", "Two"] },
      { type: "quote", text: "", items: [] },
    ],
    say: "Here it is.",
  });
  assert.ok(d);
  assert.equal(d.title, "The five-minute welcome email");
  assert.equal(d.slug, "the-five-minute-welcome-email");
  assert.deepEqual(d.tags, ["Email", "Onboarding", "a", "b", "c"]);
  assert.equal(d.body.content?.length, 2);
  assert.equal(
    docToHtml(d.body),
    "<p>Most welcome emails go out late.</p>\n<ul><li>One</li><li>Two</li></ul>",
  );
  assert.equal(readDraft({ title: "x", blocks: [] }), null);
  assert.equal(readDraft("nonsense"), null);
  assert.equal(blocksToDoc(null).content?.length, 0);
});

test("keeps only edits that name a field and change something", () => {
  const r = readEdits({
    say: "Two changes.",
    edits: [
      { field: "body", label: "Intro", find: "old", replace: "new" },
      { field: "slug", label: "x", find: "a", replace: "b" },
      { field: "title", label: "x", find: "same", replace: "same" },
      { field: "description", label: "x", find: "", replace: "b" },
    ],
  });
  assert.equal(r.say, "Two changes.");
  assert.deepEqual(r.edits, [
    { field: "body", label: "Intro", find: "old", replace: "new" },
  ]);
  assert.deepEqual(readEdits(null), { say: "", edits: [] });
});

test("applies an edit only where its words are, exactly once", () => {
  const post = {
    title: "The audit",
    description: "Three questions.",
    body: doc(
      p(
        t("Most audits end in a "),
        t("spreadsheet", [{ type: "bold" }]),
        t("."),
      ),
      p(t("Ask three questions.")),
      p(t("Ask again.")),
    ),
  };
  const intro = applyEdit(post, {
    field: "body",
    label: "Intro",
    find: "end in a spreadsheet",
    replace: "end in decisions",
  });
  assert.ok(intro?.body);
  assert.equal(
    docToHtml(intro.body),
    "<p>Most audits end in decisions.</p>\n<p>Ask three questions.</p>\n<p>Ask again.</p>",
  );
  // The words are in two paragraphs: no change rather than the wrong one.
  assert.equal(
    applyEdit(post, {
      field: "body",
      label: "x",
      find: "Ask",
      replace: "Pose",
    }),
    null,
  );
  // Gone since Tia read the post.
  assert.equal(
    applyEdit(post, {
      field: "body",
      label: "x",
      find: "not there",
      replace: "y",
    }),
    null,
  );
  assert.deepEqual(
    applyEdit(post, {
      field: "title",
      label: "Title",
      find: "The audit",
      replace: "The 3-question audit",
    }),
    { title: "The 3-question audit" },
  );
  assert.equal(
    applyEdit(
      { ...post, description: "a a" },
      { field: "description", label: "x", find: "a", replace: "b" },
    ),
    null,
  );
});

test("puts the brand's voice and every writing pass in Tia's rules", () => {
  const s = systemPrompt({
    brand: "Momos",
    line: "Plain and warm.",
    brief: "",
    tone: "Direct",
    words: ["guests"],
    avoid: ["synergy"],
  });
  assert.match(s, /Momos/);
  assert.match(s, /synergy/);
  assert.match(s, /<skill name="humanizer">/);
  assert.match(s, /<skill name="claims">/);
});

// Checking input ---------------------------------------------------------------------------------------------------

test("checks a post's fields before saving", () => {
  assert.deepEqual(
    cleanPatch({
      title: "  The   audit ",
      tags: ["a", "a", " b "],
      publish_date: null,
    }),
    { title: "The audit", tags: ["a", "b"], publish_date: null },
  );
  assert.equal(cleanPatch({ body: doc(p(t("one two"))) }).words, 2);
  assert.throws(() => cleanPatch({ slug: "Not a slug" }), /lower-case/);
  assert.throws(() => cleanPatch({ slug: "-x" }), /lower-case/);
  assert.equal(cleanPatch({ slug: "" }).slug, "");
  assert.throws(() => cleanPatch({ authors: ["someone"] }), /authors/);
  assert.throws(() => cleanPatch({ publish_date: "21/12/2026" }), /date/);
  assert.throws(
    () => cleanPatch({ body: { type: "paragraph" } }),
    /can't be read/,
  );
  assert.throws(() => cleanPatch({ title: 3 }), /words/);
});

test("keeps a site's address plain", () => {
  assert.equal(cleanSite("https://Acme.com/Blog/"), "acme.com/Blog");
  assert.equal(cleanSite("acme.com/wp-admin/edit.php"), "acme.com");
  assert.equal(
    cleanSite("https://acme.ghost.io/ghost/#/site"),
    "acme.ghost.io",
  );
});

// The CMSes, with a fake fetch -------------------------------------------------------------------------------------

type Seen = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
};
function fake(answers: [RegExp, number, unknown][]) {
  const seen: Seen[] = [];
  const f = (async (url: string, init: RequestInit = {}) => {
    seen.push({
      url,
      method: init.method ?? "GET",
      headers: init.headers as Record<string, string>,
      body: init.body ? JSON.parse(String(init.body)) : null,
    });
    const hit = answers.find(([re]) =>
      re.test(`${init.method ?? "GET"} ${url}`),
    );
    if (!hit) return new Response("{}", { status: 404 });
    return new Response(JSON.stringify(hit[2]), { status: hit[1] });
  }) as unknown as typeof fetch;
  return { f, seen };
}
const post: PostOut = {
  title: "The audit",
  description: "Three questions.",
  slug: "the-audit",
  tags: ["Content"],
  html: "<p>Hi</p>",
  live: true,
  remoteId: null,
};
const conn = (kind: Conn["kind"], more: Partial<Conn> = {}): Conn => ({
  kind,
  site: "acme.com",
  username: null,
  secret: "key",
  config: {},
  ...more,
});

test("WordPress: makes the post with its tags, then updates the same one", async () => {
  const { f, seen } = fake([
    [/GET .*tags\?search=Content/, 200, []],
    [/POST .*\/tags$/, 201, { id: 7 }],
    [
      /POST .*\/posts\/41$/,
      200,
      { id: 41, link: "https://acme.com/the-audit/" },
    ],
    [/POST .*\/posts$/, 201, { id: 41, link: "https://acme.com/the-audit/" }],
  ]);
  const c = conn("wordpress", { username: "mai" });
  assert.deepEqual(await CMS.wordpress.publish(c, post, f), {
    id: "41",
    url: "https://acme.com/the-audit/",
  });
  const made = seen.find((s) => s.url.endsWith("/posts"))!;
  assert.equal(
    made.headers.authorization,
    `Basic ${Buffer.from("mai:key").toString("base64")}`,
  );
  assert.deepEqual(made.body, {
    title: "The audit",
    slug: "the-audit",
    excerpt: "Three questions.",
    content: "<p>Hi</p>",
    status: "publish",
    tags: [7],
  });
  await CMS.wordpress.publish(c, { ...post, remoteId: "41", live: false }, f);
  assert.equal((seen.at(-1)!.body as { status: string }).status, "draft");
});

test("WordPress: says when the post was deleted there, and finds tags as WordPress spells them", async () => {
  const { f, seen } = fake([
    [/GET .*search=Content/, 200, [{ id: 3, name: "content" }]],
    [/GET .*search=Q%26A/, 200, [{ id: 4, name: "Q&amp;A" }]],
    [/GET .*search=R%26D/, 200, []],
    [/POST .*\/tags$/, 400, { code: "term_exists", data: { term_id: 5 } }],
    [/POST .*\/posts\/9$/, 404, { message: "Invalid post ID." }],
    [/POST .*\/posts$/, 201, { id: 10, link: "https://acme.com/x/" }],
  ]);
  const tags = ["Content", "Q&A", "R&D"];
  await assert.rejects(
    CMS.wordpress.publish(
      conn("wordpress"),
      { ...post, tags, remoteId: "9" },
      f,
    ),
    Gone,
  );
  assert.deepEqual(
    await CMS.wordpress.publish(conn("wordpress"), { ...post, tags }, f),
    { id: "10", url: "https://acme.com/x/" },
  );
  assert.deepEqual((seen.at(-1)!.body as { tags: number[] }).tags, [3, 4, 5]);
});

test("says plainly when a CMS refuses the key", async () => {
  await assert.rejects(
    CMS.wordpress.check(conn("wordpress"), fake([[/users\/me/, 401, {}]]).f),
    /rejected the key/,
  );
  await assert.rejects(
    CMS.wordpress.check(
      conn("wordpress"),
      fake([[/users\/me/, 200, { capabilities: { read: true } }]]).f,
    ),
    /can't publish/,
  );
  await assert.rejects(
    CMS.hubspot.check(conn("hubspot"), fake([[/blog-settings/, 403, {}]]).f),
    /permission/,
  );
  await assert.rejects(
    CMS.webflow.check(
      conn("webflow", { config: { collectionId: "nope" } }),
      fake([]).f,
    ),
    /24 letters/,
  );
  await assert.rejects(
    CMS.wordpress.publish(
      conn("wordpress"),
      { ...post, tags: [] },
      fake([[/posts/, 400, { message: "<b>Bad</b> slug" }]]).f,
    ),
    /WordPress returned: Bad slug/,
  );
});

test("follows no redirects", async () => {
  await assert.rejects(
    CMS.wordpress.check(conn("wordpress"), fake([[/users\/me/, 301, {}]]).f),
    /moves somewhere else/,
  );
});

test("Shopify: finds the store's blog and its address", async () => {
  const { f } = fake([
    [
      /graphql/,
      200,
      {
        data: {
          shop: { primaryDomain: { host: "acme.com" } },
          blogs: { nodes: [{ id: "gid://shopify/Blog/1", title: "News" }] },
        },
      },
    ],
  ]);
  assert.deepEqual(
    await CMS.shopify.check(conn("shopify", { site: "acme.myshopify.com" }), f),
    { blogId: "gid://shopify/Blog/1", host: "acme.com" },
  );
  const none = fake([
    [/graphql/, 200, { data: { shop: {}, blogs: { nodes: [] } } }],
  ]);
  await assert.rejects(
    CMS.shopify.check(conn("shopify"), none.f),
    /no blog yet/,
  );
});

test("Webflow: posts to the live items and builds the address", async () => {
  const { f, seen } = fake([[/POST .*items\/live$/, 202, { id: "abc" }]]);
  const c = conn("webflow", {
    config: {
      collectionId: "a".repeat(24),
      path: "blog",
      bodyField: "post-body",
      summaryField: "post-summary",
    },
  });
  assert.deepEqual(await CMS.webflow.publish(c, post, f), {
    id: "abc",
    url: "https://acme.com/blog/the-audit",
  });
  assert.deepEqual((seen[0]!.body as { fieldData: object }).fieldData, {
    name: "The audit",
    slug: "the-audit",
    "post-body": "<p>Hi</p>",
    "post-summary": "Three questions.",
  });
});

test("Webflow: a draft goes live as the same item, and a live one comes down", async () => {
  const c = conn("webflow", { config: { collectionId: "a".repeat(24) } });
  const { f, seen } = fake([
    [/PATCH .*items\/abc$/, 200, { id: "abc" }],
    [/POST .*items\/publish$/, 202, { publishedItemIds: ["abc"], errors: [] }],
    [/DELETE .*items\/abc\/live$/, 200, {}],
  ]);
  const paths = () =>
    seen.splice(0).map((s) => `${s.method} ${s.url.split("/items")[1]}`);
  await CMS.webflow.publish(c, { ...post, remoteId: "abc" }, f);
  assert.deepEqual(paths(), ["PATCH /abc", "POST /publish"]);
  await CMS.webflow.publish(
    c,
    { ...post, remoteId: "abc", live: false, was: "live" },
    f,
  );
  assert.deepEqual(paths(), ["PATCH /abc", "DELETE /abc/live"]);
  await assert.rejects(
    CMS.webflow.publish(c, { ...post, remoteId: "gone" }, f),
    Gone,
  );
});

test("a later day is sent as each CMS takes it", async () => {
  const at = "2999-03-01T09:00:00Z";
  const later = { ...post, tags: [], at };
  const gh = fake([[/posts/, 201, { posts: [{ id: "g1", url: "u" }] }]]);
  await CMS.ghost.publish(
    conn("ghost", { secret: `k:${"ab".repeat(8)}` }),
    later,
    gh.f,
  );
  const sent = (gh.seen[0]!.body as { posts: Record<string, unknown>[] })
    .posts[0]!;
  assert.deepEqual([sent.status, sent.published_at], ["scheduled", at]);
  const sh = fake([
    [
      /graphql/,
      200,
      { data: { articleCreate: { article: { id: "a1" }, userErrors: [] } } },
    ],
  ]);
  await CMS.shopify.publish(conn("shopify"), later, sh.f);
  const { article } = (
    sh.seen[0]!.body as { variables: { article: Record<string, unknown> } }
  ).variables;
  assert.equal(article.publishDate, at);
  assert.ok(!("isPublished" in article));
  const hs = fake([
    [/schedule$/, 200, {}],
    [/posts$/, 201, { id: "h1" }],
  ]);
  await CMS.hubspot.publish(conn("hubspot"), later, hs.f);
  assert.deepEqual(hs.seen.at(-1)!.body, { id: "h1", publishDate: at });
});

test("Ghost: signs a short-lived admin token", () => {
  const secret = "ab".repeat(32);
  const token = ghostToken(`kid1:${secret}`, 1000);
  const [head, body, sig] = token.split(".");
  assert.deepEqual(JSON.parse(Buffer.from(head!, "base64url").toString()), {
    alg: "HS256",
    typ: "JWT",
    kid: "kid1",
  });
  assert.deepEqual(JSON.parse(Buffer.from(body!, "base64url").toString()), {
    iat: 1000,
    exp: 1300,
    aud: "/admin/",
  });
  assert.equal(
    sig,
    createHmac("sha256", Buffer.from(secret, "hex"))
      .update(`${head}.${body}`)
      .digest("base64url"),
  );
  assert.throws(() => ghostToken("no-colon"), /id:secret/);
});
