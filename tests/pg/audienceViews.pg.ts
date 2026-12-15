// Audiences' views on a real database (supabase/migrations/210_audience_views.sql, docs/redesign-plan.md R2): people
// come back with their tags and custom fields, a saved segment shows only its people, "Tag is" keeps people with every
// tag picked, another workspace's segment matches no one, and an outsider sees nobody.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_SIZE = 4;
const EVERYONE = 3;
const pool = new pg.Pool({ connectionString: url, max: POOL_SIZE });
after(() => pool.end());

type Row = { id: string; email: string; tags: string[]; fields: Record<string, unknown> };

async function people(user: string, ws: string, o: { segment?: string; tags?: string[]; list?: string } = {}): Promise<Row[]> {
  const c = await pool.connect();
  try {
    await c.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user]);
    await c.query(`set role authenticated`);
    return (await c.query(`select * from audience_people($1, null, null, 50, $2, 'added', true, $3, $4)`, [ws, o.list ?? null, o.segment ?? null, o.tags ?? null])).rows as Row[];
  } finally {
    await c.query(`reset role`);
    await c.query(`select set_config('request.jwt.claim.sub', '', false)`);
    c.release();
  }
}

async function setup() {
  const ws = randomUUID();
  const [member, outsider] = [randomUUID(), randomUUID()];
  await pool.query(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await pool.query(`insert into auth.users (id, email) values ($1, $2), ($3, $4)`, [member, `${member}@t.io`, outsider, `${outsider}@t.io`]);
  await pool.query(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'member')`, [ws, member]);
  const add = async (email: string, fields: Record<string, unknown>, at: string) =>
    (await pool.query(`insert into contacts (workspace_id, email, email_clean, fields, created_at) values ($1, $2, $2, $3, $4) returning id`, [ws, email, fields, at])).rows[0].id as string;
  const lee = await add("lee@acme.com", { plan: "pro" }, "2026-11-01");
  const ana = await add("ana@northwind.io", {}, "2026-11-03");
  const ben = await add("ben@ortiz.dev", { plan: "free" }, "2026-11-02");
  const tag = async (name: string) => (await pool.query(`insert into tags (workspace_id, name) values ($1, $2) returning id`, [ws, name])).rows[0].id as string;
  const [customer, vip] = [await tag("customer"), await tag("vip")];
  await pool.query(`insert into contact_tags (contact_id, tag_id, workspace_id, source) values ($1, $3, $5, 'manual'), ($1, $4, $5, 'manual'), ($2, $3, $5, 'manual')`, [lee, ana, customer, vip, ws]);
  const segment = (await pool.query(`insert into segments (workspace_id, name, rule) values ($1, 'Customers', $2) returning id`, [ws, { groups: [{ match: "all", exclude: false, conds: [{ kind: "tag", op: "is", tag: customer }] }] }])).rows[0].id as string;
  return { ws, member, outsider, lee, ana, ben, customer, vip, segment };
}

test("people come back with their tags and custom fields", async () => {
  const s = await setup();
  const rows = await people(s.member, s.ws);
  assert.deepEqual(rows.map((r) => r.id), [s.ana, s.ben, s.lee]);
  const lee = rows.find((r) => r.id === s.lee)!;
  assert.deepEqual(lee.tags, ["customer", "vip"]);
  assert.equal(lee.fields.plan, "pro");
  assert.deepEqual(rows.find((r) => r.id === s.ben)!.tags, []);
});

test("a saved segment shows only its people", async () => {
  const s = await setup();
  assert.deepEqual((await people(s.member, s.ws, { segment: s.segment })).map((r) => r.id).sort(), [s.ana, s.lee].sort());
});

test("Tag is keeps people with every tag picked", async () => {
  const s = await setup();
  assert.deepEqual((await people(s.member, s.ws, { tags: [s.customer] })).map((r) => r.id).sort(), [s.ana, s.lee].sort());
  assert.deepEqual((await people(s.member, s.ws, { tags: [s.customer, s.vip] })).map((r) => r.id), [s.lee]);
  assert.deepEqual((await people(s.member, s.ws, { segment: s.segment, tags: [s.vip] })).map((r) => r.id), [s.lee], "a segment and a tag together");
  assert.equal((await people(s.member, s.ws, { tags: [] })).length, EVERYONE, "no tags picked is no filter");
});

test("another workspace's segment matches no one, and an outsider sees nobody", async () => {
  const s = await setup();
  const other = await setup();
  assert.deepEqual(await people(s.member, s.ws, { segment: other.segment }), []);
  assert.deepEqual(await people(s.outsider, s.ws), []);
  assert.deepEqual(await people(s.outsider, s.ws, { segment: s.segment }), []);
});
