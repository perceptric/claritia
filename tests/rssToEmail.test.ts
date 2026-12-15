// RSS to email, reports and deliverability (docs/transactional-newsletter-v4-plan.md K18-K21, docs/v4-kf.md): the
// feed parser on RSS 2.0 and Atom, the safe fetch (private hosts, redirects, size, time, 304), filling a template,
// the rss_check job on a feed that fails or answers 304, where a reader came from, the tracking base, and the plan
// lines of 205 against src/lib/plans.ts.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { Job, Rpc } from "../src/lib/jobs.ts";
import { cameFrom } from "../src/lib/newsletters/cameFrom.ts";
import { buildRssPost, feedUrlProblem, fetchFeed, fillHtml, parseFeed, type FeedForPost, type TakenItem } from "../src/lib/newsletters/rss.ts";
import { allows, FEATURES, lockLine, NEWSLETTER_CAPS, newsletterCaps, type Feature } from "../src/lib/plans.ts";
import { trackingBase } from "../worker-intel/jobs/email.ts";
import { rssCheck } from "../worker-intel/jobs/rss.ts";

const FEED_ID = "0192f3a1-0000-7000-8000-0000000000f1";
const WS = "0192f3a1-0000-7000-8000-000000000001";
const PUBLIC = async () => false;
const SHORT_MS = 20;
const SMALL_CAP = 100;
const OVER_CAP = 500;
const TWO = 2;
const FOUND = 302;
const NOT_MODIFIED = 304;
const SERVER_ERROR = 500;

const RSS = `<?xml version="1.0"?>
<rss version="2.0"><channel><title>Acme &amp; Co blog</title>
<item><title><![CDATA[Ship it & <b>fast</b>]]></title><link>https://acme.com/a</link><guid isPermaLink="false">post-1</guid>
<author>ann@acme.com (Ann)</author><category>News</category><category>Product</category>
<pubDate>Tue, 10 Dec 2026 09:00:00 GMT</pubDate><description>Caf&#233; &lt;b&gt;news&lt;/b&gt; today</description></item>
<item><title>Second</title><link>https://acme.com/b</link></item>
</channel></rss>`;

const ATOM = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom"><title>Atom blog</title>
<entry><title>Hello Atom</title><id>urn:uuid:1</id><link rel="alternate" href="https://atom.example/hello"/>
<updated>2026-12-01T10:00:00Z</updated><author><name>Bo</name></author><category term="Tech"/>
<summary>Short words</summary><content type="html">&lt;p&gt;Long &lt;em&gt;words&lt;/em&gt;&lt;/p&gt;</content></entry>
</feed>`;

const item = (o: Partial<TakenItem> = {}): TakenItem => ({ id: "i1", guid: "g1", url: "https://acme.com/a", title: "First post", author: "Ann", summary: "A short summary", content: null, categories: ["News"], published_at: "2026-12-10T09:00:00Z", ...o });
const feed = (o: Partial<FeedForPost> = {}): FeedForPost => ({ id: FEED_ID, name: "Acme", newsletter: "Acme weekly", mode: "each", item_fields: ["title", "summary", "button"], template: null, ...o });
const blocksOf = (doc: { sections: { columns: { blocks: { type: string }[] }[] }[] }) => doc.sections.flatMap((s) => s.columns.flatMap((c) => c.blocks));
/** For assert.rejects: the error says this. */
const says = (words: string) => (e: unknown) => e instanceof Error && e.message.includes(words);
const job = (payload: Record<string, unknown>): Job => ({ id: "j1", workspace_id: WS, kind: "rss_check", key: FEED_ID, payload, attempts: 0, max_attempts: TWO });

/** A fake database: answers by function name and keeps every call. */
function fakeRpc(answers: Record<string, unknown>) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const rpc: Rpc = async (fn, args) => {
    calls.push({ fn, args });
    return { data: answers[fn] ?? null, error: null };
  };
  return { rpc, calls, names: () => calls.map((c) => c.fn) };
}

test("parses RSS 2.0 with CDATA, entities, guid and categories", () => {
  const f = parseFeed(RSS);
  assert.ok(f);
  assert.equal(f.title, "Acme & Co blog");
  assert.equal(f.items.length, TWO);
  const [a, b] = f.items;
  assert.equal(a!.title, "Ship it & fast");
  assert.equal(a!.guid, "post-1");
  assert.equal(a!.url, "https://acme.com/a");
  assert.deepEqual(a!.categories, ["News", "Product"]);
  assert.equal(a!.summary, "Café news today");
  assert.ok(a!.published_at?.startsWith("2026-12-10"));
  assert.equal(b!.url, "https://acme.com/b");
});

test("parses Atom entries with links, ids and html content", () => {
  const f = parseFeed(ATOM);
  assert.ok(f);
  const [e] = f.items;
  assert.equal(e!.title, "Hello Atom");
  assert.equal(e!.guid, "urn:uuid:1");
  assert.equal(e!.url, "https://atom.example/hello");
  assert.equal(e!.author, "Bo");
  assert.deepEqual(e!.categories, ["Tech"]);
  assert.ok(e!.content?.includes("<em>words</em>"));
});

test("a page that isn't a feed parses to nothing", () => {
  assert.equal(parseFeed("<html><body>Hi</body></html>"), null);
});

test("feed addresses: only public http(s) on web ports", async () => {
  assert.equal(await feedUrlProblem("https://acme.com/feed", PUBLIC), null);
  assert.ok(await feedUrlProblem("ftp://acme.com/feed", PUBLIC));
  assert.ok(await feedUrlProblem("https://acme.com:22/feed", PUBLIC));
  assert.ok(await feedUrlProblem("https://me:pw@acme.com/feed", PUBLIC));
  assert.ok(await feedUrlProblem("not a url", PUBLIC));
  assert.ok(await feedUrlProblem("http://10.0.0.5/feed", async (h) => h === "10.0.0.5"));
});

test("a redirect to a private host is refused", async () => {
  const fetcher = (async () => new Response(null, { status: FOUND, headers: { location: "http://169.254.169.254/latest" } })) as typeof fetch;
  await assert.rejects(fetchFeed("https://acme.com/feed", {}, { fetcher, isPrivate: async (h) => h === "169.254.169.254" }), says("private network"));
});

test("too many redirects stop", async () => {
  const fetcher = (async () => new Response(null, { status: FOUND, headers: { location: "https://acme.com/again" } })) as typeof fetch;
  await assert.rejects(fetchFeed("https://acme.com/feed", {}, { fetcher, isPrivate: PUBLIC }), says("too many times"));
});

test("a feed over the size cap is refused, with or without content-length", async () => {
  const big = "x".repeat(OVER_CAP);
  const said = (async () => new Response(big, { headers: { "content-length": String(OVER_CAP) } })) as typeof fetch;
  const unsaid = (async () => new Response(big)) as typeof fetch;
  await assert.rejects(fetchFeed("https://acme.com/feed", {}, { fetcher: said, isPrivate: PUBLIC, maxBytes: SMALL_CAP }), says("too big"));
  await assert.rejects(fetchFeed("https://acme.com/feed", {}, { fetcher: unsaid, isPrivate: PUBLIC, maxBytes: SMALL_CAP }), says("too big"));
});

test("a feed that hangs times out", async () => {
  const fetcher = ((_url: string, init: RequestInit) => new Promise<Response>((_ok, no) => init.signal!.addEventListener("abort", () => no(new Error("aborted"))))) as unknown as typeof fetch;
  await assert.rejects(fetchFeed("https://acme.com/feed", {}, { fetcher, isPrivate: PUBLIC, timeoutMs: SHORT_MS }), says("too long"));
});

test("ETag and Last-Modified go along, and 304 means nothing new", async () => {
  const seen: Record<string, string>[] = [];
  const fetcher = (async (_url: string, init: RequestInit) => {
    seen.push(init.headers as Record<string, string>);
    return new Response(null, { status: NOT_MODIFIED });
  }) as unknown as typeof fetch;
  const r = await fetchFeed("https://acme.com/feed", { etag: '"v1"', modified: "Tue, 10 Dec 2026 09:00:00 GMT" }, { fetcher, isPrivate: PUBLIC });
  assert.deepEqual(r, { status: "not_modified" });
  assert.equal(seen[0]!["if-none-match"], '"v1"');
  assert.equal(seen[0]!["if-modified-since"], "Tue, 10 Dec 2026 09:00:00 GMT");
});

test("filling a template escapes values, cleans content and drops unsafe links", () => {
  const it = item({ title: "<script>x</script>", content: "<p>Hi<script>alert(1)</script></p>", url: "javascript:alert(1)" });
  const out = fillHtml("<p>{{item.title}}</p>{{item.content}}<a href=\"{{item.url}}\">go</a>", it);
  assert.ok(!out.includes("<script>"));
  assert.ok(out.includes("&lt;script&gt;"));
  assert.ok(!out.includes("javascript:"));
  assert.ok(out.includes("<p>Hi"));
});

test("a post with no template has the items and a footer", () => {
  const { subject, doc } = buildRssPost(feed(), [item()]);
  assert.equal(subject, "First post");
  const types = blocksOf(doc).map((b) => b.type);
  assert.ok(types.includes("heading"));
  assert.ok(types.includes("button"));
  assert.equal(types.at(-1), "footer");
  assert.equal(doc.settings.preheader, "A short summary");
});

test("a digest names its count, and a template section repeats once per item", () => {
  const tpl = {
    subject: null,
    doc: {
      sections: [
        { id: "s1", columns: [{ id: "c1", blocks: [{ id: "b1", type: "text", html: "<p>Intro</p>" }] }] },
        { id: "s2", columns: [{ id: "c2", blocks: [{ id: "b2", type: "heading", text: "{{item.title}}", level: TWO }] }] },
      ],
    },
  };
  const { subject, doc } = buildRssPost(feed({ mode: "digest", template: tpl }), [item(), item({ id: "i2", guid: "g2", title: "Second post" })]);
  assert.equal(subject, "Acme: 2 new posts");
  const heads = blocksOf(doc).filter((b) => b.type === "heading") as unknown as { text: string }[];
  assert.deepEqual(heads.map((h) => h.text), ["First post", "Second post"]);
});

test("the {{rss_items}} marker becomes the items", () => {
  const tpl = { subject: "Fresh: {{item.title}}", doc: { sections: [{ id: "s1", columns: [{ id: "c1", blocks: [{ id: "b1", type: "text", html: "<p>{{rss_items}}</p>" }] }] }] } };
  const { subject, doc } = buildRssPost(feed({ template: tpl }), [item()]);
  assert.equal(subject, "Fresh: First post");
  const html = JSON.stringify(doc);
  assert.ok(!html.includes("rss_items"));
  assert.ok(html.includes("First post"));
});

test("rss_check: a feed that fails counts a failure and never throws", async () => {
  const db = fakeRpc({ rss_feed_for_check: { id: FEED_ID, workspace_id: WS, topic_id: "t", url: "https://acme.com/feed", etag: null, modified: null }, rss_checked: { paused_now: false } });
  const fetcher = (async () => new Response("nope", { status: SERVER_ERROR })) as typeof fetch;
  await rssCheck(db.rpc, { fetcher, isPrivate: PUBLIC, base: "https://app.test" })(job({ feed: FEED_ID }), new AbortController().signal);
  const checked = db.calls.find((c) => c.fn === "rss_checked");
  assert.equal(checked?.args.p_ok, false);
  assert.ok(!db.names().includes("rss_items_add"));
  assert.ok(!db.names().includes("rss_take"));
});

test("rss_check: a page that isn't a feed is a failure too", async () => {
  const db = fakeRpc({ rss_feed_for_check: { id: FEED_ID, workspace_id: WS, topic_id: "t", url: "https://acme.com/feed", etag: null, modified: null }, rss_checked: { paused_now: false } });
  const fetcher = (async () => new Response("<html>hi</html>")) as typeof fetch;
  await rssCheck(db.rpc, { fetcher, isPrivate: PUBLIC, base: "https://app.test" })(job({ feed: FEED_ID }), new AbortController().signal);
  assert.equal(db.calls.find((c) => c.fn === "rss_checked")?.args.p_ok, false);
});

test("rss_check: 304 adds nothing and still looks for posts due", async () => {
  const db = fakeRpc({ rss_feed_for_check: { id: FEED_ID, workspace_id: WS, topic_id: "t", url: "https://acme.com/feed", etag: '"v1"', modified: null }, rss_checked: { paused_now: false }, rss_take: null });
  const fetcher = (async () => new Response(null, { status: NOT_MODIFIED })) as typeof fetch;
  await rssCheck(db.rpc, { fetcher, isPrivate: PUBLIC, base: "https://app.test" })(job({ feed: FEED_ID }), new AbortController().signal);
  assert.deepEqual(db.names(), ["rss_feed_for_check", "rss_checked", "rss_take"]);
  assert.equal(db.calls[1]!.args.p_ok, true);
});

test("rss_check: a new feed adds its items, saves the ETag, then takes what's due", async () => {
  const db = fakeRpc({ rss_feed_for_check: { id: FEED_ID, workspace_id: WS, topic_id: "t", url: "https://acme.com/feed", etag: null, modified: null }, rss_checked: { paused_now: false }, rss_take: null });
  const fetcher = (async () => new Response(RSS, { headers: { etag: '"v2"' } })) as typeof fetch;
  await rssCheck(db.rpc, { fetcher, isPrivate: PUBLIC, base: "https://app.test" })(job({ feed: FEED_ID }), new AbortController().signal);
  assert.deepEqual(db.names(), ["rss_feed_for_check", "rss_items_add", "rss_checked", "rss_take"]);
  assert.equal((db.calls[1]!.args.p_items as unknown[]).length, TWO);
  assert.equal((db.calls[TWO]!.args.p_values as { etag: string }).etag, '"v2"');
});

test("where a reader came from: site without www and the UTM tags", () => {
  assert.deepEqual(cameFrom("https://www.Acme.com/blog?utm_source=Twitter&utm_campaign=Launch&x=1"), { site: "acme.com", utm: { source: "twitter", campaign: "launch" } });
  assert.deepEqual(cameFrom("javascript:alert(1)"), { site: null, utm: {} });
  assert.deepEqual(cameFrom(null), { site: null, utm: {} });
});

test("the tracking base falls back unless the database gives a clean https address", async () => {
  const answer = (data: unknown, error: { message: string } | null = null): Rpc => async () => ({ data, error });
  assert.equal(await trackingBase(answer("https://t.acme.com"), WS, "https://app.test"), "https://t.acme.com");
  assert.equal(await trackingBase(answer(null), WS, "https://app.test"), "https://app.test");
  assert.equal(await trackingBase(answer("javascript:alert(1)"), WS, "https://app.test"), "https://app.test");
  assert.equal(await trackingBase(answer(null, { message: "down" }), WS, "https://app.test"), "https://app.test");
});

test("v4 plan locks match migration 205 and plans.ts", () => {
  const sql = readFileSync(new URL("../supabase/migrations/205_newsletter_rss_reports.sql", import.meta.url), "utf8");
  const rank: Record<string, number> = { starter: 1, pro: TWO };
  const v4: Feature[] = ["rss", "local_time", "newsletter_domain", "ab_content", "stats_cohorts", "custom_css", "link_edit", "tracking_domain", "inbox_health"];
  v4.map((f) => {
    assert.ok(sql.includes(`when '${f}' then '${lockLine(f).replaceAll("'", "''")}'`), `plan_line says ${lockLine(f)}`);
    assert.ok(sql.includes(`when '${f}' then ${rank[FEATURES[f]]}`), `plan_feature_rank holds ${f} on ${FEATURES[f]}`);
    assert.equal(allows("free", f), false);
    assert.equal(allows("business", f), true);
    return f;
  });
  assert.equal(allows("starter", "rss"), true);
  assert.equal(allows("starter", "inbox_health"), false);
  assert.deepEqual(newsletterCaps("free"), NEWSLETTER_CAPS.free);
  assert.equal(NEWSLETTER_CAPS.pro.welcomeEmails, null);
});
