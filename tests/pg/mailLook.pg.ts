// mail_look (246): what an email to someone who filled a form wears. The team's name, logo and colors, the form as it's
// published, never another workspace's form, and only for the server.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import pg from "pg";
import { uuid7 } from "./ids.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 2 });
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());

const look = async (ws: string, form: string | null) => (await q(`select mail_look($1, $2) l`, [ws, form]))[0]?.l;

test("the look is the form's brand, then the workspace's, and a form elsewhere is left out", async () => {
  const [ws, other, kit, kit2, form] = [uuid7(), uuid7(), uuid7(), uuid7(), uuid7()];
  await q(`insert into workspaces (id, name) values ($1, 'Northwind'), ($2, 'Else')`, [ws, other]);
  assert.deepEqual(await look(ws, null), { name: "Northwind", logo: null, tokens: {}, form: null }, "no brand yet");
  await q(`insert into brand_kits (id, workspace_id, name, tokens, logo_url) values ($1, $3, 'Main', '{"accent":"#3450d1"}', 'https://x.co/l.png'), ($2, $3, 'Event', '{"accent":"#aa0000"}', null)`, [kit, kit2, ws]);
  await q(`update workspaces set brand_kit_id = $1 where id = $2`, [kit, ws]);
  await q(`insert into forms (id, workspace_id, name, slug, draft) values ($1, $2, 'Demo', $3, '{"title":"Draft"}')`, [form, ws, `demo-${form.slice(-8)}`]);
  const a = await look(ws, form);
  assert.equal(a.tokens.accent, "#3450d1");
  assert.equal(a.logo, "https://x.co/l.png");
  assert.deepEqual(a.form, { name: "Demo", body: { title: "Draft" } }, "not published yet: the draft");
  await q(`update forms set brand_kit_id = $1 where id = $2`, [kit2, form]);
  assert.equal((await look(ws, form)).tokens.accent, "#aa0000");
  assert.equal((await look(other, form)).form, null);
  assert.equal(await look(uuid7(), null), null);
});

test("only the server reads it", async () => {
  const r = (await q(`select has_function_privilege('authenticated', 'mail_look(uuid, uuid)', 'execute') a, has_function_privilege('anon', 'mail_look(uuid, uuid)', 'execute') b, has_function_privilege('service_role', 'mail_look(uuid, uuid)', 'execute') c`))[0];
  assert.deepEqual(r, { a: false, b: false, c: true });
});
