// Tia's drafts and the campaign's plan (247, src/lib/campaigns/pieceLink.ts): the emails she wrote before 247 are tied
// to their pieces only when there's one possible match, a second run changes nothing, tasks carry what she made, and
// the team comes with each person's own photo.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 1 });
after(() => pool.end());
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;

async function campaign() {
  const [ws, ana] = [randomUUID(), randomUUID()];
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [ana, `${ana}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, ana]);
  const plan = (await q(`insert into campaign_plans (workspace_id, name, owner_id) values ($1, 'Audit', $2) returning id`, [ws, ana]))[0].id as string;
  const piece = async (title: string, status = "idea", ref = "") => (await q(`insert into campaign_items (plan_id, workspace_id, kind, app, title, status, ref) values ($1, $2, 'email', 'claritia', $3, $4, $5) returning id`, [plan, ws, title, status, ref]))[0].id as string;
  const email = async (name: string, subject = "A subject", status = "draft") => (await q(`insert into emails (workspace_id, name, subject, html, text, kind, status, doc) values ($1, $2, $3, '', '', 'broadcast', $4, '{"v":1,"sections":[]}') returning id`, [ws, name, subject, status]))[0].id as string;
  const made = (ids: string[]) => q(`insert into campaign_tasks (plan_id, workspace_id, text, assignee, status, tia_made) values ($1, $2, 'Write the emails', 'tia', 'review', $3)`, [plan, ws, JSON.stringify(ids.map((id) => ({ kind: "Email", name: "x", href: `/emails/campaigns/${id}` })))]);
  const of = async (id: string) => (await q(`select ref, status from campaign_items where id = $1`, [id]))[0] as { ref: string; status: string };
  return { ws, ana, plan, piece, email, made, of };
}
const link = async () => (await q(`select campaign_drafts_link() n`))[0].n as number;

test("an email is tied to its piece by its title, or its number, and only when there's one match", async () => {
  const c = await campaign();
  const [one, two, three, twin] = [await c.piece("Email 1: The offer"), await c.piece("Email 2: What happens"), await c.piece("Last call"), await c.piece("Update")];
  const twin2 = await c.piece("Update", "draft");
  const [a, b, d, u, empty] = [await c.email("Email 1: Marketing is your edge now"), await c.email("Email 2 - The week"), await c.email("last call "), await c.email("Update"), await c.email("Email 3: nothing yet", "")];
  await c.made([a, b, d, u, empty]);
  await c.email("Last call"); // Not Tia's: nothing says which campaign it's for.
  assert.equal(await link(), 3);
  assert.deepEqual(await c.of(one), { ref: a, status: "draft" });
  assert.deepEqual(await c.of(two), { ref: b, status: "draft" });
  assert.deepEqual(await c.of(three), { ref: d, status: "draft" });
  assert.deepEqual([(await c.of(twin)).ref, (await c.of(twin2)).ref], ["", ""], "two pieces with one name are left alone");
  assert.equal(await link(), 0, "a second run changes nothing");
});

test("two emails with one number, a piece that has its draft and a sent piece are left alone", async () => {
  const c = await campaign();
  const [two, taken, done] = [await c.piece("Email 2: What happens"), await c.piece("Email 1: The offer", "draft", "own-draft"), await c.piece("Email 3: Thanks", "done")];
  await c.made([await c.email("Email 2: One"), await c.email("Email 2: Two"), await c.email("Email 1: The offer"), await c.email("Email 3: Thanks")]);
  assert.equal(await link(), 0);
  assert.deepEqual([await c.of(two), await c.of(taken), await c.of(done)].map((x) => x.ref), ["", "own-draft", ""]);
});

test("a title match wins over a number match", async () => {
  const c = await campaign();
  const [p1, p2] = [await c.piece("Email 1: The offer"), await c.piece("Email 1: The offer, again")];
  const [exact, near] = [await c.email("Email 1: The offer"), await c.email("Email 1: Something else")];
  await c.made([near, exact]);
  await link();
  assert.equal((await c.of(p1)).ref, exact);
  assert.equal((await c.of(p2)).ref, near);
});

test("a task done before what she made was kept is read from her note, then tied to its pieces", async () => {
  const c = await campaign();
  const pieces = [await c.piece("Email 1: Marketing is your edge now"), await c.piece("Email 2: Proof, from two teams"), await c.piece("Email 3: Last call")];
  const [one, two, three] = [await c.email("Email 1: Marketing is your edge now"), await c.email("Email 2: Proof, from two teams"), await c.email("Email 3: Last call for the audit")];
  await c.email("Email 3: Last call"); // Only part of a name in the note.
  await c.email("Update");
  await c.email("Update");
  const note = "I wrote three emails.\n\nMade: not this one\nMade: Email Email 1: Marketing is your edge now, Email Email 2: Proof, from two teams, Email Email 3: Last call for the audit, Email Update";
  const task = (await q(`insert into campaign_tasks (plan_id, workspace_id, text, assignee, status, tia_note) values ($1, $2, 'Write the three emails', 'tia', 'review', $3) returning id`, [c.plan, c.ws, note]))[0].id as string;
  assert.equal((await q(`select campaign_made_from_notes() n`))[0].n, 1);
  const [{ tia_made }] = await q(`select tia_made from campaign_tasks where id = $1`, [task]);
  assert.deepEqual(tia_made.map((m: { href: string }) => m.href), [one, two, three].map((id) => `/emails/campaigns/${id}`), "in her order, without the name two emails share");
  await link();
  assert.deepEqual([await c.of(pieces[0]!), await c.of(pieces[1]!), await c.of(pieces[2]!)], [one, two, three].map((ref) => ({ ref, status: "draft" })));
  assert.equal((await q(`select campaign_made_from_notes() n`))[0].n, 0, "a second run changes nothing");
});

test("tasks carry what Tia made, and the team its photos", async () => {
  const c = await campaign();
  const id = await c.email("Invite");
  await c.made([id]);
  const [{ l }] = await q(`select campaign_tasks_list($1, $2) l`, [c.ws, c.plan]);
  assert.equal(l[0].tia_made[0].href, `/emails/campaigns/${id}`);
  await q(`update auth.users set raw_user_meta_data = '{"avatar_url":"http://plain.example/a.png","picture":"https://photos.example/ana.jpg"}' where id = $1`, [c.ana]);
  await q(`select set_config('request.jwt.claim.sub', $1, false)`, [c.ana]);
  const team = await q(`select user_id, photo from team($1)`, [c.ws]);
  assert.deepEqual(team, [{ user_id: c.ana, photo: "https://photos.example/ana.jpg" }]);
  await q(`select set_config('request.jwt.claim.sub', '', false)`);
});
