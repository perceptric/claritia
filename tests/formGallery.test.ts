// The template gallery (docs/form-templates.md): every template becomes a form the form checker passes, its logic
// runs in the live form's own engine, and neighboring cards differ in style.
import assert from "node:assert/strict";
import { test } from "node:test";
import { findTemplates, industryCounts, templateById, templateBySlug, templateSlug, templateTheme, TEMPLATES } from "../src/lib/forms/gallery/catalog.ts";
import { templateForm } from "../src/lib/forms/gallery/convert.ts";
import { isTheme, THEMES } from "../src/lib/forms/gallery/themes.ts";
import { allFields, checkForm, visibility, type Form } from "../src/lib/forms/schema.ts";
import { filterTemplates, menuCounts, MENUS, picksFromQuery, picksToQuery, shownValues, valuesIn } from "../src/lib/forms/gallery/filter.ts";
import { categoryFamily, featuresOf, isCategory, isSub, isTeam, lengthOf, MIN_SHOWN, subParent } from "../src/lib/forms/gallery/taxonomy.ts";
import { cardCss, cardHtml } from "../src/lib/forms/gallery/card.ts";
import { siteCss } from "../src/lib/forms/gallery/siteLook.ts";
import { LOOKS } from "../src/lib/studio/looks.ts";
import { sharedRules } from "../src/lib/studio/styleCss.ts";
import { INDUSTRIES, type FormTemplate } from "../src/lib/forms/gallery/types.ts";
import { kindOf, TEMPLATE_KINDS } from "../src/lib/forms/gallery/kinds.ts";
import { kitWorkflows } from "../src/lib/forms/gallery/kit.ts";
import { templateByKey } from "../src/lib/workflows/templates.ts";
import { cleanBody } from "../src/lib/workflows/check.ts";

const checked = (f: Form) => {
  const r = checkForm(JSON.parse(JSON.stringify(f)));
  assert.ok("form" in r, "errors" in r ? r.errors.join("; ") : "");
  return (r as { form: Form }).form;
};

test("every template is a form the checker passes", () => {
  assert.ok(TEMPLATES.length >= 150);
  assert.equal(Object.keys(industryCounts()).length, INDUSTRIES.length);
  assert.equal(new Set(TEMPLATES.map(templateSlug)).size, TEMPLATES.length);
  for (const t of TEMPLATES) {
    assert.equal(templateBySlug(templateSlug(t)), t);
    const form = checked(templateForm(t));
    assert.ok(form.title && form.submit.label, t.id);
    assert.ok(allFields(form).length > 0, t.id);
  }
});

test("lead forms reach a contact; anonymous surveys say so; internal forms skip consent", () => {
  for (const t of TEMPLATES.filter((x) => x.tags.includes("lead") && !x.internal)) {
    const f = templateForm(t);
    const email = allFields(f).find((x) => x.key === "email");
    assert.ok(email?.required, `${t.id} asks for an email`);
  }
  const exit = templateForm(templateById("hr.exit-interview")!);
  assert.equal(exit.emailOptional, true);
  assert.equal(exit.consent.mode, "off");
  assert.equal(templateForm(templateById("general.contact-us")!).consent.mode, "by_region");
  // A form that never asks for an email can't offer news by email, and a friend's party doesn't.
  for (const t of TEMPLATES) {
    const f = templateForm(t);
    if (f.consent.mode !== "off") assert.ok(allFields(f).some((x) => x.type === "email"), `${t.id} asks for an email`);
    if (t.industry === "personal") assert.equal(f.consent.mode, "off", t.id);
  }
});

test("show-if logic carries over and runs in the form's own engine", () => {
  const t = templateById("real_estate.rental-application")!;
  const form = checked(templateForm(t));
  const pets = allFields(form).find((f) => f.label === "Do you have any pets?")!;
  const about = allFields(form).find((f) => f.label === "Please describe your pets")!;
  assert.ok(form.rules.some((r) => r.then.field === about.id && r.when.field === pets.id));
  assert.ok(!visibility(form, { [pets.id]: "No" }).shown.has(about.id));
  assert.ok(visibility(form, { [pets.id]: "Yes" }).shown.has(about.id));
  // An email that only shows on a condition stays shown and optional, since the email can't hide.
  const fb = checked(templateForm(templateById("general.customer-feedback")!));
  const email = allFields(fb).find((f) => f.key === "email")!;
  assert.equal(email.required, false);
  assert.ok(!fb.rules.some((r) => r.then.field === email.id));
});

test("question kinds map onto the app's types", () => {
  const types = (id: string) => allFields(templateForm(templateById(id)!)).map((f) => f.type);
  assert.ok(types("events.post-event").includes("grid"), "a matrix is a grid");
  assert.ok(types("real_estate.rental-application").includes("signature"));
  assert.ok(types("real_estate.rental-application").includes("address"));
  assert.ok(types("hospitality.travel-inquiry").includes("daterange"));
  const nps = allFields(templateForm(templateById("general.nps")!)).find((f) => f.type === "rating")!;
  assert.deepEqual([nps.rating?.scale, nps.rating?.style, nps.rating?.zero], [10, "numbers", true]);
  const quiz = allFields(templateForm(templateById("finance.risk-quiz")!)).find((f) => f.type === "choice")!;
  assert.ok(
    quiz.options!.every((o) => typeof o.score === "number"),
    "quiz points become scores",
  );
  const demo = allFields(templateForm(templateById("saas.demo-request")!));
  assert.deepEqual(
    demo.slice(-5, -2).map((f) => f.key),
    ["first_name", "last_name", "email"],
  );
  assert.equal(demo.find((f) => f.key === "email")!.check, "work_email");
});

test("card styles: 108, all in use, and varied neighbors", () => {
  assert.equal(THEMES.length, 108);
  assert.equal(new Set(TEMPLATES.map(templateTheme)).size, 108);
  for (const t of TEMPLATES) assert.ok(isTheme(templateTheme(t)));
  for (let i = 1; i < TEMPLATES.length; i++) if (TEMPLATES[i - 1]!.industry === TEMPLATES[i]!.industry) assert.notEqual(templateTheme(TEMPLATES[i - 1]!), templateTheme(TEMPLATES[i]!));
  assert.ok(findTemplates({ text: "solar roof" }).some((t) => t.id === "solar.savings-check"));
});

test("the website's live forms wear every rule their style has in the app, under names of their own", () => {
  const css = siteCss();
  const rules = (x: string) => [...x.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [m[1]!.trim(), m[2]!.trim()] as const);
  const there = new Set(rules(css).map(([, body]) => body));
  // The website has no logo, card, link or page counter inside a form, and a group's question is a paragraph there.
  const missing = Object.entries({ shared: sharedRules, ...LOOKS }).flatMap(([id, x]) => rules(x).filter(([sel, body]) => !there.has(body) && !/legend|\.(logo|card|link)$|h2\.heading::after$/.test(sel)).map(([sel]) => `${id}: ${sel}`));
  assert.deepEqual(missing, []);
  const bare = rules(css).map(([sel]) => sel).filter((sel) => !sel.startsWith("@") && /\.(?!cf-)[a-z]/.test(sel.replace(/\d\.\d/g, "")));
  assert.deepEqual(bare, [], "only cf- classes, so a form never dresses the page around it");
  // Each style's colors and fonts come with the cards, in the same stylesheet.
  for (const th of THEMES) assert.ok(cardCss().includes(`[data-s="${th.id}"]{--brand`), th.id);
});

test("a card never ends on a heading with nothing under it", () => {
  const ends = TEMPLATES.filter((t) => /fc-h2 fc-q[^"]*">[^<]*<\/span><\/span><span class="fc-nav"/.test(cardHtml(t)));
  assert.deepEqual(ends.map((t) => t.id), []);
});

test("menus: every template has real categories, teams and sub-industries", () => {
  for (const t of TEMPLATES) {
    const cats = t.categories ?? [];
    assert.ok(cats.length >= 1 && cats.length <= 3, `${t.id} has 1 to 3 categories`);
    for (const c of cats) assert.ok(isCategory(c), `${t.id}: category ${c}`);
    const teams = t.teams ?? [];
    assert.ok(teams.length >= 1 && teams.length <= 3, `${t.id} has 1 to 3 teams`);
    for (const x of teams) assert.ok(isTeam(x), `${t.id}: team ${x}`);
    for (const s of t.subs ?? []) {
      assert.ok(isSub(s), `${t.id}: sub-industry ${s}`);
      assert.ok([t.industry, ...(t.also ?? [])].includes(subParent(s)!), `${t.id}: ${s} sits in its industry`);
    }
    assert.ok(
      INDUSTRIES.some((i) => i.value === t.industry),
      t.id,
    );
  }
});

test("menus worked out from the form match its fields", () => {
  const t = (id: string) => templateById(id)!;
  assert.ok(featuresOf(t("real_estate.rental-application")).includes("signature"));
  assert.ok(featuresOf(t("real_estate.rental-application")).includes("logic"));
  assert.ok(featuresOf(t("finance.risk-quiz")).includes("score"));
  assert.ok(!featuresOf(t("saas.demo-request")).includes("booking" as never), "no form books a meeting now");
  assert.equal(lengthOf(t("general.newsletter")), "quick");
  for (const x of TEMPLATES) {
    const f = valuesIn(x, "feature");
    const kinds = new Set(x.schema.pages.flatMap((p) => p.fields.map((y) => y.kind)));
    assert.equal(f.includes("payment"), kinds.has("payment"), x.id);
    assert.equal(f.includes("file"), kinds.has("file"), x.id);
    assert.equal(valuesIn(x, "does").includes("anonymous"), !x.schema.pages.some((p) => p.fields.some((y) => y.map === "email")), x.id);
    assert.deepEqual(valuesIn(x, "family"), [...new Set((x.categories ?? []).map((c) => categoryFamily(c)))], x.id);
  }
});

test("filters: two values in a menu widen, two menus narrow, counts match the results", () => {
  const consult = filterTemplates({ category: ["consultation"] });
  const quote = filterTemplates({ category: ["quote"] });
  const both = filterTemplates({ category: ["consultation", "quote"] });
  assert.ok(both.length >= Math.max(consult.length, quote.length) && both.length <= consult.length + quote.length);
  const sales = filterTemplates({ category: ["quote"], team: ["sales"] });
  assert.ok(sales.length <= quote.length && sales.every((x) => x.teams!.includes("sales") && x.categories!.includes("quote")));
  // A family and a category inside another family widen together.
  const fam = filterTemplates({ family: ["legal"], category: ["waiver"] });
  assert.ok(fam.every((x) => valuesIn(x, "family").includes("legal") || x.categories!.includes("waiver")));
  // Each count is what that pick would show.
  const picks = { team: ["sales"] };
  const counts = menuCounts(picks);
  for (const m of MENUS)
    for (const v of shownValues(m.id)) {
      const n = counts[m.id][v.id] ?? 0;
      const more = { ...picks, [m.id]: [v.id] };
      assert.equal(filterTemplates(more).length, n, `${m.id}=${v.id}`);
    }
  // Shown values have enough templates behind them.
  for (const m of MENUS) for (const v of shownValues(m.id)) assert.ok(filterTemplates({ [m.id]: [v.id] }).length >= MIN_SHOWN, `${m.id}=${v.id}`);
  // Search finds by the words people use.
  assert.ok(filterTemplates({}, "sign up").some((x) => x.id === "saas.free-trial"));
  assert.ok(filterTemplates({}, "waiver").some((x) => x.id === "fitness.waiver"));
  // Picks round-trip through the address, and unknown values drop.
  const q = picksToQuery({ category: ["waiver", "consent"], team: ["hr"] });
  assert.deepEqual(picksFromQuery(new URLSearchParams(`${q}&team=hr,nope&x=1`)), { category: ["waiver", "consent"], team: ["hr"] });
});

// The rules a catalog of 1,542 keeps, so it stays diverse (docs/diverse-forms-plan.md, Part 4).
const APART = new Set(["statement", "terms", "hidden", "payment"]);
const asked = (t: FormTemplate) => t.schema.pages.flatMap((p) => p.fields).filter((f) => !APART.has(f.kind) && !(f.kind === "calc" && f.visible === false));

test("1,542 templates: every kind has at least 40, every category at least 4 kinds", () => {
  assert.equal(TEMPLATES.length, 1542);
  for (const k of TEMPLATE_KINDS) assert.ok(TEMPLATES.filter((t) => kindOf(t) === k.id).length >= 40, `${k.id} has 40`);
  const kinds = new Map<string, Set<string>>();
  for (const t of TEMPLATES) for (const c of t.categories ?? []) kinds.set(c, (kinds.get(c) ?? new Set()).add(kindOf(t)));
  for (const [c, set] of kinds) assert.ok(set.size >= 4, `${c} has ${set.size} kinds: ${[...set].join(", ")}`);
});

test("no two templates share more than 40% of their questions", () => {
  const all = TEMPLATES.map((t) => ({ id: t.id, q: new Set(asked(t).map((f) => f.label.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim())) }));
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const [a, b] = [all[i]!, all[j]!];
      let same = 0;
      for (const x of a.q) if (b.q.has(x)) same++;
      const share = same / (a.q.size + b.q.size - same);
      assert.ok(share <= 0.4, `${a.id} and ${b.id} share ${Math.round(share * 100)}%`);
    }
  }
});

test("a form opens on something easy to answer: at most 15% ask for a name, then an email", () => {
  const who = TEMPLATES.filter((t) => { const [a, b] = asked(t); return a?.kind === "name" && b?.kind === "email"; });
  assert.ok(who.length <= TEMPLATES.length * 0.15, `${who.length} open that way`);
});

test("an order's total adds up from the first item, before the delivery is picked", () => {
  for (const t of TEMPLATES.filter((x) => kindOf(x) === "order"))
    for (const f of asked(t))
      if (f.kind === "calc") for (const m of (f.formula ?? "").matchAll(/(ifempty\()?\{(\w+)\}/g)) {
        const of = asked(t).find((x) => x.key === m[2]);
        assert.ok(m[1] || of?.kind === "calc" || / \* \{season\}/.test(f.formula ?? "") || (f.formula ?? "").includes(`ifempty({${m[2]}}`), `${t.id} waits for ${m[2]}`);
      }
});

test("a card of sliders shows its total from where the sliders sit", () => {
  assert.match(cardHtml(templateById("nonprofit.donation-pledge")!), /Total pledge amount<\/span><b>\$4,845\.00</);
  // An optional extra isn't added on, and a claim made only of optional amounts still shows one.
  assert.match(cardHtml(templateById("government.travel-reimbursement")!), /Total costs<\/span><b>\$[1-9]/);
});

test("any 12 cards in a row show at least 6 kinds of form", () => {
  const kinds = filterTemplates({}).map(kindOf);
  for (let i = 0; i + 12 <= kinds.length; i++) assert.ok(new Set(kinds.slice(i, i + 12)).size >= 6, `cards ${i + 1} to ${i + 12}`);
});

test("no two templates in one category ask the same questions in the same order", () => {
  const seen = new Map<string, string>();
  for (const t of TEMPLATES) {
    const qs = t.schema.pages.flatMap((p) => p.fields.map((f) => f.label.toLowerCase())).join("|");
    for (const c of t.categories ?? []) {
      const key = `${c}:${qs}`;
      assert.ok(!seen.has(key), `${t.id} repeats ${seen.get(key)}`);
      seen.set(key, t.id);
    }
  }
});

test("wired templates: follow-ups as drafts on the form", () => {
  const form = "00000000-0000-4000-8000-000000000001";
  for (const t of TEMPLATES) {
    for (const key of kitWorkflows(t)) {
      const w = templateByKey(key);
      assert.ok(w, `${t.id}: workflow template ${key}`);
      const body = w!.body();
      if ("forms" in body.trigger) body.trigger = { ...body.trigger, forms: [form] };
      const clean = cleanBody(JSON.parse(JSON.stringify(body)));
      assert.deepEqual("forms" in clean.trigger ? clean.trigger.forms : [form], [form], `${t.id}: starts on the new form`);
      const emails = JSON.stringify(clean.steps);
      assert.ok(!emails.includes('"approved":true'), `${t.id}: every email starts unapproved`);
    }
    if (t.internal) assert.deepEqual(kitWorkflows(t), [], `${t.id}: internal forms send no follow-up`);
  }
  assert.deepEqual(kitWorkflows(templateById("saas.demo-request")!), ["demo_request"]);
  assert.deepEqual(kitWorkflows(templateById("general.book-a-call")!), ["form_followup"]);
  assert.deepEqual(kitWorkflows(templateById("events.registration")!), ["event"]);
  assert.deepEqual(kitWorkflows(templateById("general.nps")!), []);
  assert.ok(valuesIn(templateById("general.waitlist")!, "does").includes("follow-up"));
});

test("browsing mixes the gallery: every template once, kinds of form side by side, a search keeps its order", () => {
  const all = filterTemplates({});
  assert.equal(all.length, TEMPLATES.length);
  assert.equal(new Set(all.map((t) => t.id)).size, TEMPLATES.length);
  assert.deepEqual(filterTemplates({}).map((t) => t.id), all.map((t) => t.id), "same order every time");
  const top = all.slice(0, 30);
  assert.ok(new Set(top.map((t) => valuesIn(t, "family")[0])).size >= 7, "the first cards cover most groups");
  const search = filterTemplates({}, "demo request");
  assert.equal(search[0]!.id, "saas.demo-request", "a search keeps its best match first");
});
