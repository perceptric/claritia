// Landing pages on a real database (supabase/migrations/197_landing_pages.sql): a member reads and writes only their
// own workspace's pages, and nobody writes the table straight; a draft page is not public and counts nothing; a
// visit counts once a visitor a day; a fill from the page counts as a sign-up once (repeats, tests, spam, other
// forms and other pages don't count, a fill let out of Spam counts once however often it moves); and an address is
// unique across every workspace, also when two pages with the same name are saved at once.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_SIZE = 6;
const pool = new pg.Pool({ connectionString: url, max: POOL_SIZE });
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
const one = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await q(sql, p))[0] as T;
after(() => pool.end());

const TAG_LENGTH = 8;
/** A visitor's hash as the page makes it: 32 hex characters. */
const VISITOR_LENGTH = 32;
const HEX_VISITOR = "a".repeat(VISITOR_LENGTH);
const OTHER_VISITOR = "b".repeat(VISITOR_LENGTH);
const THIRD_VISITOR = "c".repeat(VISITOR_LENGTH);
/** The blocks on the published page in the draft test: a hero, two forms and a booking block. */
const BLOCKS_ON_PAGE = 4;
const TWO = 2;
const THREE = 3;

/** Two workspaces, each with a member; the first has a live form, a draft form and a meeting type. */
async function setup() {
  const ws = randomUUID();
  const other = randomUUID();
  const user = randomUUID();
  const stranger = randomUUID();
  const tag = ws.slice(0, TAG_LENGTH);
  await q(`insert into workspaces (id, name) values ($1, 'Juniper'), ($2, 'Elsewhere')`, [ws, other]);
  await q(`insert into auth.users (id, email) values ($1, $2), ($3, $4)`, [user, `${user}@t.io`, stranger, `${stranger}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner'), ($3, $4, 'owner')`, [ws, user, other, stranger]);
  const form = (await one<{ id: string }>(`insert into forms (workspace_id, name, status, version) values ($1, 'Free class', 'live', 1) returning id`, [ws])).id;
  const draftForm = (await one<{ id: string }>(`insert into forms (workspace_id, name, status, version) values ($1, 'Later', 'draft', 1) returning id`, [ws])).id;
  const otherForm = (await one<{ id: string }>(`insert into forms (workspace_id, name, status, version) values ($1, 'Theirs', 'live', 1) returning id`, [other])).id;
  await q(`insert into form_versions (form_id, workspace_id, version, body) values ($1, $2, 1, '{}'), ($3, $2, 1, '{}'), ($4, $5, 1, '{}')`, [form, ws, draftForm, otherForm, other]);
  const meeting = (await one<{ id: string }>(`insert into meeting_types (workspace_id, slug, name, kind, settings) values ($1, 'intro', 'Intro call', 'one', '{}') returning id`, [ws])).id;
  return { ws, other, user, stranger, tag, form, draftForm, otherForm, meeting };
}

/** Run as a signed-in person (auth.uid() is `user`) and keep what it did. */
const as = async <T = unknown>(user: string, sql: string, p: unknown[] = []): Promise<T> => {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);
    const r = (await c.query(sql, p)).rows[0] as { r: T } | undefined;
    await c.query("commit");
    return r?.r as T;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
};

/** Run under a database role (as the app's API does for signed-in people and visitors), then undo. */
const asRole = async <T>(role: "authenticated" | "anon", user: string | null, run: (c: pg.PoolClient) => Promise<T>): Promise<T> => {
  const c = await pool.connect();
  try {
    await c.query("begin");
    if (user) await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);
    await c.query(`set local role ${role}`);
    return await run(c);
  } finally {
    await c.query("rollback");
    c.release();
  }
};

type S = Awaited<ReturnType<typeof setup>>;
/** An error whose message holds `text` (for assert.rejects). */
const says = (text: string) => (e: unknown) => e instanceof Error && e.message.includes(text);
const doc = (blocks: unknown[]) => JSON.stringify({ v: 1, blocks });
const hero = { id: "h1", type: "hero", heading: "Try a free class", line: "", button: "Sign up", link: "#form" };
const formBlock = (formId: string) => ({ id: "f1", type: "form", heading: "", line: "", formId });

const save = (s: S, user: string, ws: string, id: string | null, name: string, slug: string | null, blocks: unknown[]) =>
  as<{ id: string; slug: string }>(user, `select landing_page_save($1, $2, $3, $4, $5::jsonb) as r`, [ws, id, name, slug, doc(blocks)]);
const publish = (user: string, id: string, live = true) => as<{ status: string }>(user, `select landing_page_publish($1, $2) as r`, [id, live]);
const page = (id: string) => one<{ status: string; visits: number; signups: number; slug: string }>(`select status, visits, signups, slug from landing_pages where id = $1`, [id]);
const visit = (slug: string, visitor: string) => one<{ r: boolean }>(`select landing_page_visit($1, $2) as r`, [slug, visitor]);
const fill = (form: string, idem: string, pageUrl: string, o: { spam?: string; test?: boolean } = {}) =>
  one<{ r: { id: string; repeat: boolean } }>(`select form_submit($1, 1, $2, '{}'::jsonb, $3::jsonb, null, '{}'::jsonb, null, $4, $5) as r`, [form, idem, JSON.stringify({ page: pageUrl }), o.spam ?? null, o.test ?? false]);

/** A live page with the form on it. */
async function livePage(s: S) {
  const p = await save(s, s.user, s.ws, null, `Spring ${s.tag}`, null, [hero, formBlock(s.form)]);
  await publish(s.user, p.id);
  return p;
}

test("a member reads and writes their own pages; another workspace's member and visitors can't", async () => {
  const s = await setup();
  const p = await save(s, s.user, s.ws, null, `Spring ${s.tag}`, null, [hero]);
  assert.equal(p.slug, `spring-${s.tag}`);
  const count = (c: pg.PoolClient) => c.query(`select count(*)::int n from landing_pages where id = $1`, [p.id]);
  assert.equal((await asRole("authenticated", s.user, count)).rows[0].n, 1);
  assert.equal((await asRole("authenticated", s.stranger, count)).rows[0].n, 0);
  await assert.rejects(asRole("anon", null, count));
  await assert.rejects(asRole("anon", null, (c) => c.query(`select count(*) from landing_page_visitors`)));
  await assert.rejects(asRole("anon", null, (c) => c.query(`select count(*) from landing_page_signups`)));
  // Writes go through the functions: the table itself can't be changed, not even by a member.
  await assert.rejects(asRole("authenticated", s.user, (c) => c.query(`update landing_pages set visits = 999 where id = $1`, [p.id])));
  await assert.rejects(asRole("authenticated", s.user, (c) => c.query(`insert into landing_pages (workspace_id, name, slug) values ($1, 'x', $2)`, [s.ws, `x-${s.tag}`])));
  // Someone from another workspace can't save, publish or delete it.
  await assert.rejects(save(s, s.stranger, s.ws, null, "Mine now", null, [hero]), says("Page not found"));
  await assert.rejects(save(s, s.stranger, s.other, p.id, "Mine now", null, [hero]), says("Page not found"));
  await assert.rejects(publish(s.stranger, p.id), says("Page not found"));
  await assert.rejects(as(s.stranger, `select landing_page_delete($1) as r`, [p.id]), says("Page not found"));
  assert.equal((await page(p.id)).status, "draft");
  // Visitors can't call the member functions at all.
  await assert.rejects(asRole("anon", null, (c) => c.query(`select landing_page_publish($1, true)`, [p.id])));
  // The member deletes it.
  await as(s.user, `select landing_page_delete($1) as r`, [p.id]);
  assert.equal(await page(p.id), undefined);
});

test("a draft page isn't public and counts nothing; publish needs the team's own form and meeting", async () => {
  const s = await setup();
  const p = await save(s, s.user, s.ws, null, `Draft ${s.tag}`, null, [hero, formBlock(s.form)]);
  const pub = (c: pg.PoolClient) => c.query(`select landing_page_public($1) as r`, [p.slug]);
  assert.equal((await asRole("anon", null, pub)).rows[0].r, null);
  assert.equal((await visit(p.slug, HEX_VISITOR)).r, false);
  await fill(s.form, randomUUID(), `https://app.tryclaritia.com/l/${p.slug}`);
  assert.deepEqual([(await page(p.id)).visits, (await page(p.id)).signups], [0, 0]);

  await save(s, s.user, s.ws, p.id, `Draft ${s.tag}`, null, []);
  await assert.rejects(publish(s.user, p.id), says("Add a block before you publish"));
  await save(s, s.user, s.ws, p.id, `Draft ${s.tag}`, null, [hero, formBlock("")]);
  await assert.rejects(publish(s.user, p.id), says("Pick a form for each form block"));
  await save(s, s.user, s.ws, p.id, `Draft ${s.tag}`, null, [hero, formBlock(s.otherForm)]);
  await assert.rejects(publish(s.user, p.id), says("Pick a form for each form block"));
  await save(s, s.user, s.ws, p.id, `Draft ${s.tag}`, null, [hero, { id: "b1", type: "booking", meetingTypeId: randomUUID() }]);
  await assert.rejects(publish(s.user, p.id), says("Pick a meeting for each booking block"));

  const booking = { id: "b1", type: "booking", heading: "", line: "", button: "Book", meetingTypeId: s.meeting };
  await save(s, s.user, s.ws, p.id, `Draft ${s.tag}`, null, [hero, formBlock(s.form), { ...formBlock(s.draftForm), id: "f2" }, booking]);
  await publish(s.user, p.id);
  const live = (await asRole("anon", null, pub)).rows[0].r as { doc: { blocks: unknown[] }; forms: string[]; booking: string; meetings: Record<string, string>; team: string };
  assert.equal(live.doc.blocks.length, BLOCKS_ON_PAGE);
  assert.deepEqual(live.forms, [s.form], "a form that isn't live stays off the page");
  assert.ok(live.booking, "publishing a booking block gives the workspace its booking address");
  assert.deepEqual(live.meetings, { [s.meeting]: "intro" });
  assert.equal(live.team, "Juniper");

  // Changes after publishing stay off the public page until published again.
  await save(s, s.user, s.ws, p.id, `Draft ${s.tag}`, null, [hero]);
  assert.equal(((await asRole("anon", null, pub)).rows[0].r as { doc: { blocks: unknown[] } }).doc.blocks.length, BLOCKS_ON_PAGE);

  await publish(s.user, p.id, false);
  assert.equal((await asRole("anon", null, pub)).rows[0].r, null);
  assert.equal((await visit(p.slug, HEX_VISITOR)).r, false);
  assert.equal((await page(p.id)).visits, 0);
});

test("a visit counts once a visitor a day", async () => {
  const s = await setup();
  const p = await livePage(s);
  assert.equal((await visit(p.slug, HEX_VISITOR)).r, true);
  assert.equal((await visit(p.slug, HEX_VISITOR)).r, false);
  assert.equal((await visit(p.slug.toUpperCase(), HEX_VISITOR)).r, false);
  assert.equal((await asRole("anon", null, (c) => c.query(`select landing_page_visit($1, $2) as r`, [p.slug, OTHER_VISITOR]))).rows[0].r, true);
  await asRole("anon", null, (c) => c.query(`select landing_page_visit($1, $2) as r`, [p.slug, OTHER_VISITOR]));
  await q(`select landing_page_visit($1, $2)`, [p.slug, OTHER_VISITOR]);
  assert.equal((await visit(p.slug, "not hex")).r, false);
  assert.equal((await visit(p.slug, "")).r, false);
  assert.equal((await page(p.id)).visits, TWO);
  // Visitors from before yesterday are cleared on the next visit.
  await q(`insert into landing_page_visitors (page_id, day, visitor) values ($1, current_date - 5, $2)`, [p.id, HEX_VISITOR]);
  await visit(p.slug, THIRD_VISITOR);
  assert.equal((await one<{ n: number }>(`select count(*)::int n from landing_page_visitors where page_id = $1 and day < current_date - 1`, [p.id])).n, 0);
});

test("a fill from the page counts as a sign-up once", async () => {
  const s = await setup();
  const p = await livePage(s);
  const here = `https://app.tryclaritia.com/l/${p.slug}`;
  const idem = randomUUID();
  await fill(s.form, idem, here);
  assert.equal((await page(p.id)).signups, 1);
  assert.equal((await fill(s.form, idem, here)).r.repeat, true);
  await fill(s.form, randomUUID(), here, { test: true });
  await fill(s.form, randomUUID(), `https://app.tryclaritia.com/l/other-${s.tag}`);
  await fill(s.form, randomUUID(), `https://app.tryclaritia.com/l/${p.slug}-more`);
  await fill(s.form, randomUUID(), `https://app.tryclaritia.com/forms/${p.slug}`);
  assert.equal((await page(p.id)).signups, 1);
  // A form that isn't on the page, with the page's address, doesn't count.
  await fill(s.draftForm, randomUUID(), here).catch(() => undefined);
  const spare = (await one<{ id: string }>(`insert into forms (workspace_id, name, status, version) values ($1, 'Spare', 'live', 1) returning id`, [s.ws])).id;
  await q(`insert into form_versions (form_id, workspace_id, version, body) values ($1, $2, 1, '{}')`, [spare, s.ws]);
  await fill(spare, randomUUID(), here);
  assert.equal((await page(p.id)).signups, 1);
  // Spam doesn't count until it's let out, then once, however often it moves.
  const spam = (await fill(s.form, randomUUID(), `${here}?utm_source=news`, { spam: "honeypot" })).r.id;
  assert.equal((await page(p.id)).signups, 1);
  await q(`update submissions set spam = false where id = $1`, [spam]);
  assert.equal((await page(p.id)).signups, TWO);
  await q(`update submissions set spam = true where id = $1`, [spam]);
  await q(`update submissions set spam = false where id = $1`, [spam]);
  assert.equal((await page(p.id)).signups, TWO);
  // The address may carry tags and a trailing slash.
  await fill(s.form, randomUUID(), `${here}/`);
  assert.equal((await page(p.id)).signups, THREE);
  // A page that's back to draft counts nothing more.
  await publish(s.user, p.id, false);
  await fill(s.form, randomUUID(), here);
  assert.equal((await page(p.id)).signups, THREE);
});

test("an address is unique across every workspace", async () => {
  const s = await setup();
  const mine = await save(s, s.user, s.ws, null, `Sale ${s.tag}`, null, [hero]);
  await assert.rejects(save(s, s.stranger, s.other, null, "Their sale", mine.slug, [hero]), says("That address is taken"));
  const theirs = await save(s, s.stranger, s.other, null, `Sale ${s.tag}`, null, [hero]);
  assert.equal(theirs.slug, `${mine.slug}-2`);
  await assert.rejects(save(s, s.user, s.ws, mine.id, `Sale ${s.tag}`, theirs.slug, [hero]), says("That address is taken"));
  await assert.rejects(save(s, s.user, s.ws, mine.id, `Sale ${s.tag}`, "No Spaces", [hero]), says("Use 3 to 60 lowercase letters"));
  // Saving with no address keeps the page's own; a new one can be picked.
  assert.equal((await save(s, s.user, s.ws, mine.id, "Renamed", null, [hero])).slug, mine.slug);
  assert.equal((await save(s, s.user, s.ws, mine.id, "Renamed", `new-${s.tag}`, [hero])).slug, `new-${s.tag}`);
  // Two pages with the same name saved at the same moment get different addresses.
  const both = await Promise.all([save(s, s.user, s.ws, null, `Twin ${s.tag}`, null, [hero]), save(s, s.stranger, s.other, null, `Twin ${s.tag}`, null, [hero])]);
  assert.notEqual(both[0].slug, both[1].slug);
  assert.deepEqual(both.map((b) => b.slug).sort(), [`twin-${s.tag}`, `twin-${s.tag}-2`]);
});
