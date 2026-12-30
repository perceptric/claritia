// A campaign's own page on a real database (supabase/migrations/211_campaign_page.sql, docs/campaign-page-plan.md):
// the Overview's settings save only on drafts and only known keys; a rule picks exactly its people (a tag, a segment,
// a form fill, not on a list) and the send queues only them; a repeated send (a retry after a timeout) adds nobody and
// no second copy for the team; Important email reaches people without consent but never an unsubscribed address; Skip
// sending limits passes the frequency cap and quiet hours that hold back the same email without it; the email's own
// link tags win over the workspace's; a segment can't use another segment; and Recipients and the timeline count
// what happened. Messages go through the real send worker.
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
const pool = new pg.Pool({ connectionString: url, max: POOL_SIZE });
const rpc = pgRpc(pool);
after(() => pool.end());
const SECRET_LENGTH = 40;
const SECRET = "s".repeat(SECRET_LENGTH);
/** People in the workspace, the rule's three, the plain email's two and the Important email's three. */
const EVERYONE = 4;
const MATCHED = 3;
const PLAIN_READY = 2;
const HOUR_MS = 3_600_000;
const HOURS_AHEAD = 3;
const QUIET_END = 23;
const [HOUR_1, HOUR_3, HOUR_4] = [1, 3, 4];
const [OPENED_BY_1, OPENED_BY_3, CLICKED_BY_3, CLICKED_BY_4] = [1, 2, 0, 1];
const OPENED = 2;
before(() => {
  process.env.SECRETS_KEY = SECRET;
});
const TAG_LENGTH = 8;
const ROUND_MS = 5_000;
const SEND_TRIES = 3;
const HOURS_SHOWN = 49;

const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
const one = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await q(sql, p))[0] as T;

/** Runs a query as a signed-in user. */
async function as<T = Record<string, unknown>>(user: string, sql: string, p: unknown[] = []): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user]);
    await c.query(`set role authenticated`);
    return (await c.query(sql, p)).rows[0] as T;
  } finally {
    await c.query(`reset role`);
    await c.query(`select set_config('request.jwt.claim.sub', '', false)`);
    c.release();
  }
}
const failsWith = (p: Promise<unknown>, words: string) => assert.rejects(p, (e: Error) => e.message.includes(words));

let sent: Outgoing[] = [];
const sender: Sender = {
  send: async (m) => (sent.push(m), `p-${randomUUID()}`),
  batch: async (items) => (items.forEach((i) => sent.push(i.out)), items.map(() => `p-${randomUUID()}`)),
};
const job = (ws: string): Job => ({ id: randomUUID(), workspace_id: ws, kind: "send", key: ws, payload: {}, attempts: 1, max_attempts: SEND_TRIES });
const runSend = (ws: string) => send(rpc, { sender, base: "https://app.test", secret: SECRET, roundMs: ROUND_MS, sleep: async () => {} })(job(ws), new AbortController().signal);

/** A workspace ready to send, two members, and people: lee and ana (tagged vip), sam (on the Staff list), kim (no tag). */
async function setup() {
  const ws = randomUUID();
  const [owner, mate, outsider] = [randomUUID(), randomUUID(), randomUUID()];
  const tag = ws.slice(0, TAG_LENGTH);
  const dom = `w${tag}.acme.com`;
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2), ($3, $4), ($5, $6)`, [owner, `${owner}@t.io`, mate, `${mate}@t.io`, outsider, `${outsider}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'member')`, [ws, owner, mate]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'pro')`, [ws]);
  await q(`insert into sending_domains (workspace_id, domain, mail_from, tracking_host, status) values ($1, $2, $3, $4, 'verified')`, [ws, dom, `bounce.${dom}`, `t.${dom}`]);
  await q(`insert into send_settings (workspace_id, from_name, from_email, address, quiet_start, quiet_end) values ($1, 'Juniper', $2, '14 Elm St', 0, 0)`, [ws, `news@${dom}`]);
  const person = async (name: string, country = "US") =>
    (await one<{ id: string }>(`insert into contacts (workspace_id, email, email_clean, first_name, country) values ($1, $2, $2, $3, $4) returning id`, [ws, `${name}@${tag}.io`, name, country])).id;
  const [lee, ana, sam, kim] = [await person("lee"), await person("ana"), await person("sam"), await person("kim")];
  const vip = (await one<{ id: string }>(`insert into tags (workspace_id, name) values ($1, 'vip') returning id`, [ws])).id;
  await q(`insert into contact_tags (contact_id, tag_id, workspace_id) values ($1, $3, $4), ($2, $3, $4)`, [lee, ana, vip, ws]);
  const staff = (await one<{ id: string }>(`insert into lists (workspace_id, name) values ($1, 'Staff') returning id`, [ws])).id;
  await q(`insert into list_members (list_id, contact_id, workspace_id) values ($1, $2, $3)`, [staff, sam, ws]);
  const draft = async (name = "Spring") =>
    (await one<{ id: string }>(`insert into emails (workspace_id, name, kind, subject, html, text, status) values ($1, $2, 'broadcast', '', '', '', 'draft') returning id`, [ws, name])).id;
  return { ws, owner, mate, outsider, tag, lee, ana, sam, kim, vip, staff, draft };
}
type Setup = Awaited<ReturnType<typeof setup>>;

const values = (o: Record<string, unknown> = {}) => ({ subject: "Spring reset", preheader: "Early", html: '<p>Hi <a href="https://a.test/y">go</a></p>', text: "Hi", links: ["https://a.test/y"], ...o });
const doSend = async (s: Setup, email: string, o: Record<string, unknown> = {}) =>
  (await one<{ r: Record<string, unknown> }>(`select email_campaign_send($1, $2, $3, $4) r`, [s.ws, s.owner, email, values(o)])).r;
const queuedTo = async (email: string) =>
  (await q(`select to_email from email_messages where email_id = $1 order by to_email`, [email])).map((r) => (r.to_email as string).split("@")[0]);
const guard = async (email: string) =>
  (await q(`select m.to_email, email_guard(m.id) g from email_messages m where m.email_id = $1 order by m.to_email`, [email])).map((r) => [(r.to_email as string).split("@")[0], (r.g as { reason?: string } | null)?.reason ?? null]);

test("settings save only on drafts, only known keys, and only team members get a copy", async () => {
  const s = await setup();
  const d = await s.draft();
  const saved = await as<{ s: Record<string, unknown> }>(s.mate, `select email_setup_save($1, $2, $3) s`, [s.ws, d, { when: "later", day: "2027-01-05", time: "09:00" }]);
  assert.equal(saved.s.when, "later");
  const more = await as<{ s: Record<string, unknown> }>(s.mate, `select email_setup_save($1, $2, $3) s`, [s.ws, d, { cc: [s.owner], skip_limits: true }]);
  assert.deepEqual([more.s.when, more.s.skip_limits, more.s.cc], ["later", true, [s.owner]], "keys given replace theirs; the rest stay");
  await failsWith(as(s.mate, `select email_setup_save($1, $2, $3)`, [s.ws, d, { colour: "red" }]), "Unknown setting");
  await failsWith(as(s.mate, `select email_setup_save($1, $2, $3)`, [s.ws, d, { cc: [s.outsider] }]), "Only people on your team");
  await failsWith(as(s.mate, `select email_setup_save($1, $2, $3)`, [s.ws, d, { rule: { groups: [{ match: "all", conds: [{ kind: "nope" }] }] } }]), "Check the conditions");
  await failsWith(as(s.outsider, `select email_setup_save($1, $2, $3)`, [s.ws, d, { when: "now" }]), "Workspace not found");
  await q(`update emails set status = 'sent', subject = 'Sent' where id = $1`, [d]);
  await failsWith(as(s.mate, `select email_setup_save($1, $2, $3)`, [s.ws, d, { when: "now" }]), "not a draft");
});

test("a rule picks exactly its people; a retried send adds nobody and no second copy", async () => {
  const s = await setup();
  const form = (await one<{ id: string }>(`insert into forms (workspace_id, name) values ($1, 'Workshop') returning id`, [s.ws])).id;
  await q(`insert into submissions (workspace_id, form_id, form_version, contact_id, idem_key) values ($1, $2, 1, $3, 'fill-' || gen_random_uuid())`, [s.ws, form, s.kim]);
  const seg = await as<{ id: string }>(s.owner, `select audience_segment_save($1, null, 'VIPs', $2) id`, [s.ws, { groups: [{ match: "all", conds: [{ kind: "tag", op: "is", tag: s.vip }] }] }]);
  // In the VIPs segment but not lee (by tag), or filled the Workshop form; never anyone on Staff.
  const rule = {
    groups: [
      { match: "any", conds: [{ kind: "segment", op: "is", segment: seg.id }, { kind: "form", op: "did", form }] },
      { match: "all", exclude: true, conds: [{ kind: "list", op: "is", list: s.staff }] },
    ],
  };
  const preview = await as<{ p: { total: number; ready: number } }>(s.mate, `select email_campaign_preview($1, $2, null, false) p`, [s.ws, rule]);
  assert.deepEqual([preview.p.total, preview.p.ready], [MATCHED, MATCHED]);
  const d = await s.draft();
  const r = await doSend(s, d, { rule, cc: [s.mate] });
  assert.equal(r.queued, MATCHED);
  assert.deepEqual(await queuedTo(d), ["ana", "kim", "lee"]);
  const aud = await one<{ audience: Record<string, unknown> }>(`select audience from emails where id = $1`, [d]);
  assert.deepEqual(aud.audience.rule, rule, "the rule is kept with the email");
  const copies = async () => q(`select m.to_email, m.send_after from email_messages m join emails e on e.id = m.email_id where e.workspace_id = $1 and e.kind = 'test'`, [s.ws]);
  assert.equal((await copies()).length, 1, "the teammate gets one copy");
  const again = await doSend(s, d, { rule, cc: [s.mate] });
  assert.equal(again.already, true);
  assert.equal((await q(`select 1 from email_messages where email_id = $1`, [d])).length, MATCHED, "a retried send adds nobody");
  assert.equal((await copies()).length, 1, "and no second copy");
  // Everyone: the rule's key with null.
  const all = await s.draft("All");
  assert.equal((await doSend(s, all, { rule: null })).queued, EVERYONE);
});

test("the team's copy goes at the send time, not before", async () => {
  sent = [];
  const s = await setup();
  const d = await s.draft();
  const at = new Date(Date.now() + HOURS_AHEAD * HOUR_MS).toISOString();
  await doSend(s, d, { rule: null, cc: [s.mate], send_at: at });
  const copy = await one<{ send_after: Date }>(`select m.send_after from email_messages m join emails e on e.id = m.email_id where e.workspace_id = $1 and e.kind = 'test'`, [s.ws]);
  assert.equal(copy.send_after.toISOString(), at);
  await runSend(s.ws);
  assert.equal(sent.filter((m) => m.to === `${s.mate}@t.io`).length, 0, "nothing goes before the time");
});

test("Important email reaches people without consent, never an unsubscribed address", async () => {
  sent = [];
  const s = await setup();
  // kim is outside the US with no consent: no marketing email; ana unsubscribed.
  await q(`update contacts set country = 'FR' where id = $1`, [s.kim]);
  await q(`insert into suppressions (workspace_id, email_clean, reason, source) values ($1, $2, 'unsubscribed', 'email')`, [s.ws, `ana@${s.tag}.io`]);
  const plain = await as<{ p: { ready: number } }>(s.owner, `select email_campaign_preview($1, null, null, false) p`, [s.ws]);
  const important = await as<{ p: { ready: number } }>(s.owner, `select email_campaign_preview($1, null, null, true) p`, [s.ws]);
  assert.deepEqual([plain.p.ready, important.p.ready], [PLAIN_READY, MATCHED]);
  const d = await s.draft();
  await doSend(s, d, { rule: null, important: true });
  assert.deepEqual(await guard(d), [["ana", "suppressed"], ["kim", null], ["lee", null], ["sam", null]]);
  await runSend(s.ws);
  const to = sent.map((m) => m.to.split("@")[0]).sort();
  assert.deepEqual(to, ["kim", "lee", "sam"]);
  const marketing = await one<{ marketing: boolean }>(`select marketing from emails where id = $1`, [d]);
  assert.equal(marketing.marketing, false);
});

test("Skip sending limits passes the cap and quiet hours that hold the same email back without it", async () => {
  const s = await setup();
  // One marketing email a week, and quiet all day: everyone is held back.
  await q(`update send_settings set cap_count = 1, cap_days = 7, quiet_start = 0, quiet_end = $2, timezone = 'UTC' where workspace_id = $1`, [s.ws, QUIET_END]);
  const earlier = await s.draft("Earlier");
  await doSend(s, earlier, { rule: { groups: [{ match: "all", conds: [{ kind: "tag", op: "is", tag: s.vip }] }] } });
  await q(`update email_messages set status = 'sent', sent_at = now() - interval '1 day' where email_id = $1`, [earlier]);
  const held = await s.draft("Held");
  const skips = await s.draft("Skips");
  await as(s.owner, `select email_setup_save($1, $2, $3)`, [s.ws, skips, { skip_limits: true }]);
  await doSend(s, held, { rule: null });
  await doSend(s, skips, { rule: null });
  const reasons = (rows: [string, string | null][]) => Object.fromEntries(rows);
  const quietHour = (await one<{ h: number }>(`select extract(hour from now() at time zone 'UTC')::int h`)).h < QUIET_END;
  const heldBack = reasons(await guard(held));
  assert.equal(heldBack.lee, "cap", "lee had one this week");
  if (quietHour) assert.equal(heldBack.kim, "quiet");
  assert.deepEqual(await guard(skips), [["ana", null], ["kim", null], ["lee", null], ["sam", null]]);
});

test("the email's own link tags win; off turns them off", async () => {
  const s = await setup();
  const d = await s.draft("Spring sale");
  await as(s.owner, `select email_setup_save($1, $2, $3)`, [s.ws, d, { utm: { on: true, source: "news", campaign: "spring-26" } }]);
  await doSend(s, d, { rule: null });
  const tags = await one<{ t: Record<string, string> }>(`select email_link_tags(m.id) t from email_messages m where m.email_id = $1 limit 1`, [d]);
  assert.deepEqual([tags.t.source, tags.t.medium, tags.t.campaign], ["news", "email", "spring-26"]);
  const off = await s.draft("Quiet");
  await as(s.owner, `select email_setup_save($1, $2, $3)`, [s.ws, off, { utm: { on: false } }]);
  await doSend(s, off, { rule: null });
  const none = await one<{ t: unknown }>(`select email_link_tags(m.id) t from email_messages m where m.email_id = $1 limit 1`, [off]);
  assert.equal(none.t, null);
});

test("a segment can't use another segment", async () => {
  const s = await setup();
  const seg = await as<{ id: string }>(s.owner, `select audience_segment_save($1, null, 'VIPs', $2) id`, [s.ws, { groups: [{ match: "all", conds: [{ kind: "tag", op: "is", tag: s.vip }] }] }]);
  await failsWith(as(s.owner, `select audience_segment_save($1, null, 'Loop', $2)`, [s.ws, { groups: [{ match: "all", conds: [{ kind: "segment", op: "is", segment: seg.id }] }] }]), "another segment");
});

test("Recipients and the timeline count what happened; outsiders see nothing", async () => {
  const s = await setup();
  const d = await s.draft();
  await doSend(s, d, { rule: null });
  const start = (await one<{ send_at: Date }>(`select send_at from emails where id = $1`, [d])).send_at;
  await q(`update email_messages set status = 'delivered', sent_at = $2 where email_id = $1`, [d, start]);
  await q(`update email_messages set first_open_at = $2::timestamptz + interval '30 minutes' where email_id = $1 and to_email like 'lee@%'`, [d, start]);
  await q(`update email_messages set first_open_at = $2::timestamptz + interval '2 hours', first_click_at = $2::timestamptz + interval '3 hours 30 minutes' where email_id = $1 and to_email like 'ana@%'`, [d, start]);
  await q(`update email_messages set first_open_at = $2::timestamptz + interval '1 hour', bot_open = true where email_id = $1 and to_email like 'kim@%'`, [d, start]);
  await q(`update email_messages set status = 'bounced', bounced = 'hard' where email_id = $1 and to_email like 'sam@%'`, [d]);
  const all = await as<{ p: { counts: Record<string, number>; rows: { email: string; status: string }[] } }>(s.mate, `select email_campaign_people($1, $2) p`, [s.ws, d]);
  assert.deepEqual(all.p.counts, { all: EVERYONE, opened: OPENED, clicked: 1, bounced: 1, unsubscribed: 0, waiting: 0 }, "a bot's open doesn't count");
  assert.deepEqual(Object.fromEntries(all.p.rows.map((r) => [r.email.split("@")[0], r.status])), { ana: "clicked", lee: "opened", kim: "delivered", sam: "bounced" });
  const found = await as<{ p: { total: number } }>(s.mate, `select email_campaign_people($1, $2, 'opened', 'ANA') p`, [s.ws, d]);
  assert.equal(found.p.total, 1);
  const t = await as<{ t: { hours: { h: number; opened: number; clicked: number }[] } }>(s.mate, `select email_campaign_timeline($1, $2) t`, [s.ws, d]);
  assert.equal(t.t.hours.length, HOURS_SHOWN);
  const at = (h: number) => t.t.hours.find((x) => x.h === h)!;
  assert.deepEqual([at(HOUR_1).opened, at(HOUR_3).opened, at(HOUR_3).clicked, at(HOUR_4).clicked], [OPENED_BY_1, OPENED_BY_3, CLICKED_BY_3, CLICKED_BY_4]);
  await failsWith(as(s.outsider, `select email_campaign_people($1, $2)`, [s.ws, d]), "Workspace not found");
});
