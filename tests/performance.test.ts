// Emails › Performance at any size (docs/performance.md): counts while there are few, rates once there are enough, "–"
// for what can't be seen, and the right next step when there's nothing.
import assert from "node:assert/strict";
import { test } from "node:test";
import { big, cardsOf, pct, reaches, shareCell, startOf, viewOf, type Counts } from "../src/lib/emails/performance.ts";

const none: Counts = { sent: 0, delivered: 0, tracked: 0, opened: 0, clickable: 0, clicked: 0, unsubscribed: 0 };
const all = (sent: number, o: Partial<Counts> = {}): Counts => ({ ...none, sent, delivered: sent, tracked: sent, clickable: sent, ...o });
const cards = (now: Counts, before = none, people = 1, people_before = 0) => Object.fromEntries(cardsOf({ people, people_before, now, before }, "30 days", "Nov 27").map((c) => [c.label, [c.value, c.note, c.tone]]));

test("four emails from an app: opens aren't tracked, so they're never 0", () => {
  assert.deepEqual(cards({ ...all(4), tracked: 0 }), {
    Contacts: ["1", "+1 since Nov 27", "up"],
    "Emails sent": ["4", "", "same"],
    Delivered: ["4", "of 4", "same"],
    Opened: ["–", "Not tracked", "same"],
    Clicked: ["0", "of 4", "same"],
    Unsubscribed: ["–", "Not tracked", "same"],
  });
  assert.equal(cards({ ...all(4), clickable: 0 }).Clicked![0], "–");
});

test("counts turn into rates at 50, and a change needs 50 on both sides", () => {
  assert.deepEqual(cards(all(49, { opened: 12 })).Opened, ["12", "of 49", "same"]);
  assert.deepEqual(cards(all(50, { opened: 12 }), all(49, { opened: 40 }))["Open rate"], ["24%", "12 of 50", "same"]);
  assert.deepEqual(cards(all(100, { opened: 30 }), all(50, { opened: 10 }))["Open rate"], ["30%", "+10 pts", "up"]);
  assert.deepEqual(cards(all(100), all(50))["Emails sent"], ["100", "+100% on last 30 days", "up"]);
  assert.deepEqual(cards(all(100), all(3))["Emails sent"], ["100", "", "same"]);
  assert.deepEqual(cards(all(100, { unsubscribed: 2 }), all(100))["Unsubscribe rate"], ["2%", "+2 pts", "down"]);
});

test("no sends says nothing about rates", () => {
  const c = cards(none, none, 5, 5);
  assert.deepEqual(c.Opened, ["–", "", "same"]);
  assert.deepEqual(c.Contacts, ["5", "No change", "same"]);
});

test("numbers of every size", () => {
  assert.deepEqual([0, 999, 9319, 999_999, 1_000_000, 1_249_999, 12_000_000, 1_234_567_890].map(big), ["0", "999", "9,319", "999,999", "1M", "1.24M", "12M", "1,234.56M"]);
  assert.deepEqual([pct(0, 0), pct(0, 9000), pct(2, 9000), pct(1, 3), pct(9000, 9000)], ["–", "0%", "<0.1%", "33.3%", "100%"]);
  assert.deepEqual([shareCell(0, 0), shareCell(12, 27), shareCell(12, 50)], ["–", "12 of 27", "24%"]);
});

test("the emails part for each number of sends", () => {
  assert.deepEqual([0, 1, 9, 10, 49, 50, 1_000_000].map(viewOf), ["none", "sends", "sends", "both", "both", "emails", "emails"]);
});

test("the first screen shows only when there's nothing to report", () => {
  const d = { people: 0, last_at: null, domain: false, forms: [] };
  assert.equal(startOf(d), "domain");
  assert.equal(startOf({ ...d, domain: true }), "first");
  assert.equal(startOf({ ...d, people: 1 }), null);
  assert.equal(startOf({ ...d, forms: [1] }), null);
  assert.equal(startOf({ ...d, last_at: "2026-01-01T00:00:00Z" }), null);
});

test("a quiet period offers the shortest one that has the last email", () => {
  const now = Date.parse("2026-12-26T08:00:00Z");
  assert.equal(reaches("2026-12-16T23:00:00Z", now, "7"), "30");
  assert.equal(reaches("2026-11-27T01:00:00Z", now, "7"), "30");
  assert.equal(reaches("2026-11-26T23:00:00Z", now, "7"), "90");
  assert.equal(reaches("2026-02-01T00:00:00Z", now, "30"), "365");
  assert.equal(reaches("2024-02-01T00:00:00Z", now, "30"), null);
  assert.equal(reaches(null, now, "7"), null);
});
