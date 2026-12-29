// Social's Calendar and editor (docs/social-plan.md): changes to posts that must never publish, lose a picture or stop
// halfway without saying so (move, approve, back to drafts, delete), pictures, results when a part fails, and the
// calendar's dates across months and clock changes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addMedia, approvePosts, cleanInput, draftPosts, insights, movePost, removePosts, SocialError, updatePost, type BrandCaller } from "../src/lib/social/brandApi.ts";
import { postIssues } from "../src/lib/social/issues.ts";
import { keyDate } from "../src/lib/social/keyDates.ts";
import { addDays, bestOn, dayKey, isoOf, localParts, monthDays, monthOf, nextBest, timeOn, timesWith, type Insights, type Post, type PostChannel } from "../src/lib/social/shape.ts";
import { takeaway } from "../src/lib/social/takeaway.ts";

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const HTTP_DOWN = 503;
const ahead = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString();
const says = (words: string) => (e: unknown) => e instanceof Error && e.message.includes(words);
type Db = Parameters<typeof movePost>[0];

/** A database with no campaign pieces and an open plan. */
const db = (() => {
  const rows: Record<string, unknown> = {};
  for (const k of ["select", "eq", "in", "gte", "not", "delete", "update", "order", "limit", "range"]) rows[k] = () => rows;
  rows.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
  return { from: () => rows, rpc: async () => ({ data: true, error: null }) } as unknown as Db;
})();

const post = (id: string, over: Partial<Post> = {}): Post => ({ id, status: "scheduled", text: "Hello", publish_at: ahead(2), media_ids: [], thread: [], channels: [], ...over });
/** The social service with these posts: applies a change the way it does, and keeps what it was sent. */
const service = (posts: Post[]) => {
  const sent: { path: string; method: string; body: Record<string, unknown> }[] = [];
  const call = (async (path: string, init?: { method?: string; body?: unknown }) => {
    const method = init?.method ?? "GET";
    const body = (init?.body ?? {}) as Record<string, unknown>;
    if (method !== "GET") sent.push({ path, method, body });
    if (path === "/media" && method === "POST") return { media: { id: "m9", name: "a.png", mime: "image/png", preview_url: "https://files.test/a.png" } };
    const p = posts.find((x) => `/posts/${x.id}` === path);
    if (!p) throw new SocialError("Not found", 404);
    if (method === "DELETE") return { ok: true };
    const { mode, ...fields } = body;
    if (method === "PATCH") Object.assign(p, fields, { status: mode === "draft" ? "draft" : "scheduled" });
    return { post: p };
  }) as BrandCaller;
  return { call, sent };
};

test("moving a post changes its time and nothing else", async () => {
  const to = ahead(5);
  const { call, sent } = service([post("p1", { media_ids: ["m1"] })]);
  assert.equal((await movePost(db, "ws", call, "p1", to)).publish_at, to);
  assert.deepEqual(sent, [{ path: "/posts/p1", method: "PATCH", body: { mode: "schedule", publish_at: to } }]);
});

test("moving a draft, or a post waiting for review, never schedules it", async () => {
  for (const status of ["draft", "review"] as const) {
    const { call, sent } = service([post("p1", { status })]);
    assert.equal((await movePost(db, "ws", call, "p1", ahead(5))).status, "draft");
    assert.equal(sent[0]!.body.mode, "draft");
  }
});

test("a post that went out, or a time gone by, isn't moved", async () => {
  const { call, sent } = service([post("p1", { status: "published" }), post("p2")]);
  await assert.rejects(movePost(db, "ws", call, "p1", ahead(1)), says("already went out"));
  await assert.rejects(movePost(db, "ws", call, "p2", new Date(Date.now() - HOUR_MS).toISOString()), says("hasn't passed"));
  await assert.rejects(movePost(db, "ws", call, "p2", "soon"), says("publish time"));
  assert.equal(sent.length, 0);
});

test("approving and taking it back keep the post's own time, and one failure doesn't stop the rest", async () => {
  const at = ahead(3);
  const { call, sent } = service([post("p1", { status: "draft", publish_at: at }), post("p2", { status: "published" }), post("late", { status: "draft", publish_at: ahead(-1) })]);
  const r = await approvePosts(db, "ws", call, ["p1", "p2", "gone", "late", "p1"]);
  assert.deepEqual(r.done, ["p1", "late"]);
  assert.deepEqual(r.failed.map((f) => f.id), ["p2", "gone"]);
  assert.deepEqual(sent.map((s) => s.body), [{ mode: "schedule", publish_at: at }, { mode: "queue" }]);
  assert.deepEqual(await draftPosts(db, "ws", call, ["p1", "p2"]), { done: ["p1"], failed: [{ id: "p2", error: "It isn't scheduled anymore." }] });
  assert.deepEqual(sent.at(-1)!.body, { mode: "draft", publish_at: at });
});

test("deleting several posts says which couldn't be deleted", async () => {
  const { call, sent } = service([post("p1"), post("p2")]);
  const r = await removePosts(db, "ws", call, ["p1", "../p2", "gone", "p2"]);
  assert.deepEqual(r.done, ["p1", "p2"]);
  assert.deepEqual(r.failed.map((f) => f.id), ["gone"]);
  assert.ok(sent.every((s) => s.method === "DELETE"));
  await assert.rejects(removePosts(db, "ws", call, []), says("Select the posts"));
});

test("a post can be a picture alone, and an editor that sends no pictures leaves them as they are", () => {
  const base = { text: "", channel_ids: ["c1"], publish_at: ahead(1) };
  assert.deepEqual(cleanInput({ ...base, media_ids: ["m1", "m1", "../m2"] }).media_ids, ["m1"]);
  assert.throws(() => cleanInput({ ...base, media_ids: [] }), says("Write the post"));
  assert.ok(!("media_ids" in cleanInput({ ...base, text: "Hi" })));
});

test("saving a thread keeps the pictures each of its posts has", async () => {
  const was = [{ text: "one", media_ids: ["a"] }, { text: "two", media_ids: ["b"] }, { text: "three", media_ids: [] }];
  const save = async (thread: string[]) => {
    const { call, sent } = service([post("p1", { thread: was })]);
    await updatePost(db, "ws", call, "p1", { text: "Hi", channel_ids: ["c1"], thread, publish_at: ahead(1), mode: "draft" });
    return sent[0]!.body.thread;
  };
  // One reworded, then the first taken out.
  assert.deepEqual(await save(["one", "two, better", "three"]), [{ text: "one", media_ids: ["a"] }, { text: "two, better", media_ids: ["b"] }, { text: "three" }]);
  assert.deepEqual(await save(["two", "three"]), [{ text: "two", media_ids: ["b"] }, { text: "three" }]);
});

test("only an https picture goes into the library", async () => {
  const { call, sent } = service([]);
  assert.equal((await addMedia(call, { url: "https://files.test/a.png", alt: " A dock " })).url, "https://files.test/a.png");
  assert.deepEqual(sent[0]!.body, { url: "https://files.test/a.png", alt: "A dock" });
  for (const url of ["http://files.test/a.png", "file:///etc/passwd", "a.png", undefined]) await assert.rejects(addMedia(call, { url }), says("Select an image"));
});

test("Analytics shows its numbers when the parts beside them fail", async () => {
  const analytics = { current: { posts: 3, reach: 100, engagements: 9, engagement_rate: 0.09, posts_with_results: 3 }, previous: { posts: 0, reach: 0, engagements: 0, engagement_rate: null, posts_with_results: 0 }, best_times: [], top_posts: [{ id: "p1", text: "Hi" }] };
  const call = (async (path: string) => {
    if (path === "/analytics?days=30") return { analytics };
    throw new SocialError("Down", HTTP_DOWN);
  }) as BrandCaller;
  const d = await insights(db as Parameters<typeof insights>[0], "ws", call, 30);
  assert.equal(d.current.reach, 100);
  assert.deepEqual([d.accounts, d.posted, d.top_posts[0]!.media], [[], [], null]);
});

test("a month is whole weeks from Monday", () => {
  const days = (y: number, m: number) => monthDays(new Date(y, m, 15)).map(dayKey);
  const dec = days(2026, 11);
  assert.deepEqual([dec.length, dec[0], dec.at(-1)], [35, "2026-11-30", "2027-01-03"]);
  // Exactly four weeks, and six.
  assert.deepEqual([days(2027, 1).length, days(2027, 1)[0]], [28, "2027-02-01"]);
  assert.equal(days(2026, 7).length, 42);
  for (let m = 0; m < 24; m++) {
    const all = days(2026, m);
    assert.equal(new Set(all).size, all.length);
    assert.equal(all.length % 7, 0);
  }
  assert.equal(dayKey(monthOf(new Date(2026, 0, 31), 1)), "2026-02-01");
});

test("a day is a day when the clocks change", () => {
  const was = process.env.TZ;
  process.env.TZ = "Europe/London";
  try {
    const noon = addDays(new Date(2026, 9, 24, 12), 1);
    assert.deepEqual([dayKey(noon), noon.getHours()], ["2026-10-25", 12]);
    assert.equal(new Set(monthDays(new Date(2026, 9, 1)).map(dayKey)).size, 35);
    const moved = new Date(timeOn(new Date(2026, 9, 24, 9, 30).toISOString(), "2026-10-26")!);
    assert.deepEqual([moved.getHours(), moved.getMinutes()], [9, 30]);
  } finally {
    if (was === undefined) delete process.env.TZ;
    else process.env.TZ = was;
  }
  assert.equal(new Date(timeOn(null, "2026-12-26", "18:30")!).getHours(), 18);
  assert.equal(timeOn(null, "soon"), null);
});

test("best times fall on their weekday and come round again", () => {
  const times = [{ weekday: "Tue", hour: 9 }, { weekday: "Tuesday", hour: 18 }, { weekday: "Sat", hour: 11 }] as Insights["best_times"];
  const tue = new Date(2026, 11, 22, 10);
  assert.deepEqual(bestOn(tue, times), [9, 18]);
  assert.equal(dayKey(nextBest(times[0]!, tue)!), "2026-12-29");
  assert.equal(dayKey(nextBest(times[1]!, tue)!), "2026-12-22");
  assert.equal(nextBest({ weekday: "Someday", hour: 9 } as Insights["best_times"][number], tue), null);
});

test("key dates, with the two that move", () => {
  assert.equal(keyDate("2026-12-25"), "Christmas Day");
  assert.equal(keyDate("2026-11-27"), "Black Friday");
  assert.equal(keyDate("2026-11-30"), "Cyber Monday");
  assert.equal(keyDate("2025-12-01"), "Cyber Monday");
  assert.equal(keyDate("2026-12-01"), "");
  assert.equal(keyDate(""), "");
});

test("the line over Analytics says only what the numbers hold", () => {
  const t = (reach: number, posts = 3) => ({ posts, reach, engagements: 0, engagement_rate: null, posts_with_results: posts });
  const d = (total: number, by: [string, number][], reach = 0, before = 0) => takeaway({ days: 30, current: t(reach), previous: t(before), signups: { total, previous: 0, by_day: [], by_source: by.map(([source, n]) => ({ source, n })) } });
  assert.equal(d(24, [["Instagram", 16], ["X", 8]]), "Instagram brought 16 of 24 social sign-ups");
  assert.equal(d(6, [["X", 6]]), "All 6 social sign-ups came from X");
  assert.equal(d(8, [["X", 4], ["LinkedIn", 4]]), "Social brought 8 sign-ups, against 0 in the previous 30 days");
  assert.equal(d(2, [["X", 2]], 150, 100), "Reach is up 50% on the previous 30 days");
  assert.equal(d(0, [], 104, 100), "3 posts, with a reach of 104");
  assert.equal(d(0, []), "");
});

test("what stops a post is said before Schedule", () => {
  const c = (id: string, over: Partial<PostChannel> = {}): PostChannel => ({ id, network: id, network_name: id, name: "Acme", username: null, status: "active", character_limit: 10, needs_media: false, thread: false, ...over });
  const at = (channels: PostChannel[], text: string, own: Record<string, string> = {}, pictures = 0) => postIssues({ channels, text, own, pictures }).map((i) => `${i.channel.id}:${i.kind}`);
  assert.deepEqual(at([c("ig", { needs_media: true })], "Hi"), ["ig:picture"]);
  assert.deepEqual(at([c("ig", { needs_media: true })], "Hi", {}, 1), []);
  assert.deepEqual(at([c("x", { status: "reconnect" })], "Hi"), ["x:reconnect"]);
  // Its own shorter words clear one account and not the other.
  assert.deepEqual(at([c("x"), c("li")], "Twelve chars", { x: "Short" }), ["li:long"]);
  assert.deepEqual(at([c("any", { character_limit: 0 })], "Twelve chars"), []);
});

test("a post at 10:47 opens at 10:47 and saves at 10:47", () => {
  const at = new Date(2027, 0, 5, 10, 47).toISOString();
  const { day, time } = localParts(at);
  assert.equal(isoOf(day, time), at);
  const times = timesWith(time).map((t) => t.value);
  assert.deepEqual(times.slice(times.indexOf("10:30"), times.indexOf("11:00") + 1), ["10:30", "10:47", "11:00"]);
  assert.equal(timesWith("10:30").length, 48);
});
