// Identity on a real database (267_identity_fixes.sql): claiming a guest form keeps a workspace with anything in it;
// two people on one address never share a name; a visit crosses midnight; counts cover every visit; an erased person
// stays gone and unmailed; a guessed country never touches a saved contact; one Slack serves two workspaces.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 4 });
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());

const h = (s: string) => createHash("sha256").update(s).digest("hex");
const hash = () => h(randomUUID()).slice(0, 32);

async function workspace(role = "owner") {
  const [ws, user] = [randomUUID(), randomUUID()];
  await q(`insert into workspaces (id, name, named) values ($1, 'Acme', false)`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [user, `${user}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, $3)`, [ws, user, role]);
  return { ws, user };
}
/** A call as a signed-in person. */
async function as(user: string, sql: string, p: unknown[]) {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [user, JSON.stringify({ sub: user, role: "authenticated" })]);
    await c.query("set local role authenticated");
    const r = await c.query(sql, p);
    await c.query("commit");
    return r.rows;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}
const person = async (ws: string, email: string, more: { country?: string } = {}) =>
  (await q(`insert into contacts (workspace_id, email, email_clean, country, source) values ($1, $2, $2, $3, 'manual') returning id`, [ws, email, more.country ?? null]))[0].id as string;
async function formOf(ws: string) {
  return (await q(`insert into forms (workspace_id, name) values ($1, 'Demo') returning id`, [ws]))[0].id as string;
}
const fill = async (ws: string, form: string, contact: string | null, country: string | null = null) =>
  (await q(`insert into submissions (workspace_id, form_id, form_version, idem_key, contact_id, country) values ($1, $2, 1, $3, $4, $5) returning id`, [ws, form, hash(), contact, country]))[0].id as string;
async function siteOf(ws: string) {
  return (await q(`insert into visitor_sites (workspace_id, domain) values ($1, $2) returning id`, [ws, `${hash().slice(0, 12)}.com`]))[0].id as string;
}
type V = { day?: string; seen?: string; contact?: string; company?: string; country?: string; source?: string; referrer?: string };
const visit = async (ws: string, site: string, visitor = hash(), o: V = {}) =>
  (await q(
    `insert into site_visits (workspace_id, site_id, day, visitor, first_seen, last_seen, contact_id, company_domain, country, source, referrer, views)
     values ($1, $2, coalesce($4::date, current_date), $3, now() - coalesce($5, '0 seconds')::interval, now() - coalesce($5, '0 seconds')::interval, $6, $7, $8, coalesce($9, 'Direct'), $10, 1) returning id`,
    [ws, site, visitor, o.day ?? null, o.seen ?? null, o.contact ?? null, o.company ?? null, o.country ?? null, o.source ?? null, o.referrer ?? null],
  ))[0].id as string;

// Claiming a guest form ----------------------------------------------------------------------------------------------

async function claimWith(put: (ws: string) => Promise<unknown>) {
  const key = h(randomUUID());
  await q(`select guest_form_make('F', $1, $2, $3)`, [key, h(randomUUID()), { steps: [], page: { html: "<form></form>" } }]);
  const { ws, user } = await workspace();
  await put(ws);
  await q(`select guest_claim($1, $2)`, [key, user]);
  return (await q(`select count(*)::int n from workspaces where id = $1`, [ws]))[0].n as number;
}

test("claiming a guest form drops only a workspace with nothing in it", async () => {
  assert.equal(await claimWith(async () => {}), 0, "the empty one from sign-in");
  assert.equal(await claimWith((ws) => person(ws, "jane@acme.com")), 1, "contacts");
  assert.equal(await claimWith((ws) => siteOf(ws)), 1, "a site");
  assert.equal(await claimWith((ws) => q(`insert into suppressions (workspace_id, email_clean, reason, source) values ($1, 'x@y.com', 'unsubscribed', 'import')`, [ws])), 1, "opt-outs");
  assert.equal(await claimWith((ws) => q(`insert into workspace_billing (workspace_id, trial_ends_at, stripe_customer_id) values ($1, now(), $2) on conflict (workspace_id) do update set stripe_customer_id = excluded.stripe_customer_id`, [ws, `cus_${hash()}`])), 1, "a customer at Stripe");
});

test("a referral alone drops the sign-in's workspace, and goes to the claimed one (268)", async () => {
  const name = `a${hash().slice(0, 12)}`;
  assert.equal(await claimWith((ws) => q(`insert into workspace_referrals (workspace_id, affiliate) values ($1, $2)`, [ws, name])), 0);
  assert.equal((await q(`select count(*)::int n from workspace_referrals r join workspaces w on w.id = r.workspace_id where r.affiliate = $1`, [name]))[0].n, 1);
});

test("a referral is the server's alone (268)", async () => {
  const { user } = await workspace();
  await assert.rejects(as(user, `select * from workspace_referrals`, []), /permission denied/);
});

// Visits -------------------------------------------------------------------------------------------------------------

test("two people on one address and browser: the visit names neither, for good", async () => {
  const { ws } = await workspace();
  const [site, form, v] = [await siteOf(ws), await formOf(ws), hash()];
  const [ana, ben] = [await person(ws, "ana@a.com"), await person(ws, "ben@a.com")];
  const id = await visit(ws, site, v);
  const link = async (c: string) => (await q(`select site_visit_link($1, $2, $3) x`, [site, v, await fill(ws, form, c)]))[0].x;
  const who = async () => (await q(`select contact_id, submission_id from site_visits where id = $1`, [id]))[0];
  assert.equal(await link(ana), true);
  assert.equal(await link(ana), true, "the same person again");
  assert.equal((await who()).contact_id, ana);
  assert.equal(await link(ben), false);
  assert.deepEqual(await who(), { contact_id: null, submission_id: null });
  assert.equal(await link(ana), false, "still shared");
  assert.equal((await who()).contact_id, null);
});

test("a visit from before midnight still takes its time and its fill", async () => {
  const { ws } = await workspace();
  const [site, form, late, old] = [await siteOf(ws), await formOf(ws), hash(), hash()];
  const yesterday = (await q(`select (current_date - 1)::text d`))[0].d as string;
  const jane = await person(ws, "jane@a.com");
  const a = await visit(ws, site, late, { day: yesterday, seen: "5 minutes" });
  const b = await visit(ws, site, old, { day: yesterday, seen: "3 hours" });
  for (const v of [late, old]) await q(`select site_visit_time($1, $2, 4000)`, [site, v]);
  await q(`select site_visit_link($1, $2, $3)`, [site, late, await fill(ws, form, jane)]);
  const row = async (id: string) => (await q(`select active_ms::int, contact_id from site_visits where id = $1`, [id]))[0];
  assert.deepEqual(await row(a), { active_ms: 4000, contact_id: jane });
  assert.deepEqual(await row(b), { active_ms: 0, contact_id: null });
});

test("a failed company lookup goes back to the month", async () => {
  const { ws } = await workspace();
  await q(`select site_lookup_take($1, 5)`, [ws]);
  await q(`select site_lookup_give($1)`, [ws]);
  await q(`select site_lookup_give($1)`, [ws]);
  assert.equal((await q(`select used from site_lookup_usage where workspace_id = $1`, [ws]))[0].used, 0);
});

test("past 2,000 visits, named ones stay, counts cover all, and older ones come by the page", async () => {
  const { ws } = await workspace();
  const site = await siteOf(ws);
  const jane = await person(ws, "jane@a.com");
  await q(
    `insert into site_visits (workspace_id, site_id, day, visitor, first_seen, last_seen, country, source, referrer, views)
     select $1, $2, current_date, md5($2::uuid::text || g), now() - g * interval '1 second', now() - g * interval '1 second', case when g % 2 = 0 then 'US' else 'DE' end, 'Search', 'www.google.com', 1
     from generate_series(1, 2300) g`,
    [ws, site],
  );
  const named = await visit(ws, site, hash(), { seen: "2 hours", contact: jane, source: "AI" });
  const feed = (await q(`select site_visits_feed($1, 30) x`, [ws]))[0].x as { id: string; last_seen: string }[];
  assert.equal(feed.length, 2001);
  assert.equal(feed.at(-1)!.id, named, "the named one, older than the newest 2,000");
  const cube = (await q(`select site_visits_counts($1, 30, 'Europe/Berlin') x`, [ws]))[0].x as { n: number; country: string; source: string; named: boolean }[];
  assert.equal(cube.reduce((n, r) => n + r.n, 0), 2301);
  assert.equal(cube.filter((r) => r.named).reduce((n, r) => n + r.n, 0), 1);
  assert.equal(cube.filter((r) => r.source === "google.com" && r.country === "US").reduce((n, r) => n + r.n, 0), 1150);
  assert.ok((await q(`select site_visits_counts($1, 30, 'Nowhere/Nope') x`, [ws]))[0].x.length, "a zone that isn't one reads as UTC");
  const more = async (before: string, show = "", country = "", source = "") =>
    (await q(`select site_visits_more($1, 30, $2, $3, $4, $5) x`, [ws, before, show, country, source]))[0].x as { id: string; country: string }[];
  const older = await more(feed.at(-2)!.last_seen);
  const all = new Set([...feed, ...older].map((r) => r.id));
  assert.equal(all.size, 2301, "every visit, none skipped at the edge");
  const german = await more(new Date(Date.now() + 60_000).toISOString(), "", "DE", "google.com");
  assert.equal(german.length, 1000);
  assert.ok(german.every((r) => r.country === "DE"));
  assert.deepEqual((await more(new Date(Date.now() + 60_000).toISOString(), "forms")).map((r) => r.id), [named]);
});

// Countries ----------------------------------------------------------------------------------------------------------

test("the country a fill came from goes on the contact it made, never on a saved one", async () => {
  const { ws } = await workspace();
  const form = await formOf(ws);
  const saved = await person(ws, "saved@a.com");
  await fill(ws, form, saved, "US");
  const c = await pool.connect();
  let fresh = "";
  try {
    await c.query("begin");
    fresh = (await c.query(`insert into contacts (workspace_id, email, email_clean, source) values ($1, 'new@a.com', 'new@a.com', 'form') returning id`, [ws])).rows[0].id;
    await c.query(`insert into submissions (workspace_id, form_id, form_version, idem_key, contact_id, country) values ($1, $2, 1, $3, $4, 'DE')`, [ws, form, hash(), fresh]);
    await c.query("commit");
  } finally {
    c.release();
  }
  const country = async (id: string) => (await q(`select country from contacts where id = $1`, [id]))[0].country;
  assert.equal(await country(fresh), "DE");
  assert.equal(await country(saved), null);
});

// Erasing one person -------------------------------------------------------------------------------------------------

test("erasing a contact takes their visits' name and answers, and no sync, import or API call brings them back", async () => {
  const { ws, user } = await workspace();
  const [site, form] = [await siteOf(ws), await formOf(ws)];
  const [jane, ben] = [await person(ws, "jane@acme.com"), await person(ws, "ben@acme.com")];
  await q(`insert into consents (workspace_id, contact_id, channel, basis, status, source) values ($1, $2, 'email', 'opt_in', 'withdrawn', 'unsubscribe')`, [ws, jane]);
  await q(`insert into suppressions (workspace_id, email_clean, reason, source) values ($1, 'jane@acme.com', 'unsubscribed', 'unsubscribe')`, [ws]);
  const sub = await fill(ws, form, jane);
  const kept = await fill(ws, form, ben);
  const v = await visit(ws, site, hash(), { contact: jane });
  const src = (await q(`insert into sources (workspace_id, kind, name) values ($1, 'hubspot', 'HubSpot') returning id`, [ws]))[0].id;
  await q(`insert into source_links (workspace_id, source_id, object, external_id, local_id, last_values) values ($1, $2, 'contact', '77', $3, '{"first_name":"Jane"}')`, [ws, src, jane]);
  const mail = (await q(`insert into emails (workspace_id, kind, name, subject, html, text) values ($1, 'broadcast', 'News', '', '', '') returning id`, [ws]))[0].id;
  const message = (await q(`insert into email_messages (workspace_id, email_id, contact_id, to_email, dedupe, vars) values ($1, $2, $3, 'jane@acme.com', $4, '{"first_name":"Jane"}') returning id`, [ws, mail, jane, hash()]))[0].id;

  await as(user, `select contact_erase($1)`, [jane]);

  assert.deepEqual((await q(`select status, to_email, vars, contact_id from email_messages where id = $1`, [message]))[0], { status: "skipped", to_email: "erased", vars: null, contact_id: null });

  const count = async (sql: string, p: unknown[]) => (await q(`select count(*)::int n from ${sql}`, p))[0].n;
  assert.equal(await count(`contacts where workspace_id = $1`, [ws]), 1);
  assert.equal(await count(`submissions where id = $1`, [sub]), 0);
  assert.equal(await count(`submissions where id = $1`, [kept]), 1, "someone else's answers stay");
  assert.equal(await count(`source_links where source_id = $1`, [src]), 0);
  assert.equal(await count(`suppressions where workspace_id = $1 and email_clean = 'jane@acme.com'`, [ws]), 1, "their opt-out stays");
  assert.equal((await q(`select contact_id from site_visits where id = $1`, [v]))[0].contact_id, null);
  const feed = JSON.stringify((await q(`select site_visits_feed($1, 30) x`, [ws]))[0].x);
  assert.ok(!feed.includes("jane"));

  const rows = JSON.stringify([{ email: "Jane@Acme.com", email_clean: "jane@acme.com", first_name: "Jane", basis: "opt_in" }]);
  for (const from of ["hubspot", "csv"]) await q(`select contacts_upsert($1, $2, $3)`, [ws, from, rows]);
  await q(`insert into contacts (workspace_id, email, email_clean, source) values ($1, 'jane@acme.com', 'jane@acme.com', 'api')`, [ws]);
  assert.equal(await count(`contacts where workspace_id = $1 and email_clean = 'jane@acme.com'`, [ws]), 0);
  assert.equal(await count(`erasures where workspace_id = $1 and value_hash = sha256('jane@acme.com')`, [ws]), 1);
});

test("only an owner of the contact's workspace erases it", async () => {
  const a = await workspace();
  const other = await workspace();
  const rep = await workspace("member");
  const [jane, ben] = [await person(a.ws, "jane@acme.com"), await person(rep.ws, "ben@acme.com")];
  await assert.rejects(as(other.user, `select contact_erase($1)`, [jane]), /not found/);
  await assert.rejects(as(rep.user, `select contact_erase($1)`, [ben]), /Only owners/);
  assert.equal((await q(`select count(*)::int n from contacts where id = any($1)`, [[jane, ben]]))[0].n, 2);
});

// Slack and leftovers --------------------------------------------------------------------------------------------------

test("one Slack connected to two workspaces keeps both, and a button finds its own", async () => {
  const [a, b] = [await workspace(), await workspace()];
  const team = `T${hash().slice(0, 9)}`;
  for (const w of [a, b]) await q(`select slack_install_save($1, $2, $3, 'Acme', 'B1', $4)`, [w.ws, w.user, team, `sealed-${w.ws}`]);
  assert.equal((await q(`select count(*)::int n from slack_installs where team_id = $1`, [team]))[0].n, 2);
  for (const w of [a, b]) {
    const lead = await person(w.ws, "lead@x.com");
    assert.deepEqual((await q(`select slack_install_for($1, $2) x`, [team, lead]))[0].x, { workspace_id: w.ws, sealed: `sealed-${w.ws}` });
    assert.equal((await q(`select slack_install_for('T0', $1) x`, [lead]))[0].x, null, "another Slack's button");
  }
  assert.equal((await q(`select slack_member($1, $2) x`, [a.ws, `${a.user.toUpperCase()}@t.io`]))[0].x, a.user);
  assert.equal((await q(`select slack_member($1, $2) x`, [b.ws, `${a.user}@t.io`]))[0].x, null);
});

test("newsletter readers' details aren't open to anyone signed in", async () => {
  for (const f of ["reader_came_from(uuid, uuid)", "reader_engagement(uuid, uuid)", "issue_sent_at(uuid)", "post_at(uuid)"])
    assert.equal((await q(`select has_function_privilege('authenticated', $1, 'execute') x`, [`public.${f}`]))[0].x, false, f);
});
