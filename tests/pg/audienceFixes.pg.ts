// Audiences' fixes on a real database (supabase/migrations/257_audience_fixes.sql): a blocked address blocks the person it
// belongs to, search finds an address as shown, exports go past 5,000 people and follow the filters on screen, an
// import clears only blank cells, its columns become fields, and a detail typed by hand outranks the next import.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 4 });
after(() => pool.end());
const OVER = 5001;

const q = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows as T[];
/** One value, asked as a signed-in member. */
async function as<T>(user: string, sql: string, p: unknown[]): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);
    await c.query("set local role authenticated");
    const r = (await c.query(sql, p)).rows[0] as { v: T };
    await c.query("commit");
    return r.v;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}

async function setup() {
  const [ws, member, outsider] = [randomUUID(), randomUUID(), randomUUID()];
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $3), ($2, $4)`, [member, outsider, `${member}@t.io`, `${outsider}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'member')`, [ws, member]);
  return { ws, member, outsider };
}
const person = async (ws: string, email: string, clean = email) => (await q<{ id: string }>(`insert into contacts (workspace_id, email, email_clean) values ($1, $2, $3) returning id`, [ws, email, clean]))[0]!.id;
const blocked = async (ws: string) => (await q<{ email_clean: string }>(`select email_clean from suppressions where workspace_id = $1 order by 1`, [ws])).map((r) => r.email_clean);
const block = (s: { ws: string; member: string }, emails: string[]) => as<number>(s.member, `select suppressions_add($1, $2) v`, [s.ws, emails]);
const unblock = (s: { ws: string; member: string }, email: string) => as<boolean>(s.member, `select suppressions_remove($1, $2) v`, [s.ws, email]);

test("blocking an address as it's shown blocks its contact, and unblocking gives both back", async () => {
  const s = await setup();
  const jane = await person(s.ws, "Jane.Doe@gmail.com", "janedoe@gmail.com");
  assert.equal(await block(s, ["Jane.Doe@gmail.com", "<ana+news@acme.io>", "a+b@yahoo.com", "not an address"]), 3);
  assert.deepEqual(await blocked(s.ws), ["a+b@yahoo.com", "ana+news@acme.io", "ana@acme.io", "jane.doe@gmail.com", "janedoe@gmail.com"]);
  const status = async () => (await q<{ v: string }>(`select contact_email_status($1, $2, 'janedoe@gmail.com') v`, [s.ws, jane]))[0]!.v;
  assert.equal(await status(), "unsubscribed");
  assert.equal(await block(s, ["jane.doe@gmail.com"]), 0, "already blocked");
  assert.equal(await unblock(s, "jane.doe@gmail.com"), true);
  assert.equal(await status(), "no consent");
  await assert.rejects(as(s.outsider, `select suppressions_add($1, $2) v`, [s.ws, ["x@acme.io"]]), /Workspace not found/);
});

test("unblocking an address never undoes an unsubscribe, a bounce or another block of the same person", async () => {
  const s = await setup();
  await q(`insert into suppressions (workspace_id, email_clean, reason, source) values ($1, 'left@gmail.com', 'unsubscribed', 'unsubscribe'), ($1, 'back@gmail.com', 'bounced', 'ses')`, [s.ws]);
  await block(s, ["l.eft@gmail.com", "b.ack@gmail.com", "two+a@acme.io", "two+b@acme.io"]);
  for (const e of ["l.eft@gmail.com", "b.ack@gmail.com", "two+a@acme.io"]) assert.equal(await unblock(s, e), true);
  assert.deepEqual(await blocked(s.ws), ["back@gmail.com", "left@gmail.com", "two+b@acme.io", "two@acme.io"]);
  assert.equal(await unblock(s, "left@gmail.com"), false);
});

test("search finds an address as it's shown", async () => {
  const s = await setup();
  await person(s.ws, "Jane.Doe+shop@gmail.com", "janedoe@gmail.com");
  await person(s.ws, "ben@acme.io");
  for (const term of ["jane.doe+shop@gmail.com", "janedoe@"]) assert.equal(await as(s.member, `select string_agg(email, ',') v from audience_people($1, $2)`, [s.ws, term]), "Jane.Doe+shop@gmail.com");
});

type Rows = { rows: { email: string; status: string }[] };
test("an export of over 5,000 people says so, and follows the search and tags in both ways out", async () => {
  const s = await setup();
  await q(`insert into contacts (workspace_id, email, email_clean) select $1, 'p' || i || '@acme.io', 'p' || i || '@acme.io' from generate_series(1, $2::int) i`, [s.ws, OVER]);
  const call = `select reader_export_rows(p_ws => $1, p_topic => null, p_segment => null, p_status => 'all', p_limit => $2, p_list => null`;
  assert.equal((await as<Rows>(s.member, `${call}) v`, [s.ws, OVER])).rows.length, OVER, "the call the last app version makes works too");
  const tag = (await q<{ id: string }>(`insert into tags (workspace_id, name) values ($1, 'vip') returning id`, [s.ws]))[0]!.id;
  await q(`insert into contact_tags (workspace_id, contact_id, tag_id) select $1, id, $2 from contacts where workspace_id = $1 and email in ('p7@acme.io', 'p8@acme.io')`, [s.ws, tag]);
  await q(`insert into suppressions (workspace_id, email_clean, reason, source) values ($1, 'p7@acme.io', 'unsubscribed', 'unsubscribe')`, [s.ws]);
  const small = await as<Rows>(s.member, `${call}, p_q => 'P7@', p_tags => $3) v`, [s.ws, OVER, [tag]]);
  assert.deepEqual(small.rows.map((r) => [r.email, r.status]), [["p7@acme.io", "unsubscribed"]]);
  const id = await as<string>(s.member, `select reader_export_start(p_ws => $1, p_topic => null, p_segment => null, p_status => 'all', p_list => null, p_q => null, p_tags => $2) v`, [s.ws, [tag]]);
  const page = (await q<{ v: Rows["rows"] }>(`select reader_export_page($1, null, 2000) v`, [id]))[0]!.v;
  assert.deepEqual(page.map((r) => r.email).sort(), ["p7@acme.io", "p8@acme.io"]);
});

test("blank cells clear, values the import couldn't use don't", async () => {
  const s = await setup();
  const id = await person(s.ws, "ana@acme.io");
  await q(`update contacts set country = 'DE', title = 'CEO', fields = '{"plan": "Pro", "city": "Bonn"}' where id = $1`, [id]);
  const clear = JSON.stringify({ cols: ["country", "title"], custom: ["plan", "city"] });
  const get = async () => (await q(`select country, title, fields from contacts where id = $1`, [id]))[0];
  await q(`select contacts_blank_clear($1, $2, $3)`, [s.ws, JSON.stringify([{ email_clean: "ana@acme.io", unread: ["country", "f.plan"] }]), clear]);
  assert.deepEqual(await get(), { country: "DE", title: null, fields: { plan: "Pro" } });
  await q(`select contacts_blank_clear($1, $2, $3)`, [s.ws, JSON.stringify([{ email_clean: "ana@acme.io" }]), clear]);
  assert.deepEqual(await get(), { country: null, title: null, fields: {} });
});

test("an import's columns become fields of their own, and the next file finds them again", async () => {
  const s = await setup();
  await as(s.member, `select audience_field_save($1, null, 'Plan', 'text', null) v`, [s.ws]);
  const labels = ["plan", "Город", "Компания", "Notes", "Notes", "Company", "2024 spend"];
  const make = () => as<string[]>(s.member, `select import_fields($1, $2) v`, [s.ws, labels]);
  const keys = await make();
  assert.deepEqual(keys, ["plan", "f", "f_2", "notes", "notes_2", "company_2", "f_2024_spend"]);
  assert.deepEqual(await make(), keys);
  assert.equal((await as<unknown[]>(s.member, `select audience_fields($1) v`, [s.ws])).length, labels.length);
  await assert.rejects(as(s.outsider, `select import_fields($1, $2) v`, [s.ws, ["X"]]), /Workspace not found/);
});

test("a detail typed by hand outranks the next import; the others still update", async () => {
  const s = await setup();
  const load = (title: string, phone: string) => q(`select contacts_upsert($1, 'import', $2)`, [s.ws, JSON.stringify([{ email: "ana@acme.io", email_clean: "ana@acme.io", title, phone }])]);
  await load("Old title", "1");
  const id = (await q<{ id: string }>(`select id from contacts where workspace_id = $1`, [s.ws]))[0]!.id;
  // The sheet sends every detail; only the title changed.
  await as(s.member, `select audience_person_update($1, $2, $3) v`, [s.ws, id, JSON.stringify({ first_name: "", title: "New title", phone: "1" })]);
  await load("Old title", "2");
  assert.deepEqual((await q(`select title, phone from contacts where id = $1`, [id]))[0], { title: "New title", phone: "2" });
});
