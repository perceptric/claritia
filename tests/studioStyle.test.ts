// The website's form styles as Studio stylesheets (src/lib/studio/styleCss.ts): every style survives the page's CSS
// cleaner whole and is known again from its first line, a template used in a style is made in that style (or the
// template's own, a brand or plain), and half-width fields share a row as on the website.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { templateById, templateTheme, TEMPLATES } from "../src/lib/forms/gallery/catalog.ts";
import { makeFromTemplate } from "../src/lib/forms/gallery/make.ts";
import { THEMES } from "../src/lib/forms/gallery/themes.ts";
import { DEFAULT_BRAND_CSS } from "../src/lib/studio/brandDefault.ts";
import { guardPage } from "../src/lib/studio/guard.ts";
import { cleanPageCss } from "../src/lib/studio/page.ts";
import { freshStyle, STYLE_ART, styleColors, styleCss, styleCssById, styleName, styleOf } from "../src/lib/studio/styleCss.ts";
import { templateDraft } from "../src/lib/studio/templatePage.ts";

test("every style is a stylesheet the cleaner keeps whole, known again by its first line", () => {
  assert.equal(THEMES.length, 18);
  for (const th of THEMES) {
    const css = styleCss(th);
    assert.equal(cleanPageCss(css), css, `${th.id} loses nothing to the cleaner`);
    assert.equal(styleOf(css), th.id);
    assert.equal(styleOf(cleanPageCss(css)), th.id);
    assert.match(css, /^@import url\("https:\/\/fonts\.googleapis\.com\//m, `${th.id} loads its fonts`);
    // Its colors as its forms wear them: readable at the source (src/lib/studio/readable.ts).
    assert.ok(css.includes(`--brand-primary:${styleColors(th).accent}`) && css.includes(`--brand-field:${th.field}`), `${th.id} sets its colors`);
    // A form is only the form: plain white behind it, with no page color, stage, pattern, drawing, card or shadow.
    assert.ok(css.includes("--brand-bg:#ffffff") && css.includes("--brand-surface:#ffffff"), `${th.id} has nothing behind the form`);
    assert.ok(!css.includes(STYLE_ART) && !/background-(color|image):/.test(css) && !/gradient\(/.test(css) && !/::before/.test(css), `${th.id} has no stage, pattern or drawing`);
    assert.match(css, /\.page\.page\{[^}]*background:var\(--brand-bg\)/, `${th.id} colors the whole page`);
    assert.match(css, /\.page \.form-card\{[^}]*padding:0;background:transparent;border:0;border-radius:0;box-shadow:none/, `${th.id} has no card inside the page`);
    assert.ok(!css.includes("color-scheme:dark"), `${th.id} is dark words on white`);
    assert.ok(!/<|javascript:|expression\(/i.test(css));
  }
  assert.equal(styleName("poster"), "Poster style");
  // A brand's own stylesheet, the plain one, or a style's whose first line was edited away, isn't a style.
  assert.equal(styleOf(DEFAULT_BRAND_CSS), null);
  assert.equal(styleOf(":root{--brand-primary:#000}"), null);
  assert.equal(styleOf("/* claritia-style: nope */"), null);
  assert.equal(styleOf(styleCssById("poster").replace(/^\/\*[^*]*\*\/\n/, "")), null);
});

test("a form saved when its style had something behind it comes out plain, and a team's own color stays", () => {
  const now = styleCssById("lilac");
  // As saved then: a dotted page with the form in a card, a drawing, a full page color, dark, and no color at all.
  const dotted = now.replace("--brand-bg:#ffffff", "--brand-bg:#efeaff").replace("background:var(--brand-bg);padding", "background-color:var(--brand-bg);background-image:radial-gradient(circle,#ddd3ff 1.2px,transparent 1.2px);padding");
  assert.notEqual(dotted, now);
  assert.equal(freshStyle(dotted), now);
  assert.equal(freshStyle(`${styleCssById("studio")}\n.page .form-card::before{background:url(${STYLE_ART}/studio.svg)}`), styleCssById("studio"));
  for (const [id, was] of [["midnight", "#0f1630"], ["grove", "#f7f2e7"], ["noir", "#0e0e0e"], ["terminal", "transparent"]] as const)
    assert.equal(freshStyle(styleCssById(id).replace("--brand-bg:#ffffff", `--brand-bg:${was}`)), styleCssById(id), id);
  // Visitors get it too, on forms published back then, and the form's own CSS (its Design changes) stays.
  const out = guardPage({ html: "", css: ":root{--brand-bg:#123456}", brand: dotted });
  assert.ok(!/radial-gradient|#efeaff;/.test(out.brand) && out.css.includes("--brand-bg:#123456"));
  // Today's styles, a color a team wrote in, and a brand's own stylesheet are left as they are.
  for (const th of THEMES) assert.equal(freshStyle(styleCss(th)), styleCss(th), th.id);
  const own = now.replace("--brand-bg:#ffffff", "--brand-bg:#ffeedd");
  assert.equal(freshStyle(own), own);
  assert.equal(freshStyle(":root{--brand-bg:#efeaff}"), ":root{--brand-bg:#efeaff}");
});

test("a template in a style is a Studio page wearing that style, with its half-width fields side by side", () => {
  const t = templateById("agency.project-inquiry") ?? TEMPLATES.find((x) => x.schema.pages[0]!.fields.some((f) => f.half))!;
  const draft = templateDraft(t, styleCssById("poster"));
  assert.equal(styleOf(draft.page!.brand), "poster");
  assert.equal(draft.page!.brand, styleCssById("poster"));
  assert.match(draft.page!.html, /<div class="fields">/);
  if (t.schema.pages.some((p) => p.fields.some((f) => f.half))) assert.match(draft.page!.html, /class="q half"/);
  // Every template takes every style.
  for (const x of TEMPLATES.slice(0, 40)) for (const th of THEMES.slice(0, 3)) assert.equal(styleOf(templateDraft(x, styleCss(th)).page!.brand), th.id, `${x.id} in ${th.id}`);
});

/** A database that records the form made and answers the brand's stylesheet. */
function fakes(kitCss: string | null = null) {
  const made: { p_draft: { page: { brand: string } }; p_brand_kit: string | null }[] = [];
  const chain = (data: unknown) => {
    const q: Record<string, unknown> = {};
    for (const k of ["select", "eq", "order"]) q[k] = () => q;
    q.maybeSingle = () => Promise.resolve({ data, error: null });
    q.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: Array.isArray(data) ? data : [], error: null }).then(res);
    return q;
  };
  const sb = { rpc: (fn: string, a: Record<string, unknown>) => (fn === "form_create" ? (made.push(a as never), Promise.resolve({ data: "f1", error: null })) : Promise.resolve({ data: "w1", error: null })) } as unknown as SupabaseClient;
  const db = { from: (table: string) => chain(table === "brand_kits" ? { studio_css: kitCss } : []) } as unknown as SupabaseClient;
  return { sb, db, made };
}

test("Use template makes the form in the style picked, the template's own, a brand or plain", async () => {
  const t = templateById("agency.project-inquiry") ?? TEMPLATES[0]!;
  const ws = "00000000-0000-4000-8000-000000000001";
  // The style picked on the website.
  let f = fakes();
  await makeFromTemplate({ sb: f.sb, db: f.db, ws, t, theme: "poster" });
  assert.equal(styleOf(f.made[0]!.p_draft.page.brand), "poster");
  assert.equal(f.made[0]!.p_brand_kit, null);
  // No pick: the template's own style, as its card shows it.
  f = fakes();
  await makeFromTemplate({ sb: f.sb, db: f.db, ws, t });
  assert.equal(styleOf(f.made[0]!.p_draft.page.brand), templateTheme(t));
  // Plain.
  f = fakes();
  await makeFromTemplate({ sb: f.sb, db: f.db, ws, t, plain: true });
  assert.equal(f.made[0]!.p_draft.page.brand, cleanPageCss(DEFAULT_BRAND_CSS));
  // A brand wins over a style.
  f = fakes(":root{--brand-primary:#123456}");
  await makeFromTemplate({ sb: f.sb, db: f.db, ws, t, kitId: "11111111-1111-4111-8111-111111111111", theme: "poster" });
  assert.equal(f.made[0]!.p_draft.page.brand, ":root{--brand-primary:#123456}");
  assert.equal(f.made[0]!.p_brand_kit, "11111111-1111-4111-8111-111111111111");
});
