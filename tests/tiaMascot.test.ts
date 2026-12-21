import assert from "node:assert/strict";
import { test } from "node:test";
import { lookAt } from "../src/lib/tiaLook.ts";

const box = { left: 100, top: 100, width: 40, height: 40 };

test("Tia's pupils look toward the pointer and stop at the edge of the eye", () => {
  assert.deepEqual(lookAt({ x: 120, y: 120 }, box), { dx: 0, dy: 0 });
  const right = lookAt({ x: 120 + 210, y: 120 }, box);
  assert.ok(Math.abs(right.dx - 1.3) < 1e-9 && right.dy === 0);
  const far = lookAt({ x: -5000, y: 9000 }, box);
  assert.deepEqual(far, { dx: -2.6, dy: 2.6 });
});
