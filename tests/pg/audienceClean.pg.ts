// Audiences, cleaned up (212, docs/audiences-clean-plan.md): the numbers over the table, the ready-made views and
// their counts, each person's activity and stars, and one person's panel. Outsiders see nothing.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_SIZE = 4;
const pool = new pg.Pool({ connectionString: url, max: POOL_SIZE });
after(() => pool.end());
const TAG_LENGTH = 8;
const OLD_DAYS = 45;
const PEOPLE = 4;
const DAY_MS = 86_400_000;
/** Days ago: this week, and about six weeks back. */
const [RECENT, OPENED_LONG_AGO, OPENED_LONGER_AGO] = [2, 40, 41];
/** ana's numbers: emails got, opened, stars. ben's emails got. cy's stars. */
const [ANA_GOT, ANA_OPENED, ANA_STARS, BEN_GOT, CY_STARS] = [4, 3, 4, 2, 5];
const [SUBSCRIBED, NEW_30, TWO, JUST_NOW] = [2, 3, 2, 3];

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
async function asAll<T = Record<string, unknown>>(user: string, sql: string, p: unknown[] = []): Promise<T[]> {
  const c = await pool.connect();
  try {
    await c.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user]);
    await c.query(`set role authenticated`);
    return (await c.query(sql, p)).rows as T[];
  } finally {
    await c.query(`reset role`);
    await c.query(`select set_config('request.jwt.claim.sub', '', false)`);
    c.release();
  }
}
const failsWith = (p: Promise<unknown>, words: string) => assert.rejects(p, (e: Error) => e.message.includes(words));

/**
 * A workspace with four people:
 *   ana  subscribed, got 4 emails and opened 3 (one in the last week), clicked one, filled a form, booked a meeting.
 *   ben  subscribed, got 2 emails and opened none; a mail scanner opened one.
 *   cy   unsubscribed this week, got 1 email and opened it 40 days ago; added 45 days ago.
 *   dee  no consent, never emailed, on the Customers list.
 */
async function setup() {
  const ws = randomUUID();
  const [member, outsider] = [randomUUID(), randomUUID()];
  const tag = ws.slice(0, TAG_LENGTH);
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2), ($3, $4)`, [member, `${member}@t.io`, outsider, `${outsider}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, member]);
  const person = async (name: string, daysAgo = 0) =>
    (await one<{ id: string }>(`insert into contacts (workspace_id, email, email_clean, first_name, created_at) values ($1, $2, $2, $3, now() - make_interval(days => $4)) returning id`, [ws, `${name}@${tag}.io`, name, daysAgo])).id;
  const [ana, ben, cy, dee] = [await person("ana"), await person("ben"), await person("cy", OLD_DAYS), await person("dee")];
  const consent = (c: string, status: string) => q(`insert into consents (workspace_id, contact_id, channel, basis, status, source) values ($1, $2, 'email', 'opt_in', $3, 'form')`, [ws, c, status]);
  await consent(ana, "granted");
  await consent(ben, "granted");
  await consent(cy, "granted");
  await q(`insert into suppressions (workspace_id, email_clean, reason, source, at) values ($1, $2, 'unsubscribed', 'email', now() - interval '3 days')`, [ws, `cy@${tag}.io`]);
  const email = async (name: string) =>
    (await one<{ id: string }>(`insert into emails (workspace_id, name, kind, subject, html, text, status) values ($1, $2, 'broadcast', $2, '', '', 'sent') returning id`, [ws, name])).id;
  const mails = [await email("Spring"), await email("Summer"), await email("Fall"), await email("Winter")];
  const msg = (e: string, c: string, o: { open?: string; click?: string; bot?: boolean } = {}) =>
    q(
      `insert into email_messages (workspace_id, email_id, contact_id, to_email, dedupe, status, sent_at, first_open_at, first_click_at, bot_open)
       select $1, $2, $3, c.email, gen_random_uuid()::text, 'delivered', now() - interval '50 days', $4::timestamptz, $5::timestamptz, $6 from contacts c where c.id = $3`,
      [ws, e, c, o.open ?? null, o.click ?? null, o.bot ?? false],
    );
  const ago = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString();
  await msg(mails[0]!, ana, { open: ago(RECENT), click: ago(RECENT) });
  await msg(mails[1]!, ana, { open: ago(OPENED_LONG_AGO) });
  await msg(mails[2]!, ana, { open: ago(OPENED_LONGER_AGO) });
  await msg(mails[3]!, ana);
  await msg(mails[0]!, ben, { open: ago(RECENT), bot: true });
  await msg(mails[1]!, ben);
  await msg(mails[0]!, cy, { open: ago(OPENED_LONG_AGO) });
  const form = (await one<{ id: string }>(`insert into forms (workspace_id, name) values ($1, 'Demo request') returning id`, [ws])).id;
  await q(`insert into submissions (workspace_id, form_id, form_version, contact_id, idem_key) values ($1, $2, 1, $3, 'fill-' || gen_random_uuid())`, [ws, form, ana]);
  const type = (await one<{ id: string }>(`insert into meeting_types (workspace_id, slug, name, kind, settings) values ($1, $2, 'Intro call', 'one', '{}') returning id`, [ws, `intro-${tag}`])).id;
  await q(
    `insert into meetings (workspace_id, type_id, hosts, contact_id, guest_email, start_at, end_at, block_start, block_end, source, token_hash, status)
     values ($1, $2, array[$3::uuid], $4, 'ana@x.io', now() + interval '1 day', now() + interval '1 day 30 minutes', now() + interval '1 day', now() + interval '1 day 30 minutes', 'page', $5, 'booked')`,
    [ws, type, member, ana, randomUUID()],
  );
  const customers = (await one<{ id: string }>(`insert into lists (workspace_id, name) values ($1, 'Customers') returning id`, [ws])).id;
  await q(`insert into list_members (list_id, contact_id, workspace_id) values ($1, $2, $3)`, [customers, dee, ws]);
  return { ws, member, outsider, ana, ben, cy, dee, customers };
}

test("the numbers over the table count the view on screen", async () => {
  const s = await setup();
  const all = await as<{ s: Record<string, number> }>(s.member, `select audience_stats($1) s`, [s.ws]);
  assert.deepEqual(all.s, { people: PEOPLE, subscribed: SUBSCRIBED, new_30: NEW_30, new_before: 1, unsubscribed: 1, unsubscribed_30: 1 });
  const list = await as<{ s: Record<string, number> }>(s.member, `select audience_stats($1, $2) s`, [s.ws, s.customers]);
  assert.equal(list.s.people, 1, "a list's numbers count only the list");
  const ready = await as<{ s: Record<string, number> }>(s.member, `select audience_stats($1, null, null, 'never_opened') s`, [s.ws]);
  assert.equal(ready.s.people, 1);
  await failsWith(as(s.outsider, `select audience_stats($1)`, [s.ws]), "Workspace not found");
});

test("ready-made views: a mail scanner's open never counts, and someone never emailed has never opened nothing", async () => {
  const s = await setup();
  const counts = await as<{ c: Record<string, number> }>(s.member, `select audience_ready_counts($1) c`, [s.ws]);
  assert.deepEqual(counts.c, { opened_30: 1, never_opened: 1, booked: 1, filled: 1, duplicates: 0, stale: 0 });
  const names = async (ready: string) =>
    (await asAll<{ first_name: string }>(s.member, `select first_name from audience_people($1, p_ready => $2) order by first_name`, [s.ws, ready])).map((r) => r.first_name);
  assert.deepEqual(await names("opened_30"), ["ana"]);
  assert.deepEqual(await names("never_opened"), ["ben"], "ben got emails and opened none; dee got none");
  assert.deepEqual(await names("booked"), ["ana"]);
  assert.deepEqual(await names("nope"), []);
  await failsWith(as(s.outsider, `select audience_ready_counts($1)`, [s.ws]), "Workspace not found");
});

test("each person's activity and stars", async () => {
  const s = await setup();
  const rows = await asAll<{ first_name: string; received: number; opened: number; clicked: number; forms: number; meetings: number; stars: number | null }>(
    s.member,
    `select first_name, received, opened, clicked, forms, meetings, stars from audience_people($1) order by first_name`,
    [s.ws],
  );
  const by = Object.fromEntries(rows.map((r) => [r.first_name, [r.received, r.opened, r.clicked, r.forms, r.meetings, r.stars]]));
  assert.deepEqual(by, {
    ana: [ANA_GOT, ANA_OPENED, 1, 1, 1, ANA_STARS],
    ben: [BEN_GOT, 0, 0, 0, 0, 1],
    cy: [1, 1, 0, 0, 0, CY_STARS],
    dee: [0, 0, 0, 0, 0, null],
  });
  const sorted = await asAll<{ first_name: string }>(s.member, `select first_name from audience_people($1, p_sort => 'stars') limit 2`, [s.ws]);
  assert.deepEqual(sorted.map((r) => r.first_name), ["cy", "ana"], "most stars first");
});

test("one person's panel shows what they did, newest first; outsiders and other workspaces' people are refused", async () => {
  const s = await setup();
  const p = (await as<{ p: Record<string, unknown> }>(s.member, `select audience_person($1, $2) p`, [s.ws, s.ana])).p;
  assert.deepEqual([p.status, p.stars, p.received, p.opened, p.clicked, p.forms, p.meetings], ["subscribed", ANA_STARS, ANA_GOT, ANA_OPENED, 1, 1, 1]);
  const acts = p.activity as { kind: string; text: string; at: string }[];
  assert.deepEqual(acts.slice(0, JUST_NOW).map((a) => a.kind), ["meeting", "form", "added"], "the newest are the booking, the form and being added, all just now");
  assert.deepEqual(acts.slice(JUST_NOW, JUST_NOW + TWO).map((a) => a.kind).sort(), ["clicked", "opened"], "then the click and open two days ago");
  assert.ok(acts.some((a) => a.kind === "form" && a.text === "Demo request"));
  assert.ok(acts.some((a) => a.kind === "meeting" && a.text === "Intro call"));
  assert.ok(acts.some((a) => a.kind === "added"));
  assert.ok(acts.every((a, i) => i === 0 || acts[i - 1]!.at >= a.at), "newest first");
  const cy = (await as<{ p: { status: string; activity: { kind: string }[] } }>(s.member, `select audience_person($1, $2) p`, [s.ws, s.cy])).p;
  assert.equal(cy.status, "unsubscribed");
  assert.equal(cy.activity[0]!.kind, "unsubscribed");
  const other = await setup();
  await failsWith(as(s.member, `select audience_person($1, $2)`, [s.ws, other.ana]), "Person not found");
  await failsWith(as(s.outsider, `select audience_person($1, $2)`, [s.ws, s.ana]), "Workspace not found");
});
