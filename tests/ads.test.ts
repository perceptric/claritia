// Ads (supabase/migrations/198_ads.sql, src/lib/ads): how emails are hashed before they go to an ad platform, how
// money and counts are read, the days a sync reads, and the names remote audiences get.
import assert from "node:assert/strict";
import { test } from "node:test";
import { hashEmail, hashEmails, normalizeEmail } from "../src/lib/ads/hash.ts";
import { decimalToMicros, isAccountId, toAmount, toCount, windowOf, windowPieces } from "../src/lib/ads/numbers.ts";
import { audienceName, audienceTag, isAdPlatform } from "../src/lib/ads/types.ts";

/** SHA-256 of "test@example.com", from any SHA-256 tool. */
const TEST_HASH = "973dfe463ec85785f5f95af5ba3906eedb2d931c24e69824a89ea65dba4e813b";
const HEX_LENGTH = 64;
const TENTH_MICROS = 100_000;
const ONE_AND_HALF_UNITS = 1.5;
const COUNT_TEXT = "1200";
const COUNT = 1200;
const FRACTION = 3.9;
const FLOORED = 3;
const AMOUNT = 2.3333;
// 64 lower-case hex characters: accepts "973dfe46…813b" (all 64), rejects "973DFE" and "xyz".
// https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B64%7D%24&testString=973dfe463ec85785f5f95af5ba3906eedb2d931c24e69824a89ea65dba4e813b
const HEX = /^[0-9a-f]{64}$/;
const TWELVE_34 = 12_340_000;
const SEVEN = 7_000_000;
const ONE_AND_HALF = 1_500_000;
const ROUNDED = 12_345_679;
const DAYS_30 = 30;
const DAYS_90 = 90;
const PIECE = 30;
const THREE = 3;
const NOW = Date.parse("2026-12-15T10:00:00Z");
const LATE_NOW = Date.parse("2026-12-15T23:59:59Z");
const AUDIENCE = "7f3a9c2e-1b4d-4e8f-9a0b-c1d2e3f4a5b6";
const LONG_NAME_CHARS = 200;
const KEPT_NAME_CHARS = 80;

test("an email is trimmed and lower-cased, then hashed with SHA-256 as hex", () => {
  assert.equal(normalizeEmail("  Test@Example.COM \n"), "test@example.com");
  assert.equal(hashEmail("test@example.com"), TEST_HASH);
  assert.equal(hashEmail("  Test@Example.COM "), TEST_HASH);
  assert.equal(hashEmail("ana@acme.com").length, HEX_LENGTH);
  assert.match(hashEmail("ana@acme.com"), HEX);
});

test("a batch hashes each address once, in order, and leaves blanks out", () => {
  const out = hashEmails(["Ana@Acme.com", " ", "ben@acme.com", "ana@acme.com "]);
  assert.deepEqual(out, [hashEmail("ana@acme.com"), hashEmail("ben@acme.com")]);
  assert.deepEqual(hashEmails([]), []);
});

test("money in decimal strings or numbers becomes micros, exactly", () => {
  assert.equal(decimalToMicros("12.34"), TWELVE_34);
  assert.equal(decimalToMicros("7"), SEVEN);
  assert.equal(decimalToMicros(" 7. "), SEVEN);
  assert.equal(decimalToMicros(ONE_AND_HALF_UNITS), ONE_AND_HALF);
  assert.equal(decimalToMicros("0.1"), TENTH_MICROS);
  // The seventh digit rounds.
  assert.equal(decimalToMicros("12.3456789"), ROUNDED);
  assert.equal(decimalToMicros("0.0000004"), 0);
  assert.equal(decimalToMicros("0.0000005"), 1);
  // Anything else is nothing spent.
  ["1e5", "-3", "12,5", "", null, undefined, Number.NaN, {}].forEach((bad) => assert.equal(decimalToMicros(bad), 0, String(bad)));
});

test("counts and conversions read strings and numbers; the rest is 0", () => {
  assert.equal(toCount(COUNT_TEXT), COUNT);
  assert.equal(toCount(FRACTION), FLOORED);
  assert.equal(toCount("-4"), 0);
  assert.equal(toCount("x"), 0);
  assert.equal(toAmount("2.333333"), AMOUNT);
  assert.equal(toAmount(undefined), 0);
  assert.ok(isAccountId("1234567890"));
  assert.ok(!isAccountId("act_123"));
  assert.ok(!isAccountId(""));
});

test("a sync reads the last 30 or 90 days up to today, in pieces when asked", () => {
  assert.deepEqual(windowOf(DAYS_30, NOW), { from: "2026-11-16", to: "2026-12-15" });
  assert.deepEqual(windowOf(DAYS_30, LATE_NOW), { from: "2026-11-16", to: "2026-12-15" });
  const ninety = windowOf(DAYS_90, NOW);
  assert.deepEqual(ninety, { from: "2026-09-17", to: "2026-12-15" });
  const pieces = windowPieces(ninety, PIECE);
  assert.equal(pieces.length, THREE);
  assert.deepEqual(pieces, [
    { from: "2026-09-17", to: "2026-10-16" },
    { from: "2026-10-17", to: "2026-11-15" },
    { from: "2026-11-16", to: "2026-12-15" },
  ]);
  assert.deepEqual(windowPieces({ from: "2026-12-15", to: "2026-12-15" }, PIECE), [{ from: "2026-12-15", to: "2026-12-15" }]);
});

test("a remote audience's name carries a tag unique to the linked list", () => {
  assert.equal(audienceTag(AUDIENCE), "Claritia 7f3a9c2e");
  assert.equal(audienceName("Webinar leads", AUDIENCE), "Webinar leads (Claritia 7f3a9c2e)");
  assert.equal(audienceName("   ", AUDIENCE), "List (Claritia 7f3a9c2e)");
  const long = audienceName("x".repeat(LONG_NAME_CHARS), AUDIENCE);
  assert.ok(long.startsWith("x".repeat(KEPT_NAME_CHARS) + " ("));
  assert.ok(isAdPlatform("linkedin_ads"));
  assert.ok(!isAdPlatform("hubspot"));
});
