// The newsletter's website and signup forms on a real database (supabase/migrations/203, docs/v4-kd.md): the look's
// rules (Custom CSS on Pro only, safe CSS, menu links), up to 3 pages and 20 categories, 3 categories a post, old
// post addresses kept, subscribers-only posts, the custom domain from added to live or failed (and the worker that
// checks it), signup forms (save, join, tag, counts, the download only once confirmed), visits and the report, and
// members only.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";
import { checkNewsletterDomains } from "../../worker-intel/jobs/newsletterDomains.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_SIZE = 4;
const TAG_LENGTH = 8;
const PAGES_MAX = 3;
const CATEGORIES_MAX = 20;
const PER_POST = 3;
const MENU_OVER = 6;
const TWICE = 2;
const TARGET = "newsletters.example.net";
const pool = new pg.Pool({ connectionString: url, max: POOL_SIZE });
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
const one = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await q(sql, p))[0] as T;
after(() => pool.end());

async function as<T>(user: string, sql: string, p: unknown[] = []): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user]);
    return (await c.query(sql, p)).rows[0] as T;
  } finally {
    await c.query(`select set_config('request.jwt.claim.sub', '', false)`);
    c.release();
  }
}
const refused = async (p: Promise<unknown>, words: string) => assert.equal(await p.then(() => "", (e: Error) => (e.message.includes(words) ? words : e.message)), words);

async function setup(plan = "pro") {
  const ws = randomUUID();
  const owner = randomUUID();
  const member = randomUUID();
  const stranger = randomUUID();
  const tag = ws.slice(0, TAG_LENGTH);
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2), ($3, $4), ($5, $6)`, [owner, `${owner}@t.io`, member, `${member}@t.io`, stranger, `${stranger}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'member')`, [ws, owner, member]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, $2)`, [ws, plan]);
  const topic = (await as<{ id: string }>(owner, `select publication_save($1, null, $2) id`, [ws, { name: `Field Notes ${tag}` }])).id;
  await q(`update publications set archive_on = true where topic_id = $1`, [topic]);
  const { slug } = await one<{ slug: string }>(`select slug from publications where topic_id = $1`, [topic]);
  const address = (name: string) => `${name}@${tag}.io`;
  return { ws, owner, member, stranger, tag, topic, slug, address };
}
type Setup = Awaited<ReturnType<typeof setup>>;

async function livePost(s: Setup, subject = "Hello") {
  const id = (await as<{ id: string }>(s.member, `select publication_issue_new($1, '{}'::jsonb) id`, [s.topic])).id;
  await as(s.member, `select post_settings_save($1, $2)`, [id, { audience: "web" }]);
  await q(`select post_publish_web($1, $2, $3)`, [s.ws, id, { subject, preheader: "A line", html: "<p>Hi</p>", text: "Hi" }]);
  return id;
}
const siteSave = (s: Setup, user: string, values: Record<string, unknown>) => as(user, `select publication_site_save($1, $2)`, [s.topic, values]);
const site = async (s: Setup) => (await one<{ r: Record<string, unknown> }>(`select newsletter_site($1) r`, [s.slug])).r;

test("the look: owner only, safe values, Custom CSS on Pro", async () => {
  const s = await setup();
  await siteSave(s, s.owner, { theme: "magazine", fonts: "editorial", colors: { bg: "#ffffff", button: "#1f8a5b" }, css: "a{color:red}" });
  const r = await site(s);
  assert.equal(r.theme, "magazine");
  assert.equal(r.fonts, "editorial");
  assert.equal(r.css, "a{color:red}");
  await refused(siteSave(s, s.member, { theme: "letter" }), "Only the workspace owner");
  await refused(siteSave(s, s.owner, { theme: "neon" }), "Pick a theme");
  await refused(siteSave(s, s.owner, { fonts: "comic" }), "Pick fonts");
  await refused(siteSave(s, s.owner, { colors: { bg: "red" } }), "Use a color like");
  await refused(siteSave(s, s.owner, { colors: { shadow: "#000000" } }), "Unknown color");
  await refused(siteSave(s, s.owner, { css: "@import url(x.css);" }), "Custom CSS can't");
  await refused(siteSave(s, s.owner, { css: "</style><script>alert(1)</script>" }), "Custom CSS can't");
  await refused(siteSave(s, s.owner, { cover_url: "http://a.com/x.png" }), "https picture");
  const free = await setup("free");
  await refused(siteSave(free, free.owner, { css: "a{color:red}" }), "Custom CSS is on Pro");
  await siteSave(free, free.owner, { css: "" });
  await q(`update workspace_billing set plan = 'free' where workspace_id = $1`, [s.ws]);
  await siteSave(s, s.owner, { css: "a{color:red}" });
  assert.equal((await site(s)).css, "a{color:red}", "the CSS a team already has stays after a downgrade");
  await q(`update publications set archive_on = false where topic_id = $1`, [s.topic]);
  assert.equal(await site(s), null, "no site while it's off");
});

test("menu and pages: up to 5 links to pages that exist; 3 pages; a page's new address moves its link; delete takes it off", async () => {
  const s = await setup();
  const save = (id: string | null, values: Record<string, unknown>) => as<{ r: { id: string; slug: string } }>(s.member, `select publication_page_save($1, $2, $3) r`, [s.topic, id, values]);
  const about = (await save(null, { title: "About", slug: "about", doc: { sections: [] } })).r;
  await save(null, { title: "Sponsor", slug: "sponsor" });
  await refused(save(null, { title: "Again", slug: "about" }), "Another page has that address");
  await save(null, { title: "Start", slug: "start" });
  await refused(save(null, { title: "Four", slug: "four" }), "Up to 3 pages");
  await refused(save(null, { title: "Bad", slug: "Bad Slug" }), "lowercase letters");
  assert.equal((await one<{ n: number }>(`select count(*)::int n from publication_pages where topic_id = $1`, [s.topic])).n, PAGES_MAX);
  await refused(siteSave(s, s.owner, { menu: [{ label: "Gone", page: "gone" }] }), "That page isn't here");
  await refused(siteSave(s, s.owner, { menu: [{ label: "Bad", url: "javascript:alert(1)" }] }), "Use a web address");
  await refused(siteSave(s, s.owner, { menu: Array.from({ length: MENU_OVER }, () => ({ label: "x", url: "https://a.com" })) }), "Up to 5 links");
  await siteSave(s, s.owner, { menu: [{ label: "About", page: "about" }, { label: "Shop", url: "https://acme.com" }] });
  await save(about.id, { slug: "about-us" });
  const menu = (await one<{ menu: { page?: string }[] }>(`select menu from publications where topic_id = $1`, [s.topic])).menu;
  assert.equal(menu[0]?.page, "about-us");
  assert.equal((await one<{ r: { title: string } }>(`select newsletter_page_public($1, 'about-us') r`, [s.slug])).r.title, "About");
  await as(s.member, `select publication_page_delete($1)`, [about.id]);
  const left = (await one<{ menu: { page?: string }[] }>(`select menu from publications where topic_id = $1`, [s.topic])).menu;
  assert.deepEqual(left.map((m) => m.page ?? "url"), ["url"]);
  await refused(as(s.stranger, `select publication_page_save($1, null, $2)`, [s.topic, { title: "x", slug: "x" }]), "Newsletter not found");
});

test("categories and posts: 20 categories, 3 a post, old addresses kept, subscribers-only posts", async () => {
  const s = await setup();
  const cat = (name: string) => as<{ id: string }>(s.member, `select post_category_save($1, null, $2) id`, [s.topic, { name, slug: name.toLowerCase() }]);
  const ids = await Array.from({ length: CATEGORIES_MAX }, (_, i) => `C${i}`).reduce<Promise<string[]>>(async (acc, n) => [...(await acc), (await cat(n)).id], Promise.resolve([]));
  await refused(cat("Extra"), "Up to 20 categories");
  await refused(as(s.member, `select post_category_save($1, null, $2)`, [s.topic, { name: "Dup", slug: "c1" }]), "Another category has that address");
  const post = await livePost(s);
  const saveSite = (values: Record<string, unknown>) => as<{ r: { slug_history: string[]; web_read: string; categories: string[] } }>(s.member, `select post_site_save($1, $2) r`, [post, values]);
  await refused(saveSite({ categories: ids.slice(0, PER_POST + 1) }), "Up to 3 categories a post");
  await saveSite({ categories: ids.slice(0, PER_POST), seo: { slug: "first-slug", title: "T" } });
  const moved = (await saveSite({ seo: { slug: "second-slug" } })).r;
  assert.deepEqual(moved.slug_history, ["first-slug"]);
  await refused(saveSite({ web_read: "friends" }), "Pick who can read it");
  assert.equal((await saveSite({ web_read: "subscribers" })).r.web_read, "subscribers");
  const other = await setup();
  const foreign = (await as<{ id: string }>(other.member, `select post_category_save($1, null, $2) id`, [other.topic, { name: "Theirs", slug: "theirs" }])).id;
  await refused(saveSite({ categories: [foreign] }), "Category not found");
  const r = await site(s);
  const p = (r.posts as Record<string, { web_read: string; seo: { slug: string }; categories: string[] }>)[post]!;
  assert.equal(p.web_read, "subscribers");
  assert.equal(p.seo.slug, "second-slug");
  assert.equal(p.categories.length, PER_POST);
  await as(s.member, `select post_category_delete($1)`, [ids[0]]);
  assert.equal((await saveSite({})).r.categories.length, PER_POST - 1);
  await siteSave(s, s.owner, { featured_email_id: post });
  assert.equal((await site(s)).featured, post);
  await refused(siteSave(s, s.owner, { featured_email_id: await livePost(other) }), "Pick one of this newsletter's posts");
});

test("custom domain: one newsletter each, checked, live or failed after 48 hours, and the worker", async () => {
  const s = await setup();
  const dom = `news-${s.tag}.example.com`;
  const save = (st: Setup, d: string | null) => as<{ r: { domain_status: string } }>(st.owner, `select publication_domain_save($1, $2) r`, [st.topic, d]);
  await refused(save(s, "not a domain"), "Enter a domain like");
  await refused(as(s.member, `select publication_domain_save($1, $2)`, [s.topic, dom]), "Only the workspace owner");
  assert.equal((await save(s, dom.toUpperCase())).r.domain_status, "pending");
  const other = await setup();
  await refused(save(other, dom), "Another newsletter uses that domain");
  assert.equal((await one<{ r: string | null }>(`select publication_by_domain($1) r`, [dom])).r, null, "not served before it's verified");
  assert.equal((await one<{ r: string | null }>(`select publication_by_domain($1, true) r`, [dom])).r, s.slug, "Caddy may ask for a certificate");
  const resolver = { cname: async (h: string) => (h === dom ? [`${TARGET}.`] : []), a: async () => [] };
  const done = await checkNewsletterDomains(pool, { resolver, target: TARGET });
  assert.ok(done.verified >= 1);
  assert.equal((await one<{ domain_status: string }>(`select domain_status from publications where topic_id = $1`, [s.topic])).domain_status, "verified");
  assert.equal((await one<{ r: string }>(`select publication_by_domain($1) r`, [dom])).r, s.slug);
  assert.equal((await site(s)).domain, dom);
  const late = `late-${other.tag}.example.com`;
  await save(other, late);
  await q(`update publications set domain_added_at = now() - interval '49 hours' where topic_id = $1`, [other.topic]);
  assert.equal((await one<{ r: string }>(`select publication_domain_mark($1, $2, false) r`, [other.topic, late])).r, "failed");
  assert.equal((await one<{ r: string | null }>(`select publication_by_domain($1, true) r`, [late])).r, null);
  assert.equal((await one<{ r: string | null }>(`select publication_domain_mark($1, 'changed.example.com', true) r`, [other.topic])).r, null, "a changed domain is left alone");
  assert.equal((await save(s, null)).r.domain_status, "none");
  const due = await q(`select topic_id from publication_domains_due(200) where topic_id = any($1)`, [[s.topic, other.topic]]);
  assert.equal(due.length, 0);
});

test("signup forms: settings checked, joins counted once, fields and tag kept, download only once confirmed", async () => {
  const s = await setup();
  const save = (id: string | null, values: Record<string, unknown>) => as<{ id: string }>(s.member, `select newsletter_form_save($1, $2, $3) id`, [s.topic, id, values]);
  await refused(save(null, { name: "x", shape: "popup" }), "Pick a shape");
  await refused(save(null, { name: "x", settings: { after: { kind: "redirect", url: "javascript:alert(1)" } } }), "Check the form's settings");
  await refused(save(null, { name: "x", settings: { fields: [{ key: "Bad Key" }] } }), "Check the form's settings");
  const form = (await save(null, { name: "Sidebar", shape: "inline", settings: { fields: [{ key: "first_name" }, { key: "company" }], tag: "From blog", after: { kind: "download", text: "Here" } } })).id;
  await q(`select newsletter_form_seen($1)`, [form]);
  await q(`select newsletter_form_seen($1)`, [form]);
  const join = (name: string) => one<{ r: { status: string; contact_id: string; has_file: boolean } }>(`select newsletter_form_join($1, $2, $3) r`, [form, { email: s.address(name), email_clean: s.address(name), email_class: "free", first_name: name }, { company: "Acme", sneaky: "x" }]);
  const first = (await join("ada")).r;
  assert.equal(first.has_file, false);
  await join("ada");
  const stats = await one<{ views: number; joins: number }>(`select views, joins from newsletter_form_stats where form_id = $1`, [form]);
  assert.deepEqual(stats, { views: TWICE, joins: 1 });
  const c = await one<{ fields: { company?: string; sneaky?: string; tags?: string[] } }>(`select fields from contacts where id = $1`, [first.contact_id]);
  assert.equal(c.fields.company, "Acme");
  assert.equal(c.fields.sneaky, undefined, "only the form's own fields");
  const tagged = c.fields.tags?.includes("From blog") || (await q(`select 1 from contact_tags ct join tags t on t.id = ct.tag_id where ct.contact_id = $1 and t.name = 'From blog'`, [first.contact_id]).catch(() => [])).length > 0;
  assert.ok(tagged, "the hidden tag");
  await refused(q(`select newsletter_form_file_set($1, $2, $3, 'x.pdf', 10)`, [s.ws, form, `other/${form}/x.pdf`]), "File not saved");
  await q(`select newsletter_form_file_set($1, $2, $3, 'guide.pdf', 10)`, [s.ws, form, `${s.ws}/${form}/a-guide.pdf`]);
  const dl = (contact: string) => one<{ r: { file_name: string } | null }>(`select newsletter_form_download($1, $2, $3) r`, [s.topic, contact, form]);
  await q(`update subscriptions set status = 'unsubscribed' where contact_id = $1 and topic_id = $2`, [first.contact_id, s.topic]);
  assert.equal((await dl(first.contact_id)).r, null, "not before confirming");
  await q(`update subscriptions set status = 'subscribed' where contact_id = $1 and topic_id = $2`, [first.contact_id, s.topic]);
  assert.equal((await dl(first.contact_id)).r?.file_name, "guide.pdf");
  const list = (await as<{ r: { id: string; views: number; joins: number }[] }>(s.member, `select newsletter_forms_list($1) r`, [s.topic])).r;
  assert.deepEqual(list.map((f) => [f.id, f.views, f.joins]), [[form, TWICE, 1]]);
  assert.equal((await as<{ r: { views: number }[] }>(s.member, `select newsletter_form_report($1) r`, [form])).r.at(-1)?.views, TWICE);
  await refused(as(s.stranger, `select newsletter_forms_list($1)`, [s.topic]), "Newsletter not found");
  await as(s.member, `select newsletter_form_archive($1)`, [form]);
  assert.equal((await one<{ r: unknown }>(`select newsletter_form_public($1) r`, [form])).r, null);
  await refused(join("bob"), "Form not found");
  assert.equal((await dl(first.contact_id)).r, null, "an archived form's file is gone");
});

test("visits and the report; a landing page draws only its own team's forms", async () => {
  const s = await setup();
  await q(`select publication_visit($1, $2)`, [s.slug, { referrer: "news.ycombinator.com", utm_source: "hn" }]);
  await q(`select publication_visit($1, $2)`, [s.slug, { referrer: "news.ycombinator.com", utm_source: "hn" }]);
  await q(`select publication_visit($1, '{}')`, [s.slug]);
  const r = (await as<{ r: { days: { visits: number }[]; referrers: { referrer: string; visits: number }[]; utm: { source: string; visits: number }[] } }>(s.member, `select publication_site_report($1) r`, [s.topic])).r;
  assert.equal(r.days.reduce((a, d) => a + d.visits, 0), PER_POST);
  assert.equal(r.referrers[0]?.referrer, "news.ycombinator.com");
  assert.deepEqual(r.utm.map((u) => [u.source, u.visits]), [["hn", TWICE]]);
  await refused(as(s.stranger, `select publication_site_report($1)`, [s.topic]), "Newsletter not found");
  const mine = (await as<{ id: string }>(s.member, `select newsletter_form_save($1, null, $2) id`, [s.topic, { name: "Mine" }])).id;
  const other = await setup();
  const theirs = (await as<{ id: string }>(other.member, `select newsletter_form_save($1, null, $2) id`, [other.topic, { name: "Theirs" }])).id;
  const pageSlug = `lp-${s.tag}`;
  const blocks = [mine, theirs].map((formId, i) => ({ id: `b${i}`, type: "newsletter", heading: "", line: "", formId }));
  await q(`insert into landing_pages (workspace_id, name, slug, status, doc, published) values ($1, 'LP', $2, 'live', $3, $3)`, [s.ws, pageSlug, { v: 1, blocks }]);
  assert.deepEqual((await one<{ r: string[] }>(`select newsletter_forms_on_page($1) r`, [pageSlug])).r, [mine]);
});

test("RLS: members read their own site rows; nobody writes them straight", async () => {
  const s = await setup();
  await as(s.member, `select newsletter_form_save($1, null, $2)`, [s.topic, { name: "Mine" }]);
  const read = async (user: string) => {
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);
      await c.query("set local role authenticated");
      return (await c.query(`select count(*)::int n from newsletter_forms where topic_id = $1`, [s.topic])).rows[0].n as number;
    } finally {
      await c.query("rollback");
      c.release();
    }
  };
  assert.equal(await read(s.member), 1);
  assert.equal(await read(s.stranger), 0);
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [s.member]);
    await c.query("set local role authenticated");
    await assert.rejects(c.query(`insert into publication_pages (topic_id, workspace_id, slug, title) values ($1, $2, 'x', 'x')`, [s.topic, s.ws]));
  } finally {
    await c.query("rollback");
    c.release();
  }
});
