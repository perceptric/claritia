// The complete workflows (docs/b2b-workflows.md): every one is held to the same list here, so a new one that misses a
// part fails before anyone can use it. Its form exists and asks what the steps read, its emails pass the design check
// in all 54 styles and in a plain brand, light and dark, it says what starts it and what ends it, and with its blanks filled in it can go live.
import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { test } from "node:test";
import { checkEmailDesign } from "../src/lib/design/check.ts";
import { compileEmail, emailText, MAX_EMAIL_BYTES } from "../src/lib/design/email/compile.ts";
import { build } from "../src/lib/design/email/gallery/kit.ts";
import { inboxNotes, tellsIn } from "../src/lib/design/email/review.ts";
import { EMAIL_PHOTOS, emailPhotoUrl } from "../src/lib/design/email/photos.ts";
import { PHOTO_SHAPES } from "../src/lib/design/email/gallery/photos.ts";
import { DARK, emailTokens } from "../src/lib/design/email/look.ts";
import { listLookOf, styleTokens, wearStyle } from "../src/lib/design/email/wear.ts";
import { designFonts, fontDef, fontUrl } from "../src/lib/design/fonts.ts";
import { readSystem } from "../src/lib/design/model.ts";
import { contrast } from "../src/lib/forms/brand.ts";
import { templateById } from "../src/lib/forms/gallery/catalog.ts";
import { B2B_THEMES } from "../src/lib/forms/gallery/themes.ts";
import { allFields } from "../src/lib/forms/schema.ts";
import { checkAnswers } from "../src/lib/forms/values.ts";
import { templateDraft } from "../src/lib/studio/templatePage.ts";
import { blanksIn, dateWords, eventDate, fillBlanks, fillLinks, openLinks, setEventDate } from "../src/lib/workflows/blanks.ts";
import { cleanBody, problems } from "../src/lib/workflows/check.ts";
import { formUrl, linkedForms } from "../src/lib/workflows/formLinks.ts";
import { waitUntil } from "../src/lib/workflows/engine.ts";
import { asksProduct, lastDay, moments, NICHES, readLink, RECIPES, startsOf, startWords, type Recipe, type RecipeStep } from "../src/lib/workflows/recipes/index.ts";
import { recipeBody, recipeEmail, type Setup } from "../src/lib/workflows/recipes/make.ts";
import { photoAlt, photoSrc } from "../src/lib/workflows/recipes/photos.ts";
import { emailSteps, sameEmail } from "../src/lib/workflows/stepEmails.ts";
import { walk } from "../src/lib/workflows/tree.ts";

const FORM = "11111111-1111-4111-8111-111111111111";
const LEAD = "22222222-2222-4222-8222-222222222222";
const CAL = "https://calendly.com/acme/demo?month=1&hide=2";
const LINKED = "33333333-3333-4333-8333-333333333333";
const LIST = "44444444-4444-4444-8444-444444444444";
const LINKS = { calendar: CAL, form: formUrl("https://app.claritia.com/", LINKED), product: "https://app.acme.com/" };
/** A recipe's setup, started the way it usually is, or the nth. */
const setup = (r: Recipe, o: Partial<Setup> = {}, nth = 0): Setup => {
  const s = startsOf(r)[nth]!;
  return { ...LINKS, style: null, lead: LEAD, start: s.kind === "form" ? { kind: "form", id: FORM } : s.kind === "list" ? { kind: "list", id: LIST } : s, ...o };
};
/** The longest a workflow for leads runs; one for the team's own clients can span a quarter. */
const LEAD_DAYS = 14;
const CLIENT_DAYS = 120;
/** An event a month from now. */
const SOON = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
const STYLES = B2B_THEMES.map((t) => t.id);
const every = (steps: RecipeStep[], see: (s: RecipeStep) => void): void =>
  steps.forEach((s) => {
    see(s);
    if ("clickWithin" in s) (every(s.clicked, see), every(s.quiet, see));
    if ("formWithin" in s) (every(s.sent, see), every(s.late, see));
    if ("when" in s) (every(s.yes, see), every(s.no, see));
  });

test("28 for seven kinds of team, in the filter's order, each with its own start, style and photo", () => {
  assert.equal(RECIPES.length, 28);
  assert.deepEqual(NICHES, ["Software companies", "Agencies", "Consulting firms", "IT and security providers", "Manufacturers", "Recruiting firms", "Any B2B team"]);
  // One kind of team's workflows sit together.
  assert.equal(RECIPES.filter((r, i) => r.who !== RECIPES[i - 1]?.who).length, NICHES.length);
  for (const pick of ["key", "name", "style"] as const) assert.equal(new Set(RECIPES.map((r) => r[pick])).size, RECIPES.length, pick);
  assert.equal(new Set(RECIPES.map((r) => photoSrc(r.photo))).size, RECIPES.length, "photo");
  assert.equal(new Set(RECIPES.map((r) => startWords(startsOf(r)[0]!) + (r.form ?? ""))).size, RECIPES.length, "start");
});

test("a typed product link is a web address, and nothing else", () => {
  assert.equal(readLink("app.acme.com"), "https://app.acme.com/");
  assert.equal(readLink(" https://app.acme.com/login?x=1 "), "https://app.acme.com/login?x=1");
  for (const bad of ["", "  ", "acme", "http://acme.com", "javascript:alert(1)", "https://a b.com", "https://user:pw@acme.com", null, 4]) assert.equal(readLink(bad), null, String(bad));
});

test("the calculator's total reaches the workflow as a number, worked out by the server", () => {
  const r = RECIPES.find((x) => x.key === "calculator-to-quote")!;
  const form = templateDraft(templateById(r.form!)!, "");
  const by = new Map(allFields(form).map((f) => [f.key as string, f]));
  const id = (key: string) => by.get(key)!.id;
  const pick = (key: string, n: number) => by.get(key)!.options![n]!.value;
  const total = (pages: number, design: number) =>
    checkAnswers(form, { [id("q.pages")]: String(pages), [id("q.design")]: pick("q.design", design), [id("q.seo")]: pick("q.seo", 1), [id("q.total")]: 999_999 }).values["q.total"];
  assert.equal(total(5, 0), 1875, "whatever the browser sends as the total is left out");
  assert.equal(total(40, 2), 24_000);
  const cut = r.steps.flatMap((s) => ("when" in s ? s.when : [])).find((c) => c.field === "answer.q.total")!;
  assert.ok((total(5, 0) as number) < Number(cut.value) && (total(40, 2) as number) > Number(cut.value), "one falls on each side of the larger estimate");
});

test("a branch looks for answers its form really offers", () => {
  let seen = 0;
  for (const r of RECIPES) {
    if (!r.form) continue;
    const by = new Map(allFields(templateDraft(templateById(r.form)!, "")).map((f) => [f.key as string, f]));
    every(r.steps, (s) => {
      if (!("when" in s)) return;
      for (const c of s.when) {
        const offered = by.get(c.field.slice(7))?.options?.map((o) => o.value);
        if (!offered || c.value === undefined || c.op === "gt" || c.op === "lt") continue;
        for (const v of [c.value].flat()) (assert.ok(offered.includes(String(v)), `${r.key}: ${String(v)} isn't an answer to ${c.field}`), seen++);
      }
    });
  }
  assert.ok(seen >= 3);
});

for (const r of RECIPES) {
  test(`${r.name}: every part is there`, () => {
    assert.ok(STYLES.includes(r.style), "its style is one of the B2B styles");
    if (typeof r.photo === "string") assert.ok(PHOTO_SHAPES[r.photo].includes("wide"));
    else assert.ok(Object.values(EMAIL_PHOTOS).some((p) => emailPhotoUrl(p) === (r.photo as { src: string }).src));
    assert.ok(photoAlt(r.photo).length > 10);
    assert.notEqual(!!r.form, !!r.starts?.length, "it starts from its form or from its starts");
    assert.equal(!!r.clients, !r.form, "whoever comes from a form is a lead");
    const asked = (id: string) => {
      const t = templateById(id);
      assert.ok(t, `${id} is in the gallery`);
      return new Set(allFields(templateDraft(t!, "")).map((f) => f.key));
    };
    // A workflow with no form reads the contact's latest answer, which its linked form asks for.
    const fields = r.form ? asked(r.form) : r.linked ? asked(r.linked) : new Set<string>();
    if (r.form) assert.ok(fields.has("email") && fields.has("first_name") && fields.has("company"));
    // The linked form's answer finds its contact by their email.
    if (r.linked) assert.ok(asked(r.linked).has("email"));
    assert.equal(!!r.linked, r.emails.some((e) => e.to === "form"), "an email opens the linked form");
    let waitsForForm = false;
    every(r.steps, (s) => void (waitsForForm ||= "formWithin" in s));
    assert.ok(!waitsForForm || r.linked, "it waits only for a form it links to");
    const used = new Set<string>();
    let alerts = 0;
    every(r.steps, (s) => {
      if ("mail" in s) (assert.ok(!used.has(s.mail), `${s.mail} goes once`), used.add(s.mail));
      if ("alert" in s) alerts++;
      if ("when" in s) for (const c of s.when) assert.ok(!c.field.startsWith("answer.") || fields.has(c.field.slice(7)), `${c.field} is asked by the form`);
    });
    assert.deepEqual([...used].sort(), r.emails.map((e) => e.key).sort(), "every email is sent, and every send has its email");
    assert.ok(r.emails.length >= 3 && r.emails.length <= 5);
    assert.ok(r.emails.some((e) => !e.to), "the setup shows an email that opens the calendar");
    assert.ok(!r.address || asksProduct(r));
    assert.ok(alerts >= 1, "someone hears about them");
    assert.ok(lastDay(r.steps) >= 5 && lastDay(r.steps) <= (r.clients ? CLIENT_DAYS : LEAD_DAYS));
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
      // The tone (docs/b2b-workflows.md): how a person there would say it, with nothing a machine or a form letter gives away.
      assert.deepEqual([...tellsIn(words), ...inboxNotes(e.subject, e.preheader)], [], e.key);
      assert.doesNotMatch(words, /\b(?:[Ww]e|[Yy]ou|[Ii]t|[Tt]hey) will\b|\b(?:do|does|did|will|has|have|is|are|was) not\b|\bcannot\b|\bHello\b/, `${e.key} uses contractions`);
      assert.doesNotMatch(words, /\bI noticed\b|final notice|no action is needed/i, `${e.key} claims or warns too much`);
      assert.match(layout, /act|close/, `${e.key} has a step to take`);
    }
    // Two emails in a row never look the same.
    const looks = r.emails.map((e) => build(e).layout);
    looks.slice(1).forEach((l, i) => assert.notEqual(l, looks[i]));
    assert.deepEqual(Object.keys(r.blanks).sort(), blanksIn(recipeBody(r, setup(r, { calendar: "" }))).map((b) => b.name).sort(), "every blank has an example, and every example a blank");
  });

  test(`${r.name}: every email passes the design check in all 54 styles and a plain brand`, () => {
    for (const style of [null, ...STYLES]) {
      for (const e of r.emails) {
        const at = `${e.key} in ${style ?? "the brand"}`;
        const { doc } = recipeEmail(e, style, LINKS);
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
        assert.ok(html.html.includes(e.to === "form" ? `/f/${LINKED}` : e.to === "product" ? "app.acme.com" : "calendly.com/acme/demo"), at);
        assert.doesNotMatch(html.html, /href="https:\/\/"/, at);
        assert.match(html.html, /\{\{unsubscribe_url\}\}/, at);
      }
    }
  });

  test(`${r.name}: with its blanks filled in, it can go live`, () => {
    const ways = startsOf(r).flatMap((_, nth) => [LEAD, "rules"].map((lead) => ({ nth, lead })));
    for (const { nth, lead } of ways) {
      const raw = recipeBody(r, setup(r, { style: r.style, calendar: "", lead }, nth));
      const kinds: string[] = [];
      walk(raw.steps, (s) => void kinds.push(s.kind));
      // A client keeps the owner they have.
      const rules = lead === "rules" && !r.clients;
      assert.equal(kinds[0] === "route", rules);
      assert.equal(raw.trigger.kind, startsOf(r)[nth]!.kind);
      assert.deepEqual(raw.stopOn, r.stops);
      assert.equal(openLinks(raw), r.emails.filter((e) => !e.to).length);
      assert.deepEqual(linkedForms(raw), r.linked ? [LINKED] : []);
      assert.ok(problems(raw).length, "not before");
      const filled = fillLinks(fillBlanks(raw, r.blanks), CAL);
      const body = eventDate(filled) === null ? filled : setEventDate(filled, SOON);
      if (body !== filled) assert.deepEqual(problems(filled).length > 0, true, "not without its date");
      assert.deepEqual(blanksIn(body), []);
      assert.equal(openLinks(body), 0);
      assert.deepEqual(problems(body), []);
      // Saved and read back, it's the same workflow.
      const back = cleanBody(JSON.parse(JSON.stringify(body)));
      assert.deepEqual([back.stopOn, back.entry, back.trigger], [r.stops, raw.entry, raw.trigger]);
      assert.deepEqual(back.entry, r.again ? { mode: "repeat", gapDays: r.again } : { mode: "once", gapDays: 30 });
      emailSteps(back).forEach((s, i) => assert.ok(sameEmail(s.email, { subject: emailSteps(body)[i]!.email.subject, doc: emailSteps(body)[i]!.email.doc })));
      walk(back.steps, (s) => {
        if (s.kind === "slack") assert.equal(s.to, rules ? "owner" : lead);
        if (s.kind === "email") assert.equal(s.from, rules ? "owner" : "team");
        if (s.kind === "wait" && s.date === undefined) assert.equal(!!s.weekday?.length, r.key !== "trial-to-paid", "a trial's days are exact");
      });
    }
  });
}

test("a contact gets no more than the workspace's three marketing emails in any seven days", () => {
  const CAP = 3;
  for (const r of RECIPES) {
    // Someone who does nothing gets every email of their path; the two sides of a branch are one email.
    const days = [...new Set(moments(r).filter((m) => m.kind === "mail").map((m) => m.day))];
    for (const from of days) assert.ok(days.filter((d) => d >= from && d < from + 7).length <= CAP, `${r.name} from day ${from}`);
  }
});

test("a team's own product is asked for once, and only by the workflow that opens it", () => {
  assert.deepEqual(RECIPES.filter(asksProduct).map((r) => r.key), ["trial-to-paid", "failed-payment", "webinar-to-meeting", "guide-to-call", "overdue-invoice"]);
  assert.deepEqual(linkedForms(recipeBody(RECIPES[0]!, setup(RECIPES[0]!))), []);
});

test("an event's date is picked once, and moves its reminder and its words together", () => {
  const dated = RECIPES.filter((r) => eventDate(recipeBody(r, setup(r))) !== null);
  assert.deepEqual(dated.map((r) => r.key), ["webinar-to-meeting"]);
  for (const r of dated) {
    const raw = recipeBody(r, setup(r));
    const words = (b: typeof raw) => JSON.stringify(emailSteps(b).map((s) => s.email.doc));
    const a = setEventDate(raw, "2027-03-04");
    assert.equal(dateWords("2027-03-04"), "Thursday, March 4");
    assert.ok(words(a).includes("Thursday, March 4") && !words(a).includes("[Event date]"));
    const b = setEventDate(a, "2027-03-10");
    assert.equal(eventDate(b), "2027-03-10");
    assert.ok(words(b).includes("Wednesday, March 10") && !words(b).includes("March 4"), "the old date is gone from every email");
    // Whoever signs up late misses the reminder alone, also once saved.
    const kinds: string[] = [];
    walk(cleanBody(JSON.parse(JSON.stringify(b))).steps, (s) => void (s.kind === "wait" && s.date && kinds.push(s.late ?? "end")));
    assert.deepEqual(kinds, ["skip"]);
    // Drawn from the sign-up, then from the event.
    assert.deepEqual([...new Set(moments(r).map((m) => m.when ?? `Day ${m.day}`))], ["Day 0", "1 day before", "1 day after", "5 days after"]);
    // The date comes before any other wait, so the days drawn add up.
    assert.ok(!r.steps.slice(0, r.steps.findIndex((s) => "before" in s)).some((s) => "days" in s || "clickWithin" in s || "formWithin" in s));
  }
});

test("a blank's words are escaped, and one answer fills every email", () => {
  const body = recipeBody(RECIPES[0]!, setup(RECIPES[0]!, { style: "signal" }));
  const filled = fillBlanks(body, { Price: '$48 & up <b onclick="x">' });
  const text = JSON.stringify(filled);
  assert.ok(text.includes("$48 & up <b"), "a headline holds the words as typed");
  // Headlines are plain words until the email is built, and other words are HTML already: both come out escaped.
  for (const r of RECIPES) {
    const wild = fillBlanks(recipeBody(r, setup(r)), Object.fromEntries(Object.keys(r.blanks).map((k) => [k, '$48 & up <b onclick="x">'])));
    for (const s of emailSteps(wild)) {
      const html = compileEmail(readSystem({}, emailTokens(null)), s.email.doc!, { tokens: emailTokens(null) }).html;
      assert.doesNotMatch(html, /<b onclick/, `${r.key} ${s.email.subject}`);
    }
  }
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
      else if ("formWithin" in s) mailed = [paths(s.sent, true, name), paths(s.late, true, name)].some(Boolean);
      else if ("clickWithin" in s) mailed = [paths(s.clicked, true, name), paths(s.quiet, true, name)].some(Boolean);
    }
    return mailed;
  };
  for (const r of RECIPES) {
    const plan = moments(r);
    // A client's owner knows them already: they hear when something needs doing.
    if (!r.clients) {
      paths(r.steps, false, r.name);
      assert.equal(plan[0]!.kind, "alert", r.name);
    }
    assert.equal(plan.filter((m) => m.kind === "mail").length, r.emails.length, r.name);
    assert.equal(plan.at(-1)!.day, lastDay(r.steps), r.name);
  }
});

test("a long address a team types stays inside its column", () => {
  const { html } = compileEmail(readSystem({}, emailTokens(null)), recipeEmail(RECIPES[0]!.emails[0]!, null, LINKS).doc, { tokens: emailTokens(null), logo: null, fontUrl: "" });
  const cols = html.match(/<div[^>]*class="clr-col[^>]*>/g) ?? [];
  assert.ok(cols.length && cols.every((c) => c.includes("word-break:break-word")));
});

test("columns of an outlined section leave room for its border, so none drops under the others", () => {
  const doc = recipeEmail(RECIPES[0]!.emails[0]!, "lagoon", LINKS).doc;
  const { html } = compileEmail(readSystem({}, emailTokens(null)), doc, { tokens: emailTokens(null), logo: null, fontUrl: "" });
  const cols = [...html.matchAll(/class="clr-col[^>]*?max-width:(\d+)px/g)].map((m) => Number(m[1]));
  const boxed = doc.sections.filter((x) => x.columns.length > 1).map((x) => cols.splice(0, x.columns.length)).filter((w) => w.length === 3);
  assert.equal(cols.length, 0);
  assert.equal(boxed.length, 4, "the first email has a list with four rows of three columns");
  // 600 wide, 40 of margin and 28 of padding on each side, a border of 1.
  for (const w of boxed) assert.ok(w.reduce((a, b) => a + b, 0) <= 600 - 80 - 56 - 2, w.join(" + "));
});

test("every tall photo and icon an email shows is a file the app serves, and small enough for an inbox", () => {
  const seen = new Set<string>();
  for (const r of RECIPES) for (const e of r.emails) for (const s of build(e).doc.sections) for (const c of s.columns) for (const b of c.blocks) if (b.type === "image" && b.src.startsWith("https://app.tryclaritia.com/")) seen.add(new URL(b.src).pathname);
  assert.ok([...seen].some((p) => p.startsWith("/email/photos/")));
  for (const p of seen) assert.ok(statSync(new URL(`../public${p}`, import.meta.url)).size < 80_000, p);
});
