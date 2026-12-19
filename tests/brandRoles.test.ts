// The brand reader's color and font roles (docs/brand-reader.md step 2): buttons and links pull a color toward
// primary over plain area, theme-color wins, near-grays never become brand colors, close colors merge, and fonts
// come from what the page draws.
import assert from "node:assert/strict";
import { test } from "node:test";
import { brandFonts, colorRoles, fallbackFor, firstFamily, scoreColors, type ColorUse } from "../src/lib/brand/roles.ts";

// Weights are made-up amounts of each color on a page: area for backgrounds, letters for text, uses for the rest.
const PAGE = 900;
const BAND = 300;
const TINT = 200;
const BODY = 600;
const GRAY_TEXT = 200;
const BORDERS = 80;
const BUTTONS = 20;
const LINKS = 15;
const BRAND_CLASS = 10;
const SOME = 100;
const FEW = 5;
const HEADINGS = 30;
const LETTERS = 400;
const CODE = 3;

const site: ColorUse[] = [
  { color: "rgb(255, 255, 255)", kind: "bg", weight: PAGE },
  { color: "rgb(246, 246, 244)", kind: "bg", weight: TINT },
  { color: "rgb(17, 24, 39)", kind: "text", weight: BODY },
  { color: "rgb(107, 114, 128)", kind: "text", weight: GRAY_TEXT },
  { color: "rgb(229, 231, 235)", kind: "border", weight: BORDERS },
  // A big pale-blue band: lots of area, never clicked.
  { color: "rgb(219, 234, 254)", kind: "bg", weight: BAND },
  // The real brand: the button and links.
  { color: "rgb(37, 99, 235)", kind: "button", weight: BUTTONS },
  { color: "rgb(38, 100, 236)", kind: "link", weight: LINKS },
  { color: "rgb(234, 88, 12)", kind: "brand", weight: BRAND_CLASS },
];

test("the button and link color is primary, the next far brand color is accent", () => {
  const roles = Object.fromEntries(colorRoles(site).map((r) => [r.role, r.hex]));
  assert.equal(roles.primary, "#2563eb");
  assert.equal(roles.accent, "#ea580c");
  assert.equal(roles.surface, "#ffffff");
  assert.equal(roles.ink, "#111827");
  assert.equal(roles.muted, "#6b7280");
  assert.equal(roles.hairline, "#e5e7eb");
});

test("theme-color wins primary when it is a brand color, never when it is gray", () => {
  assert.equal(colorRoles(site, "#16a34a")[0]!.hex, "#16a34a");
  assert.equal(colorRoles(site, "#ffffff")[0]!.hex, "#2563eb");
});

test("close colors merge into the heavier one", () => {
  const s = scoreColors(site);
  assert.equal(s.filter((c) => c.hex === "#2563eb" || c.hex === "#2664ec").length, 1);
});

test("a gray site gets ink as primary and no accent", () => {
  const roles = colorRoles([
    { color: "#ffffff", kind: "bg", weight: SOME },
    { color: "#222222", kind: "text", weight: SOME },
    { color: "#222222", kind: "button", weight: FEW },
  ]);
  assert.deepEqual(roles.map((r) => r.role), ["primary", "ink", "surface"]);
  assert.equal(roles[0]!.hex, "#222222");
});

test("fonts come from what each kind of text draws", () => {
  const f = brandFonts([
    { family: '"Playfair Display", Georgia, serif', kind: "heading", weight: HEADINGS },
    { family: "Inter, sans-serif", kind: "heading", weight: FEW },
    { family: "Inter, sans-serif", kind: "body", weight: LETTERS },
    { family: "system-ui", kind: "body", weight: PAGE },
    { family: "JetBrains Mono, monospace", kind: "mono", weight: CODE },
  ]);
  assert.deepEqual(f, { heading: "Playfair Display", body: "Inter", mono: "JetBrains Mono" });
  assert.equal(firstFamily("Inter;}body{color:red"), null);
  assert.ok(fallbackFor("Playfair Display", "heading").endsWith(", serif"));
  assert.ok(fallbackFor("Source Sans 3", "body").endsWith("sans-serif"));
});
