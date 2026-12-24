// Workflow triggers that point at deleted forms read as plain English.
import assert from "node:assert/strict";
import { test } from "node:test";
import { triggerWords } from "../src/lib/workflows/explain.ts";

const n = { forms: { f: "Contact us" } };

test("form triggers with only deleted forms say so", () => {
  assert.equal(triggerWords({ kind: "form", forms: ["gone"] } as never, n), "When a deleted form is submitted");
  assert.equal(triggerWords({ kind: "form", forms: ["f", "gone"] } as never, n), "When Contact us is submitted");
});
