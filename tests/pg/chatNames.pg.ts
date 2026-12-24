// Chats in groups with names of their own (235_chat_names.sql): old chats start unnamed and unpinned, only the known
// topics are kept, and a person still reads only their own.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import pg from "pg";
import { uuid7 } from "./ids.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 2 });
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());

async function chat() {
  const [ws, user, id] = [uuid7(), uuid7(), uuid7()];
  await q(`insert into workspaces (id, name) values ($1, 'Chat Co')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [user, `${user}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, user]);
  await q(`insert into agent_chats (id, workspace_id, user_id, title) values ($1, $2, $3, 'how do i')`, [id, ws, user]);
  return { ws, user, id };
}

test("a chat starts without a topic, a name from Tia or a pin", async () => {
  const { id } = await chat();
  assert.deepEqual(await q(`select topic, named_at, renamed, pinned_at from agent_chats where id = $1`, [id]), [{ topic: null, named_at: 0, renamed: false, pinned_at: null }]);
});

test("only the known topics are kept", async () => {
  const { id } = await chat();
  for (const t of ["campaigns", "emails", "forms", "social", "blog", "audiences", "other"]) await q(`update agent_chats set topic = $2 where id = $1`, [id, t]);
  await assert.rejects(q(`update agent_chats set topic = 'deals' where id = $1`, [id]), /check constraint/);
});

test("a signed-in person reads their own chat's name and pin, never another's", async () => {
  const [a, b] = [await chat(), await chat()];
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [a.user]);
    await c.query("set local role authenticated");
    const rows = (await c.query(`select id, topic, pinned_at from agent_chats where id = any($1)`, [[a.id, b.id]])).rows;
    assert.deepEqual(rows.map((r) => r.id), [a.id]);
  } finally {
    await c.query("rollback");
    c.release();
  }
});
