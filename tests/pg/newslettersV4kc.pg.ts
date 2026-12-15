// Newsletters v4 stage K-C on a real database (supabase/migrations/207_post_tests_zones.sql, docs/v4-kc.md), through
// the real send worker and job handlers:
//   time zones: a send split by zone reaches each reader once, even when a reader's zone changes after scheduling; a
//     zone slot that fails is retried and never doubles; zones come from bookings, form fills and countries;
//   A/B: the winner goes only to readers who got no test version; machine opens don't pick the winner; Stop test sends
//     to the rest once; plan limits; version B of a content test stays off the lists;
//   resend: once per post, counted again at send time, refused for web-only posts, up to 14 days ahead.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import pg from "pg";
import type { Outgoing } from "../../src/lib/email/provider.ts";
import type { Job, Rpc } from "../../src/lib/jobs.ts";
import { wallToInstant } from "../../src/lib/newsletters/postTest.ts";
import { send, type Sender } from "../../worker-intel/jobs/email.ts";
import { abPick } from "../../worker-intel/jobs/abPick.ts";
import { postResend, sendSlot } from "../../worker-intel/jobs/postSend.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_SIZE = 6;
const TAG_LENGTH = 8;
const SECRET_LENGTH = 40;
const SECRET = "s".repeat(SECRET_LENGTH);
const ROUND_MS = 5_000;
const ATTEMPTS = 3;
const DAY_MS = 86_400_000;
const AHEAD_DAYS = 10;
const MS_PER_MIN = 60_000;
const READERS = 40;
const PER_TWO = 6; // 15% of 40
const PER_MORE = 4; // 10% of 40
const B_OPENS = 3;
const BOT_OPENS = 5;
const FEW = 5;
const TOKYO = 540;
const TWO = 2;
const THREE = 3;
const FIVE = 5;
const RESEND_PEOPLE = 4;
const LATER_PEOPLE = 3;
const TOO_FAR_DAYS = 15;
const HALF_HOUR = 30;
const HOUR = 60;
const FOUR_HOURS = 240;
const ODD_MINUTES = 45;
const DATE_LENGTH = 10;
const WALL_LENGTH = 16;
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
const job = (ws: string, kind: string, payload: Record<string, unknown> = {}): Job => ({ id: randomUUID(), workspace_id: ws, kind, key: ws, payload, attempts: 1, max_attempts: ATTEMPTS });
const signal = () => new AbortController().signal;
const runSend = (ws: string) => send(rpc, { sender, base: "https://app.test", secret: SECRET, roundMs: ROUND_MS, sleep: async () => {} })(job(ws, "send"), signal());
const runSlot = (ws: string, email: string, offset: number, r: Rpc = rpc) => sendSlot(r)(job(ws, "send_slot", { email, offset }), signal());
const runPick = (ws: string, email: string) => abPick(rpc)(job(ws, "ab_pick", { email }), signal());
const runResend = (ws: string, email: string) => postResend(rpc)(job(ws, "post_resend", { email }), signal());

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
  await q(`insert into send_settings (workspace_id, from_name, from_email, address, quiet_start, quiet_end, timezone) values ($1, 'Juniper', $2, '14 Elm St', 0, 0, 'Europe/London')`, [ws, `news@${dom}`]);
  const topic = (await as<{ id: string }>(owner, `select publication_save($1, null, $2) id`, [ws, { name: `Field Notes ${tag}` }])).id;
  const pub = await one<{ slug: string; list_id: string }>(`select slug, list_id from publications where topic_id = $1`, [topic]);
  const address = (name: string) => `${name}@${tag}.io`;
  const signup = async (name: string) =>
    (await one<{ r: { contact_id: string } }>(`select newsletter_subscribe($1, $2, 'embed', '{}'::jsonb) r`, [pub.slug, { email: address(name), email_clean: address(name), email_class: "free", first_name: name }])).r.contact_id;
  const mine = () => sent.filter((m) => m.to.endsWith(`@${tag}.io`));
  return { ws, owner, member, tag, topic, ...pub, address, signup, mine };
}
type Setup = Awaited<ReturnType<typeof setup>>;

/** Runs `fn` on each item, one after another. */
const inOrder = <T>(items: T[], fn: (t: T) => Promise<unknown>) => items.reduce<Promise<unknown>>((p, t) => p.then(() => fn(t)), Promise.resolve());
const draft = async (s: Setup) => (await as<{ id: string }>(s.member, `select publication_issue_new($1, '{}'::jsonb) id`, [s.topic])).id;
const many = (s: Setup, n: number) => inOrder(Array.from({ length: n }, (_, i) => `r${i}`), s.signup);
const values = (s: Setup, o: Record<string, unknown> = {}) => ({
  subject: "Spring notes",
  preheader: "Week 1",
  html: '<p>A <a href="https://a.test/y">go</a></p>',
  text: "A",
  links: ["https://a.test/y"],
  lists: [s.list_id],
  topic_id: s.topic,
  ...o,
});
const postSend = async (s: Setup, id: string, o: Record<string, unknown> = {}) => (await one<{ r: Record<string, unknown> }>(`select post_send($1, $2, $3, $4) r`, [s.ws, s.owner, id, values(s, o)])).r;
const subjectTest = (titles: string[], minutes = HALF_HOUR) => ({ kind: "subject", minutes, versions: titles.map((t) => ({ subject: t, html: "<p>A</p>", text: "A", links: [] })) });
const perReader = (s: Setup) =>
  s.mine().reduce<Record<string, number>>((acc, m) => ({ ...acc, [m.to]: (acc[m.to] ?? 0) + 1 }), {});
const count = async (sql: string, p: unknown[]) => (await one<{ n: number }>(sql, p)).n;

// Time zones ---------------------------------------------------------------------------------------------------------

const wall = () => `${new Date(Date.now() + AHEAD_DAYS * DAY_MS).toISOString().slice(0, DATE_LENGTH)}T09:00`;
/** Minutes east of UTC that a zone is at that wall time. */
const offsetAt = (w: string, zone: string) => Math.round((Date.parse(`${w}:00Z`) - wallToInstant(w, zone)) / MS_PER_MIN);

test("a send split by zone reaches each reader once, even when a reader's zone changes after scheduling", async () => {
  sent = [];
  const s = await setup();
  const [ana, ben, cy, , eve, fay] = [await s.signup("ana"), await s.signup("ben"), await s.signup("cy"), await s.signup("dee"), await s.signup("eve"), await s.signup("fay")];
  await q(`select contact_zone_set($1, 'Asia/Tokyo'), contact_zone_set($2, 'America/New_York'), contact_zone_set($3, 'Asia/Kathmandu')`, [ana, ben, eve]);
  await q(`update contacts set country = 'FR' where id = $1`, [cy]);
  await q(`update contacts set timezone = 'Mars/Base' where id = $1`, [fay]); // an import's bad zone: the newsletter's
  const w = wall();
  const id = await draft(s);
  const r = await postSend(s, id, { local_time: w });
  const zones: Record<string, string> = { ana: "Asia/Tokyo", ben: "America/New_York", cy: "Europe/Paris", dee: "Europe/London", eve: "Asia/Kathmandu", fay: "Europe/London" };
  const msgs = await q(`select to_email, send_after, utc_offset_min, ab_hold from email_messages where email_id = $1`, [id]);
  assert.equal(msgs.length, Object.keys(zones).length);
  msgs.forEach((m) => {
    const zone = zones[(m.to_email as string).split("@")[0]!]!;
    assert.equal((m.send_after as Date).getTime(), wallToInstant(w, zone), `${m.to_email} goes at 9:00 in ${zone}`);
    assert.equal(m.utc_offset_min, offsetAt(w, zone));
    assert.equal(m.ab_hold, true, "held for its slot");
  });
  const slots = await q(`select utc_offset_min, at, people, status from email_send_slots where email_id = $1 order by at`, [id]);
  assert.equal(slots.length, new Set(Object.values(zones).map((z) => offsetAt(w, z))).size);
  assert.equal(r.slots, slots.length);
  assert.equal(new Date(r.send_at as string).getTime(), (slots[0]!.at as Date).getTime(), "the post goes out at its first slot");
  assert.equal((await one<{ status: string }>(`select status from emails where id = $1`, [id])).status, "scheduled");

  // Nothing goes before its slot.
  await runSend(s.ws);
  assert.equal(s.mine().length, 0);
  // Tokyo's slot comes: only Ana gets it. Then Ben moves to Tokyo: his message keeps its New York time.
  await q(`update email_send_slots set at = now() - interval '1 minute' where email_id = $1 and utc_offset_min = $2`, [id, TOKYO]);
  await runSlot(s.ws, id, TOKYO);
  await runSend(s.ws);
  assert.deepEqual(Object.keys(perReader(s)), [s.address("ana")]);
  await q(`select contact_zone_set($1, 'Asia/Tokyo')`, [ben]);
  await runSlot(s.ws, id, TOKYO);
  await runSend(s.ws);
  assert.deepEqual(Object.keys(perReader(s)), [s.address("ana")], "a zone change after scheduling sends nothing new");
  // Every slot comes, twice over: each reader gets it once.
  await q(`update email_send_slots set at = now() - interval '1 minute' where email_id = $1`, [id]);
  const everySlot = () => inOrder(slots, (sl) => runSlot(s.ws, id, sl.utc_offset_min as number)).then(() => runSend(s.ws));
  await everySlot();
  await everySlot();
  const got = perReader(s);
  assert.equal(Object.keys(got).length, Object.keys(zones).length);
  assert.ok(Object.values(got).every((x) => x === 1), "each reader once");
  assert.equal(await count(`select count(*)::int n from email_send_slots where email_id = $1 and status = 'sent'`, [id]), slots.length);
});

test("a zone slot that fails is retried and never doubles", async () => {
  sent = [];
  const s = await setup();
  await many(s, FIVE);
  const id = await draft(s);
  await postSend(s, id, { local_time: wall() });
  const slot = await one<{ utc_offset_min: number; people: number }>(`select utc_offset_min, people from email_send_slots where email_id = $1`, [id]);
  await q(`update email_send_slots set at = now() - interval '1 minute' where email_id = $1`, [id]);
  // The first try dies before the database answers; the retry goes through.
  let calls = 0;
  const flaky: Rpc = async (fn, args) => {
    calls += 1;
    if (calls === 1) throw new Error("connection reset");
    return rpc(fn, args);
  };
  await assert.rejects(runSlot(s.ws, id, slot.utc_offset_min, flaky));
  await runSlot(s.ws, id, slot.utc_offset_min, flaky);
  // Two more runs at once (a lease that ran out while the first was still going) release nothing more.
  const again = await Promise.all([
    one<{ r: { released?: number; done?: boolean } }>(`select post_slot_go($1, $2) r`, [id, slot.utc_offset_min]),
    one<{ r: { released?: number; done?: boolean } }>(`select post_slot_go($1, $2) r`, [id, slot.utc_offset_min]),
  ]);
  assert.ok(again.every((a) => a.r.done), "a slot that went does nothing");
  await runSend(s.ws);
  await runSend(s.ws);
  const got = perReader(s);
  assert.equal(Object.keys(got).length, slot.people);
  assert.ok(Object.values(got).every((x) => x === 1));
  // Unscheduled, then scheduled again: the old slot's job finds nothing to do.
  const later = await draft(s);
  await postSend(s, later, { local_time: wall() });
  await as(s.member, `select email_campaign_cancel($1, $2)`, [s.ws, later]);
  const off = (await one<{ utc_offset_min: number }>(`select utc_offset_min from email_send_slots where email_id = $1`, [later])).utc_offset_min;
  await q(`update email_send_slots set at = now() - interval '1 minute' where email_id = $1`, [later]);
  assert.deepEqual((await one<{ r: unknown }>(`select post_slot_go($1, $2) r`, [later, off])).r, { canceled: true });
});

test("a reader's zone comes from their newest booking or form fill; an unknown name changes nothing", async () => {
  const s = await setup();
  const ana = await s.signup("ana");
  await q(
    `insert into meetings (workspace_id, hosts, contact_id, guest_email, guest_tz, start_at, end_at, block_start, block_end, source, token_hash)
     values ($1, array[$2::uuid], $3, $4, 'America/Chicago', now() + interval '1 day', now() + interval '1 day 30 minutes', now() + interval '1 day', now() + interval '1 day 30 minutes', 'page', md5(random()::text))`,
    [s.ws, s.owner, ana, s.address("ana")],
  );
  const zone = async () => (await one<{ timezone: string | null }>(`select timezone from contacts where id = $1`, [ana])).timezone;
  assert.equal(await zone(), "America/Chicago", "from the booking");
  await q(`insert into submissions (workspace_id, form_version, idem_key, contact_id, hidden) values ($1, 1, $2, $3, '{"tz": "Europe/Berlin"}')`, [s.ws, randomUUID(), ana]);
  assert.equal(await zone(), "Europe/Berlin", "the newer form fill wins");
  await q(`insert into submissions (workspace_id, form_version, idem_key, contact_id, hidden) values ($1, 1, $2, $3, '{"tz": "Europe/Atlantis"}')`, [s.ws, randomUUID(), ana]);
  assert.equal(await zone(), "Europe/Berlin", "an unknown zone is left out");
  assert.equal((await one<{ z: string | null }>(`select country_one_zone('US') z`)).z, null, "a country with many zones gives none");
});

// A/B ----------------------------------------------------------------------------------------------------------------

const split = async (id: string) =>
  Object.fromEntries((await q(`select coalesce(variant, 'rest') k, count(*)::int n from email_messages where email_id = $1 group by 1`, [id])).map((r) => [r.k, r.n]));
const due = (id: string) => q(`update emails set ab = jsonb_set(ab, '{pick_at}', to_jsonb(now() - interval '1 minute')) where id = $1`, [id]);
const opens = (id: string, key: string, n: number, bot: boolean) =>
  q(`select email_open(id, $4) from (select id from email_messages where email_id = $1 and variant = $2 and sent_at is not null order by id limit $3) x`, [id, key, n, bot]);

test("the winner goes only to readers who got no test version", async () => {
  sent = [];
  const s = await setup();
  await many(s, READERS);
  const id = await draft(s);
  const r = await postSend(s, id, { test: subjectTest(["Spring, slowly"]) });
  assert.equal(r.test, PER_TWO * TWO);
  assert.deepEqual(await split(id), { A: PER_TWO, B: PER_TWO, rest: READERS - PER_TWO * TWO });
  const ab = (await one<{ ab: Record<string, unknown> }>(`select ab from emails where id = $1`, [id])).ab;
  assert.equal(ab.by, "opens");
  assert.equal(ab.wait_minutes, HALF_HOUR);
  await runSend(s.ws);
  assert.equal(s.mine().length, PER_TWO * TWO, "only the test goes first");
  const testers = new Set(s.mine().map((m) => m.to));
  await opens(id, "B", B_OPENS, false);
  await due(id);
  await runPick(s.ws, id);
  await runSend(s.ws);
  const winner = s.mine().filter((m) => !testers.has(m.to));
  assert.equal(winner.length, READERS - PER_TWO * TWO);
  assert.ok(winner.every((m) => m.subject === "Spring, slowly"), "the rest get B");
  assert.ok(Object.values(perReader(s)).every((x) => x === 1), "nobody in the test gets a second email");
});

test("machine opens don't pick the winner", async () => {
  sent = [];
  const s = await setup();
  await many(s, READERS);
  const id = await draft(s);
  await postSend(s, id, { test: subjectTest(["Spring, slowly"]) });
  await runSend(s.ws);
  await opens(id, "A", BOT_OPENS, true);
  await opens(id, "B", 1, false);
  const rates = await q(`select key, hits from email_ab_rates($1) order by key`, [id]);
  assert.deepEqual(rates.map((x) => [x.key, x.hits]), [["A", 0], ["B", 1]]);
  await due(id);
  await runPick(s.ws, id);
  assert.equal((await one<{ w: string }>(`select ab->>'winner' w from emails where id = $1`, [id])).w, "B");
});

test("Stop test sends to the rest once", async () => {
  sent = [];
  const s = await setup();
  await many(s, READERS);
  const id = await draft(s);
  await postSend(s, id, { test: subjectTest(["Spring, slowly", "Spring, at last"], FOUR_HOURS) });
  assert.deepEqual(await split(id), { A: PER_MORE, B: PER_MORE, C: PER_MORE, rest: READERS - PER_MORE * THREE });
  await runSend(s.ws);
  await opens(id, "C", TWO, false);
  const [x, y] = await Promise.all([as<{ r: { winner: string } }>(s.member, `select post_ab_stop($1) r`, [id]), as<{ r: { winner: string } }>(s.member, `select post_ab_stop($1) r`, [id])]);
  assert.equal(x.r.winner, "C");
  assert.equal(y.r.winner, "C");
  await runSend(s.ws);
  await due(id);
  await runPick(s.ws, id);
  await runSend(s.ws);
  assert.equal(s.mine().length, READERS);
  assert.ok(Object.values(perReader(s)).every((n) => n === 1));
  const ab = (await one<{ ab: Record<string, unknown> }>(`select ab from emails where id = $1`, [id])).ab;
  assert.equal(ab.stopped, true);
  const extras = (await as<{ r: { test: { versions_list: { key: string; sent: number }[] } } }>(s.member, `select post_report_extras($1) r`, [id])).r;
  assert.deepEqual(extras.test.versions_list.map((v) => [v.key, v.sent]), [["A", PER_MORE], ["B", PER_MORE], ["C", PER_MORE]]);
});

test("plans and rules hold: titles per plan, content on Pro, time zones on Starter, never both, 30 hours ahead", async () => {
  const free = await setup("free");
  await many(free, READERS);
  await refused(postSend(free, await draft(free), { test: subjectTest(["B", "C"]) }), "Your plan tests up to 2 titles");
  await refused(postSend(free, await draft(free), { local_time: wall() }), "Each reader's time zone is on Starter and up");
  const starter = await setup("starter");
  await many(starter, FEW);
  await refused(postSend(starter, await draft(starter), { test: { kind: "content", minutes: HALF_HOUR, versions: [{ subject: "x", html: "<p>B</p>" }] } }), "Content tests are on Pro and up");
  await refused(postSend(starter, await draft(starter), { test: subjectTest(["B"]), local_time: wall() }), "A test can't send in each reader's time zone");
  const soon = new Date(Date.now() + DAY_MS).toISOString().slice(0, WALL_LENGTH);
  await refused(postSend(starter, await draft(starter), { local_time: soon }), "at least 30 hours ahead");
  await refused(postSend(starter, await draft(starter), { test: subjectTest(["Spring notes"]) }), "Give each version its own title");
  await refused(postSend(starter, await draft(starter), { test: subjectTest(["B"], ODD_MINUTES) }), "30 minutes to 4 hours");
  await refused(postSend(starter, await draft(starter), { test: subjectTest(["B"]) }), "Too few readers");
  // A refusal leaves the post a draft with nothing queued.
  const kept = await draft(starter);
  await refused(postSend(starter, kept, { test: subjectTest(["B"]) }), "Too few readers");
  assert.equal((await one<{ status: string }>(`select status from emails where id = $1`, [kept])).status, "draft");
  assert.equal(await count(`select count(*)::int n from email_messages where email_id = $1`, [kept]), 0);
  // Pro tests 5 titles (versions A to E).
  const pro = await setup();
  await many(pro, READERS);
  const id = await draft(pro);
  await postSend(pro, id, { test: subjectTest(["B", "C", "D", "E"]) });
  assert.deepEqual(await split(id), { A: PER_MORE, B: PER_MORE, C: PER_MORE, D: PER_MORE, E: PER_MORE, rest: READERS - PER_MORE * FIVE });
});

test("version B of a content test is a copy made once, stays off the lists, and the test picks by clicks", async () => {
  sent = [];
  const s = await setup();
  await many(s, READERS);
  const id = await draft(s);
  const b = (await as<{ id: string }>(s.member, `select post_ab_copy($1) id`, [id])).id;
  assert.equal((await as<{ id: string }>(s.member, `select post_ab_copy($1) id`, [id])).id, b, "made once");
  const posts = (await as<{ r: { id: string }[] }>(s.member, `select publication_posts($1) r`, [s.topic])).r;
  assert.ok(!posts.some((p) => p.id === b), "not a post");
  assert.equal(await count(`select count(*)::int n from email_campaigns($1) where id = $2`, [s.ws, b]), 0, "not a campaign");
  await refused(postSend(s, b), "version B of a test");
  await postSend(s, id, { test: { kind: "content", minutes: HOUR, versions: [{ subject: "Spring notes", html: '<p>B <a href="https://b.test/x">go</a></p>', text: "B", links: ["https://b.test/x"], source_email: b }] } });
  const ab = (await one<{ ab: Record<string, unknown> }>(`select ab from emails where id = $1`, [id])).ab;
  assert.equal(ab.by, "clicks");
  await runSend(s.ws);
  assert.equal(s.mine().filter((m) => m.html.includes("b.test") || m.html.includes("B <a")).length, PER_TWO);
});

// Resend -------------------------------------------------------------------------------------------------------------

test("the resend goes once per post, to the people who didn't open counted at send time; never for web-only posts", async () => {
  sent = [];
  const s = await setup();
  const names = ["ana", "ben", "cy", "dee", "eve"];
  await inOrder(names, s.signup);
  const id = await draft(s);
  await postSend(s, id);
  await q(`select post_mark_published($1, now())`, [id]);
  await runSend(s.ws);
  const msg = async (name: string) => (await one<{ id: string }>(`select id from email_messages where email_id = $1 and to_email = $2`, [id, s.address(name)])).id;
  await q(`select email_open($1, false)`, [await msg("ana")]);
  await q(`select email_open($1, true)`, [await msg("ben")]); // only a machine opened Ben's: he still gets the resend
  const made = (await as<{ r: { id: string; people: number; subject: string } }>(s.member, `select post_resend_schedule($1, '', now() + interval '1 day') r`, [id])).r;
  assert.equal(made.people, RESEND_PEOPLE);
  assert.equal(made.subject, "Resending: Spring notes");
  await refused(as(s.member, `select post_resend_schedule($1, 'Again', null)`, [id]), "already resent");
  // Cy opens before the resend goes: counted again at send time.
  await q(`select email_open($1, false)`, [await msg("cy")]);
  await runResend(s.ws, made.id);
  assert.equal(await count(`select count(*)::int n from email_messages where email_id = $1`, [made.id]), 0, "not before its time");
  await q(`update emails set send_at = now() where id = $1`, [made.id]);
  await runResend(s.ws, made.id);
  await runResend(s.ws, made.id);
  await runSend(s.ws);
  const resent = s.mine().filter((m) => m.subject === "Resending: Spring notes");
  assert.deepEqual(resent.map((m) => m.to).sort(), ["ben", "dee", "eve"].map(s.address));
  assert.equal(resent.length, LATER_PEOPLE);
  await refused(as(s.member, `select post_resend_schedule($1, 'Again', null)`, [id]), "already resent");
  const extras = (await as<{ r: { sends: { post: { sent: number }; resend: { sent: number }; total: { sent: number; opened: number } } } }>(s.member, `select post_report_extras($1) r`, [id])).r;
  assert.equal(extras.sends.post.sent, names.length);
  assert.equal(extras.sends.resend.sent, LATER_PEOPLE);
  assert.equal(extras.sends.total.sent, names.length, "both sends added up by person");
  assert.equal(extras.sends.total.opened, TWO);

  // Up to 14 days ahead; a resend not gone yet can be taken back and made again.
  const other = await draft(s);
  await postSend(s, other);
  await runSend(s.ws);
  await refused(as(s.member, `select post_resend_schedule($1, '', now() + make_interval(days => $2))`, [other, TOO_FAR_DAYS]), "within 14 days");
  await as(s.member, `select post_resend_schedule($1, 'Once more', now() + interval '2 days')`, [other]);
  assert.equal((await as<{ r: boolean }>(s.member, `select post_resend_cancel($1) r`, [other])).r, true);
  await as(s.member, `select post_resend_schedule($1, 'Once more', now() + interval '3 days')`, [other]);

  // A web-only post has no email to resend.
  const web = await draft(s);
  await as(s.member, `select post_settings_save($1, $2)`, [web, { audience: "web" }]);
  await q(`select post_publish_web($1, $2, $3)`, [s.ws, web, { subject: "Only online", preheader: "", html: "<p>x</p>", text: "x" }]);
  await refused(as(s.member, `select post_resend_schedule($1, '', null)`, [web]), "web-only");
});
