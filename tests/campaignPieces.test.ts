// A campaign's pieces as its page and Social's calendar show them (src/lib/campaigns/pieces.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { livePieces, networkOf, openDay, pieceKind, pieceName, planWeeks, readSpan } from "../src/lib/campaigns/pieces.ts";
import type { Item } from "../src/lib/campaigns/shape.ts";
import { asPost, dayKey, movable, type Post } from "../src/lib/social/shape.ts";

const item = (o: Partial<Item>): Item => ({ id: "i", plan_id: "p", kind: "social", app: "capybaroar", title: "", channel: "", goes_out: null, status: "idea", ref: "", note: "", made_by: "tia", position: 0, updated_at: "", ...o });

test("a social piece's network shows once: as its logo, not in its name", () => {
  const thread = item({ title: "X thread: Why marketing is your edge now" });
  assert.deepEqual([networkOf(thread), pieceName(thread), pieceKind(thread)], ["x", "Why marketing is your edge now", "X thread"]);
  const post = item({ title: "LinkedIn: Katalon case study", channel: "linkedin" });
  assert.deepEqual([networkOf(post), pieceName(post), pieceKind(post)], ["linkedin", "Katalon case study", "LinkedIn post"]);
});

test("words that only look like a network stay in the name", () => {
  const note = item({ title: "Reminder: doors open at six" });
  assert.deepEqual([networkOf(note), pieceName(note), pieceKind(note)], ["", "Reminder: doors open at six", "Social post"]);
  assert.equal(pieceName(item({ kind: "email", title: "X: what changed" })), "X: what changed");
  assert.equal(pieceName(item({ title: "LinkedIn:" })), "LinkedIn:");
});

test("a piece takes the date and status of the post or email it became", () => {
  const at = "2027-01-05T09:00:00.000Z";
  const [post, email, idea, gone] = livePieces(
    [item({ ref: "post1", status: "scheduled", goes_out: "2027-01-01T09:00:00.000Z" }), item({ kind: "email", app: "claritia", ref: "mail1", status: "draft" }), item({ goes_out: at }), item({ ref: "post2", status: "scheduled" })],
    [{ id: "post1", status: "published", publish_at: at, channels: [{ channel_id: "c1" }] as Post["channels"] }],
    [{ id: "mail1", status: "scheduled", send_at: at }],
  );
  assert.deepEqual([post!.status, post!.goes_out], ["live", at]);
  assert.deepEqual([email!.status, email!.goes_out], ["scheduled", at]);
  assert.deepEqual([idea!.status, idea!.goes_out], ["idea", at]);
  assert.equal(gone!.status, "scheduled");
});

test("an email still being written keeps the campaign's own date and status", () => {
  const [i] = livePieces([item({ kind: "email", app: "claritia", ref: "m", status: "ready", goes_out: "2027-01-05T09:00:00.000Z" })], [], [{ id: "m", status: "draft", send_at: null }]);
  assert.deepEqual([i!.status, i!.goes_out], ["ready", "2027-01-05T09:00:00.000Z"]);
});

test("the campaign's weeks run from its first day to its last piece, across a new year", () => {
  const weeks = planWeeks({ starts_on: "2026-12-28", ends_on: "2027-01-10" }, [{ goes_out: new Date(2027, 0, 12, 9).toISOString() }]);
  assert.deepEqual([dayKey(weeks[0]!), dayKey(weeks.at(-1)!), weeks.length], ["2026-12-28", "2027-01-17", 21]);
  assert.equal(planWeeks({ starts_on: "2026-12-28", ends_on: "2027-03-31" }, []).length, 0);
  assert.equal(planWeeks({ starts_on: null, ends_on: null }, []).length, 0);
});

test("posts are read for the campaign's whole weeks, never more than one read takes", () => {
  const short = readSpan({ starts_on: "2026-12-28", ends_on: "2027-01-10" }, []);
  assert.deepEqual([dayKey(short.from), dayKey(short.to)], ["2026-12-28", "2027-01-11"]);
  const long = readSpan({ starts_on: "2026-12-28", ends_on: "2027-12-31" }, []);
  const undated = readSpan({ starts_on: null, ends_on: null }, [item({ ref: "p1", goes_out: null })]);
  assert.ok(undated.from < new Date() && +undated.to > Date.now() + 60 * 86_400_000, "a post with no date saved is looked for around today");
  assert.ok(long.to.getTime() - long.from.getTime() < 120 * 86_400_000);
  assert.equal(+readSpan({ starts_on: null, ends_on: null }, []).from, +readSpan({ starts_on: null, ends_on: null }, []).from);
});

test("the calendar opens on the next piece, else the first day", () => {
  const now = new Date(2026, 11, 30, 12);
  const items = [new Date(2026, 11, 28, 9), new Date(2027, 0, 5, 9)].map((d) => ({ goes_out: d.toISOString() }));
  assert.equal(dayKey(openDay({ starts_on: "2026-12-28" }, items, now)), "2027-01-05");
  assert.equal(dayKey(openDay({ starts_on: "2026-12-28" }, [], now)), "2026-12-28");
});

test("only a piece that is still a plan can be dragged; a scheduled email can't be moved from here", () => {
  const can = (status: Item["status"]) => movable(asPost({ ...item({ status, goes_out: "2027-01-05T09:00:00.000Z" }), plan_name: "P" }));
  assert.deepEqual((["idea", "draft", "ready", "scheduled", "live", "done", "failed"] as const).map(can), [true, true, true, false, false, false, false]);
});
