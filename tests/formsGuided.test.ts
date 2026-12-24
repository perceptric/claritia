// Forms, guided (docs/forms-guided.md): what Publish says it changes, Results in a sentence, a line for every question
// type, when the focus ring shows, and skips that go straight to the Thank-you page.
import assert from "node:assert/strict";
import { test } from "node:test";
import { movesFocus } from "../src/components/app/pointer.ts";
import { changesOf } from "../src/lib/forms/changes.ts";
import { leaveRows, leaveTip, resultHeadline, resultLine, worstPage, type Summary } from "../src/lib/forms/overviewWords.ts";
import { emptyForm, type Field, type Form } from "../src/lib/forms/schema.ts";
import { QGROUPS, stepShowIfs, type QType } from "../src/lib/studio/builder.ts";
import { QHELP, typeMatches } from "../src/lib/studio/questionHelp.ts";

const DAYS = 30;
const field = (id: string, label: string, more: Partial<Field> = {}) => ({ id, key: id, type: "text", label, ...more }) as Field;
const form = (fields: Field[], more: Partial<Form> = {}): Form => ({ ...emptyForm(), steps: [{ id: "s1", title: "", fields }], ...more }) as Form;
const texts = (live: Form | null, draft: Form) => changesOf(live, draft).map((c) => c.text);
const summary = (o: Partial<Summary> = {}): Summary =>
  ({ days: DAYS, views: 42, views_before: 0, starts: 25, starts_before: 0, fills: 11, fills_before: 8, booked: 0, booked_before: 0, median_ms: null, visits: 25, steps: [{ step: 0, reached: 25 }, { step: 1, reached: 22 }, { step: 2, reached: 18 }], pages: ["", "Details", "About you"], channels: [], ...o }) as Summary;

test("before the first publish, the list says the whole form goes out", () => {
  assert.deepEqual(texts(null, form([field("a", "Name")])), ["Your form, with 1 question"]);
  assert.deepEqual(texts(null, form([field("a", "Name"), field("h", "utm", { type: "hidden" })])), ["Your form, with 1 question"], "a hidden field isn't a question");
});

test("Publish names the questions added, edited and removed", () => {
  const live = form([field("a", "Name"), field("b", "Date")]);
  assert.deepEqual(texts(live, live), []);
  assert.deepEqual(texts(live, form([field("a", "Full name"), field("c", "Guests")])), ["Added Guests", "Edited Full name", "Removed Date"]);
  const five = ["One", "Two", "Three", "Four", "Five"].map((x) => field(x, x));
  assert.deepEqual(texts(form([]), form(five)), ["Added One, Two, Three and 2 more"]);
});

test("a new order and a changed setting each get a line", () => {
  const a = field("a", "Name");
  const b = field("b", "Date");
  assert.deepEqual(texts(form([a, b]), form([b, a])), ["Questions in a new order"]);
  const paused = form([a], { access: { limit: 40 } } as Partial<Form>);
  assert.deepEqual(texts(form([a]), paused), ["When the form opens and closes"]);
});

test("Results says how the form is doing in one sentence", () => {
  assert.equal(resultHeadline(summary()), "11 of the 42 people who opened your form sent it");
  assert.equal(resultHeadline(summary({ views: 1, fills: 1 })), "The one person who opened your form sent it");
  assert.equal(resultHeadline(summary({ views: 1, fills: 0 })), "One person opened your form and hasn't sent it yet");
  assert.equal(resultHeadline(summary({ views: 9, fills: 0 })), "9 people opened your form and nobody has sent it yet");
  assert.equal(resultHeadline(summary({ views: 2, fills: 5 })), "5 answers in the last 30 days", "more answers than views: no share");
  assert.equal(resultLine(summary()), "25 started and 14 of them left partway. Answers are up 38% on the 30 days before.");
  assert.equal(resultLine(summary({ starts: 0, fills_before: 0 })), "");
  assert.equal(resultLine(summary({ starts: 11, fills_before: 11 })), "11 started and everyone finished. Answers are the same as the 30 days before.");
});

test("Where people leave counts who left each page and picks the worst", () => {
  const rows = leaveRows(summary());
  assert.deepEqual(rows.map((r) => [r.label, r.n, r.left]), [["Opened the form", 42, 17], ["Page 1", 25, 3], ["Details", 22, 4], ["About you", 18, 7], ["Sent it", 11, 0]]);
  assert.equal(worstPage(rows)?.label, "About you", "people who never started aren't a page's to fix");
  assert.equal(worstPage(leaveRows(summary({ starts: 11, steps: [], pages: [] }))), null);
  assert.deepEqual(leaveRows(summary({ steps: [], pages: [] })).map((r) => r.label), ["Opened the form", "Started", "Sent it"], "one page");
  const some = leaveRows(summary({ steps: [{ step: 0, reached: 25 }, { step: 1, reached: 5 }, { step: 2, reached: 20 }] }));
  assert.equal(some[2]!.left, 0, "a page only some people see loses nobody");
  assert.ok(leaveTip(1).includes("help text") && leaveTip(2).includes("optional") && leaveTip(6).includes("6 things"));
});

test("every question type says what it's for, and answers to other words", () => {
  const types = QGROUPS.flatMap(([, xs]) => xs) as [QType, string][];
  assert.deepEqual(types.filter(([t]) => !QHELP[t]?.trim()).map(([t]) => t), []);
  assert.deepEqual(types.filter(([t]) => QHELP[t].includes("?")).map(([t]) => t), [], "no question marks");
  assert.ok(typeMatches("yesno", "Yes or no", "fastest"), "a word of its line");
  assert.ok(!typeMatches("email", "Email", "calendar"));
});

test("the focus ring comes back only for keys that move the focus", () => {
  assert.ok(movesFocus("Tab") && movesFocus("ArrowRight"));
  assert.ok(!movesFocus("Shift") && !movesFocus("Meta") && !movesFocus("a"));
});

test("a skip to the Thank-you page leaves out every page after it", () => {
  const pages = [{ own: "" }, { own: "size == 'Big'" }, { own: "" }];
  assert.deepEqual(stepShowIfs(pages, [{ name: "mood", value: "no", from: 0, to: pages.length }]), ["", "size == 'Big' and mood != 'no'", "mood != 'no'"]);
});
