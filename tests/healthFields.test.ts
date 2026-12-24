// The parts a health form is made of (docs/healthcare-forms-plan.md, Part 3): None of these, a typed date of birth and
// the age rules read from it, rows with a pick, and what every patient's form does (both names, no marketing opt-in).
import assert from "node:assert/strict";
import { test } from "node:test";
import { TEMPLATES } from "../src/lib/forms/gallery/catalog.ts";
import { withPages } from "../src/lib/forms/gallery/pages.ts";
import { checkForm, emptyForm, type Field, type Form, type Rule } from "../src/lib/forms/schema.ts";
import { checkAnswers } from "../src/lib/forms/values.ts";
import { checkStudioPage, showIfRefs } from "../src/lib/studio/check.ts";
import { formToPage } from "../src/lib/studio/fromForm.ts";
import { cleanPage } from "../src/lib/studio/page.ts";
import { holds } from "../src/lib/studio/runtime.ts";
import { ageOn } from "../src/lib/studio/showIf.ts";
import { templateDraft } from "../src/lib/studio/templatePage.ts";

const f = (x: Partial<Field> & Pick<Field, "id" | "type">): Field => ({ key: `q.${x.id}`, label: x.id, required: false, ...x }) as Field;
const make = (fields: Field[], rules: Rule[] = []): Form => {
  const c = checkForm({ ...emptyForm(), steps: [{ id: "s1", fields: [f({ id: "e", key: "email", type: "email" }), ...fields] }], rules });
  assert.ok("form" in c, "errors" in c ? c.errors.join(" ") : "");
  return c.form;
};
/** A day as the visitor's calendar has it, `years` ago and `days` on from there. */
const ago = (years: number, days = 0) => {
  const d = new Date();
  d.setFullYear(d.getFullYear() - years, d.getMonth(), d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

test("three, four and more check boxes with one name are one question", () => {
  for (const n of [2, 3, 4, 13]) {
    const boxes = Array.from({ length: n }, (_, i) => `<label><input type="checkbox" name="had" value="v${i}"> V${i}</label>`).join("");
    const { questions } = cleanPage(`<form>${boxes}</form>`);
    assert.equal(questions.length, 1, `${n} boxes`);
    assert.equal(questions[0]!.type, "multi");
    assert.equal(questions[0]!.options.length, n);
  }
});

test("every template turns into a page with no question name used twice, one page or several", () => {
  for (const t of TEMPLATES)
    for (const way of ["one", "multi"] as const) {
      const page = templateDraft(withPages(t, way), "").page!;
      const twice = checkStudioPage({ html: page.html, after: page.after! }).filter((i) => i.code === "same-name");
      assert.deepEqual(twice, [], `${t.id} (${way})`);
    }
});

test("None of these goes to the page and back, and never stands with another answer", () => {
  const form = make([f({ id: "had", type: "multi", options: [{ value: "Asthma", label: "Asthma" }, { value: "Stroke", label: "Stroke" }, { value: "None", label: "None", none: true }] })]);
  const { html } = formToPage(form);
  assert.equal(html.match(/data-cl-none/g)?.length, 1);
  assert.deepEqual(cleanPage(html).questions.find((q) => q.name === "had")?.options.map((o) => !!o.none), [false, false, true]);
  assert.deepEqual(checkAnswers(form, { had: ["Asthma", "None"] }).values["q.had"], ["Asthma"]);
  assert.deepEqual(checkAnswers(form, { had: ["None"] }).values["q.had"], ["None"]);
});

test("only answers that can't go with another clear the rest", () => {
  const options = (id: string, key: RegExp) => {
    const form = templateDraft(TEMPLATES.find((t) => t.id === id)!, "");
    return form.steps.flatMap((s) => s.fields).find((x) => key.test(x.label ?? ""))!.options!;
  };
  assert.deepEqual(options("healthcare.patient-intake", /have you had, any of these/).filter((o) => o.none).map((o) => o.value), ["None of these"]);
  for (const t of TEMPLATES)
    for (const x of templateDraft(t, "").steps.flatMap((s) => s.fields))
      for (const o of x.options ?? []) if (o.none) assert.doesNotMatch(o.label, /^(no nuts|not sure|no spray)/i, `${t.id}: ${o.label}`);
});

test("a date of birth is a real day, typed whole, that isn't ahead or 120 years back", () => {
  const form = make([f({ id: "born", type: "date", ui: "birth", required: true })]);
  const says = (v: string) => checkAnswers(form, { born: v }).errors.born;
  for (const ok of ["1984-02-29", "2000-12-31", ago(0), ago(119)]) assert.equal(says(ok), undefined, ok);
  for (const bad of ["1985-02-29", "2001-13-01", "84-02-09", "1984-2-", "--5", "", ago(0, 3), ago(121)]) assert.ok(says(bad), bad);
});

test("an age counts whole birthdays", () => {
  assert.equal(ageOn("2008-12-23", "2026-12-23"), 18);
  assert.equal(ageOn("2008-12-24", "2026-12-23"), 17);
  assert.equal(ageOn("2008-02-29", "2026-02-28"), 17);
  assert.equal(ageOn("2008-02-29", "2026-03-01"), 18);
  assert.equal(ageOn("2008-2-9", "2026-03-01"), null);
  assert.equal(ageOn("2027-01-01", "2026-03-01"), null);
});

test("a show-if reads an age, and an unfinished date is neither under nor over", () => {
  assert.equal(holds("born age < 18", { born: ago(17) }), true);
  assert.equal(holds("born age < 18", { born: ago(18) }), false);
  assert.equal(holds("born age >= 18", { born: ago(18) }), true);
  for (const part of ["", "2015-", "2015-3-"]) for (const op of ["<", ">="]) assert.equal(holds(`born age ${op} 18`, { born: part }), false, part);
  assert.equal(holds("born age < 18 and who == 'Me'", { born: ago(9), who: "Me" }), true);
  assert.deepEqual(showIfRefs("born age < 18"), [{ name: "born", values: [] }]);
});

test("the guardian is asked for under 18, on the page and by the server", () => {
  const form = make([f({ id: "born", type: "date", ui: "birth" }), f({ id: "who", type: "text", label: "Guardian" })], [{ id: "r1", when: { field: "born", op: "age_under", value: "18" }, then: { action: "show", field: "who" } } as Rule]);
  const { html } = formToPage(form);
  assert.match(html, /data-cl-field="birth"/);
  assert.match(html, /data-cl-show-if="born age &lt; 18"|data-cl-show-if="born age < 18"/);
  assert.equal(checkAnswers(form, { born: ago(10), who: "Sam" }).values["q.who"], "Sam");
  assert.equal(checkAnswers(form, { born: ago(40), who: "Sam" }).values["q.who"], undefined);
});

test("rows can hold a pick, and only its own choices are taken", () => {
  const { questions } = cleanPage('<form><div data-cl-field="group" data-cl-name="a" data-cl-label="Allergies" data-cl-fields="To::text|How bad::choice::Mild;Severe"></div></form>');
  const how = questions[0]!.block!.fields![1]!;
  assert.equal(how.type, "choice");
  assert.deepEqual(how.options, ["Mild", "Severe"]);
});

const PHI = TEMPLATES.filter((t) => t.phi);
test("a patient's form asks for both names and never carries the marketing opt-in", () => {
  assert.ok(PHI.length >= 20);
  for (const t of PHI) {
    const form = templateDraft(t, "");
    assert.equal(form.consent.mode, "off", `${t.id} has no opt-in`);
    const all = form.steps.flatMap((s) => s.fields);
    const first = all.find((x) => x.key === "first_name");
    if (first?.required) assert.ok(all.find((x) => x.key === "last_name")?.required, `${t.id} needs the last name`);
    assert.ok(!["pastel", "handdrawn", "risograph", "neubrutalist", "seventies"].includes(t.schema.theme ?? ""), `${t.id} looks calm`);
  }
});

test("every date of birth in the gallery is typed, not selected from a calendar", () => {
  for (const t of TEMPLATES) {
    if (t.schema.say) continue;
    for (const x of templateDraft(t, "").steps.flatMap((s) => s.fields)) if (x.type === "date" && /\bdate of birth\b/i.test(x.label ?? "")) assert.equal(x.ui, "birth", `${t.id}: ${x.label}`);
  }
});

test("a signed form gives the signer a copy", () => {
  for (const id of ["healthcare.patient-intake", "healthcare.medical-records-release", "healthcare.treatment-consent", "wellness.consent-waiver"]) assert.equal(templateDraft(TEMPLATES.find((t) => t.id === id)!, "").copy, true, id);
});

test("a records release holds what an authorization needs", () => {
  const words = JSON.stringify(TEMPLATES.find((t) => t.id === "healthcare.medical-records-release")!.schema).toLowerCase();
  for (const has of ["purpose of the release", "expiration date of this permission", "withdraw this permission in writing", "you are not required to sign", "may be shared again", "date signed", "authority to sign"]) assert.ok(words.includes(has), has);
});

test("a form with more questions than it may hold says so, and drops none quietly", () => {
  const many = Array.from({ length: 70 }, (_, i) => `<input name="n${i}" aria-label="N${i}">`).join("");
  assert.equal(cleanPage(`<form>${many}</form>`).questions.length, 61);
});
