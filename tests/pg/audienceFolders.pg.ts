// Audiences as one table (215, docs/audiences-table-plan.md): folders for lists and segments, and the table in one
// call (audiences_overview). A list counts only people not erased and shows the ad platforms it goes to; deleting a
// folder keeps what was in it; names don't repeat; outsiders see and change nothing.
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
const PEOPLE = 3;
const ON_LIST = 2;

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

type Item = { id: string; name: string; folder_id: string | null; people: number; ads?: string[]; updated_at: string };
type Overview = { everyone: number; folders: { id: string; name: string }[]; lists: Item[]; segments: Item[] };

/**
 * A workspace with three people (cy erased), the list Customers (ana, ben and cy), linked to a Meta ad account, the
 * empty list Waitlist, and the segment Tagged vip (ana).
 */
async function setup() {
  const ws = randomUUID();
  const [member, outsider] = [randomUUID(), randomUUID()];
  const tag = ws.slice(0, TAG_LENGTH);
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  // Integrations are on Starter and up (171_plan_locks.sql).
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'pro')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2), ($3, $4)`, [member, `${member}@t.io`, outsider, `${outsider}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, member]);
  const person = async (name: string) =>
    (await one<{ id: string }>(`insert into contacts (workspace_id, email, email_clean, first_name) values ($1, $2, $2, $3) returning id`, [ws, `${name}@${tag}.io`, name])).id;
  const [ana, ben, cy] = [await person("ana"), await person("ben"), await person("cy")];
  await person("dee");
  await q(`update contacts set deleted_at = now() where id = $1`, [cy]);
  const list = async (name: string) => (await one<{ id: string }>(`insert into lists (workspace_id, name) values ($1, $2) returning id`, [ws, name])).id;
  const [customers, waitlist] = [await list("Customers"), await list("Waitlist")];
  await q(`insert into list_members (list_id, contact_id, workspace_id) select $1, unnest($2::uuid[]), $3`, [customers, [ana, ben, cy], ws]);
  const vip = (await one<{ id: string }>(`insert into tags (workspace_id, name) values ($1, 'vip') returning id`, [ws])).id;
  await q(`insert into contact_tags (workspace_id, contact_id, tag_id) values ($1, $2, $3)`, [ws, ana, vip]);
  const rule = { groups: [{ match: "all", exclude: false, conds: [{ kind: "tag", op: "is", tag: vip }] }] };
  const segment = (await one<{ id: string }>(`insert into segments (workspace_id, name, rule) values ($1, 'Tagged vip', $2) returning id`, [ws, rule])).id;
  const source = (await one<{ id: string }>(`insert into sources (workspace_id, kind, name) values ($1, 'meta_ads', 'Meta') returning id`, [ws])).id;
  await q(`insert into ad_accounts (workspace_id, source_id, platform, account_id, name) values ($1, $2, 'meta_ads', '123', 'Acme')`, [ws, source]);
  await q(`insert into ad_audiences (workspace_id, list_id, source_id, platform, account_id) values ($1, $2, $3, 'meta_ads', '123')`, [ws, customers, source]);
  return { ws, member, outsider, customers, waitlist, segment };
}

const overview = async (user: string, ws: string) => (await as<{ o: Overview }>(user, `select audiences_overview($1) o`, [ws])).o;

test("the table: Everyone, every list and segment with its people, ads and folder", async () => {
  const s = await setup();
  const o = await overview(s.member, s.ws);
  assert.equal(o.everyone, PEOPLE, "the erased person doesn't count");
  assert.deepEqual(o.folders, []);
  const lists = Object.fromEntries(o.lists.map((l) => [l.name, [l.people, l.ads, l.folder_id]]));
  assert.deepEqual(lists, { Customers: [ON_LIST, ["meta_ads"], null], Waitlist: [0, [], null] });
  assert.deepEqual(
    o.segments.map((x) => [x.name, x.people]),
    [["Tagged vip", 1]],
  );
  assert.ok(o.lists.every((l) => !Number.isNaN(Date.parse(l.updated_at))));
  await failsWith(as(s.outsider, `select audiences_overview($1)`, [s.ws]), "Workspace not found");
});

test("folders: make, rename, order, move into, delete", async () => {
  const s = await setup();
  const save = async (id: string | null, name: string) => (await as<{ id: string }>(s.member, `select audience_folder_save($1, $2, $3) id`, [s.ws, id, name])).id;
  const customers = await save(null, "Customers");
  const events = await save(null, " Events ");
  await failsWith(save(null, "customers"), "folder named");
  await failsWith(save(null, "  "), "Name the folder");
  await save(events, "Events 2026");
  await as(s.member, `select audience_set_folder($1, 'list', $2, $3)`, [s.ws, s.customers, customers]);
  await as(s.member, `select audience_set_folder($1, 'segment', $2, $3)`, [s.ws, s.segment, events]);
  await failsWith(as(s.member, `select audience_set_folder($1, 'form', $2, $3)`, [s.ws, s.segment, events]), "list or a segment");
  let o = await overview(s.member, s.ws);
  assert.deepEqual(
    o.folders.map((f) => f.name),
    ["Customers", "Events 2026"],
  );
  assert.equal(o.lists.find((l) => l.id === s.customers)?.folder_id, customers);
  assert.equal(o.segments[0]?.folder_id, events);
  const moved = await as<{ ok: boolean }>(s.member, `select audience_folder_move($1, $2, 1) ok`, [s.ws, customers]);
  assert.equal(moved.ok, true);
  const stuck = await as<{ ok: boolean }>(s.member, `select audience_folder_move($1, $2, 1) ok`, [s.ws, customers]);
  assert.equal(stuck.ok, false, "the last folder can't go further down");
  o = await overview(s.member, s.ws);
  assert.deepEqual(
    o.folders.map((f) => f.name),
    ["Events 2026", "Customers"],
  );
  await as(s.member, `select audience_folder_delete($1, $2)`, [s.ws, customers]);
  o = await overview(s.member, s.ws);
  assert.equal(o.lists.find((l) => l.id === s.customers)?.folder_id, null, "the list stays, outside any folder");
  assert.equal(o.lists.length, ON_LIST);
});

test("outsiders can't make, move or delete folders", async () => {
  const s = await setup();
  const fid = (await as<{ id: string }>(s.member, `select audience_folder_save($1, null, 'Mine') id`, [s.ws])).id;
  await failsWith(as(s.outsider, `select audience_folder_save($1, null, 'Theirs')`, [s.ws]), "Workspace not found");
  await failsWith(as(s.outsider, `select audience_folder_delete($1, $2)`, [s.ws, fid]), "Workspace not found");
  await failsWith(as(s.outsider, `select audience_set_folder($1, 'list', $2, $3)`, [s.ws, s.customers, fid]), "Workspace not found");
  const other = randomUUID();
  await q(`insert into workspaces (id, name) values ($1, 'Other')`, [other]);
  const theirs = (await one<{ id: string }>(`insert into audience_folders (workspace_id, name) values ($1, 'Theirs') returning id`, [other])).id;
  await failsWith(as(s.member, `select audience_set_folder($1, 'list', $2, $3)`, [s.ws, s.customers, theirs]), "Folder not found");
  const rows = await as<{ n: number }>(s.outsider, `select count(*)::int n from audience_folders where workspace_id = $1`, [s.ws]);
  assert.equal(rows.n, 0, "outsiders read no folders");
});

test("Export CSV on a list gives only the list's people, and a big one queues for the list", async () => {
  const s = await setup();
  const out = await as<{ o: { rows: { email: string }[] } }>(s.member, `select reader_export_rows($1, null, null, 'all', 100, $2) o`, [s.ws, s.customers]);
  assert.deepEqual(out.o.rows.map((r) => r.email.split("@")[0]).sort(), ["ana", "ben"], "the erased person stays out");
  const all = await as<{ o: { rows: unknown[] } }>(s.member, `select reader_export_rows($1, null, null, 'all', 100) o`, [s.ws]);
  assert.equal(all.o.rows.length, PEOPLE, "with no list it's everyone, as before");
  const eid = (await as<{ id: string }>(s.member, `select reader_export_start($1, null, null, 'all', $2) id`, [s.ws, s.customers])).id;
  const got = await one<{ g: { what: string; list_id: string } }>(`select reader_export_get($1) g`, [eid]);
  assert.equal(got.g.what, "Customers");
  const page = await one<{ p: unknown[] }>(`select reader_export_page($1, null, 100) p`, [eid]);
  assert.equal(page.p.length, ON_LIST);
  await q(`delete from lists where id = $1`, [s.customers]);
  assert.equal((await q(`select 1 from reader_exports where id = $1`, [eid])).length, 0, "deleting the list takes its export, so it never widens");
  await failsWith(as(s.member, `select reader_export_rows($1, null, null, 'all', 100, $2)`, [s.ws, randomUUID()]), "List not found");
  await failsWith(as(s.outsider, `select reader_export_rows($1, null, null, 'all', 100, $2)`, [s.ws, s.waitlist]), "Workspace not found");
});
