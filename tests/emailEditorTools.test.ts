import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PHOTO_SHAPES } from "../src/lib/design/email/gallery/photos.ts";
import { distances, dragColumns, dragSpace } from "../src/lib/canvas/measure.ts";
import { readableView } from "../src/lib/canvas/view.ts";
import { fromHsva, mixColor, parseColor, sameColor, toHsva, writeColor } from "../src/lib/design/color.ts";
import { addStop, gradientFrom, parseGradient, removeStop, writeGradient } from "../src/lib/design/gradient.ts";
import { parseShadows, SHADOW_PRESETS, writeShadows } from "../src/lib/design/shadow.ts";
import { checkValue } from "../src/lib/design/values.ts";
import { compileEmail } from "../src/lib/design/email/compile.ts";
import { emailSystem, newBlock, readEmailDoc, type EmailDoc } from "../src/lib/design/email/doc.ts";
import { setEmailProp } from "../src/lib/design/email/edit.ts";
import { dropMany, duplicateMany, elementOrder, moveMany, outerPicked, rangeOf, removeMany, setMany } from "../src/lib/design/email/many.ts";
import { insertReady, READY_SECTIONS, readyDoc, SECTION_GROUPS } from "../src/lib/design/email/sections.ts";
import { copyStyles, pasteStyles, saveTextStyle, textStyleOn, textStyles, updateTextStyle, putTextStyle } from "../src/lib/design/email/styleClip.ts";
import { resolveEmail } from "../src/lib/design/email/style.ts";
import { composeEmail } from "../src/lib/design/email/compose.ts";

const system = emailSystem(null, {});
const doc = (): EmailDoc =>
  readEmailDoc({
    v: 1,
    sections: [
      { id: "secaaaaa", stackOnPhone: true, columns: [{ id: "colaaaaa", width: 100, blocks: [{ ...newBlock("heading", "headaaaa"), text: "Hi" }, { ...newBlock("text", "textaaaa"), html: "<p>One</p>" }, { ...newBlock("button", "buttaaaa"), label: "Go" }] }] },
      { id: "secbbbbb", stackOnPhone: true, columns: [{ id: "colbbbbb", width: 50, blocks: [{ ...newBlock("text", "textbbbb"), html: "<p>Two</p>" }] }, { id: "colccccc", width: 50, blocks: [{ ...newBlock("text", "textcccc"), html: "<p>Three</p>" }] }] },
    ],
  });
const own = (d: EmailDoc, id: string, part: string, prop: string) => (d.styles as Record<string, Record<string, Record<string, Record<string, string>>>> | undefined)?.[id]?.[part]?.base?.[prop];

test("colors read, turn and write back", () => {
  assert.deepEqual(parseColor("#0f08"), { r: 0, g: 255, b: 0, a: 0.53 });
  assert.deepEqual(parseColor("hsl(0, 100%, 50%)"), { r: 255, g: 0, b: 0, a: 1 });
  assert.equal(parseColor("$accent"), null);
  for (const c of ["#1f7a4d", "#ffffff", "#000000", "#ff8800", "#123456"]) assert.equal(writeColor(fromHsva(toHsva(parseColor(c)!))), c);
  assert.equal(writeColor({ r: 1, g: 2, b: 3, a: 0.5 }), "rgba(1, 2, 3, 0.5)");
  assert.ok(checkValue("color", writeColor({ r: 1, g: 2, b: 3, a: 0.5 })));
  assert.ok(sameColor("#fff", "white"));
  assert.equal(mixColor("#000", "#fff"), "#808080");
});

test("gradients read, change and stay valid", () => {
  const g = parseGradient("linear-gradient(to right, #ffffff, rgba(0, 0, 0, 0.5) 40%, #000000)")!;
  assert.equal(g.angle, 90);
  assert.deepEqual(g.stops.map((s) => s.at), [0, 40, 100]);
  assert.equal(checkValue("background-image", writeGradient(g)), writeGradient(g));
  const more = addStop(g, 70);
  assert.equal(more.stops.length, 4);
  assert.equal(addStop(more, 20).stops.length, 4);
  assert.ok(checkValue("background-image", writeGradient({ ...more, kind: "radial" })));
  assert.equal(removeStop(gradientFrom("#123456"), 0).stops.length, 2);
  assert.equal(parseGradient('url("https://x.com/a.png")'), null);
});

test("shadows read, change and stay valid", () => {
  const two = parseShadows("inset 0 1px 2px #000, 0px 4px 12px 2px rgba(0, 0, 0, 0.2)");
  assert.equal(two.length, 2);
  assert.equal(two[0]!.inset, true);
  assert.equal(two[1]!.spread, 2);
  assert.ok(checkValue("box-shadow", writeShadows(two)));
  for (const p of SHADOW_PRESETS) assert.ok(checkValue("box-shadow", writeShadows(p.shadows)), p.name);
});

test("distances between two parts, apart and inside", () => {
  assert.deepEqual(distances({ x: 0, y: 0, w: 100, h: 20 }, { x: 0, y: 50, w: 100, h: 20 }), [{ axis: "y", x: 50, y: 20, length: 30 }]);
  assert.deepEqual(distances({ x: 10, y: 20, w: 50, h: 10 }, { x: 0, y: 0, w: 100, h: 100 }).map((l) => l.length), [20, 70, 10, 40]);
  assert.equal(dragSpace(16, 5), 21);
  assert.equal(dragSpace(16, 5, 8), 24);
  assert.equal(dragSpace(4, -20), 0);
  assert.deepEqual(dragColumns([50, 50], 0, 11), [60, 40]);
  assert.deepEqual(dragColumns([50, 50], 0, -90), [10, 90]);
  assert.deepEqual(dragColumns([40, 30, 30], 1, 10), [40, 40, 20]);
});

test("the first view is readable and starts at the top", () => {
  const c = readableView({ x: 0, y: 0, r: 1070, b: 4000 }, { w: 800, h: 700 });
  assert.ok(c.z >= 0.5 && c.z <= 1);
  assert.equal(c.y, 56);
  assert.equal(readableView({ x: 0, y: 0, r: 600, b: 900 }, { w: 1200, h: 700 }).z, 1);
  // Too narrow for both: the desktop email fits, with the phone past the edge.
  const small = readableView({ x: 0, y: 0, r: 1030, b: 4000 }, { w: 424, h: 700 }, 600);
  assert.ok(600 * small.z <= 424 - 40 && small.z > 0.55);
  assert.equal(readableView({ x: 0, y: 0, r: 1030, b: 4000 }, { w: 900, h: 700 }, 600).z, readableView({ x: 0, y: 0, r: 1030, b: 4000 }, { w: 900, h: 700 }).z);
});

test("styles copy between the same kind and between kinds of text", () => {
  const e = setEmailProp({ system, doc: doc() }, {}, { kind: "element" }, "textaaaa", "text", "base", undefined, "font-size", "20px")!;
  const clip = copyStyles(e, "textaaaa")!;
  const same = pasteStyles(e, {}, "textbbbb", clip);
  assert.equal(own(same.doc, "textbbbb", "text", "font-size"), "20px");
  const head = pasteStyles(e, {}, "headaaaa", clip);
  assert.equal(own(head.doc, "headaaaa", "heading", "font-size"), "20px");
  assert.equal(resolveEmail(head.system, head.doc, { id: "headaaaa", part: "heading" }, "base")["line-height"]!.value, "1.6");
  // Pasting plain styles clears what was there.
  const plain = pasteStyles(same, {}, "textbbbb", copyStyles(e, "textcccc")!);
  assert.equal(own(plain.doc, "textbbbb", "text", "font-size"), undefined);
});

test("a text style is saved, used, changed everywhere and taken off", () => {
  let e = setEmailProp({ system, doc: doc() }, {}, { kind: "element" }, "headaaaa", "heading", "base", undefined, "font-size", "44px")!;
  const saved = saveTextStyle(e, "headaaaa", "heading", "Display");
  assert.ok(!("error" in saved));
  e = saved;
  const id = textStyles(e.system)[0]!.id;
  assert.equal(own(e.doc, "headaaaa", "heading", "font-size"), undefined);
  e = putTextStyle(e, "textbbbb", "text", id);
  const size = (x: string, p: "text" | "heading") => resolveEmail(e.system, e.doc, { id: x, part: p }, "base")["font-size"]!.value;
  assert.equal(size("textbbbb", "text"), "44px");
  e = setEmailProp(e, {}, { kind: "element" }, "textbbbb", "text", "base", undefined, "font-size", "40px")!;
  assert.equal(textStyleOn(e, "textbbbb", "text")!.changed, true);
  e = updateTextStyle(e, "textbbbb", "text", id);
  assert.equal(size("headaaaa", "heading"), "40px");
  assert.equal(textStyleOn(e, "textbbbb", "text")!.changed, false);
  assert.ok("error" in saveTextStyle(e, "headaaaa", "heading", "display"));
  assert.equal(textStyleOn(putTextStyle(e, "headaaaa", "heading", null), "headaaaa", "heading"), null);
});

test("several parts move, copy, delete and take a style together", () => {
  const d = doc();
  assert.deepEqual(outerPicked(d, ["textaaaa", "secaaaaa", "textcccc"]), ["secaaaaa", "textcccc"]);
  assert.deepEqual(rangeOf(d, "buttaaaa", "headaaaa"), ["headaaaa", "textaaaa", "buttaaaa"]);
  const blocks = (x: EmailDoc, s = 0, c = 0) => x.sections[s]!.columns[c]!.blocks.map((b) => b.id);
  assert.deepEqual(blocks(moveMany(d, ["headaaaa", "textaaaa"], 1)), ["buttaaaa", "headaaaa", "textaaaa"]);
  assert.deepEqual(blocks(moveMany(d, ["headaaaa", "textaaaa"], -1)), ["headaaaa", "textaaaa", "buttaaaa"]);
  assert.deepEqual(blocks(dropMany(d, ["textaaaa", "headaaaa"], { column: "colbbbbb", index: 1 }), 1), ["textbbbb", "headaaaa", "textaaaa"]);
  assert.equal(duplicateMany(d, ["headaaaa", "buttaaaa"]).ids.length, 2);
  assert.deepEqual(elementOrder(removeMany(d, ["secaaaaa", "textaaaa", "textbbbb"])), ["secbbbbb", "colbbbbb", "colccccc", "textcccc"]);
  const all = setMany({ system, doc: d }, {}, ["headaaaa", "textaaaa"], null, "base", undefined, "color", "#112233")!;
  assert.equal(own(all.doc, "headaaaa", "heading", "color"), "#112233");
  assert.equal(own(all.doc, "textaaaa", "text", "color"), "#112233");
  assert.equal(setMany({ system, doc: d }, {}, ["headaaaa"], null, "base", undefined, "color", "nope"), null);
});

test("every ready-made section draws, goes in and keeps its looks", () => {
  assert.equal(new Set(READY_SECTIONS.map((r) => r.id)).size, READY_SECTIONS.length);
  const into = composeEmail({ preheader: "", parts: [{ kind: "text", paragraphs: ["Hello"] }] });
  for (const r of READY_SECTIONS) {
    assert.ok((SECTION_GROUPS as readonly string[]).includes(r.group), r.id);
    const alone = readyDoc(r);
    assert.ok(alone.sections.length >= 1 && alone.sections.length <= 8, `${r.id}: ${alone.sections.length} sections`);
    if (r.part !== "footer") assert.ok(!JSON.stringify(alone.sections).includes('"type":"footer"'), r.id);
    const put = insertReady(into, r, 1, { sameKit: true, system });
    assert.ok(!("error" in put), r.id);
    assert.equal(put.doc.sections.length, into.sections.length + alone.sections.length);
    assert.equal(put.doc.sections[1]!.id, put.id);
    assert.ok(compileEmail(system, put.doc).html.length > 500, r.id);
  }
});

test("every photo Insert shows is one that's hosted", () => {
  const panel = readFileSync("src/components/app/emails/canvas/AddPanel.tsx", "utf8");
  const named = [...panel.matchAll(/galleryPhotoUrl\("([a-z-]+)", "([a-z]+)"\)/g)].map((m) => `${m[1]}-${m[2]}`);
  // Matches: the photo's file name in ".../email-photos/sunny-room-photo.jpg" ; rejects: a logo's address.
  const used = [...JSON.stringify(READY_SECTIONS.map((r) => readyDoc(r))).matchAll(/email-photos\/([a-z0-9-]+)\.jpg/g)].map((m) => m[1]!);
  const hosted = new Set(Object.entries(PHOTO_SHAPES).flatMap(([n, shapes]) => shapes.map((s) => `${n}-${s}`)));
  assert.ok(named.length > 0 && used.length > 0);
  assert.deepEqual([...new Set([...named, ...used])].filter((f) => !hosted.has(f)), []);
});
