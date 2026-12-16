// Forms, redesigned (214, docs/forms-redesign-plan.md Part A): the list's numbers and where each form lives
// (forms_overview), one form's Results numbers (form_results_summary) and the places it is (form_share_places), on a
// real database. Spam and test fills never count, a canceled meeting isn't booked, the range before is its own, and
// outsiders see nothing.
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
const DAYS = 30;
/** Days ago: in this range, and in the range before. */
const RECENT = 2;
const BEFORE = 40;
/** Demo's views this range (on two days) and before; its starts this range and before. */
const VIEWS_A = 60;
const VIEWS_B = 40;
const VIEWS_BEFORE = 80;
const STARTS = 30;
const STARTS_BEFORE = 5;
/** Demo's fills this range, before, and how many of this range's booked a meeting. */
const DEMO_FILLS = 4;
const DEMO_BEFORE = 2;
const DEMO_BOOKED = 1;
/** Fills of the other forms this range. */
const OTHER_FILLS = 2;
/** Visits that started Demo, how many reached page 2 and 3, and how long the three sent ones took. */
const VISITS = 5;
const REACHED_2 = 4;
const REACHED_3 = 1;
const SENT_FIRST = 60;
const SENT_SECOND = 120;
const SENT_THIRD = 180;
const MEDIAN_MS = 120_000;
/** Pages Demo was filled on lately: three fills on acme.com/demo, one on acme.com/old; two fills by link. */
const DEMO_PAGE_FILLS = 3;
const LINK_FILLS = 2;
const FORMS = 4;
const MS = 1000;
const TOO_MANY_DAYS = 1000;
const MOST_DAYS = 365;

const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
const one = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await q(sql, p))[0] as T;

/** Runs a query as a signed-in user and gives back its first row. */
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

type Lives = { kind: string; text?: string; url?: string };
type Row = { id: string; name: string; views: number; starts: number; fills: number; fills_before: number; booked: number; per_day: number[]; lives: Lives };
type Overview = { days: number; strip: Record<string, number>; forms: Row[] };

/**
 * A workspace with four forms:
 *   Demo     live, three pages; views and starts in both ranges; 4 fills now (one booked, one with a canceled meeting),
 *            2 before, plus spam and a test; latest fill embedded on acme.com/demo; five visits that started it.
 *   Linked   live, filled once on its own link.
 *   Landing  live, held by a live landing page, filled there once.
 *   Draft    a draft, never filled.
 */
async function setup() {
  const ws = randomUUID();
  const [member, outsider] = [randomUUID(), randomUUID()];
  const tag = ws.slice(0, TAG_LENGTH);
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2), ($3, $4)`, [member, `${member}@t.io`, outsider, `${outsider}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, member]);
  const form = async (name: string, status: string, version: number) => (await one<{ id: string }>(`insert into forms (workspace_id, name, status, version) values ($1, $2, $3, $4) returning id`, [ws, name, status, version])).id;
  const [demo, linked, landing, draft] = [await form("Demo", "live", 1), await form("Linked", "live", 1), await form("Landing", "live", 1), await form("Draft", "draft", 0)];
  const body = {
    steps: [
      { id: "s1", title: "Intro", fields: [{ id: "a1", key: "email", type: "email", label: "Email" }] },
      { id: "s2", fields: [{ id: "h1", type: "heading", label: "About you" }, { id: "a2", key: "size", type: "choice", label: "Team size" }] },
      { id: "s3", fields: [] },
    ],
  };
  await q(`insert into form_versions (form_id, workspace_id, version, body) values ($1, $2, 1, $3), ($4, $2, 1, '{}'), ($5, $2, 1, '{}')`, [demo, ws, JSON.stringify(body), linked, landing]);
  const day = (n: number) => `(now() at time zone 'UTC')::date - ${n}`;
  await q(`insert into form_daily (form_id, workspace_id, day, views, starts) values ($1, $2, ${day(0)}, $3, $4), ($1, $2, ${day(RECENT)}, $5, 0), ($1, $2, ${day(BEFORE)}, $6, $7)`, [demo, ws, VIEWS_A, STARTS, VIEWS_B, VIEWS_BEFORE, STARTS_BEFORE]);
  const fill = async (f: string, daysAgo: number, hidden: Record<string, string>, o: { spam?: boolean; test?: boolean; minutes?: number } = {}) =>
    (
      await one<{ id: string }>(
        `insert into submissions (workspace_id, form_id, form_version, idem_key, hidden, spam, test, created_at) values ($1, $2, 1, $3, $4, $5, $6, now() - make_interval(days => $7, mins => $8)) returning id`,
        [ws, f, randomUUID(), JSON.stringify(hidden), !!o.spam, !!o.test, daysAgo, o.minutes ?? 0],
      )
    ).id;
  const page = { page: "https://www.acme.com/demo?utm_source=x", channel: "inline" };
  const booked = await fill(demo, RECENT, { page: "https://acme.com/old", channel: "popup" });
  const canceled = await fill(demo, RECENT, { channel: "link" });
  await fill(demo, RECENT, { channel: "link" });
  await fill(demo, 0, page);
  await fill(demo, BEFORE, page);
  await fill(demo, BEFORE, page);
  await fill(demo, 0, page, { spam: true, minutes: -1 });
  await fill(demo, 0, page, { test: true, minutes: -1 });
  const meet = (sub: string, status: string) =>
    q(
      `insert into meetings (workspace_id, hosts, guest_email, start_at, end_at, block_start, block_end, source, token_hash, submission_id, status)
       values ($1, array[$2::uuid], 'g@j.io', now() + interval '1 day', now() + interval '1 day 30 minutes', now() + interval '1 day', now() + interval '1 day 30 minutes', 'form', $3, $4, $5)`,
      [ws, member, randomUUID(), sub, status],
    );
  await meet(booked, "booked");
  await meet(canceled, "canceled");
  await fill(linked, 1, { page: `https://app.example.com/f/${linked}`, channel: "link" });
  const doc = { v: 1, blocks: [{ id: "b1", type: "form", heading: "", line: "", formId: landing }] };
  const lp = (await one<{ id: string }>(`insert into landing_pages (workspace_id, name, slug, doc, published, status) values ($1, 'Spring offer', $2, $3, $3, 'live') returning id`, [ws, `spring-${tag}`, JSON.stringify(doc)])).id;
  const signup = await fill(landing, 1, { page: `https://app.example.com/l/spring-${tag}`, channel: "inline" });
  await q(`insert into landing_page_signups (page_id, submission_id) values ($1, $2) on conflict do nothing`, [lp, signup]);
  const visit = (step: number, sent: boolean, seconds = 0) =>
    q(
      `insert into form_field_sessions (form_id, workspace_id, vid, version, started_at, at, day, step, sent)
       values ($1, $2, $3, 1, now() - make_interval(secs => $4), now(), ${day(0)}, $5, $6)`,
      [demo, ws, randomUUID(), seconds, step, sent],
    );
  await visit(0, false);
  await visit(1, false);
  await visit(REACHED_3 + 1, true, SENT_FIRST);
  await visit(1, true, SENT_SECOND);
  await visit(1, true, SENT_THIRD);
  return { ws, member, outsider, demo, linked, landing, draft, lp };
}

test("the list counts views, fills and meetings for the range and the one before", async () => {
  const s = await setup();
  const { o } = await as<{ o: Overview }>(s.member, `select forms_overview($1, $2) o`, [s.ws, DAYS]);
  assert.equal(o.days, DAYS);
  assert.deepEqual(o.strip, { views: VIEWS_A + VIEWS_B, views_before: VIEWS_BEFORE, fills: DEMO_FILLS + OTHER_FILLS, fills_before: DEMO_BEFORE, booked: DEMO_BOOKED, booked_before: 0, booked_forms: 1 });
  const demo = o.forms.find((f) => f.id === s.demo)!;
  assert.equal(demo.views, VIEWS_A + VIEWS_B);
  assert.equal(demo.starts, STARTS);
  assert.equal(demo.fills, DEMO_FILLS, "spam and tests don't count");
  assert.equal(demo.fills_before, DEMO_BEFORE);
  assert.equal(demo.booked, DEMO_BOOKED, "a canceled meeting isn't booked");
  assert.equal(demo.per_day.length, DAYS, "one number a day");
  assert.equal(demo.per_day.reduce((a, b) => a + b, 0), DEMO_FILLS);
  assert.equal(o.forms.length, FORMS);
});

test("each form says where it lives", async () => {
  const s = await setup();
  const { o } = await as<{ o: Overview }>(s.member, `select forms_overview($1) o`, [s.ws]);
  const lives = (id: string) => o.forms.find((f) => f.id === id)!.lives;
  assert.deepEqual(lives(s.demo), { kind: "embed", text: "acme.com/demo", url: "https://www.acme.com/demo?utm_source=x" }, "the page of its latest fill, short");
  assert.equal(lives(s.linked).kind, "link");
  assert.deepEqual(lives(s.landing), { kind: "landing", text: "Spring offer" });
  assert.deepEqual(lives(s.draft), { kind: "none" });
});

test("the range stays between 1 and 365 days, and outsiders see nothing", async () => {
  const s = await setup();
  const { o } = await as<{ o: Overview }>(s.member, `select forms_overview($1, $2) o`, [s.ws, TOO_MANY_DAYS]);
  assert.equal(o.days, MOST_DAYS);
  assert.equal(o.forms[0]!.per_day.length, MOST_DAYS);
  await failsWith(as(s.outsider, `select forms_overview($1)`, [s.ws]), "Workspace not found");
  await failsWith(as(s.outsider, `select form_results_summary($1)`, [s.demo]), "Form not found");
  await failsWith(as(s.outsider, `select form_share_places($1)`, [s.demo]), "Form not found");
});

test("a form's Results count its funnel, time to fill and channels", async () => {
  const s = await setup();
  type Summary = { views: number; views_before: number; starts: number; fills: number; fills_before: number; booked: number; median_ms: number; visits: number; steps: { step: number; reached: number }[]; pages: string[]; channels: { channel: string; fills: number }[] };
  const { r } = await as<{ r: Summary }>(s.member, `select form_results_summary($1, $2) r`, [s.demo, DAYS]);
  assert.equal(r.views, VIEWS_A + VIEWS_B);
  assert.equal(r.views_before, VIEWS_BEFORE);
  assert.equal(r.starts, STARTS);
  assert.equal(r.fills, DEMO_FILLS);
  assert.equal(r.fills_before, DEMO_BEFORE);
  assert.equal(r.booked, DEMO_BOOKED);
  assert.equal(r.visits, VISITS);
  assert.ok(Math.abs(r.median_ms - MEDIAN_MS) < MS, `the median time to fill is about two minutes, not ${r.median_ms}`);
  assert.deepEqual(r.steps, [{ step: 0, reached: VISITS }, { step: 1, reached: REACHED_2 }, { step: REACHED_3 + 1, reached: REACHED_3 }]);
  assert.deepEqual(r.pages, ["Intro", "Team size", ""], "a page is named by its title, else its first question");
  assert.deepEqual(r.channels, [{ channel: "link", fills: LINK_FILLS }, { channel: "inline", fills: 1 }, { channel: "popup", fills: 1 }]);
});

test("a form's places: the landing pages that hold it and the pages it was filled on", async () => {
  const s = await setup();
  type Places = { pages: { id: string; name: string; status: string }[]; live_on: { page: string; way: string; fills: number }[] };
  const { p } = await as<{ p: Places }>(s.member, `select form_share_places($1) p`, [s.landing]);
  assert.deepEqual(p.pages.map((x) => [x.id, x.name, x.status]), [[s.lp, "Spring offer", "live"]]);
  const { d } = await as<{ d: Places }>(s.member, `select form_share_places($1) d`, [s.demo]);
  assert.deepEqual(d.pages, []);
  assert.deepEqual(d.live_on.map((x) => [x.page, x.way, x.fills]), [["acme.com/demo", "embed", DEMO_PAGE_FILLS], ["acme.com/old", "popup", 1]], "spam and tests are left out");
});
