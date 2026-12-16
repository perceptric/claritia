// Landing pages on your own site on a real database (supabase/migrations/213_landing_sites.sql): only a member of
// the page's workspace sets where it lives, and the address is cleaned to host and path; a fill on the page's own
// address (or on the workspace's link domain) counts as a sign-up once, as /l/<slug> fills always did; and a member
// reads a WordPress or Shopify connection but never its secret.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_SIZE = 4;
const pool = new pg.Pool({ connectionString: url, max: POOL_SIZE });
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
const one = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await q(sql, p))[0] as T;
after(() => pool.end());

const TAG_LENGTH = 8;
const TWO = 2;
const THREE = 3;
const SEALED = "v1:aXY=:dGFn:c2VjcmV0";
// Postgres refusing a column or table: "permission denied for table site_connections" matches; "relation x does not
// exist" doesn't. https://regex101.com/?regex=permission%20denied&testString=permission%20denied%20for%20table%20site_connections
const DENIED = /permission denied/;

async function setup() {
  const ws = randomUUID();
  const other = randomUUID();
  const user = randomUUID();
  const stranger = randomUUID();
  const tag = ws.slice(0, TAG_LENGTH);
  await q(`insert into workspaces (id, name) values ($1, 'Juniper'), ($2, 'Elsewhere')`, [ws, other]);
  await q(`insert into auth.users (id, email) values ($1, $2), ($3, $4)`, [user, `${user}@t.io`, stranger, `${stranger}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'member'), ($3, $4, 'owner')`, [ws, user, other, stranger]);
  const form = (await one<{ id: string }>(`insert into forms (workspace_id, name, status, version) values ($1, 'Free class', 'live', 1) returning id`, [ws])).id;
  await q(`insert into form_versions (form_id, workspace_id, version, body) values ($1, $2, 1, '{}')`, [form, ws]);
  return { ws, other, user, stranger, tag, form };
}
type S = Awaited<ReturnType<typeof setup>>;

/** Run as a signed-in person (auth.uid() is `user`) and keep what it did. */
const as = async <T = unknown>(user: string, sql: string, p: unknown[] = []): Promise<T> => {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);
    const r = (await c.query(sql, p)).rows[0] as { r: T } | undefined;
    await c.query("commit");
    return r?.r as T;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
};

/** Run under a database role (as the app's API does for signed-in people and visitors), then undo. */
const asRole = async <T>(role: "authenticated" | "anon", user: string | null, run: (c: pg.PoolClient) => Promise<T>): Promise<T> => {
  const c = await pool.connect();
  try {
    await c.query("begin");
    if (user) await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);
    await c.query(`set local role ${role}`);
    return await run(c);
  } finally {
    await c.query("rollback");
    c.release();
  }
};

const says = (text: string) => (e: unknown) => e instanceof Error && e.message.includes(text);
type Target = { target: string; target_url: string | null; remote_id: string | null; target_ok: boolean | null };
const setTarget = (user: string, id: string, target: string, u: string | null, remote: string | null = null) =>
  as<Target>(user, `select landing_page_set_target($1, $2, $3, $4) as r`, [id, target, u, remote]);
const page = (id: string) => one<{ signups: number; target: string; target_url: string | null; remote_id: string | null; target_ok: boolean | null }>(`select signups, target, target_url, remote_id, target_ok from landing_pages where id = $1`, [id]);
const fill = (form: string, pageUrl: string) =>
  one(`select form_submit($1, 1, $2, '{}'::jsonb, $3::jsonb, null, '{}'::jsonb, null, null, false) as r`, [form, randomUUID(), JSON.stringify({ page: pageUrl })]);

/** A live page with the team's form on it. */
async function livePage(s: S, name = `Spring ${s.tag}`) {
  const blocks = [{ id: "h1", type: "hero", heading: "Hi", line: "", button: "Go", link: "#form" }, { id: "f1", type: "form", heading: "", line: "", formId: s.form }];
  const p = await as<{ id: string; slug: string }>(s.user, `select landing_page_save($1, null, $2, null, $3::jsonb) as r`, [s.ws, name, JSON.stringify({ v: 1, blocks })]);
  await as(s.user, `select landing_page_publish($1, true) as r`, [p.id]);
  return p;
}

test("only a member of the page's workspace sets where it lives, and the address is cleaned", async () => {
  const s = await setup();
  const p = await livePage(s);
  const t = await setTarget(s.user, p.id, "path", `HTTPS://Acme-${s.tag}.com/Spring/?utm_source=x#top`);
  assert.equal(t.target, "path");
  assert.equal(t.target_url, `acme-${s.tag}.com/Spring`, "host lower-case, the path as typed, no query or trailing slash");
  assert.equal(t.remote_id, null, "only WordPress and Shopify keep a remote id");
  await assert.rejects(setTarget(s.stranger, p.id, "domain", "evil.com/x"), says("Page not found"));
  await assert.rejects(asRole("anon", null, (c) => c.query(`select landing_page_set_target($1, 'path', 'a.com/x', null)`, [p.id])));
  await assert.rejects(asRole("authenticated", s.user, (c) => c.query(`update landing_pages set target_ok = true where id = $1`, [p.id])), "the last check is the server's to write");
  assert.equal((await page(p.id)).target_url, `acme-${s.tag}.com/Spring`);

  await assert.rejects(setTarget(s.user, p.id, "path", "localhost/x"), says("Enter the page's address"));
  await assert.rejects(setTarget(s.user, p.id, "path", ""), says("Enter the page's address"));
  await assert.rejects(setTarget(s.user, p.id, "ftp", "a.com/x"), says("Pick where the page lives"));
  const wp = await setTarget(s.user, p.id, "wordpress", `acme-${s.tag}.com/spring/`, "42");
  assert.deepEqual([wp.target_url, wp.remote_id], [`acme-${s.tag}.com/spring`, "42"]);
  const home = await setTarget(s.user, p.id, "claritia", `https://app.tryclaritia.com/l/${p.slug}`, "42");
  assert.deepEqual([home.target_url, home.remote_id], [`app.tryclaritia.com/l/${p.slug}`, null]);
  // An embed may give no address.
  assert.equal((await setTarget(s.user, p.id, "embed", null)).target_url, null);

  // A new address clears the last check; the same address keeps it.
  await setTarget(s.user, p.id, "path", `acme-${s.tag}.com/a`);
  await q(`update landing_pages set target_ok = true, target_checked_at = now() where id = $1`, [p.id]);
  assert.equal((await setTarget(s.user, p.id, "path", `https://acme-${s.tag}.com/a/`)).target_ok, true);
  assert.equal((await setTarget(s.user, p.id, "path", `acme-${s.tag}.com/b`)).target_ok, null);

  // Two pages of one workspace can't live at one address.
  const second = await livePage(s, `Second ${s.tag}`);
  await assert.rejects(setTarget(s.user, second.id, "path", `acme-${s.tag}.com/b`), says("Another page already lives at that address"));
});

test("a fill on the page's own address counts as a sign-up once, on its domain too, and old /l/ fills still count", async () => {
  const s = await setup();
  const p = await livePage(s);
  const site = `shop-${s.tag}.com`;
  await setTarget(s.user, p.id, "wordpress", `${site}/spring`, "7");
  await fill(s.form, `https://${site}/spring/?utm_source=news`);
  assert.equal((await page(p.id)).signups, 1);
  // Another address on the site, the address on a site that isn't the page's, and a test fill don't count.
  await fill(s.form, `https://${site}/spring-sale`);
  await fill(s.form, `https://${site}/`);
  await fill(s.form, `https://other-${s.tag}.com/spring`);
  await one(`select form_submit($1, 1, $2, '{}'::jsonb, $3::jsonb, null, '{}'::jsonb, null, null, true) as r`, [s.form, randomUUID(), JSON.stringify({ page: `https://${site}/spring` })]);
  assert.equal((await page(p.id)).signups, 1);
  // The same fill sent again counts once.
  const idem = randomUUID();
  const again = () => one(`select form_submit($1, 1, $2, '{}'::jsonb, $3::jsonb, null, '{}'::jsonb, null, null, false) as r`, [s.form, idem, JSON.stringify({ page: `https://${site}/spring` })]);
  await again();
  await again();
  assert.equal((await page(p.id)).signups, TWO);
  // The old rule stands: /l/<slug> on any host.
  await fill(s.form, `https://app.tryclaritia.com/l/${p.slug}`);
  assert.equal((await page(p.id)).signups, THREE);
  // Another workspace's fill at that address isn't this page's.
  const theirs = (await one<{ id: string }>(`insert into forms (workspace_id, name, status, version) values ($1, 'Theirs', 'live', 1) returning id`, [s.other])).id;
  await q(`insert into form_versions (form_id, workspace_id, version, body) values ($1, $2, 1, '{}')`, [theirs, s.other]);
  await fill(theirs, `https://${site}/spring`);
  assert.equal((await page(p.id)).signups, THREE);
  // An embed's address isn't the page: a fill on the page around the embed doesn't count.
  await setTarget(s.user, p.id, "embed", `${site}/spring`);
  await fill(s.form, `https://${site}/spring`);
  assert.equal((await page(p.id)).signups, THREE);

  // On the workspace's active link domain, <domain>/<slug> is the page whatever its target.
  const host = `go.${s.tag}.com`;
  await q(`insert into link_domains (workspace_id, hostname, status, dns_ok, cert_ok) values ($1, $2, 'pending', true, false)`, [s.ws, host]);
  await fill(s.form, `https://${host}/${p.slug}`);
  assert.equal((await page(p.id)).signups, THREE, "a domain that isn't serving yet counts nothing");
  await q(`update link_domains set status = 'active', cert_ok = true where workspace_id = $1`, [s.ws]);
  await fill(s.form, `https://${host}/${p.slug}`);
  assert.equal((await page(p.id)).signups, THREE + 1);
  // A draft page counts nothing.
  await as(s.user, `select landing_page_publish($1, false) as r`, [p.id]);
  await fill(s.form, `https://${host}/${p.slug}`);
  assert.equal((await page(p.id)).signups, THREE + 1);
});

test("a member reads a site connection but never its secret; visitors read nothing; only the server writes", async () => {
  const s = await setup();
  await q(`insert into site_connections (workspace_id, kind, site, username, secret) values ($1, 'wordpress', 'acme.com', 'ada', $2)`, [s.ws, SEALED]);
  const listed = await asRole("authenticated", s.user, (c) => c.query(`select workspace_id, kind, site, username, created_at from site_connections`));
  assert.deepEqual(
    listed.rows.map((r) => [r.kind, r.site, r.username]),
    [["wordpress", "acme.com", "ada"]],
  );
  await assert.rejects(asRole("authenticated", s.user, (c) => c.query(`select secret from site_connections`)), DENIED);
  await assert.rejects(asRole("authenticated", s.user, (c) => c.query(`select * from site_connections`)), DENIED);
  assert.equal((await asRole("authenticated", s.stranger, (c) => c.query(`select kind from site_connections where workspace_id = $1`, [s.ws]))).rows.length, 0);
  await assert.rejects(asRole("anon", null, (c) => c.query(`select kind from site_connections`)));
  await assert.rejects(asRole("authenticated", s.user, (c) => c.query(`insert into site_connections (workspace_id, kind, site, secret) values ($1, 'shopify', 'x.myshopify.com', $2)`, [s.ws, SEALED])));
  await assert.rejects(asRole("authenticated", s.user, (c) => c.query(`update site_connections set site = 'evil.com' where workspace_id = $1`, [s.ws])));
  await assert.rejects(asRole("authenticated", s.user, (c) => c.query(`delete from site_connections where workspace_id = $1`, [s.ws])));
  // A secret that isn't sealed is refused even from the server.
  await assert.rejects(q(`insert into site_connections (workspace_id, kind, site, secret) values ($1, 'shopify', 'x.myshopify.com', 'plain-token')`, [s.ws]));
});

test("the link host finds a live page only in its own workspace", async () => {
  const s = await setup();
  const p = await livePage(s);
  const name = (await one<{ r: string }>(`select booking_slug_ensure($1) as r`, [s.ws])).r;
  const otherName = (await one<{ r: string }>(`select booking_slug_ensure($1) as r`, [s.other])).r;
  assert.equal((await one<{ r: string | null }>(`select landing_page_on_host($1, $2) as r`, [name, p.slug])).r, p.slug);
  assert.equal((await one<{ r: string | null }>(`select landing_page_on_host($1, $2) as r`, [otherName, p.slug])).r, null);
  await assert.rejects(asRole("authenticated", s.user, (c) => c.query(`select landing_page_on_host($1, $2)`, [name, p.slug])));
  await as(s.user, `select landing_page_publish($1, false) as r`, [p.id]);
  assert.equal((await one<{ r: string | null }>(`select landing_page_on_host($1, $2) as r`, [name, p.slug])).r, null);
});
