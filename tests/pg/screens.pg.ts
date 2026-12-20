// The screens' read functions return the fields the screens use (src/components/app/views).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import pg from "pg";
import { uuid7 } from "../../collect/ids.ts";
import { accountForDomain } from "../../src/lib/company/accounts.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 2 });
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());

test("visitors, accounts, account page, timeline and site health", async () => {
  const ws = uuid7();
  const user = uuid7();
  await q(`insert into workspaces (id, name) values ($1, 'screens test')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [user, `${user}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, user]);
  const site = (await q(`insert into sites (workspace_id, domain) values ($1, $2) returning id`, [ws, `scr-${ws.slice(-8)}.com`]))[0].id;
  const acc = (await accountForDomain(pool, ws, `wayne-${ws.slice(-6)}.com`))!;
  await q(`update accounts set name = 'Wayne', fit = 80, intent = 55, priority = 44.0, stage = 'researching', temperature = 'hot', why_now = 'This week: read pricing.', firmo = '{"industry":"Steel","employees":900,"size":"501-1,000","country":"US"}', firmo_at = now(), last_signal_at = now() where id = $1`, [acc]);
  const person = uuid7();
  await q(`insert into persons (id, workspace_id, primary_email) values ($1, $2, 'bruce@wayne.com')`, [person, ws]);
  const s = uuid7();
  await q(`insert into sessions (id, workspace_id, site_id, started_at, ended_at, policy, cookieless_key, account_id, account_source, person_id, person_level, pageviews, engaged_s, ref_class, referrer_host, country)
           values ($1, $2, $3, now() - interval '10 minutes', now(), 'notice', '\\x01', $4, 'email', $5, 'asserted', 4, 95, 'search', 'google.com', 'US')`, [s, ws, site, acc, person]);
  for (const [i, p] of ["/", "/pricing", "/security", "/docs/a"].entries())
    await q(`insert into events (id, workspace_id, session_id, day, kind, path, server_at) values ($1, $2, $3, current_date, 'view', $4, now() - make_interval(secs => $5))`, [uuid7(), ws, s, p, 60 - i * 10]);
  await q(`insert into signals (workspace_id, account_id, person_id, kind, weight, at, dedupe_key, evidence) values ($1, $2, $3, 'page_pricing', 10, now(), $4, $5)`, [ws, acc, person, `k-${s}`, JSON.stringify({ session_id: s })]);

  const c = await pool.connect();
  try {
    await c.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user]);
    const rpc = async (fn: string, args: unknown[]) => (await c.query(`select ${fn}(${args.map((_, i) => `$${i + 1}`).join(", ")}) as r`, args)).rows[0].r;

    const [v] = await rpc("visitors_live", [ws, 24, 100]);
    for (const k of ["id", "device_id", "started_at", "account_id", "account_name", "account_domain", "account_source", "person_email", "person_level", "pageviews", "engaged_s", "pages", "page_times", "ref_class", "referrer_host", "country"]) assert.ok(k in v, `visitors_live.${k}`);
    assert.deepEqual(v.pages, ["/", "/pricing", "/security", "/docs/a"]);
    assert.equal(v.page_times.length, 4);

    for (const view of ["all", "hot", "evaluating", "new", "fit_quiet"]) await rpc("accounts_list", [ws, view, 50]);
    const [a] = await rpc("accounts_list", [ws, "hot", 50]);
    for (const k of ["id", "name", "domain", "fit", "intent", "priority", "stage", "temperature", "why_now", "last_signal_at", "industry", "size", "country", "people", "sessions_7d", "feedback"]) assert.ok(k in a, `accounts_list.${k}`);
    assert.deepEqual([a.name, a.people, a.sessions_7d], ["Wayne", 1, 1]);

    const d = await rpc("account_detail", [acc]);
    assert.equal(d.account.name, "Wayne");
    assert.ok(!("workspace_id" in d.account));
    assert.deepEqual(d.people.map((p: { email: string }) => p.email), ["bruce@wayne.com"]);
    assert.equal(d.signals[0].kind, "page_pricing");
    assert.deepEqual(Object.keys(d.unknown).sort(), ["devices", "sessions"]);

    const [t] = await rpc("account_timeline", [acc, 50]);
    assert.equal(t.events.length, 4);
    assert.deepEqual(t.signals, ["page_pricing"]);

    const [h] = await rpc("site_health", [ws]);
    for (const k of ["domain", "site_key", "proxy_secret", "install_mode", "last_event_at", "paused", "sessions_24h", "identified_24h", "with_account_24h"]) assert.ok(k in h, `site_health.${k}`);
    assert.equal(h.sessions_24h, 1);

    await rpc("set_icp", [ws, JSON.stringify({ industries: { values: ["Steel"], weight: 50 } })]);
    assert.equal((await q(`select count(*)::int n from jobs where workspace_id = $1 and kind = 'score_account'`, [ws]))[0].n, 1, "every account is rescored");
  } finally {
    await c.query(`select set_config('request.jwt.claim.sub', '', false)`);
    c.release();
  }
});

// How a visitor was matched (039): a form in this visit, an older link on the device, or nothing that counts.
test("visitors_live says who a visitor is and how they were matched", async () => {
  const ws = uuid7();
  const user = uuid7();
  await q(`insert into workspaces (id, name) values ($1, 'match test')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [user, `${user}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, user]);
  const site = (await q(`insert into sites (workspace_id, domain) values ($1, $2) returning id`, [ws, `mt-${ws.slice(-8)}.com`]))[0].id;
  const person = async (email: string, display: string | null = null) => {
    const id = uuid7();
    await q(`insert into persons (id, workspace_id, primary_email, display_name) values ($1, $2, $3, $4)`, [id, ws, email, display]);
    return id;
  };
  const devices = new Set<string>();
  const visit = async (personId: string | null, device: string, minsAgo: number) => {
    if (!devices.has(device)) {
      await q(`insert into devices (id, workspace_id, site_id) values ($1, $2, $3)`, [device, ws, site]);
      devices.add(device);
    }
    const id = uuid7();
    await q(`insert into sessions (id, workspace_id, site_id, device_id, started_at, ended_at, policy, cookieless_key, person_id, person_level, pageviews, engaged_s)
             values ($1, $2, $3, $4, now() - make_interval(mins => $5), now(), 'notice', '\\x01', $6, $7, 1, 5)`, [id, ws, site, device, minsAgo, personId, personId ? "asserted" : null]);
    return id;
  };
  const evidence = async (source: string, device: string, session: string | null, opts: { stitched?: boolean; revoked?: boolean; ignored?: string; minsAgo?: number } = {}) => {
    const id = uuid7();
    await q(`insert into identity_evidence (id, workspace_id, site_id, device_id, session_id, source, level, identifiers, server_at, stitched_at, revoked_at, ignored)
             values ($1, $2, $3, $4, $5, $6, 'asserted', '[{"kind":"email","value":"x@y.com"}]', now() - make_interval(mins => $7), $8, $9, $10)`,
      [id, ws, site, device, session, source, opts.minsAgo ?? 1, opts.stitched === false ? null : new Date(), opts.revoked ? new Date() : null, opts.ignored ?? null]);
    return id;
  };
  const link = async (device: string, personId: string, ev: string, minsAgo: number) =>
    q(`insert into device_links (id, workspace_id, device_id, person_id, level, from_at, evidence_id) values ($1, $2, $3, $4, 'asserted', now() - make_interval(mins => $5), $6)`, [uuid7(), ws, device, personId, minsAgo, ev]);

  // 1. Filled the form during this visit, and has a contact with a name and title.
  const jane = await person("jane@acme.com", "J. Doe");
  const d1 = uuid7();
  const s1 = await visit(jane, d1, 5);
  const e1 = await evidence("form", d1, s1);
  await link(d1, jane, e1, 1);
  await q(`insert into contacts (workspace_id, person_id, email, email_clean, first_name, last_name, title) values ($1, $2, 'jane@acme.com', 'jane@acme.com', 'Jane', 'Doe', 'VP Marketing')`, [ws, jane]);

  // 2. Came back on the same device: matched by the earlier booking, not in this visit. Contact deleted: display name.
  const raj = await person("raj@acme.com", "Raj");
  const d2 = uuid7();
  const old = await visit(raj, d2, 600);
  const e2 = await evidence("booking", d2, old, { minsAgo: 590 });
  await link(d2, raj, e2, 590);
  await q(`insert into contacts (workspace_id, person_id, email, email_clean, first_name, deleted_at) values ($1, $2, 'raj@acme.com', 'raj@acme.com', 'Rajesh', now())`, [ws, raj]);
  const s2 = await visit(raj, d2, 3);
  // A form heard in this visit that stitch hasn't processed yet, and one it ignored, don't count.
  await evidence("form", d2, s2, { stitched: false });
  await evidence("form", d2, s2, { ignored: "policy" });

  // 3. The only evidence was revoked (Unlink): no source, even though the session still names the person.
  const kim = await person("kim@initech.com");
  const d3 = uuid7();
  const s3 = await visit(kim, d3, 2);
  const e3 = await evidence("identify", d3, s3, { revoked: true });
  await link(d3, kim, e3, 2);

  // 4. Anonymous: evidence on the device but no person on the session.
  const d4 = uuid7();
  const s4 = await visit(null, d4, 1);
  await evidence("form", d4, s4);

  const c = await pool.connect();
  try {
    await c.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user]);
    const rows = (await c.query(`select visitors_live($1, 24, 100) as r`, [ws])).rows[0].r as Record<string, unknown>[];
    const by = Object.fromEntries(rows.map((r) => [r.id as string, r]));
    for (const k of ["contact_id", "person_name", "person_title", "match_source", "matched_here"]) assert.ok(k in by[s1]!, `visitors_live.${k}`);

    assert.equal(by[s1]!.person_name, "Jane Doe");
    assert.equal(by[s1]!.person_title, "VP Marketing");
    assert.ok(by[s1]!.contact_id);
    assert.deepEqual([by[s1]!.match_source, by[s1]!.matched_here], ["form", true]);

    assert.equal(by[s2]!.person_name, "Raj", "a deleted contact isn't shown");
    assert.equal(by[s2]!.contact_id, null);
    assert.deepEqual([by[s2]!.match_source, by[s2]!.matched_here], ["booking", false], "unstitched and ignored forms don't count");

    assert.deepEqual([by[s3]!.match_source, by[s3]!.matched_here], [null, false], "revoked evidence doesn't count");
    assert.equal(by[s3]!.person_name, null);

    assert.deepEqual([by[s4]!.person_name, by[s4]!.match_source, by[s4]!.matched_here], [null, null, false], "no person, no match");
  } finally {
    await c.query(`select set_config('request.jwt.claim.sub', '', false)`);
    c.release();
  }
});
