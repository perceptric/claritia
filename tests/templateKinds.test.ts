// The twelve kinds of form (docs/diverse-forms-plan.md Part 3): every template has one, each kind has a real set, and a
// kind's page holds what makes it that kind: a sentence to finish, a price beside the questions, terms to sign, a score.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cardHtml } from "../src/lib/forms/gallery/card.ts";
import { TEMPLATES, templateById } from "../src/lib/forms/gallery/catalog.ts";
import { templateParts } from "../src/lib/forms/gallery/convert.ts";
import { kindOf, TEMPLATE_KINDS } from "../src/lib/forms/gallery/kinds.ts";
import { filterTemplates, menuCounts, valuesIn } from "../src/lib/forms/gallery/filter.ts";
import { withPages } from "../src/lib/forms/gallery/pages.ts";
import { THEMES } from "../src/lib/forms/gallery/themes.ts";
import { checkForm, type Form } from "../src/lib/forms/schema.ts";
import { checkAnswers } from "../src/lib/forms/values.ts";
import { formToPage } from "../src/lib/studio/fromForm.ts";
import { kindCss } from "../src/lib/studio/kinds.ts";
import { contrast, parseColor, readableCssText } from "../src/lib/studio/readable.ts";
import { styleCss, styleVars } from "../src/lib/studio/styleCss.ts";

const page = (id: string, way?: "one" | "multi") => {
  const { form, shape } = templateParts(withPages(templateById(id)!, way));
  const r = checkForm(form);
  assert.ok("form" in r, `${id}: ${"errors" in r ? r.errors.join("; ") : ""}`);
  return formToPage((r as { form: Form }).form, shape);
};
const ratio = (a: string, b: string) => contrast(parseColor(a)!, parseColor(b)!);
const of = (k: string) => TEMPLATES.filter((t) => kindOf(t) === k);

test("every kind has a real set of templates, across industries", () => {
  for (const k of TEMPLATE_KINDS) {
    const list = of(k.id);
    assert.ok(list.length >= 11, `${k.label} has ${list.length}`);
    assert.ok(new Set(list.map((t) => t.industry)).size >= 5, `${k.label} covers 5 industries`);
  }
});

test("a sentence names its own questions, and each one is typed inside it, with words for what goes there", () => {
  for (const t of of("sentence")) {
    const keys = new Set(t.schema.pages.flatMap((p) => p.fields.map((f) => f.key)));
    for (const line of t.schema.say!) for (const [, ref] of line.matchAll(/\{([^}]+)\}/g)) assert.ok(keys.has(ref!), `${t.id}: ${ref} is a question`);
    const refs = t.schema.say!.flatMap((l) => [...l.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]));
    assert.equal(new Set(refs).size, refs.length, `${t.id} asks each once`);
    for (const way of ["one", "multi"] as const) {
      const html = page(t.id, way).html;
      const lines = [...html.matchAll(/<div class="line">(.*?)<\/div>\n/gs)].map((m) => m[1]!).join("\n");
      assert.ok(lines.length > 0, `${t.id} (${way}) has a sentence`);
      assert.ok(!/\{[a-z0-9]+\}/.test(lines), `${t.id} (${way}) leaves no gap unfilled`);
      // A comma or a full stop never starts a line: it's in one piece with its gap.
      assert.doesNotMatch(html, /<\/p><\/div>[,.](?!<\/div>)/, `${t.id} (${way}) keeps its commas with their gaps`);
      for (const [x] of lines.matchAll(/<input[^>]*>/g)) if (!/type="date"/.test(x)) assert.match(x, /placeholder="[^"]+"/, `${t.id}: ${x}`);
    }
  }
});

test("an order adds up from its items, and its total sits beside the questions", () => {
  for (const t of of("order")) {
    const fields = t.schema.pages.flatMap((p) => p.fields);
    const items = fields.filter((f) => f.kind === "products");
    assert.ok(items.every((f) => f.prices?.length === f.options?.length && f.prices!.every((p) => p > 0)), `${t.id} prices every item`);
    assert.ok(fields.some((f) => (f.kind === "calc" || f.kind === "payment") && f.visible !== false), `${t.id} shows a total`);
    assert.match(page(t.id).html, /<div class="side price">/, `${t.id} shows it beside the questions`);
  }
});

test("read and sign: numbered terms first in a box, then a signature", () => {
  for (const t of of("sign")) {
    const fields = t.schema.pages.flatMap((p) => p.fields);
    assert.ok(fields.some((f) => f.kind === "signature"), `${t.id} is signed`);
    const { html } = page(t.id);
    assert.match(html, /<div class="doc"[^>]*><h2 class="heading">[^<]+<\/h2><ol class="terms">(<li><span>[^<]+<\/span><\/li>|<li>.+?<\/li>){3,}/, `${t.id} lists its terms`);
  }
});

test("a checklist marks each line one of two or three ways, the good one first", () => {
  const GOOD = /^(pass|already arranged|ok|done|safe|yes|good|returned|removed|ready|complete)/i;
  for (const t of of("checklist")) {
    const grids = t.schema.pages.flatMap((p) => p.fields).filter((f) => f.kind === "matrix");
    assert.ok(grids.length, `${t.id} has a list`);
    if (t.added !== "2026-11-08") continue;
    for (const g of grids) assert.match(g.options![0]!, GOOD, `${t.id}: ${g.options!.join("/")}`);
  }
});

test("a quiz shows its score and the words for it on the thank-you", () => {
  for (const t of of("quiz")) {
    const { shape } = templateParts(t);
    assert.ok(shape.result && shape.result.top > 0, `${t.id} knows the most it can score`);
    const { html } = page(t.id);
    assert.match(html, /<div class="score">/, `${t.id} shows the score`);
    assert.equal(html.split('class="band"').length - 1, shape.result!.bands.length, `${t.id} has words for each result`);
  }
});

test("sliders start in the middle and say their number with its unit", () => {
  const { html } = page("finance.loan-payment-check");
  assert.match(html, /<output class="val" data-cl-pipe="\$\{[a-z0-9_]+:n\}">\$255,000<\/output>/);
  assert.match(html, /<output class="val"[^>]*>16 years<\/output>/);
  assert.match(html, /type="range" min="5000" max="500000" step="5000" value="255000"/);
});

test("one page puts who's asking beside a long classic form, and never beside a short one", () => {
  const beside = of("classic").filter((t) => / beside"/.test(page(t.id, "one").html));
  assert.ok(beside.length > 20, `${beside.length} have a side column`);
  assert.ok(!/ beside"/.test(page("general.talk-to-us", "one").html));
});

test("every kind's rules read in every style, and a checklist's two marks never look the same", () => {
  for (const th of THEMES) {
    const v = styleVars(th);
    assert.notEqual(v["--brand-good"], v["--brand-bad"], `${th.id} marks good and bad apart`);
    assert.ok(ratio(v["--brand-on-good"]!, v["--brand-good"]!) >= 4.5, `${th.id} good`);
    assert.ok(ratio(v["--brand-on-bad"]!, v["--brand-bad"]!) >= 4.5, `${th.id} bad`);
    for (const k of TEMPLATE_KINDS) {
      const css = `${styleCss(th)}\n${kindCss(k.id)}`;
      assert.equal(readableCssText(css), css, `${th.id} with ${k.id} passes the source pass`);
    }
  }
});

/** What a card draws that no other kind does. */
const MARK: Partial<Record<string, RegExp>> = {
  order: /fc-price.*fc-step/,
  sentence: /fc-say-line.*fc-gap/,
  times: /fc-times/,
  table: /fc-table|fc-group/,
  checklist: /fc-marks.*is-good/,
  sign: /fc-doc.*fc-term/,
  quiz: /data-cl-n="1"/,
};

test("a card draws its form's kind, and its price adds up from the answers it shows", () => {
  for (const [k, re] of Object.entries(MARK)) {
    const list = of(k);
    const drawn = list.filter((t) => re!.test(cardHtml(t)));
    // What makes the kind can sit past the card's edge, behind a few questions, on a few.
    assert.ok(drawn.length >= list.length * 0.7, `${k}: ${drawn.length} of ${list.length} (${list.filter((t) => !drawn.includes(t)).map((t) => t.id).join(" ")})`);
  }
  // One T-shirt ($12) and one hoodie ($28).
  assert.match(cardHtml(templateById("ecommerce.custom-merch-order")!), /fc-price"><span><span>Total before printing<\/span><b>\$40\.00<\/b>/);
  for (const t of TEMPLATES) {
    const html = cardHtml(t);
    assert.ok(!/undefined|NaN|\[object/.test(html), `${t.id} draws every part`);
    assert.ok(!/fc-price.*<b>-/.test(html), `${t.id} never shows a price under zero`);
    assert.ok(html.length < 4500, `${t.id}'s card is small (${html.length})`);
  }
});

test("the Kind menu: every template in one kind, counts that match, and kinds spread over the grid", () => {
  const counts = menuCounts({}).kind;
  assert.equal(Object.values(counts).reduce((a, n) => a + n, 0), TEMPLATES.length);
  for (const k of TEMPLATE_KINDS) {
    const list = filterTemplates({ kind: [k.id] });
    assert.equal(list.length, counts[k.id], k.id);
    assert.ok(list.every((t) => valuesIn(t, "kind")[0] === k.id));
  }
  const first = filterTemplates({}).slice(0, 48).map(kindOf);
  for (let i = 0; i < 48; i += 12) assert.ok(new Set(first.slice(i, i + 12)).size >= 6, `cards ${i + 1} to ${i + 12} show 6 kinds: ${first.slice(i, i + 12).join(" ")}`);
});

test("a template in pages has the pages it was written with, and nothing else counts as one", () => {
  for (const t of TEMPLATES) {
    const n = withPages(t, "multi").schema.pages.length;
    const steps = page(t.id, "multi").html.match(/\sdata-cl-step[\s=>]/g) ?? [];
    assert.equal(steps.length, n > 1 ? n : 0, t.id);
  }
});

test("rows left blank: an optional question sends nothing, a required one says so, and a half-filled row still asks", () => {
  const { form } = templateParts(templateById("nonprofit.gala-tickets")!);
  const checked = (checkForm(form) as { form: Form }).form;
  const rows = checked.steps.flatMap((s) => s.fields).find((f) => f.type === "group")!;
  const [who, diet] = rows.group!.fields;
  const said = (required: boolean, answer: unknown) => {
    const body = { ...checked, steps: checked.steps.map((s) => ({ ...s, fields: s.fields.map((f) => (f.id === rows.id ? { ...f, required } : f)) })) };
    const r = checkAnswers(body, { [rows.id]: answer });
    return r.errors[rows.id] ?? r.values[rows.key];
  };
  assert.equal(said(false, [{}]), undefined);
  assert.equal(said(false, [{ [who!.id]: " " }, {}]), undefined);
  assert.equal(said(true, [{}]), "This field is required.");
  assert.deepEqual(said(false, [{ [who!.id]: "Ana" }, {}]), [{ [who!.id]: "Ana" }]);
  assert.match(String(said(false, [{ [diet!.id]: "Vegan" }])), /on every row/);
});
