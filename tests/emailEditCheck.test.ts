// What Check on the canvas lists while an email is edited (src/lib/design/email/editCheck.ts) and pasted
// list lines.
import assert from "node:assert/strict";
import { test } from "node:test";
import { newBlock, newSection, readEmailDoc, type Block, type EmailDoc } from "../src/lib/design/email/doc.ts";
import { editStops } from "../src/lib/design/email/editCheck.ts";
import { itemLines } from "../src/lib/design/email/typing.ts";

const doc = (...blocks: Block[]): EmailDoc => ({ ...readEmailDoc({}), sections: [newSection(blocks)] });
const button = (url: string) => ({ ...newBlock("button", "b1"), url }) as Block;

test("Check lists links that go nowhere, by block, and leaves ones without https:// alone", () => {
  for (const url of ["", "https://", "acme"]) assert.deepEqual(editStops(doc(button(url)), "Hi").map((s) => s.id), ["b1"], url);
  for (const url of ["https://acme.com", "www.acme.com", "{{unsubscribe_url}}"]) assert.deepEqual(editStops(doc(button(url)), "Hi"), [], url);
  assert.deepEqual(editStops(doc({ ...newBlock("image", "i1"), url: "acme" } as Block), "Hi").map((s) => s.id), ["i1"]);
  assert.deepEqual(editStops(doc(), "Hi [name]"), [{ text: "Fill in [name].", id: null }]);
});

test("pasted lines become list items without their bullets", () => {
  assert.deepEqual(itemLines("- One\r\n• Two\n\n3. Three\n2024 plan"), ["One", "Two", "Three", "2024 plan"]);
});
