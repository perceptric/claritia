// Newsletters on a real database (supabase/migrations/178 to 181, docs/newsletter-plan.md): a publication makes its
// topic, list and group; subscribers follow the list; a signup never subscribes the same person twice; with double
// opt-in nobody joins without the click; the archive shows only sent issues, hides hidden ones and carries no
// personal fields; an unsubscribed person never gets the next issue; growth counts joins, leaves and sources.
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
const ISSUE_ID_LENGTH = 8;
const SECRET = "s".repeat(40);
const ROUND_MS = 5_000;
const SEND_ATTEMPTS = 3;
const TOKEN_LENGTH = 40;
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

/** Run one call as a signed-in person. */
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

/** A workspace ready to send, with an owner, a member and a newsletter. */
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
  const signup = async (name: string, source = "embed") =>
    (await one<{ r: { status: string; token?: string; send?: boolean; contact_id: string } }>(`select newsletter_subscribe($1, $2, $3) r`, [pub.slug, { email: address(name), email_clean: address(name), email_class: "free", first_name: name }, source])).r;
  return { ws, owner, member, tag, topic, ...pub, address, signup };
}
type Setup = Awaited<ReturnType<typeof setup>>;

/** Send an issue to the publication's list, through the real send worker. */
async function sendIssue(s: Setup, subject: string) {
  const id = (await as<{ id: string }>(s.member, `select publication_issue_new($1, '{}'::jsonb) id`, [s.topic])).id;
  await one(`select email_campaign_send($1, $2, $3, $4) r`, [s.ws, s.owner, id, { subject, preheader: "This week", html: `<p>Hi {{first_name|reader}}, ${subject}</p>`, text: subject, links: [], lists: [s.list_id], topic_id: s.topic }]);
  await runSend(s.ws);
  return id;
}
const subscribed = async (s: Setup) => (await one<{ n: number }>(`select count(*)::int n from subscriptions where topic_id = $1 and status = 'subscribed'`, [s.topic])).n;
const listed = async (s: Setup) => (await one<{ n: number }>(`select count(*)::int n from list_members where list_id = $1`, [s.list_id])).n;
const prefixOf = (address: string) => address.split("@")[0];

test("a newsletter makes its topic, list and group; only the owner saves; a taken web address is refused", async () => {
  const s = await setup({ slug: undefined, description: "Notes from the field" });
  const t = await one<{ default_on: boolean }>(`select default_on from topics where id = $1`, [s.topic]);
  assert.equal(t.default_on, false, "only people who signed up get issues");
  assert.ok(s.list_id && s.group_id);
  assert.ok(s.slug.startsWith("field-notes-"), s.slug);
  const refused = async (p: Promise<unknown>, words: string) => assert.equal(await p.then(() => "", (e: Error) => e.message.includes(words) ? words : e.message), words);
  await refused(as(s.member, `select publication_save($1, $2, '{"description":"x"}')`, [s.ws, s.topic]), "Only the workspace owner");
  const other = await setup();
  await refused(as(other.owner, `select publication_save($1, $2, $3)`, [other.ws, other.topic, { slug: s.slug }]), "That web address is taken");
  await refused(as(other.owner, `select publication_save($1, $2, $3)`, [other.ws, other.topic, { slug: "Bad Slug" }]), "lowercase letters");
  const ov = (await as<{ o: { slug: string; subscribers: number; drafts: number }[] }>(s.member, `select publications_overview($1) o`, [s.ws])).o;
  assert.equal(ov.length, 1);
  assert.equal(ov[0]!.slug, s.slug);
  // A member starts an issue: a draft on the topic, in the newsletter's group.
  const draft = (await as<{ id: string }>(s.member, `select publication_issue_new($1, '{}'::jsonb) id`, [s.topic])).id;
  const e = await one<{ topic_id: string; group_id: string; status: string; kind: string }>(`select topic_id, group_id, status, kind from emails where id = $1`, [draft]);
  assert.deepEqual(e, { topic_id: s.topic, group_id: s.group_id, status: "draft", kind: "broadcast" });
});

test("a signup never subscribes the same person twice, even two at once; the list follows subscribe and unsubscribe", async () => {
  const s = await setup();
  const [a, b] = await Promise.all([s.signup("ana"), s.signup("ana")]);
  assert.deepEqual([a.status, b.status].sort(), ["already", "subscribed"]);
  assert.equal(a.contact_id, b.contact_id, "one contact");
  assert.equal((await s.signup("ana")).status, "already");
  assert.equal(await subscribed(s), 1);
  assert.equal((await one<{ n: number }>(`select count(*)::int n from subscription_events where topic_id = $1 and kind = 'joined'`, [s.topic])).n, 1);
  assert.equal(await listed(s), 1);
  await q(`update subscriptions set status = 'unsubscribed', at = now() where topic_id = $1 and contact_id = $2`, [s.topic, a.contact_id]);
  assert.equal(await listed(s), 0, "leaving the topic leaves the list");
  assert.equal((await s.signup("ana")).status, "subscribed", "signing up again brings them back");
  assert.equal(await listed(s), 1);
});

test("with double opt-in on, nobody joins without clicking; one confirm email a day; a second click changes nothing", async () => {
  const s = await setup({ double_opt_in: true });
  const first = await s.signup("ben");
  assert.equal(first.status, "pending");
  assert.equal(first.send, true);
  assert.equal(await subscribed(s), 0, "not subscribed before the click");
  assert.equal(await listed(s), 0);
  const again = await s.signup("ben");
  assert.equal(again.token, first.token);
  assert.equal(again.send, false, "a second signup inside the day sends no second email");
  const read = (await one<{ r: { confirmed: boolean; expired: boolean } }>(`select newsletter_pending_read($1) r`, [first.token])).r;
  assert.deepEqual([read.confirmed, read.expired], [false, false]);
  assert.equal(await subscribed(s), 0, "reading the confirm page (a mail scanner's GET) subscribes nobody");
  const mail = (await one<{ id: string }>(`select newsletter_confirm_send($1, 'Confirm', '<p>Confirm</p>', 'Confirm') id`, [first.token])).id;
  assert.equal((await one<{ n: number }>(`select count(*)::int n from email_messages where email_id = $1`, [mail])).n, 1);
  assert.equal((await one<{ r: { ok: boolean } }>(`select newsletter_confirm($1) r`, [first.token])).r.ok, true);
  assert.equal(await subscribed(s), 1);
  assert.equal((await one<{ r: { ok: boolean } }>(`select newsletter_confirm($1) r`, [first.token])).r.ok, true);
  assert.equal((await one<{ n: number }>(`select count(*)::int n from subscription_events where topic_id = $1`, [s.topic])).n, 1, "confirmed once");
  assert.equal((await one<{ r: { ok: boolean } }>(`select newsletter_confirm($1) r`, ["0".repeat(TOKEN_LENGTH)])).r.ok, false);
  // An old token no longer works.
  const late = await s.signup("cy");
  await q(`update newsletter_pending set created_at = now() - interval '8 days' where token = $1`, [late.token]);
  assert.equal((await one<{ r: { ok: boolean } }>(`select newsletter_confirm($1) r`, [late.token])).r.ok, false);
  assert.equal(await subscribed(s), 1);
});

test("an unsubscribed person never gets the next issue; the archive shows only sent issues, with no personal fields", async () => {
  sent = [];
  const s = await setup();
  const ana = await s.signup("ana");
  await s.signup("ben");
  // Someone in the list by hand who never subscribed: the topic is off by default, so they get nothing.
  const stray = (await one<{ id: string }>(`insert into contacts (workspace_id, email, email_clean, country) values ($1, $2, $2, 'US') returning id`, [s.ws, s.address("stray")])).id;
  await q(`insert into list_members (list_id, contact_id, workspace_id) values ($1, $2, $3)`, [s.list_id, stray, s.ws]);
  const one1 = await sendIssue(s, "Issue one");
  assert.deepEqual(sent.map((m) => prefixOf(m.to)).sort(), ["ana", "ben"]);
  await q(`update subscriptions set status = 'unsubscribed', at = now() where topic_id = $1 and contact_id = $2`, [s.topic, ana.contact_id]);
  sent = [];
  const two = await sendIssue(s, "Issue two");
  assert.deepEqual(sent.map((m) => prefixOf(m.to)), ["ben"], "ana unsubscribed and gets nothing");
  const draft = (await as<{ id: string }>(s.member, `select publication_issue_new($1, '{}'::jsonb) id`, [s.topic])).id;

  const home = (await one<{ r: { issues: { id: string }[] } }>(`select newsletter_public($1) r`, [s.slug])).r;
  assert.deepEqual(home.issues.map((i) => i.id), [two, one1], "newest first, no drafts");
  const short = (id: string) => id.slice(0, ISSUE_ID_LENGTH);
  assert.equal((await one<{ r: unknown }>(`select newsletter_issue_public($1, $2) r`, [s.slug, short(draft)])).r, null, "a draft has no page");
  const page = (await one<{ r: { issue: { html: string; subject: string } } }>(`select newsletter_issue_public($1, $2) r`, [s.slug, short(one1)])).r;
  assert.equal(page.issue.subject, "Issue one");
  const all = JSON.stringify({ home, page });
  ["ana", "ben", "stray"].forEach((name) => assert.ok(!all.includes(s.address(name)), `no address of ${name}`));
  assert.ok(page.issue.html.includes("{{first_name|reader}}"), "the issue as written, never one person's copy");
  assert.deepEqual(Object.keys(page.issue).sort(), ["address", "at", "comments", "comments_mode", "html", "id", "likes", "preheader", "subject", "web_read"]);

  // Hidden: gone from the list and its page; archive off: nothing at all.
  await as(s.member, `select newsletter_issue_hide($1, true)`, [one1]);
  assert.equal((await one<{ r: unknown }>(`select newsletter_issue_public($1, $2) r`, [s.slug, short(one1)])).r, null);
  assert.deepEqual((await one<{ r: { issues: { id: string }[] } }>(`select newsletter_public($1) r`, [s.slug])).r.issues.map((i) => i.id), [two]);
  await as(s.owner, `select publication_save($1, $2, '{"archive_on":false}')`, [s.ws, s.topic]);
  assert.equal((await one<{ r: unknown }>(`select newsletter_public($1) r`, [s.slug])).r, null);
  assert.equal((await one<{ r: unknown }>(`select newsletter_issue_public($1, $2) r`, [s.slug, short(two)])).r, null);
  assert.equal((await one<{ r: unknown }>(`select newsletter_issue_public($1, $2) r`, [s.slug, "'; drop"])).r, null);
  // Nobody signed out can read it straight from the database.
  const c = await pool.connect();
  try {
    await c.query(`set role anon`);
    const denied = await c.query(`select newsletter_public($1)`, [s.slug]).then(() => "", (e: Error) => e.message);
    assert.ok(denied.includes("permission denied"), denied);
  } finally {
    await c.query(`reset role`);
    c.release();
  }
});

test("growth counts joins by source, leaves, and each issue's numbers; the series ends at today's count", async () => {
  sent = [];
  const s = await setup();
  await s.signup("ana", "archive");
  await s.signup("ben", "embed");
  const cy = await s.signup("cy", "api");
  const issue = await sendIssue(s, "Issue one");
  await q(`update email_messages set first_open_at = now() where email_id = $1 and to_email = $2`, [issue, s.address("ana")]);
  await q(`update subscriptions set status = 'unsubscribed', at = now() where topic_id = $1 and contact_id = $2`, [s.topic, cy.contact_id]);
  const g = (await as<{ g: { subscribers: number; gained: number; lost: number; series: { n: number }[]; sources: { source: string; n: number }[]; issues: { id: string; sent: number; opened: number; lost: number }[] } }>(s.member, `select publication_growth($1, 30) g`, [s.topic])).g;
  const STAYED = 2;
  const JOINED = 3;
  assert.equal(g.subscribers, STAYED);
  assert.deepEqual([g.gained, g.lost], [JOINED, 1]);
  assert.equal(g.series.at(-1)!.n, STAYED);
  assert.equal(g.series[0]!.n, 0);
  assert.deepEqual(g.sources.map((x) => x.source).sort(), ["api", "archive", "embed"]);
  assert.deepEqual(g.issues.map((i) => [i.id, i.sent, i.opened, i.lost]), [[issue, JOINED, 1, 1]]);
  const stranger = randomUUID();
  const no = await as(stranger, `select publication_growth($1, 30)`, [s.topic]).then(() => "", (e: Error) => e.message);
  assert.equal(no, "Newsletter not found");
});

// v2 (182 to 184, docs/newsletter-v2-plan.md).
const msgOf = async (email: string, to: string) => (await one<{ id: string }>(`select id from email_messages where email_id = $1 and to_email = $2`, [email, to])).id;
const refusal = async (p: Promise<unknown>) => p.then(() => "", (e: Error) => e.message);
const THREE_DAYS_AGO = "now() - interval '4 days'";

test("send to people who didn't open: never someone who opened, clicked, unsubscribed or bounced; a bot open isn't an open; once per issue", async () => {
  sent = [];
  const s = await setup();
  const names = ["ana", "ben", "cy", "dee", "eve", "fay"];
  for (const name of names) await s.signup(name);
  const issue = await sendIssue(s, "Issue one");
  const ana = await msgOf(issue, s.address("ana"));
  const ben = await msgOf(issue, s.address("ben"));
  const cy = await msgOf(issue, s.address("cy"));
  const dee = await msgOf(issue, s.address("dee"));
  const eve = await msgOf(issue, s.address("eve"));
  await one(`select email_open($1, false)`, [ana]);
  await one(`select email_open($1, true)`, [ben]);
  await q(`update email_messages set first_click_at = now() where id = $1`, [cy]);
  await q(`update email_messages set unsubscribed_at = now() where id = $1`, [dee]);
  await q(`update email_messages set bounced = 'hard' where id = $1`, [eve]);
  const r = (await as<{ r: { counts: { opened: number; bot_opened: number }; nonopeners: number } }>(s.member, `select newsletter_issue_report($1) r`, [issue])).r;
  assert.deepEqual([r.counts.opened, r.counts.bot_opened], [1, 1], "the bot open is counted apart");
  assert.equal(r.nonopeners, 2, "ben (bot only) and fay");
  // A person's open after the bot's turns ben into an opener.
  await one(`select email_open($1, false)`, [ben]);
  assert.equal((await as<{ r: { nonopeners: number } }>(s.member, `select newsletter_issue_report($1) r`, [issue])).r.nonopeners, 1);
  await one(`select email_open($1, true)`, [ana]);
  assert.equal((await one<{ b: boolean }>(`select bot_open b from email_messages where id = $1`, [ana])).b, false, "a later bot open never undoes a person's");

  assert.match(await refusal(as(s.member, `select newsletter_issue_resend($1, 'Again')`, [issue])), /Wait 3 days/);
  await q(`update email_messages set sent_at = ${THREE_DAYS_AGO} where email_id = $1`, [issue]);
  const made = (await as<{ r: { id: string; list_id: string; people: number } }>(s.member, `select newsletter_issue_resend($1, 'In case you missed it') r`, [issue])).r;
  assert.equal(made.people, 1);
  const people = await q(`select c.email from list_members l join contacts c on c.id = l.contact_id where l.list_id = $1`, [made.list_id]);
  assert.deepEqual(people.map((x) => prefixOf(x.email as string)), ["fay"]);
  const draft = await one<{ subject: string; status: string; archive_hidden: boolean; topic_id: string; resend_list: string }>(`select subject, status, archive_hidden, topic_id, resend_list from emails where id = $1`, [made.id]);
  assert.deepEqual(draft, { subject: "In case you missed it", status: "draft", archive_hidden: true, topic_id: s.topic, resend_list: made.list_id });
  assert.match(await refusal(as(s.member, `select newsletter_issue_resend($1, 'Twice')`, [issue])), /already resent/);
  assert.equal(await refusal(as(randomUUID(), `select newsletter_issue_report($1)`, [issue])), "Issue not found");
});

test("the confirm email goes again once, only to people waiting 1 to 7 days", async () => {
  const s = await setup({ double_opt_in: true });
  const fresh = await s.signup("ana");
  const waiting = await s.signup("ben");
  const old = await s.signup("cy");
  const done = await s.signup("dee");
  await q(`update newsletter_pending set created_at = now() - interval '2 days' where token = any($1)`, [[waiting.token, done.token]]);
  await q(`update newsletter_pending set created_at = now() - interval '8 days' where token = $1`, [old.token]);
  await one(`select newsletter_confirm($1)`, [done.token]);
  const ov = (await as<{ o: { unconfirmed: number; can_resend: number }[] }>(s.member, `select publications_overview($1) o`, [s.ws])).o[0]!;
  assert.deepEqual([ov.unconfirmed, ov.can_resend], [2, 1], "ana and ben wait; only ben can be resent");
  const first = (await one<{ r: { tokens: string[] } }>(`select newsletter_resend($1) r`, [s.topic])).r;
  assert.deepEqual(first.tokens, [waiting.token]);
  assert.ok(fresh.token);
  assert.deepEqual((await one<{ r: { tokens: string[] } }>(`select newsletter_resend($1) r`, [s.topic])).r.tokens, [], "never twice");
  assert.equal((await as<{ ok: boolean }>(s.member, `select newsletter_can_resend($1) ok`, [s.topic])).ok, true);
  assert.equal((await as<{ ok: boolean }>(randomUUID(), `select newsletter_can_resend($1) ok`, [s.topic])).ok, false);
});

test("the preference page: off leaves one newsletter, everything leaves all, on comes back; reading changes nothing", async () => {
  sent = [];
  const s = await setup();
  const other = (await as<{ id: string }>(s.owner, `select publication_save($1, null, $2) id`, [s.ws, { name: `Second ${s.tag}` }])).id;
  const hidden = (await as<{ id: string }>(s.owner, `select publication_save($1, null, $2) id`, [s.ws, { name: `Private ${s.tag}`, on_preferences: false }])).id;
  const ana = await s.signup("ana");
  await one(`select newsletter_join($1, $2, 'embed')`, [other, ana.contact_id]);
  await one(`select newsletter_join($1, $2, 'embed')`, [hidden, ana.contact_id]);
  const issue = await sendIssue(s, "Issue one");
  const msg = await msgOf(issue, s.address("ana"));
  const before = await q(`select topic_id, status from subscriptions where contact_id = $1 order by topic_id`, [ana.contact_id]);
  const page = (await one<{ r: { newsletters: { id: string; on: boolean }[]; email: string } }>(`select preferences_read($1) r`, [msg])).r;
  assert.deepEqual(page.newsletters.map((n) => n.id).sort(), [s.topic, other].sort(), "the private one isn't listed");
  assert.ok(page.newsletters.every((n) => n.on));
  assert.ok(!page.email.includes("ana@"), "the address is partly hidden");
  assert.deepEqual(await q(`select topic_id, status from subscriptions where contact_id = $1 order by topic_id`, [ana.contact_id]), before, "reading changes nothing");

  await one(`select preferences_save($1, $2::uuid[], false)`, [msg, [other]]);
  const status = async (t: string) => (await one<{ status: string }>(`select status from subscriptions where contact_id = $1 and topic_id = $2`, [ana.contact_id, t])).status;
  assert.deepEqual([await status(s.topic), await status(other), await status(hidden)], ["unsubscribed", "subscribed", "subscribed"]);
  assert.equal(await listed(s), 0, "off the newsletter's list too");

  await one(`select preferences_save($1, '{}'::uuid[], true)`, [msg]);
  assert.deepEqual([await status(other), await status(hidden)], ["unsubscribed", "unsubscribed"]);
  assert.equal((await one<{ n: number }>(`select count(*)::int n from suppressions where workspace_id = $1 and reason = 'unsubscribed'`, [s.ws])).n, 1);
  await one(`select preferences_save($1, $2::uuid[], false)`, [msg, [s.topic]]);
  assert.equal(await status(s.topic), "subscribed");
  assert.equal((await one<{ n: number }>(`select count(*)::int n from suppressions where workspace_id = $1`, [s.ws])).n, 0, "asking again lifts the unsubscribe");
  assert.equal((await one<{ r: unknown }>(`select preferences_read($1) r`, [randomUUID()])).r, null);
});

test("activity: filters, a deleted person shows no address, members only; settings: after signup and noindex", async () => {
  sent = [];
  const s = await setup();
  await s.signup("ana");
  const ben = await s.signup("ben");
  const issue = await sendIssue(s, "Issue one");
  await one(`select email_open($1, false)`, [await msgOf(issue, s.address("ana"))]);
  await one(`select email_open($1, true)`, [await msgOf(issue, s.address("ben"))]);
  await q(`update contacts set deleted_at = now() where id = $1`, [ben.contact_id]);
  const all = (await as<{ a: { total: number; rows: { kind: string; email: string | null; bot: boolean }[] } }>(s.member, `select newsletter_issue_activity($1) a`, [issue])).a;
  const opens = all.rows.filter((r) => r.kind === "opened");
  assert.equal(opens.length, 2);
  assert.deepEqual(opens.find((r) => !r.bot)?.email?.split("@")[0], "ana");
  assert.equal(opens.find((r) => r.bot)?.email, null, "the deleted person shows no address");
  const found = (await as<{ a: { total: number } }>(s.member, `select newsletter_issue_activity($1, 'opened', null, 'ana') a`, [issue])).a;
  assert.equal(found.total, 1);
  assert.equal(await refusal(as(randomUUID(), `select newsletter_issue_activity($1)`, [issue])), "Issue not found");

  assert.match(await refusal(as(s.owner, `select publication_save($1, $2, $3)`, [s.ws, s.topic, { after_signup: { kind: "redirect", url: "http://x.io" } }])), /https/);
  await as(s.owner, `select publication_save($1, $2, $3)`, [s.ws, s.topic, { noindex: true, rss_on: false, after_signup: { kind: "redirect", url: "https://acme.com/thanks" }, confirm_subject: "Say yes" }]);
  const info = (await one<{ r: { after_signup: { kind: string; url: string }; confirm_subject: string } }>(`select newsletter_signup_info($1) r`, [s.slug])).r;
  assert.deepEqual([info.after_signup, info.confirm_subject], [{ kind: "redirect", url: "https://acme.com/thanks" }, "Say yes"]);
  const home = (await one<{ r: { noindex: boolean; rss_on: boolean } }>(`select newsletter_public($1) r`, [s.slug])).r;
  assert.deepEqual([home.noindex, home.rss_on], [true, false]);
});

test("a test goes to up to 5 addresses, members only", async () => {
  const s = await setup();
  const values = { kind: "test", name: "Test", subject: "[Test] Hi", preheader: "", html: "<p>Hi</p>", text: "Hi", links: [], marketing: true };
  const to = ["a", "b", "c"].map((x) => s.address(x));
  assert.equal((await one<{ k: number }>(`select email_test_send_to($1, $2, $3, $4) k`, [s.ws, s.member, values, to])).k, to.length);
  const six = ["a", "b", "c", "d", "e", "f"].map((x) => s.address(x));
  assert.match(await refusal(one(`select email_test_send_to($1, $2, $3, $4)`, [s.ws, s.member, values, six])), /1 to 5/);
  assert.match(await refusal(one(`select email_test_send_to($1, $2, $3, $4)`, [s.ws, randomUUID(), values, to])), /Only members/);
  assert.match(await refusal(one(`select email_test_send_to($1, $2, $3, $4)`, [s.ws, s.member, values, ["nope"]])), /Check the address/);
});
