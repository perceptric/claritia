// Audiences' words (docs/audiences-clean-plan.md): the numbers over the table, the stars as a word, the activity lines
// and the ready-made views' addresses (src/lib/emails/audienceWords.ts, src/lib/nav.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { activityLine, activityWords, isReady, READY_LABEL, READY_VIEWS, shortDate, STARS_MAX, starsWord, statLines, whenWords } from "../src/lib/emails/audienceWords.ts";
import { activeItem, audienceViewId, emailsPage, resolveRoute } from "../src/lib/nav.ts";

const ID = "11111111-1111-4111-8111-111111111111";
/** The demo's numbers: people, subscribed, new in 30 days and the 30 before, unsubscribed and in 30 days. */
const PEOPLE = 2481;
const SUBSCRIBED = 2108;
const NEW_30 = 214;
const NEW_BEFORE = 181;
const UNSUBSCRIBED = 96;
const UNSUBSCRIBED_30 = 12;
const STATS = { people: PEOPLE, subscribed: SUBSCRIBED, new_30: NEW_30, new_before: NEW_BEFORE, unsubscribed: UNSUBSCRIBED, unsubscribed_30: UNSUBSCRIBED_30 };
/** 5 stars down to 1. */
const STARS = Array.from({ length: STARS_MAX }, (_, i) => STARS_MAX - i);

test("the numbers over the table: one number each, and the share subscribed", () => {
  assert.deepEqual(statLines(STATS), [
    { label: "Contacts", value: "2,481", note: "" },
    { label: "Subscribed", value: "2,108", note: "85%" },
    { label: "New in 30 days", value: "214", note: "" },
    { label: "Unsubscribed", value: "96", note: "" },
  ]);
  const none = statLines({ people: 0, subscribed: 0, new_30: 0, new_before: 0, unsubscribed: 0, unsubscribed_30: 0 });
  assert.equal(none[1]!.note, "", "no share of no one");
});

test("what a person did, in words, and nothing when they did nothing", () => {
  assert.equal(activityWords(3, 1), "3 opens, 1 form");
  assert.equal(activityWords(1, 0), "1 open");
  assert.equal(activityWords(0, 2), "2 forms");
  assert.equal(activityWords(0, 0), "");
});

test("a time reads as how long ago for a week, then as its date", () => {
  const now = new Date("2026-12-24T12:00:00");
  const at = (iso: string) => whenWords(new Date(iso).toISOString(), now);
  assert.equal(at("2026-12-24T11:59:40"), "Just now");
  assert.equal(at("2026-12-24T11:51:00"), "9m ago");
  assert.equal(at("2026-12-24T09:00:00"), "3h ago");
  assert.equal(at("2026-12-18T12:00:00"), "6d ago");
  assert.equal(at("2026-12-17T12:00:00"), "Dec 17");
  assert.equal(at("2025-12-17T12:00:00"), "Dec 17, 2025");
  assert.equal(whenWords("not a date", now), "");
});

test("stars as a word, and nothing without stars", () => {
  assert.deepEqual(STARS.map(starsWord), ["Very active", "Active", "Sometimes", "Rarely", "Not active"]);
  assert.equal(starsWord(null), "");
  assert.equal(starsWord(undefined), "");
});

test("activity lines", () => {
  assert.equal(activityLine({ kind: "added", text: "import" }), "Added by import");
  assert.equal(activityLine({ kind: "added", text: "form" }), "Added from a form");
  assert.equal(activityLine({ kind: "added", text: "" }), "Added");
  assert.equal(activityLine({ kind: "joined", text: "Customers" }), "Joined Customers");
  assert.equal(activityLine({ kind: "opened", text: "December update" }), "Opened December update");
  assert.equal(activityLine({ kind: "clicked", text: "December update" }), "Clicked December update");
  assert.equal(activityLine({ kind: "form", text: "Demo request" }), "Submitted Demo request");
  assert.equal(activityLine({ kind: "meeting", text: "Intro call" }), "Booked Intro call");
  assert.equal(activityLine({ kind: "unsubscribed", text: "" }), "Unsubscribed");
});

test("short dates", () => {
  const now = new Date("2026-12-15T12:00:00");
  assert.equal(shortDate("2026-12-14T10:00:00", now), "Dec 14");
  assert.equal(shortDate("2025-10-18T10:00:00", now), "Oct 18, 2025");
  assert.equal(shortDate("nope", now), "");
});

test("every view has its own address, and unknown ones open the table", () => {
  assert.deepEqual(READY_VIEWS.map((k) => READY_LABEL[k]), ["Opened in 30 days", "Never opened", "Submitted a form", "Possible duplicates", "Not engaged in 12 months"]);
  assert.ok(isReady("filled"));
  assert.ok(!isReady("booked"), "Booked a meeting went with Scheduling");
  assert.ok(!isReady("nope"));
  READY_VIEWS.forEach((k) => {
    assert.deepEqual(emailsPage(`audiences/ready/${k}`), { page: "audiences", id: `audiences/ready/${k}`, view: `ready:${k}` });
    assert.equal(audienceViewId(`ready:${k}`), `audiences/ready/${k}`);
  });
  assert.deepEqual(emailsPage("audiences/ready/nope"), { page: "audiences", id: "audiences" });
  assert.deepEqual(emailsPage(`audiences/list/${ID}`), { page: "audiences", id: `audiences/list/${ID}`, view: `list:${ID}` });
  assert.deepEqual(emailsPage(`audiences/segment/${ID}`), { page: "audiences", id: `audiences/segment/${ID}`, view: `seg:${ID}` });
  assert.deepEqual(emailsPage("audiences/list/nope"), { page: "audiences", id: "audiences" });
  assert.deepEqual(emailsPage("audiences/imports"), { page: "audiences", id: "audiences/imports", view: "imports" });
  assert.deepEqual(emailsPage("audiences/blocked"), { page: "audiences", id: "audiences/blocked", view: "blocked" });
  assert.equal(audienceViewId("home"), "audiences");
  assert.equal(audienceViewId("everyone"), "audiences/everyone");
  assert.deepEqual(emailsPage("audiences/everyone"), { page: "audiences", id: "audiences/everyone", view: "everyone" });
  assert.deepEqual(emailsPage("audiences"), { page: "audiences", id: "audiences" });
  assert.equal(audienceViewId(`list:${ID}`), `audiences/list/${ID}`);
  assert.equal(audienceViewId(`seg:${ID}`), `audiences/segment/${ID}`);
  assert.equal(audienceViewId("blocked"), "audiences/blocked");
  assert.deepEqual(resolveRoute("emails", "audiences/ready/filled"), { route: "emails", id: "audiences/ready/filled" });
  assert.deepEqual(resolveRoute("audiences", ""), { route: "emails", id: "audiences" });
  assert.equal(activeItem("emails", "audiences/ready/filled")?.label, "Audiences", "a ready-made view lights Audiences");
  assert.equal(activeItem("emails", `audiences/list/${ID}`)?.label, "Audiences");
});
