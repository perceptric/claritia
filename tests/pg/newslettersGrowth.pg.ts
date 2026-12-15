// Newsletters v4 K-E on a real database (supabase/migrations/204, docs/transactional-newsletter-v4-plan.md K13 to
// K17): up to 20 recommendations, blocking ends them both ways, a recommendation join from an email subscribes once;
// a referred friend counts only after 7 days, never at a throwaway address, and each step is earned once; a held
// referrer counts nothing until the team decides; a trial reads paid posts, a tier post needs the tier; a gift is
// claimed once; a download link stops after 5 uses or 7 days; a newsletter email gets its referral and paid values;
// the welcome series' Skip if facts follow joins and plans.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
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
const PRO = 1500;
const TEAM = 4000;
const PRICE = 900;
const OFF = 25;
const PAST_WAIT = 8;
const ROUND_MS = 5_000;
const SEND_ATTEMPTS = 3;
const MONTHLY = 800;
const YEARLY = 8000;
const DAY_MS = 86_400_000;
const PERIOD_DAYS = 20;
const MAX_RECS = 20;
const USES = 5;
const TWO = 2;
const THREE = 3;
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

async function setup() {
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
  const topic = (await as<{ id: string }>(owner, `select publication_save($1, null, $2) id`, [ws, { name: `Field Notes ${tag}` }])).id;
  const pub = await one<{ slug: string; list_id: string }>(`select slug, list_id from publications where topic_id = $1`, [topic]);
  const address = (name: string) => `${name}@${tag}.io`;
  const signup = async (name: string, source = "embed", from: Record<string, unknown> = {}, slug = pub.slug) =>
    (await one<{ r: { status: string; contact_id: string } }>(`select newsletter_subscribe($1, $2, $3, $4) r`, [slug, { email: address(name), email_clean: address(name), email_class: "free", first_name: name }, source, from])).r;
  const acct = `acct_${tag}`;
  const stripe = async () => {
    await q(`insert into payment_accounts (workspace_id, stripe_account, ready) values ($1, $2, true) on conflict do nothing`, [ws, acct]);
    await as(owner, `select publication_plans_save($1, $2)`, [topic, { paid_on: true, monthly_cents: MONTHLY, yearly_cents: YEARLY }]);
  };
  return { ws, owner, member, tag, topic, ...pub, address, signup, acct, stripe };
}
type Setup = Awaited<ReturnType<typeof setup>>;

const issue = async (s: Setup, html: string, subject = "Hello") => {
  const id = (await as<{ id: string }>(s.member, `select publication_issue_new($1, '{}'::jsonb) id`, [s.topic])).id;
  await one(`select email_campaign_send($1, $2, $3, $4) r`, [s.ws, s.owner, id, { subject, preheader: "Week", html, text: subject, links: [], lists: [s.list_id], topic_id: s.topic }]);
  await q(`select post_mark_published($1, now())`, [id]);
  sent = [];
  await runSend(s.ws);
  return id;
};
const messageFor = async (email: string, contact: string) => (await one<{ id: string; vars: Record<string, string> }>(`select id, vars from email_messages where email_id = $1 and contact_id = $2`, [email, contact]));
/** Move a friend's join back past the 7 days a referral waits. */
const age = (s: Setup, contact: string, days = PAST_WAIT) => q(`update subscription_events set at = now() - make_interval(days => $3) where topic_id = $1 and contact_id = $2`, [s.topic, contact, days]);
const judgeDue = async (disposable: string[] = []) => {
  const rows = (await one<{ r: { topic_id: string; contact_id: string; referrer: string; email: string }[] }>(`select referral_due(2000) r`)).r;
  return (await one<{ n: number }>(`select referral_judge($1) n`, [JSON.stringify(rows.map((r) => ({ ...r, disposable: disposable.includes(r.email) })))])).n;
};
const counted = async (s: Setup, contact: string) => (await one<{ n: number }>(`select referral_count($1, $2) n`, [s.topic, contact])).n;
const rewards = async (s: Setup, contact: string) => (await q(`select step, kind, given_at, needs from referral_rewards where topic_id = $1 and contact_id = $2 order by step`, [s.topic, contact])) as { step: number; kind: string; given_at: Date | null; needs: string | null }[];

test("up to 20 recommendations; blocking ends them both ways and stops new ones", async () => {
  const s = await setup();
  const others = await Promise.all(Array.from({ length: MAX_RECS + 1 }, () => setup()));
  await others.slice(0, MAX_RECS).reduce((prev, o) => prev.then(() => as(s.member, `select publication_recommend($1, $2, true)`, [s.topic, o.topic])), Promise.resolve<unknown>(null));
  await refused(as(s.member, `select publication_recommend($1, $2, true)`, [s.topic, others[MAX_RECS]!.topic]), "Up to 20");
  // Recommending one already on the list again is fine at the limit.
  await as(s.member, `select publication_recommend($1, $2, true)`, [s.topic, others[0]!.topic]);
  const b = others[1]!;
  await as(b.member, `select publication_recommend($1, $2, true)`, [b.topic, s.topic]);
  await as(b.member, `select publication_block($1, $2, true)`, [b.topic, s.topic]);
  const left = await q(`select 1 from publication_recommendations where (from_topic = $1 and to_topic = $2) or (from_topic = $2 and to_topic = $1)`, [s.topic, b.topic]);
  assert.equal(left.length, 0, "both ways gone");
  await refused(as(s.member, `select publication_recommend($1, $2, true)`, [s.topic, b.topic]), "can't be recommended");
  const outsider = await setup();
  await refused(as(outsider.member, `select publication_block($1, $2, true)`, [s.topic, b.topic]), "Newsletter not found");
  await as(b.member, `select publication_block($1, $2, false)`, [b.topic, s.topic]);
  await as(s.member, `select publication_recommend($1, $2, false)`, [s.topic, others[2]!.topic]);
  await as(s.member, `select publication_recommend($1, $2, true)`, [s.topic, b.topic]);
});

test("a join from a Recommendations block subscribes the reader once, only to a newsletter still recommended", async () => {
  const s = await setup();
  const other = await setup();
  const ana = await s.signup("ana");
  await as(s.member, `select publication_recommend($1, $2, true)`, [s.topic, other.topic]);
  const id = await issue(s, "<p>Hi</p>");
  const m = await messageFor(id, ana.contact_id);
  const first = (await one<{ r: { status: string; to_slug: string } }>(`select newsletter_recjoin($1, $2) r`, [m.id, other.topic])).r;
  assert.equal(first.status, "subscribed");
  assert.equal(first.to_slug, other.slug);
  assert.equal((await one<{ r: { status: string } }>(`select newsletter_recjoin($1, $2) r`, [m.id, other.topic])).r.status, "already");
  const ev = await one<{ via_topic: string; source: string }>(`select via_topic, source from subscription_events where topic_id = $1 and kind = 'joined'`, [other.topic]);
  assert.deepEqual([ev.via_topic, ev.source], [s.topic, "recommendation"]);
  const third = await setup();
  assert.equal((await one<{ r: unknown }>(`select newsletter_recjoin($1, $2) r`, [m.id, third.topic])).r, null, "never one that isn't recommended");
  const facts = await one<{ f: { nl_source: string[] } }>(`select fields f from contacts where workspace_id = $1 and email_clean = $2`, [other.ws, s.address("ana")]);
  assert.ok(facts.f.nl_source.includes(`${other.topic}:recommendation`), "Skip if reads where the reader came from");
});

test("a referred friend counts after 7 days, never at a throwaway address or after leaving, and each step is earned once", async () => {
  const s = await setup();
  const ana = await s.signup("ana");
  await as(s.owner, `select publication_referrals_save($1, true, $2)`, [s.topic, JSON.stringify([{ n: 1, reward: "Thanks" }, { n: TWO, reward: "Sticker" }])]);
  const ben = await s.signup("ben", "referral", { referrer: ana.contact_id });
  const cy = await s.signup("cy", "referral", { referrer: ana.contact_id });
  const dee = await s.signup("dee", "referral", { referrer: ana.contact_id });
  const eve = await s.signup("eve", "referral", { referrer: ana.contact_id });
  await judgeDue();
  assert.equal(await counted(s, ana.contact_id), 0, "nothing counts before 7 days");
  assert.deepEqual(await rewards(s, ana.contact_id), []);
  await Promise.all([ben, cy, dee].map((x) => age(s, x.contact_id)));
  await q(`update subscriptions set status = 'unsubscribed' where topic_id = $1 and contact_id = $2`, [s.topic, dee.contact_id]);
  assert.equal(await judgeDue([s.address("cy")]), 1, "Ben only: Cy is a throwaway, Dee left");
  assert.equal(await counted(s, ana.contact_id), 1);
  assert.deepEqual((await rewards(s, ana.contact_id)).map((r) => r.step), [1]);
  const why = await q(`select contact_id, counted, reason from referral_joins where topic_id = $1 order by reason nulls first`, [s.topic]);
  assert.deepEqual(why.map((r) => r.reason), [null, "disposable", "left"]);
  // Judged once: running again changes nothing.
  assert.equal(await judgeDue(), 0);
  await age(s, eve.contact_id);
  assert.equal(await judgeDue(), 1);
  assert.deepEqual((await rewards(s, ana.contact_id)).map((r) => r.step), [1, TWO], "each step once");
  const notices = await one<{ n: number }>(`select count(*)::int n from jobs where workspace_id = $1 and kind = 'newsletter_notice' and key like 'reward:%'`, [s.ws]);
  assert.equal(notices.n, TWO, "one email per reward");
});

test("a held referrer counts nothing until the team says yes; blocked, never", async () => {
  const s = await setup();
  const ana = await s.signup("ana");
  const zed = await s.signup("zed");
  await as(s.owner, `select publication_referrals_save($1, true, $2)`, [s.topic, JSON.stringify([{ n: 1, reward: "Thanks" }])]);
  const ben = await s.signup("ben", "referral", { referrer: ana.contact_id });
  const cy = await s.signup("cy", "referral", { referrer: zed.contact_id });
  await age(s, ben.contact_id);
  await age(s, cy.contact_id);
  await q(`insert into referral_holds (topic_id, contact_id, workspace_id) values ($1, $2, $4), ($1, $3, $4)`, [s.topic, ana.contact_id, zed.contact_id, s.ws]);
  assert.equal(await judgeDue(), 0, "held: waits");
  await as(s.member, `select referral_hold_decide($1, $2, true)`, [s.topic, ana.contact_id]);
  await as(s.member, `select referral_hold_decide($1, $2, false)`, [s.topic, zed.contact_id]);
  assert.equal(await judgeDue(), 1);
  assert.equal(await counted(s, ana.contact_id), 1);
  assert.equal(await counted(s, zed.contact_id), 0);
  assert.equal((await one<{ reason: string }>(`select reason from referral_joins where contact_id = $1`, [cy.contact_id])).reason, "blocked");
});

test("free months as a reward: given at once to a free reader, left for the team when the reader pays on Stripe", async () => {
  const s = await setup();
  await s.stripe();
  const ana = await s.signup("ana");
  const ben = await s.signup("ben");
  await as(s.owner, `select publication_referrals_save($1, true, $2)`, [s.topic, JSON.stringify([{ n: 1, reward: "A free month", kind: "months", value: "1" }])]);
  await q(`select paid_apply($1, $2)`, [s.acct, { topic_id: s.topic, contact_id: ben.contact_id, plan: "monthly", status: "active", amount_cents: MONTHLY, stripe_subscription: "sub_b", current_period_end: new Date(Date.now() + DAY_MS * PERIOD_DAYS).toISOString() }]);
  const f1 = await s.signup("f1", "referral", { referrer: ana.contact_id });
  const f2 = await s.signup("f2", "referral", { referrer: ben.contact_id });
  await age(s, f1.contact_id);
  await age(s, f2.contact_id);
  assert.equal(await judgeDue(), TWO);
  const a = (await rewards(s, ana.contact_id))[0]!;
  assert.ok(a.given_at, "Ana's month is given");
  assert.equal((await one<{ r: number }>(`select reader_rank($1, $2) r`, [s.topic, ana.contact_id])).r, 0, "Ana reads paid now");
  const b = (await rewards(s, ben.contact_id))[0]!;
  assert.equal(b.needs, "stripe");
  assert.equal(b.given_at, null);
  const info = (await as<{ r: { months: number; subscription: string; account: string } }>(s.member, `select referral_reward_stripe($1, $2, 1) r`, [s.topic, ben.contact_id])).r;
  assert.deepEqual(info, { months: 1, subscription: "sub_b", account: s.acct });
  await as(s.member, `select referral_reward_given($1, $2, 1, true)`, [s.topic, ben.contact_id]);
  assert.equal((await rewards(s, ben.contact_id))[0]!.needs, null);
  assert.equal((await as<{ r: unknown }>(s.member, `select referral_reward_stripe($1, $2, 1) r`, [s.topic, ben.contact_id])).r, null, "given once");
});

test("a trial reads paid posts; a post for a tier needs that tier or higher; a newsletter email gets its values", async () => {
  const s = await setup();
  await s.stripe();
  const ana = await s.signup("ana");
  const ben = await s.signup("ben");
  const cy = await s.signup("cy");
  const tiers = (await as<{ r: { id: string; rank: number }[] }>(s.owner, `select publication_tiers_save($1, $2) r`, [s.topic, JSON.stringify([{ name: "Pro", monthly_cents: PRO }, { name: "Team", monthly_cents: TEAM }])])).r;
  assert.deepEqual(tiers.map((t) => t.rank), [1, TWO]);
  // Reordering keeps each tier's id and moves the ranks in one go.
  const moved = (await as<{ r: { id: string; rank: number }[] }>(s.owner, `select publication_tiers_save($1, $2) r`, [s.topic, JSON.stringify([{ id: tiers[1]!.id, name: "Team", monthly_cents: TEAM }, { id: tiers[0]!.id, name: "Pro", monthly_cents: PRO }])])).r;
  assert.deepEqual(moved.map((t) => t.id), [tiers[1]!.id, tiers[0]!.id]);
  await as(s.owner, `select publication_tiers_save($1, $2)`, [s.topic, JSON.stringify([{ id: tiers[0]!.id, name: "Pro", monthly_cents: PRO }, { id: tiers[1]!.id, name: "Team", monthly_cents: TEAM }])]);
  await refused(as(s.member, `select publication_tiers_save($1, '[]')`, [s.topic]), "Only the workspace owner");
  const end = new Date(Date.now() + DAY_MS * PERIOD_DAYS).toISOString();
  await q(`select paid_apply($1, $2)`, [s.acct, { topic_id: s.topic, contact_id: ana.contact_id, plan: "monthly", status: "trialing", amount_cents: MONTHLY, stripe_subscription: "sub_a", current_period_end: end }]);
  await q(`select paid_apply($1, $2)`, [s.acct, { topic_id: s.topic, contact_id: ben.contact_id, plan: "monthly", status: "active", amount_cents: TEAM, stripe_subscription: "sub_b", current_period_end: end, tier_id: tiers[1]!.id }]);
  const ranks = await Promise.all([ana, ben, cy].map(async (x) => (await one<{ r: number }>(`select reader_rank($1, $2) r`, [s.topic, x.contact_id])).r));
  assert.deepEqual(ranks, [0, TWO, -1]);
  const facts = await one<{ f: { nl_paid?: string[] } }>(`select fields f from contacts where id = $1`, [ana.contact_id]);
  assert.deepEqual(facts.f.nl_paid, [s.topic], "Skip if paid sees the trial");

  const id = await issue(s, '<p>{{referral_link}} {{referral_count|0}}</p><!--[if-cond {%22field%22%3A%22paid%22}]-->');
  await as(s.member, `select post_settings_save($1, $2)`, [id, { min_tier: tiers[0]!.id }]);
  const paidFor = await Promise.all([ana, ben, cy].map(async (x) => (await one<{ r: boolean }>(`select reader_paid_for($1, $2) r`, [id, x.contact_id])).r));
  assert.deepEqual(paidFor, [false, true, false], "Pro and up: Ana's base trial isn't enough");
  assert.equal((await one<{ n: boolean }>(`select nl_vars n from emails where id = $1`, [id])).n, true);
  const m = await messageFor(id, ben.contact_id);
  assert.equal(m.vars.paid, "yes");
  const code = (await one<{ c: string }>(`select referral_code_for($1, $2) c`, [s.topic, ben.contact_id])).c;
  assert.equal(m.vars.referral_path, `/n/${s.slug}/r/${code}`);
  assert.equal(m.vars.referral_count, "0");
  assert.equal((await messageFor(id, cy.contact_id)).vars.paid, "");
  assert.ok(sent.some((o) => o.html.includes(`https://app.test/n/${s.slug}/r/${code}`)), "the link is filled at send");
});

test("a gift is claimed once and gives the months; a download link stops after 5 uses or 7 days", async () => {
  const s = await setup();
  await s.stripe();
  const g = (await one<{ r: { id: string; amount_cents: number; account: string } }>(`select gift_start($1, 12, $2, $3, 'Enjoy') r`, [s.slug, "buyer@x.io", { email: s.address("kim"), email_clean: s.address("kim") }])).r;
  assert.equal(g.amount_cents, YEARLY);
  assert.equal(g.account, s.acct);
  await refused(q(`select gift_paid('acct_other', $1)`, [{ gift_id: g.id }]), "Account does not match");
  await q(`select gift_paid($1, $2)`, [s.acct, { gift_id: g.id, stripe_id: `cs_${g.id}`, amount_cents: YEARLY }]);
  await q(`select gift_paid($1, $2)`, [s.acct, { gift_id: g.id, stripe_id: `cs_${g.id}`, amount_cents: YEARLY }]);
  const gift = await one<{ token: string; to_contact: string }>(`select token, to_contact from gifts where id = $1`, [g.id]);
  assert.equal((await one<{ n: number }>(`select count(*)::int n from jobs where workspace_id = $1 and key = $2`, [s.ws, `gift:${g.id}`])).n, 1, "one claim email");
  assert.equal((await one<{ r: { status: string } }>(`select gift_claim($1) r`, [gift.token])).r.status, "ok");
  assert.equal((await one<{ r: { status: string } }>(`select gift_claim($1) r`, [gift.token])).r.status, "claimed");
  assert.equal((await one<{ r: number }>(`select reader_rank($1, $2) r`, [s.topic, gift.to_contact])).r, 0);
  assert.equal((await one<{ r: { status: string } }>(`select gift_claim('nope') r`)).r.status, "missing");

  const p = (await as<{ r: { id: string } }>(s.member, `select product_save($1, null, $2) r`, [s.topic, { name: "Field guide", price_cents: PRICE, url: "https://files.example.com/guide.pdf" }])).r;
  await q(`select product_sold($1, $2)`, [s.acct, { product_id: p.id, stripe_id: "cs_p1", amount_cents: PRICE, buyer: { email: s.address("lou"), email_clean: s.address("lou") } }]);
  await q(`select product_sold($1, $2)`, [s.acct, { product_id: p.id, stripe_id: "cs_p1", amount_cents: PRICE, buyer: { email: s.address("lou"), email_clean: s.address("lou") } }]);
  assert.equal((await one<{ n: number }>(`select count(*)::int n from product_sales where product_id = $1`, [p.id])).n, 1, "one sale per payment");
  const tok = (await one<{ payload: { token: string } }>(`select payload from jobs where workspace_id = $1 and kind = 'newsletter_notice' and payload->>'kind' = 'download'`, [s.ws])).payload.token;
  const uses = await Array.from({ length: USES + 1 }).reduce<Promise<({ url: string } | null)[]>>(
    async (prev) => [...(await prev), (await one<{ r: { url: string } | null }>(`select download_use($1) r`, [tok])).r],
    Promise.resolve([]),
  );
  assert.deepEqual(uses.map((u) => u?.url ?? null), [...Array.from({ length: USES }, () => "https://files.example.com/guide.pdf"), null]);
  const tags = await one<{ f: { tags: string[] } }>(`select fields f from contacts where workspace_id = $1 and email_clean = $2`, [s.ws, s.address("lou")]);
  assert.ok(tags.f.tags.some((t) => t.startsWith("bought:")));
  const sale = await one<{ id: string }>(`select id from product_sales where product_id = $1`, [p.id]);
  const old = (await one<{ t: string }>(`select download_link_new($1) t`, [sale.id])).t;
  await q(`update download_links set expires_at = now() - interval '1 minute' where token = $1`, [old]);
  assert.equal((await one<{ r: unknown }>(`select download_use($1) r`, [old])).r, null, "expired");
  const outsider = await setup();
  await refused(as(outsider.member, `select product_save($1, null, $2)`, [s.topic, { name: "X", url: "https://x.io" }]), "Newsletter not found");
});

test("a discount code counts once per subscription; the sponsor report shows only that sponsor", async () => {
  const s = await setup();
  await s.stripe();
  const ana = await s.signup("ana");
  const c = (await as<{ r: { id: string } }>(s.owner, `select coupon_save($1, $2) r`, [s.topic, { code: "spring25", kind: "percent", amount: OFF, months: THREE }])).r;
  await refused(as(s.owner, `select coupon_save($1, $2)`, [s.topic, { code: "SPRING25", kind: "percent", amount: OFF }]), "taken");
  assert.equal((await one<{ r: unknown }>(`select paid_coupon_for($1, 'spring25') r`, [s.slug])).r, null, "not offered before Stripe has it");
  await q(`select coupon_stripe($1, 'co_1', 'promo_1')`, [c.id]);
  assert.equal((await one<{ r: { code: string } }>(`select paid_coupon_for($1, 'spring25') r`, [s.slug])).r.code, "SPRING25");
  const v = { topic_id: s.topic, contact_id: ana.contact_id, plan: "monthly", status: "active", amount_cents: MONTHLY, stripe_subscription: "sub_a", code: "SPRING25", current_period_end: new Date(Date.now() + DAY_MS * PERIOD_DAYS).toISOString() };
  await q(`select paid_apply($1, $2)`, [s.acct, v]);
  await q(`select paid_apply($1, $2)`, [s.acct, v]);
  assert.equal((await one<{ uses: number }>(`select uses from publication_coupons where id = $1`, [c.id])).uses, 1);

  const sp = (await as<{ r: { id: string; report_token: string } }>(s.member, `select sponsor_save($1, null, $2) r`, [s.topic, { name: "Acme", url: "https://acme.example.com", line: "Tools for teams" }])).r;
  await refused(as(s.member, `select sponsor_save($1, null, $2)`, [s.topic, { name: "Bad", url: "http://nope" }]), "https link");
  const tok = (await one<{ t: string }>(`select report_token t from sponsors where id = $1`, [sp.id])).t;
  const rep = (await one<{ r: { name: string; posts: unknown[] } }>(`select sponsor_report($1) r`, [tok])).r;
  assert.equal(rep.name, "Acme");
  assert.ok(!JSON.stringify(rep).includes("@"), "no reader addresses");
  assert.equal((await one<{ r: unknown }>(`select sponsor_report('nope') r`)).r, null);
});
