// The email template gallery (docs/email-templates-plan.md): the counts the plan promises, every email passes the app's
// own design check in light and dark on ordinary and extreme brands, nothing it sets is dropped, words are finished and
// its own, and neighbors never share a layout.
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkEmailDesign } from "../src/lib/design/check.ts";
import { compileEmail, emailText, MAX_EMAIL_BYTES } from "../src/lib/design/email/compile.ts";
import { sampleBrand } from "../src/lib/design/email/gallery/brands.ts";
import { emailTemplateBySlug, EMAIL_TEMPLATES, templatesIn } from "../src/lib/design/email/gallery/catalog.ts";
import { build, layoutOf, templateDoc } from "../src/lib/design/email/gallery/kit.ts";
import { GALLERY_PHOTOS } from "../src/lib/design/email/gallery/photos.ts";
import { USE_CASES, WAVE_ONE } from "../src/lib/design/email/gallery/types.ts";
import { DARK, emailTokens } from "../src/lib/design/email/look.ts";
import { FONTS } from "../src/lib/design/fonts.ts";
import { readSystem } from "../src/lib/design/model.ts";
import { mergeGaps } from "../src/lib/workflows/merge.ts";

const words = (t: (typeof EMAIL_TEMPLATES)[number]) => `${t.subject}\n${t.alts.join("\n")}\n${t.preheader}\n${emailText(templateDoc(t))}`;

test("the counts are the plan's: 40 for any business, 6 for each of 12 industries, all 10 use cases", () => {
  assert.equal(USE_CASES.length, 10);
  assert.equal(WAVE_ONE.length, 12);
  assert.equal(EMAIL_TEMPLATES.length, 112);
  for (const u of USE_CASES) assert.equal(templatesIn({ useCase: u.id, industry: "general" }).length, 4, u.id);
  for (const i of WAVE_ONE) assert.equal(templatesIn({ industry: i }).length, 6, i);
  const totals = Object.fromEntries(USE_CASES.map((u) => [u.id, templatesIn({ useCase: u.id }).length]));
  assert.deepEqual(totals, { newsletters: 12, welcome: 11, "follow-up": 16, launches: 14, offers: 11, orders: 7, bookings: 9, events: 10, thanks: 11, "win-back": 11 });
});

test("slugs, names and subjects are its own", () => {
  for (const pick of [(t: (typeof EMAIL_TEMPLATES)[number]) => t.slug, (t: (typeof EMAIL_TEMPLATES)[number]) => t.subject]) {
    const seen = new Set<string>();
    for (const t of EMAIL_TEMPLATES) assert.ok(!seen.has(pick(t)) && seen.add(pick(t)), pick(t));
  }
  for (const t of EMAIL_TEMPLATES) {
    assert.match(t.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.equal(emailTemplateBySlug(t.slug), t);
    assert.equal(new Set([t.subject, ...t.alts]).size, 3, t.slug);
    for (const s of [t.subject, ...t.alts]) assert.ok(s.length <= 60, `${t.slug}: "${s}" is too long for an inbox`);
    for (const [k, v] of Object.entries({ preheader: t.preheader, blurb: t.blurb, when: t.when, tip: t.tip })) assert.ok(v.trim(), `${t.slug} ${k}`);
  }
});

test("each email passes the design check in its own sample brand, and nothing it sets is dropped", () => {
  for (const t of EMAIL_TEMPLATES) {
    const tokens = emailTokens(sampleBrand(t).tokens);
    const { doc, dropped } = build(t);
    assert.deepEqual(dropped, [], t.slug);
    assert.deepEqual(checkEmailDesign(readSystem({}, tokens), doc, tokens).map((n) => n.text), [], t.slug);
    const r = compileEmail(readSystem({}, tokens), doc, { tokens, brandName: "Sample" });
    assert.deepEqual(r.notes, [], t.slug);
    assert.ok(r.size < MAX_EMAIL_BYTES, t.slug);
    assert.match(r.html, /\{\{unsubscribe_url\}\}/, t.slug);
  }
});

test("colors are always the brand's: no hex outside the dark set", () => {
  const ok = new Set<string>(Object.values(DARK));
  for (const t of EMAIL_TEMPLATES) for (const m of JSON.stringify(templateDoc(t).styles).matchAll(/#[0-9a-f]{3,8}\b/gi)) assert.ok(ok.has(m[0]), `${t.slug} ${m[0]}`);
});

test("it stays readable in brands with a near-black, a pale and a vivid button", () => {
  const base = { text: "#1a1a1a", muted: "#5c5c5c", background: "#ffffff", inputBg: "#ffffff", border: "#dddddd" };
  const brands = [
    { ...base, accent: "#111111", buttonBg: "#111111", buttonText: "#ffffff" },
    { ...base, accent: "#6b5a00", buttonBg: "#ffe45c", buttonText: "#1a1a1a" },
    { ...base, accent: "#c01048", buttonBg: "#c01048", buttonText: "#ffffff" },
  ];
  for (const b of brands) {
    const tokens = emailTokens(b);
    for (const t of EMAIL_TEMPLATES) assert.deepEqual(checkEmailDesign(readSystem({}, tokens), templateDoc(t), tokens).map((n) => n.text), [], `${t.slug} on ${b.buttonBg}`);
  }
});

test("both fonts of every sample brand are ones the app offers", () => {
  const offered = new Set(FONTS.map((f) => f.name));
  for (const t of EMAIL_TEMPLATES) {
    const { name, tokens } = sampleBrand(t);
    for (const font of [tokens.font, tokens.headingFont]) {
      const first = String(font).split(",")[0].replace(/["']/g, "").trim();
      assert.ok(offered.has(first), `${name}: ${first}`);
    }
  }
});

test("a brand with no logo shows its name, in dark mode too", () => {
  for (const t of EMAIL_TEMPLATES) {
    const doc = templateDoc(t);
    const logo = doc.sections.flatMap((s) => s.columns.flatMap((c) => c.blocks)).find((b) => b.type === "logo");
    assert.ok(logo, t.slug);
    assert.ok(doc.styles?.[logo.id]?.image?.["base:dark"]?.color, t.slug);
  }
});

test("words are finished: no blanks, no filler, every merge tag has a fallback, no banned phrases", () => {
  for (const t of EMAIL_TEMPLATES) {
    const w = words(t);
    assert.doesNotMatch(w, /\[[^\]]*\]|lorem|xxx|TBD|your company|example\.com/i, t.slug);
    assert.deepEqual(mergeGaps(w).filter((g) => !/unsubscribe_url|company_address/.test(g)), [], t.slug);
    assert.doesNotMatch(w, /\b(delve|unlock|leverage|seamless|robust|game-changer|supercharge|quietly|obviously|simply|furthermore|moreover)\b|let's dive in|great question|!!/i, t.slug);
    assert.doesNotMatch(w, /[\u2013\u2014]/, `${t.slug} has a dash to rewrite`);
    // A button's words say what happens.
    assert.doesNotMatch(w, /^(click here|submit|learn more)/im, t.slug);
  }
});

test("a weekday and its date agree (the samples are set in 2027)", () => {
  const re = /(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),? (January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2})/g;
  for (const t of EMAIL_TEMPLATES)
    for (const [all, day, month, n] of words(t).matchAll(re)) {
      const real = new Date(`${month} ${n}, 2027 12:00 UTC`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
      assert.equal(day, real, `${t.slug}: ${all}`);
    }
});

test("health, legal and giving emails keep to their rules", () => {
  for (const t of templatesIn({ industry: "healthcare" })) assert.doesNotMatch(words(t), /\b(diabet|cancer|depress|anxiety|asthma|diagnos|prescri|medication|treatment|surgery|therapy)/i, t.slug);
  for (const t of templatesIn({ industry: "legal" })) assert.doesNotMatch(words(t), /\b(guarantee|we will win|win your case|certain to|best lawyers?)/i, t.slug);
  for (const t of templatesIn({ industry: "nonprofit" })) assert.doesNotMatch(words(t), /\b(tax|deductible|501)/i, t.slug);
});

test("no two emails are the same words again", () => {
  const runs = EMAIL_TEMPLATES.map((t) => {
    const w = emailText(templateDoc(t)).toLowerCase().replace(/https?:\S*|\{\{[^}]*\}\}/g, " ").match(/[a-z0-9']+/g) ?? [];
    return new Set(w.slice(0, -3).map((_, i) => w.slice(i, i + 4).join(" ")));
  });
  for (let a = 0; a < runs.length; a++)
    for (let b = a + 1; b < runs.length; b++) {
      const same = [...runs[a]!].filter((x) => runs[b]!.has(x)).length / Math.min(runs[a]!.size, runs[b]!.size);
      assert.ok(same < 0.1, `${EMAIL_TEMPLATES[a]!.slug} and ${EMAIL_TEMPLATES[b]!.slug} share ${Math.round(same * 100)}%`);
    }
});

test("neighbors in a use case or an industry never share a layout", () => {
  for (const list of [...USE_CASES.map((u) => templatesIn({ useCase: u.id })), ...[...WAVE_ONE, "general" as const].map((i) => templatesIn({ industry: i }))])
    list.slice(1).forEach((t, i) => assert.notEqual(layoutOf(t), layoutOf(list[i]!), `${list[i]!.slug} then ${t.slug}`));
});

test("photos are on the list, with words for what they show", () => {
  for (const t of EMAIL_TEMPLATES)
    for (const b of templateDoc(t).sections.flatMap((s) => s.columns.flatMap((c) => c.blocks)))
      if (b.type === "image") {
        const p = Object.entries(GALLERY_PHOTOS).find(([name]) => b.src.includes(`/${name}-`));
        assert.ok(p, `${t.slug} ${b.src}`);
        assert.equal(b.alt, p[1].alt);
      }
});
