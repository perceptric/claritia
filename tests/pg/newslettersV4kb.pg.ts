// Newsletters v4 stage K-B on a real database (supabase/migrations/200_newsletter_writer.sql, docs/v4-kb.md), through
// the real send worker:
//   snippets: a sent post keeps the snippet as it was; Used in counts unsent posts only; names stay unique through
//     Duplicate, Archive and Restore; an archived snippet is left out of a build; other workspaces see nothing;
//   reader values: Show to and inline snippets get each reader's tags and plan at send time, and only posts that need
//     them load them;
//   polls: a click records the answer and tags the reader; a later answer replaces it; a mail filter opening every
//     answer within seconds leaves no vote and no tag;
//   templates: saved for one newsletter or all, a post made from one copies it, and delete leaves posts as they are.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import pg from "pg";
import { compileEmail } from "../../src/lib/design/email/compile.ts";
import { readEmailDoc, type EmailDoc } from "../../src/lib/design/email/doc.ts";
import { readSystem } from "../../src/lib/design/model.ts";
import type { Outgoing } from "../../src/lib/email/provider.ts";
import { expandBlockSnippets, fillInlineSnippets, markReaderVars, snippetIds, snippetToken, type SnippetRow } from "../../src/lib/emails/snippets.ts";
import { DEFAULT_TOKENS } from "../../src/lib/forms/brand.ts";
import type { Job } from "../../src/lib/jobs.ts";
import { send, type Sender } from "../../worker-intel/jobs/email.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_SIZE = 6;
const TAG_LENGTH = 8;
const SECRET_LENGTH = 40;
const SECRET = "s".repeat(SECRET_LENGTH);
const ROUND_MS = 5_000;
const ATTEMPTS = 3;
const FULL = 100;
const TWO = 2;
const pool = new pg.Pool({ connectionString: url, max: POOL_SIZE });
const rpc = pgRpc(pool);
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
const one = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await q(sql, p))[0] as T;
after(() => pool.end());
before(() => {
  process.env.SECRETS_KEY = SECRET;
});

let sent: Outgoing[] = [];
const sender: Sender = {
  send: async (m) => (sent.push(m), `p-${randomUUID()}`),
  batch: async (items) => (items.forEach((i) => sent.push(i.out)), items.map(() => `p-${randomUUID()}`)),
};
const job = (ws: string): Job => ({ id: randomUUID(), workspace_id: ws, kind: "send", key: ws, payload: {}, attempts: 1, max_attempts: ATTEMPTS });
const runSend = (ws: string) => send(rpc, { sender, base: "https://app.test", secret: SECRET, roundMs: ROUND_MS, sleep: async () => {} })(job(ws), new AbortController().signal);

async function as<T>(user: string, sql: string, p: unknown[] = []): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user]);
    return (await c.query(sql, p)).rows[0] as T;
  } finally {
    await c.query(`select set_config('request.jwt.claim.sub', '', false)`);
    c.release();
  }
}
const refused = async (p: Promise<unknown>, words: string) => assert.equal(await p.then(() => "", (e: Error) => (e.message.includes(words) ? words : e.message)), words);
/** Runs one statement as the signed-in role (what the browser holds), inside a transaction that's rolled back. */
async function asBrowser(sql: string, p: unknown[] = [], user = ""): Promise<Record<string, unknown>[]> {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);
    await c.query("set local role authenticated");
    return (await c.query(sql, p)).rows;
  } finally {
    await c.query("rollback");
    c.release();
  }
}

async function setup() {
  const ws = randomUUID();
  const owner = randomUUID();
  const member = randomUUID();
  const tag = ws.slice(0, TAG_LENGTH);
  const dom = `w${tag}.acme.com`;
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2), ($3, $4)`, [owner, `${owner}@t.io`, member, `${member}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'member')`, [ws, owner, member]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'pro')`, [ws]);
  await q(`insert into sending_domains (workspace_id, domain, mail_from, tracking_host, status) values ($1, $2, $3, $4, 'verified')`, [ws, dom, `bounce.${dom}`, `t.${dom}`]);
  await q(`insert into send_settings (workspace_id, from_name, from_email, address, quiet_start, quiet_end, timezone) values ($1, 'Juniper', $2, '14 Elm St', 0, 0, 'Europe/London')`, [ws, `news@${dom}`]);
  const topic = (await as<{ id: string }>(owner, `select publication_save($1, null, $2) id`, [ws, { name: `Field Notes ${tag}` }])).id;
  const pub = await one<{ slug: string; list_id: string }>(`select slug, list_id from publications where topic_id = $1`, [topic]);
  const address = (name: string) => `${name}@${tag}.io`;
  const signup = async (name: string) =>
    (await one<{ r: { contact_id: string } }>(`select newsletter_subscribe($1, $2, 'embed', '{}'::jsonb) r`, [pub.slug, { email: address(name), email_clean: address(name), email_class: "free", first_name: name === "nobody" ? "" : name }])).r.contact_id;
  const mine = () => sent.filter((m) => m.to.endsWith(`@${tag}.io`));
  const to = (name: string) => mine().find((m) => m.to === address(name));
  return { ws, owner, member, tag, topic, ...pub, address, signup, mine, to };
}
type Setup = Awaited<ReturnType<typeof setup>>;

const doc = (blocks: unknown[]): EmailDoc => readEmailDoc({ v: 1, sections: [{ id: "s1", columns: [{ id: "c1", width: FULL, blocks: [...blocks, { id: "f1", type: "footer" }] }] }] });
const draft = async (s: Setup, d: EmailDoc) => (await as<{ id: string }>(s.member, `select publication_issue_new($1, $2) id`, [s.topic, d])).id;
const snippetSave = async (s: Setup, o: { id?: string; name: string; kind: "block" | "inline"; doc?: unknown; text?: string }) =>
  (await as<{ r: { id: string } }>(s.member, `select snippet_save($1, $2, $3, $4, $5, $6) r`, [s.ws, o.id ?? null, o.name, o.kind, o.doc ?? null, o.text ?? null])).r.id;
const list = async (s: Setup, user = s.member) => (await as<{ r: { id: string; name: string; used: number; archived_at: string | null }[] }>(user, `select snippet_list($1) r`, [s.ws])).r;

/** What the server's build does with a post (src/lib/emails/server.ts buildForSend): snippets in, compiled, marked. */
async function built(s: Setup, d: EmailDoc): Promise<{ html: string; text: string }> {
  const ids = snippetIds(d);
  const rows = (await one<{ r: SnippetRow[] }>(`select snippets_for($1, $2::uuid[]) r`, [s.ws, ids])).r;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const expanded = expandBlockSnippets(d, byId);
  if ("error" in expanded) throw new Error(expanded.error);
  const out = compileEmail(readSystem({}, DEFAULT_TOKENS), expanded.doc, { tokens: DEFAULT_TOKENS, base: "https://app.test" });
  const html = fillInlineSnippets(out.html, byId, true);
  const text = fillInlineSnippets(out.text, byId, false);
  if ("error" in html || "error" in text) throw new Error("error" in html ? html.error : "text");
  return { html: markReaderVars(html.body), text: text.body };
}
const postSend = async (s: Setup, id: string, b: { html: string; text: string }) =>
  one(`select post_send($1, $2, $3, $4) r`, [s.ws, s.owner, id, { subject: "Spring notes", preheader: "", html: b.html, text: b.text, links: [], lists: [s.list_id], topic_id: s.topic }]);

// Snippets ----------------------------------------------------------------------------------------------------------

test("Snippets: a sent post keeps the snippet as it was", async () => {
  sent = [];
  const s = await setup();
  await s.signup("ana");
  const greet = await snippetSave(s, { name: "Greeting", kind: "inline", text: 'Hi {{first_name | "there"}}' });
  const signOff = await snippetSave(s, { name: "Sign-off", kind: "block", doc: { blocks: [{ id: "a1", type: "text", html: "<p>Cheers, June</p>" }] } });
  const d = doc([
    { id: "t1", type: "text", html: `<p>${snippetToken(greet)}, welcome.</p>` },
    { id: "w1", type: "widget", kind: "snippet", props: { snippetId: signOff, name: "Sign-off" } },
  ]);
  const sentPost = await draft(s, d);
  const unsent = await draft(s, d);
  assert.deepEqual((await list(s)).map((x) => [x.name, x.used]).sort(), [["Greeting", TWO], ["Sign-off", TWO]], "both drafts use both");

  await postSend(s, sentPost, await built(s, d));
  await runSend(s.ws);
  assert.ok(s.to("ana")!.html.includes("Hi ana, welcome.") && s.to("ana")!.html.includes("Cheers, June"));
  assert.deepEqual((await list(s)).map((x) => x.used), [1, 1], "a sent post no longer counts");

  // Both snippets change. The sent post's stored email keeps the old words; the unsent post builds with the new.
  await snippetSave(s, { id: greet, name: "Greeting", kind: "inline", text: 'Hello {{first_name | "there"}}' });
  await snippetSave(s, { id: signOff, name: "Sign-off", kind: "block", doc: { blocks: [{ id: "a1", type: "text", html: "<p>Best, June</p>" }] } });
  const stored = await one<{ html: string; status: string }>(`select html, status from emails where id = $1`, [sentPost]);
  assert.notEqual(stored.status, "draft");
  assert.ok(stored.html.includes("Cheers, June") && !stored.html.includes("Best, June"), "the sent post kept its sign-off");
  assert.ok(stored.html.includes("Hi ") && !stored.html.includes("Hello"), "and its greeting");
  const now = await built(s, readEmailDoc((await one<{ doc: unknown }>(`select doc from emails where id = $1`, [unsent])).doc));
  assert.ok(now.html.includes("Best, June") && now.html.includes("Hello"), "an unsent post takes the new version");

  // Archived: left out of a build, and the build says so.
  await as(s.member, `select snippet_archive($1, $2, true)`, [s.ws, signOff]);
  await refused(built(s, d), "deleted");
});

test("Snippets: names stay unique through Duplicate, Archive and Restore; other workspaces see nothing", async () => {
  const s = await setup();
  const id = await snippetSave(s, { name: "Footer note", kind: "inline", text: "Thanks" });
  await refused(snippetSave(s, { name: "footer NOTE", kind: "inline", text: "x" }), "A snippet with that name is already here.");
  await refused(snippetSave(s, { name: " ", kind: "inline", text: "x" }), "Name the snippet.");
  await refused(snippetSave(s, { name: "Bad", kind: "block", doc: { nope: 1 } }), "can't be saved");
  const copy = (await as<{ id: string }>(s.member, `select snippet_duplicate($1, $2) id`, [s.ws, id])).id;
  const copy2 = (await as<{ id: string }>(s.member, `select snippet_duplicate($1, $2) id`, [s.ws, id])).id;
  const names = new Map((await list(s)).map((x) => [x.id, x.name]));
  assert.equal(names.get(copy), "Footer note copy");
  assert.equal(names.get(copy2), "Footer note copy 2");
  await as(s.member, `select snippet_archive($1, $2, true)`, [s.ws, id]);
  await snippetSave(s, { name: "Footer note", kind: "inline", text: "New one" });
  await as(s.member, `select snippet_archive($1, $2, false)`, [s.ws, id]);
  assert.equal((await list(s)).find((x) => x.id === id)!.name, "Footer note (2)", "a restored snippet whose name was taken gets (2)");
  const rows = (await one<{ r: SnippetRow[] }>(`select snippets_for($1, $2::uuid[]) r`, [s.ws, [id, copy]])).r;
  assert.equal(rows.length, TWO);
  const other = await setup();
  await refused(as(other.member, `select snippet_list($1) r`, [s.ws]), "Workspace not found");
  await refused(as(other.member, `select snippet_save($1, $2, 'x', 'inline', null, 'y') r`, [s.ws, id]), "Workspace not found");
  assert.deepEqual(await asBrowser(`select id from snippets where workspace_id = $1`, [s.ws], other.member), [], "row rules hide them");
  assert.equal((await asBrowser(`select id from snippets where workspace_id = $1`, [s.ws], s.member)).length, (await list(s)).length);
  await refused(asBrowser(`select snippets_for($1, $2::uuid[])`, [s.ws, [id]]), "permission denied");
});

// Reader values at send time ----------------------------------------------------------------------------------------

test("Show to and inline snippets get each reader's tags and plan at send time, through the send worker", async () => {
  sent = [];
  const s = await setup();
  const ana = await s.signup("ana");
  await s.signup("nobody");
  await q(`select reader_tag_set($1, 'VIP', true), reader_tag_set($1, 'early', true)`, [ana]);
  assert.equal((await one<{ t: string }>(`select reader_tag_names($1) t`, [ana])).t, "early,vip");
  const line = await snippetSave(s, { name: "Line", kind: "inline", text: '{% if tags contains "vip" %}VIP {% endif %}{{first_name | "friend"}}{% unless plan == "paid" %} (free){% endunless %}' });
  const d = doc([
    { id: "t1", type: "text", html: `<p>Hello ${snippetToken(line)}.</p>` },
    { id: "w1", type: "widget", kind: "showto", props: { cond: { field: "tags", op: "contains", value: "vip" }, html: "<p>Secret door</p>" } },
  ]);
  const id = await draft(s, d);
  await postSend(s, id, await built(s, d));
  assert.equal((await one<{ v: boolean }>(`select vars_needed v from emails where id = $1`, [id])).v, true);
  await runSend(s.ws);
  assert.ok(s.to("ana")!.html.includes("Hello VIP ana (free)."));
  assert.ok(s.to("ana")!.html.includes("Secret door"));
  assert.ok(s.to("nobody")!.html.includes("Hello friend (free)."));
  assert.equal(s.to("nobody")!.html.includes("Secret door"), false, "Show to hides it from a reader without the tag");
  const v = (await one<{ vars: Record<string, string> }>(`select vars from email_messages where email_id = $1 and contact_id = $2`, [id, ana])).vars;
  assert.equal(v.plan, "free");
  assert.equal(v.tags, "early,vip");

  // A post that needs no reader values loads none.
  const plain = doc([{ id: "t1", type: "text", html: "<p>Plain</p>" }]);
  const pid = await draft(s, plain);
  await postSend(s, pid, await built(s, plain));
  assert.equal((await one<{ v: boolean }>(`select vars_needed v from emails where id = $1`, [pid])).v, false);
  const pv = await one<{ vars: Record<string, string> | null }>(`select vars from email_messages where email_id = $1 and contact_id = $2`, [pid, ana]);
  assert.equal(pv.vars?.tags, undefined);
});

// Polls -------------------------------------------------------------------------------------------------------------

test("Polls: a click records the answer and tags the reader; a mail filter opening every answer leaves nothing", async () => {
  const s = await setup();
  const ana = await s.signup("ana");
  const ben = await s.signup("ben");
  const d = doc([{ id: "p1", type: "widget", kind: "poll", props: { question: "Next?", answers: ["Cats & dogs", "Birds"] } }]);
  const id = await draft(s, d);
  const short = id.slice(0, TAG_LENGTH);
  const vote = async (who: string, answer: number) => (await one<{ r: { ok: boolean; machine?: boolean } }>(`select post_poll_vote($1, 'p1', $2, $3) r`, [id, who, answer])).r;
  const tags = async (who: string) => (await one<{ t: string }>(`select reader_tag_names($1) t`, [who])).t;

  assert.deepEqual(await vote(ana, 0), { ok: true, answer: 0 });
  assert.equal(await tags(ana), `poll:${short}:cats-dogs`);
  assert.deepEqual(await vote(ana, 0), { ok: true, answer: 0 }, "the same answer again is fine");
  // A mail filter opens every answer link within seconds: no vote and no tag stay.
  assert.deepEqual(await vote(ben, 0), { ok: true, answer: 0 });
  assert.deepEqual(await vote(ben, 1), { ok: false, machine: true });
  assert.equal(await tags(ben), "");
  // A real change of mind later replaces the answer and swaps the tag.
  await q(`update post_poll_votes set at = now() - interval '1 minute' where email_id = $1 and contact_id = $2`, [id, ana]);
  assert.deepEqual(await vote(ana, 1), { ok: true, answer: 1 });
  assert.equal(await tags(ana), `poll:${short}:birds`);
  // Bad answers and other workspaces' readers are refused.
  assert.deepEqual(await vote(ana, TWO), { ok: false });
  const other = await setup();
  assert.deepEqual(await vote(await other.signup("cy"), 0), { ok: false });
  assert.deepEqual((await one<{ r: unknown }>(`select post_poll_vote($1, 'nope', $2, 0) r`, [id, ana])).r, { ok: false });

  const r = (await one<{ r: { counts: number[]; total: number; mine: number } }>(`select post_poll_results($1, 'p1', $2) r`, [id, ana])).r;
  assert.deepEqual([r.counts, r.total, r.mine], [[0, 1], 1, 1]);
  assert.equal((await as<{ r: unknown }>(other.member, `select post_poll_results($1, 'p1') r`, [id])).r, null, "other workspaces see no results");
  assert.ok((await as<{ r: unknown }>(s.member, `select post_poll_results($1, 'p1') r`, [id])).r);
  await refused(asBrowser(`select post_poll_vote($1, 'p1', $2, 0)`, [id, ana]), "permission denied");
});

// Templates ---------------------------------------------------------------------------------------------------------

test("Templates: saved for one newsletter or all; a post made from one copies it; delete leaves posts as they are", async () => {
  const s = await setup();
  const d = doc([{ id: "h1", type: "heading", text: "Roundup", level: TWO }]);
  const save = (topic: string | null, name: string) => as<{ id: string }>(s.member, `select post_template_save($1, $2, $3, 'Weekly', 'Five links', $4) id`, [s.ws, topic, name, d]);
  const mineT = (await save(s.topic, "Weekly")).id;
  const allT = (await save(null, "Everywhere")).id;
  await refused(save(s.topic, " "), "Name the template.");
  const kinds = await q(`select kind, status, topic_id from emails where id in ($1, $2) order by name`, [mineT, allT]);
  assert.deepEqual(kinds.map((k) => [k.kind, k.status]), [["template", "draft"], ["template", "draft"]]);
  const post = (await as<{ id: string }>(s.member, `select publication_issue_from($1, $2) id`, [s.topic, mineT])).id;
  const made = await one<{ kind: string; subject: string; preheader: string; doc: { sections: { columns: { blocks: { text?: string }[] }[] }[] } }>(`select kind, subject, preheader, doc from emails where id = $1`, [post]);
  assert.deepEqual([made.kind, made.subject, made.preheader, made.doc.sections[0]!.columns[0]!.blocks[0]!.text], ["broadcast", "Weekly", "Five links", "Roundup"]);
  // A template for another newsletter isn't offered here.
  const otherTopic = (await as<{ id: string }>(s.owner, `select publication_save($1, null, $2) id`, [s.ws, { name: `Other ${s.tag}` }])).id;
  await refused(as(s.member, `select publication_issue_from($1, $2) id`, [otherTopic, mineT]), "Template not found");
  assert.ok((await as<{ id: string }>(s.member, `select publication_issue_from($1, $2) id`, [otherTopic, allT])).id);
  // Templates never show as posts.
  const posts = (await as<{ r: { id: string }[] }>(s.member, `select publication_posts($1) r`, [s.topic])).r ?? [];
  assert.equal(posts.some((p) => p.id === mineT || p.id === allT), false);
  await as(s.member, `select post_template_delete($1, $2)`, [s.ws, mineT]);
  assert.ok(await one(`select 1 from emails where id = $1`, [post]), "the post made from it stays");
  await refused(as(s.member, `select post_template_delete($1, $2)`, [s.ws, mineT]), "Template not found");
  const other = await setup();
  await refused(as(other.member, `select post_template_save($1, null, 'x', '', '', '{}'::jsonb)`, [s.ws]), "Workspace not found");
});
