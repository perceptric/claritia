// Social's posts and replies on a real database, against a stand-in for the social service (docs/social-plan.md): an
// answer that gets lost never leads to a second post or reply, a campaign's approver is asked before the service is,
// a campaign that is gone stops the post before it's made, and a workspace whose brand is gone can connect again.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";
import { approvePosts, createPost, inboxAct, movePost, retryPost, updatePost, v1Caller } from "../../src/lib/social/brandApi.ts";
import { sb } from "./sb.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 4 });
const db = sb(pool);
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());

const DAY_MS = 86_400_000;
const at = new Date(Date.now() + DAY_MS).toISOString();
const says = (words: string) => (e: unknown) => e instanceof Error && e.message.includes(words);

async function team() {
  const ws = randomUUID();
  const user = randomUUID();
  await q(`insert into workspaces (id, name) values ($1, 'Acme')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [user, `${user}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, user]);
  return { ws, user };
}
const campaign = async (ws: string) => (await q(`insert into campaign_plans (workspace_id, name) values ($1, 'Launch') returning id`, [ws]))[0].id as string;
/** A minute goes by for what was sent. */
const aMinuteOn = (ws: string) => q(`update social_sends set tried_at = tried_at - interval '2 minutes' where workspace_id = $1`, [ws]);

type P = { id: string; text: string; status: string; publish_at: string | null; thread: { text: string }[]; channels: { channel_id: string }[] };
/** The social service. `lose`: it does what the next call asks, but the answer never comes. `ignore`: the call never arrives. */
function service() {
  const posts: P[] = [];
  const replies: { id: string; text: string; from_us: boolean }[] = [];
  const s = { lose: 0, ignore: 0, refuse: 0, writes: 0 };
  const lost = () => new DOMException("The operation was aborted due to timeout", "TimeoutError");
  const answer = (method: string, path: string, body: Record<string, unknown>) => {
    if (path === "/posts" && method === "GET") return { posts };
    if (path.startsWith("/inbox/thread")) return { post: null, items: replies };
    if (path.endsWith("/reply")) return { item: replies[replies.push({ id: `r${replies.length}`, text: String(body.text), from_us: true }) - 1] };
    const status = body.mode === "draft" ? "draft" : "scheduled";
    if (path === "/posts") posts.push({ id: `p${posts.length}`, text: String(body.text), status, publish_at: (body.publish_at as string) ?? at, thread: [], channels: (body.channel_ids as string[]).map((channel_id) => ({ channel_id })) });
    const post = path === "/posts" ? posts.at(-1)! : posts.find((p) => p.id === path.split("/")[2])!;
    if (method === "PATCH") Object.assign(post, body.text ? { text: body.text } : {}, body.publish_at ? { publish_at: body.publish_at } : {}, { status });
    if (path.endsWith("/retry")) post.status = "publishing";
    return { post };
  };
  const fetcher = (async (input: string, init: RequestInit) => {
    const u = new URL(input);
    if (init.method !== "GET") {
      if (s.refuse-- > 0) return Response.json({ error: { message: "That account is signed out." } }, { status: 422 });
      if (s.ignore-- > 0) throw lost();
      s.writes += 1;
    }
    const out = answer(init.method!, u.pathname.replace("/api/v1", ""), init.body ? JSON.parse(String(init.body)) : {});
    if (init.method !== "GET" && s.lose-- > 0) throw lost();
    return Response.json(out);
  }) as typeof fetch;
  return { posts, replies, s, call: v1Caller("k", { fetcher, base: "https://social.test" }) };
}
const input = (over = {}) => ({ request_id: randomUUID(), text: "Launch day", channel_ids: ["c1"], mode: "schedule", publish_at: at, ...over });

test("a post whose answer is lost is found by the next try, not made again", async () => {
  for (const mode of ["schedule", "queue", "draft"]) {
    const { ws } = await team();
    const x = service();
    // The same words went out before: that older post isn't mistaken for this one.
    x.posts.push({ id: "old", text: "Launch day", status: "scheduled", publish_at: at, thread: [], channels: [{ channel_id: "c1" }] });
    const i = input({ mode });
    x.s.lose = 1;
    await assert.rejects(createPost(db, ws, x.call, i), says("hasn't confirmed"));
    await assert.rejects(createPost(db, ws, x.call, i), says("hasn't confirmed"), "too soon to tell");
    await aMinuteOn(ws);
    assert.equal((await createPost(db, ws, x.call, i)).id, "p1");
    assert.equal((await createPost(db, ws, x.call, i)).id, "p1");
    assert.equal(x.posts.length, 2, mode);
  }
});

test("a post that never arrived is made by the next try, and one the service refused right away", async () => {
  const { ws } = await team();
  const x = service();
  const i = input();
  x.s.ignore = 1;
  await assert.rejects(createPost(db, ws, x.call, i), says("hasn't confirmed"));
  await aMinuteOn(ws);
  await createPost(db, ws, x.call, i);
  assert.equal(x.posts.length, 1);
  const refused = input({ text: "Second" });
  x.s.refuse = 1;
  await assert.rejects(createPost(db, ws, x.call, refused), says("signed out"));
  await createPost(db, ws, x.call, refused);
  assert.equal(x.posts.length, 2);
});

test("a post reworded after a lost answer changes the first one", async () => {
  const { ws } = await team();
  const x = service();
  const i = input();
  x.s.lose = 1;
  await assert.rejects(createPost(db, ws, x.call, i));
  await aMinuteOn(ws);
  await createPost(db, ws, x.call, { ...i, text: "Launch day, better" });
  assert.deepEqual(x.posts.map((p) => p.text), ["Launch day, better"]);
});

test("two clicks at once make one post, and two posts with the same words are two", async () => {
  const { ws } = await team();
  const x = service();
  const i = input();
  const r = await Promise.allSettled([createPost(db, ws, x.call, i), createPost(db, ws, x.call, i)]);
  assert.equal(x.posts.length, 1);
  assert.ok(r.some((o) => o.status === "fulfilled"));
  await createPost(db, ws, x.call, input());
  assert.equal(x.posts.length, 2);
});

test("a public reply goes out once, also when its answer is lost", async () => {
  const { ws } = await team();
  const x = service();
  x.replies.push({ id: "before", text: "Thanks!", from_us: true });
  const reply = { action: "reply", item: "i1", channel_id: "c1", thread_id: "t1", request_id: randomUUID(), text: "Thanks!" };
  x.s.lose = 1;
  await assert.rejects(inboxAct(db, ws, x.call, reply), says("hasn't confirmed"));
  await aMinuteOn(ws);
  await inboxAct(db, ws, x.call, reply);
  assert.equal(x.replies.length, 2);

  // Reworded after a lost answer: the person hears the first one went out, and sends the second only if they mean to.
  const other = { ...reply, request_id: randomUUID(), text: "See you there" };
  x.s.lose = 1;
  await assert.rejects(inboxAct(db, ws, x.call, other));
  await aMinuteOn(ws);
  await assert.rejects(inboxAct(db, ws, x.call, { ...other, text: "See you there!!" }), says("already sent"));
  assert.equal(x.replies.length, 3);
});

test("a failed post is retried only while it's failed", async () => {
  const { ws } = await team();
  const x = service();
  await createPost(db, ws, x.call, input());
  x.posts[0]!.status = "failed";
  x.s.lose = 1;
  await assert.rejects(retryPost(db, ws, x.call, "p0"));
  await assert.rejects(retryPost(db, ws, x.call, "p0"), says("didn't fail"));
  assert.equal(x.s.writes, 2);
});

/** A draft on a campaign, with an approver who hasn't answered. */
async function withApprover() {
  const t = await team();
  const x = service();
  const plan = await campaign(t.ws);
  await createPost(db, t.ws, x.call, input({ mode: "draft", plan_id: plan }));
  await q(`update campaign_items set approver = $2, title = 'LinkedIn: Launch' where workspace_id = $1`, [t.ws, t.user]);
  const piece = async () => (await q(`select title, status, approved_at from campaign_items where workspace_id = $1`, [t.ws]))[0];
  return { ...t, x, plan, piece, approve: () => q(`update campaign_items set approved_at = now(), approved_by = $2 where workspace_id = $1`, [t.ws, t.user]) };
}

test("a piece with an approver isn't scheduled before they approve, any way it's tried", async () => {
  const { ws, x, approve, piece } = await withApprover();
  const wait = "needs approval first";
  assert.deepEqual(await approvePosts(db, ws, x.call, ["p0"]), { done: [], failed: [{ id: "p0", error: "This piece needs approval first." }] });
  await assert.rejects(updatePost(db, ws, x.call, "p0", input()), says(wait));
  x.posts[0]!.status = "scheduled";
  await assert.rejects(movePost(db, ws, x.call, "p0", at), says(wait));
  x.posts[0]!.status = "failed";
  await assert.rejects(retryPost(db, ws, x.call, "p0"), says(wait));
  assert.equal(x.s.writes, 1, "the service was never asked");

  // Approved: scheduling works, says so, and the approval stays.
  x.posts[0]!.status = "draft";
  await approve();
  assert.deepEqual(await approvePosts(db, ws, x.call, ["p0"]), { done: ["p0"], failed: [] });
  assert.equal(x.posts[0]!.status, "scheduled");
  assert.equal((await piece()).status, "scheduled");
  assert.ok((await piece()).approved_at);
});

test("new words need a new approval", async () => {
  const { ws, x, approve, piece } = await withApprover();
  await approve();
  const words = input({ text: "Launch day\nWith a second line" });
  await assert.rejects(updatePost(db, ws, x.call, "p0", words), says("needs approval first"));
  assert.equal(x.s.writes, 1);
  await updatePost(db, ws, x.call, "p0", { ...words, mode: "draft" });
  assert.equal((await piece()).approved_at, null);
  assert.deepEqual((await approvePosts(db, ws, x.call, ["p0"])).done, []);
});

test("a campaign that is gone or full stops the post before it's made", async () => {
  const { ws } = await team();
  const x = service();
  const plan = await campaign(ws);
  await q(`insert into campaign_items (plan_id, workspace_id, kind, title) select $1, $2, 'other', 'Piece ' || n from generate_series(1, 300) n`, [plan, ws]);
  await assert.rejects(createPost(db, ws, x.call, input({ plan_id: plan })), says("Up to 300 pieces"));
  await q(`delete from campaign_plans where id = $1`, [plan]);
  await assert.rejects(createPost(db, ws, x.call, input({ plan_id: plan })), says("isn't in this workspace"));
  assert.equal(x.posts.length, 0);
});

test("when only the campaign's side fails, the post counts as scheduled", async () => {
  const { ws } = await team();
  const x = service();
  await createPost(db, ws, x.call, input({ mode: "draft" }));
  const broken = { from: (t: string) => { if (t === "campaign_items" && x.posts[0]!.status === "scheduled") throw new Error("database down"); return (db as { from: (t: string) => unknown }).from(t); } } as never;
  assert.deepEqual(await approvePosts(broken, ws, x.call, ["p0"]), { done: ["p0"], failed: [] });
});
