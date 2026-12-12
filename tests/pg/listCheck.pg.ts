// Check list on a real database (supabase/migrations/175_list_checks.sql, worker-intel/jobs/listCheck.ts): two clicks
// at once start one run; the worker checks the list a page at a time and goes on in the bulk lane where it stopped;
// a domain with no answer leaves its people as they were and counts as unknown; Leave out invalid acts once and only
// for the owner; marketing skips invalid addresses while a meeting or workflow email still goes.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";
import type { DnsLookup } from "../../src/lib/email/check.ts";
import type { Job } from "../../src/lib/jobs.ts";
import { listCheck } from "../../worker-intel/jobs/listCheck.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_SIZE = 6;
const pool = new pg.Pool({ connectionString: url, max: POOL_SIZE });
const rpc = pgRpc(pool);
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
const one = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await q(sql, p))[0] as T;
after(() => pool.end());

const MAIL_PRIORITY = 10;
const TAG_LENGTH = 8;
const MAX_ATTEMPTS = 5;
const VALID_IN_LIST = 2;
const EACH_OTHER = 1;
const SMALL_PAGE = 2;
const PEOPLE_IN_LIST = 5;
const dnsError = (code: string) => Object.assign(new Error(code), { code });

/** Each run's domains are new, so answers kept by an earlier run don't leak in. `good` takes mail, `dead` has none,
 * `flaky` times out. */
const domains = (tag: string) => ({ good: `good-${tag}.io`, dead: `dead-${tag}.io`, flaky: `flaky-${tag}.io` });
function fakeDns(d: ReturnType<typeof domains>, asked: string[] = []): DnsLookup {
  const mx = async (name: string) => {
    asked.push(name);
    if (name === d.good) return [{ exchange: `mx.${name}`, priority: MAIL_PRIORITY }];
    throw dnsError(name === d.flaky ? "ETIMEOUT" : "ENOTFOUND");
  };
  const none = async (name: string): Promise<string[]> => {
    throw dnsError(name === d.flaky ? "ETIMEOUT" : "ENOTFOUND");
  };
  return { mx, a: none, aaaa: none };
}

/** A workspace with an owner and a member, a list of five (two good, one shared inbox, one dead, one flaky). */
async function setup() {
  const ws = randomUUID();
  const owner = randomUUID();
  const member = randomUUID();
  const tag = ws.slice(0, TAG_LENGTH);
  const d = domains(tag);
  const dom = `w${tag}.acme.com`;
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2), ($3, $4)`, [owner, `${owner}@t.io`, member, `${member}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'member')`, [ws, owner, member]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'pro')`, [ws]);
  await q(`insert into sending_domains (workspace_id, domain, mail_from, tracking_host, status) values ($1, $2, $3, $4, 'verified')`, [ws, dom, `bounce.${dom}`, `t.${dom}`]);
  await q(`insert into send_settings (workspace_id, from_name, from_email, address, quiet_start, quiet_end) values ($1, 'Juniper', $2, '14 Elm St', 0, 0)`, [ws, `news@${dom}`]);
  const list = (await one<{ id: string }>(`insert into lists (workspace_id, name) values ($1, 'Workshop') returning id`, [ws])).id;
  const person = async (email: string, cls = "work") => {
    const id = (await one<{ id: string }>(`insert into contacts (workspace_id, email, email_clean, email_class, country) values ($1, $2, $2, $3, 'US') returning id`, [ws, email, cls])).id;
    await q(`insert into consents (workspace_id, contact_id, channel, basis, status, source) values ($1, $2, 'email', 'opt_in', 'granted', 'form')`, [ws, id]);
    await q(`insert into list_members (list_id, contact_id, workspace_id) values ($1, $2, $3)`, [list, id, ws]);
    return id;
  };
  const ids = {
    ana: await person(`ana@${d.good}`),
    ben: await person(`ben@${d.good}`),
    info: await person(`info@${d.good}`, "role"),
    dead: await person(`cy@${d.dead}`),
    flaky: await person(`dee@${d.flaky}`),
  };
  return { ws, owner, member, list, ids, d };
}
type Setup = Awaited<ReturnType<typeof setup>>;

const as = async <T>(user: string, sql: string, p: unknown[]): Promise<T> => {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);
    const r = (await c.query(sql, p)).rows[0] as T;
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
};
const start = async (s: Setup, user = s.member) => (await as<{ id: string }>(user, `select list_check_start($1, $2) id`, [s.ws, s.list])).id;
const clean = async (s: Setup, check: string, user = s.owner) => (await as<{ n: number }>(user, `select list_check_clean($1, $2) n`, [s.ws, check])).n;
/** The call fails with an error whose message holds these words. */
const failsWith = (p: Promise<unknown>, words: string) => assert.rejects(p, (e: Error) => e.message.includes(words));
const job = (s: Setup, payload: Record<string, unknown>): Job => ({ id: randomUUID(), workspace_id: s.ws, kind: "list_check", key: String(payload.check), payload, attempts: 1, max_attempts: MAX_ATTEMPTS });
const run = (s: Setup, payload: Record<string, unknown>, o: { pageSize?: number; roundMs?: number; asked?: string[] } = {}) =>
  listCheck(rpc, { dns: fakeDns(s.d, o.asked), pageSize: o.pageSize, roundMs: o.roundMs })(job(s, payload), new AbortController().signal);
const checkRow = (id: string) => one<{ status: string; total: number; valid: number; risky: number; invalid: number; unknown: number; cleaned: number | null }>(`select * from list_checks where id = $1`, [id]);
const checks = async (s: Setup) =>
  Object.fromEntries((await q(`select id, email_check, email_check_reason from contacts where workspace_id = $1`, [s.ws])).map((r) => [r.id, [r.email_check, r.email_check_reason]]));

test("two clicks at once start one run and queue one job in the bulk lane", async () => {
  const s = await setup();
  const [a, b] = await Promise.all([start(s), start(s)]);
  assert.equal(a, b);
  const jobs = await q(`select payload, priority from jobs where workspace_id = $1 and kind = 'list_check'`, [s.ws]);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0]!.payload.lane, "bulk");
  assert.equal((await checkRow(a)).total, PEOPLE_IN_LIST);
  await failsWith(as(randomUUID(), `select list_check_start($1, $2)`, [s.ws, s.list]), "Workspace not found");
});

test("each person gets a check; a domain with no answer leaves them unchecked and counts as unknown", async () => {
  const s = await setup();
  const id = await start(s);
  await run(s, { check: id });
  const got = await checks(s);
  assert.deepEqual(got[s.ids.ana], ["valid", "ok"]);
  assert.deepEqual(got[s.ids.info], ["risky", "shared_inbox"]);
  assert.deepEqual(got[s.ids.dead], ["invalid", "no_domain"]);
  assert.deepEqual(got[s.ids.flaky], [null, null], "a timeout never makes an address Invalid");
  const k = await checkRow(id);
  assert.deepEqual([k.status, k.total, k.valid, k.risky, k.invalid, k.unknown], ["done", PEOPLE_IN_LIST, VALID_IN_LIST, EACH_OTHER, EACH_OTHER, EACH_OTHER]);
  const kept = await q(`select domain, status from email_domain_checks where domain = any($1) order by domain`, [[s.d.good, s.d.dead, s.d.flaky]]);
  assert.deepEqual(
    kept.map((r) => [r.domain, r.status]),
    [
      [s.d.dead, "no_domain"],
      [s.d.good, "ok"],
    ],
    "unknown is never kept, so the next check asks again",
  );
  // A second check asks DNS only about the domain that gave no answer.
  const asked: string[] = [];
  const again = await start(s);
  assert.notEqual(again, id, "a finished run doesn't block a new one");
  await run(s, { check: again }, { asked });
  assert.deepEqual([...new Set(asked)], [s.d.flaky]);
});

test("a long list goes a page at a time and carries on in the bulk lane where it stopped", async () => {
  const s = await setup();
  const id = await start(s);
  await q(`delete from jobs where workspace_id = $1 and kind = 'list_check'`, [s.ws]);
  // Out of time at once: the rest is queued in the bulk lane, from where it stopped.
  await run(s, { check: id, after: s.ids.ana }, { pageSize: SMALL_PAGE, roundMs: 0 });
  const next = await one<{ payload: { check: string; after: string | null; lane: string } }>(`select payload from jobs where workspace_id = $1 and kind = 'list_check' and status = 'queued'`, [s.ws]);
  assert.deepEqual(next.payload, { check: id, after: s.ids.ana, lane: "bulk" });
  assert.equal((await checkRow(id)).status, "queued", "nothing checked yet");
  // With time: three small pages in one round, then the end.
  await run(s, { check: id }, { pageSize: SMALL_PAGE });
  const k = await checkRow(id);
  assert.deepEqual([k.status, k.valid, k.risky, k.invalid, k.unknown], ["done", VALID_IN_LIST, EACH_OTHER, EACH_OTHER, EACH_OTHER]);
});

test("Leave out invalid: owner only, after the run, and twice is once", async () => {
  const s = await setup();
  const id = await start(s);
  await failsWith(clean(s, id), "still running");
  await run(s, { check: id });
  await failsWith(clean(s, id, s.member), "Only the workspace owner");
  assert.equal(await clean(s, id), 1);
  assert.equal(await clean(s, id), 1, "the second click reports the first");
  const sup = await q(`select email_clean, reason, source from suppressions where workspace_id = $1`, [s.ws]);
  assert.deepEqual(
    sup.map((r) => [r.email_clean, r.reason, r.source]),
    [[`cy@${s.d.dead}`, "cleaned", "list_check"]],
  );
  assert.equal((await checkRow(id)).cleaned, 1);
  assert.equal((await one<{ n: number }>(`select count(*)::int n from audit_log where workspace_id = $1 and action = 'list.cleaned'`, [s.ws])).n, 1);
});

test("marketing skips invalid addresses and the preview counts them; other emails still go", async () => {
  const s = await setup();
  const id = await start(s);
  await run(s, { check: id });
  const counts = (await one<{ p: Record<string, number> }>(`select email_audience_counts($1, $2, false, null) p`, [s.ws, [s.list]])).p;
  assert.equal(counts.invalid, 1);
  assert.equal(counts.ready, PEOPLE_IN_LIST - 1);
  const reason = async (marketing: boolean) => {
    const email = (await one<{ id: string }>(`insert into emails (workspace_id, name, kind, subject, html, text, status, marketing) values ($1, 'E', 'broadcast', 'Hi', '<p>Hi</p>', 'Hi', 'sent', $2) returning id`, [s.ws, marketing])).id;
    const msg = (await one<{ id: string }>(`insert into email_messages (workspace_id, email_id, contact_id, to_email, dedupe) values ($1, $2, $3, $4, $5) returning id`, [s.ws, email, s.ids.dead, `cy@${s.d.dead}`, randomUUID()])).id;
    return (await one<{ g: { reason: string } | null }>(`select email_guard($1) g`, [msg])).g?.reason ?? null;
  };
  assert.equal(await reason(true), "invalid_address");
  assert.equal(await reason(false), null, "a meeting or workflow email still goes");
});
