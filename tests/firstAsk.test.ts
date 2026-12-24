// A request made on a template's page (src/lib/studio/firstAsk.ts) reaches the form it was made for, once.
import assert from "node:assert/strict";
import { test } from "node:test";
import { dropFirstAsk, FIRST_ASK, firstAsk, keepFirstAsk } from "../src/lib/studio/firstAsk.ts";

test("a request waits under its own form and is gone once sent", () => {
  keepFirstAsk("a", "  Translate the form into Spanish ");
  assert.equal(firstAsk("a"), "Translate the form into Spanish");
  assert.equal(firstAsk("b"), "", "another form never gets it");
  dropFirstAsk("a");
  assert.equal(firstAsk("a"), "");
});

test("an empty request is not kept, a long one is cut to what the box takes", () => {
  keepFirstAsk("c", "   ");
  assert.equal(firstAsk("c"), "");
  keepFirstAsk("d", "x".repeat(FIRST_ASK + 50));
  assert.equal(firstAsk("d").length, FIRST_ASK);
  dropFirstAsk("d");
});
