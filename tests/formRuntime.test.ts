// The form visitors fill (docs/form-studio.md 2.1, 2.2, 2.4 and Part 3): the runtime helpers <claritia-form> draws
// with.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fromText, inputAttrs, shuffled, SPAN } from "../src/lib/forms/element.ts";
import type { Field } from "../src/lib/forms/schema.ts";

const f = (x: Partial<Field> & Pick<Field, "id" | "type">): Field => ({ key: `q.${x.id}`, label: x.id, required: false, ...x }) as Field;

test("width takes columns on a six-column grid", () => {
  assert.deepEqual(SPAN, { full: 6, half: 3, third: 2, two_thirds: 4 });
  assert.equal(SPAN.third + SPAN.two_thirds, 6);
  assert.equal(SPAN.half * 2, 6);
});

test("shuffle keeps every option and one order per page load, whatever order they were saved in", () => {
  const opts = ["a", "b", "c", "d", "e", "f", "g"].map((v) => ({ value: v, label: v }));
  const one = shuffled(opts, 42);
  assert.deepEqual(one.map((o) => o.value).sort(), opts.map((o) => o.value));
  assert.deepEqual(shuffled(opts, 42), one, "same load, same order");
  assert.deepEqual(shuffled([...opts].reverse(), 42), one, "saved order doesn't matter");
  const orders = new Set(Array.from({ length: 20 }, (_, i) => shuffled(opts, i).map((o) => o.value).join("")));
  assert.ok(orders.size > 1, "other loads get other orders");
  assert.notEqual(opts, one, "the saved list isn't changed");
});

test("input attributes match the field's checks", () => {
  assert.deepEqual(inputAttrs(f({ id: "t", type: "text", valid: { min: 3, max: 40 } })), { maxlength: "40", minlength: "3" });
  assert.deepEqual(inputAttrs(f({ id: "t", type: "text" })), { maxlength: "1000" });
  assert.deepEqual(inputAttrs(f({ id: "l", type: "textarea" })), { maxlength: "5000" });
  assert.deepEqual(inputAttrs(f({ id: "n", type: "number", valid: { min: 1, max: 500, step: 1 } })), { min: "1", max: "500", step: "1", inputmode: "numeric" });
  assert.equal(inputAttrs(f({ id: "n", type: "number", valid: { min: -5, step: 1 } })).inputmode, "decimal", "negatives need the minus key");
  assert.equal(inputAttrs(f({ id: "n", type: "number", valid: { step: 0.5, min: 0 } })).inputmode, "decimal");
  assert.equal(inputAttrs(f({ id: "n", type: "number" })).inputmode, "decimal");
  assert.deepEqual(inputAttrs(f({ id: "d", type: "date", valid: { earliest: "2026-01-01", latest: "2026-12-31" } })), { min: "2026-01-01", max: "2026-12-31" });
  assert.deepEqual(inputAttrs(f({ id: "e", key: "email", type: "email" })), { maxlength: "320" });
});

test("defaults and values from the address take the field's shape", () => {
  assert.deepEqual(fromText(f({ id: "m", type: "multi" }), "A, B,,C"), ["A", "B", "C"]);
  assert.equal(fromText(f({ id: "r", type: "rating" }), "4"), 4);
  assert.equal(fromText(f({ id: "r", type: "rating" }), "lots"), "lots", "left for the check to refuse");
  assert.equal(fromText(f({ id: "t", type: "text" }), "Hi"), "Hi");
});
