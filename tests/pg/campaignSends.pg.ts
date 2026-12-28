// Campaign sends that say what will happen (supabase/migrations/256_campaign_sends.sql), through the real send worker:
// no physical address refuses in place of skipping everyone; a filter naming something deleted refuses and never
// reaches more people; Cancel and Pause take the team's copies along; an A/B test whose people are mostly skipped picks
// its winner on time; the count names those at the sending limit; and an old campaign still has its numbers.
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
/** People in the workspace. */
const EVERYONE = 4;
const HOUR_MS = 3_600_000;
const HOURS_AHEAD = 3;
before(() => {
  process.env.SECRETS_KEY = SECRET;
});
const TAG_LENGTH = 8;
const ROUND_MS = 5_000;
const SEND_TRIES = 3;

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
const rule = (cond: Record<string, unknown>, exclude = false) => ({ groups: [{ match: "all", exclude, conds: [cond] }] });
const copies = (s: Setup) =>
  q(`select m.id, m.status, m.send_after from email_messages m join emails e on e.id = m.email_id where e.workspace_id = $1 and e.kind = 'test'`, [s.ws]);
const status = async (email: string) => (await one<{ status: string }>(`select status from emails where id = $1`, [email])).status;
const later = () => new Date(Date.now() + HOURS_AHEAD * HOUR_MS).toISOString();

test("no physical address refuses and leaves the draft; a Service email needs none", async () => {
  const s = await setup();
  await q(`update send_settings set address = '  ' where workspace_id = $1`, [s.ws]);
  const d = await s.draft();
  await failsWith(doSend(s, d, { rule: null }), "Add a physical address");
  assert.equal(await status(d), "draft");
  assert.equal((await q(`select 1 from email_messages where email_id = $1`, [d])).length, 0);
  assert.equal((await as<{ o: { address: string } }>(s.mate, `select email_sender_options($1) o`, [s.ws])).o.address, "");
  await doSend(s, d, { rule: null, important: true });
  assert.equal(await status(d), "sending");
});

test("a filter that names something deleted refuses, in the count and the send, whichever way it's used", async () => {
  const s = await setup();
  const segment = (await as<{ id: string }>(s.owner, `select audience_segment_save($1, null, 'Staff people', $2) id`, [s.ws, rule({ kind: "list", op: "is", list: s.staff })])).id;
  const rules = [rule({ kind: "list", op: "is", list: s.staff }, true), rule({ kind: "list", op: "is_not", list: s.staff }), rule({ kind: "segment", op: "is", segment }, true)];
  const drafts = await Promise.all(rules.map(() => s.draft()));
  const count = (r: unknown) => as<{ p: { ready: number } }>(s.owner, `select email_campaign_preview($1, $2, null, false) p`, [s.ws, r]);
  assert.equal((await count(rules[0])).p.ready, EVERYONE - 1, "sam is on the list and left out");
  await as(s.owner, `select list_delete($1, $2)`, [s.ws, s.staff]);
  const refused = await Promise.all(
    rules.map(async (r, i) => {
      await failsWith(count(r), "deleted list");
      await failsWith(doSend(s, drafts[i]!, { rule: r }), "deleted list");
      return status(drafts[i]!);
    }),
  );
  assert.deepEqual(refused, ["draft", "draft", "draft"], "the segment built on the list too");
  await as(s.owner, `select audience_segment_delete($1, $2)`, [s.ws, segment]);
  await failsWith(count(rules[2]), "deleted segment");
  await q(`delete from tags where id = $1`, [s.vip]);
  await failsWith(count(rule({ kind: "tag", op: "is_not", tag: s.vip })), "deleted tag");
  const other = await setup();
  await failsWith(count(rule({ kind: "list", op: "is_not", list: other.staff })), "deleted list");
});

test("Pause holds the team's copy, Resume gives it its time back, and Cancel takes it away for good", async () => {
  sent = [];
  const s = await setup();
  const d = await s.draft();
  const at = later();
  await doSend(s, d, { rule: null, cc: [s.mate], send_at: at });
  const time = async () => (await one<{ t: string }>(`select m.send_after::text t from email_messages m join emails e on e.id = m.email_id where e.copy_of = $1`, [d])).t;
  const planned = await time();
  await as(s.owner, `select email_campaign_pause($1, $2, true)`, [s.ws, d]);
  assert.equal(await time(), "infinity");
  await as(s.owner, `select email_campaign_pause($1, $2, false)`, [s.ws, d]);
  assert.equal(await time(), planned);
  await as(s.owner, `select email_campaign_cancel($1, $2)`, [s.ws, d]);
  assert.equal((await copies(s)).length, 0);
  // Sent again after the cancel: one copy, not two.
  await doSend(s, d, { rule: null, cc: [s.mate] });
  await runSend(s.ws);
  assert.equal(sent.filter((m) => m.to === `${s.mate}@t.io`).length, 1);
  assert.equal(sent.length, EVERYONE + 1);
});

test("a copy that already went stays, and Cancel still works", async () => {
  const s = await setup();
  const d = await s.draft();
  await doSend(s, d, { rule: null, cc: [s.mate], send_at: later() });
  await q(`update email_messages set status = 'delivered', sent_at = now() where id = $1`, [(await copies(s))[0].id]);
  await as(s.owner, `select email_campaign_cancel($1, $2)`, [s.ws, d]);
  assert.equal(await status(d), "draft");
  assert.deepEqual((await copies(s)).map((c) => c.status), ["delivered"]);
});

test("an A/B test whose people are mostly skipped picks on time; one still waiting to go keeps waiting", async () => {
  sent = [];
  const s = await setup();
  // 100 more people, 80 of them unsubscribed.
  await q(
    `with c as (insert into contacts (workspace_id, email, email_clean, country) select $1, 'x' || i || '@' || $2 || '.io', 'x' || i || '@' || $2 || '.io', 'US' from generate_series(1, 100) i returning email_clean)
     insert into suppressions (workspace_id, email_clean, reason, source) select $1, email_clean, 'unsubscribed', 'email' from c limit 80`,
    [s.ws, s.tag],
  );
  const d = await s.draft();
  const versions = [values({ subject: "B" })];
  await doSend(s, d, { rule: null, ab: { share: 50, wait_hours: 4, by: "clicks", versions } });
  const pick = async () => {
    await q(`update emails set ab = jsonb_set(ab, '{pick_at}', to_jsonb(now() - interval '1 minute')) where id = $1`, [d]);
    return (await one<{ r: { winner?: string; waiting?: boolean; late?: boolean } }>(`select email_ab_pick($1) r`, [d])).r;
  };
  assert.equal((await pick()).waiting, true, "nothing has gone yet");
  await runSend(s.ws);
  const counts = await one<{ went: number; skipped: number }>(`select count(*) filter (where sent_at is not null)::int went, count(*) filter (where status = 'skipped')::int skipped from email_messages where email_id = $1 and variant is not null`, [d]);
  assert.ok(counts.skipped > counts.went && counts.went > 0, "more were skipped than sent");
  const picked = await pick();
  assert.deepEqual([picked.winner, picked.late], ["A", false]);
});

test("the count names those at the limit of marketing emails, and only them", async () => {
  const s = await setup();
  await q(`update send_settings set cap_count = 1, cap_days = 7 where workspace_id = $1`, [s.ws]);
  const [recent, old] = [await s.draft("Recent"), await s.draft("Old")];
  await doSend(s, recent, { rule: rule({ kind: "tag", op: "is", tag: s.vip }) });
  await q(`update email_messages set status = 'sent', sent_at = now() - interval '1 day' where email_id = $1`, [recent]);
  await doSend(s, old, { rule: rule({ kind: "list", op: "is", list: s.staff }) });
  await q(`update email_messages set status = 'sent', sent_at = now() - interval '8 days' where email_id = $1`, [old]);
  const count = async (important: boolean) => (await as<{ p: { ready: number; capped: number } }>(s.owner, `select email_campaign_preview($1, null, null, $2) p`, [s.ws, important])).p;
  const [plain, service] = [await count(false), await count(true)];
  assert.deepEqual([plain.ready, plain.capped, service.capped], [EVERYONE, 2, 0]);
});

test("the A/B test saves on the draft; anything else there is refused", async () => {
  const s = await setup();
  const d = await s.draft();
  const ab = { on: true, versions: [{ subject: "B", preheader: "", source: "" }], share: 20, wait: 4, by: "clicks" };
  const save = (v: unknown) => as<{ s: { ab: unknown } }>(s.mate, `select email_setup_save($1, $2, $3) s`, [s.ws, d, { ab: v }]);
  assert.deepEqual((await save(ab)).s.ab, ab);
  assert.equal((await save(null)).s.ab, null);
  await failsWith(save("yes"), "Check the A/B test");
});

test("past 200 campaigns, more are read on request and an old one still has its numbers", async () => {
  const s = await setup();
  const old = await s.draft("Old");
  await doSend(s, old, { rule: null });
  await q(`update email_messages set sent_at = now() - interval '90 days', status = 'delivered' where email_id = $1`, [old]);
  await q(`insert into emails (workspace_id, name, kind, subject, html, text, status) select $1, 'D' || i, 'broadcast', '', '', '', 'draft' from generate_series(1, 200) i`, [s.ws]);
  const list = (args: string) => q(`select id from email_campaigns(${args})`, [s.ws]);
  const [plain, more] = [await list("$1"), await list("$1, 400")];
  assert.deepEqual([plain.length, plain.some((r) => r.id === old), more.length], [200, false, 201]);
  const r = await as<{ r: { counts: { sent: number; status: string } } }>(s.mate, `select email_campaign_results($1, $2) r`, [s.ws, old]);
  assert.deepEqual([r.r.counts.sent, r.r.counts.status], [EVERYONE, "sent"]);
  assert.equal((await as<{ r: unknown }>(s.outsider, `select count(*)::int r from email_campaigns($1, 400)`, [s.ws])).r, 0, "an outsider reads none");
});
