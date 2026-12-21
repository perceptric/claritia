// The deploy check's view of the database (230_deploy_ledger.sql): the newest migration deploy.sh recorded, by number
// not by text, for the secret key only. /api/version reads it, and the deploy fails when it's behind the code.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import pg from "pg";
import { appliedMigration } from "../../src/lib/deployInfo.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 2 });
after(() => pool.end());

test("the ledger's newest migration goes by number, only the secret key reads it, and /api/version's reader takes it", async () => {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query("delete from claritia_ops.migrations");
    await c.query("insert into claritia_ops.migrations (name) values ('99_old.sql'), ('229_tia_chats.sql'), ('1000_later.sql'), ('notes.txt')");
    const latest = async () => (await c.query("select public.deploy_migration_latest() as v")).rows[0].v;
    assert.equal(await latest(), "1000_later.sql", "by number: 1000 after 229, and a stray name is left out");
    await c.query("delete from claritia_ops.migrations where name = '1000_later.sql'");
    assert.equal(await latest(), "229_tia_chats.sql");
    for (const role of ["anon", "authenticated"]) {
      await c.query("savepoint s");
      await c.query(`set local role ${role}`);
      await assert.rejects(c.query("select public.deploy_migration_latest()"), /permission denied/, role);
      // Back to before the role, the failed call with it.
      await c.query("rollback to savepoint s");
    }
  } finally {
    await c.query("rollback").catch(() => undefined);
    c.release();
  }
  // Outside that transaction the ledger is as the test database built it; the reader /api/version uses answers a name.
  await pool.query("insert into claritia_ops.migrations (name) values ('230_deploy_ledger.sql') on conflict do nothing");
  assert.match((await appliedMigration((fn) => pgRpc(pool)(fn, {}))) ?? "", /^\d+_[a-z0-9_]+\.sql$/);
});
