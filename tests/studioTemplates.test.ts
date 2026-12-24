// The templates on the Studio's empty canvas (src/lib/forms/gallery/studioList.ts): every template, each with a
// family that's in the menu, its question count, its words for search and its card.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TEMPLATES, templateById, templateTheme } from "../src/lib/forms/gallery/catalog.ts";
import { cardCss } from "../src/lib/forms/gallery/card.ts";
import { studioTemplates } from "../src/lib/forms/gallery/studioList.ts";
import { THEMES } from "../src/lib/forms/gallery/themes.ts";

test("every template is listed once, with a family from the menu", () => {
  const { list, families } = studioTemplates();
  assert.equal(list.length, TEMPLATES.length);
  assert.equal(new Set(list.map((t) => t.id)).size, list.length);
  const fams = new Set(families.map((f) => f.id));
  for (const t of list) {
    assert.ok(templateById(t.id), t.id);
    assert.ok(t.fams.length > 0 && t.fams.every((f) => fams.has(f)), `${t.id} has a family`);
    assert.ok(t.n > 0, `${t.id} has questions`);
    assert.ok(t.name && t.blurb, `${t.id} has a name and a line`);
  }
});

test("search words hold the name, the line and the industry", () => {
  const t = studioTemplates().list.find((x) => x.id === "general.contact-us")!;
  assert.ok(t.words.includes("contact us") && t.words.includes("the right person on your team") && t.words === t.words.toLowerCase());
});

test("each card shows the form's real title, first questions and button, in its own style", () => {
  const { list, css } = studioTemplates();
  const esc = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  for (const t of list) {
    const real = templateById(t.id)!;
    const asked = real.schema.pages.flatMap((p) => p.fields).filter((f) => f.kind !== "hidden" && !(f.kind === "calc" && f.visible === false) && !(f.kind === "name" && f.map === "name"));
    assert.ok(t.card.includes(`fc-h1">${esc(real.schema.title)}<`), t.id);
    // A sentence starts with its own words; every other kind with its first question.
    const starts = real.schema.say ? real.schema.say[0]!.split("{")[0]!.trim() : asked[0]!.label;
    assert.ok(t.card.includes(esc(starts)), `${t.id} shows its own first question`);
    assert.ok(t.card.includes(`fc-o">${esc(real.schema.submit)}<`), `${t.id} has its button`);
    const style = /data-s="([a-z]+)"/.exec(t.card)![1]!;
    assert.equal(style, templateTheme(real), t.id);
    assert.ok(css.includes(`[data-s="${style}"]{--brand-primary:`), `${t.id} has its style's colors`);
    assert.ok(!/<(script|img|a|button)|url\(/.test(t.card), t.id);
  }
});

test("the cards wear the forms' own rules, under names of their own", () => {
  const css = cardCss();
  for (const th of THEMES) assert.ok(css.includes(`--brand-radius:${th.radius}px`), th.id);
  assert.ok(!/(^|[\s,}])\.(btn|field|label|heading|choice|card|text)\b/m.test(css), "no form class is left, so a page's own never meet a card's");
  assert.ok(!/@import|:hover|:focus/.test(css));
});
