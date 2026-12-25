// The website's form styles as Studio stylesheets (src/lib/studio/styleCss.ts): every style survives the page's CSS
// cleaner whole and is known again from its first line, a template used in a style is made in that style (or the
// template's own, a brand or plain), and half-width fields share a row as on the website.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { templateById, templateTheme, TEMPLATES } from "../src/lib/forms/gallery/catalog.ts";
import { makeFromTemplate } from "../src/lib/forms/gallery/make.ts";
import { THEMES } from "../src/lib/forms/gallery/themes.ts";
import { DEFAULT_BRAND_CSS } from "../src/lib/studio/brandDefault.ts";
import { guardPage } from "../src/lib/studio/guard.ts";
import { cleanPageCss } from "../src/lib/studio/page.ts";
import { LOOKS } from "../src/lib/studio/looks.ts";
import { freshStyle, STYLE_ART, styleColors, styleCss, styleCssBefore, styleCssById, styleCssThen, styleName, styleOf } from "../src/lib/studio/styleCss.ts";
import { templateDraft } from "../src/lib/studio/templatePage.ts";

test("every style is a stylesheet the cleaner keeps whole, known again by its first line", () => {
  assert.equal(THEMES.length, 108);
  assert.deepEqual(Object.keys(LOOKS).sort(), THEMES.map((th) => th.id).sort(), "every style has its look, and no look is left over");
  for (const th of THEMES) {
    const css = styleCss(th);
    assert.equal(cleanPageCss(css), css, `${th.id} loses nothing to the cleaner`);
    assert.equal(styleOf(css), th.id);
    assert.equal(styleOf(cleanPageCss(css)), th.id);
    assert.match(css, /^@import url\("https:\/\/fonts\.googleapis\.com\//m, `${th.id} loads its fonts`);
    // Its colors as its forms wear them: readable at the source (src/lib/studio/readable.ts).
    assert.ok(css.includes(`--brand-primary:${styleColors(th).accent}`) && css.includes(`--brand-field:${th.field}`), `${th.id} sets its colors`);
    // A form is only the form: plain white behind it, with no page color, stage, pattern, drawing, card or shadow. Color
    // and pattern belong to its fields, choices and button.
    assert.ok(css.includes("--brand-bg:#ffffff") && css.includes("--brand-surface:#ffffff"), `${th.id} has nothing behind the form`);
    assert.ok(!/url\(/.test(css.replace(/^@import[^\n]*$/m, "")), `${th.id} has no image`);
    assert.ok(!/(^|[\s,{}])(\.page|\.page\.page|\.page \.form-card)(::before|::after)?\{[^}]*(background|box-shadow|::)/.test(LOOKS[th.id]!), `${th.id} puts nothing behind the form`);
    assert.ok(!/var\(--brand-[234]\)/.test(LOOKS[th.id]!) || (th.more?.length ?? 0) >= Math.max(...[...LOOKS[th.id]!.matchAll(/var\(--brand-([234])\)/g)].map((m) => Number(m[1]))) - 1, `${th.id} sets every extra color its look uses`);
    assert.match(css, /\.page\.page\{[^}]*background:var\(--brand-bg\)/, `${th.id} colors the whole page`);
    assert.match(css, /\.page \.form-card\{[^}]*padding:0;background:transparent;border:0;border-radius:0;box-shadow:none/, `${th.id} has no card inside the page`);
    assert.ok(!/(:root|\.page(\.page)?|\.form-card)\{[^}]*color-scheme:dark/.test(css), `${th.id} is dark words on white`);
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
  const now = styleCssBefore("lilac")!;
  // As saved then: a dotted page with the form in a card, a drawing, a full page color, dark, and no color at all.
  const dotted = now.replace("--brand-bg:#ffffff", "--brand-bg:#efeaff").replace("background:var(--brand-bg);padding", "background-color:var(--brand-bg);background-image:radial-gradient(circle,#ddd3ff 1.2px,transparent 1.2px);padding");
  assert.notEqual(dotted, now);
  assert.equal(freshStyle(dotted), now);
  assert.equal(freshStyle(`${styleCssBefore("studio")}\n.page .form-card::before{background:url(${STYLE_ART}/studio.svg)}`), styleCssBefore("studio"));
  for (const [id, was] of [["midnight", "#0f1630"], ["grove", "#f7f2e7"], ["noir", "#0e0e0e"], ["terminal", "transparent"]] as const)
    assert.equal(freshStyle(styleCssBefore(id)!.replace("--brand-bg:#ffffff", `--brand-bg:${was}`)), styleCssBefore(id), id);
  // Visitors get it too, on forms published back then, and the form's own CSS (its Design changes) stays.
  const out = guardPage({ html: "", css: ":root{--brand-bg:#123456}", brand: dotted });
  assert.ok(!/radial-gradient|#efeaff;/.test(out.brand) && out.css.includes("--brand-bg:#123456"));
  // Today's styles, the ones before them, a color a team wrote in, and a brand's own stylesheet are left as they are.
  for (const th of THEMES) assert.equal(freshStyle(styleCss(th)), styleCss(th), th.id);
  for (const th of THEMES) if (styleCssBefore(th.id)) assert.equal(freshStyle(styleCssBefore(th.id)!), styleCssBefore(th.id), th.id);
  const own = now.replace("--brand-bg:#ffffff", "--brand-bg:#ffeedd");
  assert.equal(freshStyle(own), own);
  assert.equal(freshStyle(":root{--brand-bg:#efeaff}"), ":root{--brand-bg:#efeaff}");
});

test("the 18 styles before these are kept as they were, for forms that name a style and hold no stylesheet", () => {
  const old = THEMES.map((th) => th.id).filter((id) => styleCssBefore(id)).sort();
  assert.equal(old.length, 18);
  // The very bytes forms were made with. This number never changes: a different one means live forms changed their look.
  const print = createHash("sha256").update(old.map((id) => styleCssBefore(id)).join("\n")).digest("hex");
  assert.equal(print, "4aa3b4d2c4111d641e2d8408483bfdfd67dc4f6ee02e63e4442382c9fd47fe4e");
  for (const id of old) assert.equal(styleCssThen(id), styleCssBefore(id));
  assert.equal(styleCssBefore("bauhaus"), null);
  assert.equal(styleCssThen("bauhaus"), styleCssById("bauhaus"), "a style with no before is as it is now");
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

test("Use template makes the form in the style selected, the template's own, a brand or plain", async () => {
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
