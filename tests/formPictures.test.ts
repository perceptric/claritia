// Forms show no pictures (docs/diverse-forms-plan.md, Part 1): only the brand's logo. A page, a saved form, a template
// and an import that carry one lose the picture and keep everything else.
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkForm, emptyForm } from "../src/lib/forms/schema.ts";
import { TEMPLATES } from "../src/lib/forms/gallery/catalog.ts";
import { DEFAULT_BRAND_CSS } from "../src/lib/studio/brandDefault.ts";
import { bothIf } from "../src/lib/studio/one.ts";
import { BLOCKS, cleanPage } from "../src/lib/studio/page.ts";
import { QGROUPS } from "../src/lib/studio/builder.ts";
import { CHAT_RULES } from "../src/lib/studio/prompts.ts";
import { holds } from "../src/lib/studio/runtime.ts";
import { templateDraft } from "../src/lib/studio/templatePage.ts";

const PHOTO = "https://abc.supabase.co/storage/v1/object/public/assets/a/b.jpg";

test("the page cleaner drops a photo with its settings and keeps the screen", () => {
  const html = cleanPage(`<div class="page"><section data-cl-cover data-cl-media="${PHOTO}" data-cl-layout="left" data-cl-focus="40,30" data-cl-sizes="640,1280" data-cl-alt="A team"><h1>Hi</h1><button data-cl-start>Start</button></section><img src="${PHOTO}" alt="x"></div>`).html;
  assert.doesNotMatch(html, /abc\.supabase|data-cl-(media|layout|focus|sizes|alt)|<img/);
  assert.match(html, /<section data-cl-cover><h1>Hi<\/h1><button data-cl-start type="button">Start<\/button><\/section>/);
});

test("picture cards keep their question and options as a list; an image block goes", () => {
  const p = cleanPage(`<form><div data-cl-field="pictures" data-cl-name="style" data-cl-label="Style" data-cl-required data-cl-options="a::Bold|b::Calm" data-cl-images="${PHOTO}|"></div><div data-cl-field="image" data-cl-name="pic" data-cl-src="${PHOTO}"></div></form>`);
  assert.doesNotMatch(p.html, /data-cl-images|"pictures"|"image"/);
  assert.deepEqual(p.questions.map((q) => [q.name, q.block?.type, q.required, q.block?.options?.map((o) => o.value)]), [["style", "list", true, ["a", "b"]]]);
});

test("a saved form with pictures passes the check without them", () => {
  const email = { id: "e1", key: "email", type: "email", label: "Email", required: true };
  const r = checkForm({
    ...emptyForm(),
    layout: { labels: "above", width: "narrow", side: { image: PHOTO }, cover: { title: "Hi", photo: { url: PHOTO, alt: "x", layout: "left" } } },
    steps: [{ id: "s1", image: PHOTO, photo: { url: PHOTO, alt: "x", layout: "top" }, fields: [email, { id: "i1", key: "c.i1", type: "image", label: "", required: false, content: { src: PHOTO } }] }],
  });
  assert.ok("form" in r, "errors" in r ? r.errors.join(" ") : "");
  assert.doesNotMatch(JSON.stringify(r.form), /supabase/);
  assert.deepEqual(r.form.steps[0]!.fields.map((f) => f.id), ["e1"]);
  assert.equal(r.form.layout.cover?.title, "Hi");
});

test("no template shows a picture besides the logo, and a welcome screen has its own words", () => {
  for (const t of TEMPLATES) {
    const html = templateDraft(t, DEFAULT_BRAND_CSS).page!.html;
    for (const img of html.match(/<img[^>]*>/g) ?? []) assert.match(img, /data-cl-logo/, t.id);
    assert.doesNotMatch(html, /form-photos|data-cl-media|data-cl-images/, t.id);
    assert.equal(html.includes("data-cl-cover"), !!t.schema.cover, t.id);
  }
});

test("nothing offers a picture: not the Add list, not the blocks, and Tia is told so", () => {
  const offered = QGROUPS.flatMap(([, xs]) => xs.map(([t]) => t as string));
  for (const t of ["picture", "pictures"]) assert.ok(!offered.includes(t), t);
  for (const t of ["image", "pictures"]) assert.ok(!(BLOCKS as readonly string[]).includes(t), t);
  // Visitors still send photos in, and a video still plays.
  for (const t of ["file", "image", "camera", "crop", "video"]) assert.ok(offered.includes(t), t);
  assert.match(CHAT_RULES, /A form shows no pictures besides the logo/);
});

test("one question at a time: a question's show-if joins its page's, every way each holds", () => {
  assert.equal(bothIf(null, "a == 'x'"), "a == 'x'");
  assert.equal(bothIf("a == 'x'", null), "a == 'x'");
  const e = bothIf("a == 'x' or a == 'y'", "b == '1' or c == '2'")!;
  for (const a of ["x", "y", "z"]) for (const b of ["1", "0"]) for (const c of ["2", "0"]) {
    const v = { a, b, c };
    assert.equal(holds(e, v), (a === "x" || a === "y") && (b === "1" || c === "2"), JSON.stringify(v));
  }
});
