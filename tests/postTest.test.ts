// A/B tests and each reader's time zone on posts (src/lib/newsletters/postTest.ts, docs/v4-kc.md): the shares, the
// suggested audience, titles per plan, the publish request's test and wall time, the writer's hand-off, the zone math,
// and that the database holds the same rules (207_post_tests_zones.sql).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { zoneName } from "../src/lib/forms/submit.ts";
import {
  abTestLink,
  knownPostError,
  localTimeReady,
  maxSubjects,
  minutesWords,
  perVersion,
  readLocalTime,
  readPostTest,
  suggestedAudience,
  testShare,
  TEST_MINUTES,
  titlesFromSearch,
  wallToInstant,
} from "../src/lib/newsletters/postTest.ts";
import { allows, lockLine } from "../src/lib/plans.ts";

const UUID = "0b5c1f2e-4a3d-4c6b-9e8f-1a2b3c4d5e6f";
const HOUR_MS = 3_600_000;
const TWO = 2;
const THREE = 3;
const FOUR = 4;
const FIVE = 5;
const SIX = 6;
const VERSIONS = [TWO, THREE, FOUR, FIVE];
const SHARE_TWO = 15;
const SHARE_MORE = 10;
const READERS = 40;
const HALF_HOUR = 30;
const HOUR = 60;
const HOUR_AND_HALF = 90;
const FOUR_HOURS = 240;
const ODD = 45;
const STEP = 30;
const STEPS = 8;
const SUGGEST_BASE = 500;
const SUGGEST_STEP = 250;
const AHEAD_HOURS = 30;
const LONG = 61;
const NOT_TEXT = 42;
const SQL = readFileSync(new URL("../supabase/migrations/207_post_tests_zones.sql", import.meta.url), "utf8");

test("each version's share and the suggested audience follow Kit's numbers", () => {
  assert.deepEqual(VERSIONS.map(testShare), [SHARE_TWO, SHARE_MORE, SHARE_MORE, SHARE_MORE]);
  assert.deepEqual(VERSIONS.map(suggestedAudience), VERSIONS.map((v) => SUGGEST_BASE + (v - TWO) * SUGGEST_STEP));
  assert.equal(perVersion(READERS, TWO), SIX);
  assert.equal(perVersion(READERS, THREE), FOUR);
  assert.equal(perVersion(FIVE, TWO), 0);
  assert.deepEqual(TEST_MINUTES, Array.from({ length: STEPS }, (_, i) => (i + 1) * STEP));
  assert.deepEqual([HALF_HOUR, HOUR, HOUR_AND_HALF, FOUR_HOURS].map(minutesWords), ["30 minutes", "1 hour", "1½ hours", "4 hours"]);
});

test("titles per plan match post_test_max: Free 2, Starter 4, Pro and up 5", () => {
  assert.deepEqual(["free", "starter", "pro", "team", "business", null].map(maxSubjects), [TWO, FOUR, FIVE, FIVE, FIVE, TWO]);
  assert.ok(SQL.includes("case plan_rank(p_plan) when 0 then 2 when 1 then 4 else 5 end"), "post_test_max holds the same");
  assert.equal(allows("starter", "post_local_time"), true);
  assert.equal(allows("free", "post_local_time"), false);
  assert.equal(allows("starter", "post_content_test"), false);
  assert.equal(allows("pro", "post_content_test"), true);
  assert.equal(lockLine("post_content_test"), "Content tests are on Pro and up.");
  assert.ok(SQL.includes("Content tests are on Pro and up"), "the database says the same");
});

test("the publish request's test is read and checked", () => {
  assert.equal(readPostTest(undefined), null);
  assert.equal(readPostTest(null), null);
  assert.deepEqual(readPostTest({ kind: "subject", minutes: HOUR, subjects: [" Spring ", "", "Summer"] }), { kind: "subject", minutes: HOUR, subjects: ["Spring", "Summer"], contentEmail: null });
  assert.deepEqual(readPostTest({ kind: "content", minutes: FOUR_HOURS, contentEmail: UUID }), { kind: "content", minutes: FOUR_HOURS, subjects: [], contentEmail: UUID });
  assert.deepEqual(readPostTest({ kind: "subject", minutes: ODD, subjects: ["B"] }), { error: "Pick a test time of 30 minutes to 4 hours." });
  assert.deepEqual(readPostTest({ kind: "subject", minutes: HALF_HOUR, subjects: [] }), { error: "Add a second title." });
  assert.deepEqual(readPostTest({ kind: "subject", minutes: HALF_HOUR, subjects: ["B", "C", "D", "E", "F"] }), { error: "Test up to 5 titles." });
  assert.deepEqual(readPostTest({ kind: "content", minutes: HALF_HOUR, contentEmail: "nope" }), { error: "Write version B first." });
  assert.deepEqual(readPostTest({ kind: "body", minutes: HALF_HOUR }), { error: "Test the subject or the content." });
});

test("a wall time has a day and a time and no zone", () => {
  assert.equal(readLocalTime("2026-12-20T09:00"), "2026-12-20T09:00");
  assert.equal(readLocalTime("2026-12-20T09:00Z"), null);
  assert.equal(readLocalTime("2026-02-30T09:00"), null);
  assert.equal(readLocalTime("2026-12-20T24:00"), null);
  assert.equal(readLocalTime(NOT_TEXT), null);
});

test("a wall time in a zone is the right instant, across summer time", () => {
  assert.equal(new Date(wallToInstant("2026-12-20T09:00", "Asia/Tokyo")).toISOString(), "2026-12-20T00:00:00.000Z");
  assert.equal(new Date(wallToInstant("2026-12-20T09:00", "America/New_York")).toISOString(), "2026-12-20T14:00:00.000Z");
  assert.equal(new Date(wallToInstant("2026-07-20T09:00", "America/New_York")).toISOString(), "2026-07-20T13:00:00.000Z");
  assert.equal(new Date(wallToInstant("2026-12-20T09:00", "Asia/Kathmandu")).toISOString(), "2026-12-20T03:15:00.000Z");
  const now = Date.parse("2026-12-15T09:00:00Z");
  assert.equal(localTimeReady("2026-12-16T14:00", "UTC", now), false, "29 hours is too soon");
  assert.equal(localTimeReady("2026-12-16T15:00", "UTC", now), true);
  assert.equal(wallToInstant("2026-12-16T15:00", "UTC") - now, AHEAD_HOURS * HOUR_MS);
});

test("the writer's Make A/B test hands its titles to Publish", () => {
  const link = abTestLink("t1", "p1", ["Spring", " ", "Summer", "Fall", "Winter", "Extra"]);
  assert.equal(link.path, "newsletters/t1/publish/p1");
  assert.deepEqual(titlesFromSearch(`?${link.query}`), ["Spring", "Summer", "Fall", "Winter"]);
  assert.equal(titlesFromSearch("?x=1"), null);
  assert.deepEqual(titlesFromSearch("test=subject&titles=not-json"), []);
});

test("post_send's refusals show as they are; others don't", () => {
  assert.equal(knownPostError("Your plan tests up to 4 titles"), "Your plan tests up to 4 titles.");
  assert.equal(knownPostError("Pick a time at least 30 hours ahead"), "Pick a time at least 30 hours ahead.");
  assert.equal(knownPostError("relation does not exist"), null);
});

test("a form fill keeps the browser's zone only when it looks like one", () => {
  assert.equal(zoneName("Europe/Paris"), "Europe/Paris");
  assert.equal(zoneName("America/Argentina/Buenos_Aires"), "America/Argentina/Buenos_Aires");
  assert.equal(zoneName("Paris; drop table"), null);
  assert.equal(zoneName("x".repeat(LONG)), null);
  assert.equal(zoneName(FIVE), null);
});
