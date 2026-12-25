// Build it in your brand (docs/signup.md). They prove: only a template's own address counts, the website comes along
// clean, and a brand that was only just read dresses a form in its colors, fonts and button with readable words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { brandStart } from "../src/lib/brandStart.ts";
import { contrast } from "../src/lib/forms/brand.ts";
import { kitCss, tokensStudioCss } from "../src/lib/studio/kitCss.ts";
import { checkForm } from "../src/lib/forms/schema.ts";
import { templateById } from "../src/lib/forms/gallery/catalog.ts";
import { templateDraft } from "../src/lib/studio/templatePage.ts";
import { RECIPES } from "../src/lib/workflows/recipes/index.ts";

test("each kind of template address is a start, with its website cleaned", () => {
  assert.deepEqual(brandStart("/emails/automations/new?use=demo-committee&style=own&site=https://www.Acme.com/about"), { kind: "workflow", site: "acme.com", path: "/emails/automations/new?use=demo-committee&style=own&site=https://www.Acme.com/about" });
  assert.equal(brandStart("/templates/forms/saas-demo-request?theme=own&site=acme.co.uk")?.site, "acme.co.uk");
  assert.equal(brandStart("/templates/emails/audit-ready/")?.kind, "email");
  assert.equal(brandStart("/templates/emails/audit-ready")?.site, "");
  for (const r of RECIPES) assert.equal(brandStart(`/emails/automations/new?use=${r.key}`)?.kind, "workflow", r.key);
});

test("other addresses are not, and a bad website is left out", () => {
  for (const a of ["", "/", "/forms", "/templates", "/templates/forms", "/templates/forms/a/b", "/templates/other/x", "/emails/automations/new", "/emails/automations/new?template=blank", "/emails/automations/new?use=../x", "//evil.com/templates/forms/x", "https://evil.com/templates/forms/x"]) assert.equal(brandStart(a), null, a);
  for (const s of ["javascript:alert(1)", "localhost", "a b", "<b>.com", "10.0.0.1"]) assert.equal(brandStart(`/templates/forms/x?site=${encodeURIComponent(s)}`)?.site, "", s);
});

const varsOf = (css: string) => Object.fromEntries([.../:root\{([^}]*)\}/.exec(css)![1]!.matchAll(/(--[\w-]+):([^;]+)/g)].map((m) => [m[1], m[2]])) as Record<string, string>;

test("a brand just read dresses the form: the Studio's own sheet first, then the read colors, else plain", () => {
  assert.equal(kitCss({ studio_css: ".own{}", tokens: { accent: "#ff0000" } }), ".own{}");
  assert.equal(kitCss({ studio_css: null, tokens: {} }), "");
  assert.equal(kitCss(null), "");
  const v = varsOf(kitCss({ tokens: { font: "Poppins, sans-serif", accent: "#7a2e1f", buttonBg: "#7a2e1f", buttonText: "#ffffff", radius: 4, buttonRadius: 0 } }));
  assert.equal(v["--brand-primary"], "#7a2e1f");
  assert.equal(v["--brand-font"], "Poppins, sans-serif");
  assert.equal(v["--brand-radius"], "4px");
  assert.equal(v["--brand-btn-radius"], "0px");
});

test("every word reads on what it sits on, whatever the brand's colors are", () => {
  for (const t of [
    { background: "#000000", text: "#ffffff", muted: "#333333", accent: "#ffff00", buttonBg: "#ffff00", buttonText: "#ffffff", inputBg: "#111111" },
    { background: "#ffffff", text: "#eeeeee", muted: "#dddddd", accent: "#aaff00", buttonBg: "#ffffff", buttonText: "#ffffff" },
    { background: "#fff8e7", text: "#ffcc00", accent: "#ffcc00", buttonBg: "#ffcc00", buttonText: "#ffee00" },
    { accent: "</style><script>", font: "x;}body{display:none", buttonBg: "red;}" },
  ]) {
    const css = tokensStudioCss(t);
    const v = varsOf(css);
    for (const on of ["--brand-bg", "--brand-field", "--brand-soft"]) for (const k of ["--brand-text", "--brand-muted"]) assert.ok(contrast(v[k]!, v[on]!) >= 4.5, `${k} on ${on}: ${v[k]} ${v[on]}`);
    assert.ok(contrast(v["--brand-on-primary"]!, v["--brand-primary"]!) >= 4.5, `button ${v["--brand-on-primary"]} on ${v["--brand-primary"]}`);
    assert.ok(!/<|display:none\b.*body/.test(v["--brand-font"]!) && !css.includes("<script"));
  }
});

test("a real form in a brand just read passes the form checks", () => {
  for (const r of RECIPES) for (const id of [r.form, r.linked]) if (id) {
    const res = checkForm(templateDraft(templateById(id)!, tokensStudioCss({ accent: "#1d4ed8", buttonBg: "#1d4ed8", buttonText: "#ffffff", font: "Georgia, serif" })));
    assert.ok(!("errors" in res), `${id}: ${"errors" in res ? res.errors[0] : ""}`);
  }
});
