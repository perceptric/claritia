// Tia writes emails (docs/email-studio-plan.md Part 8): the outline Tia fills in is checked, every part draws in the
// brand with dark rules and passes the design check, photos exist and say what they show, and Claritia's calm look
// stands in when there's no brand.
import assert from "node:assert/strict";
import { test } from "node:test";
import { blankEmail, composeEmail, dayIn, PART_KINDS, photoList, readComposeSpec, type ComposePart } from "../src/lib/design/email/compose.ts";
import { EMAIL_PHOTOS, emailPhotoUrl } from "../src/lib/design/email/photos.ts";
import { EMAIL_LOOK, emailTokens, washes, lightness } from "../src/lib/design/email/look.ts";
import { compileEmail } from "../src/lib/design/email/compile.ts";
import { checkEmailDesign } from "../src/lib/design/check.ts";
import { readSystem } from "../src/lib/design/model.ts";
import { DEFAULT_TOKENS } from "../src/lib/forms/brand.ts";
import type { EmailDoc } from "../src/lib/design/email/doc.ts";
import { EMAIL_TEMPLATES } from "../src/lib/design/email/gallery/catalog.ts";
import { templateDoc } from "../src/lib/design/email/gallery/kit.ts";
import { PHOTO_SHAPES } from "../src/lib/design/email/gallery/photos.ts";
import { sampleEmail } from "./fixtures/emailSample.ts";

const blocks = (d: EmailDoc) => d.sections.flatMap((s) => s.columns.flatMap((c) => c.blocks));
const tokens = emailTokens({});
const system = readSystem({}, tokens);

/** One of each part, as Tia might write them, in two emails (a hero only goes in once). */
const EVERY: ComposePart[] = [
  { kind: "photo", photo: "yoga-class" },
  { kind: "hero", eyebrow: "This year", title: "Our year, in short", lead: "Thank you for being part of it." },
  { kind: "text", heading: "What changed", paragraphs: ["We opened on Sundays.", "And we added two evening classes."], link: "View the timetable" },
  { kind: "list", heading: "Coming up", items: ["Beginners' week", "A new teacher", "Summer hours"] },
  { kind: "stats", items: [{ number: "1,240", label: "Classes" }, { number: "38", label: "New faces" }, { number: "4.9", label: "Rating" }] },
  { kind: "cards", heading: "Select a class", items: [{ title: "Morning flow", text: "Every weekday, 7 AM.", link: "Book" }, { title: "Slow evening", text: "Tuesdays and Thursdays." }] },
  { kind: "quote", text: "The best hour of my week.", cite: "Ana, member since 2022" },
  { kind: "event", title: "Open studio", when: "Saturday, June 7, 10 AM", where: "12 Mill Lane", button: "Save my spot" },
  { kind: "split", photo: "yoga-sunset", title: "Class by the sea", text: "Bring a towel.", link: "View the dates", flip: true },
  { kind: "photos", photos: ["house-living", "coffee-board"] },
  { kind: "band", title: "Your first class is free", text: "Bring a friend, too." },
  { kind: "sign", text: "See you on the mat.", name: "Sam Rivera", title: "Founder" },
];
const MORE: ComposePart[] = [
  { kind: "hero", look: "huge", title: "20% off", lead: "Every class pack, this week.", button: "Select a pack", note: "Ends Sunday" },
  { kind: "photo", photo: "gym-class" },
  { kind: "rows", heading: "Class packs", items: [{ title: "Five classes", text: "Use them any time.", right: "$60", was: "$75" }, { title: "Ten classes", text: "Share them with a friend.", right: "$110" }] },
  { kind: "steps", heading: "How it works", items: [{ title: "Select a pack", text: "Any size." }, { title: "Come along", text: "Mats are here." }] },
  { kind: "number", number: "41", text: "people came to the first class." },
  { kind: "receipt", heading: "Your pack", items: [{ label: "Ten classes", amount: "$110" }], total: { label: "Total", amount: "$110" } },
  { kind: "chart", heading: "Busiest days", items: [{ label: "Monday", value: "42%" }, { label: "Friday", value: "12%" }] },
  { kind: "note", title: "Sore already?", text: "Come to Stretch on Sunday.", link: "See Stretch" },
  { kind: "code", code: "MAT20", text: "At checkout, until Sunday." },
  { kind: "answers", heading: "Coming back?", items: ["Yes", "Not yet"] },
  { kind: "link", label: "See every class" },
  { kind: "button", label: "Get my pack", note: "Packs never run out." },
  { kind: "stats", color: true, items: [{ number: "9", label: "teachers" }, { number: "31", label: "classes a week" }] },
];

test("every part draws in the brand, with dark rules, and the design check finds nothing", () => {
  for (const parts of [EVERY, MORE]) {
    const spec = readComposeSpec({ preheader: "Our year", parts });
    assert.ok(!("error" in spec), JSON.stringify(spec));
    assert.equal(spec.parts.length, parts.length);
  }
  const kinds = new Set([...EVERY, ...MORE].map((p) => p.kind));
  for (const k of PART_KINDS) assert.ok(kinds.has(k), `${k} is covered`);
  for (const tk of [tokens, DEFAULT_TOKENS]) {
    for (const parts of [EVERY, MORE, [{ kind: "hero", look: "center", title: "Talk soon" }, { kind: "event", title: "A call", when: "Next week", where: "", button: "Book" }], [{ kind: "text", paragraphs: ["Hello."] }]] as ComposePart[][]) {
      const doc = composeEmail({ preheader: "", parts });
      assert.deepEqual(checkEmailDesign(readSystem({}, tk), doc, tk).map((n) => n.text), [], parts.map((p) => p.kind).join(","));
      const html = compileEmail(readSystem({}, tk), doc, { tokens: tk }).html;
      assert.match(html, /prefers-color-scheme:dark/);
    }
  }
});

test("the header and footer are always there; a blank email has only those", () => {
  assert.deepEqual(blocks(blankEmail()).map((b) => b.type), ["logo", "footer"]);
  const b = blocks(sampleEmail());
  assert.equal(b[0]!.type, "logo");
  assert.equal(b.at(-1)!.type, "footer");
});

test("the outline is checked: kinds, required words, photos that fit their spot, one hero up top, at most two main buttons, 14 parts", () => {
  const err = (x: unknown) => ("error" in (readComposeSpec(x) as object) ? (readComposeSpec(x) as { error: string }).error : "");
  assert.match(err({ parts: [] }), /at least one/);
  assert.match(err({ parts: [{ kind: "banner" }] }), /kind is one of/);
  assert.match(err({ parts: [{ kind: "hero" }] }), /needs a title/);
  assert.match(err({ parts: [{ kind: "photo", photo: "beach" }] }), /no photo "beach"/);
  assert.match(err({ parts: [{ kind: "photo", photo: "yoga-class" }, { kind: "photo", photo: "yoga-class" }] }), /already in this email/);
  assert.match(err({ parts: ["yoga-class", "field-sunflowers", "gym-class"].map((photo) => ({ kind: "photo", photo })) }), /two wide photos/);
  assert.match(err({ parts: [{ kind: "photo", photo: "apple-books" }] }), /fits only split/);
  assert.match(err({ parts: [{ kind: "split", photo: "yoga-class", title: "t", text: "x" }] }), /beside/);
  assert.match(err({ parts: [{ kind: "photos", photos: ["yoga-class", "house-living"] }] }), /pair/);
  assert.match(err({ parts: [{ kind: "text", paragraphs: ["x"] }, { kind: "hero", title: "t" }] }), /hero goes first/);
  assert.match(err({ parts: [{ kind: "hero", title: "t" }, { kind: "hero", title: "u" }] }), /one hero/);
  assert.match(err({ parts: [{ kind: "hero", look: "huge", title: "A long title here" }] }), /10 characters/);
  assert.match(err({ parts: [{ kind: "chart", heading: "h", items: [{ label: "a", value: "many" }, { label: "b", value: "2" }] }] }), /is a number/);
  assert.match(err({ parts: [{ kind: "stats", items: [{ number: "1", label: "x" }] }] }), /2 to 4/);
  assert.match(err({ parts: [{ kind: "button", label: "a" }, { kind: "band", title: "t", text: "x", button: "b" }, { kind: "event", title: "e", when: "w", where: "", button: "c" }] }), /one or two main buttons/);
  assert.match(err({ parts: Array.from({ length: 15 }, () => ({ kind: "text", paragraphs: ["x"] })) }), /14 parts/);
  const long = readComposeSpec({ parts: [{ kind: "hero", title: "x".repeat(500) }] });
  assert.ok(!("error" in long) && (long.parts[0] as { title: string }).title.length === 120, "long words are cut to size");
});

test("words go in as words: markup is shown, never run; merge tags stay", () => {
  const doc = composeEmail({ preheader: "", parts: [{ kind: "text", paragraphs: ["Hi {{first_name|there}}, <img src=x onerror=alert(1)> & more"] }] });
  const html = compileEmail(system, doc, { tokens }).html;
  assert.ok(!/<img src=x/.test(html) && html.includes("&lt;img"));
  assert.match(JSON.stringify(doc), /\{\{first_name\|there\}\}/);
});

test("photos: each file is on the website over https, with alt text", () => {
  for (const [id, p] of Object.entries(EMAIL_PHOTOS)) {
    assert.match(id, /^[a-z-]+$/, id);
    assert.match(emailPhotoUrl(p), /^https:\/\/tryclaritia\.com\/assets\/email-photos\/[a-z0-9-]+\.jpg$/);
    assert.ok(p.alt.trim(), `${id} has alt text`);
    const img = blocks(composeEmail({ preheader: "", parts: [{ kind: "photo", photo: id }] })).find((b) => b.type === "image") as { src: string; alt: string };
    assert.equal(img.src, emailPhotoUrl(p));
    assert.equal(img.alt, p.alt);
  }
});

test("no brand yet: Claritia's calm look, with readable colors", () => {
  assert.equal(tokens.accent, EMAIL_LOOK.accent);
  assert.equal(tokens.buttonBg, EMAIL_LOOK.buttonBg);
  assert.equal(emailTokens({ accent: "#d73e33" }).accent, "#d73e33", "a kit with a look keeps it");
  assert.equal(emailTokens(null).accent, EMAIL_LOOK.accent);
});

test("washes: a black button turns light in dark mode, and a dark accent is lifted", () => {
  const w = washes({ accent: "#0a1a4a", text: "#171717", background: "#ffffff", buttonBg: "#111111", buttonText: "#ffffff" });
  assert.ok(lightness(w.buttonBgDark) > 0.5, "the dark-mode button is light");
  assert.ok(lightness(w.buttonTextDark) < 0.05, "with dark words");
  assert.ok(lightness(w.accentDark) > lightness("#0a1a4a"), "the accent is lifted");
  assert.ok(lightness(w.tint) > 0.8, "the tint is a soft wash");
  assert.equal(washes({ accent: "#d73e33", buttonBg: "#d73e33", buttonText: "#ffffff" }).buttonBgDark, "#d73e33", "a colored button stays");
});

test("the logo slot shows only in previews", () => {
  const doc = sampleEmail();
  assert.match(compileEmail(system, doc, { tokens, logoSlot: true }).html, /Your logo/);
  assert.doesNotMatch(compileEmail(system, doc, { tokens }).html, /Your logo/);
});

test("in dark mode the cell behind a link button takes its dark fill, so no light edge shows", () => {
  const html = compileEmail(system, sampleEmail(), { tokens }).html;
  const cells = [...html.matchAll(/class="(c[a-z0-9]+-button-cell)"/g)].map((m) => m[1]!);
  assert.ok(cells.length >= 1, "each button's cell has a class");
  for (const c of cells) assert.match(html, new RegExp(`\\.${c}\\{background-color:#[0-9a-f]{6} !important\\}`));
});

test("the photo spots Tia is told about are the ones each photo is saved in", () => {
  const used: Record<string, Set<string>> = {};
  for (const t of EMAIL_TEMPLATES) for (const b of blocks(templateDoc(t))) if (b.type === "image") {
    const m = /email-photos\/(.+)-(photo|wide|square|tall)\.jpg$/.exec(b.src)!;
    (used[m[1]!] ??= new Set()).add(m[2]!);
  }
  assert.deepEqual(Object.fromEntries(Object.entries(PHOTO_SHAPES).map(([k, v]) => [k, [...v].sort()])), Object.fromEntries(Object.keys(PHOTO_SHAPES).map((k) => [k, [...(used[k] ?? [])].sort()])));
  assert.match(photoList(), /^apple-books \(beside\): /m);
  assert.match(photoList(), /^yoga-class: /m);
});

test("the calendar page shows the day in when, and only a real one", () => {
  assert.deepEqual(dayIn("Saturday, June 7, 10 am"), { month: "Jun", day: "7" });
  assert.deepEqual(dayIn("7th of September 2027"), { month: "Sep", day: "7" });
  assert.deepEqual(dayIn("Sept. 12 at 6"), { month: "Sep", day: "12" });
  for (const w of ["Next week", "June 2027", "Every Thursday, 7 pm", "[date], 7 pm", "Maybe 7 people"]) assert.equal(dayIn(w), null, w);
});

test("a panel has room around it, narrower on a phone, and its corners are the brand's", () => {
  const doc = composeEmail({ preheader: "", parts: [{ kind: "note", title: "One thing", text: "Bring a coat." }] });
  const html = compileEmail(system, doc, { tokens: { ...tokens, radius: 12 } }).html;
  assert.match(html, /padding:12px 40px 30px 40px;"><table role="presentation"[^>]*border-collapse:separate"><tr><td[^>]*border-top-left-radius:12px/);
  assert.match(html, /-section-in\{padding:12px 24px 30px 24px !important\}/);
});
