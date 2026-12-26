// The campaign page's JSON (docs/campaigns-notion-plan.md N4): plain text for search and Tia, old briefs as
// paragraphs, and who a page mentions.
import assert from "node:assert/strict";
import { test } from "node:test";
import { briefRows, docFromText, docText, mentionIds } from "../src/lib/campaigns/doc.ts";
import type { DocJson } from "../src/lib/campaigns/shape.ts";

const p = (...content: unknown[]) => ({ type: "paragraph", content });
const t = (text: string) => ({ type: "text", text });
const at = (id: string, label: string) => ({ type: "mention", attrs: { id, label } });

const PAGE: DocJson = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 1 }, content: [t("Launch")] },
    p(t("Ask "), at("u1", "Ana"), t(" and "), at("tia", "Tia"), t(" to write it")),
    { type: "paragraph" },
    { type: "bulletList", content: [{ type: "listItem", content: [p(t("One"))] }, { type: "listItem", content: [p(t("Two"), { type: "hardBreak" }, t("lines"))] }] },
    { type: "taskList", content: [{ type: "taskItem", attrs: { checked: true }, content: [p(t("Done thing"))] }] },
    { type: "horizontalRule" },
    p({ type: "campaignCard", attrs: { kind: "piece", id: "i1", label: "Welcome email", sub: "email" } }),
    { type: "blockquote", content: [p(t("Quote"), at("u1", "Ana"))] },
    { type: "codeBlock", content: [t("a = 1\nb = 2")] },
  ],
};

test("docText puts each block on its own line, with mentions and cards as words", () => {
  assert.equal(docText(PAGE), ["Launch", "Ask @Ana and @Tia to write it", "", "One", "Two", "lines", "Done thing", "Welcome email", "Quote@Ana", "a = 1", "b = 2"].join("\n"));
});

test("docText of nothing is empty", () => {
  assert.equal(docText(null), "");
  assert.equal(docText({ type: "doc" }), "");
  assert.equal(docText({ type: "doc", content: [{ type: "paragraph" }] }), "");
});

test("docFromText makes a paragraph a line, keeping empty lines", () => {
  const doc = docFromText("Goal\r\n\nSign-ups");
  assert.deepEqual(doc, { type: "doc", content: [p(t("Goal")), { type: "paragraph" }, p(t("Sign-ups"))] });
  assert.equal(docText(doc), "Goal\n\nSign-ups");
  assert.deepEqual(docFromText(""), { type: "doc", content: [{ type: "paragraph" }] });
  assert.deepEqual(docFromText(null), { type: "doc", content: [{ type: "paragraph" }] });
});

test("docFromText sets a line's own name in bold, and only that", () => {
  const line = (text: string) => (docFromText(text).content as { content: { text: string; marks?: unknown }[] }[])[0]!.content.map((n) => [n.text, !!n.marks]);
  assert.deepEqual(line("The offer: a $490 audit"), [["The offer:", true], [" a $490 audit", false]]);
  assert.deepEqual(line("Doors at 10:30 sharp"), [["Doors at 10:30 sharp", false]]);
  assert.deepEqual(line("See https://acme.io"), [["See https://acme.io", false]]);
  assert.equal(docText(docFromText("The offer: a $490 audit")), "The offer: a $490 audit");
});

test("mentionIds lists each person once, in order", () => {
  assert.deepEqual(mentionIds(PAGE), ["u1", "tia"]);
  assert.deepEqual(mentionIds(null), []);
  assert.deepEqual(mentionIds(docFromText("@Ana hi")), []);
});

test("briefRows names each line shortly, keeps one with no name, and leaves a richer doc as it is", () => {
  const rows = briefRows(docFromText("Who it's for: founders\n\nThe offer: a $490 audit\nStarts at 10:30\nSource: https://a.example"));
  assert.deepEqual(rows, [
    { label: "Audience", text: "Founders" },
    { label: "Offer", text: "A $490 audit" },
    { label: "", text: "Starts at 10:30" },
    { label: "Source", text: "https://a.example" },
  ]);
  assert.deepEqual(briefRows(null), []);
  const richer = { type: "doc", content: [{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Plan" }] }] };
  assert.equal(briefRows(richer as Parameters<typeof briefRows>[0]), null);
});
