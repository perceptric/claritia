// Draft revisions (supabase/migrations/177_draft_rev.sql): a save that read an older revision is refused when someone
// else saved since, and leaves their copy as it is; the same person's saves (another tab, Tia) never conflict; a save
// with no revision works as before.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import pg from "pg";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_SIZE = 2;
const SAVES_SINCE = 3;
const pool = new pg.Pool({ connectionString: url, max: POOL_SIZE });
let c: pg.PoolClient;
const q = async (sql: string, p: unknown[] = []) => (await c.query(sql, p)).rows;
before(async () => {
  c = await pool.connect();
});
after(async () => {
  c.release();
  await pool.end();
});
const as = (user: string) => q(`select set_config('request.jwt.claim.sub', $1, false)`, [user]);

async function workspace() {
  const ws = randomUUID();
  const lena = randomUUID();
  const sam = randomUUID();
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2), ($3, $4)`, [lena, `${lena}@t.io`, sam, `${sam}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'member'), ($1, $3, 'member')`, [ws, lena, sam]);
  return { ws, lena, sam };
}
const doc = (word: string) => ({ v: 1, sections: [], word });
const save = async (ws: string, id: string | null, word: string, rev: number | null = null) => (await q(`select email_draft_save($1, $2, 'Spring', $3, '', $4, $5) id`, [ws, id, word, doc(word), rev]))[0].id as string;
const row = async (id: string) => (await q(`select subject, draft_rev from emails where id = $1`, [id]))[0] as { subject: string; draft_rev: number };
/** Fails with an error whose message holds these words. */
const failsWith = (p: Promise<unknown>, words: string) => assert.rejects(p, (e: Error) => e.message.includes(words));

test("someone else saved since: the stale save is refused and their copy stays", async () => {
  const { ws, lena, sam } = await workspace();
  await as(lena);
  const id = await save(ws, null, "first");
  const read = (await row(id)).draft_rev;
  await as(sam);
  await save(ws, id, "Sam's", read);
  await as(lena);
  await failsWith(save(ws, id, "Lena's", read), "Changed elsewhere");
  assert.equal((await row(id)).subject, "Sam's");
  // With the revision she reads now, her save goes.
  await save(ws, id, "Lena's", (await row(id)).draft_rev);
  assert.equal((await row(id)).subject, "Lena's");
});

test("the same person's saves never conflict, and a save with no revision works as before", async () => {
  const { ws, lena, sam } = await workspace();
  await as(lena);
  const id = await save(ws, null, "first");
  const read = (await row(id)).draft_rev;
  await save(ws, id, "from Tia");
  await save(ws, id, "from her editor", read);
  assert.equal((await row(id)).subject, "from her editor");
  await as(sam);
  await save(ws, id, "no revision");
  const r = await row(id);
  assert.deepEqual([r.subject, r.draft_rev], ["no revision", read + SAVES_SINCE]);
});
