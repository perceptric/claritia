// Landing pages' pure parts (docs/conversion-layout-plan.md Part 5): blocks are cleaned before every save (readDoc),
// checked before a page goes live (checkDoc), Tia's answers keep what Tia didn't change and only pick the team's own
// forms and meetings (readAnswer), and a visitor's hash is the same all day and differs by page and day.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_BLOCKS,
  POINT_COUNT,
  SHORT_MAX,
  blankDoc,
  checkDoc,
  cleanLink,
  cleanSlug,
  cleanUrl,
  copyBlock,
  moveBlock,
  newBlock,
  readBlock,
  readDoc,
  slugProblem,
  type Block,
} from "../src/lib/pages/blocks.ts";
import { PAGE_SCHEMA, changeMessage, readAnswer, writeMessage, type TiaContext } from "../src/lib/pages/tia.ts";
import { dayOf, isPrefetch, visitorHash } from "../src/lib/pages/visit.ts";

const FORM = "0b9e2a4c-1d2f-4a5b-9c8d-7e6f5a4b3c2d";
const OTHER_FORM = "1c8f3b5d-2e3a-4b6c-8d9e-0f1a2b3c4d5e";
const MEETING = "2d7a4c6e-3f4b-4c7d-9e0f-1a2b3c4d5e6f";
const CTX: TiaContext = { team: "Lee Studio", forms: [{ id: FORM, name: "Free class" }], meetings: [{ id: MEETING, name: "Intro call" }] };
const OVER = 10;

test("readDoc keeps the blocks it knows and drops the rest", () => {
  const doc = readDoc({ blocks: [{ type: "hero", id: "a1", heading: "Hi" }, { type: "video", id: "v" }, "junk", null, { type: "footer", id: "f1" }] });
  assert.deepEqual(
    doc.blocks.map((b) => b.type),
    ["hero", "footer"],
  );
  assert.equal(doc.v, 1);
  assert.deepEqual(readDoc(null), { v: 1, blocks: [] });
  assert.deepEqual(readDoc({ blocks: "x" }), { v: 1, blocks: [] });
});

test("readDoc fills missing fields, cuts long ones and keeps the limit on blocks", () => {
  const b = readBlock({ type: "hero", id: "h1", heading: "x".repeat(SHORT_MAX + OVER), button: OVER }) as Extract<Block, { type: "hero" }>;
  assert.equal(b.heading.length, SHORT_MAX);
  assert.equal(b.button, "");
  assert.equal(b.line, "");
  assert.equal(b.link, "");
  const many = readDoc({ blocks: Array.from({ length: MAX_BLOCKS + OVER }, () => ({ type: "text", body: "a" })) });
  assert.equal(many.blocks.length, MAX_BLOCKS);
});

test("every block gets its own id: missing, odd and repeated ids are replaced", () => {
  const doc = readDoc({ blocks: [{ type: "text", id: "same" }, { type: "text", id: "same" }, { type: "text", id: "<script>" }, { type: "text" }] });
  const ids = doc.blocks.map((b) => b.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids[0], "same");
  assert.ok(ids.every((id) => !id.includes("<")));
});

test("three points always has three points", () => {
  const short = readBlock({ type: "points", points: [{ title: "One" }] });
  assert.equal(short?.type === "points" && short.points.length, POINT_COUNT);
  const long = readBlock({ type: "points", points: Array.from({ length: OVER }, () => ({ title: "x", body: "y" })) });
  assert.equal(long?.type === "points" && long.points.length, POINT_COUNT);
  assert.equal(newBlock("points").points.length, POINT_COUNT);
});

test("form and meeting ids must be record ids", () => {
  const f = readBlock({ type: "form", formId: FORM.toUpperCase() });
  assert.equal(f?.type === "form" && f.formId, FORM);
  const bad = readBlock({ type: "form", formId: "' or 1=1 --" });
  assert.equal(bad?.type === "form" && bad.formId, "");
  const m = readBlock({ type: "booking", meetingTypeId: "nope" });
  assert.equal(m?.type === "booking" && m.meetingTypeId, "");
});

test("links are the page's form, its booking block, or a web address", () => {
  assert.equal(cleanLink("#form"), "#form");
  assert.equal(cleanLink("#booking"), "#booking");
  assert.equal(cleanLink("example.com/sale"), "https://example.com/sale");
  assert.equal(cleanLink("https://example.com"), "https://example.com/");
  assert.equal(cleanLink("javascript:alert(1)"), "");
  assert.equal(cleanLink("data:text/html,hi"), "");
  assert.equal(cleanLink("#other"), "");
  assert.equal(cleanLink("not a link"), "");
  assert.equal(cleanUrl("ftp://example.com/a.png"), "");
  const hero = readBlock({ type: "hero", link: "javascript:alert(1)" });
  assert.equal(hero?.type === "hero" && hero.link, "");
});

test("checkDoc says what's missing before a page goes live", () => {
  assert.deepEqual(
    checkDoc({ v: 1, blocks: [] }).map((p) => p.text),
    ["Add a block before you publish."],
  );
  const doc = blankDoc();
  const problems = checkDoc(doc);
  const form = doc.blocks.find((b) => b.type === "form")!;
  assert.deepEqual(problems, [{ id: form.id, text: "Pick a form for this block." }]);
  const ready = readDoc({ blocks: doc.blocks.map((b) => (b.type === "form" ? { ...b, formId: FORM } : b)) });
  assert.deepEqual(checkDoc(ready), []);
  const noForm = readDoc({ blocks: [{ type: "hero", heading: "Hi", button: "Go", link: "#form" }] });
  assert.equal(checkDoc(noForm)[0]?.text, "This button goes to a form. Add a form block.");
  const picture = readDoc({ blocks: [{ type: "picture" }] });
  assert.equal(checkDoc(picture)[0]?.text, "Add a picture or remove this block.");
  const booking = readDoc({ blocks: [{ type: "booking" }] });
  assert.equal(checkDoc(booking)[0]?.text, "Pick a meeting for this block.");
});

test("move, duplicate and new blocks", () => {
  const doc = blankDoc();
  const [a, b] = doc.blocks;
  const moved = moveBlock(doc.blocks, 0, 1);
  assert.equal(moved[0].id, b.id);
  assert.equal(moved[1].id, a.id);
  assert.equal(moveBlock(doc.blocks, 0, -1), doc.blocks);
  const c = copyBlock(a);
  assert.notEqual(c.id, a.id);
  assert.equal(c.type, a.type);
  assert.notEqual(newBlock("text").id, newBlock("text").id);
});

test("addresses", () => {
  assert.equal(cleanSlug("Spring Sale!"), "spring-sale");
  assert.equal(cleanSlug("--Yoga   Class--"), "yoga-class");
  assert.equal(slugProblem("spring-sale"), "");
  assert.notEqual(slugProblem("ab"), "");
  assert.notEqual(slugProblem("-sale"), "");
  assert.notEqual(slugProblem("Sale"), "");
});

test("Tia's answer keeps pictures and ids, and only picks the team's forms and meetings", () => {
  const current = readDoc({
    blocks: [
      { type: "hero", id: "h1", heading: "Old", button: "Go", link: "#form" },
      { type: "picture", id: "p1", url: "https://cdn.example.com/a.png", alt: "A room" },
      { type: "form", id: "f1", formId: FORM },
    ],
  });
  const answer = {
    name: "Spring",
    say: "I made the heading warmer.",
    blocks: [
      { id: "h1", type: "hero", heading: "New", line: "", button: "Join", link: "#form" },
      { id: "p1", type: "picture", alt: "A bright room", caption: "" },
      { id: "f1", type: "form", heading: "Sign up", line: "", formId: OTHER_FORM },
      { id: "", type: "booking", heading: "Talk to us", line: "", button: "Book", meetingTypeId: MEETING },
      { id: "x", type: "video" },
    ],
  };
  const page = readAnswer(answer, current, CTX);
  assert.equal(page.say, "I made the heading warmer.");
  assert.deepEqual(
    page.doc.blocks.map((b) => b.type),
    ["hero", "picture", "form", "booking"],
  );
  const [hero, picture, form, booking] = page.doc.blocks;
  assert.equal(hero.id, "h1");
  assert.equal(hero.type === "hero" && hero.heading, "New");
  assert.equal(picture.type === "picture" && picture.url, "https://cdn.example.com/a.png");
  assert.equal(picture.type === "picture" && picture.alt, "A bright room");
  assert.equal(form.type === "form" && form.formId, FORM, "a form that isn't the team's keeps the block's own");
  assert.equal(booking.type === "booking" && booking.meetingTypeId, MEETING);
  assert.ok(booking.id.length > 0);
  const fresh = readAnswer({ blocks: [{ id: "h1", type: "hero", heading: "Made up id" }] }, null, CTX);
  assert.equal(fresh.doc.blocks[0].type, "hero");
  assert.deepEqual(readAnswer("nonsense", null, CTX).doc.blocks, []);
});

test("Tia's messages name the team's forms and meetings, and a picture's address stays out", () => {
  assert.ok(writeMessage("A free class", CTX).includes("Free class"));
  assert.ok(writeMessage("A free class", CTX).includes("Intro call"));
  const doc = readDoc({ blocks: [{ type: "picture", id: "p1", url: "https://cdn.example.com/secret.png" }] });
  const msg = changeMessage("Make it shorter", doc, "p1", CTX);
  assert.ok(!msg.includes("secret.png"));
  assert.ok(msg.includes("Picked block: p1"));
  const schemaText = JSON.stringify(PAGE_SCHEMA);
  assert.ok(!schemaText.includes("minLength") && !schemaText.includes("maximum"));
});

test("a visitor's hash is the same all day and differs by page, day and person", () => {
  const key = "k".repeat(OVER);
  const day = dayOf(new Date("2026-12-15T10:00:00Z"));
  assert.equal(day, "2026-12-15");
  const a = visitorHash("1.2.3.4", "Firefox", "sale", day, key);
  // 32 hex characters: "0123456789abcdef0123456789abcdef" matches; "XYZ" doesn't.
  // https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B32%7D%24&testString=0123456789abcdef0123456789abcdef
  assert.match(a, /^[0-9a-f]{32}$/);
  assert.equal(visitorHash("1.2.3.4", "Firefox", "sale", day, key), a);
  assert.notEqual(visitorHash("1.2.3.4", "Firefox", "other", day, key), a);
  assert.notEqual(visitorHash("1.2.3.4", "Firefox", "sale", "2026-12-16", key), a);
  assert.notEqual(visitorHash("5.6.7.8", "Firefox", "sale", day, key), a);
  assert.ok(isPrefetch(new Headers({ "sec-purpose": "prefetch;prerender" })));
  assert.ok(!isPrefetch(new Headers({ "user-agent": "Firefox" })));
});
