// The app's text and boxes (docs/brand.md, version 6): every text color is readable on every surface in light and dark,
// shadows follow the theme, and customers' published landing pages keep a look of their own.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const css = readFileSync(
  new URL("../src/app/globals.css", import.meta.url),
  "utf8",
);
const pageLook = readFileSync(
  new URL("../src/app/page-look.css", import.meta.url),
  "utf8",
);

/** The text between a selector's braces (these blocks hold no braces inside). */
function block(from: string, selector: string): string {
  const at = from.indexOf(`${selector} {`);
  assert.ok(at >= 0, `no ${selector} block`);
  return from.slice(from.indexOf("{", at) + 1, from.indexOf("}", at));
}
const light = block(css, "@theme");
const dark = block(css, '[data-theme="dark"]');

// A token and its hex: "--color-ink: #0a0a0a;" matches; "--color-hover: rgb(…);" doesn't.
// https://regex101.com/?regex=--color-(%5B%5Cw-%5D%2B)%3A%5Cs*(%23%5B0-9a-f%5D%7B6%7D)&testString=--color-ink%3A%20%230a0a0a%3B
const HEX = /--color-([\w-]+):\s*(#[0-9a-f]{6})/gi;
const tokens = (text: string) =>
  Object.fromEntries([...text.matchAll(HEX)].map((m) => [m[1]!, m[2]!]));
const THEMES = {
  light: tokens(light),
  dark: { ...tokens(light), ...tokens(dark) },
};

const LINEAR_KNEE = 0.04045;
const channel = (hex: string, at: number) => {
  const v = parseInt(hex.slice(at, at + 2), 16) / 255;
  return v <= LINEAR_KNEE ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string) =>
  0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
export const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

/** WCAG AA for text under 18pt. */
const AA = 4.5;
const TEXTS = ["ink", "text", "body", "muted", "faint"];
const SURFACES = ["card", "paper", "paper-deep", "shell", "tile"];

for (const [theme, t] of Object.entries(THEMES))
  test(`${theme}: every text color is readable on every surface`, () => {
    for (const text of TEXTS)
      for (const surface of SURFACES) {
        const got = contrast(t[text]!, t[surface]!);
        assert.ok(
          got >= AA,
          `${text} on ${surface} is ${got.toFixed(2)}:1, under ${AA}:1`,
        );
      }
    assert.ok(contrast(t["on-brand"]!, t.brand!) >= AA, "the main button");
  });

test("the page stands apart from the shell, and the open link from both", () => {
  for (const [theme, t] of Object.entries(THEMES)) {
    assert.notEqual(t.shell, t.card, `${theme}: shell and page`);
    assert.notEqual(t.paper, t.card, `${theme}: a report's well and its cards`);
    assert.notEqual(t.tile, t.shell, `${theme}: the open link`);
    assert.notEqual(t.tile, t["paper-deep"], `${theme}: a selected segment`);
  }
});

test("shadows follow the theme", () => {
  // Tailwind writes a shadow's values into each class unless the token points at another variable, so a dark value
  // set on --shadow-* itself never shows.
  for (const m of light.matchAll(/--shadow-([\w-]+):\s*([^;]+);/g))
    assert.match(m[2]!.trim(), /^var\(--[\w-]+\)$/, `--shadow-${m[1]}`);
  assert.doesNotMatch(dark, /--shadow-/);
  const root = block(css, ":root");
  for (const m of root.matchAll(/--(lift-[\w-]+):/g))
    assert.ok(dark.includes(`--${m[1]}:`), `${m[1]} has a dark value`);
});

test("words aren't set in tabular numbers, which stretch every hyphen", () => {
  assert.doesNotMatch(block(css, "html,\nbody"), /tabular-nums/);
  assert.match(block(css, ".num"), /tabular-nums/);
});

test("published landing pages keep their own look", () => {
  const own = block(pageLook, ".page-look");
  for (const name of [...Object.keys(tokens(own))])
    assert.ok(name in THEMES.light, `${name} is a token`);
  for (const name of ["ink", "text", "body", "muted", "card", "line"])
    assert.ok(own.includes(`--color-${name}:`), `${name} is pinned`);
  for (const m of block(css, ":root").matchAll(/--(lift-[\w-]+):/g))
    assert.ok(own.includes(`--${m[1]}:`), `${m[1]} is pinned`);
  for (const file of ["l/[slug]/page.tsx", "../components/app/pages/PageEditor.tsx"])
    assert.match(
      readFileSync(new URL(`../src/app/${file}`, import.meta.url), "utf8"),
      /page-look/,
      file,
    );
});

/** WCAG AA for a graphic, like a bar or a line. */
const AA_GRAPHIC = 3;
for (const [theme, t] of Object.entries(THEMES))
  test(`${theme}: bars and lines show on every surface and on their track`, () => {
    for (const surface of ["card", "paper", "data-soft"]) {
      const got = contrast(t.data!, t[surface]!);
      assert.ok(
        got >= AA_GRAPHIC,
        `data on ${surface} is ${got.toFixed(2)}:1, under ${AA_GRAPHIC}:1`,
      );
    }
  });
