// No outline that shows only on hover (CLAUDE.md, Rule: one brand style). A table cell in Audiences drew a round
// input outline around its text when the pointer passed over it. This reads every screen's source and fails on a
// class list that adds a ring, outline or input shadow on hover when the part has none at rest.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return files(p);
    return p.endsWith(".tsx") ? [p] : [];
  });

// One class list: the text between two quotes or backticks.
// Matches: "flex px-2 hover:shadow-input" ; rejects: the quote marks themselves.
// https://regex101.com/?regex=%5B%5E%22%60%27%5D%2B
const CLASS_LIST = /[^"`']+/g;
// A hover-only outline: a ring, an outline or an input-style shadow added on hover.
// Matches: "hover:shadow-input", "hover:ring-2", "hover:outline" ; rejects: "hover:shadow-hover", "hover:bg-hover".
// https://regex101.com/?regex=%5E%28group-%29%3Fhover%3A%28shadow-input%28-hover%29%3F%7Cshadow-outline%7Cshadow-focus%7Cring%28-%5B%5Cw%5B%5C%5D.%2F-%5D%2B%29%3F%7Coutline%28-%5B%5Cw%5B%5C%5D.%2F-%5D%2B%29%3F%29%24
const HOVER_RING = /^(group-)?hover:(shadow-input(-hover)?|shadow-outline|shadow-focus|ring(-[\w[\].\/-]+)?|outline(-[\w[\].\/-]+)?)$/;
// The same look at rest, which makes the hover change a stronger edge on a part that already has one.
// Matches: "shadow-input", "ring-1", "border" ; rejects: "shadow-none", "ring-0", "border-0".
// https://regex101.com/?regex=%5E%28shadow-%28input%7Coutline%7Cchip%7Crest%7Cfocus%29%7Cring%28-%5B1-9%5D%5B%5Cw%5B%5C%5D.%2F-%5D*%29%3F%7Cborder%28-%5B%5Cw%5B%5C%5D.%2F-%5D%2B%29%3F%29%24
const AT_REST = /^(shadow-(input|outline|chip|rest|focus)|ring(-[1-9][\w[\].\/-]*)?|border(-[\w[\].\/-]+)?)$/;
const SHOWN_CHARS = 120;
const NO_EDGE = new Set(["border-0", "border-none", "border-transparent"]);

/** Class lists that draw an outline only on hover: file:line and the class list. */
export function hoverOutlines(src: string, file = ""): string[] {
  return src.split("\n").flatMap((line, i) =>
    (line.match(CLASS_LIST) ?? []).flatMap((list) => {
      // Splits a class list on runs of spaces.
      // Matches: the spaces in "px-2  hover:ring-2" ; rejects: "px-2".
      // https://regex101.com/?regex=%5Cs%2B
      const words = list.trim().split(/\s+/);
      const onHover = words.some((w) => HOVER_RING.test(w));
      const atRest = words.some((w) => AT_REST.test(w) && !NO_EDGE.has(w));
      return onHover && !atRest ? [`${file}:${i + 1} ${list.trim().slice(0, SHOWN_CHARS)}`] : [];
    }),
  );
}

test("finds an outline that shows only on hover", () => {
  assert.equal(hoverOutlines(`<button className="flex px-2 hover:shadow-input" />`).length, 1);
  assert.equal(hoverOutlines(`<button className="flex px-2 hover:ring-2" />`).length, 1);
});

test("leaves parts that have an edge at rest", () => {
  assert.equal(hoverOutlines(`<button className="bg-card shadow-input hover:shadow-input-hover" />`).length, 0);
  assert.equal(hoverOutlines(`<button className="border border-line hover:border-ink" />`).length, 0);
  assert.equal(hoverOutlines(`<button className="px-2 hover:bg-hover" />`).length, 0);
});

test("no screen draws an outline only on hover", () => {
  const found = files("src/components/app").flatMap((f) => hoverOutlines(readFileSync(f, "utf8"), f));
  assert.deepEqual(found, []);
});
