// Social's own pages (docs/social-plan.md): the editor's fields, sign-ups from social, v1 calls with the brand key,
// the inbox before the social service has it, and the calendar's week helpers.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanInput, countSignups, inboxView, SocialError, v1Caller } from "../src/lib/social/brandApi.ts";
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
  assert.throws(() => cleanInput({ text: "Hi", channel_ids: ["c1"], mode: "schedule" }), says("when it goes out"));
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
    throw new SocialError("Down", HTTP_BAD);
  }) as Parameters<typeof inboxView>[0];
  await assert.rejects(inboxView(broken, "open"), says("Down"));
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
