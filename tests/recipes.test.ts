// The complete workflows (docs/b2b-workflows.md): every one is held to the same list here, so a new one that misses a
// part fails before anyone can use it. Its form exists and asks what the steps read, its emails pass the design check
// in all 24 styles and in a plain brand, light and dark, it stops on a booking, and with its blanks filled in it can go live.
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkEmailDesign } from "../src/lib/design/check.ts";
import { compileEmail, emailText, MAX_EMAIL_BYTES } from "../src/lib/design/email/compile.ts";
import { build } from "../src/lib/design/email/gallery/kit.ts";
import { PHOTO_SHAPES } from "../src/lib/design/email/gallery/photos.ts";
import { DARK, emailTokens } from "../src/lib/design/email/look.ts";
import { listLookOf, styleTokens, wearStyle } from "../src/lib/design/email/wear.ts";
import { designFonts, fontDef, fontUrl } from "../src/lib/design/fonts.ts";
import { readSystem } from "../src/lib/design/model.ts";
import { contrast } from "../src/lib/forms/brand.ts";
import { templateById } from "../src/lib/forms/gallery/catalog.ts";
import { B2B_THEMES } from "../src/lib/forms/gallery/themes.ts";
import { allFields } from "../src/lib/forms/schema.ts";
import { templateDraft } from "../src/lib/studio/templatePage.ts";
import { blanksIn, fillBlanks, fillLinks, openLinks } from "../src/lib/workflows/blanks.ts";
import { cleanBody, problems } from "../src/lib/workflows/check.ts";
import { waitUntil } from "../src/lib/workflows/engine.ts";
import { lastDay, moments, RECIPES, type RecipeStep } from "../src/lib/workflows/recipes/index.ts";
import { recipeBody, recipeEmail } from "../src/lib/workflows/recipes/make.ts";
import { emailSteps, sameEmail } from "../src/lib/workflows/stepEmails.ts";
import { walk } from "../src/lib/workflows/tree.ts";

const FORM = "11111111-1111-4111-8111-111111111111";
const LEAD = "22222222-2222-4222-8222-222222222222";
const CAL = "https://calendly.com/acme/demo?month=1&hide=2";
const STYLES = B2B_THEMES.map((t) => t.id);
const every = (steps: RecipeStep[], see: (s: RecipeStep) => void): void =>
  steps.forEach((s) => {
    see(s);
    if ("clickWithin" in s) (every(s.clicked, see), every(s.quiet, see));
    if ("when" in s) (every(s.yes, see), every(s.no, see));
  });

test("the first three, each with its own form, style and photo", () => {
  assert.deepEqual(RECIPES.map((r) => r.key), ["demo-committee", "ads-audit", "it-switch"]);
  for (const pick of ["key", "name", "form", "style", "photo"] as const) assert.equal(new Set(RECIPES.map((r) => r[pick])).size, RECIPES.length, pick);
});

for (const r of RECIPES) {
  test(`${r.name}: every part is there`, () => {
    const t = templateById(r.form);
    assert.ok(t, "its form is in the gallery");
    assert.ok(STYLES.includes(r.style), "its style is one of the B2B styles");
    assert.ok(PHOTO_SHAPES[r.photo].includes("wide"));
    const fields = new Set(allFields(templateDraft(t!, "")).map((f) => f.key));
    assert.ok(fields.has("email") && fields.has("first_name") && fields.has("company"));
    const used = new Set<string>();
    let alerts = 0;
    every(r.steps, (s) => {
      if ("mail" in s) (assert.ok(!used.has(s.mail), `${s.mail} goes once`), used.add(s.mail));
      if ("alert" in s) alerts++;
      if ("when" in s) for (const c of s.when) assert.ok(!c.field.startsWith("answer.") || fields.has(c.field.slice(7)), `${c.field} is asked by the form`);
    });
    assert.deepEqual([...used].sort(), r.emails.map((e) => e.key).sort(), "every email is sent, and every send has its email");
    assert.ok(r.emails.length >= 3 && r.emails.length <= 5);
    assert.ok(alerts >= 1, "someone hears about the lead");
    assert.ok(lastDay(r.steps) >= 5 && lastDay(r.steps) <= 14);
  });

  test(`${r.name}: the words are finished`, () => {
    for (const e of r.emails) {
      const { doc, dropped, layout } = build(e);
      assert.deepEqual(dropped, [], e.key);
      const words = `${e.subject}\n${e.preheader}\n${emailText(doc)}`;
      assert.ok(e.subject.length <= 60, `${e.subject} is too long for an inbox`);
      assert.ok(e.preheader.length >= 30 && e.preheader.length <= 90, e.preheader);
      assert.match(emailText(doc), /\{\{first_name\|there\}\}/, `${e.key} greets by name`);
      assert.doesNotMatch(words, /[—–]|\blorem\b|\bTODO\b|!/i, e.key);
      for (const b of doc.sections.flatMap((s) => s.columns.flatMap((c) => c.blocks))) if (b.type === "heading") assert.doesNotMatch(b.text, /\?/, `${b.text} is a heading, not a question`);
      assert.match(layout, /act|close/, `${e.key} has a step to take`);
    }
    // Two emails in a row never look the same.
    const looks = r.emails.map((e) => build(e).layout);
    looks.slice(1).forEach((l, i) => assert.notEqual(l, looks[i]));
    assert.deepEqual(Object.keys(r.blanks).sort(), blanksIn(recipeBody(r, { form: FORM, style: null, calendar: "", lead: LEAD })).map((b) => b.name).sort(), "every blank has an example, and every example a blank");
  });

  test(`${r.name}: every email passes the design check in all 24 styles and a plain brand`, () => {
    for (const style of [null, ...STYLES]) {
      for (const e of r.emails) {
        const at = `${e.key} in ${style ?? "the brand"}`;
        const { doc } = recipeEmail(e, style, CAL);
        // A style is written into the email, so a very different brand must change nothing.
        const tokens = emailTokens(style ? { text: "#ff00ff", accent: "#00ff00", buttonBg: "#00ff00", font: "Comic Sans MS" } : {});
        const system = readSystem({}, tokens);
        const html = compileEmail(system, doc, { tokens, brandName: "Acme" });
        assert.deepEqual(html.notes, [], at);
        assert.ok(html.size < MAX_EMAIL_BYTES, at);
        if (style) {
          assert.doesNotMatch(JSON.stringify(doc.styles), /"\$/, `${at}: no brand variable is left`);
          // The wordmark alone is the brand's own.
          assert.doesNotMatch(html.html.replace(/<div[^>]*>Acme<\/div>/g, ""), /#ff00ff|#00ff00|Comic/i, at);
        }
        const own = style ? styleTokens(style) : tokens;
        // "Use the variable" is about brand colors typed by hand; a style's are written in on purpose.
        assert.deepEqual(checkEmailDesign(readSystem({}, own), doc, own).map((n) => n.text).filter((n) => !/Use the variable/.test(n)), [], at);
        assert.ok(html.html.includes("calendly.com/acme/demo"), at);
        assert.doesNotMatch(html.html, /href="https:\/\/"/, at);
        assert.match(html.html, /\{\{unsubscribe_url\}\}/, at);
      }
    }
  });

  test(`${r.name}: with its blanks filled in, it can go live`, () => {
    for (const lead of [LEAD, "rules"]) {
      const raw = recipeBody(r, { form: FORM, style: r.style, calendar: "", lead });
      const kinds: string[] = [];
      walk(raw.steps, (s) => void kinds.push(s.kind));
      assert.equal(kinds[0] === "route", lead === "rules");
      assert.deepEqual(raw.stopOn, ["booked"]);
      assert.equal(openLinks(raw), r.emails.length);
      assert.ok(problems(raw).length, "not before");
      const body = fillLinks(fillBlanks(raw, r.blanks), CAL);
      assert.deepEqual(blanksIn(body), []);
      assert.equal(openLinks(body), 0);
      assert.deepEqual(problems(body), []);
      // Saved and read back, it's the same workflow.
      const back = cleanBody(JSON.parse(JSON.stringify(body)));
      assert.deepEqual(back.stopOn, ["booked"]);
      emailSteps(back).forEach((s, i) => assert.ok(sameEmail(s.email, { subject: emailSteps(body)[i]!.email.subject, doc: emailSteps(body)[i]!.email.doc })));
      walk(back.steps, (s) => {
        if (s.kind === "slack") assert.equal(s.to, lead === "rules" ? "owner" : LEAD);
        if (s.kind === "email") assert.equal(s.from, lead === "rules" ? "owner" : "team");
      });
    }
  });
}

test("a blank's words are escaped, and one answer fills every email", () => {
  const body = recipeBody(RECIPES[0]!, { form: FORM, style: "signal", calendar: CAL, lead: LEAD });
  const filled = fillBlanks(body, { Price: '$48 & up <b onclick="x">' });
  const text = JSON.stringify(filled);
  assert.ok(text.includes("$48 &amp; up &lt;b"));
  assert.doesNotMatch(text, /<b onclick/);
  assert.equal(fillBlanks(body, { Price: "  " }), body);
});

test("small words read on the page and on the tint in every style, light and dark, in a font emails can load", () => {
  for (const id of STYLES) {
    const t = styleTokens(id);
    assert.ok(contrast(t.buttonText, t.buttonBg) >= 4.5, `${id} button ${contrast(t.buttonText, t.buttonBg).toFixed(2)}`);
    for (const c of [t.text, t.muted, t.accent]) assert.ok(contrast(c, t.background) >= 4.5, `${id} ${c}`);
    for (const f of [t.font, t.headingFont]) assert.ok(fontDef(f.split(",")[0]!.replace(/'/g, "")), `${id} ${f}`);
    const doc = wearStyle(build(RECIPES[0]!.emails[0]!, "g", listLookOf(id)).doc, id);
    assert.ok(fontUrl(designFonts({}, doc.styles)).includes("fonts.googleapis.com"), id);
    assert.ok(DARK.email);
  }
});

test("follow-ups a few days apart stay that many days apart, at nine", () => {
  const nine = Date.parse("2027-01-05T14:00:00Z"); // a Tuesday, 9:00 in New York
  const wait = (days: number) => ({ id: "w", kind: "wait" as const, days, hours: 0, weekday: [1, 2, 3, 4, 5], at: "09:00" });
  // The email before it left 12 seconds after nine.
  assert.equal(waitUntil(wait(3), nine + 12_000, "America/New_York"), nine + 3 * 86_400_000);
  assert.equal(waitUntil(wait(2), nine + 12_000, "America/New_York"), nine + 2 * 86_400_000);
  // A form sent in the afternoon: the first morning at least that many days on. A Saturday moves to Monday.
  assert.equal(waitUntil(wait(2), nine + 5 * 3_600_000, "America/New_York"), nine + 3 * 86_400_000);
  assert.equal(waitUntil(wait(4), nine + 12_000, "America/New_York"), nine + 6 * 86_400_000);
  // An hour's wait still waits its hour.
  assert.equal(waitUntil({ id: "w", kind: "wait", days: 0, hours: 1, at: "09:00" }, nine - 1_800_000, "America/New_York"), nine + 86_400_000);
});

test("whoever gets the lead hears first: a lead who books right away gets no email, and is still announced", () => {
  // An email step ends the run of someone who already booked, so an alert after one would never go.
  const paths = (steps: RecipeStep[], mailed: boolean, name: string): boolean => {
    for (const s of steps) {
      if ("mail" in s) mailed = true;
      else if ("alert" in s) assert.ok(!mailed, `${name}: "${s.alert}" comes after an email`);
      else if ("when" in s) mailed = [paths(s.yes, mailed, name), paths(s.no, mailed, name)].some(Boolean);
      else if ("clickWithin" in s) mailed = [paths(s.clicked, true, name), paths(s.quiet, true, name)].some(Boolean);
    }
    return mailed;
  };
  for (const r of RECIPES) {
    paths(r.steps, false, r.name);
    const plan = moments(r);
    assert.equal(plan[0]!.kind, "alert", r.name);
    assert.equal(plan.filter((m) => m.kind === "mail").length, r.emails.length, r.name);
    assert.equal(plan.at(-1)!.day, lastDay(r.steps), r.name);
  }
});

test("columns of an outlined section leave room for its border, so none drops under the others", () => {
  const doc = recipeEmail(RECIPES[0]!.emails[0]!, "lagoon", CAL).doc;
  const { html } = compileEmail(readSystem({}, emailTokens(null)), doc, { tokens: emailTokens(null), logo: null, fontUrl: "" });
  const cols = [...html.matchAll(/class="clr-col[^>]*?max-width:(\d+)px/g)].map((m) => Number(m[1]));
  const boxed = doc.sections.filter((x) => x.columns.length > 1).map((x) => cols.splice(0, x.columns.length)).filter((w) => w.length === 3);
  assert.equal(cols.length, 0);
  assert.equal(boxed.length, 4, "the first email has a list with four rows of three columns");
  // 600 wide, 40 of margin and 28 of padding on each side, a border of 1.
  for (const w of boxed) assert.ok(w.reduce((a, b) => a + b, 0) <= 600 - 80 - 56 - 2, w.join(" + "));
});
