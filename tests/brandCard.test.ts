// The brand card's data (docs/brand-reader.md): read from the kit's saved facts, with odd values left out so an old
// or partial row never breaks the card or slips CSS into a style.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cardOf, roleHex } from "../src/lib/brand/card.ts";

const kit = {
  id: "k",
  name: "Acme",
  source_url: "https://acme.com",
  logo_url: "https://acme.com/old.png",
  read_steps: { site: { state: "done", at: "t" } },
  read_facts: {
    colors: [
      { role: "primary", hex: "#2563EB" },
      { role: "ink", hex: "red;background:url(x)" },
      { role: "bogus", hex: "#000000" },
    ],
    fonts: { heading: "Playfair Display", body: "Inter", fallbacks: { heading: "Georgia, serif", body: "Arial, sans-serif" } },
    parts: { button: { radius: "999px", weight: "600;x", transform: "uppercase" }, field: { radius: "calc(1px)" } },
    savedLogo: { light: "https://cdn.test/logo.png", dark: "http://cdn.test/dark.png" },
    logos: {},
  },
  read_photos: [{ url: "https://cdn.test/1.jpg", alt: "One" }, { url: "javascript:x" }, { url: "https://cdn.test/2.jpg" }, { url: "https://cdn.test/3.jpg" }, { url: "https://cdn.test/4.jpg" }],
  voice_line: "Calm and direct.",
};

test("the card keeps only safe colors, lengths, weights and https pictures", () => {
  const c = cardOf(kit);
  assert.deepEqual(c.colors, [{ role: "primary", hex: "#2563eb" }]);
  assert.equal(c.button?.radius, "999px");
  assert.equal(c.button?.weight, "500");
  assert.equal(c.button?.transform, "uppercase");
  assert.equal(c.field?.radius, "6px");
  assert.equal(c.logo.light, "https://cdn.test/logo.png");
  assert.equal(c.logo.dark, null);
  assert.deepEqual(c.photos.map((p) => p.url), ["https://cdn.test/1.jpg", "https://cdn.test/2.jpg", "https://cdn.test/3.jpg"]);
  assert.equal(c.fonts.headingStack, '"Playfair Display", Georgia, serif');
  assert.equal(c.voice, "Calm and direct.");
});

test("missing roles fall back, and an empty kit still makes a card", () => {
  const c = cardOf(kit);
  assert.equal(roleHex(c, "accent"), "#2563eb");
  assert.equal(roleHex(c, "surface"), "#ffffff");
  const empty = cardOf({ id: "e", name: "E", source_url: null, logo_url: null });
  assert.deepEqual([empty.colors, empty.photos, empty.hasGuides, empty.logo.light], [[], [], false, null]);
});
