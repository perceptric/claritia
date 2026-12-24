// Forms that finish the job (docs/forms-next-step.md): a send button that says what people get, a thank-you with a time
// and a next step, contact details asked last, Save and finish later carried from a template to the live form, and the
// questions a form may never ask stopped at every way to publish.
import assert from "node:assert/strict";
import { test } from "node:test";
import { templateById, TEMPLATES } from "../src/lib/forms/gallery/catalog.ts";
import { BOOK, nextStep } from "../src/lib/forms/gallery/nextStep.ts";
import { facetsOf } from "../src/lib/forms/gallery/taxonomy.ts";
import { savedStep } from "../src/lib/forms/savedStep.ts";
import { checkStudioPage } from "../src/lib/studio/check.ts";
import { KEEP, studioForm } from "../src/lib/studio/liveForm.ts";
import { cleanPage, pageForm } from "../src/lib/studio/page.ts";
import { publishRefusals } from "../src/lib/studio/publishCheck.ts";
import { templateDraft } from "../src/lib/studio/templatePage.ts";

const by = (id: string) => templateById(id)!;
const leads = TEMPLATES.filter((t) => facetsOf(t).families.includes("leads"));
const fields = (t: (typeof TEMPLATES)[number]) => t.schema.pages.flatMap((p) => p.fields);

test("every send button says what the person is doing", () => {
  for (const t of TEMPLATES) {
    assert.doesNotMatch(t.schema.submit, /^(submit|send|send it|continue|request|next|done|ok|go|finish)$/i, `${t.id}: "${t.schema.submit}"`);
    assert.ok(t.schema.submit.length <= 32, `${t.id}: "${t.schema.submit}" fits a phone's button`);
  }
});

test("a form that has the team call back says when, and never points at a time picker that isn't there", () => {
  for (const t of TEMPLATES) {
    const said = `${t.schema.end.title} ${t.schema.end.text}`;
    assert.doesNotMatch(said, /\b(pick|choose) (a|an|your) (\w+ )?(day|time|session)\b/i, `${t.id}: "${said}"`);
  }
  for (const t of leads) if (/\bWe'll reach out to (set|talk|walk|go over)\b/.test(t.schema.end.text)) assert.fail(`${t.id} says no time: "${t.schema.end.text}"`);
});

test("lead forms ask what the person wants before who they are", () => {
  // A newsletter is the email, and a form in sentences opens on "I'm ...".
  const opens = leads.filter((t) => !t.schema.say && t.id !== "general.newsletter" && fields(t).length > 2 && ["name", "email", "phone"].includes(fields(t).find((f) => f.kind !== "statement" && f.kind !== "hidden")?.map ?? ""));
  assert.deepEqual(opens.map((t) => t.id), []);
});

test("a jump to the end of a reordered form still asks for the email", () => {
  for (const id of ["saas.enterprise-demo", "general.franchise-inquiry", "solar.savings-calculator", "legal.case-evaluation"]) {
    const pages = by(id).schema.pages;
    const last = pages.length - 1;
    assert.ok(pages[last]!.fields.some((f) => f.map === "email" && f.required), `${id} asks for the email on its last page`);
    for (const p of pages) for (const j of [...(p.jumps ?? []), ...(p.skip ? [p.skip] : [])]) assert.ok(j.to <= last, `${id}: a skip lands on a page, not past the email`);
  }
});

test("Book a time: on demos, quotes and consultations, never on a patient's or a team's own form", () => {
  for (const id of ["saas.demo-request", "consulting.consultation", "construction.free-estimate", "general.quote-request"]) assert.equal(nextStep(by(id)), BOOK, id);
  for (const t of TEMPLATES) if (t.phi || t.internal) assert.equal(nextStep(t), null, t.id);
  assert.equal(nextStep(by("general.nps")), null);
});

test("the button waits for a link: the check says so, and only a full https address is kept", () => {
  const page = templateDraft(by("saas.demo-request"), "").page!;
  assert.match(page.html, /<a class="btn" data-cl-cta>Book a time<\/a>/);
  const warns = (html: string) => checkStudioPage({ html, after: { kind: "thanks" } }).filter((i) => i.code === "thanks-button");
  assert.deepEqual(warns(page.html).map((i) => [i.level, i.go]), [["warning", "after"]]);
  const linked = (href: string) => cleanPage(page.html.replace("data-cl-cta>", `data-cl-cta href="${href}">`)).html;
  assert.equal(warns(linked("https://acme.com/book")).length, 0);
  assert.match(linked("https://acme.com/book"), /data-cl-cta href="https:\/\/acme\.com\/book" rel="noopener noreferrer" target="_blank"/);
  for (const bad of ["http://acme.com", "javascript:alert(1)", "acme.com/book"]) assert.equal(warns(linked(bad)).length, 1, bad);
});

test("Save and finish later goes from the template to the form, but not on a patient's form", () => {
  const long = TEMPLATES.filter((t) => t.schema.resume);
  assert.ok(long.length >= 45);
  for (const t of long) assert.equal(templateDraft(t, "").resume, t.phi ? undefined : true, t.id);
  for (const t of long) assert.ok(fields(t).some((f) => f.map === "email" || f.kind === "email"), `${t.id} isn't anonymous`);
});

test("a form moved into the Studio keeps every setting its page doesn't hold", () => {
  assert.ok(KEEP.includes("resume"));
  const made = studioForm({ ...templateDraft(by("hr.job-application"), ""), page: undefined }, "");
  assert.ok("form" in made && made.form.resume === true);
});

test("the page a fill stopped on is kept as it is on a Studio form, and held to the steps on an older one", () => {
  const studio = templateDraft(by("insurance.auto-quote"), "");
  assert.equal(studio.steps.length, 1, "a Studio form is one step, whatever its pages");
  assert.equal(savedStep(3, studio), 3);
  const older = { steps: [{}, {}, {}] } as never;
  assert.equal(savedStep(9, older), 2);
  for (const junk of [undefined, null, "x", -4, NaN, Infinity, {}]) assert.equal(savedStep(junk, studio), 0, String(junk));
  assert.equal(savedStep(5000, studio), 100, "what the table takes");
});

test("health records, logins and ID numbers stop every way to publish; a clean form goes through", () => {
  const form = (label: string, langs?: Record<string, string>) => pageForm({ html: `<form><label for="a">${label}</label><input id="a" name="a" type="text"><button type="submit">Go</button></form>`, css: "", brand: "", after: { kind: "thanks" }, title: "T", ...(langs ? { lang: "en", langs } : {}) }).form as never;
  assert.deepEqual(publishRefusals(form("What brings you in")), []);
  for (const l of ["List your medications", "Your password", "Social security number", "Card number"]) assert.equal(publishRefusals(form(l)).length, 1, l);
  // Another language of the same page can't slip one in.
  assert.equal(publishRefusals(form("What brings you in", { es: '<form><label for="a">Your password</label><input id="a" name="a" type="text"><button type="submit">Go</button></form>' })).length, 1);
  // Hiring: a protected question is stopped there, and only noted elsewhere.
  assert.equal(publishRefusals(form("Marital status")).length, 0);
  assert.equal(publishRefusals(form("Marital status"), { industry: "recruiting" }).length, 1);
  assert.deepEqual(publishRefusals({ page: undefined } as never), [], "a form from before the Studio has no page to read");
});

test("every template but the ones that wait for the health data setting can be published", () => {
  const stopped = TEMPLATES.filter((t) => publishRefusals(templateDraft(t, "")).length);
  assert.ok(stopped.every((t) => t.phi), stopped.filter((t) => !t.phi).map((t) => t.id).join());
  assert.ok(stopped.length <= 11, stopped.map((t) => t.id).join());
});
