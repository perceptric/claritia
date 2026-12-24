import test from "node:test";
import assert from "node:assert/strict";
import { pageNumbers } from "../src/lib/studio/numbers.ts";
import type { Vals } from "../src/lib/studio/runtime.ts";

// The Studio's Preview adds up an order the way the live form and the charge do.
const items = `<div data-cl-field="products" data-cl-name="seats" data-cl-label="Seats" data-cl-options="One seat|Table" data-cl-prices="250|2250" data-cl-currency="USD" id="seats"></div>`;
const pay = (from: string) => `<div data-cl-field="payment" data-cl-name="pay" data-cl-label="Pay now" data-cl-from="${from}" data-cl-currency="USD" id="pay"></div>`;
const page = (...parts: string[]) => `<form>${parts.join("")}<button type="submit">Buy</button></form>`;
const owed = (html: string, v: Record<string, unknown>) => pageNumbers(html, v as unknown as Vals).pay;

test("a payment follows the items selected", () => {
  const html = page(items, pay("seats"));
  assert.deepEqual(owed(html, { seats: { "One seat": 2, Table: 1 } }), { value: 2750, text: "$2,750.00" });
  assert.deepEqual(owed(html, {}), { value: null, text: "—" });
});

test("a payment follows a total of the items selected", () => {
  const total = `<div data-cl-field="calc" data-cl-name="total" data-cl-label="Total" data-cl-formula="ifempty({seats}, 0) + 10" data-cl-format="money" data-cl-currency="USD" id="total"></div>`;
  const html = page(items, total, pay("total"));
  assert.deepEqual(owed(html, { seats: { "One seat": 1 } }), { value: 260, text: "$260.00" });
  assert.deepEqual(owed(html, {}), { value: 10, text: "$10.00" });
});
