// Newsletters v4, stage K-F on a real database (supabase/migrations/205_newsletter_rss_reports.sql, docs/v4-kf.md):
// RSS to email never posts an item twice (by guid, then by link), skips what was there before, makes no empty
// digest, pauses after 10 failures with one email, sends by itself 30 minutes later only to readers whose tags match;
// a link changed after sending sends later clicks to the new address; a report's people and Stats' groups can be
// tagged and listed; a tracking domain is used only while active; Inbox health splits by provider; plan locks hold.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import pg from "pg";
import type { Outgoing } from "../../src/lib/email/provider.ts";
import type { Job } from "../../src/lib/jobs.ts";
import { send, type Sender } from "../../worker-intel/jobs/email.ts";
import { rssCheck, AUTO_SEND_DELAY_MS, queueRssChecks } from "../../worker-intel/jobs/rss.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";
import { FEATURES, NEWSLETTER_CAPS, type Feature, type PlanId } from "../../src/lib/plans.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_SIZE = 6;
const TAG_LENGTH = 8;
const SECRET_LENGTH = 40;
const SECRET = "s".repeat(SECRET_LENGTH);
const OK = 200;
const NOT_MODIFIED = 304;
const SERVER_ERROR = 500;
const TWO = 2;
const WEEK = 7;
const EVERY_DAY = Array.from({ length: WEEK }, (_, i) => i);
const GOOGLE_LIMIT = 0.003;
const ROUND_MS = 5_000;
const SEND_ATTEMPTS = 3;
const FAILURES_TO_PAUSE = 10;
const MINUTE_MS = 60_000;
const pool = new pg.Pool({ connectionString: url, max: POOL_SIZE });
const rpc = pgRpc(pool);
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
const one = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await q(sql, p))[0] as T;
after(() => pool.end());
before(() => {
  process.env.SECRETS_KEY = SECRET;
});

let sent: Outgoing[] = [];
const sender: Sender = {
  send: async (m) => (sent.push(m), `p-${randomUUID()}`),
  batch: async (items) => (items.forEach((i) => sent.push(i.out)), items.map(() => `p-${randomUUID()}`)),
};
const job = (ws: string, kind = "send", payload: Record<string, unknown> = {}): Job => ({ id: randomUUID(), workspace_id: ws, kind, key: ws, payload, attempts: 1, max_attempts: SEND_ATTEMPTS });
const runSend = (ws: string) => send(rpc, { sender, base: "https://app.test", secret: SECRET, roundMs: ROUND_MS, sleep: async () => {} })(job(ws), new AbortController().signal);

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
  const tag = ws.slice(0, TAG_LENGTH);
  const dom = `w${tag}.acme.com`;
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2), ($3, $4)`, [owner, `${owner}@t.io`, member, `${member}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'member')`, [ws, owner, member]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, $2)`, [ws, plan]);
  await q(`insert into sending_domains (workspace_id, domain, mail_from, tracking_host, status) values ($1, $2, $3, $4, 'verified')`, [ws, dom, `bounce.${dom}`, `t.${dom}`]);
  await q(`insert into send_settings (workspace_id, from_name, from_email, address, quiet_start, quiet_end) values ($1, 'Juniper', $2, '14 Elm St', 0, 0)`, [ws, `news@${dom}`]);
  const topic = (await as<{ id: string }>(owner, `select publication_save($1, null, $2) id`, [ws, { name: `Field Notes ${tag}` }])).id;
  const pub = await one<{ slug: string; list_id: string }>(`select slug, list_id from publications where topic_id = $1`, [topic]);
  const address = (name: string) => `${name}@${tag}.io`;
  const signup = async (name: string, provider = `${tag}.io`) =>
    (await one<{ r: { contact_id: string } }>(`select newsletter_subscribe($1, $2, 'embed', '{}'::jsonb) r`, [pub.slug, { email: `${name}@${provider}`, email_clean: `${name}@${provider}`, email_class: "free", first_name: name }])).r;
  return { ws, owner, member, tag, topic, ...pub, address, signup };
}
type Setup = Awaited<ReturnType<typeof setup>>;

// A feed server: each call answers the next script step (an XML body, a status, or a 304).
type Step = { status: number; body?: string; etag?: string };
function feedServer(steps: Step[]) {
  let i = 0;
  const seen: { ifNoneMatch: string | null }[] = [];
  const fetcher = (async (_u: string, init?: RequestInit) => {
    const h = new Headers(init?.headers);
    seen.push({ ifNoneMatch: h.get("if-none-match") });
    const s = steps[Math.min(i++, steps.length - 1)]!;
    return new Response(s.status === NOT_MODIFIED ? null : (s.body ?? ""), { status: s.status, headers: s.etag ? { etag: s.etag } : {} });
  }) as typeof fetch;
  return { fetcher, seen };
}
const rss = (items: { guid?: string; link?: string; title: string; cats?: string[] }[]) =>
  `<?xml version="1.0"?><rss version="2.0"><channel><title>Acme blog</title>${items
    .map((it) => `<item><title>${it.title}</title>${it.link ? `<link>${it.link}</link>` : ""}${it.guid ? `<guid isPermaLink="false">${it.guid}</guid>` : ""}${(it.cats ?? []).map((c) => `<category>${c}</category>`).join("")}<description>About ${it.title}</description></item>`)
    .join("")}</channel></rss>`;
const mails: { to: string }[] = [];
const mailer = { send: async (m: { to: string }) => (mails.push(m), "ok") };
const check = (s: Setup, feed: string, fetcher: typeof fetch) =>
  rssCheck(rpc, { fetcher, isPrivate: async () => false, base: "https://app.test", mailer: mailer as never, from: "hello@claritia.test", now: Date.now })(job(s.ws, "rss_check", { feed }), new AbortController().signal);
const addFeed = async (s: Setup, values: Record<string, unknown> = {}) => (await as<{ id: string }>(s.member, `select rss_feed_save($1, null, $2) id`, [s.topic, { url: `https://blog.${s.tag}.test/feed`, ...values }])).id;
const posts = async (feed: string) => (await q(`select distinct used_in_email_id id from rss_items where feed_id = $1 and used_in_email_id is not null`, [feed])).map((r) => r.id as string);

test("RSS: items there before the feed are skipped; an item seen by guid, then by link, makes one post; none is used twice", async () => {
  const s = await setup();
  const feed = await addFeed(s);
  const old = rss([{ guid: "g-old", link: "https://blog.test/old", title: "Old news" }]);
  const withNew = rss([{ guid: "g-old", link: "https://blog.test/old", title: "Old news" }, { guid: "g-1", link: "https://blog.test/one", title: "First real post" }]);
  // The same post again: no guid this time, only its link.
  const again = rss([{ link: "https://blog.test/one", title: "First real post" }, { link: "https://blog.test/old", title: "Old news" }]);
  const server = feedServer([{ status: OK, body: old, etag: '"v1"' }, { status: OK, body: withNew, etag: '"v2"' }, { status: OK, body: again, etag: '"v3"' }, { status: NOT_MODIFIED }]);
  await check(s, feed, server.fetcher);
  assert.deepEqual(await posts(feed), [], "what was there first isn't posted");
  await check(s, feed, server.fetcher);
  const made = await posts(feed);
  assert.equal(made.length, 1);
  const post = await one<{ subject: string; status: string; doc: { sections: unknown[] } }>(`select subject, status, doc from emails where id = $1`, [made[0]]);
  assert.equal(post.subject, "First real post");
  assert.equal(post.status, "draft", "left as a draft by default");
  await check(s, feed, server.fetcher);
  await check(s, feed, server.fetcher);
  assert.equal((await posts(feed)).length, 1, "seen again by its link: still one post");
  assert.equal((await one<{ n: number }>(`select count(*)::int n from rss_items where feed_id = $1`, [feed])).n, 2);
  assert.equal(server.seen[1]!.ifNoneMatch, '"v1"', "asks with the last etag");
  // A second worker trying the same items makes nothing.
  const item = await one<{ id: string }>(`select id from rss_items where feed_id = $1 and state = 'used'`, [feed]);
  assert.equal((await one<{ id: string | null }>(`select rss_post_make($1, $2, 'Again', '{"v":1}'::jsonb) id`, [feed, [item.id]])).id, null);
});

test("RSS: two checks of the same feed at once make one post", async () => {
  const s = await setup();
  const feed = await addFeed(s);
  const first = rss([{ guid: "g-a", link: "https://blog.test/a", title: "Before" }]);
  const next = rss([{ guid: "g-a", link: "https://blog.test/a", title: "Before" }, { guid: "g-b", link: "https://blog.test/b", title: "Race post" }]);
  await check(s, feed, feedServer([{ status: OK, body: first }]).fetcher);
  await Promise.all([check(s, feed, feedServer([{ status: OK, body: next }]).fetcher), check(s, feed, feedServer([{ status: OK, body: next }]).fetcher)]);
  assert.equal((await posts(feed)).length, 1);
  assert.equal((await one<{ n: number }>(`select count(*)::int n from emails where topic_id = $1 and subject = 'Race post'`, [s.topic])).n, 1);
});

test("RSS: a digest with no new items makes nothing; a due digest holds the new items up to its limit", async () => {
  const s = await setup();
  const feed = await addFeed(s, { mode: "digest", days: EVERY_DAY, at: "09:00", max_items: TWO });
  const server = feedServer([{ status: OK, body: rss([{ guid: "a", title: "A" }]) }, { status: NOT_MODIFIED }, { status: OK, body: rss([{ guid: "a", title: "A" }, { guid: "b", title: "B" }, { guid: "c", title: "C" }, { guid: "d", title: "D" }]) }]);
  await check(s, feed, server.fetcher);
  await q(`update rss_feeds set next_digest_at = now() - interval '1 minute' where id = $1`, [feed]);
  await check(s, feed, server.fetcher);
  assert.deepEqual(await posts(feed), [], "nothing new: no post");
  assert.ok((await one<{ later: boolean }>(`select next_digest_at > now() later from rss_feeds where id = $1`, [feed])).later, "the next digest is set");
  await q(`update rss_feeds set next_digest_at = now() - interval '1 minute' where id = $1`, [feed]);
  await check(s, feed, server.fetcher);
  const made = await posts(feed);
  assert.equal(made.length, 1, "one digest");
  const states = await q(`select guid, state from rss_items where feed_id = $1 order by guid`, [feed]);
  assert.equal(states.filter((r) => r.state === "used").length, TWO, "up to the limit");
  assert.equal(states.filter((r) => r.state === "new").length, 0, "the rest are skipped, never waiting");
});

test("RSS: the 10th failure in a row pauses the feed and emails the owner once; a paused feed isn't read", async () => {
  const s = await setup();
  const feed = await addFeed(s);
  const server = feedServer([{ status: SERVER_ERROR }]);
  mails.length = 0;
  await Array.from({ length: FAILURES_TO_PAUSE + TWO }).reduce<Promise<void>>((acc) => acc.then(() => check(s, feed, server.fetcher)), Promise.resolve());
  const f = await one<{ paused: boolean; failures: number; last_error: string }>(`select paused, failures, last_error from rss_feeds where id = $1`, [feed]);
  assert.equal(f.paused, true);
  assert.equal(f.failures, FAILURES_TO_PAUSE, "no reads after the pause");
  assert.ok(f.last_error.includes(String(SERVER_ERROR)));
  assert.deepEqual(mails.map((m) => m.to), [`${s.owner}@t.io`], "one email, to the owner");
  assert.equal((await q(`select 1 from rss_due(1000) where id = $1`, [feed])).length, 0);
  await as(s.member, `select rss_feed_pause($1, false)`, [feed]);
  assert.equal((await one<{ failures: number }>(`select failures from rss_feeds where id = $1`, [feed])).failures, 0);
});

test("RSS: Send automatically queues the post 30 minutes out, only to readers whose tags match its categories", async () => {
  const s = await setup();
  const ana = await s.signup("ana");
  await s.signup("ben");
  await q(`update contacts set fields = jsonb_build_object('tags', jsonb_build_array('AI')) where id = $1`, [ana.contact_id]);
  const feed = await addFeed(s, { auto_send: true, match_tags: true });
  const server = feedServer([{ status: OK, body: rss([]) }, { status: OK, body: rss([{ guid: "x", link: "https://blog.test/x", title: "Robots", cats: ["ai"] }]) }]);
  await check(s, feed, server.fetcher);
  const started = Date.now();
  await check(s, feed, server.fetcher);
  const [id] = await posts(feed);
  assert.ok(id);
  const msgs = await q(`select to_email, send_after from email_messages where email_id = $1`, [id]);
  assert.deepEqual(msgs.map((m) => m.to_email), [s.address("ana")], "only the reader tagged AI");
  const wait = new Date(msgs[0]!.send_after as string).getTime() - started;
  assert.ok(wait >= AUTO_SEND_DELAY_MS - MINUTE_MS && wait <= AUTO_SEND_DELAY_MS + MINUTE_MS, "about 30 minutes out");
  assert.ok((await one<{ ok: boolean }>(`select published_at is not null ok from posts where email_id = $1`, [id])).ok);
  sent = [];
  await runSend(s.ws);
  assert.equal(sent.length, 0, "nothing goes before the 30 minutes");
});

test("RSS: off the plan, saving is refused with the plan's words", async () => {
  const s = await setup("free");
  await refused(as(s.member, `select rss_feed_save($1, null, $2)`, [s.topic, { url: "https://blog.test/feed" }]), "RSS to email is on Starter and up.");
  const p = await setup("starter");
  await refused(as(p.member, `select rss_feed_save($1, null, $2)`, [p.topic, { url: "ftp://blog.test/feed" }]), "starting with https://");
  await refused(as(p.member, `select rss_feed_save($1, null, $2)`, [p.topic, { url: "https://blog.test/feed", mode: "digest", tz: "Mars/Base" }]), "Pick a time zone");
  const id = await addFeed(p);
  await refused(as(p.member, `select rss_feed_save($1, null, $2)`, [p.topic, { url: `https://blog.${p.tag}.test/feed` }]), "already added");
  assert.ok((await queueRssChecks(rpc)) >= 1);
  assert.ok((await one<{ n: number }>(`select count(*)::int n from jobs where kind = 'rss_check' and key = $1`, [id])).n >= 1);
});

async function sendPost(s: Setup, links: string[]) {
  const id = (await as<{ id: string }>(s.member, `select publication_issue_new($1, '{}'::jsonb) id`, [s.topic])).id;
  const html = links.map((l) => `<a href="${l}">x</a>`).join(" ");
  await one(`select email_campaign_send($1, $2, $3, $4) r`, [s.ws, s.owner, id, { subject: "Hello", preheader: "Week", html, text: "Hello", links, lists: [s.list_id], topic_id: s.topic }]);
  await q(`select post_mark_published($1, now())`, [id]);
  sent = [];
  await runSend(s.ws);
  return id;
}

test("a link changed after sending sends later clicks to the new address, and the change is logged (Pro only)", async () => {
  const s = await setup();
  await s.signup("ana");
  const id = await sendPost(s, ["https://acme.test/old"]);
  const msg = await one<{ id: string }>(`select id from email_messages where email_id = $1`, [id]);
  await q(`update email_messages set sent_at = now() - interval '1 minute' where id = $1`, [msg.id]);
  await refused(as(s.member, `select newsletter_link_edit($1, 0, 'javascript:alert(1)')`, [id]), "https://");
  await refused(as(s.member, `select newsletter_link_edit($1, 3, 'https://acme.test/new')`, [id]), "Link not found");
  await as(s.member, `select newsletter_link_edit($1, 0, 'https://acme.test/new')`, [id]);
  assert.equal((await one<{ u: string }>(`select email_click($1, 0, true) u`, [msg.id])).u, "https://acme.test/new");
  const more = (await as<{ r: { edits: { old_url: string; new_url: string }[]; link_edit: boolean } }>(s.member, `select newsletter_issue_more($1) r`, [id])).r;
  assert.deepEqual(more.edits.map((e) => [e.old_url, e.new_url]), [["https://acme.test/old", "https://acme.test/new"]]);
  assert.equal(more.link_edit, true);
  const report = (await as<{ r: { links: { url: string; people: number }[] } }>(s.member, `select newsletter_issue_report($1) r`, [id])).r;
  assert.equal(report.links[0]!.url, "https://acme.test/new");
  assert.equal(report.links[0]!.people, 1);
  const free = await setup("starter");
  await free.signup("ana");
  const fid = await sendPost(free, ["https://acme.test/a"]);
  await refused(as(free.member, `select newsletter_link_edit($1, 0, 'https://acme.test/b')`, [fid]), "Editing links after sending is on Pro and up.");
  const draft = (await as<{ id: string }>(s.member, `select publication_issue_new($1, '{}'::jsonb) id`, [s.topic])).id;
  await refused(as(s.member, `select newsletter_link_edit($1, 0, 'https://acme.test/b')`, [draft]), "hasn't gone out");
});

test("a post's people: who opened and who didn't, then Tag them and Add to list", async () => {
  const s = await setup();
  const ana = await s.signup("ana");
  const ben = await s.signup("ben");
  const id = await sendPost(s, ["https://acme.test/a"]);
  await q(`update email_messages set first_open_at = now() where email_id = $1 and contact_id = $2`, [id, ana.contact_id]);
  await q(`update email_messages set first_open_at = now(), bot_open = true where email_id = $1 and contact_id = $2`, [id, ben.contact_id]);
  const opened = (await as<{ r: { total: number; rows: { contact_id: string }[] } }>(s.member, `select newsletter_issue_people($1, 'opened', null, null, 50, 0) r`, [id])).r;
  assert.deepEqual(opened.rows.map((r) => r.contact_id), [ana.contact_id], "a machine open isn't an open");
  const not = (await as<{ r: { total: number } }>(s.member, `select newsletter_issue_people($1, 'not_opened', null, null, 50, 0) r`, [id])).r;
  assert.equal(not.total, 1);
  assert.equal((await as<{ n: number }>(s.member, `select newsletter_issue_people_act($1, 'not_opened', null, 'tag', 'Nudge') n`, [id])).n, 1);
  const tags = await one<{ t: string[] }>(`select array(select jsonb_array_elements_text(fields->'tags')) t from contacts where id = $1`, [ben.contact_id]);
  assert.deepEqual(tags.t, ["Nudge"]);
  assert.equal((await as<{ n: number }>(s.member, `select newsletter_issue_people_act($1, 'opened', null, 'list', 'Fans') n`, [id])).n, 1);
  const list = await one<{ n: number }>(`select count(*)::int n from list_members m join lists l on l.id = m.list_id where l.workspace_id = $1 and l.name = 'Fans'`, [s.ws]);
  assert.equal(list.n, 1);
  const other = await setup();
  await refused(as(other.member, `select newsletter_issue_people($1, 'opened', null, null, 50, 0)`, [id]), "Issue not found");
});

test("Stats: net change, UTM sources from the signup page, engagement groups and cohorts on Pro, clickable to readers", async () => {
  const s = await setup();
  const ana = await s.signup("ana");
  const ben = await s.signup("ben");
  await q(`select newsletter_came_from($1, $2, 'blog.acme.com', $3)`, [s.slug, ana.contact_id, { source: "Twitter", medium: "social", junk: "x" }]);
  await q(`select newsletter_came_from($1, $2, 'other.com', '{}'::jsonb)`, [s.slug, ana.contact_id]);
  const id = await sendPost(s, ["https://acme.test/a"]);
  await q(`update email_messages set first_open_at = now() where email_id = $1 and contact_id = $2`, [id, ana.contact_id]);
  // Ben engaged long ago, then went quiet; he's still subscribed.
  await q(`update email_messages set first_open_at = now() - interval '40 days' where email_id = $1 and contact_id = $2`, [id, ben.contact_id]);
  const st = (await as<{ r: Record<string, never> & { net: { joined: number }[]; sites: { key: string; n: number }[]; utm: Record<string, { key: string; n: number }[]>; engagement: Record<string, number>; cohorts: { joined: number; cells: { subscribed: number }[] }[] } }>(s.member, `select publication_stats_more($1, 30) r`, [s.topic])).r;
  assert.equal(st.net.reduce((a, d) => a + d.joined, 0), TWO);
  assert.deepEqual(st.sites, [{ key: "blog.acme.com", n: 1 }], "the first place they came from stays");
  assert.deepEqual(st.utm.source, [{ key: "twitter", n: 1 }]);
  assert.equal(st.utm.junk, undefined);
  assert.deepEqual(st.engagement, { new: 1, regular: 0, back: 0, quiet: 1 });
  const month = st.cohorts.at(-1)!;
  assert.equal(month.joined, TWO);
  assert.equal(month.cells[0]!.subscribed, TWO);
  const quiet = (await as<{ r: { rows: { contact_id: string }[] } }>(s.member, `select publication_people($1, 'engagement', 'quiet', 30) r`, [s.topic])).r;
  assert.deepEqual(quiet.rows.map((r) => r.contact_id), [ben.contact_id]);
  const fromTw = (await as<{ r: { total: number } }>(s.member, `select publication_people($1, 'utm_source', 'twitter', 30) r`, [s.topic])).r;
  assert.equal(fromTw.total, 1);
  assert.equal((await as<{ n: number }>(s.member, `select publication_people_act($1, 'joined', null, 30, 'tag', 'Fresh') n`, [s.topic])).n, TWO);
  const csv = (await as<{ r: { id: string; sent: number; opened: number }[] }>(s.member, `select publication_posts_export($1) r`, [s.topic])).r;
  assert.deepEqual(csv.map((p) => [p.id, p.sent, p.opened]), [[id, TWO, TWO]]);
  const starter = await setup("starter");
  const locked = (await as<{ r: { engagement: unknown; cohorts: unknown; pro: boolean } }>(starter.member, `select publication_stats_more($1, 30) r`, [starter.topic])).r;
  assert.deepEqual([locked.engagement, locked.cohorts, locked.pro], [null, null, false]);
  await refused(as(starter.member, `select publication_people($1, 'engagement', 'new', 30)`, [starter.topic]), "Engagement groups and cohorts are on Pro and up.");
});

test("a tracking domain is used for links only while active and on Pro; a failed read keeps Claritia's address", async () => {
  const s = await setup();
  await s.signup("ana");
  const host = `t.${s.tag}.example.com`;
  await q(`insert into tracking_domains (workspace_id, hostname) values ($1, $2)`, [s.ws, host]);
  await sendPost(s, ["https://acme.test/a"]);
  assert.ok(sent[0]!.html.includes("https://app.test/c/"), "pending: Claritia's address");
  await q(`update tracking_domains set status = 'active' where workspace_id = $1`, [s.ws]);
  await s.signup("ben");
  await sendPost(s, ["https://acme.test/b"]);
  assert.ok(sent.every((m) => m.html.includes(`https://${host}/c/`) && !m.html.includes("https://app.test/c/")));
  await q(`update workspace_billing set plan = 'starter' where workspace_id = $1`, [s.ws]);
  assert.equal((await one<{ b: string | null }>(`select tracking_base($1) b`, [s.ws])).b, null, "off Pro: not used");
  const free = await setup("free");
  await refused(q(`insert into tracking_domains (workspace_id, hostname) values ($1, $2)`, [free.ws, `t.${free.tag}.example.com`]), "A custom tracking domain is on Pro and up.");
});

test("Inbox health splits the last 30 days by provider and warns over 0.1% complaints; locked below Pro", async () => {
  const s = await setup();
  await s.signup("ana", "gmail.com");
  await s.signup("ben", "outlook.com");
  await s.signup("cy", "fastmail.test");
  const id = await sendPost(s, ["https://acme.test/a"]);
  await q(`update email_messages set complained_at = now() where email_id = $1 and to_email like '%@gmail.com'`, [id]);
  const h = (await as<{ r: { providers: { name: string; sent: number; complained: number }[]; warning: boolean; limit: number } }>(s.member, `select inbox_health($1) r`, [s.ws])).r;
  assert.deepEqual(h.providers.map((p) => [p.name, p.sent, p.complained]), [["Gmail", 1, 1], ["Outlook", 1, 0], ["Others", 1, 0]]);
  assert.equal(h.warning, true);
  assert.equal(h.limit, GOOGLE_LIMIT);
  const starter = await setup("starter");
  assert.deepEqual((await as<{ r: unknown }>(starter.member, `select inbox_health($1) r`, [starter.ws])).r, { allowed: false, lock: "Inbox health is on Pro and up." });
});

test("plan locks: each v4 feature on its plan, and the newsletter caps", async () => {
  const v4: Feature[] = ["rss", "local_time", "newsletter_domain", "ab_content", "stats_cohorts", "custom_css", "link_edit", "tracking_domain", "inbox_health"];
  const order: PlanId[] = ["free", "starter", "pro", "business"];
  const rows = await q(`select f, plan_feature_rank(f) r from unnest($1::text[]) f`, [v4]);
  assert.deepEqual(Object.fromEntries(rows.map((x) => [x.f, x.r])), Object.fromEntries(v4.map((f) => [f, order.indexOf(FEATURES[f])])));
  const caps = await q(`select p, (newsletter_caps(p)).* from unnest($1::text[]) p`, [order]);
  assert.deepEqual(caps.map((c) => [c.p, c.subject_versions, c.welcome_emails]), order.map((p) => [p, NEWSLETTER_CAPS[p].subjectVersions, NEWSLETTER_CAPS[p].welcomeEmails]));
});
