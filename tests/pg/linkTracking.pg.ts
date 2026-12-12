// Link tracking on a real database (supabase/migrations/174_link_tracking.sql, docs/optimize-plan.md O1): the tags a
// message's links get, by the workspace's settings; a workflow's email is tagged with the workflow's name; tags off
// means none; Only my domains lists the sending and link domains; and the owner's save keeps what it wasn't sent.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";
import { readLinkTags, tagLink } from "../../src/lib/email/utm.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_SIZE = 4;
const pool = new pg.Pool({ connectionString: url, max: POOL_SIZE });
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
const one = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await q(sql, p))[0] as T;
after(() => pool.end());

async function setup() {
  const ws = randomUUID();
  const user = randomUUID();
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [user, `${user}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, user]);
  const email = async (o: { name?: string; kind?: string } = {}) =>
    (await one<{ id: string }>(`insert into emails (workspace_id, name, kind, subject, html, text, links, status) values ($1, $2, $3, 'Hi', '<p>x</p>', 'x', array['https://acme.com/a'], 'sending') returning id`, [ws, o.name ?? "Spring Sale", o.kind ?? "broadcast"])).id;
  const msg = async (emailId: string) =>
    (await one<{ id: string }>(`insert into email_messages (workspace_id, email_id, to_email, dedupe, status, sent_at) values ($1, $2, 'a@x.io', $3, 'sent', now() - interval '1 hour') returning id`, [ws, emailId, randomUUID()])).id;
  const save = (values: Record<string, unknown>) => q(`select set_config('request.jwt.claim.sub', $3, true), send_settings_save($1, $2)`, [ws, values, user]);
  const tags = async (m: string) => (await one<{ t: unknown }>(`select email_link_tags($1) t`, [m])).t;
  return { ws, user, email, msg, save, tags };
}

test("a campaign's links: our defaults, named after the campaign", async () => {
  const s = await setup();
  const m = await s.msg(await s.email());
  const t = readLinkTags(await s.tags(m));
  assert.deepEqual(t && { source: t.source, medium: t.medium, campaign: t.campaign, scope: t.scope }, { source: "claritia", medium: "email", campaign: "spring-sale", scope: "all" });
  assert.equal(tagLink("https://acme.com/a", t), "https://acme.com/a?utm_source=claritia&utm_medium=email&utm_campaign=spring-sale");
});

test("a workflow's email uses the workflow's name", async () => {
  const s = await setup();
  const wf = (await one<{ id: string }>(`insert into workflows (workspace_id, name) values ($1, 'Trial nurture') returning id`, [s.ws])).id;
  const live = await s.email({ kind: "journey", name: "Day 2" });
  await q(`insert into workflow_emails (workflow_id, version, step_id, email_id) values ($1, 1, 's1', $2)`, [wf, live]);
  const journey = await s.msg(live);
  assert.equal(readLinkTags(await s.tags(journey))?.campaign, "trial-nurture");
});

test("the owner's settings: their own source and medium, Only my domains, and off", async () => {
  const s = await setup();
  await s.save({ timezone: "UTC", utm_source: "  juniper news ", utm_medium: "newsletter", utm_scope: "own" });
  // Domains are unique across workspaces, so each run makes its own.
  const site = `j${randomUUID().slice(0, 8)}.com`;
  const go = `go.${site.replace(".com", ".io")}`;
  await q(`insert into sending_domains (workspace_id, domain, mail_from, tracking_host, status) values ($1, $2, $3, $4, 'verified')`, [s.ws, `mail.${site}`, `bounce.mail.${site}`, `t.mail.${site}`]);
  await q(`insert into link_domains (workspace_id, hostname, status) values ($1, $2, 'active')`, [s.ws, go]);
  const m = await s.msg(await s.email());
  const t = readLinkTags(await s.tags(m));
  assert.equal(t?.source, "juniper news");
  assert.equal(t?.medium, "newsletter");
  assert.deepEqual(t?.own.slice().sort(), [go, `mail.${site}`]);
  assert.ok(tagLink(`https://www.${site}/pricing`, t).includes("utm_medium=newsletter"));
  assert.equal(tagLink("https://news.example.org/x", t), "https://news.example.org/x");
  await s.save({ timezone: "UTC", utm_on: false });
  assert.equal(await s.tags(m), null);
  const kept = await one<{ utm_source: string; utm_scope: string }>(`select utm_source, utm_scope from send_settings where workspace_id = $1`, [s.ws]);
  assert.deepEqual(kept, { utm_source: "juniper news", utm_scope: "own" }, "a save without the tags keeps them");
  await s.save({ timezone: "UTC", utm_on: true, utm_source: "", utm_medium: "\n" });
  const back = readLinkTags(await s.tags(m));
  assert.deepEqual([back?.source, back?.medium], ["claritia", "email"], "an emptied value goes back to ours");
});

test("refusals: a bad scope, someone who isn't the owner, and a message that doesn't exist", async () => {
  const s = await setup();
  // The refusal's words: matches "Pick which links get tags"; rejects "Unknown time zone".
  // https://regex101.com/?regex=Pick%20which%20links%20get%20tags&testString=Pick%20which%20links%20get%20tags
  const badScope = /Pick which links get tags/;
  // The owner-only refusal: matches "Only the workspace owner can change sending"; rejects "Workspace not found".
  // https://regex101.com/?regex=Only%20the%20workspace%20owner&testString=Only%20the%20workspace%20owner%20can%20change%20sending
  const ownerOnly = /Only the workspace owner/;
  await assert.rejects(s.save({ timezone: "UTC", utm_scope: "some" }), badScope);
  await assert.rejects(q(`select set_config('request.jwt.claim.sub', $3, true), send_settings_save($1, $2)`, [s.ws, { utm_on: false }, randomUUID()]), ownerOnly);
  assert.equal(await s.tags(randomUUID()), null);
});
