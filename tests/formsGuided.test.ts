// Forms, guided (docs/forms-guided.md): what Publish says it changes, words to find every question
// type by, when the focus ring shows, and skips that go straight to the Thank-you page.
import assert from "node:assert/strict";
import { test } from "node:test";
import { movesFocus } from "../src/components/app/pointer.ts";
import { changesOf } from "../src/lib/forms/changes.ts";
import { emptyForm, type Field, type Form } from "../src/lib/forms/schema.ts";
import { QGROUPS, stepShowIfs, type QType } from "../src/lib/studio/builder.ts";
import { QHELP, typeMatches } from "../src/lib/studio/questionHelp.ts";

const field = (id: string, label: string, more: Partial<Field> = {}) => ({ id, key: id, type: "text", label, ...more }) as Field;
const form = (fields: Field[], more: Partial<Form> = {}): Form => ({ ...emptyForm(), steps: [{ id: "s1", title: "", fields }], ...more }) as Form;
const texts = (live: Form | null, draft: Form) => changesOf(live, draft).map((c) => c.text);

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

test("the emails are the workflow's, so Publish names only the Slack post", () => {
  const a = field("a", "Name");
  const said = (o: object) => form([a], { notify: { on: true, to: [], subject: "", answers: "all", slack: false, ...o } } as unknown as Partial<Form>);
  assert.deepEqual(texts(form([a]), said({ to: ["sam@acme.io"] })), []);
  assert.deepEqual(texts(form([a]), said({ slack: true })), ["Answers post in Slack"]);
  assert.deepEqual(texts(said({ slack: true }), form([a])), ["Answers stop posting in Slack"]);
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
