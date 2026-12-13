import { test } from "node:test";
import assert from "node:assert/strict";
import { readPublish, sendList } from "../src/lib/newsletters/publish.ts";

// Publishing a post (docs/newsletter-v3-plan.md): a web-only post is never emailed, a paid-only post goes only to the
// paid list, and a time must be ahead and within a year.

const NOW = Date.parse("2026-12-13T12:00:00Z");
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const YEAR_AND_A_BIT = 400;
const ids = { topicId: "11111111-1111-4111-8111-111111111111", emailId: "22222222-2222-4222-8222-222222222222" };

test("the defaults: everyone, readable by everyone, comments on, now", () => {
  const r = readPublish(ids, NOW);
  assert.ok(!("error" in r));
  assert.equal(r.audience, "everyone");
  assert.equal(r.webRead, "everyone");
  assert.equal(r.comments, "everyone");
  assert.equal(r.at, null);
});

test("unknown choices fall back, bad ids are refused", () => {
  const r = readPublish({ ...ids, audience: "friends", comments: "maybe" }, NOW);
  assert.ok(!("error" in r) && r.audience === "everyone" && r.comments === "everyone");
  assert.deepEqual(readPublish({ topicId: "x", emailId: ids.emailId }, NOW), { error: "Post not found." });
});

test("times: past and far ahead are refused, web-only has no time", () => {
  assert.deepEqual(readPublish({ ...ids, sendAt: new Date(NOW - HOUR_MS).toISOString() }, NOW), { error: "Pick a time in the future." });
  assert.deepEqual(readPublish({ ...ids, sendAt: new Date(NOW + YEAR_AND_A_BIT * DAY_MS).toISOString() }, NOW), { error: "Pick a time within a year." });
  assert.deepEqual(readPublish({ ...ids, audience: "web", sendAt: new Date(NOW + HOUR_MS).toISOString() }, NOW), { error: "Web-only posts go live now." });
  const later = readPublish({ ...ids, sendAt: new Date(NOW + HOUR_MS).toISOString() }, NOW);
  assert.ok(!("error" in later) && later.at === new Date(NOW + HOUR_MS).toISOString());
});

test("who it's emailed to", () => {
  const lists = { free: "free-list", paid: "paid-list" };
  assert.equal(sendList("everyone", lists), "free-list");
  assert.equal(sendList("paid", lists), "paid-list");
  assert.equal(sendList("web", lists), null);
  assert.equal(sendList("paid", { free: "free-list", paid: null }), null);
});
