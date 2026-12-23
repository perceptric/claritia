// Bars and lines (docs/brand.md, Charts): one part draws them all, in a color that shows on every surface, and a smooth
// line never claims more than its points.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { curve, type Spot } from "../src/lib/curve.ts";

const APP = fileURLToPath(new URL("../src/components/app", import.meta.url));

test("a smooth line meets every point and stays between the two it joins", () => {
  const ys = [0, 0, 9, 1, 1, 30, 28, 2, 0, 0, 5];
  const points = ys.map((y, i): Spot => [i * 10, y]);
  const parts = curve(points).split(" C");
  assert.equal(parts[0], "M0.0 0.0");
  assert.equal(parts.length, points.length);
  parts.slice(1).forEach((part, i) => {
    const [, y1, , y2, x, y] = part.split(" ").map(Number);
    const [lo, hi] = [Math.min(ys[i]!, ys[i + 1]!), Math.max(ys[i]!, ys[i + 1]!)];
    assert.deepEqual([x, y], [...points[i + 1]!]);
    for (const c of [y1!, y2!]) assert.ok(c >= lo && c <= hi, `between ${lo} and ${hi}, got ${c}`);
  });
});

test("a line of one point or none doesn't break", () => {
  assert.equal(curve([]), "");
  assert.equal(curve([[4, 2]]), "M4.0 2.0");
});

// A bar built by hand is a filled span with a width in percent: 'bg-ink" style={{ width: `${x}%` }}' matches;
// 'bg-card" style={{ width: 40 }}' doesn't.
// https://regex101.com/?regex=bg-(%3F%3Aink%7Cbrand%7Csignal%7Csage%7Csky%7Cdata)%5Cb%5B%5E%3E%5D*style%3D%5C%7B%5C%7B%20*width%3A%20*%60&testString=bg-ink%22%20style%3D%7B%7B%20width%3A%20%60
const BY_HAND = /bg-(?:ink|brand|signal|sage|sky|data)\b[^>]*style=\{\{ *width: *`/;

test("every bar is a Meter", () => {
  const bad = readdirSync(APP, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx") && f !== "Chart.tsx" && BY_HAND.test(readFileSync(join(APP, f), "utf8")));
  assert.deepEqual(bad, []);
});
