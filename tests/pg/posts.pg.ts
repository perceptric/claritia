// Newsletters v3 on a real database (supabase/migrations/191 to 195, docs/newsletter-v3-plan.md): web-only posts never
// send; paid-only posts go only to paid readers; reader sign-in links work once and briefly; one like per reader;
// comments follow the post's setting and hidden ones never show; recommendations and referrals count once; Stripe
// changes move a reader to paid and back; views count; the app's numbers add up.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import pg from "pg";
import type { Outgoing } from "../../src/lib/email/provider.ts";
import type { Job } from "../../src/lib/jobs.ts";
import { send, type Sender } from "../../worker-intel/jobs/email.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_SIZE = 6;
const TAG_LENGTH = 8;
const SECRET_LENGTH = 40;
const SECRET = "s".repeat(SECRET_LENGTH);
const ROUND_MS = 5_000;
const SEND_ATTEMPTS = 3;
const MONTHLY = 800;
const YEARLY = 8000;
const DAY_MS = 86_400_000;
const PERIOD_DAYS = 20;
const TWO = 2;
const WEEK = 7;
const MONTH_DAYS = 30;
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
const job = (ws: string): Job => ({ id: randomUUID(), workspace_id: ws, kind: "send", key: ws, payload: {}, attempts: 1, max_attempts: SEND_ATTEMPTS });
const runSend = (ws: string) => send(rpc, { sender, base: "https://app.test", secret: SECRET, roundMs: ROUND_MS, sleep: async () => {} })(job(ws), new AbortController().signal);
const TOKEN_BYTES = 32;
const token = () => randomBytes(TOKEN_BYTES).toString("hex");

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

async function setup(values: Record<string, unknown> = {}) {
  const ws = randomUUID();
  const owner = randomUUID();
  const member = randomUUID();
  const tag = ws.slice(0, TAG_LENGTH);
  const dom = `w${tag}.acme.com`;
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2), ($3, $4)`, [owner, `${owner}@t.io`, member, `${member}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'member')`, [ws, owner, member]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'pro')`, [ws]);
  await q(`insert into sending_domains (workspace_id, domain, mail_from, tracking_host, status) values ($1, $2, $3, $4, 'verified')`, [ws, dom, `bounce.${dom}`, `t.${dom}`]);
  await q(`insert into send_settings (workspace_id, from_name, from_email, address, quiet_start, quiet_end) values ($1, 'Juniper', $2, '14 Elm St', 0, 0)`, [ws, `news@${dom}`]);
  const topic = (await as<{ id: string }>(owner, `select publication_save($1, null, $2) id`, [ws, { name: `Field Notes ${tag}`, ...values }])).id;
  const pub = await one<{ slug: string; list_id: string; group_id: string }>(`select slug, list_id, group_id from publications where topic_id = $1`, [topic]);
  const address = (name: string) => `${name}@${tag}.io`;
  const signup = async (name: string, source = "embed", from: Record<string, unknown> = {}, slug = pub.slug) =>
    (await one<{ r: { status: string; token?: string; contact_id: string } }>(`select newsletter_subscribe($1, $2, $3, $4) r`, [slug, { email: address(name), email_clean: address(name), email_class: "free", first_name: name }, source, from])).r;
  const session = async (contact: string) => {
    const t = token();
    await q(`select reader_session_start($1, $2, $3)`, [topic, contact, t]);
    return t;
  };
  return { ws, owner, member, tag, topic, ...pub, address, signup, session };
}
type Setup = Awaited<ReturnType<typeof setup>>;

const draft = async (s: Setup) => (await as<{ id: string }>(s.member, `select publication_issue_new($1, '{}'::jsonb) id`, [s.topic])).id;
const KEY_LENGTH = 8;
const key = (id: string) => id.slice(0, KEY_LENGTH);
async function sendTo(s: Setup, id: string, lists: string[], subject = "Hello") {
  await one(`select email_campaign_send($1, $2, $3, $4) r`, [s.ws, s.owner, id, { subject, preheader: "Week", html: `<p>${subject}</p>`, text: subject, links: [], lists, topic_id: s.topic }]);
  await q(`select post_mark_published($1, now())`, [id]);
  await runSend(s.ws);
}
async function connectStripe(s: Setup) {
  const acct = `acct_${s.tag}`;
  await q(`insert into payment_accounts (workspace_id, stripe_account, ready) values ($1, $2, true)`, [s.ws, acct]);
  return acct;
}

test("a web-only post never sends, shows on the site at once, and can't be switched to email once it's out", async () => {
  const s = await setup();
  await s.signup("ana");
  const id = await draft(s);
  await as(s.member, `select post_settings_save($1, $2)`, [id, { audience: "web", comments: "off" }]);
  await q(`select post_publish_web($1, $2, $3)`, [s.ws, id, { subject: "Only online", preheader: "A web post", html: "<p>Read me</p>", text: "Read me" }]);
  await runSend(s.ws);
  assert.equal((await one<{ n: number }>(`select count(*)::int n from email_messages where email_id = $1`, [id])).n, 0, "nothing queued");
  const pub = (await one<{ r: { issues: { id: string; subject: string }[] } }>(`select newsletter_public($1) r`, [s.slug])).r;
  assert.deepEqual(pub.issues.map((i) => i.subject), ["Only online"]);
  const page = (await one<{ r: { issue: { html: string; comments_mode: string } } }>(`select newsletter_issue_public($1, $2) r`, [s.slug, key(id)])).r;
  assert.equal(page.issue.html, "<p>Read me</p>");
  assert.equal(page.issue.comments_mode, "off");
  await refused(as(s.member, `select post_settings_save($1, $2)`, [id, { audience: "everyone" }]), "already out");
  await refused(q(`select post_publish_web($1, $2, $3)`, [s.ws, id, { subject: "Again" }]), "already out");
  // A post scheduled for later isn't on the site yet.
  const later = await draft(s);
  await q(`select post_mark_published($1, now() + interval '2 days')`, [later]);
  await q(`update emails set status = 'scheduled', subject = 'Soon' where id = $1`, [later]);
  assert.equal((await one<{ r: unknown }>(`select newsletter_issue_public($1, $2) r`, [s.slug, key(later)])).r, null);
  const posts = (await as<{ r: { id: string; state: string }[] }>(s.member, `select publication_posts($1) r`, [s.topic])).r;
  assert.equal(posts.find((p) => p.id === later)?.state, "scheduled");
  assert.equal(posts.find((p) => p.id === id)?.state, "published");
});

test("a paid-only post goes only to readers who pay now; a gift counts, a canceled plan doesn't", async () => {
  const s = await setup();
  const acct = await connectStripe(s);
  const ana = await s.signup("ana");
  const ben = await s.signup("ben");
  const cy = await s.signup("cy");
  await as(s.owner, `select publication_plans_save($1, $2)`, [s.topic, { paid_on: true, monthly_cents: MONTHLY, yearly_cents: YEARLY }]);
  await q(`select paid_apply($1, $2)`, [acct, { topic_id: s.topic, contact_id: ana.contact_id, plan: "monthly", status: "active", amount_cents: MONTHLY, stripe_subscription: "sub_a", current_period_end: new Date(Date.now() + DAY_MS * PERIOD_DAYS).toISOString() }]);
  await as(s.member, `select paid_gift($1, $2, 30)`, [s.topic, ben.contact_id]);
  await refused(q(`select paid_apply($1, $2)`, ["acct_other", { topic_id: s.topic, contact_id: cy.contact_id, plan: "monthly", status: "active" }]), "Account does not match");
  const list = (await one<{ id: string }>(`select paid_list_refresh($1) id`, [s.topic])).id;
  sent = [];
  const id = await draft(s);
  await as(s.member, `select post_settings_save($1, $2)`, [id, { audience: "paid" }]);
  await sendTo(s, id, [list], "For paid readers");
  assert.deepEqual(sent.map((m) => m.to).sort(), [s.address("ana"), s.address("ben")]);
  // Ana cancels: she drops off the paid list; reader_paid follows.
  await q(`select paid_apply($1, $2)`, [acct, { topic_id: s.topic, contact_id: ana.contact_id, plan: "monthly", status: "canceled", amount_cents: MONTHLY, stripe_subscription: "sub_a", canceled_at: new Date().toISOString() }]);
  assert.equal((await one<{ p: boolean }>(`select reader_paid($1, $2) p`, [s.topic, ana.contact_id])).p, false);
  assert.equal((await one<{ n: number }>(`select count(*)::int n from list_members where list_id = $1`, [list])).n, 1);
  // A payment counts once.
  await q(`select paid_event_add($1, $2)`, [acct, { topic_id: s.topic, contact_id: ana.contact_id, stripe_id: `in_${s.tag}`, amount_cents: MONTHLY, currency: "usd" }]);
  await q(`select paid_event_add($1, $2)`, [acct, { topic_id: s.topic, contact_id: ana.contact_id, stripe_id: `in_${s.tag}`, amount_cents: MONTHLY, currency: "usd" }]);
  const stats = (await as<{ r: { revenue_cents: number } }>(s.member, `select publication_stats($1, $2) r`, [s.topic, MONTH_DAYS])).r;
  assert.equal(stats.revenue_cents, MONTHLY);
  const paid = (await as<{ r: { paid: number } }>(s.member, `select publication_paid_read($1) r`, [s.topic])).r;
  assert.equal(paid.paid, 1, "only Ben's gift is left");
  await refused(as(s.member, `select publication_plans_save($1, $2)`, [s.topic, { paid_on: false }]), "Only the workspace owner");
});

test("a sign-in link is only for subscribers, works once and for 15 minutes; a session never shows the email", async () => {
  const s = await setup();
  const ana = await s.signup("ana");
  const t1 = token();
  assert.equal((await one<{ r: unknown }>(`select reader_link_make($1, $2, $3, null) r`, [s.slug, s.address("nobody"), t1])).r, null, "not a subscriber");
  assert.ok((await one<{ r: unknown }>(`select reader_link_make($1, $2, $3, '/n/x') r`, [s.slug, s.address("ana"), t1])).r);
  const sess = token();
  const used = (await one<{ r: { slug: string; next: string } }>(`select reader_link_use($1, $2) r`, [t1, sess])).r;
  assert.deepEqual(used, { slug: s.slug, next: "/n/x" });
  assert.equal((await one<{ r: unknown }>(`select reader_link_use($1, $2) r`, [t1, token()])).r, null, "once");
  const me = (await one<{ r: Record<string, unknown> }>(`select reader_read($1, $2) r`, [s.slug, sess])).r;
  assert.equal(me.contact_id, ana.contact_id);
  assert.equal(me.first_name, "ana");
  assert.equal(me.subscribed, true);
  assert.ok(!JSON.stringify(me).includes("@"), "no email in a session read");
  const other = await setup();
  assert.equal((await one<{ r: unknown }>(`select reader_read($1, $2) r`, [other.slug, sess])).r, null, "one newsletter per session");
  const t2 = token();
  await q(`select reader_link_make($1, $2, $3, null)`, [s.slug, s.address("ana"), t2]);
  await q(`update reader_links set created_at = now() - interval '16 minutes' where hash = reader_hash($1)`, [t2]);
  assert.equal((await one<{ r: unknown }>(`select reader_link_use($1, $2) r`, [t2, token()])).r, null, "too old");
  await q(`select reader_sign_out($1)`, [sess]);
  assert.equal((await one<{ r: unknown }>(`select reader_read($1, $2) r`, [s.slug, sess])).r, null);
  assert.equal((await one<{ n: number }>(`select count(*)::int n from reader_links where hash = $1`, [t1])).n, 0, "the token itself is never stored");
});

test("one like per reader; comments follow the post's setting; hidden comments and their replies never show", async () => {
  const s = await setup();
  const ana = await s.signup("ana");
  const ben = await s.signup("ben");
  const id = await draft(s);
  await sendTo(s, id, [s.list_id], "Big news");
  const a = await s.session(ana.contact_id);
  const b = await s.session(ben.contact_id);
  await q(`select post_like($1, $2, $3, true)`, [s.slug, key(id), a]);
  await q(`select post_like($1, $2, $3, true)`, [s.slug, key(id), a]);
  const liked = (await one<{ r: { likes: number } }>(`select post_like($1, $2, $3, true) r`, [s.slug, key(id), b])).r;
  assert.equal(liked.likes, TWO);
  assert.equal((await one<{ r: { likes: number } }>(`select post_like($1, $2, $3, false) r`, [s.slug, key(id), b])).r.likes, 1);
  await refused(q(`select post_like($1, $2, $3, true)`, [s.slug, key(id), token()]), "Sign in");

  const c1 = (await one<{ id: string }>(`select post_comment_add($1, $2, $3, 'Loved it', null) id`, [s.slug, key(id), a])).id;
  const reply = (await as<{ id: string }>(s.member, `select post_comment_reply($1, 'Thank you!') id`, [c1])).id;
  const c2 = (await one<{ id: string }>(`select post_comment_add($1, $2, $3, 'Spam here', null) id`, [s.slug, key(id), b])).id;
  // A reply to a reply goes under the first comment.
  const deep = (await one<{ id: string }>(`select post_comment_add($1, $2, $3, 'Me too', $4) id`, [s.slug, key(id), b, reply])).id;
  assert.equal((await one<{ p: string }>(`select parent_id p from post_comments where id = $1`, [deep])).p, c1);
  await as(s.member, `select post_comment_hide($1, true)`, [c2]);
  const shown = (await one<{ r: { id: string; team: boolean; who: string; replies: { team: boolean }[] }[] }>(`select post_comments_public($1) r`, [id])).r;
  assert.deepEqual(shown.map((c) => c.id), [c1]);
  assert.equal(shown[0]!.replies.length, TWO);
  assert.equal(shown[0]!.replies[0]!.team, true);
  assert.ok(!JSON.stringify(shown).includes("@"), "no emails on the page");
  await refused(q(`select post_comment_add($1, $2, $3, '   ', null)`, [s.slug, key(id), a]), "Write a comment");

  await as(s.member, `select post_settings_save($1, $2)`, [id, { comments: "paid" }]);
  await refused(q(`select post_comment_add($1, $2, $3, 'Hi', null)`, [s.slug, key(id), a]), "paid subscribers");
  await as(s.member, `select post_settings_save($1, $2)`, [id, { comments: "off" }]);
  await refused(q(`select post_comment_add($1, $2, $3, 'Hi', null)`, [s.slug, key(id), a]), "Comments are off");
  const outsider = await setup();
  await refused(as(outsider.member, `select post_comment_hide($1, false)`, [c2]), "Comment not found");
  const home = (await as<{ r: { id: string; email: string }[] }>(s.member, `select publication_comments($1, 10) r`, [s.topic])).r;
  assert.ok(home.some((c) => c.id === c1 && c.email === s.address("ana")), "the team sees who wrote it");
});

test("a recommendation join subscribes once and counts for both newsletters", async () => {
  const s = await setup();
  const other = await setup();
  await refused(as(s.member, `select publication_recommend($1, $2, true)`, [s.topic, s.topic]), "Pick another");
  await as(s.member, `select publication_recs_settings($1, $2)`, [s.topic, { smart_recs: false }]);
  await as(s.member, `select publication_recommend($1, $2, true)`, [s.topic, other.topic]);
  const offered = (await one<{ r: { slug: string }[] }>(`select newsletter_recommended($1, $2) r`, [s.slug, s.address("ana")])).r;
  assert.deepEqual(offered.map((o) => o.slug), [other.slug]);
  const first = await s.signup("ana", "recommendation", { via_topic: s.topic }, other.slug);
  assert.equal(first.status, "subscribed");
  assert.equal((await s.signup("ana", "recommendation", { via_topic: s.topic }, other.slug)).status, "already");
  const mine = (await as<{ r: { mine: { you_sent: number }[] } }>(s.member, `select publication_recommendations_read($1) r`, [s.topic])).r;
  assert.equal(mine.mine[0]!.you_sent, 1);
  const theirs = (await as<{ r: { theirs: { sent_you: number; slug: string }[] } }>(other.member, `select publication_recommendations_read($1) r`, [other.topic])).r;
  assert.deepEqual(theirs.theirs.map((t) => [t.slug, t.sent_you]), [[s.slug, 1]]);
  // A newsletter that stops being recommendable drops off the page.
  await as(other.owner, `select publication_more_save($1, $2)`, [other.topic, { recommendable: false }]);
  assert.deepEqual((await one<{ r: unknown[] }>(`select newsletter_recommended($1, $2) r`, [s.slug, s.address("zed")])).r, []);
  const dir = (await as<{ r: { slug: string }[] }>(s.member, `select publication_directory($1, $2) r`, [other.tag, s.topic])).r;
  assert.equal(dir.length, 0);
});

test("referrals count each friend once, never the referrer themselves, and earn each step once", async () => {
  const s = await setup();
  await as(s.owner, `select publication_referrals_save($1, true, $2)`, [s.topic, JSON.stringify([{ n: 1, reward: "Thanks" }, { n: TWO, reward: "Sticker" }])]);
  const ana = await s.signup("ana");
  await s.signup("ana", "referral", { referrer: ana.contact_id });
  const ben = await s.signup("ben", "referral", { referrer: ana.contact_id });
  await q(`update subscriptions set status = 'unsubscribed' where topic_id = $1 and contact_id = $2`, [s.topic, ben.contact_id]);
  await s.signup("ben", "referral", { referrer: ana.contact_id });
  // 204: a friend counts 7 days after joining, when the worker judges the join.
  const judge = async () => {
    await q(`update subscription_events set at = now() - interval '8 days' where topic_id = $1`, [s.topic]);
    await q(`select referral_judge(referral_due(2000))`);
  };
  await judge();
  let r = (await as<{ r: { joined: number; rewards: { step: number }[] } }>(s.member, `select publication_referrals_read($1) r`, [s.topic])).r;
  assert.equal(r.joined, 1, "Ben once; Ana never counts for herself");
  assert.deepEqual(r.rewards.map((x) => x.step), [1]);
  await s.signup("cy", "referral", { referrer: ana.contact_id });
  await judge();
  r = (await as<{ r: { joined: number; rewards: { step: number }[] } }>(s.member, `select publication_referrals_read($1) r`, [s.topic])).r;
  assert.deepEqual(r.rewards.map((x) => x.step).sort(), [1, TWO]);
  await as(s.member, `select referral_reward_given($1, $2, 1, true)`, [s.topic, ana.contact_id]);
  const code = (await one<{ c: string }>(`select referral_code_for($1, $2) c`, [s.topic, ana.contact_id])).c;
  // Eight lowercase letters or digits: "a1b2c3d4" matches, "A1B2C3D4" and "abc" don't.
  assert.match(code, /^[a-z0-9]{8}$/);
  assert.equal((await one<{ c: string }>(`select referral_code_for($1, $2) c`, [s.topic, ana.contact_id])).c, code, "one code per reader");
  assert.equal((await one<{ r: string }>(`select referral_referrer($1, $2) r`, [s.slug, code])).r, ana.contact_id);
  await refused(as(s.member, `select publication_referrals_save($1, true, '[{"n":0,"reward":"x"}]')`, [s.topic]), "Only the workspace owner");
  await refused(as(s.owner, `select publication_referrals_save($1, true, '[{"n":0,"reward":"x"}]')`, [s.topic]), "number of friends");
});

test("views, joins from a post and the app's numbers add up; the question after signup takes only its answers", async () => {
  const s = await setup();
  const ana = await s.signup("ana");
  const id = await draft(s);
  await sendTo(s, id, [s.list_id], "Numbers");
  await q(`select post_view($1)`, [id]);
  await q(`select post_view($1)`, [id]);
  await s.signup("ben", "post", { email_id: id });
  const posts = (await as<{ r: { id: string; views: number; joined: number; sent: number }[] }>(s.member, `select publication_posts($1) r`, [s.topic])).r;
  const p = posts.find((x) => x.id === id)!;
  assert.deepEqual([p.views, p.joined, p.sent], [TWO, 1, 1]);
  const home = (await as<{ r: { subscribers: number; views_30: number; steps: Record<string, boolean> } }>(s.member, `select publication_home($1) r`, [s.topic])).r;
  assert.equal(home.subscribers, TWO);
  assert.equal(home.views_30, TWO);
  assert.equal(home.steps.domain, true);
  assert.equal(home.steps.signup, true);
  const subs = (await as<{ r: { total: number; rows: { email: string; came_from: { source: string; post: string | null } }[] } }>(s.member, `select publication_subscribers($1, null, 'all', 50, 0) r`, [s.topic])).r;
  assert.equal(subs.total, TWO);
  assert.equal(subs.rows.find((r) => r.email === s.address("ben"))?.came_from.post, "Numbers");
  const one_ = (await as<{ r: { events: { kind: string }[]; sent: number } }>(s.member, `select publication_subscriber($1, $2) r`, [s.topic, ana.contact_id])).r;
  assert.equal(one_.sent, 1);
  assert.ok(one_.events.some((e) => e.kind === "joined"));
  const stats = (await as<{ r: { joined: number; views: number; series: unknown[] } }>(s.member, `select publication_stats($1, $2) r`, [s.topic, WEEK])).r;
  assert.equal(stats.joined, TWO);
  assert.equal(stats.views, TWO);
  assert.equal(stats.series.length, WEEK);

  await as(s.owner, `select publication_more_save($1, $2)`, [s.topic, { signup_question: { q: "What do you do?", options: ["Sales", "Founder"] } }]);
  const sess = await s.session(ana.contact_id);
  await refused(q(`select newsletter_answer($1, $2, 'Pilot')`, [s.slug, sess]), "Pick one");
  await q(`select newsletter_answer($1, $2, 'Founder')`, [s.slug, sess]);
  assert.equal((await as<{ r: { answer: string } }>(s.member, `select publication_subscriber($1, $2) r`, [s.topic, ana.contact_id])).r.answer, "Founder");
  await refused(as(s.owner, `select publication_more_save($1, $2)`, [s.topic, { signup_question: { q: "Q", options: ["Only one"] } }]), "2 to 8");
});

test("the team adds people to a newsletter once each, and removes them", async () => {
  const s = await setup();
  const made = await one<{ r: { ids: string[] } }>(`select contacts_upsert($1, 'import', $2) r`, [s.ws, JSON.stringify([{ email: s.address("cy"), email_clean: s.address("cy"), basis: "opt_in" }, { email: s.address("di"), email_clean: s.address("di"), basis: "opt_in" }])]);
  const ids = made.r.ids;
  assert.equal((await one<{ n: number }>(`select publication_join_many($1, $2, 'import') n`, [s.topic, ids])).n, TWO);
  assert.equal((await one<{ n: number }>(`select publication_join_many($1, $2, 'import') n`, [s.topic, ids])).n, 0, "a second time joins nobody");
  await refused(q(`select publication_join_many($1, $2, 'embed')`, [s.topic, ids]), "Unknown source");
  const other = randomUUID();
  await q(`insert into workspaces (id, name) values ($1, 'Other')`, [other]);
  const stranger = await one<{ r: { ids: string[] } }>(`select contacts_upsert($1, 'import', $2) r`, [other, JSON.stringify([{ email: "x@y.io", email_clean: "x@y.io" }])]);
  assert.equal((await one<{ n: number }>(`select publication_join_many($1, $2, 'manual') n`, [s.topic, stranger.r.ids])).n, 0, "nobody from another workspace");
  const onList = await one<{ n: number }>(`select count(*)::int n from list_members where list_id = $1 and contact_id = any($2)`, [s.list_id, ids]);
  assert.equal(onList.n, TWO, "joining puts them on the newsletter's list");
  const src = await one<{ s: string }>(`select source s from subscription_events where topic_id = $1 and contact_id = $2 and kind = 'joined'`, [s.topic, ids[0]]);
  assert.equal(src.s, "import");
  await as(s.member, `select publication_remove($1, $2)`, [s.topic, ids[0]]);
  assert.equal((await one<{ st: string }>(`select status st from subscriptions where topic_id = $1 and contact_id = $2`, [s.topic, ids[0]])).st, "unsubscribed");
  await refused(as(randomUUID(), `select publication_remove($1, $2)`, [s.topic, ids[1]]), "Newsletter not found");
});
