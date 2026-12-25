// The drawings on first screens (docs/brand.md, Drawings): every kind loads a Hairline figure that names itself, rises
// with intensity and tours inside the 400 × 320 frame, and each file taken from Hairline keeps its notice.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { DRAWINGS } from "../src/components/app/drawings.ts";
import { WAVE, WAVE_BOX } from "../src/lib/hairline/wave.ts";

const OWN = new URL("../src/lib/hairline/figures/", import.meta.url);

test("every drawing loads, with a label, a rising range and a tour inside the frame", async () => {
  for (const [kind, load] of Object.entries(DRAWINGS)) {
    const f = await load();
    assert.equal(typeof f.mount, "function", kind);
    assert.ok(f.label.length > 20 && f.label.endsWith("."), `${kind}: label`);
    const [lo, mid, hi] = f.range;
    assert.ok(lo < mid && mid < hi, `${kind}: range`);
    const stops = f.tour.filter((p): p is [number, number] => p !== null);
    assert.ok(stops.length >= 2, `${kind}: tour`);
    for (const [x, y] of stops)
      assert.ok(x >= 0 && x <= 400 && y >= 0 && y <= 320, `${kind}: ${x},${y}`);
  }
});

test("each figure from Hairline carries its notice, and is used", () => {
  const drawings = readFileSync(
    new URL("../src/components/app/drawings.ts", import.meta.url),
    "utf8",
  );
  const files = readdirSync(OWN);
  assert.equal(files.length, 11);
  for (const f of files) {
    const text = readFileSync(new URL(f, OWN), "utf8");
    assert.match(text, /MIT © Lucas Marques; the notice is in \.\.\/LICENSE/, f);
    assert.ok(drawings.includes(`figures/${f}`), `${f} is shown somewhere`);
  }
  assert.match(
    readFileSync(new URL("../LICENSE", OWN), "utf8"),
    /Copyright \(c\) 2026 Lucas Marques/,
  );
});

test("loading is the mark's six slots, back to front, inside their box with room to lift", () => {
  assert.deepEqual(WAVE.map((b) => b.wave), [0, 1, 1, 2, 2, 3]);
  const points = WAVE.flatMap((b) => [...b.sil.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]));
  for (const [x, y] of points) assert.ok(x! >= 0 && x! <= WAVE_BOX && y! >= 8 && y! <= WAVE_BOX, `${x},${y}`);
});
