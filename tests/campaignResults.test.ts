// A sent campaign's Performance and Recipients tabs (docs/campaign-page-plan.md Part 4): the strip's rates, the
// 48-hour timeline cut at the present hour, status tags, and the pages Save as list reads
// (src/components/app/emails/campaign/results.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { contactIds, hoursSoFar, PEOPLE_PAGE_MAX, pageOffsets, rate, statCells, statusTag, TIMELINE_HOURS } from "../src/components/app/emails/campaign/results.ts";

const HOUR_MS = 3_600_000;
const START = "2026-11-20T09:00:00Z";
const HOURS = Array.from({ length: TIMELINE_HOURS + 1 }, (_, h) => ({ h, opened: h, clicked: 0 }));
const at = (hours: number) => new Date(START).getTime() + hours * HOUR_MS;
const HALF_DAY = 12;
const TWO_HOURS_AND_A_BIT = 2.2;
const THIRD_HOUR = 3;
const A_WEEK = 168;
const FIRST_TWO_HOURS = 2;
const WHOLE = 100;
const PAGES = 2;
/** The demo's November update. */
const N_SENT = 1874;
const N_DELIVERED = 1859;
const N_OPENED = 894;
const N_CLICKED = 97;
const N_UNSUBSCRIBED = 6;
const N_MEETINGS = 12;
const SENT = { sent: N_SENT, delivered: N_DELIVERED, opened: N_OPENED, clicked: N_CLICKED, unsubscribed: N_UNSUBSCRIBED, meetings: N_MEETINGS, forms: 0, waiting: 0 };
const OPEN_RATE = 48.1;
/** Half way out, with forms filled. */
const E_SENT = 10;
const E_FORMS = 2;
const E_WAITING = 5;
const EARLY = { sent: E_SENT, delivered: 0, opened: 1, clicked: 0, unsubscribed: 0, meetings: 1, forms: E_FORMS, waiting: E_WAITING };
const OPENED_CELL = 2;
const BOOKED_CELL = 5;

test("rates have one decimal and nothing out of nothing is 0", () => {
  assert.equal(rate(SENT.opened, SENT.delivered), OPEN_RATE);
  assert.equal(rate(0, 0), 0);
  assert.equal(rate(1, 1), WHOLE);
});

test("the strip: sent as a count, the rest as rates out of what was delivered", () => {
  assert.deepEqual(
    statCells(SENT).map((c) => [c.label, c.value, c.note]),
    [
      ["Sent", "1,874", ""],
      ["Delivered", "99.2%", "1,859"],
      ["Opened", "48.1%", "894 people"],
      ["Clicked", "5.2%", "97 people"],
      ["Unsubscribed", "0.3%", "6 people"],
      ["Booked", "12", "meetings"],
    ],
  );
  const early = statCells(EARLY);
  assert.equal(early[0]!.note, "5 still to send");
  assert.equal(early[OPENED_CELL]!.value, "10%", "before any delivery is known, rates are out of what was sent");
  assert.equal(early[BOOKED_CELL]!.note, "2 forms filled");
});

test("the timeline stops at the present hour, keeps the first hour, and never runs past 48", () => {
  assert.equal(hoursSoFar(HOURS, START, at(TWO_HOURS_AND_A_BIT)).at(-1)!.h, THIRD_HOUR);
  assert.equal(hoursSoFar(HOURS, START, at(HALF_DAY)).length, HALF_DAY + 1);
  assert.equal(hoursSoFar(HOURS, START, at(0)).length, FIRST_TWO_HOURS, "just sent: hours 0 and 1");
  assert.equal(hoursSoFar(HOURS, START, at(A_WEEK)).length, TIMELINE_HOURS + 1);
});

test("each status has a tag, and an unknown one shows as itself in gray", () => {
  assert.deepEqual(statusTag("clicked"), { label: "Clicked", tone: "green" });
  assert.equal(statusTag("bounced").tone, "red");
  assert.equal(statusTag("complained").label, "Marked as spam");
  assert.equal(statusTag("unsubscribed").tone, "amber");
  assert.equal(statusTag("waiting").tone, "gray");
  assert.deepEqual(statusTag("new"), { label: "new", tone: "gray" });
});

test("Save as list reads every page once and keeps each contact once", () => {
  assert.deepEqual(pageOffsets(0), []);
  assert.deepEqual(pageOffsets(PEOPLE_PAGE_MAX), [0]);
  assert.deepEqual(pageOffsets(PEOPLE_PAGE_MAX * PAGES + 1), [0, PEOPLE_PAGE_MAX, PEOPLE_PAGE_MAX * PAGES]);
  assert.deepEqual(contactIds([{ contact: "a" }, { contact: null }, { contact: "b" }, { contact: "a" }]), ["a", "b"]);
});
