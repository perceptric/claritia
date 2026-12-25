// Social's own pages (docs/social-plan.md): the editor's fields, sign-ups from social, v1 calls with the brand key,
// the inbox before the social service has it, and the calendar's week helpers.
import assert from "node:assert/strict";
import { test } from "node:test";
import { behind, cleanInput, countSignups, inboxView, postsView, SocialError, v1Caller } from "../src/lib/social/brandApi.ts";
import { approvable, dayKey, inTab, parseDay, pieceStatus, postTitle, weekDays, weekStart, type Post } from "../src/lib/social/shape.ts";

const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const HTTP_BAD = 400;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const WEEK = 7;
const SUNDAY_THE_27TH = 27;
const MONDAY_THE_21ST = 21;
const LATER = new Date(Date.now() + HOUR_MS).toISOString();
const YEAR = 2026;
const DECEMBER = 11;
const EVENING = 18;
const THREE = 3;
const TWO = 2;
/** An error whose message holds these words. */
const says = (words: string) => (e: unknown) => e instanceof Error && e.message.includes(words);

test("the editor's fields are checked and cleaned", () => {
  const ok = cleanInput({ text: "Hello", channel_ids: ["c1", "c1", "../x"], channel_text: { c1: "Hi on X", c9: "not picked" }, thread: ["two", " "], publish_at: LATER, mode: "draft" });
  assert.deepEqual(ok.channel_ids, ["c1"]);
  assert.deepEqual(ok.channel_text, { c1: "Hi on X" });
  assert.deepEqual(ok.thread, ["two"]);
  assert.equal(ok.mode, "draft");
  assert.throws(() => cleanInput({ text: " ", channel_ids: ["c1"], publish_at: LATER }), says("Write the post"));
  assert.throws(() => cleanInput({ text: "Hi", channel_ids: [], publish_at: LATER }), says("at least one account"));
  assert.throws(() => cleanInput({ text: "Hi", channel_ids: ["c1"], mode: "schedule" }), says("publish time"));
  assert.throws(() => cleanInput({ text: "Hi", channel_ids: ["c1"], mode: "schedule", publish_at: new Date(Date.now() - HOUR_MS).toISOString() }), says("hasn't passed"));
  // The next free slot needs no time.
  assert.equal(cleanInput({ text: "Hi", channel_ids: ["c1"], mode: "queue" }).publish_at, null);
  // Text the same as the main text isn't sent as its own version.
  assert.deepEqual(cleanInput({ text: "Hi", channel_ids: ["c1"], channel_text: { c1: "Hi" }, publish_at: LATER }).channel_text, {});
});

test("sign-ups from social count only social sources, this period apart from the one before", () => {
  const now = Date.parse("2026-12-17T12:00:00Z");
  const cut = now - WEEK * DAY_MS;
  const rows = [
    { created_at: "2026-12-16T09:00:00Z", src: "LinkedIn" },
    { created_at: "2026-12-16T10:00:00Z", src: "twitter" },
    { created_at: "2026-12-15T10:00:00Z", src: "linkedin" },
    { created_at: "2026-12-15T10:00:00Z", src: "newsletter" },
    { created_at: "2026-12-01T10:00:00Z", src: "facebook" },
    { created_at: "2026-12-15T10:00:00Z", src: null },
  ];
  const s = countSignups(rows, cut);
  assert.equal(s.total, THREE);
  assert.equal(s.previous, 1);
  assert.deepEqual(s.by_source, [
    { source: "LinkedIn", n: TWO },
    { source: "X", n: 1 },
  ]);
  assert.deepEqual(s.by_day, [
    { day: "2026-12-15", n: 1 },
    { day: "2026-12-16", n: TWO },
  ]);
});

test("v1 calls send the brand key and turn errors into plain words with their status", async () => {
  const seen: { url: string; auth: string }[] = [];
  const call = v1Caller("cb_brand_key", {
    base: "https://social.test",
    fetcher: (async (url: string, init: RequestInit) => {
      seen.push({ url, auth: new Headers(init.headers).get("authorization") ?? "" });
      return url.endsWith("/bad") ? new Response(JSON.stringify({ error: { message: "publish_at is required" } }), { status: HTTP_BAD }) : new Response(JSON.stringify({ posts: [] }), { status: HTTP_OK });
    }) as typeof fetch,
  });
  assert.deepEqual(await call("/posts"), { posts: [] });
  assert.equal(seen[0]!.url, "https://social.test/api/v1/posts");
  assert.equal(seen[0]!.auth, "Bearer cb_brand_key");
  await assert.rejects(call("/bad"), (e) => e instanceof SocialError && e.status === HTTP_BAD && e.message === "publish_at is required");
});

test("the inbox reads as not on yet while the social service doesn't have it", async () => {
  const missing = (async () => {
    throw new SocialError("Not found", HTTP_NOT_FOUND);
  }) as Parameters<typeof inboxView>[0];
  assert.deepEqual(await inboxView(missing, "open"), { on: false, threads: [], open_count: 0, channels: [] });
  const broken = (async () => {
    throw new SocialError("Y offset", HTTP_BAD);
  }) as Parameters<typeof inboxView>[0];
  await assert.rejects(inboxView(broken, "open"), says("Y offset"));
});

test("weeks start on Monday and posts sort into tabs", () => {
  const sun = new Date(YEAR, DECEMBER, SUNDAY_THE_27TH, EVENING);
  assert.equal(dayKey(weekStart(sun)), "2026-12-21");
  assert.equal(weekStart(sun).getDate(), MONDAY_THE_21ST);
  assert.equal(weekDays(weekStart(sun)).length, WEEK);
  assert.equal(dayKey(parseDay("2026-12-21")!), "2026-12-21");
  assert.equal(parseDay("21-12-2026"), null);
  const p = (status: Post["status"], at: string | null): Post => ({ id: status, status, text: "", publish_at: at, media_ids: [], thread: [], channels: [] });
  assert.ok(inTab(p("review", null), "drafts"));
  assert.ok(inTab(p("partial", null), "posted"));
  assert.ok(!inTab(p("deleted", null), "all"));
  assert.deepEqual(approvable([p("draft", LATER), p("draft", null), p("scheduled", LATER), p("draft", "2020-01-01T00:00:00Z")]).length, 1);
  assert.equal(pieceStatus("published"), "live");
  assert.equal(pieceStatus("review"), "ready");
  assert.equal(postTitle("\n  First line\nsecond"), "First line");
  assert.equal(postTitle(""), "Untitled post");
});

test("a campaign's piece catches up with its post: moved, gone out, and nothing when they agree", () => {
  const post = { id: "a", status: "published" as const, publish_at: LATER };
  const row = (o: object) => ({ id: "i1", ref: "a", goes_out: LATER, status: "live", ...o });
  assert.deepEqual(behind([row({})], [post]), []);
  assert.deepEqual(behind([row({ goes_out: new Date(LATER).toISOString().replace("Z", "+00:00") })], [post]), []);
  assert.deepEqual(behind([row({ status: "scheduled" })], [post]), [{ id: "i1", status: "live", goes_out: LATER }]);
  assert.deepEqual(behind([row({ goes_out: "2020-01-01T00:00:00Z" })], [post]), [{ id: "i1", status: "live", goes_out: LATER }]);
  assert.deepEqual(behind([row({ status: "ready" })], [{ ...post, status: "draft" }]), [], "an approved piece isn't pulled back to a draft");
  assert.deepEqual(behind([row({ ref: "gone", status: "draft" })], [post]), []);
});

/** Capybaroar's own cap on one /posts call (its src/lib/api/input.ts, MAX_RANGE_DAYS). */
const PARTNER_MAX_DAYS = 92;
const POSTS_PAGE_DAYS = 120;

test("Posts' 120 days are read in parts the social service takes, each post once and none missed", async () => {
  const start = Date.parse("2026-10-24T04:39:00Z");
  const all = [0, 45, 60, 90, 119].map((d) => ({ id: `p${d}`, status: "published", text: "Hi", publish_at: new Date(start + d * DAY_MS).toISOString(), media_ids: [], thread: [], channels: [] }));
  const fetcher = (async (url: string) => {
    const u = new URL(url);
    if (u.pathname.endsWith("/channels")) return Response.json({ channels: [] });
    if (u.pathname.endsWith("/queue")) return Response.json({ publish_at: null });
    const from = Date.parse(u.searchParams.get("from")!);
    const to = Date.parse(u.searchParams.get("to")!);
    if (to - from > PARTNER_MAX_DAYS * DAY_MS) return Response.json({ error: { message: `A range can be up to ${PARTNER_MAX_DAYS} days` } }, { status: HTTP_BAD });
    // Both ends count, so a post right where two parts meet comes back twice.
    return Response.json({ posts: all.filter((p) => Date.parse(p.publish_at) >= from && Date.parse(p.publish_at) <= to) });
  }) as typeof fetch;
  const rows = { select: () => rows, eq: () => rows, gte: () => rows, lt: () => Promise.resolve({ data: [], error: null }), in: () => Promise.resolve({ data: [], error: null }) };
  const db = { from: () => rows } as unknown as Parameters<typeof postsView>[0];
  const v = await postsView(db, "ws", v1Caller("key", { fetcher, base: "https://social.test" }), new Date(start), new Date(start + POSTS_PAGE_DAYS * DAY_MS));
  assert.deepEqual(v.posts.map((p) => p.id), all.map((p) => p.id));
});
