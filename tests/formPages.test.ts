// One page or multi-page (docs/form-templates.md, Pages): every template can be used either way, with the same
// questions, keys and order, and the same people seeing the same questions.
import assert from "node:assert/strict";
import { test } from "node:test";
import { TEMPLATES, templateById } from "../src/lib/forms/gallery/catalog.ts";
import { templateForm } from "../src/lib/forms/gallery/convert.ts";
import { cardHtml, cardPages } from "../src/lib/forms/gallery/card.ts";
import { PAGE_NAMES } from "../src/lib/forms/gallery/pageNames.ts";
import { pageBreaks, pagesOf, withPages } from "../src/lib/forms/gallery/pages.ts";
import { email, fullName, go, one, text, tpl, yesno } from "../src/lib/forms/gallery/templates/build.ts";
import type { FormTemplate } from "../src/lib/forms/gallery/types.ts";
import { checkForm, visibility } from "../src/lib/forms/schema.ts";

const keys = (t: FormTemplate) => t.schema.pages.flatMap((p) => p.fields.filter((f) => f.kind !== "statement").map((f) => f.key));

const sample = () =>
  tpl("insurance.pages-sample", "insurance", "Pages sample", ["request"], "A sample with a skip and an early end.", {
    pages: [
      { title: "You", fields: [fullName(), email("Email"), yesno("Any claims in 5 years?")], skip: go("Any claims in 5 years?", "is", false, "Coverage") },
      { title: "Claims", fields: [text("What happened?", { required: true })] },
      { title: "Coverage", fields: [one("Coverage", ["Basic", "Full"], { required: true })], jumps: [go("Coverage", "is", "Basic", "end")] },
      { title: "Extras", fields: [text("Anything else?")] },
    ],
    end: ["Thanks", "We'll send your quote."],
  });

test("every template works both ways: same keys in the same order, and the form check passes", () => {
  for (const t of TEMPLATES)
    for (const m of ["one", "multi"] as const) {
      const x = withPages(t, m);
      assert.deepEqual(keys(x), keys(t), `${t.id} ${m}`);
      const r = checkForm(templateForm(x));
      assert.ok(!("errors" in r), `${t.id} ${m}: ${"errors" in r ? r.errors[0] : ""}`);
      assert.equal(pagesOf(x), m, `${t.id} becomes ${m}`);
    }
});

test("one page: page titles become headings and a skip hides the same questions the pages skipped", () => {
  const t = withPages(sample(), "one");
  assert.equal(t.schema.pages.length, 1);
  const fields = t.schema.pages[0]!.fields;
  assert.deepEqual(fields.filter((f) => f.kind === "statement").map((f) => f.label), ["Claims", "Coverage", "Extras"], "the first page's title isn't over the first questions");
  const form = templateForm(t);
  const r = checkForm(form);
  assert.ok(!("errors" in r));
  const all = form.steps[0]!.fields;
  const id = (label: string) => all.find((f) => f.label === label)!.id;
  const claims = all.find((f) => f.label === "Any claims in 5 years?")!;
  const coverage = all.find((f) => f.label === "Coverage")!;
  const seen = (a: Record<string, unknown>) => visibility(form, a).shown;
  assert.ok(seen({}).has(id("What happened?")), "nothing answered: every question shows");
  const no = seen({ [claims.id]: "No" });
  assert.ok(!no.has(id("What happened?")), "no claims hides the claims question, as the skip did");
  assert.ok(seen({ [claims.id]: "Yes" }).has(id("What happened?")));
  assert.ok(!seen({ [coverage.id]: "Basic" }).has(id("Anything else?")), "an early end hides what came after it");
  assert.ok(all.some((f) => f.key === "email") && seen({ [claims.id]: "No", [coverage.id]: "Basic" }).has(all.find((f) => f.key === "email")!.id), "the email never hides");
});

test("multi-page: every page has a name and a question, and starts where its name says", () => {
  for (const t of TEMPLATES) {
    const x = withPages(t, "multi");
    if (x.schema.one) continue;
    assert.ok(x.schema.pages.length >= 2, `${t.id} has pages`);
    for (const [i, p] of x.schema.pages.entries()) {
      assert.ok(p.title?.trim(), `${t.id}: page ${i + 1} has a name`);
      assert.ok(p.title!.length <= 40, `${t.id}: "${p.title}" fits beside the count`);
      assert.ok(p.fields.some((f) => f.kind !== "statement" && f.kind !== "hidden"), `${t.id}: page ${i + 1} asks something`);
    }
    const titles = x.schema.pages.map((p) => p.title);
    assert.equal(new Set(titles).size, titles.length, `${t.id}: no two pages share a name`);
  }
  const contact = withPages(templateById("general.contact-us")!, "multi");
  assert.deepEqual(contact.schema.pages.map((p) => p.title), ["Your details", "Your message"]);
});

test("the written pages match the catalog: one entry per one-page template, each break a question, in order", () => {
  const ones = TEMPLATES.filter((t) => pagesOf(t) === "one");
  assert.deepEqual(Object.keys(PAGE_NAMES).sort(), ones.filter((t) => !t.breaks).map((t) => t.id).sort(), "written once: beside the questions, or in pageNames.ts");
  for (const t of ones) {
    const asked = t.schema.pages[0]!.fields.filter((f) => f.kind !== "statement" && f.kind !== "hidden").map((f) => f.key);
    const names = pageBreaks(t)!;
    const at = names.slice(1).map(([, from]) => asked.indexOf(from!));
    assert.ok(at.every((n, i) => n > (at[i - 1] ?? 0)), `${t.id}: ${at.join()}`);
    assert.equal(withPages(t, "multi").schema.pages.length, names.length, t.id);
  }
});

test("a form already that way comes as it is", () => {
  const t = TEMPLATES.find((x) => x.schema.pages.length > 2)!;
  assert.equal(withPages(t, "multi"), t);
  assert.equal(withPages(t, null), t);
});

test("a card holds both versions: the first page's questions in each, the rest only on one page", () => {
  for (const t of TEMPLATES) {
    const html = cardHtml(t);
    assert.ok(html.includes(`1 / ${cardPages(t)}<`) && cardPages(t) >= 2, `${t.id} says how many pages`);
    assert.equal((html.match(/<span/g) ?? []).length, (html.match(/<\/span>/g) ?? []).length, `${t.id} closes every part`);
  }
  const nps = cardHtml(templateById("general.nps")!);
  assert.equal((nps.match(/class="fc-q fc-o"/g) ?? []).length, 3, "the questions after the first page show on one page only");
});
