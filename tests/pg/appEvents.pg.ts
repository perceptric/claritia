// The names of events that arrive (250, docs/connect-your-app.md), against a real database: noted at most once a minute
// unless what they carry changed, kept to a workspace, limited in number, and never with a value. Needs PG_URL.

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";

const url = process.env.PG_URL;
const pool = url ? new pg.Pool({ connectionString: url, max: 4 }) : null;
after(() => pool?.end());
const q = async <T = Record<string, unknown>>(text: string, params: unknown[] = []) => (await pool!.query(text, params)).rows as T[];
const space = async () => {
  const ws = randomUUID();
  await q("insert into workspaces (id, name) values ($1, 'A')", [ws]);
  return ws;
};
const see = (ws: string, name: string, keys: string[] = [], o: { missing?: string[]; contact?: boolean; known?: boolean } = {}) => q("select app_event_seen($1, $2, $3, $4, $5, $6)", [ws, name, keys, o.missing ?? [], o.contact ?? false, o.known ?? true]);
type Row = { name: string; first_at: string | null; last_at: string | null; days: number; keys: string[]; missing: string[]; contact_at: string | null; code_at: string | null; code_file: string | null };
const list = async (ws: string) => (await q<{ r: Row[] }>("select app_events_list($1) r", [ws]))[0]!.r;

test("a name is noted with what it carried; the same call again within a minute writes nothing", { skip: !url }, async () => {
  const ws = await space();
  await see(ws, "password_reset", ["reset_link", "name"]);
  const [a] = await list(ws);
  assert.deepEqual([a!.keys, a!.days, a!.contact_at], [["name", "reset_link"], 1, null]);
  await see(ws, "password_reset", ["name", "reset_link"]);
  assert.equal((await list(ws))[0]!.last_at, a!.last_at);
  await see(ws, "password_reset", ["name"], { missing: ["reset_link"], contact: true });
  const [b] = await list(ws);
  assert.deepEqual([b!.keys, b!.missing, b!.first_at === a!.first_at, !!b!.contact_at], [["name"], ["reset_link"], true, true]);
});

test("a new day counts once", { skip: !url }, async () => {
  const ws = await space();
  await see(ws, "a");
  await q("update app_events set last_at = now() - interval '2 days', first_at = now() - interval '2 days' where workspace_id = $1", [ws]);
  await see(ws, "a");
  await see(ws, "a", ["x"]);
  assert.equal((await list(ws))[0]!.days, 2);
});

test("code added is a claim: it leaves first_at empty, and the first event keeps the file", { skip: !url }, async () => {
  const ws = await space();
  await q("select app_events_added($1, $2)", [ws, JSON.stringify([{ event: "order_placed", file: "src/a.ts" }, { event: "bad name" }, { event: "order_placed", file: "src/a.ts" }])]);
  const [a] = await list(ws);
  assert.deepEqual([(await list(ws)).length, a!.first_at, a!.code_file], [1, null, "src/a.ts"]);
  await see(ws, "order_placed", ["order"]);
  const [b] = await list(ws);
  assert.ok(b!.first_at && b!.code_at && b!.code_file === "src/a.ts" && b!.days === 1);
});

test("made-up names stop at 200, a known one always goes in, and old made-up ones make room", { skip: !url }, async () => {
  const ws = await space();
  await q("select app_event_seen($1, 'x_' || i, '{}', '{}', false, false) from generate_series(1, 210) i", [ws]);
  assert.equal((await list(ws)).length, 200);
  await see(ws, "known_one");
  assert.equal((await list(ws)).length, 201);
  await q("update app_events set last_at = now() - interval '31 days' where workspace_id = $1", [ws]);
  await see(ws, "new_name", [], { known: false });
  assert.deepEqual((await list(ws)).map((r) => r.name).sort(), ["known_one", "new_name"]);
});

test("two calls at once make one row", { skip: !url }, async () => {
  const ws = await space();
  await Promise.all(Array.from({ length: 8 }, (_, i) => see(ws, "same", [`k${i}`])));
  assert.equal((await list(ws)).length, 1);
});

test("only a member reads the list, and nobody writes it or reads the table", { skip: !url }, async () => {
  const [ws, u, stranger] = [await space(), randomUUID(), randomUUID()];
  await see(ws, "a");
  for (const id of [u, stranger]) await q("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@team.io`]);
  await q("insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'member')", [ws, u]);
  const c = await pool!.connect();
  const as = async (id: string, sql: string) => {
    await c.query("begin");
    await c.query("select set_config('request.jwt.claim.sub', $1, true)", [id]);
    await c.query("set local role authenticated");
    try {
      return (await c.query(sql, sql.includes("$1") ? [ws] : [])).rows;
    } catch (e) {
      return (e as Error).message;
    } finally {
      await c.query("rollback");
    }
  };
  try {
    assert.equal(((await as(u, "select app_events_list($1) r")) as { r: Row[] }[])[0]!.r.length, 1);
    assert.match(String(await as(stranger, "select app_events_list($1) r")), /Workspace not found/);
    assert.match(String(await as(u, "select app_event_seen($1, 'b', '{}', '{}', false, true)")), /permission denied/);
    assert.match(String(await as(u, "select app_events_added($1, '[]')")), /permission denied/);
    assert.match(String(await as(u, "select * from app_events")), /permission denied/);
  } finally {
    c.release();
  }
});
